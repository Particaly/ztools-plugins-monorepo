import os from 'node:os'
import https from 'node:https'
import { fsp } from './svc/base.mts'
import { exportPackage, prepareInstall } from './plugin-sync-archive.mts'
import { openDocuments } from './plugin-sync-db-client.mts'
import type { MarketPlugin, ZToolsInternalApi } from './types.mts'
import path from 'node:path'
import { validPlugin } from './plugin-sync-common.mts'
import type { PluginSyncStatus } from './types.mts'
import { getHostPorts } from './host.mts'

export interface PluginSnapshot {
  registryPresent: boolean
  installed: { name: string; identity: string }[]
  platform: string
  account: string | null
  pluginData: string
  sharedData: string
}

export interface PluginDocument {
  doc: { _id: string; [key: string]: unknown }
  attachment?: { type: string; base64: string }
}

export type PluginSyncCall = <T>(op: { op: string; [key: string]: unknown }) => Promise<T>

const channels = ['internal:db-get', 'internal:fetch-plugin-market', 'internal:install-plugin-from-market',
  'internal:install-plugin-from-path', 'internal:delete-plugin']
let status: (PluginSyncStatus & { at: number }) | null = null
export function installedSyncStatus() { return status }

type MarketAnswer = { available: true; plugin: MarketPlugin } | { available: false; reason: 'not_found' | 'unsupported_platform' }

/** 聚合市场列表可能分页或来自缓存。只有官方单项查询明确未收录才允许上传本地包。 */
async function lookupMarket(name: string): Promise<MarketAnswer> {
  const query = new URLSearchParams({ name, platform: process.platform })
  const raw = await new Promise<string>((resolve, reject) => {
    const req = https.get('https://z-tools.top/api/market/plugins/latest?' + query, { signal: AbortSignal.timeout(15_000) }, res => {
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error('插件市场查询失败（HTTP ' + res.statusCode + '）'))
        return
      }
      let text = ''
      res.setEncoding('utf8').on('data', chunk => {
        text += chunk
        if (text.length > 4 * 1024 * 1024) res.destroy(new Error('插件市场响应过大'))
      }).on('end', () => resolve(text)).on('error', reject)
    })
    req.on('error', reject)
  })
  const result = JSON.parse(raw)
  if (result?.available === true && result.plugin?.name === name && typeof result.plugin.version === 'string' && result.plugin.version) return result
  if (result?.available === false && ['not_found', 'unsupported_platform'].includes(result.reason)) return result
  throw new Error('插件市场没有确认此插件是否可下载，已跳过上传')
}

function marketForRound(api: ZToolsInternalApi) {
  let index: Promise<Map<string, MarketPlugin>> | undefined
  const pending = new Map<string, Promise<MarketAnswer>>()
  async function find(name: string): Promise<MarketAnswer> {
    index ??= api.fetchPluginMarket().then(result => {
      if (!result?.success || !Array.isArray(result.data)) throw new Error(result?.error || '插件市场查询失败')
      return new Map(result.data.filter(p => p && typeof p.version === 'string' && p.version).map(p => [p.name, p]))
    })
    const plugin = (await index).get(name)
    if (!plugin) return lookupMarket(name)
    if (Array.isArray(plugin.platform) && plugin.platform.length && !plugin.platform.includes(process.platform)) {
      return { available: false, reason: 'unsupported_platform' }
    }
    return { available: true, plugin }
  }
  return (name: string) => {
    if (!pending.has(name)) pending.set(name, find(name))
    return pending.get(name)!
  }
}

/** 每轮只信任 ZTools 登记。卸载后仍被占用的 ASAR 和未登记的文件夹绝不参与同步。 */
function createAdapter(api: ZToolsInternalApi, storageRoot: string | null, dryRun: boolean) {
  if (!storageRoot || !path.isAbsolute(storageRoot) || path.basename(path.dirname(storageRoot)) !== 'plugins-data' ||
      !/^webdav-sync(?:__dev)?$/i.test(path.basename(storageRoot))) throw new Error('无法定位 ZTools 插件数据目录')
  const pluginData = path.dirname(storageRoot)
  const root = path.dirname(pluginData)
  const plugins = path.join(root, 'plugins')
  const market = marketForRound(api)
  let workspace: string | undefined
  let documents: Awaited<ReturnType<typeof openDocuments>> | undefined
  const temp = async () => workspace ??= await fsp.mkdtemp(path.join(os.tmpdir(), 'webdav-sync-'))
  async function registry() {
    const raw = await api.dbGet('plugins')
    const records = new Map<string, { path: string; identity: string }>()
    if (raw === null) return { records, present: false }
    if (!Array.isArray(raw)) throw new Error('无法读取 ZTools 安装登记')
    for (const plugin of raw) {
      if (plugin?.isDevelopment || /^(?:setting|system|ztools-developer-plugin|webdav-sync)$|__dev$/i.test(plugin?.name)) continue
      const { name, path: file, installedAt, version } = plugin ?? {}
      if (!validPlugin(name) || records.has(name) || typeof file !== 'string' || !path.isAbsolute(file) ||
          path.relative(plugins, path.dirname(path.resolve(file))) !== '') throw new Error('ZTools 安装登记异常，已暂停插件变更')
      records.set(name, { path: file, identity: JSON.stringify([file, installedAt ?? null, version ?? null]) })
    }
    return { records, present: true }
  }
  const check = async (name: string, expected: unknown) => {
    const current = (await registry()).records.get(name)
    if ((current?.identity ?? null) !== expected) throw new Error('同步期间本机安装登记已变化')
    return current
  }
  const perform = async (request: Parameters<PluginSyncCall>[0]) => {
    const { op, name, expected } = request
    if (op === 'snapshot') {
      const { records, present } = await registry()
      return { registryPresent: present, installed: [...records].map(([name, { identity }]) => ({ name, identity })),
        platform: process.platform + '-' + process.arch, account: null, pluginData, sharedData: path.join(root, 'ztools-shared') }
    }
    if (op === 'documents' || op === 'read-document' || op === 'write-document') {
      if (!documents || documents.account !== request.account) throw new Error('当前账号的插件数据同步未启用')
      return documents.perform(request)
    }
    if (op === 'workspace' && !dryRun) return temp()
    if (!validPlugin(name)) throw new Error('无效的插件名')
    if (op === 'market') {
      const result = await market(name)
      return result.available ? 'available' : result.reason
    }
    if (dryRun) throw new Error('预演不能修改插件')
    if (op === 'export' || op === 'remove') {
      const current = await check(name, expected)
      if (!current) throw new Error('插件已卸载')
      if (op === 'export') {
        const result = await exportPackage(await temp(), current.path, name)
        await check(name, expected)
        return result
      }
      const result = await api.deletePlugin(current.path, { deleteData: false })
      if (!result?.success) throw new Error(result?.error || '卸载失败')
      const after = await registry()
      if (!after.present || after.records.has(name)) throw new Error('未能确认卸载结果')
      return { success: true }
    }
    const source = await market(name)
    let result
    if (op === 'install-market' && source.available) {
      await check(name, expected)
      result = await api.installPluginFromMarket(source.plugin)
    } else if (op === 'install-package' && !source.available && source.reason === 'not_found') {
      const file = await prepareInstall(await temp(), request.token, name, request.format, request.hasSidecar === true)
      await check(name, expected)
      result = await api.installPluginFromPath(file)
    } else throw new Error('插件安装来源无效')
    if (!result?.success) throw new Error(result?.error || '安装失败')
    const installed = (await registry()).records.get(name)
    if (!installed) throw new Error('安装后未找到插件登记')
    return { success: true, identity: installed.identity }
  }
  return {
    call: perform as PluginSyncCall,
    async account() {
      documents ??= await openDocuments(root, api, dryRun)
      return documents.account
    },
    async close() {
      try { await documents?.close() }
      finally { if (workspace) await fsp.rm(workspace, { recursive: true, force: true }) }
    },
  }
}

/** 只申请本轮需要的现有高级 API。插件数据库另需用户在实验设置中单独开启。 */
export async function openPluginSync(dryRun: boolean, request = true, withDocuments = false) {
  const { syncAdapter, internal, permissions, storageRoot } = getHostPorts()
  const set = (value: PluginSyncStatus['status'], error?: string) => {
    status = { at: Date.now(), status: value, error }
    return null
  }
  if (!syncAdapter && (!internal || ![internal.dbGet, internal.fetchPluginMarket, internal.installPluginFromMarket,
      internal.installPluginFromPath, internal.deletePlugin].every(fn => typeof fn === 'function'))) {
    return set('unavailable', '当前 ZTools 缺少插件管理接口')
  }
  if (permissions) {
    const access = await permissions.getStatus()
    const needed = withDocuments ? [...channels, 'internal:get-plugin-data-stats'] : channels
    const missing = access.fullAccess ? [] : needed.filter(c => !access.granted.includes(c))
    if (missing.length) {
      if (missing.some(c => access.pending.includes(c))) return set('pending')
      if (!request || dryRun) return set('denied')
      const result = await permissions.request(missing, '读取已安装插件，查询市场并同步安装、卸载和插件数据')
      if (result?.status !== 'granted') return set(result?.status === 'pending' ? 'pending' : 'denied')
    }
  }
  const adapter = syncAdapter ? undefined : createAdapter(internal!, storageRoot(), dryRun)
  const call = syncAdapter ?? adapter!.call
  const close = async () => { await adapter?.close() }
  const snapshot = await call<PluginSnapshot>({ op: 'snapshot' })
  if (!snapshot || typeof snapshot.registryPresent !== 'boolean' || !Array.isArray(snapshot.installed) || !/^[a-z0-9]+-[a-z0-9]+$/.test(snapshot.platform) ||
      snapshot.installed.some(item => !validPlugin(item?.name) || typeof item.identity !== 'string' || !item.identity) ||
      new Set(snapshot.installed.map(item => item.name)).size !== snapshot.installed.length ||
      !path.isAbsolute(snapshot.pluginData || '') || !path.isAbsolute(snapshot.sharedData || '') || (snapshot.account !== null && typeof snapshot.account !== 'string')) {
    throw new Error('ZTools 返回的插件同步快照无效')
  }
  set('ok')
  async function loadAccount() {
    if (adapter && withDocuments) snapshot.account = await adapter.account()
  }
  return { call, snapshot, close, loadAccount }
}
