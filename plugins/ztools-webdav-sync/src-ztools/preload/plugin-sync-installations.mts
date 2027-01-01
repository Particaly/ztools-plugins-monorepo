import type { DirCfg, EngineCfg, SyncHandlers } from './svc/base.mts'
import { joinRemote } from './svc/dav-parse.mts'
import { legacyRemovals } from './ztools-registry.mts'
import type { PluginSnapshot, PluginSyncCall } from './plugin-sync-host.mts'
import { abortIfRequested, digest, directions, record, recordError, syncStore, transferId, usingTransfer,
  validPlatform, validPlugin, validToken, type PluginCloud, type PluginRoundSummary } from './plugin-sync-common.mts'

interface Artifact { token: string; format: 'asar' | 'zip'; hasSidecar: boolean }
interface Entry {
  name: string
  generation: number
  kind: 'removed' | 'market' | 'private'
  packages?: Record<string, Artifact>
}
interface Manifest { version: 2; entries: Entry[] }
interface Observation {
  generation: number
  identity: string | null
  kind: Entry['kind']
  artifact?: string
}
interface State {
  version: 2
  migrated: boolean
  observations: [string, Observation][]
  garbage: { platform: string; artifact: Artifact }[]
}

const validArtifact = (v: any): v is Artifact => validToken(v?.token) &&
  (v.format === 'asar' || v.format === 'zip') && typeof v.hasSidecar === 'boolean' && (!v.hasSidecar || v.format === 'asar')

function parseManifestV2(raw: any): Manifest {
  if (raw?.version !== 2 || !Array.isArray(raw.entries)) throw new Error('不支持此云端插件清单版本')
  const seen = new Set<string>()
  for (const entry of raw.entries) {
    if (!validPlugin(entry?.name) || seen.has(entry.name) || !Number.isSafeInteger(entry.generation) || entry.generation < 1 ||
        !['removed', 'market', 'private'].includes(entry.kind)) throw new Error('云端插件清单记录无效')
    if (entry.kind === 'private' && (!entry.packages || typeof entry.packages !== 'object' || Array.isArray(entry.packages) ||
        !Object.keys(entry.packages).length || Object.entries(entry.packages).some(([platform, pkg]) => !validPlatform(platform) || !validArtifact(pkg)))) {
      throw new Error('云端私有插件包记录无效')
    }
    if (entry.kind !== 'private' && entry.packages !== undefined) throw new Error('云端插件清单含无效的包引用')
    seen.add(entry.name)
  }
  return raw
}

function readState(raw: any): State {
  if (raw === undefined) return { version: 2, migrated: false, observations: [], garbage: [] }
  if (raw?.version !== 2 || typeof raw.migrated !== 'boolean' || !Array.isArray(raw.observations) || !Array.isArray(raw.garbage) ||
      raw.observations.some((r: any) => !Array.isArray(r) || !validPlugin(r[0]) || !Number.isSafeInteger(r[1]?.generation) ||
        r[1].generation < 1 || !['removed', 'market', 'private'].includes(r[1].kind) ||
        !((typeof r[1].identity === 'string' && r[1].identity) || r[1].identity === null) ||
        (r[1].kind === 'removed' && r[1].identity !== null) ||
        (r[1].artifact !== undefined && (r[1].kind !== 'private' || !validToken(r[1].artifact)))) ||
      new Set(raw.observations.map((r: [string, Observation]) => r[0])).size !== raw.observations.length ||
      raw.garbage.some((r: any) => typeof r?.platform !== 'string' || !validPlatform(r.platform) || !validArtifact(r.artifact))) {
    throw new Error('本机插件安装同步状态无效')
  }
  return raw
}

const listEntries = (entries: Map<string, Entry>) => [...entries.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
const referenced = (entry?: Entry) => Object.entries(entry?.packages || {}).map(([platform, artifact]) => ({ platform, artifact }))
const artifactPath = (root: string, platform: string, artifact: Artifact) => joinRemote(root, 'packages/' + platform + '/' + artifact.token + '.' + artifact.format)
const same = (a?: Entry, b?: Entry) => digest(a ?? null) === digest(b ?? null)

export async function syncInstallations(opts: {
  cfg: EngineCfg; dir: DirCfg; handlers: SyncHandlers; cloud: PluginCloud; call: PluginSyncCall
  snapshot: PluginSnapshot; summary: PluginRoundSummary; dryRun: boolean
}) {
  const { cfg, dir, handlers, cloud, call, snapshot, summary, dryRun } = opts
  const mode = directions(dir, handlers)
  const root = dir.remotePath
  const file = joinRemote(root, 'installed.json')
  const platform = snapshot.platform
  const store = await syncStore(cfg, dir)
  if (!store.loadedOk || !store.metaLoadedOk) throw new Error('本机插件同步基线损坏，已暂停安装和卸载')
  const state = readState(store.meta.installedSync)
  if (!snapshot.registryPresent && (state.observations.some(([, o]) => o.identity !== null) || mode.sendFull)) {
    throw new Error('未读到原有的插件安装登记，已暂停安装和卸载')
  }
  const observed = new Map(state.observations)
  const installed = new Map(snapshot.installed.map(entry => [entry.name, entry.identity]))
  const read = () => cloud.read(file, parseManifestV2)
  let current = await read()
  const entriesOf = () => new Map((current.value?.entries || []).map(e => [e.name, e]))
  let entries = entriesOf()
  // A missing manifest after successful sync is ambiguous. Do not rebuild it by reinstalling old state.
  if (!current.value && state.observations.length) throw new Error('云端安装清单已丢失。请从云端备份恢复 installed.json，或选择新的云端文件夹')
  const save = async () => {
    if (dryRun) return
    const previous = store.meta.installedSync
    store.meta.installedSync = { ...state, observations: [...observed], garbage: [...state.garbage] }
    try { await store.saveMeta() } catch (error) { store.meta.installedSync = previous; throw error }
  }
  const observe = async (entry: Entry, identity: string | null, artifact?: string) => {
    const next: Observation = { generation: entry.generation, identity, kind: entry.kind, ...(artifact ? { artifact } : {}) }
    const previous = observed.get(entry.name)
    if (digest(previous ?? null) === digest(next)) return
    observed.set(entry.name, next)
    try { await save() } catch (error) {
      if (previous) observed.set(entry.name, previous)
      else observed.delete(entry.name)
      throw error
    }
  }
  async function refresh() {
    current = await read()
    if (!current.value && entries.size) throw new Error('同步期间云端安装清单已丢失')
    entries = entriesOf()
  }
  async function update(name: string, decide: (entry?: Entry) => Entry | undefined) {
    for (let attempt = 0; attempt < 6; attempt++) {
      abortIfRequested(cfg)
      const previous = entries.get(name)
      const next = decide(previous)
      if (!next || same(next, previous)) return false
      if (dryRun) { entries.set(name, next); return true }
      const proposed = new Map(entries).set(name, next)
      const newTokens = new Set(referenced(next).map(r => r.artifact.token))
      const retired = referenced(previous).filter(r => !newTokens.has(r.artifact.token))
      // Store retirement intent before the CAS. A later cleanup rechecks the live manifest.
      for (const r of retired) if (!state.garbage.some(g => g.artifact.token === r.artifact.token)) state.garbage.push(r)
      if (retired.length) await save()
      if (await cloud.write(file, current, { version: 2, entries: listEntries(proposed) })) {
        await refresh()
        return true
      }
      await refresh()
    }
    throw new Error('其他设备正在更新安装清单，请稍后重试')
  }
  if (!state.migrated && mode.send && !mode.supplement) {
    for (const removed of await legacyRemovals(cloud, dir, snapshot)) {
      // 旧版卸载可以阻止另一台设备刚迁移的初始记录，不能覆盖已确认的新版重装。
      if (await update(removed.name, now => !now ? removed :
        now.generation === 1 && now.kind !== 'removed' ? { ...removed, generation: now.generation } : undefined)) {
        record(summary, { op: 'delete-remote', rel: '插件/' + removed.name })
      }
    }
    state.migrated = true
    await save()
  }
  const additions = new Map<string, string>()
  const names = new Set([...installed.keys(), ...entries.keys(), ...observed.keys()])
  summary.totalFiles += names.size
  for (const name of names) {
    abortIfRequested(cfg)
    const rel = '插件/' + name
    try {
      let entry = entries.get(name)
      let local = installed.get(name) ?? null
      const priorObservation = observed.get(name)
      // 已登记的本机插件与活动清单关联后，即使市场暂时不可用，也能识别随后的本机卸载。
      if (!dryRun && !observed.has(name) && local !== null && entry && entry.kind !== 'removed') {
        await observe(entry, local, entry.packages?.[platform]?.token)
      }
      const baseline = observed.get(name)
      const advanced = !!entry && !!baseline && entry.generation > baseline.generation
      const reinstall = local !== null && baseline?.kind === 'removed' && baseline.identity === null &&
        entry?.kind === 'removed' && entry.generation === baseline.generation
      const outgoingRemoval = mode.send && !mode.supplement && local === null && entry && entry.kind !== 'removed' &&
        (mode.sendFull || (baseline?.identity != null && baseline.generation === entry.generation))
      if (outgoingRemoval && entry) {
        const generation = entry.generation
        if (await update(name, now => now?.generation === generation && now.kind !== 'removed'
          ? { name, generation, kind: 'removed' } : undefined)) {
          record(summary, { op: 'delete-remote', rel })
        }
        entry = entries.get(name)
      }

      // A stale local installation can never publish through a tombstone. Reinstallation is
      // recognized after this device has observed the uninstall and an empty local slot.
      if (mode.send && local !== null && (!entry || (!mode.supplement && (reinstall || entry.kind !== 'removed')))) {
        // 云端已经开启下一代时，不用旧安装覆盖它。显式推送覆盖时以本机为准。
        const awaitingPackage = !mode.sendFull && (advanced || (entry?.kind === 'private' && baseline?.identity === local &&
          baseline.artifact !== entry.packages?.[platform]?.token && !!entry.packages?.[platform]))
        if (!awaitingPackage) {
          const market = await call<string>({ op: 'market', name })
          if (!['available', 'not_found', 'unsupported_platform'].includes(market)) throw new Error('插件市场响应无效')
          const initial = entry
          const generation = initial ? initial.generation + (reinstall ? 1 : 0) : 1
          if (!Number.isSafeInteger(generation)) throw new Error('插件安装代次已超出范围')
          const eligible = (now?: Entry) => initial ? now?.generation === initial.generation && now.kind !== 'removed' ||
            (reinstall && now?.generation === initial.generation && now.kind === 'removed') : !now
          const expected = local
          if (market === 'available' || market === 'unsupported_platform') {
            // 新增市场插件在本轮末尾一次性写入清单，不逐个重传整个文件。
            if (!initial) { additions.set(name, expected); continue }
            // 已被市场收录就只发布记录，当前设备的下载限制不影响其他平台。
            if (await update(name, now => eligible(now) && now?.kind !== 'market' ? { name, generation, kind: 'market' } : undefined)) {
              record(summary, { op: 'upload', rel })
            }
          } else if (!initial || reinstall || initial.kind === 'market' || !initial.packages?.[platform] ||
              (mode.sendFull && (priorObservation?.identity !== local || priorObservation.artifact !== initial.packages[platform].token)) ||
              (baseline?.identity != null && baseline.identity !== local)) {
            // 完整上传安装包和配套文件后，才在清单中发布引用。
            if (dryRun) {
              record(summary, { op: 'upload', rel })
              continue
            }
            const workspace = await call<string>({ op: 'workspace' })
            const artifact = await call<Artifact>({ op: 'export', name, expected })
            if (!validArtifact(artifact)) throw new Error('宿主导出的私有包无效')
            const remote = artifactPath(root, platform, artifact)
            await usingTransfer(workspace, artifact.token, async staged => {
              // 先持久化回收意图，保证第二个文件上传中断后也能回收第一个文件。
              state.garbage.push({ platform, artifact })
              await save()
              const bytes = await cloud.upload(remote, staged)
              const sidecarBytes = artifact.hasSidecar ? await cloud.upload(remote + '.unpacked.zip', staged + '.unpacked.zip') : 0
              const published = await update(name, now => eligible(now) &&
                (same(initial, now) || (initial?.kind === 'private' && now?.kind === 'private' &&
                  initial.packages?.[platform]?.token === now.packages?.[platform]?.token))
                ? { name, generation, kind: 'private', packages: { ...now?.packages, [platform]: artifact } } : undefined)
              if (published) {
                record(summary, { op: 'upload', rel, bytes: bytes + sidecarBytes })
                if (entries.get(name)?.packages?.[platform]?.token === artifact.token) await observe(entries.get(name)!, expected, artifact.token)
              }
            })
          }
          entry = entries.get(name)
        }
      }
      if (!entry) continue
      const artifact = entry.packages?.[platform]
      if (entry.kind === 'removed') {
        if (local !== null && mode.receive && !mode.supplement) {
          if (!dryRun) {
            const planned = entry
            await refresh()
            if (!same(planned, entries.get(name))) continue
            const result = await call<{ success: boolean; error?: string }>({ op: 'remove', name, expected: local })
            if (!result?.success) throw new Error(result?.error || '宿主未完成卸载')
          }
          record(summary, { op: 'delete-local', rel })
          if (!dryRun) summary.registry.removed.push(name)
          local = null
        }
        if (local === null) await observe(entry, null)
        continue
      }
      const latestObservation = observed.get(name)
      const privateChanged = !!artifact && (advanced ||
        (latestObservation?.identity === local && latestObservation.artifact !== artifact.token))
      const updatePrivate = !!artifact && (mode.receiveFull
        ? priorObservation?.identity !== local || priorObservation.artifact !== artifact.token
        : !mode.supplement && privateChanged)
      if (mode.receive && (local === null || updatePrivate)) {
        if (local === null && baseline?.identity != null && baseline.generation === entry.generation && !mode.receiveFull && !mode.supplement) continue
        const source = await call<string>({ op: 'market', name })
        if (source !== 'available' && source !== 'not_found' && source !== 'unsupported_platform') throw new Error('插件市场响应无效')
        if (source === 'not_found' && entry.kind === 'private' && !artifact) {
          summary.warnings.push('「' + name + '」没有适合此平台的私有包')
          continue
        }
        if (source === 'unsupported_platform' || (entry.kind === 'market' && source !== 'available')) {
          summary.warnings.push('此设备暂时无法从市场安装「' + name + '」')
          continue
        }
        if (dryRun) { record(summary, { op: 'download', rel }); continue }
        const planned = entry
        const install = async (request: Record<string, unknown> & { op: string }) => {
          await refresh()
          if (!same(planned, entries.get(name))) return false
          abortIfRequested(cfg)
          const result = await call<{ success: boolean; error?: string; identity?: string }>({ ...request, name, expected: local })
          if (!result?.success || !result.identity) throw new Error(result?.error || '宿主未完成安装')
          local = result.identity
          await observe(planned, local, artifact?.token)
          summary.registry.adopted.push(name)
          return true
        }
        if (artifact && source === 'not_found') {
          const workspace = await call<string>({ op: 'workspace' })
          const token = transferId()
          const remote = artifactPath(root, platform, artifact)
          await usingTransfer(workspace, token, async staged => {
            const bytes = await cloud.download(remote, staged)
            const sidecar = artifact.hasSidecar ? await cloud.download(remote + '.unpacked.zip', staged + '.unpacked.zip') : 0
            if (await install({ op: 'install-package', token, format: artifact.format, hasSidecar: artifact.hasSidecar })) {
              record(summary, { op: 'download', rel, bytes: bytes + sidecar })
            }
          })
        } else if (await install({ op: 'install-market' })) record(summary, { op: 'download', rel })
      } else if (local !== null && !privateChanged && (!mode.supplement || !baseline || baseline.identity === local)) {
        // 补齐缺项时，保留尚未上传的本机换装和未下载的云端更新。
        await observe(entry, local, artifact?.token)
      }
    } catch (error) {
      abortIfRequested(cfg)
      recordError(summary, rel, error)
    }
  }
  if (additions.size) {
    // 在市场查询及包传输后复核本机登记。并发设备已发布的记录（尤其是卸载）不可覆盖。
    const latest = await call<PluginSnapshot>({ op: 'snapshot' })
    if (!latest.registryPresent) throw new Error('无法复核本机插件安装登记')
    const active = new Map(latest.installed.map(item => [item.name, item.identity]))
    for (const [name, identity] of additions) if (active.get(name) !== identity) additions.delete(name)
    for (let attempt = 0; attempt < 6; attempt++) {
      abortIfRequested(cfg)
      const proposed = new Map(entries)
      for (const name of additions.keys()) {
        if (!entries.has(name)) proposed.set(name, { name, kind: 'market', generation: 1 })
      }
      if (proposed.size === entries.size) break
      const manifest: Manifest = { version: 2, entries: listEntries(proposed) }
      if (dryRun || await cloud.write(file, current, manifest)) {
        record(summary, { op: 'upload', rel: 'installed.json', bytes: Buffer.byteLength(JSON.stringify(manifest)) })
        entries = proposed
        break
      }
      if (attempt === 5) throw new Error('其他设备正在更新安装清单，请稍后重试')
      await refresh()
    }
    for (const [name, identity] of additions) {
      const entry = entries.get(name)
      if (entry?.kind === 'market') observed.set(name, { generation: entry.generation, identity, kind: entry.kind })
    }
    await save()
  }
  if (!dryRun && mode.send && state.garbage.length) {
    await refresh()
    const live = new Set([...entries.values()].flatMap(e => referenced(e).map(r => r.artifact.token)))
    const remaining: State['garbage'] = []
    for (const item of state.garbage) {
      if (live.has(item.artifact.token)) continue
      try {
        const remote = artifactPath(root, item.platform, item.artifact)
        await cloud.remove(remote)
        if (item.artifact.hasSidecar) await cloud.remove(remote + '.unpacked.zip')
      } catch (error) {
        remaining.push(item)
        recordError(summary, '清理云端私有插件包', error)
      }
    }
    state.garbage = remaining
    await save()
  }
}
