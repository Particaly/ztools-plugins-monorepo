import fs from 'node:fs/promises'
import path from 'node:path'
import https from 'node:https'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { createPackageWithOptions, extractFile, uncache } from '@electron/asar'
import AdmZip from 'adm-zip'
import { open } from 'lmdb'
import { afterAll, afterEach, expect, test, vi } from 'vitest'
import { setupShard, SP, teardownShard } from './harness.mjs'

// 仅模拟宿主原有的分项 API 与市场网络。归档、登记判断、LMDB、WebDAV 均走实际代码。
const shard = await setupShard({ shard: 'plugin-adapter' })
const { services, cfg, ROOT, tmpLocal, switchDevice, STORAGE_A, STORAGE_B } = shard
const platform = process.platform + '-' + process.arch
afterEach(() => { vi.restoreAllMocks(); services.host.setHostPorts(null) })
afterAll(() => teardownShard(shard))

async function device(storage, label) {
  const root = await tmpLocal(label + path.basename(storage))
  const own = path.join(root, 'plugins-data', 'webdav-sync__dev')
  const plugins = path.join(root, 'plugins')
  await fs.mkdir(own, { recursive: true })
  await fs.mkdir(plugins)
  const dir = { id: 'ztools-plugins', localPath: plugins, remotePath: '/' + label + '/v2', mode: 'two-way' }
  const cloud = path.join(ROOT, label, 'v2')
  const registry = new Map()
  const market = ['cafe-notice', 'quick-start'].map(name => ({ name, version: '1.2.3', sourceType: 'open_source' }))
  function register(name, file = name) {
    registry.set(name, { name, path: path.join(plugins, file), version: '1.0.0', installedAt: new Date().toISOString() })
    return { success: true }
  }
  const api = {
    dbGet: vi.fn(async key => {
      expect(key).toBe('plugins')
      return [...registry.values(), { name: 'webdav-sync' }, { name: 'dev', isDevelopment: true }, { name: 'other__dev' }, { name: 'setting' }]
    }),
    fetchPluginMarket: vi.fn(async () => ({ success: true, data: market })),
    installPluginFromMarket: vi.fn(async plugin => {
      expect(market).toContain(plugin)
      return register(plugin.name)
    }),
    deletePlugin: vi.fn(async (file, options) => {
      expect(options).toEqual({ deleteData: false })
      return { success: registry.delete([...registry.values()].find(row => file === row.path).name) }
    }),
    installPluginFromPath: vi.fn(async file => {
      if (file.endsWith('.zip')) {
        const zip = new AdmZip(file)
        expect(zip.getEntries().length).toBeGreaterThan(10)
        return register(JSON.parse(zip.readAsText('plugin.json')).name)
      }
      const plain = file + '.plain'
      await fs.writeFile(plain, gunzipSync(await fs.readFile(file)))
      try {
        const name = JSON.parse(extractFile(plain, 'plugin.json')).name
        expect(extractFile(plain, 'module.node').toString()).toBe(name + '-module')
        return register(name, name + '.asar')
      } finally { uncache(plain) }
    }),
    getPluginDataStats: vi.fn(async () => ({ success: true, data: [] })),
  }
  const ports = { internal: api, storageRoot: () => own, notify() {} }
  const sync = async (docs = false, hints = {}) => {
    await switchDevice(storage)
    services.host.setHostPorts(ports)
    return services.sync.syncDirectory(cfg, dir, { ...SP, leaseLock: false, ztoolsPluginDocuments: docs }, { hints })
  }
  return { root, plugins, cloud, registry, register, api, ports, sync }
}

test('使用现有高级权限和完整登记，禁用项参与同步，卸载后的文件不触发重装', async () => {
  const a = await device(STORAGE_A, 'registered'), b = await device(STORAGE_B, 'registered')
  a.ports.permissions = { getStatus: async () => ({ fullAccess: false, granted: [], pending: [] }),
    request: vi.fn(async () => ({ status: 'pending' })) }
  expect((await a.sync()).permissionWait).toBe(true)
  expect(a.ports.permissions.request.mock.calls[0][0].sort()).toEqual(['internal:db-get', 'internal:delete-plugin',
    'internal:fetch-plugin-market', 'internal:install-plugin-from-market', 'internal:install-plugin-from-path'])
  expect(a.api.dbGet).not.toHaveBeenCalled()
  a.ports.permissions.getStatus = async () => ({ fullAccess: true })
  for (const name of ['quick-start', 'cafe-notice']) {
    a.register(name, name + '.asar')
    a.registry.get(name).disabled = true
    await fs.writeFile(path.join(a.plugins, name + '.asar'), 'locked')
  }
  const flag = path.join(ROOT, '.wdsync-test-reqlog')
  await fs.writeFile(flag, '')
  try {
    const first = await a.sync()
    expect(first.uploaded).toBe(1)
    const requests = await fs.readFile(flag + '.log', 'utf8')
    expect(requests.match(/^PUT .*\/installed\.json$/gm)).toHaveLength(1)
    expect(requests).not.toContain('/packages/')
  } finally { await fs.unlink(flag) }
  expect(a.api.getPluginDataStats).not.toHaveBeenCalled()
  expect(a.api.fetchPluginMarket).toHaveBeenCalledTimes(1)
  await b.sync()
  expect(b.api.installPluginFromMarket).toHaveBeenCalledTimes(2)
  a.api.dbGet.mockResolvedValueOnce(null)
  await expect(a.sync()).rejects.toThrow('安装登记')
  a.registry.clear()
  await a.sync()
  await b.sync()
  await a.sync()
  expect(a.api.installPluginFromMarket).not.toHaveBeenCalled()
  expect(b.api.deletePlugin).toHaveBeenCalledTimes(2)
  expect(await fs.readdir(a.plugins)).toHaveLength(2)
  expect(b.registry.size).toBe(0)
  a.register('quick-start')
  await a.sync()
  await b.sync()
  expect([...b.registry.keys()]).toEqual(['quick-start'])
})

test('市场单项确认缺失后只上传 ZIP、原始 ASAR 和配套 ZIP，接收方可安装', async () => {
  const a = await device(STORAGE_A, 'artifacts'), b = await device(STORAGE_B, 'artifacts')
  let answer = { error: 'not reachable' }
  vi.spyOn(https, 'get').mockImplementation((url, _, respond) => {
    expect(new URL(url).hostname).toBe('z-tools.top')
    respond(Object.assign(Readable.from([JSON.stringify(answer)]), { statusCode: 200 }))
    return new EventEmitter()
  })
  for (const name of ['folder', 'plain', 'native']) {
    const source = path.join(a.root, name)
    await fs.mkdir(source)
    await fs.writeFile(path.join(source, 'plugin.json'), JSON.stringify({ name, version: '1.0.0' }))
    await fs.writeFile(path.join(source, 'module.node'), name + '-module')
    if (name === 'folder') {
      for (let i = 0; i < 45; i++) await fs.writeFile(path.join(source, i + '.txt'), String(i))
      await fs.rename(source, path.join(a.plugins, name))
      a.register(name)
    } else {
      const target = path.join(a.plugins, name + '.asar')
      await createPackageWithOptions(source, target, name === 'native' ? { unpack: '*.node' } : {})
      a.register(name, name + '.asar')
    }
  }
  await expect(a.sync()).rejects.toThrow('没有确认')
  await expect(fs.stat(path.join(a.cloud, 'packages'))).rejects.toMatchObject({ code: 'ENOENT' })
  answer = { available: false, reason: 'not_found' }
  expect((await a.sync()).uploaded).toBe(3)
  const folder = path.join(a.cloud, 'packages', platform)
  expect(await fs.readdir(folder)).toHaveLength(4)
  const manifest = JSON.parse(await fs.readFile(path.join(a.cloud, 'installed.json'), 'utf8'))
  for (const name of ['plain', 'native']) {
    const token = manifest.entries.find(e => e.name === name).packages[platform].token
    expect(await fs.readFile(path.join(folder, token + '.asar'))).toEqual(await fs.readFile(path.join(a.plugins, name + '.asar')))
  }
  expect((await b.sync()).downloaded).toBe(3)
  expect((await b.sync()).downloaded).toBe(0)
  expect(b.api.installPluginFromPath).toHaveBeenCalledTimes(3)
  for (const [file] of b.api.installPluginFromPath.mock.calls) await expect(fs.stat(path.dirname(file))).rejects.toMatchObject({ code: 'ENOENT' })
})

const id = 'PLUGIN/memo/笔记/1'
const rev = '1-' + 'a'.repeat(32)
const hash = (algorithm, value) => createHash(algorithm).update(value).digest('hex')
function database(dir) { return open({ path: dir, encoding: 'binary', maxDbs: 6, mapSize: 2 ** 31 }) }
function tables(db) {
  return Object.fromEntries(['main', 'meta', 'revision', 'changelog', 'attachment'].map(name => [name,
    db.openDB({ name, encoding: name === 'attachment' ? 'binary' : 'string' })]))
}
async function setupData(root, uid) {
  await fs.writeFile(path.join(root, 'version.json'), JSON.stringify({ version: '3.0.0' }))
  const device = database(path.join(root, 'lmdb', 'device'))
  tables(device).main.putSync('SYNC/current-account', JSON.stringify({ data: { uid } }))
  await device.close()
  const dir = path.join(root, 'lmdb', 'accounts', uid ? hash('sha256', uid).slice(0, 16) : 'default')
  const edit = async callback => {
    const db = database(dir)
    try { callback(tables(db)) } finally { await db.close() }
  }
  await edit(() => {})
  return edit
}

test('真实 LMDB 中只同步当前账号的插件文档与附件，校验修订、变更日志、撤销和空轮', async () => {
  const a = await device(STORAGE_A, 'lmdb'), b = await device(STORAGE_B, 'lmdb')
  const editA = await setupData(a.root, 'one')
  const editOther = await setupData(b.root, null)
  const data = Buffer.from([0, 1, 2, 255]), md5 = hash('md5', data)
  const attrs = { type: 'image/png', length: data.length, md5, digest: 'md5-' + md5, revpos: 1, name: 'default' }
  await editA(({ main, attachment, meta }) => {
    main.putSync('ZTOOLS/something', 'private')
    main.putSync('PLUGIN/webdav-sync__dev/settings', 'private')
    main.putSync('PLUGIN/webdav-sync/data', 'private')
    const doc = { _id: id, title: 'hello', _rev: rev, _attachments: { default: { digest: attrs.digest, length: data.length } } }
    main.putSync(id, JSON.stringify(doc))
    meta.putSync(id, JSON.stringify({ _rev: rev, _winningRev: rev }))
    attachment.putSync('attachment:' + id, data)
    attachment.putSync('attachment-ext:' + id, Buffer.from(JSON.stringify(attrs)))
  })
  await a.sync(false)
  expect(a.api.getPluginDataStats).not.toHaveBeenCalled()
  expect((await a.sync(true, { dryRun: true })).uploaded).toBe(1)
  expect((await a.sync(true)).uploaded).toBe(1)
  await b.sync(true)
  await editOther(({ main }) => expect(main.get(id)).toBeUndefined())
  const editB = await setupData(b.root, 'one')
  expect((await b.sync(true)).downloaded).toBe(1)
  let first
  await editB(({ main, attachment, meta, revision, changelog }) => {
    const doc = JSON.parse(main.get(id))
    first = doc._rev
    expect(first).not.toBe(rev)
    expect(doc.title).toBe('hello')
    expect(doc._attachments.default.digest).toBe(attrs.digest)
    expect(attachment.get('attachment:' + id)).toEqual(data)
    expect(JSON.parse(attachment.get('attachment-ext:' + id))).toEqual(attrs)
    expect(JSON.parse(meta.get(id))._winningRev).toBe(first)
    expect(JSON.parse(revision.get('rev:' + id + ':' + first)).doc).toEqual(doc)
    expect(JSON.parse(changelog.get('0000000001'))).toMatchObject({ seq: 1, rev: first, deleted: false })
    expect([...main.getKeys()]).toEqual([id])
  })
  expect(await b.sync(true)).toMatchObject({ uploaded: 0, downloaded: 0, deleted: 0 })
  await editA(({ main, meta }) => {
    main.removeSync(id)
    meta.putSync(id, JSON.stringify({ _rev: '2-' + 'b'.repeat(32), _deleted: true }))
  })
  await a.sync(true)
  await b.sync(true)
  await editB(({ main, attachment, meta, changelog }) => {
    expect(main.get(id)).toBeUndefined()
    expect(attachment.get('attachment:' + id)).toBeUndefined()
    expect(JSON.parse(meta.get(id))._deleted).toBe(true)
    expect(JSON.parse(changelog.get('0000000002'))).toMatchObject({ seq: 2, parentRev: first, deleted: true })
  })
})

test('旧版只有附件的键也能同步，未就绪的附件不会作为删除传播', async () => {
  const a = await device(STORAGE_A, 'old-attachments'), b = await device(STORAGE_B, 'old-attachments')
  const editA = await setupData(a.root, null)
  const editB = await setupData(b.root, null)
  const data = Buffer.from('older attachment')
  await editA(({ attachment }) => {
    const attrs = { type: 'text/plain', md5: hash('md5', data), length: data.length }
    attachment.putSync('attachment-ext:' + id, Buffer.from(JSON.stringify(attrs)))
    attachment.putSync('attachment:' + id, data)
  })
  expect((await a.sync(true)).uploaded).toBe(1)
  expect((await b.sync(true)).downloaded).toBe(1)
  await editA(({ attachment }) => attachment.removeSync('attachment:' + id))
  const result = await a.sync(true)
  expect(result.deleted).toBe(0)
  expect(result.warnings.join()).toContain('尚未就绪')
  await b.sync(true)
  await editB(({ attachment }) => expect(attachment.get('attachment:' + id)).toEqual(data))
})

test('未知数据布局时跳过文档，已完成的安装清单不受影响', async () => {
  const a = await device(STORAGE_A, 'unknown-layout')
  a.register('quick-start')
  await fs.writeFile(path.join(a.root, 'version.json'), JSON.stringify({ version: 'unknown' }))
  await expect(a.sync(true)).rejects.toThrow('不支持此 ZTools 数据布局')
  expect(JSON.parse(await fs.readFile(path.join(a.cloud, 'installed.json'), 'utf8')).entries[0].name).toBe('quick-start')
  await expect(fs.stat(path.join(a.root, 'lmdb'))).rejects.toMatchObject({ code: 'ENOENT' })
})
