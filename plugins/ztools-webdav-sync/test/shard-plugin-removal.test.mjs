import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { afterAll, afterEach, expect, test } from 'vitest'
import { makeTrashStub, setupShard, SP, teardownShard } from './harness.mjs'

const shard = await setupShard({ shard: 'plugin-removal' })
const { services, cfg, ROOT, tmpLocal, switchDevice, STORAGE_A, STORAGE_B } = shard
const trash = makeTrashStub()
trash.install()
const readJSON = async file => JSON.parse(await fs.readFile(file, 'utf8'))
const missing = file => expect(fs.stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

async function metaFile(device, localPath, remotePath) {
  await device.activate()
  const server = new URL(cfg.serverUrl)
  server.pathname = server.pathname.replace(/\/+$/, '')
  const key = hash([server.href, cfg.username])
  const folder = await shard.baselineDirOf({ localPath, remotePath: '/' + key + remotePath })
  return path.join(folder, 'meta.json')
}

async function device(storage, remote) {
  const root = await tmpLocal(remote + path.basename(storage))
  const localPath = path.join(root, 'plugins')
  const pluginData = path.join(root, 'plugins-data')
  const sharedData = path.join(root, 'ztools-shared')
  const workspace = path.join(root, 'transfer')
  for (const dir of [localPath, pluginData, sharedData, workspace]) await fs.mkdir(dir)
  const dir = { id: 'ztools-plugins', localPath, remotePath: '/' + remote + '/v2', mode: 'two-way' }
  const cloud = path.join(ROOT, remote, 'v2')
  const manifest = () => readJSON(path.join(cloud, 'installed.json'))
  const db = new Map(), docs = new Map(), formats = new Map(), calls = []
  const snapshot = { registryPresent: true, platform: 'win32-x64', account: 'accountA', pluginData, sharedData }
  const install = name => {
    const identity = randomUUID()
    db.set(name, identity)
    return { success: true, identity }
  }
  const ports = {
    storageRoot: () => null,
    trashItem: p => global.window.ztools.shellTrashItem(p),
    notify: () => {},
    async syncAdapter(request) {
      calls.push(request)
      const { op, name, expected, id, token, value } = request
      if (op === 'snapshot') return { ...snapshot, installed: [...db].map(([name, identity]) => ({ name, identity })) }
      if (op === 'market') {
        if (formats.get(name) === 'error') throw new Error('market unavailable')
        if (formats.get(name) === 'unsupported') return 'unsupported_platform'
        return formats.has(name) ? 'not_found' : 'available'
      }
      if (op === 'workspace') return workspace
      if (op === 'documents') return [...docs].map(([id, row]) => ({ id, rev: row.rev }))
      if (op === 'read-document') return docs.get(id) || null
      if (op === 'write-document') {
        expect(request.account).toBe(snapshot.account)
        expect(expected).toBe(docs.get(id)?.rev ?? null)
        if (value) docs.set(id, { rev: randomUUID(), value })
        else docs.delete(id)
        return
      }
      expect(expected).toBe(db.get(name) ?? null)
      if (op === 'remove') { db.delete(name); return { success: true } }
      if (op === 'install-market') return install(name)
      if (op === 'export') {
        const format = formats.get(name)
        const token = randomUUID()
        const hasSidecar = format === 'asar'
        await fs.writeFile(path.join(workspace, token), name + '.' + format)
        if (hasSidecar) await fs.writeFile(path.join(workspace, token + '.unpacked.zip'), 'native')
        return { format, token, hasSidecar }
      }
      if (op === 'install-package') {
        expect(await fs.readFile(path.join(workspace, token), 'utf8')).toBe(name + '.' + formats.get(name))
        if (request.hasSidecar) expect(await fs.readFile(path.join(workspace, token + '.unpacked.zip'), 'utf8')).toBe('native')
        return install(name)
      }
      throw new Error(op)
    },
  }
  const activate = async () => {
    await switchDevice(storage)
    services.host.setHostPorts(ports)
  }
  const sync = async (handlers = {}, prefs = {}, connection = cfg) => {
    await activate()
    return services.sync.syncDirectory(connection, dir, { ...SP, ztoolsPluginDocuments: true, ignoreHidden: false, leaseLock: false, ...prefs }, handlers)
  }
  return { dir, cloud, manifest, db, docs, formats, ports, snapshot, calls, install, sync, workspace, activate }
}

afterEach(() => services.host.setHostPorts(null))
afterAll(() => teardownShard(shard))

test('市场只存安装记录。卸载以登记为准，两端磁盘残留不回装，主动重装开启下一代', async () => {
  const a = await device(STORAGE_A, 'uninstall')
  const b = await device(STORAGE_B, 'uninstall')
  const names = ['cafe-notice', 'quick-start']
  for (const name of names) {
    a.install(name)
    await fs.writeFile(path.join(a.dir.localPath, name + '.asar'), 'locked')
  }
  await a.sync()
  expect((await a.manifest()).entries).toEqual(names.map(name => ({ name, generation: 1, kind: 'market' })))
  await missing(path.join(a.cloud, 'packages'))
  b.snapshot.platform = 'darwin-arm64'
  await b.sync()
  expect(b.calls.filter(r => r.op === 'install-market').map(r => r.name)).toEqual(names)
  b.install('quick-start')
  a.db.clear()
  await a.sync()
  await b.sync()
  await a.sync()
  expect([...a.db, ...b.db]).toEqual([])
  expect((await a.manifest()).entries.every(r => r.kind === 'removed')).toBe(true)
  expect(await fs.readFile(path.join(a.dir.localPath, 'quick-start.asar'), 'utf8')).toBe('locked')
  b.install('quick-start')
  await b.sync()
  await a.sync()
  expect([...a.db.keys()]).toEqual(['quick-start'])
  expect((await a.manifest()).entries[1].generation).toBe(2)
})

test('离线时分别移除不同插件，同步后双方都保持卸载', async () => {
  const a = await device(STORAGE_A, 'offline'), b = await device(STORAGE_B, 'offline')
  a.install('x')
  a.install('y')
  await a.sync()
  await b.sync()
  a.db.delete('x')
  b.db.delete('y')
  await a.sync()
  await b.sync()
  await a.sync()
  expect([...a.db, ...b.db]).toEqual([])
})

test('私有目录、ASAR 和配套包按平台传输，重新收录后回收旧包', async () => {
  const a = await device(STORAGE_A, 'private'), b = await device(STORAGE_B, 'private')
  for (const name of ['zip', 'asar']) {
    a.formats.set(name, name)
    b.formats.set(name, name)
    a.install(name)
  }
  await a.sync()
  const folder = path.join(a.cloud, 'packages', a.snapshot.platform)
  expect(await fs.readdir(folder)).toHaveLength(3)
  b.snapshot.platform = 'linux-x64'
  expect((await b.sync()).warnings.filter(w => w.includes('私有包'))).toHaveLength(2)
  expect(b.db.size).toBe(0)
  b.snapshot.platform = a.snapshot.platform
  await b.sync()
  await b.sync()
  expect(b.calls.filter(r => r.op === 'install-package')).toHaveLength(2)
  expect(await fs.readdir(b.workspace)).toEqual([])
  a.install('zip')
  await a.sync()
  await b.sync()
  expect(b.calls.filter(r => r.op === 'install-package')).toHaveLength(3)
  a.db.delete('asar')
  a.formats.delete('zip')
  await a.sync()
  expect(await fs.readdir(folder)).toEqual([])
  expect((await a.manifest()).entries.map(r => r.kind)).toEqual(['removed', 'market'])
})

test('安装实例未变时也检查市场下架，并按原格式同步私有包', async () => {
  const a = await device(STORAGE_A, 'delisted'), b = await device(STORAGE_B, 'delisted')
  a.install('delisted')
  await a.sync()
  await b.sync()
  expect(b.calls.filter(r => r.op === 'install-market')).toHaveLength(1)
  expect((await a.manifest()).entries[0]).toEqual({ name: 'delisted', generation: 1, kind: 'market' })
  a.formats.set('delisted', 'zip')
  b.formats.set('delisted', 'zip')
  await a.sync()
  await b.sync()
  expect((await a.manifest()).entries[0]).toMatchObject({ name: 'delisted', generation: 1, kind: 'private' })
  expect(b.calls.filter(r => r.op === 'install-package')).toHaveLength(1)
})

test('无权限、预演、市场出错或平台不支持时不上传任何安装包', async () => {
  const a = await device(STORAGE_A, 'guard')
  a.install('demo')
  a.formats.set('demo', 'zip')
  a.ports.permissions = { getStatus: async () => ({ granted: [], pending: ['internal:db-get'] }) }
  expect((await a.sync()).permissionWait).toBe(true)
  expect(a.calls).toHaveLength(0)
  delete a.ports.permissions
  expect((await a.sync({ hints: { dryRun: true } })).dryRun).toBe(true)
  await missing(a.cloud)
  a.formats.set('demo', 'error')
  await expect(a.sync()).rejects.toThrow('market unavailable')
  await missing(path.join(a.cloud, 'installed.json'))
  const b = await device(STORAGE_B, 'guard')
  b.snapshot.platform = 'darwin-arm64'
  a.formats.set('demo', 'unsupported')
  await a.sync()
  expect(a.calls.some(r => r.op === 'export')).toBe(false)
  expect((await a.manifest()).entries).toEqual([{ name: 'demo', generation: 1, kind: 'market' }])
  await missing(path.join(a.cloud, 'packages'))
  b.formats.set('demo', 'unsupported')
  expect((await b.sync()).warnings.join()).toContain('无法从市场安装')
  expect(b.db.has('demo')).toBe(false)
  b.formats.delete('demo')
  await b.sync()
  expect(b.calls.filter(r => r.op === 'install-market').map(r => r.name)).toEqual(['demo'])
})

test('已有清单的插件首次查询市场失败，随后从设置卸载仍会同步', async () => {
  const a = await device(STORAGE_A, 'failed-market'), b = await device(STORAGE_B, 'failed-market')
  a.install('demo')
  b.install('demo')
  await a.sync()
  b.formats.set('demo', 'error')
  await expect(b.sync()).rejects.toThrow('market unavailable')
  b.db.delete('demo')
  b.formats.delete('demo')
  await b.sync()
  await a.sync()
  expect((await a.manifest()).entries).toEqual([{ name: 'demo', generation: 1, kind: 'removed' }])
  expect(b.calls.some(r => r.op.startsWith('install-'))).toBe(false)
  expect(a.db.has('demo')).toBe(false)
})

test('损坏的安装和文档状态不会被当成无基线，也不会重新安装或发布删除', async () => {
  const a = await device(STORAGE_A, 'broken-state'), b = await device(STORAGE_B, 'broken-state')
  const id = 'PLUGIN/memo/broken'
  const value = { doc: { _id: id, text: 'original' } }
  a.install('demo')
  a.docs.set(id, { rev: 'r1', value })
  await a.sync()
  await b.sync()
  const installMeta = await metaFile(b, b.dir.localPath, b.dir.remotePath)
  const docsPath = b.dir.remotePath + '/documents/' + hash(b.snapshot.account)
  const docsMeta = await metaFile(b, b.dir.localPath, docsPath)
  const meta = await readJSON(docsMeta)
  meta.documentSync.push(meta.documentSync[0])
  await fs.writeFile(docsMeta, JSON.stringify(meta))
  await fs.writeFile(installMeta, '{')
  b.db.clear()
  b.docs.clear()
  await a.activate()
  const previousCalls = b.calls.length
  await expect(b.sync()).rejects.toMatchObject({ errors: expect.arrayContaining([
    expect.stringContaining('文档基线包含重复记录'), expect.stringContaining('插件同步基线损坏'),
  ]) })
  expect(b.calls.slice(previousCalls).map(r => r.op)).toEqual(['snapshot'])
  expect((await a.manifest()).entries).toEqual([{ name: 'demo', generation: 1, kind: 'market' }])
  expect((await readJSON(path.join(ROOT, docsPath.slice(1), hash(id) + '.json'))).value).toEqual(value)
})

test('安装登记丢失、清单丢失时均不传播卸载或自动重装', async () => {
  const a = await device(STORAGE_A, 'lost')
  a.install('demo')
  await a.sync()
  a.snapshot.registryPresent = false
  a.db.clear()
  await expect(a.sync()).rejects.toThrow('安装登记')
  expect((await a.manifest()).entries[0].kind).toBe('market')
  a.snapshot.registryPresent = true
  await fs.unlink(path.join(a.cloud, 'installed.json'))
  await expect(a.sync()).rejects.toThrow('清单已丢失')
  expect(a.db.size).toBe(0)
})

test('只迁移旧版已确认的卸载，不从旧清单还原无人登记的插件', async () => {
  const a = await device(STORAGE_A, 'legacy')
  const old = path.join(ROOT, 'legacy', 'windows')
  await fs.mkdir(old, { recursive: true })
  await fs.writeFile(path.join(old, 'ztools-plugins.registry.json'), JSON.stringify({
    version: 1, records: [{ name: 'orphan', entity: 'orphan.asar' }],
    changes: [{ name: 'gone', entity: 'gone.asar', revision: 2, removed: true }],
  }))
  a.install('gone')
  await a.sync()
  expect(a.db.size).toBe(0)
  expect((await a.manifest()).entries).toEqual([{ name: 'gone', generation: 2, kind: 'removed' }])
})

test('迟升级设备的旧版卸载可阻止初始记录回装，保留新版主动重装', async () => {
  const a = await device(STORAGE_A, 'legacy-late'), b = await device(STORAGE_B, 'legacy-late')
  const c = await device(shard.STORAGE_C, 'legacy-late')
  const old = path.join(ROOT, 'legacy-late', 'windows')
  const legacy = { version: 1, records: [{ name: 'quick-start', entity: 'quick-start.asar' }] }
  await fs.mkdir(old, { recursive: true })
  await fs.writeFile(path.join(old, 'ztools-plugins.registry.json'), JSON.stringify(legacy))
  a.install('quick-start')
  await a.sync()
  for (const d of [b, c]) {
    await d.activate()
    const store = await shard.storeModule.openDirStore({ localPath: d.dir.localPath, remotePath: '/legacy-late/windows' })
    store.meta.pluginRegistry = { installed: legacy.records }
    await store.saveMeta()
  }
  await b.sync()
  expect(b.calls.some(r => r.op === 'install-market')).toBe(false)
  expect((await a.manifest()).entries).toEqual([{ name: 'quick-start', generation: 1, kind: 'removed' }])
  await a.sync()
  expect(a.db.size).toBe(0)
  b.install('quick-start')
  await b.sync()
  await c.sync()
  expect((await a.manifest()).entries).toEqual([{ name: 'quick-start', generation: 2, kind: 'market' }])
  expect(c.db.has('quick-start')).toBe(true)
})

test('单向补齐不传播卸载或重发私有包，拉取覆盖只按云端明确的卸载移除', async () => {
  const a = await device(STORAGE_A, 'one-way'), b = await device(STORAGE_B, 'one-way')
  a.install('gone')
  a.install('zip')
  for (const d of [a, b]) d.formats.set('zip', 'zip')
  await a.sync()
  await b.sync()
  const before = await a.manifest()
  a.db.delete('gone')
  a.install('zip')
  await a.sync({ hints: { op: 'push' } })
  expect(await a.manifest()).toEqual(before)
  await a.sync()
  const after = await a.manifest()
  expect(after.entries.find(r => r.name === 'zip').packages[a.snapshot.platform].token)
    .not.toBe(before.entries.find(r => r.name === 'zip').packages[a.snapshot.platform].token)
  const previous = b.db.get('zip')
  b.install('device-only')
  await b.sync({ hints: { op: 'pull' } })
  expect(b.db.has('gone')).toBe(true)
  expect(b.db.get('zip')).toBe(previous)
  await b.sync({ hints: { op: 'pull-full' } })
  expect(b.db.get('zip')).not.toBe(previous)
  expect(b.db.has('gone')).toBe(false)
  expect(b.db.has('device-only')).toBe(true)
})

test('同步 plugins-data、共享目录和当前账号文档附件，排除自身状态，显式删除才传播', async () => {
  const a = await device(STORAGE_A, 'data'), b = await device(STORAGE_B, 'data')
  const id = 'PLUGIN/memo/附件/1'
  const value = { doc: { _id: id, title: 'hello' }, attachment: { type: 'image/png', base64: 'AQID' } }
  a.docs.set(id, { rev: 'r1', value })
  for (const folder of [a.snapshot.pluginData, a.snapshot.sharedData]) {
    await fs.mkdir(path.join(folder, 'webdav-sync'))
    await fs.writeFile(path.join(folder, 'webdav-sync', 'secret'), 'local')
    await fs.writeFile(path.join(folder, '.memo.db'), 'db')
  }
  await a.sync()
  for (const sub of ['plugins-data', 'ztools-shared']) await missing(path.join(a.cloud, sub, 'webdav-sync'))
  b.snapshot.account = 'accountB'
  await b.sync()
  expect(b.docs.size).toBe(0)
  for (const folder of [b.snapshot.pluginData, b.snapshot.sharedData]) expect(await fs.readFile(path.join(folder, '.memo.db'), 'utf8')).toBe('db')
  b.snapshot.account = 'accountA'
  await b.sync()
  expect(b.docs.get(id).value).toEqual(value)
  a.docs.clear()
  await a.sync()
  await b.sync()
  expect(b.docs.size).toBe(0)
})

test('文档并发编辑可挂起并保留双方的版本', async () => {
  const a = await device(STORAGE_A, 'conflict'), b = await device(STORAGE_B, 'conflict')
  const id = 'PLUGIN/memo/1'
  const edit = (d, text) => d.docs.set(id, { rev: randomUUID(), value: { doc: { _id: id, text } } })
  edit(a, 'start')
  await a.sync()
  await b.sync()
  edit(a, 'a')
  edit(b, 'b')
  await a.sync()
  expect((await b.sync()).deferredConflicts).toBe(1)
  const pending = await services.sync.listPendingConflicts(b.dir, cfg)
  expect(pending).toHaveLength(1)
  const { rel } = pending[0]
  expect(rel).toMatch(/^插件文档\/memo\/1 /)
  const otherConnection = { ...cfg, username: 'another-user' }
  expect(await services.sync.setPendingChoice(b.dir, rel, 'remote', otherConnection)).toBe(false)
  b.snapshot.account = 'accountB'
  expect(await services.sync.listPendingConflicts(b.dir, cfg)).toEqual([])
  b.snapshot.account = 'accountA'
  expect(await services.sync.setPendingChoice(b.dir, rel, 'remote', cfg)).toBe(true)
  edit(b, 'b')
  expect((await b.sync()).deferredConflicts).toBe(1)
  expect((await services.sync.listPendingConflicts(b.dir, cfg))[0].choice).toBeUndefined()
  expect(await services.sync.setPendingChoice(b.dir, rel, 'both', cfg)).toBe(true)
  await b.sync()
  expect(await services.sync.listPendingConflicts(b.dir, cfg)).toEqual([])
  await a.sync()
  expect(a.docs.get(id).value.doc.text).toBe('b')
  const conflicts = path.join(a.cloud, 'document-conflicts')
  const folder = path.join(conflicts, (await fs.readdir(conflicts))[0])
  expect((await readJSON(path.join(folder, (await fs.readdir(folder))[0]))).value.doc.text).toBe('a')
})
