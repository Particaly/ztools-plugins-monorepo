import fs from 'node:fs/promises'
import path from 'node:path'
import { afterAll, afterEach, expect, test } from 'vitest'
import { makeTrashStub, setupShard, SP, teardownShard } from './harness.mjs'

const shard = await setupShard({ shard: 'plugin-removal' })
const { services, cfg, ROOT, tmpLocal, switchDevice, STORAGE_A, STORAGE_B } = shard
const trash = makeTrashStub()
trash.install()
const manifest = 'ztools-plugins.registry.json'
const names = async dir => JSON.parse(await fs.readFile(path.join(dir, manifest), 'utf8')).records.map(r => r.name)

async function device(storage, remote) {
  const dir = await tmpLocal(remote + path.basename(storage))
  const db = new Map()
  const ports = {
    storageRoot: () => null,
    trashItem: p => global.window.ztools.shellTrashItem(p),
    notify: () => {},
    internal: {
      dbGet: async () => [...db.values()],
      dbPut: async (_, records) => {
        db.clear()
        for (const record of records) db.set(record.name, record)
      },
      notifyChanged: async () => {},
    },
  }
  const file = entity => path.join(dir, entity)
  const install = async (name, entity, body = name) => {
    await fs.writeFile(file(entity), body)
    db.set(name, { name, path: file(entity), installedFrom: 'market' })
  }
  await install('keep', 'keep.asar')
  const sync = async (handlers = {}, prefs = {}) => {
    await switchDevice(storage)
    services.host.setHostPorts(ports)
    return services.sync.syncDirectory(cfg, { id: 'ztools-plugins', localPath: dir, remotePath: '/' + remote, mode: 'two-way' }, { ...SP, leaseLock: false, ...prefs }, handlers)
  }
  return { dir, file, db, ports, install, sync }
}

afterEach(() => services.host.setHostPorts(null))
afterAll(() => teardownShard(shard))

test('卸载传播到云端和离线设备，旧版本、冲突与连续同步不会把它装回，允许手动重装', async () => {
  const a = await device(STORAGE_A, 'uninstall')
  const b = await device(STORAGE_B, 'uninstall')
  const cloud = path.join(ROOT, 'uninstall')
  const entity = 'memo-2.asar'
  await a.install('memo', entity)
  await a.sync()
  await a.sync()
  await b.sync()
  await b.sync()
  expect(b.db.has('memo')).toBe(true)
  await fs.mkdir(a.file('memo-old'))
  await fs.writeFile(a.file('memo-old/plugin.json'), JSON.stringify({ name: 'memo', version: '1' }))
  a.db.delete('memo')
  await fs.unlink(a.file(entity))
  // 远端指纹也发生了变化，通用双向同步此时会按「远端更新」下载。
  await fs.writeFile(path.join(cloud, entity), 'memo-changed-on-another-device')
  await a.sync()
  expect(a.db.has('memo')).toBe(false)
  await expect(fs.stat(a.file(entity))).rejects.toMatchObject({ code: 'ENOENT' })
  await expect(fs.stat(path.join(cloud, entity))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await names(cloud)).toEqual(['keep'])
  await b.sync()
  expect(b.db.has('memo')).toBe(false)
  await expect(fs.stat(b.file(entity))).rejects.toMatchObject({ code: 'ENOENT' })
  await a.sync()
  await b.sync()
  expect(await names(cloud)).toEqual(['keep'])
  expect(a.db.has('memo')).toBe(false)
  expect(b.db.has('memo')).toBe(false)
  await b.install('memo', entity, 'new install')
  await b.sync()
  await b.sync()
  await a.sync()
  await a.sync()
  expect(await fs.readFile(a.file(entity), 'utf8')).toBe('new install')
  expect(a.db.get('memo')?.path).toBe(a.file(entity))
})

test('并发卸载不同插件，清单冲突后仍保留双方的卸载操作', async () => {
  const a = await device(STORAGE_A, 'concurrent')
  const b = await device(STORAGE_B, 'concurrent')
  await a.install('x', 'x.asar')
  await a.install('y', 'y.asar')
  await a.sync()
  await a.sync()
  await b.sync()
  await b.sync()
  expect([...b.db.keys()].sort()).toEqual(['keep', 'x', 'y'])
  a.db.delete('x')
  await fs.unlink(a.file('x.asar'))
  b.db.delete('y')
  await fs.unlink(b.file('y.asar'))
  await a.sync({ hints: { source: 'watch', dirtyPaths: ['x.asar'] } })
  await b.sync()
  await b.sync()
  await a.sync()
  expect([...b.db.keys()]).toEqual(['keep'])
  expect([...a.db.keys()]).toEqual(['keep'])
  expect(await names(path.join(ROOT, 'concurrent'))).toEqual(['keep'])
  expect((await a.sync()).uploaded).toBe(0)
  expect((await b.sync()).downloaded).toBe(0)
})

test('授权失败和预演不写入卸载记录，目录插件卸载后保留排除的数据库文件', async () => {
  const a = await device(STORAGE_A, 'dir')
  const b = await device(STORAGE_B, 'dir')
  const cloud = path.join(ROOT, 'dir')
  await fs.mkdir(a.file('folder'))
  await fs.writeFile(a.file('folder/plugin.json'), JSON.stringify({ name: 'dir-plugin' }))
  a.db.set('dir-plugin', { name: 'dir-plugin', path: a.file('folder') })
  await a.sync()
  await a.sync()
  await b.sync()
  expect(b.db.has('dir-plugin')).toBe(true)
  await fs.writeFile(b.file('folder/cache.db'), 'device-local')
  const get = a.ports.internal.dbGet
  a.ports.internal.dbGet = async () => null
  expect((await a.sync()).permissionWait).toBe(true)
  a.ports.internal.dbGet = get
  expect(await names(a.dir)).toContain('dir-plugin')
  a.db.delete('dir-plugin')
  await fs.unlink(a.file('folder/plugin.json'))
  await fs.rmdir(a.file('folder'))
  const preview = await a.sync({ hints: { dryRun: true } })
  expect(preview.deleted).toBe(1)
  expect(await names(a.dir)).toContain('dir-plugin')
  expect(await names(cloud)).toContain('dir-plugin')
  await a.sync()
  await b.sync({}, { excludePatterns: ['*.db'] })
  expect(b.db.has('dir-plugin')).toBe(false)
  expect(await fs.readFile(b.file('folder/cache.db'), 'utf8')).toBe('device-local')
  expect(await names(cloud)).toEqual(['keep'])
})

test('云端卸载记录先到、目录文件仍在时，其他设备能完成卸载并保留本机文件', async () => {
  const a = await device(STORAGE_A, 'partial')
  const b = await device(STORAGE_B, 'partial')
  const cloud = path.join(ROOT, 'partial', 'folder')
  const config = JSON.stringify({ name: 'folder-plugin' })
  await fs.mkdir(a.file('folder'))
  await fs.writeFile(a.file('folder/plugin.json'), config)
  a.db.set('folder-plugin', { name: 'folder-plugin', path: a.file('folder') })
  await a.sync()
  await a.sync()
  await b.sync()
  expect(b.db.has('folder-plugin')).toBe(true)
  await fs.writeFile(b.file('folder/private.txt'), 'local data')
  a.db.delete('folder-plugin')
  await fs.unlink(a.file('folder/plugin.json'))
  await fs.rmdir(a.file('folder'))
  await a.sync()
  // 模拟清单 PUT 成功但实体 DELETE 尚未完成。
  await fs.mkdir(cloud, { recursive: true })
  await fs.writeFile(path.join(cloud, 'plugin.json'), config)
  await b.sync()
  await b.sync()
  expect(b.db.has('folder-plugin')).toBe(false)
  await expect(fs.stat(b.file('folder/plugin.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  await expect(fs.stat(path.join(cloud, 'plugin.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await fs.readFile(b.file('folder/private.txt'), 'utf8')).toBe('local data')
})

test('离线设备上同名插件已换目录，卸载按插件名生效且不删除未同步的数据', async () => {
  const a = await device(STORAGE_A, 'versions')
  const b = await device(STORAGE_B, 'versions')
  await a.install('memo', 'memo-1.asar')
  await a.sync()
  await a.sync()
  await b.sync()
  await b.sync()
  expect(b.db.has('memo')).toBe(true)
  await fs.unlink(b.file('memo-1.asar'))
  await fs.mkdir(b.file('memo-2'))
  await fs.writeFile(b.file('memo-2/plugin.json'), JSON.stringify({ name: 'memo', version: '2' }))
  await fs.writeFile(b.file('memo-2/notes.txt'), 'local')
  b.db.set('memo', { name: 'memo', path: b.file('memo-2') })
  a.db.delete('memo')
  await fs.unlink(a.file('memo-1.asar'))
  await a.sync()
  await b.sync()
  await b.sync()
  expect(b.db.has('memo')).toBe(false)
  expect(await fs.readFile(b.file('memo-2/notes.txt'), 'utf8')).toBe('local')
  await expect(fs.stat(path.join(ROOT, 'versions', 'memo-2/notes.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(await names(path.join(ROOT, 'versions'))).toEqual(['keep'])
})

test('运行中插件暂缓后仍可确认卸载，不会重新登记', async () => {
  const a = await device(STORAGE_A, 'running')
  const b = await device(STORAGE_B, 'running')
  await a.install('running', 'r.asar')
  await a.sync()
  await a.sync()
  await b.sync()
  await b.sync()
  a.db.delete('running')
  await fs.unlink(a.file('r.asar'))
  await a.sync()
  b.ports.plugins = {
    getRunning: async () => b.db.has('running') ? [b.file('r.asar')] : [],
    uninstall: async p => {
      await fs.unlink(p)
      b.db.delete('running')
      return { success: true }
    },
  }
  await b.sync()
  expect(b.db.has('running')).toBe(true)
  expect(await names(b.dir)).toEqual(['keep'])
  let prompt
  await b.sync({ onPluginRunning: async info => { prompt = info; return 'uninstall' } })
  expect(prompt.items[0]).toMatchObject({ removal: true, rel: 'r.asar' })
  expect(b.db.has('running')).toBe(false)
  await b.sync()
  expect(await names(path.join(ROOT, 'running'))).toEqual(['keep'])
})

test('旧版本升级仅据已同步过的实体识别卸载，保留尚未收到的云端新插件', async () => {
  const a = await device(STORAGE_A, 'legacy')
  const cloud = path.join(ROOT, 'legacy')
  await a.install('old', 'old.asar')
  const internal = a.ports.internal
  a.ports.internal = null
  await fs.writeFile(a.file(manifest), JSON.stringify({ version: 1, records: [
    { name: 'keep', entity: 'keep.asar' },
    { name: 'old', entity: 'old.asar' },
    { name: 'new', entity: 'new.asar' },
  ] }))
  await a.sync()
  a.ports.internal = internal
  a.db.delete('old')
  await fs.unlink(a.file('old.asar'))
  await fs.writeFile(path.join(cloud, 'new.asar'), 'new')
  await a.sync()
  expect([...a.db.keys()].sort()).toEqual(['keep', 'new'])
  expect(await names(cloud)).toEqual(['keep', 'new'])
  await expect(fs.stat(path.join(cloud, 'old.asar'))).rejects.toMatchObject({ code: 'ENOENT' })
})

test('旧版已上传的通知美化和闪电启动从设置移除后，即使 ASAR 被占用也不再登记', async () => {
  const a = await device(STORAGE_A, 'busy-legacy')
  const b = await device(STORAGE_B, 'busy-legacy')
  const cloud = path.join(ROOT, 'busy-legacy')
  const records = [
    { name: 'cafe-notice', entity: 'cafe-notice-1.0.0-f90a20b4.asar' },
    { name: 'quick-start', entity: 'quick-start-1.7.0-d6545a0c.asar' },
  ]
  for (const { name, entity } of records) await a.install(name, entity)
  // 旧版已有文件基线和上传历史，但没有保存本机注册表快照。
  const internal = a.ports.internal
  a.ports.internal = null
  await fs.writeFile(a.file(manifest), JSON.stringify({ version: 1, records: [...records, { name: 'keep', entity: 'keep.asar' }] }))
  await a.sync()
  await a.sync()
  a.ports.internal = internal
  await b.sync()
  await b.sync()
  expect(b.db.size).toBe(3)
  // 设置管理先移除登记，Windows unlink 失败后文件原样保留。
  for (const { name } of records) a.db.delete(name)
  const trashItem = a.ports.trashItem
  a.ports.trashItem = async p => {
    if (records.some(r => p === a.file(r.entity))) throw new Error("Error invoking remote method 'shell-trash-item': Error: Operation was aborted")
    return trashItem(p)
  }
  const sync = await a.sync()
  expect(sync.downloaded).toBe(0)
  expect([...a.db.keys()]).toEqual(['keep'])
  expect(await names(cloud)).toEqual(['keep'])
  for (const { entity } of records) {
    await expect(fs.stat(path.join(cloud, entity))).rejects.toMatchObject({ code: 'ENOENT' })
    await fs.stat(a.file(entity))
  }
  await b.sync()
  expect([...b.db.keys()]).toEqual(['keep'])
  // Windows 仍占用两个包时，下一轮清理不影响其他同步，也不能把残留算作已删除。
  await fs.writeFile(a.file('keep.asar'), 'updated keep')
  expect(await a.sync()).toMatchObject({ errors: [], downloaded: 0, deleted: 0 })
  expect(await fs.readFile(path.join(cloud, 'keep.asar'), 'utf8')).toBe('updated keep')
  const dir = { id: 'ztools-plugins', localPath: a.dir, remotePath: '/busy-legacy' }
  const [log] = await services.sync.listSyncLog(dir)
  expect(log).toMatchObject({ status: 'ok', errors: [], deleted: 0 })
  const pending = log.ops.filter(o => o.op === 'delete-local')
  expect(pending).toHaveLength(2)
  for (const { entity } of records) {
    expect(pending).toContainEqual(expect.objectContaining({ rel: entity, ok: false, err: expect.stringContaining('重试') }))
    expect(await services.sync._internals.baselineEntry(dir, entity)).not.toBeNull()
    await fs.stat(a.file(entity))
  }
  expect([...a.db.keys()]).toEqual(['keep'])
  a.ports.trashItem = trashItem
  expect((await a.sync()).deleted).toBe(2)
  expect(await a.sync()).toMatchObject({ downloaded: 0, uploaded: 0, deleted: 0 })
  for (const { entity } of records) {
    expect(trash.trashLog).toContain(a.file(entity))
    expect(await services.sync._internals.baselineEntry(dir, entity)).toBeNull()
  }
  await b.sync()
  for (const { entity } of records) {
    for (const dir of [a.dir, b.dir, cloud]) await expect(fs.stat(path.join(dir, entity))).rejects.toMatchObject({ code: 'ENOENT' })
  }
  expect(await names(cloud)).toEqual(['keep'])
})

test('旧版仅下载了 ASAR 还未登记，升级时不能误判为本机卸载', async () => {
  const a = await device(STORAGE_A, 'legacy-download')
  const b = await device(STORAGE_B, 'legacy-download')
  const cloud = path.join(ROOT, 'legacy-download')
  await a.install('incoming', 'incoming.asar')
  await a.sync()
  await a.sync()
  const internal = b.ports.internal
  b.ports.internal = null
  await fs.copyFile(path.join(cloud, manifest), b.file(manifest))
  await b.sync()
  expect(b.db.has('incoming')).toBe(false)
  await fs.stat(b.file('incoming.asar'))
  b.ports.internal = internal
  await b.sync()
  expect(b.db.has('incoming')).toBe(true)
  expect(await names(cloud)).toContain('incoming')
  await fs.stat(path.join(cloud, 'incoming.asar'))
})

test.each([
  ['busy-peer', 'EBUSY: resource busy or locked'],
  ['aborted-peer', 'Operation was aborted'],
])('另一台设备移除登记后重试清理被占用的 ASAR（%s）', async (remote, message) => {
  const a = await device(STORAGE_A, remote)
  const b = await device(STORAGE_B, remote)
  await a.install('quick-start', 'quick-start.asar')
  await a.sync()
  await a.sync()
  await b.sync()
  await b.sync()
  expect(b.db.has('quick-start')).toBe(true)
  a.db.delete('quick-start')
  await a.sync()
  expect(a.db.has('quick-start')).toBe(false)
  const trashItem = b.ports.trashItem
  b.ports.trashItem = async p => {
    if (p === b.file('quick-start.asar')) throw new Error(message)
    return trashItem(p)
  }
  expect(await b.sync()).toMatchObject({ errors: [], deleted: 0 })
  expect(b.db.has('quick-start')).toBe(false)
  await fs.stat(b.file('quick-start.asar'))
  b.ports.trashItem = trashItem
  expect((await b.sync()).deleted).toBe(1)
  await expect(fs.stat(b.file('quick-start.asar'))).rejects.toMatchObject({ code: 'ENOENT' })
  await a.sync()
  expect(await names(path.join(ROOT, remote))).toEqual(['keep'])
})

test('插件包回收遇到权限错误，或普通文件回收被中止时，仍保留文件并报告失败', async () => {
  const a = await device(STORAGE_A, 'trash-errors')
  await a.install('memo', 'memo.asar')
  await fs.writeFile(a.file('other.txt'), 'keep')
  await a.sync()
  await a.sync()
  a.db.delete('memo')
  await a.sync()
  await fs.unlink(path.join(ROOT, 'trash-errors', 'other.txt'))
  a.ports.trashItem = async p => {
    if (p.endsWith('memo.asar')) throw new Error('EACCES: permission denied')
    throw new Error('Operation was aborted')
  }
  await expect(a.sync()).rejects.toMatchObject({
    summary: { deleted: 0, errors: expect.arrayContaining([expect.stringContaining('memo.asar'), expect.stringContaining('other.txt')]) },
  })
  await fs.stat(a.file('memo.asar'))
  await fs.stat(a.file('other.txt'))
})

test('残留包待清理期间主动重装同一版本，保留本机插件并重新上传', async () => {
  const a = await device(STORAGE_A, 'reinstall-pending')
  await a.install('memo', 'memo.asar')
  await a.sync()
  await a.sync()
  const record = a.db.get('memo')
  a.db.delete('memo')
  await a.sync()
  const trashItem = a.ports.trashItem
  a.ports.trashItem = async () => { throw new Error('Operation was aborted') }
  expect(await a.sync()).toMatchObject({ errors: [], deleted: 0 })
  a.ports.trashItem = trashItem
  // 宿主复用了相同文件，文件指纹不变，只有登记发生变化。
  a.db.set('memo', record)
  expect((await a.sync({ hints: { dryRun: true } })).deleted).toBe(0)
  expect((await a.sync({ hints: { source: 'watch', dirtyPaths: [manifest] } })).deleted).toBe(0)
  expect(a.db.has('memo')).toBe(true)
  expect(await fs.readFile(a.file('memo.asar'), 'utf8')).toBe('memo')
  expect(await fs.readFile(path.join(ROOT, 'reinstall-pending', 'memo.asar'), 'utf8')).toBe('memo')
  expect((await a.sync()).deleted).toBe(0)
})

test('同步进行中从设置移除插件，不被轮末登记覆盖', async () => {
  const a = await device(STORAGE_A, 'during-sync')
  await a.install('memo', 'memo.asar')
  await a.sync()
  await a.sync()
  await fs.writeFile(a.file('keep.asar'), 'changed during sync')
  let removed = false
  await a.sync({ afterTransferOp: () => { removed = a.db.delete('memo') || removed } })
  expect(removed).toBe(true)
  expect(a.db.has('memo')).toBe(false)
  await a.sync()
  expect(await names(path.join(ROOT, 'during-sync'))).toEqual(['keep'])
  await expect(fs.stat(path.join(ROOT, 'during-sync', 'memo.asar'))).rejects.toMatchObject({ code: 'ENOENT' })
})

test('轮首读取注册表失败时仅检查权限，不能在轮末重新登记已卸载插件', async () => {
  const a = await device(STORAGE_A, 'no-registry')
  await a.install('memo', 'memo.asar')
  await a.sync()
  await a.sync()
  a.db.delete('memo')
  const dbGet = a.ports.internal.dbGet
  a.ports.internal.dbGet = async () => {
    a.ports.internal.dbGet = dbGet
    throw new Error('暂时无法读取')
  }
  expect((await a.sync()).permissionWait).toBe(true)
  expect(a.db.has('memo')).toBe(false)
  await a.sync()
  expect(await names(path.join(ROOT, 'no-registry'))).toEqual(['keep'])
})

test('运行中插件更新时临时卸载后中断，下次仍能从云端恢复', async () => {
  const a = await device(STORAGE_A, 'update')
  const remoteFile = path.join(ROOT, 'update', 'changing.asar')
  await a.install('changing', 'changing.asar')
  await a.sync()
  await a.sync()
  await fs.writeFile(remoteFile, 'updated version')
  let interrupted = false
  a.ports.plugins = {
    getRunning: async () => a.db.has('changing') ? [a.file('changing.asar')] : [],
    uninstall: async p => {
      await fs.unlink(p)
      a.db.delete('changing')
      interrupted = true
      return { success: true }
    },
  }
  await expect(a.sync({ shouldAbort: () => interrupted, onPluginRunning: async () => 'uninstall' })).rejects.toThrow()
  expect(interrupted).toBe(true)
  await a.sync()
  expect(await fs.readFile(a.file('changing.asar'), 'utf8')).toBe('updated version')
  expect(a.db.has('changing')).toBe(true)
})

test('批量卸载待确认时，云端清单和文件均保留', async () => {
  const a = await device(STORAGE_A, 'batch')
  const cloud = path.join(ROOT, 'batch')
  const namesToRemove = Array.from({ length: 51 }, (_, i) => 'p' + i)
  for (const name of namesToRemove) await a.install(name, name + '.asar')
  await a.sync()
  await a.sync()
  for (const name of namesToRemove) {
    a.db.delete(name)
    await fs.unlink(a.file(name + '.asar'))
  }
  expect((await a.sync()).deleteHeld).toBe(51)
  expect(await names(cloud)).toHaveLength(52)
  expect(await fs.readFile(path.join(cloud, 'p0.asar'), 'utf8')).toBe('p0')
  await services.sync.setDeleteScope({ localPath: a.dir, remotePath: '/batch' }, '', 'delete')
  expect((await a.sync()).deleted).toBe(51)
  expect(await names(cloud)).toEqual(['keep'])
})
