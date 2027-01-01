import { openDirStore } from './store.mts'
import { joinRemote } from './svc/dav-parse.mts'
import { validPlugin, type PluginCloud } from './plugin-sync-common.mts'
import { ztoolsPlatformKey } from './ztools-plugins.mts'
import type { PluginSnapshot } from './plugin-sync-host.mts'
import type { DirCfg } from './svc/base.mts'

interface Identity { name: string; entity: string }
interface Change extends Identity { revision: number; removed: boolean }
interface LegacyRegistry { records: Identity[]; changes: Change[] }

const validIdentity = (r: any): r is Identity => validPlugin(r?.name) && typeof r.entity === 'string' &&
  !!r.entity && !/^[.]|[\\/:]/.test(r.entity) && r.entity !== 'ztools-plugins.registry.json'

function changes(raw: any): Change[] {
  const result = new Map<string, Change>()
  for (const item of Array.isArray(raw) ? raw : []) {
    const { revision, removed } = item ?? {}
    if (!validIdentity(item) || !Number.isSafeInteger(revision) || revision < 1 || typeof removed !== 'boolean') continue
    const prev = result.get(item.name)
    if (!prev || revision > prev.revision || (revision === prev.revision && removed)) {
      result.set(item.name, { name: item.name, entity: item.entity, revision, removed })
    }
  }
  return [...result.values()]
}

/** 只读旧版本已确认的卸载记录，不根据磁盘残留或旧安装清单恢复任何插件。 */
export async function legacyRemovals(cloud: PluginCloud, dir: DirCfg, snapshot: PluginSnapshot) {
  const root = joinRemote(dir.remotePath.replace(/\/v2$/, ''), ztoolsPlatformKey(snapshot.platform.split('-')[0]))
  const old = await cloud.read(joinRemote(root, 'ztools-plugins.registry.json'), (raw: any): LegacyRegistry => {
    if (raw?.version !== 1 || !Array.isArray(raw.records)) throw new Error('旧版插件清单无效，无法确认历史卸载状态')
    return { records: raw.records.filter(validIdentity), changes: changes(raw.changes) }
  })
  if (!old.value) return []
  const store = await openDirStore({ localPath: dir.localPath, remotePath: root })
  const prior = store.loadedOk && store.metaLoadedOk && snapshot.registryPresent
    ? store.meta.pluginRegistry as { installed?: unknown; changes?: unknown } | undefined : undefined
  const previous: Identity[] = Array.isArray(prior?.installed) ? prior.installed.filter(validIdentity) : []
  const installed = new Set(snapshot.installed.map(r => r.name))
  const localChanges = new Map(changes(prior?.changes).map(c => [c.name, c]))
  const result = new Map<string, number>()
  for (const event of old.value.changes) {
    if (!event.removed) continue
    const seen = localChanges.get(event.name)
    // 旧版已观察到该次卸载且当时为空，当前有登记即为用户主动重装。
    const reinstalled = installed.has(event.name) && !previous.some(p => p.name === event.name) &&
      seen?.removed && seen.revision === event.revision && seen.entity === event.entity
    if (!reinstalled) result.set(event.name, event.revision)
  }
  // 旧版本基线没有服务器标识。仅采纳与旧云端清单同名、同实体且没有新一代重装的记录。
  for (const record of old.value.records) {
    if (installed.has(record.name) || result.has(record.name)) continue
    const seen = localChanges.get(record.name)
    const remote = old.value.changes.find(c => c.name === record.name)
    if (remote && remote.revision > (seen?.revision ?? 0)) continue
    if (previous.some(p => p.name === record.name && p.entity === record.entity) ||
        (seen?.removed && seen.entity === record.entity)) result.set(record.name, seen?.revision ?? 1)
  }
  return [...result].map(([name, generation]) => ({ name, generation, kind: 'removed' as const }))
}
