import { openDatabase } from './plugin-sync-database.mts'
import type { PluginSyncCall } from './plugin-sync-host.mts'

// 仅由本插件 fork。所有请求由父进程串行发送，断开时释放两个 LMDB 句柄。
let db: Awaited<ReturnType<typeof openDatabase>> | undefined
process.on('disconnect', async () => { await db?.close(); process.exit(0) })
process.on('message', async (message: { op: 'open'; root: string; dryRun: boolean; resources?: string } |
    { op: 'close' } | { op: 'call'; request: Parameters<PluginSyncCall>[0] }) => {
  try {
    let value: unknown
    if (message.op === 'open' && !db) {
      db = await openDatabase(message.root, message.dryRun, message.resources)
      value = db.account
    } else if (message.op === 'close') {
      await db?.close()
      db = undefined
    } else if (message.op === 'call' && db) {
      value = db.perform(message.request)
    } else throw new Error('插件数据库尚未打开')
    process.send!({ value })
  } catch (error) {
    process.send!({ error: error instanceof Error ? error.message : String(error) })
  }
})
