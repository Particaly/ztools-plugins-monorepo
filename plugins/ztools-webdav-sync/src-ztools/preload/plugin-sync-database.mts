import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import type { RootDatabase } from 'lmdb'
import type { PluginDocument, PluginSyncCall } from './plugin-sync-host.mts'
import fs from 'node:fs'
import { validDocId } from './types.mts'

// 与 ZTools 3.0.0 数据布局对应。仅在独立开关开启、宿主授权并校验布局后加载原生模块。
function loadDriver(resources?: string): typeof import('lmdb') {
  const base = resources ? path.join(resources, 'app.asar') : process.cwd()
  const requireFromApp = createRequire(path.join(base, 'package.json'))
  try { return requireFromApp('lmdb') }
  catch { throw new Error('当前 ZTools 无法加载 LMDB，已跳过插件文档与附件') }
}

function existingDatabase(driver: typeof import('lmdb'), dir: string, readOnly: boolean) {
  if (!fs.lstatSync(dir).isDirectory() || !fs.lstatSync(path.join(dir, 'data.mdb')).isFile()) throw new Error('未找到已有的插件数据库')
  return driver.open<Buffer, string>({ path: dir, mapSize: 2 ** 31, maxDbs: 6, compression: false, encoding: 'binary', readOnly })
}
function existingTable<V = string>(env: RootDatabase<Buffer, string>, name: string, binary = false) {
  const options = { name, encoding: binary ? 'binary' as const : 'string' as const, create: false }
  const db = env.openDB<V, string>(options)
  if (!db) throw new Error('ZTools 数据库缺少 ' + name)
  return db
}

const syncFields = new Set(['_rev', '_winningRev', '_lastModified', '_cloudSynced', '_deleted', '_conflicts', '_revisions', '_sync', '_attachments'])
function payload(doc: PluginDocument['doc']) {
  const value = { ...doc }
  for (const key of syncFields) delete value[key]
  return value
}
const checksum = (data: Buffer) => createHash('md5').update(data).digest('hex')
const validRev = (rev: unknown): rev is string => typeof rev === 'string' && /^[1-9]\d*-[a-f0-9]{32}$/.test(rev)

/** 只以文档为单位读写，不复制或替换运行中的数据库文件。 */
export async function openDatabase(root: string, dryRun: boolean, resources?: string) {
  const layout = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'))
  if (layout?.version !== '3.0.0') throw new Error('不支持此 ZTools 数据布局，已暂停文档同步')
  const driver = loadDriver(resources)
  const dbRoot = path.join(root, 'lmdb')
  const device = existingDatabase(driver, path.join(dbRoot, 'device'), true)
  let env: RootDatabase<Buffer, string> | undefined
  async function close() {
    try { await env?.close() } finally { await device.close() }
  }
  try {
    const settings = existingTable(device, 'main')
    function currentAccount(): string | null {
      device.resetReadTxn()
      const raw = settings.get('SYNC/current-account')
      if (raw === undefined) return null
      const uid = JSON.parse(raw)?.data?.uid
      if (uid !== null && typeof uid !== 'string') throw new Error('无法确认当前 ZTools 账号')
      return uid?.trim() || null
    }
    const account = currentAccount()
    const key = account ? createHash('sha256').update(account).digest('hex').slice(0, 16) : 'default'
    const data = env = existingDatabase(driver, path.join(dbRoot, 'accounts', key), dryRun)
    const main = existingTable(data, 'main')
    const meta = existingTable(data, 'meta')
    const attachments = existingTable<Buffer>(data, 'attachment', true)
    const revisions = existingTable(data, 'revision')
    const changelog = existingTable(data, 'changelog')
    function checkAccount() {
      if (account !== currentAccount()) throw new Error('ZTools 账号已切换，已停止本次文档同步')
    }
    function read(id: string) {
      const raw = main.get(id)
      const info = meta.get(id)
      const ext = attachments.get('attachment-ext:' + id)
      const bytes = attachments.get('attachment:' + id)
      // 旧版的独立附件可能只有 attachment 表记录，没有对应的主文档。
      const standalone = raw === undefined && info === undefined
      if (standalone && !ext && !bytes) return null
      const state = info?.startsWith('{') ? JSON.parse(info) : { _rev: info }
      const rev = standalone ? 'attachment-' + createHash('sha256').update(ext ?? '').update(bytes ?? '').digest('hex')
        : state?._winningRev ?? state?._rev
      if ((!standalone && (!validRev(rev) || state._rev !== rev)) || state._hasConflicts || state._conflictCount || meta.get('\x00' + id) !== undefined) {
        throw new Error('文档版本不明或存在 ZTools 本地冲突')
      }
      if (state._deleted === true && raw === undefined) return { rev, value: null, deleted: true }
      if ((!standalone && !raw) || state._deleted) throw new Error('本地插件文档与版本记录不一致')
      const doc = standalone ? { _id: id, _rev: rev } : JSON.parse(raw!)
      if (doc?._id !== id || doc._rev !== rev || doc._deleted) throw new Error('本地插件文档版本不一致')
      const value: PluginDocument = { doc: payload(doc) }
      const stub = doc._attachments?.default
      if (doc._attachments && Object.keys(doc._attachments).some(key => key !== 'default')) throw new Error('不支持此附件格式')
      if (stub || ext || bytes) {
        if (!ext || !bytes) return { rev, value: null, deleted: false }
        const attrs = JSON.parse(ext.toString('utf8'))
        const md5 = checksum(bytes)
        if (typeof attrs?.type !== 'string' || attrs.length !== bytes.length || attrs.md5 !== md5 ||
            (attrs.digest && attrs.digest !== 'md5-' + md5) || (stub && (stub.digest !== 'md5-' + md5 || stub.length !== bytes.length))) {
          throw new Error('插件附件与本地记录不一致')
        }
        value.attachment = { type: attrs.type, base64: bytes.toString('base64') }
      }
      return { rev, value, deleted: false, standalone }
    }
    function write(id: string, expected: unknown, value: PluginDocument | null) {
      if (dryRun) throw new Error('预演不可写入文档')
      if (value !== null && (!value?.doc || value.doc._id !== id || Object.keys(value.doc).some(k => syncFields.has(k)))) {
        throw new Error('云端文档包含无效的标识或本机修订字段')
      }
      const attachment = value?.attachment
      let bytes: Buffer | undefined
      if (attachment !== undefined) {
        if (typeof attachment?.type !== 'string' || typeof attachment.base64 !== 'string' || attachment.base64.length > 14_000_000) throw new Error('无效的插件附件')
        bytes = Buffer.from(attachment.base64, 'base64')
        if (bytes.length > 10 * 1024 * 1024 || bytes.toString('base64') !== attachment.base64) throw new Error('插件附件超过 10 MB 或编码错误')
      }
      data.transactionSync(() => {
        checkAccount()
        const before = read(id)
        if ((before?.rev ?? null) !== expected || (before && !before.deleted && !before.value)) throw new Error('本地插件文档已变化或附件尚未就绪')
        const parentRev = before?.standalone ? null : before?.rev ?? null
        const number = parentRev ? Number(parentRev.split('-')[0]) + 1 : 1
        const seq = Number(meta.get('_changelog_seq') ?? '0') + 1
        const logKey = String(seq).padStart(10, '0')
        if (!Number.isSafeInteger(number) || !Number.isSafeInteger(seq) || seq < 1 || changelog.get(logKey) !== undefined) {
          throw new Error('ZTools 文档版本或变更序号无效')
        }
        const rev = number + '-' + randomBytes(16).toString('hex')
        const doc: PluginDocument['doc'] | null = value && { ...value.doc, _rev: rev }
        const deleted = doc === null
        const timestamp = Date.now()
        if (doc && bytes && attachment) {
          const md5 = checksum(bytes), digest = 'md5-' + md5
          const attrs = { type: attachment.type, length: bytes.length, md5, digest, name: 'default', revpos: number }
          doc._attachments = { default: { stub: true, content_type: attrs.type, length: bytes.length, digest, revpos: number } }
          attachments.putSync('attachment:' + id, bytes)
          attachments.putSync('attachment-ext:' + id, Buffer.from(JSON.stringify(attrs)))
        } else {
          attachments.removeSync('attachment:' + id)
          attachments.removeSync('attachment-ext:' + id)
        }
        if (doc) {
          const json = JSON.stringify(doc)
          if (Buffer.byteLength(json) > 1024 * 1024) throw new Error('插件文档超过 1 MB')
          main.putSync(id, json)
        } else main.removeSync(id)
        const change = { docId: id, rev, parentRev, deleted, timestamp }
        revisions.putSync('rev:' + id + ':' + rev, JSON.stringify({ ...change, doc, isLeaf: true }))
        meta.putSync(id, JSON.stringify({ _rev: rev, _winningRev: rev, _lastModified: timestamp, _deleted: deleted,
          _hasConflicts: false, _conflictCount: 0 }))
        meta.putSync('_changelog_seq', String(seq))
        changelog.putSync(logKey, JSON.stringify({ ...change, seq, winnerRev: rev, isWinner: true }))
        checkAccount()
      })
    }
    function perform(request: Parameters<PluginSyncCall>[0]) {
      checkAccount()
      data.resetReadTxn()
      if (request.op === 'documents') {
        const rows = []
        for (const { key: id, value } of main.getRange({ start: 'PLUGIN/', end: 'PLUGIN0' })) {
          if (!validDocId(id)) continue
          const doc = JSON.parse(value)
          if (doc?._id !== id || !validRev(doc._rev)) throw new Error('本机插件文档清单不完整')
          rows.push({ id, rev: doc._rev })
        }
        const seen = new Set(rows.map(row => row.id))
        for (const prefix of ['attachment-ext:', 'attachment:']) {
          for (const key of attachments.getKeys({ start: prefix + 'PLUGIN/', end: prefix + 'PLUGIN0' })) {
            const id = key.slice(prefix.length)
            if (!validDocId(id) || seen.has(id)) continue
            seen.add(id)
            const record = read(id)
            if (record && !record.deleted) rows.push({ id, rev: record.rev })
          }
        }
        return rows
      }
      if (!validDocId(request.id)) throw new Error('文档超出插件数据范围')
      if (request.op === 'read-document') return read(request.id)
      if (request.op === 'write-document') return write(request.id, request.expected, request.value as PluginDocument | null)
      throw new Error('未知的插件文档操作')
    }
    return { account, close, perform }
  } catch (error) { await close(); throw error }
}
