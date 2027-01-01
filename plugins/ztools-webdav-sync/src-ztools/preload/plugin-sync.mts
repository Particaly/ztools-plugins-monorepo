import { getHostPorts } from './host.mts'
import { openPluginSync, type PluginSnapshot } from './plugin-sync-host.mts'
import { syncInstallations } from './plugin-sync-installations.mts'
import { DOCUMENTS, documentsDir, syncDocuments } from './plugin-sync-documents.mts'
import { abortIfRequested, cloudIO, createPluginSummary, recordError, syncStore } from './plugin-sync-common.mts'
import { fsp, type DirCfg, type EngineCfg, type EnginePrefs, type SyncHandlers } from './svc/base.mts'
import { joinRemote } from './svc/dav-parse.mts'
import { networkFailure } from './svc/net.mts'

export interface DataSection { prefix: string; dir: DirCfg }

/** 凭据、状态和同步日志留在运行同步的设备上。两侧扫描都调用此规则。 */
export function isOwnData(rel: string): boolean {
  const top = rel.split('/')[0].normalize('NFKC').toLowerCase().replace(/[. ]+$/, '')
  return /^(?:webdav-sync(?:__dev)?|webdav~[0-9]+|we[0-9a-f]{4}~[0-9]+)$/.test(top)
}

export function dataSections(dir: DirCfg, snapshot: PluginSnapshot): DataSection[] {
  return ([['plugins-data', snapshot.pluginData], ['ztools-shared', snapshot.sharedData]] as const).map(([prefix, localPath]) => ({
    prefix, dir: { id: dir.id + '/' + prefix, mode: dir.mode, localPath, remotePath: joinRemote(dir.remotePath, prefix) },
  }))
}

/** 通过当前连接和账号定位待处理记录，不能将旧连接的决策用于新连接。 */
export async function pluginDecisionStores(dir: DirCfg, cfg?: Pick<EngineCfg, 'serverUrl' | 'username'>) {
  if (!cfg?.serverUrl) return []
  const ports = getHostPorts()
  const stored = ports.config?.getItem<any>('webdav-sync:data')
  const prefs = (typeof stored === 'string' ? JSON.parse(stored) : stored)?.prefs
  const withDocuments = !!ports.syncAdapter || prefs?.ztoolsPluginDocuments === true
  const host = await openPluginSync(true, false, withDocuments)
  if (!host) return []
  try {
    const sections = dataSections(dir, host.snapshot)
    if (withDocuments) {
      await host.loadAccount()
      sections.push({ prefix: DOCUMENTS, dir: documentsDir(dir, host.snapshot.account) })
    }
    return await Promise.all(sections.map(async section => ({ prefix: section.prefix, store: await syncStore(cfg, section.dir) })))
  } finally { await host.close() }
}

type FileRound = (cfg: EngineCfg, dir: DirCfg, prefs: EnginePrefs, handlers: SyncHandlers,
  options: { protectedRel: (rel: string) => boolean; allowMissingRoot: boolean }) => Promise<any>

/** 同步各类数据，某一部分失败时保留其余已完成的操作。 */
export async function syncPlugins(cfg: EngineCfg, dir: DirCfg, prefs: EnginePrefs, handlers: SyncHandlers, files: FileRound) {
  const dryRun = handlers?.hints?.dryRun === true
  const summary = { ...createPluginSummary(dryRun), rootLostHeld: 0, deleteHeld: 0, deleteKept: 0, deleteRestored: 0,
    deleteRootGuard: 0, dirsPrunedLocal: 0, dirsPrunedRemote: 0, renamedLocal: 0, renamedRemote: 0, openIntents: 0 }
  const withDocuments = prefs.ztoolsPluginDocuments === true
  const host = await openPluginSync(dryRun, true, withDocuments)
  if (!host) return { ...summary, permissionWait: true }
  try {
    const originalAbort = cfg.__wdsyncAbort
    cfg = { ...cfg, __wdsyncAbort: () => !!(originalAbort?.() || handlers?.shouldAbort?.()) }
    abortIfRequested(cfg)
    handlers?.onProgress?.({ phase: 'scan', filesDone: 0, filesTotal: 0, bytesDone: 0, bytesTotal: 0 })
    const opts = { ...host, cfg, dir, prefs, handlers, cloud: cloudIO(cfg, dir.remotePath, dryRun), summary, dryRun }
    const failed = new Set<'network' | 'other'>()
    const merge = (prefix: string, result: any) => {
      for (const key of ['uploaded', 'downloaded', 'deleted', 'conflicts', 'deferredConflicts', 'adopted', 'bytesUp', 'bytesDown',
        'totalFiles', 'rootLostHeld', 'deleteHeld', 'deleteKept', 'deleteRestored', 'deleteRootGuard', 'dirsPrunedLocal', 'dirsPrunedRemote',
        'renamedLocal', 'renamedRemote', 'openIntents', 'errorsDropped'] as const) summary[key] += Number(result[key]) || 0
      if (result.tier === 'A' && summary.tier !== 'C') summary.tier = 'A'
      if (result.tier === 'C') summary.tier = 'C'
      for (const warning of result.warnings ?? []) if (summary.warnings.length < 50) summary.warnings.push(prefix + '：' + warning)
      for (const error of result.errors ?? []) recordError(summary, prefix, error)
      for (const op of result.__syncOps ?? []) {
        if (summary.__syncOps.length >= 500) break
        summary.__syncOps.push({ ...op, rel: prefix + '/' + op.rel, ...(op.from ? { from: prefix + '/' + op.from } : {}) })
      }
    }
    const attempt = async (prefix: string, work: () => Promise<void>) => {
      const before = summary.errors.length + summary.errorsDropped
      try { abortIfRequested(cfg); await work() } catch (error: any) {
        if (error?.__wdsyncCrash) throw error
        if (error?.summary) merge(prefix, error.summary)
        if (error?.code === 'ABORTED' || cfg.__wdsyncAbort?.()) throw Object.assign(error, { code: 'ABORTED', summary })
        if (summary.errors.length + summary.errorsDropped === before) recordError(summary, prefix, error)
        const cls = error?.summary?.failureClass || error?.failureClass
        if (cls === 'network' || cls === 'mixed' || networkFailure(error)) failed.add('network')
        if (cls !== 'network' && !networkFailure(error)) failed.add('other')
      }
    }
    await attempt('插件安装清单', () => syncInstallations(opts))
    for (const { prefix, dir: section } of dataSections(dir, host.snapshot)) {
      await attempt(prefix, async () => {
        const store = await syncStore(cfg, section)
        const stat = await fsp.lstat(section.localPath).catch(error => { if (error.code === 'ENOENT') return null; throw error })
        if (stat && !stat.isDirectory()) throw new Error('宿主数据路径不是普通文件夹')
        const missing = !stat && !store.entries.size
        if (missing && !dryRun) await fsp.mkdir(section.localPath, { recursive: true })
        const result = await files(cfg, section, prefs, {
          ...handlers,
          shouldAbort: cfg.__wdsyncAbort!,
          hints: handlers?.hints && { ...handlers.hints, dirtyPaths: undefined, watcherKey: undefined },
          onProgress: handlers?.onProgress && (p => handlers.onProgress!({ ...p,
            ...(p.currentFile ? { currentFile: prefix + '/' + p.currentFile } : {}) })),
          onConflict: handlers?.onConflict && (info => handlers.onConflict!({ ...info, dirId: dir.id || '', rel: prefix + '/' + info.rel })),
        }, { protectedRel: isOwnData, allowMissingRoot: missing && dryRun })
        merge(prefix, result)
      })
    }
    if (withDocuments) await attempt(DOCUMENTS, async () => {
      await host.loadAccount()
      await syncDocuments(opts)
    })
    if (summary.errors.length) {
      const failureClass = failed.has('network') ? failed.has('other') ? 'mixed' : 'network' : 'other'
      throw Object.assign(new Error(summary.errors[0]), { errors: summary.errors, failureClass, summary: { ...summary, failureClass } })
    }
    return summary
  } finally { await host.close() }
}
