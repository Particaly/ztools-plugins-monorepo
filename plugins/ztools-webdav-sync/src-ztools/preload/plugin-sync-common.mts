import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import * as storage from './store.mts'
import { fsp, type DirCfg, type EngineCfg, type SyncHandlers } from './svc/base.mts'
import { getSyncCapabilities, mkdirDeep } from './svc/dav.mts'
import { joinRemote } from './svc/dav-parse.mts'
import { davRequest, mkOpError } from './svc/net.mts'
import type { SyncLogOp } from './types.mts'

/** 文档属性的排列顺序不应产生冲突。 */
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value, (_key, item) =>
  !item || typeof item !== 'object' || Array.isArray(item) ? item :
    Object.fromEntries(Object.keys(item).sort().map(k => [k, item[k]])))).digest('hex')
export const transferId = () => randomUUID()
export const validToken = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
export const validPlugin = (name: unknown): name is string => typeof name === 'string' && !!name &&
  !/[\x00-\x1f\\/:*?"<>|]|[. ]$/.test(name) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) &&
  !/^(?:webdav-sync|setting|system|ztools-developer-plugin)$/i.test(name) && !name.startsWith('.') && !/__dev$/i.test(name)
export { validDocId } from './types.mts'
export const validPlatform = (value: string) => /^[a-z0-9]+-[a-z0-9]+$/.test(value)

export function checkStatus(status: number, action: string): void {
  if (status < 200 || status >= 300) throw mkOpError(action + '（HTTP ' + status + '）', 'HTTP', { status })
}

/** 用完整 DAV 地址和用户名隔离本地状态。密码变更不影响基线。 */
export function connectionKey(cfg: Pick<EngineCfg, 'serverUrl' | 'username'>): string {
  const url = new URL(cfg.serverUrl)
  url.username = ''
  url.password = ''
  url.hash = ''
  url.pathname = url.pathname.replace(/\/+$/, '')
  return digest([url.href, cfg.username || ''])
}

export function syncStore(cfg: Pick<EngineCfg, 'serverUrl' | 'username'>, dir: DirCfg) {
  return storage.openDirStore({ localPath: dir.localPath, remotePath: joinRemote('/' + connectionKey(cfg), dir.remotePath.replace(/^\/+/, '')) })
}

export type PluginRoundSummary = ReturnType<typeof createPluginSummary>

export function createPluginSummary(dryRun: boolean) {
  return {
    uploaded: 0, downloaded: 0, deleted: 0, conflicts: 0, deferredConflicts: 0, adopted: 0,
    bytesUp: 0, bytesDown: 0, totalFiles: 0, warnings: [] as string[], errors: [] as string[], errorsDropped: 0,
    tier: 'B' as 'A' | 'B' | 'C', ...(dryRun ? { dryRun: true } : {}),
    __syncOps: [] as SyncLogOp[], registry: { adopted: [] as string[], removed: [] as string[] },
  }
}

export function record(summary: PluginRoundSummary, op: SyncLogOp) {
  if (op.op === 'upload') { summary.uploaded++; summary.bytesUp += op.bytes || 0 }
  if (op.op === 'download') { summary.downloaded++; summary.bytesDown += op.bytes || 0 }
  if (op.op === 'delete-local' || op.op === 'delete-remote') summary.deleted++
  if (summary.__syncOps.length < 500) summary.__syncOps.push(op)
}

export function recordError(summary: PluginRoundSummary, label: string, error: unknown) {
  if (summary.errors.length >= 50) summary.errorsDropped++
  else summary.errors.push(label + '：' + (error instanceof Error ? error.message : String(error)))
}

export function directions(dir: DirCfg, handlers: SyncHandlers) {
  const op = handlers.hints?.op
  return {
    send: op ? op === 'push' || op === 'push-full' : dir.mode !== 'download',
    receive: op ? op === 'pull' || op === 'pull-full' : dir.mode !== 'upload',
    sendFull: op === 'push-full', receiveFull: op === 'pull-full', supplement: op === 'pull' || op === 'push',
  }
}

export function abortIfRequested(cfg: EngineCfg) {
  if (cfg.__wdsyncAbort?.()) throw mkOpError('已取消同步', 'ABORTED', {})
}

export interface CloudValue<T> { value: T | null; etag: string | null; size: number }

/** 以条件请求提交清单和文档。探测结果与实际响应均需满足并发保护。 */
export function cloudIO(cfg: EngineCfg, root: string, dryRun: boolean) {
  const ensured = new Set<string>()
  let verified: Promise<void> | undefined
  const writeAccess = () => verified ??= (async () => {
    if (dryRun) throw new Error('预演不能修改云端')
    abortIfRequested(cfg)
    await mkdirDeep(cfg, root)
    const caps = await getSyncCapabilities(cfg, root)
    if (caps.tier !== 'A') throw new Error('此 WebDAV 位置未通过强 ETag 和条件写入检测，已暂停清单和文档的云端写入')
  })()
  return {
    async read<T>(remote: string, parse: (raw: unknown) => T): Promise<CloudValue<T>> {
      abortIfRequested(cfg)
      const res = await davRequest(cfg, 'GET', remote, { headers: { 'Cache-Control': 'no-cache' } })
      if (res.status === 404) return { value: null, etag: null, size: 0 }
      checkStatus(res.status, '无法读取云端插件同步记录')
      if (res.status !== 200) throw new Error('云端插件同步记录响应不完整')
      const body = res.body?.toString('utf8') || ''
      const raw = String(res.headers.etag || '')
      const etag = /^"[^"\x00-\x20\x7f]+"$/.test(raw) ? raw : null
      return { value: parse(JSON.parse(body)), etag, size: Buffer.byteLength(body) }
    },
    async write<T>(remote: string, before: CloudValue<T>, value: T) {
      await writeAccess()
      abortIfRequested(cfg)
      if (before.value !== null && !before.etag) throw new Error('云端插件同步记录缺少强 ETag，已保留旧记录')
      const res = await davRequest(cfg, 'PUT', remote, {
        body: JSON.stringify(value), headers: {
          'Content-Type': 'application/json', ...(before.value === null ? { 'If-None-Match': '*' } : { 'If-Match': before.etag! }),
        },
      })
      if (res.status === 412) return false
      checkStatus(res.status, '无法写入云端插件同步记录')
      return true
    },
    writeAccess,
    async ensureDirectory(remote: string) {
      await writeAccess()
      if (ensured.has(remote)) return
      await mkdirDeep(cfg, remote)
      ensured.add(remote)
    },
    async upload(remote: string, file: string) {
      await writeAccess()
      await mkdirDeep(cfg, remote.slice(0, remote.lastIndexOf('/')))
      abortIfRequested(cfg)
      const res = await davRequest(cfg, 'PUT', remote, { bodyFile: file, headers: { 'If-None-Match': '*' } })
      checkStatus(res.status, '无法上传私有插件包')
      return (await fsp.stat(file)).size
    },
    async download(remote: string, file: string) {
      abortIfRequested(cfg)
      const res = await davRequest(cfg, 'GET', remote, { sinkFile: file })
      if (res.status !== 200) {
        checkStatus(res.status, '无法下载私有插件包')
        throw new Error('私有插件包响应不完整')
      }
      return (await fsp.stat(file)).size
    },
    async remove(remote: string) {
      await writeAccess()
      const res = await davRequest(cfg, 'DELETE', remote)
      if (res.status !== 404) checkStatus(res.status, '无法清理不再使用的私有插件包')
    },
  }
}

export type PluginCloud = ReturnType<typeof cloudIO>

/** 暂存路径由本轮同步指定，临时文件按本次传输清理。 */
export async function usingTransfer<T>(root: string, token: string, body: (file: string) => Promise<T>) {
  if (!path.isAbsolute(root) || !validToken(token)) throw new Error('插件同步暂存路径无效')
  const file = path.join(root, token)
  try { return await body(file) }
  finally { await Promise.all([file, file + '.unpacked.zip'].map(p => fsp.unlink(p).catch(() => {}))) }
}
