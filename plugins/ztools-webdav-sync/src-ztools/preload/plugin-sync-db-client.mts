import path from 'node:path'
import os from 'node:os'
import nodeTimers from 'node:timers'
import fs from 'node:fs/promises'
import { fork } from 'node:child_process'
import type { PluginSyncCall } from './plugin-sync-host.mts'
import type { ZToolsInternalApi } from './types.mts'

/** LMDB 原生模块需要 Node 环境。独立进程负责数据库事务，主插件负责授权、冲突及网络。 */
export async function openDocuments(root: string, api: ZToolsInternalApi, dryRun: boolean) {
  const stats = await api.getPluginDataStats()
  if (!stats?.success || !Array.isArray(stats.data)) throw new Error(stats?.error || '无法确认插件数据访问权限')
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  const built = !!resources || path.basename(__dirname) === 'dist'
  const file = path.join(__dirname, built ? 'plugin-sync-db-process.cjs' : 'plugin-sync-db-process.mts')
  // Electron 的 Node 子进程不能可靠地直接执行归档中的入口。只暂存插件自带的脚本。
  const temp = /\.asar[\\/]/i.test(file) ? await fs.mkdtemp(path.join(os.tmpdir(), 'webdav-db-')) : null
  const cleanup = async () => {
    if (temp) await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 })
  }
  const start = async () => {
    const script = temp ? path.join(temp, 'plugin-sync-db-process.cjs') : file
    if (temp) await fs.writeFile(script, await fs.readFile(file), { flag: 'wx', mode: 0o600 })
    return fork(script, [], { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
  }
  const child = await start().catch(async error => { await cleanup(); throw error })
  let pending: { resolve: (value: any) => void; reject: (error: Error) => void } | undefined
  const fail = (error: Error) => { pending?.reject(error); pending = undefined }
  child.on('error', fail)
  child.on('disconnect', () => fail(new Error('插件数据库进程已退出，已暂停文档同步')))
  child.on('message', (response: { error?: string; value?: unknown }) => {
    if (response.error) fail(new Error(response.error))
    else { pending?.resolve(response.value); pending = undefined }
  })
  const send = async (message: object) => {
    const timer = nodeTimers.setTimeout(() => {
      fail(new Error('插件数据库响应超时'))
      child.kill()
    }, 60_000)
    try {
      return await new Promise<any>((resolve, reject) => {
        if (pending || !child.connected) throw new Error('无法访问插件数据库进程')
        pending = { resolve, reject }
        child.send(message, error => { if (error) fail(error) })
      })
    } finally { nodeTimers.clearTimeout(timer) }
  }
  const disconnect = async () => {
    if (child.connected) child.disconnect()
    await cleanup()
  }
  try {
    const account: string | null = await send({ op: 'open', root, dryRun, resources })
    return {
      account,
      perform: (request: Parameters<PluginSyncCall>[0]) => send({ op: 'call', request }),
      async close() {
        try { if (child.connected) await send({ op: 'close' }) }
        finally { await disconnect() }
      },
    }
  } catch (error) {
    await disconnect()
    throw error
  }
}
