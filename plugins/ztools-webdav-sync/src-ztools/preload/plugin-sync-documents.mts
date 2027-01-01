import { listRemoteSafe } from './svc/dav.mts'
import { joinRemote } from './svc/dav-parse.mts'
import { davRequest } from './svc/net.mts'
import type { DirCfg, EngineCfg, EnginePrefs, SyncHandlers } from './svc/base.mts'
import type { PluginDocument, PluginSnapshot, PluginSyncCall } from './plugin-sync-host.mts'
import { abortIfRequested, checkStatus, validDocId, digest, directions, record, recordError, syncStore, transferId,
  type PluginCloud, type PluginRoundSummary } from './plugin-sync-common.mts'

interface DocumentEntry { version: 1; id: string; value: PluginDocument | null }
interface DocumentState { local: string | null; remote: string | null; rev?: string; etag?: string }
type DocumentReader = { rev: string; value: PluginDocument | null; deleted?: boolean } | null

/** Use stable labels for the virtual row, without losing IDs that differ in case or Unicode normalization. */
export const DOCUMENTS = '插件文档'
export const documentsPath = (root: string, account: string | null) => joinRemote(root, 'documents/' + digest(account))
export const documentsDir = (dir: DirCfg, account: string | null): DirCfg => ({ ...dir, remotePath: documentsPath(dir.remotePath, account) })
const documentRel = (id: string) => id.slice('PLUGIN/'.length) + ' [' + digest(id).slice(0, 12) + ']'

function parseDocument(raw: any, file: string): DocumentEntry {
  if (raw?.version !== 1 || !validDocId(raw.id) || digest(raw.id) + '.json' !== file ||
    (raw.value !== null && (!raw.value?.doc || typeof raw.value.doc !== 'object' || Array.isArray(raw.value.doc) || raw.value.doc._id !== raw.id ||
      (raw.value.attachment !== undefined && (typeof raw.value.attachment?.type !== 'string' || typeof raw.value.attachment?.base64 !== 'string'))))) {
    throw new Error('云端插件文档无效')
  }
  return raw
}

/** Synchronize account documents as independently guarded values. Null is an explicit deletion. */
export async function syncDocuments(opts: {
  cfg: EngineCfg; dir: DirCfg; prefs: EnginePrefs; handlers: SyncHandlers; cloud: PluginCloud
  call: PluginSyncCall; snapshot: PluginSnapshot; summary: PluginRoundSummary; dryRun: boolean
}) {
  const { cfg, dir, prefs, handlers, cloud, call, snapshot: { account }, summary, dryRun } = opts
  const mode = directions(dir, handlers)
  const store = await syncStore(cfg, documentsDir(dir, account))
  const root = documentsPath(dir.remotePath, account)
  const saved = store.meta.documentSync
  const validHash = (value: unknown) => value === null || (typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))
  if (!store.loadedOk || !store.metaLoadedOk || (saved !== undefined && (!Array.isArray(saved) || saved.some(row =>
    !Array.isArray(row) || !validDocId(row[0]) || !validHash(row[1]?.local) || !validHash(row[1]?.remote) ||
    (row[1].rev !== undefined && typeof row[1].rev !== 'string') ||
    (row[1].etag !== undefined && typeof row[1].etag !== 'string'))))) {
    throw new Error('本机插件文档基线损坏，已暂停同步')
  }
  const baselines = new Map<string, DocumentState>(saved as [string, DocumentState][] | undefined)
  if (Array.isArray(saved) && baselines.size !== saved.length) throw new Error('本机插件文档基线包含重复记录')
  const localDocs = await call<{ id: string; rev: string }[]>({ op: 'documents', account })
  if (!Array.isArray(localDocs) || localDocs.some(row => !validDocId(row?.id) || typeof row.rev !== 'string')) throw new Error('宿主返回的插件文档清单无效')
  const localIds = new Map(localDocs.map(row => [digest(row.id) + '.json', row.id]))
  const localRevs = new Map(localDocs.map(row => [row.id, row.rev]))
  const cloudRoot = await davRequest(cfg, 'PROPFIND', root, { isCollection: true, headers: { Depth: '0' } })
  const cloudFiles = new Map<string, string>()
  if (cloudRoot.status !== 404) {
    checkStatus(cloudRoot.status, '无法访问云端插件文档')
    const listing = await listRemoteSafe(cfg, root, false, rel => !/^[a-f0-9]{64}\.json$/.test(rel))
    if (!listing.complete) throw new Error('云端插件文档清单不完整，本轮跳过文档同步')
    for (const [rel, item] of listing.files) if (!item.isDir) cloudFiles.set(rel, item.etag || '')
  }
  let remaining: 'local' | 'remote' | 'both' | undefined
  const observe = async (id: string, local: string | null, remote: string | null, rev?: string, etag?: string) => {
    if (dryRun) return
    const previous = baselines.get(id)
    if (previous?.local === local && previous.remote === remote && previous.rev === rev && previous.etag === etag) return
    const oldMeta = store.meta.documentSync
    baselines.set(id, { local, remote, rev, etag })
    store.meta.documentSync = [...baselines]
    try { await store.saveMeta() } catch (error) {
      store.meta.documentSync = oldMeta
      if (previous) baselines.set(id, previous)
      else baselines.delete(id)
      throw error
    }
  }
  const settle = async (rel: string) => {
    if (!dryRun && store.clearPending(rel)) await store.savePendings()
  }
  const known = new Map([...baselines].map(([id]) => [digest(id) + '.json', id]))
  const files = new Set([...localIds.keys(), ...cloudFiles.keys(), ...known.keys()])
  summary.totalFiles += files.size
  for (const file of files) {
    abortIfRequested(cfg)
    let label = DOCUMENTS + '/' + (localIds.get(file) || known.get(file) || file)
    try {
      const indexedId = localIds.get(file) || known.get(file)
      const indexedBaseline = indexedId && baselines.get(indexedId)
      const etag = cloudFiles.get(file)
      if (indexedId && indexedBaseline && !mode.sendFull && !mode.receiveFull && !store.getPending(documentRel(indexedId)) &&
          indexedBaseline.rev === localRevs.get(indexedId) && indexedBaseline.etag === etag &&
          !!etag && /^"[^"\x00-\x20\x7f]+"$/.test(etag) && indexedBaseline.local === indexedBaseline.remote) continue
      const remote = joinRemote(root, file)
      const before = await cloud.read(remote, raw => parseDocument(raw, file))
      const id = before.value?.id ?? localIds.get(file) ?? known.get(file)
      if (!id) continue
      const rel = documentRel(id)
      label = DOCUMENTS + '/' + rel
      const baseline = baselines.get(id)
      const local = await call<DocumentReader>({ op: 'read-document', account, id })
      // Attachment metadata may have arrived through ZTools cloud before its bytes.
      if (local && local.value === null && !local.deleted) {
        summary.warnings.push('「' + label + '」的本地附件尚未就绪')
        continue
      }
      const current = local?.value ?? null
      const other = before.value?.value ?? null
      const localHash = current && digest(current)
      const remoteHash = other && digest(other)
      if (localHash === remoteHash && (before.value || !baseline || baseline.local === null)) {
        await observe(id, localHash, remoteHash, local?.rev, before.etag ?? undefined)
        await settle(rel)
        continue
      }
      const localChanged = baseline ? baseline.local !== localHash : !!current
      // A raw 404 is not an authoritative deletion. Only a versioned tombstone can remove local data.
      const remoteChanged = before.value !== null && (baseline ? baseline.remote !== remoteHash : !!other || !!current)
      let choice: 'local' | 'remote' | 'both' | undefined
      if (mode.sendFull) choice = 'local'
      else if (mode.receiveFull) { if (before.value) choice = 'remote' }
      else if (mode.supplement) {
        if (mode.send && current && before.value === null) choice = 'local'
        else if (mode.receive && other && !current) choice = 'remote'
      } else if (localChanged && remoteChanged && mode.send && mode.receive) {
        summary.conflicts++
        const localStat = { size: current ? Buffer.byteLength(JSON.stringify(current)) : 0, mtimeMs: 0, fingerprint: digest([local?.rev ?? null, localHash]) }
        const remoteStat = { size: before.size, mtimeMs: 0, etag: before.etag || '' }
        const pending = store.getPending(rel)
        const selected = pending?.local.fingerprint === localStat.fingerprint && before.etag && pending.remote.etag === before.etag ? pending.choice : undefined
        if (selected === 'local' || selected === 'remote' || selected === 'both') choice = selected
        else if (remaining) choice = remaining
        else if (prefs.conflictStrategy !== 'ask') choice = prefs.conflictStrategy
        else if (!dryRun && handlers.onConflict) {
          const result = await handlers.onConflict({ dirId: dir.id || '', rel: label, local: localStat, remote: remoteStat })
          if (result === 'local' || result === 'remote' || result === 'both') choice = result
          else if (result && typeof result === 'object') {
            choice = result.choice
            if (result.applyToRemaining) remaining = choice
          }
        }
        if (!choice) {
          summary.deferredConflicts++
          if (!dryRun) {
            store.setPending(rel, { local: localStat, remote: remoteStat, createdAt: pending?.createdAt ?? Date.now() })
            await store.savePendings()
          }
          continue
        }
        if (summary.__syncOps.length < 500) summary.__syncOps.push({ op: 'conflict', rel: label, choice })
      } else if (mode.send && (localChanged && !remoteChanged || current && !before.value)) choice = 'local'
      else if (mode.receive && remoteChanged && (!localChanged || !current && !baseline)) choice = 'remote'
      if (!choice) continue
      if (choice === 'local' || choice === 'both') {
        const next: DocumentEntry = { version: 1, id, value: current }
        if (!dryRun) {
          // Keep both versions without creating unexpected keys in a plugin's own database.
          if (choice === 'both' && before.value) {
            const copies = joinRemote(dir.remotePath, 'document-conflicts/' + digest(account))
            const token = transferId() + '.json'
            await cloud.ensureDirectory(copies)
            if (!await cloud.write(joinRemote(copies, token), { value: null, etag: null, size: 0 }, before.value)) {
              throw new Error('未能保存云端文档冲突副本')
            }
          }
          await cloud.ensureDirectory(root)
          const confirm = await call<DocumentReader>({ op: 'read-document', account, id })
          if (confirm?.rev !== local?.rev || (confirm && !confirm.value && !confirm.deleted)) throw new Error('同步期间本地插件文档已变化')
          if (!await cloud.write(remote, before, next)) throw new Error('同步期间云端插件文档已变化，请稍后重试')
        }
        record(summary, current ? { op: 'upload', rel: label, bytes: Buffer.byteLength(JSON.stringify(next)) } : { op: 'delete-remote', rel: label })
        await observe(id, localHash, localHash)
      } else {
        if (!dryRun) {
          const latest = await cloud.read(remote, raw => parseDocument(raw, file))
          if (latest.etag !== before.etag || digest(latest.value) !== digest(before.value)) throw new Error('同步期间云端插件文档已变化，请稍后重试')
          await call({ op: 'write-document', account, id, expected: local?.rev ?? null, value: other })
        }
        record(summary, other ? { op: 'download', rel: label, bytes: before.size } : { op: 'delete-local', rel: label })
        await observe(id, remoteHash, remoteHash)
      }
      await settle(rel)
    } catch (error) {
      abortIfRequested(cfg)
      recordError(summary, label, error)
    }
  }
}
