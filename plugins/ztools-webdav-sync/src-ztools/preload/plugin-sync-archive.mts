import path from 'node:path'
import { createHash } from 'node:crypto'
import { createGzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import AdmZip from 'adm-zip'
import { createPackage, extractAll, extractFile, getRawHeader, uncache } from '@electron/asar'
import { fs, fsp } from './svc/base.mts'
import { transferId, validToken } from './plugin-sync-common.mts'

const maxBytes = 2 ** 31 - 1

/** 同一份包可能在不同的文件系统中展开。拒绝路径别名、链接和越界条目。 */
function checkPart(part: string) {
  if (!part || /[\x00-\x1f\\/:*?"<>|]|[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) {
    throw new Error('插件包包含不安全的路径')
  }
}

function verifyManifest(data: Buffer, name: string) {
  const manifest = JSON.parse(data.toString('utf8'))
  if (manifest?.name !== name || typeof manifest.version !== 'string') throw new Error('安装包与插件清单不符')
  checkPart(manifest.version)
}

async function zipDirectory(root: string, output: string) {
  const zip = new AdmZip()
  let total = 0
  async function visit(dir: string, prefix: string) {
    for (const part of await fsp.readdir(dir)) {
      checkPart(part)
      const absolute = path.join(dir, part)
      const stat = await fsp.lstat(absolute)
      if (stat.isDirectory()) {
        zip.addFile(prefix + part + '/', Buffer.alloc(0), '', stat.mode)
        await visit(absolute, prefix + part + '/')
      } else if (stat.isFile()) {
        total += stat.size
        if (total > maxBytes) throw new Error('插件目录超过 ZIP 大小限制')
        zip.addFile(prefix + part, await fsp.readFile(absolute), '', stat.mode)
      } else throw new Error('插件目录包含链接或特殊文件，已停止打包')
    }
  }
  await visit(root, '')
  await fsp.writeFile(output, zip.toBuffer(), { flag: 'wx' })
}

/** 只打包登记对应的一个实体。Electron 中必须通过 original-fs 读 ASAR。 */
export async function exportPackage(workspace: string, source: string, name: string) {
  const token = transferId()
  const file = path.join(workspace, token)
  const stat = await fsp.lstat(source)
  if (stat.isDirectory()) {
    await zipDirectory(source, file)
    validateZip(file, name)
    return { token, format: 'zip', hasSidecar: false }
  }
  if (!stat.isFile() || !/\.asar$/i.test(source)) throw new Error('插件实体格式不受支持')
  await fsp.copyFile(source, file, fs.constants.COPYFILE_EXCL)
  const sidecar = await fsp.lstat(source + '.unpacked').catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (sidecar && !sidecar.isDirectory()) throw new Error('ASAR 配套目录无效')
  if (sidecar) await zipDirectory(source + '.unpacked', file + '.unpacked.zip')
  await validateAsar(file, name, !!sidecar)
  return { token, format: 'asar', hasSidecar: !!sidecar }
}

function validateZip(file: string, name?: string) {
  const zip = new AdmZip(file)
  const seen = new Set<string>()
  let total = 0
  for (const entry of zip.getEntries()) {
    const rel = entry.entryName.replace(/\/$/, '')
    rel.split('/').forEach(checkPart)
    const key = rel.normalize('NFC').toLowerCase()
    total += entry.header.size
    if (total > maxBytes || seen.has(key) || (entry.attr >>> 16 & 0xf000) === 0xa000) throw new Error('ZIP 包含重复、链接或过大条目')
    seen.add(key)
  }
  if (name) {
    const config = zip.getEntry('plugin.json')
    if (!config || config.header.size > 4 * 1024 * 1024) throw new Error('插件包缺少有效的 plugin.json')
    verifyManifest(config.getData(), name)
  }
  return zip
}

/** 在暂存区校验 ASAR 树、文件偏移和独立文件。带 unpack 的包在安装前合并回标准 ZPX。 */
async function validateAsar(file: string, name: string, hasSidecar: boolean) {
  const unpacked = file + '.unpacked'
  try {
    const size = (await fsp.stat(file)).size
    const first = Buffer.alloc(8)
    const handle = await fsp.open(file, 'r')
    try { await handle.read(first, 0, 8, 0) } finally { await handle.close() }
    if (first.readUInt32LE(0) !== 4 || first.readUInt32LE(4) > Math.min(size - 8, 64 * 1024 * 1024)) throw new Error('ASAR 文件头无效')
    const { header, headerSize } = getRawHeader(file)
    const seen = new Set<string>()
    let total = 0
    const extra = hasSidecar ? validateZip(file + '.unpacked.zip') : null
    function visit(files: Record<string, any>, prefix: string) {
      if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('ASAR 目录无效')
      for (const [part, entry] of Object.entries(files)) {
        checkPart(part)
        const rel = prefix + part
        const key = rel.normalize('NFC').toLowerCase()
        if (!entry || typeof entry !== 'object' || 'link' in entry || seen.has(key)) throw new Error('ASAR 包含链接或重复条目')
        seen.add(key)
        if ('files' in entry) { visit(entry.files, rel + '/'); continue }
        total += entry.size
        if (!Number.isSafeInteger(entry.size) || entry.size < 0 || total > maxBytes || (key === 'plugin.json' && entry.size > 4 * 1024 * 1024)) throw new Error('ASAR 条目大小无效')
        if (entry.unpacked) {
          const item = extra?.getEntry(rel)
          if (!item || item.header.size !== entry.size) throw new Error('ASAR 配套文件缺失或大小不符')
          const data = item.getData()
          if (entry.integrity?.hash && createHash('sha256').update(data).digest('hex') !== entry.integrity.hash) throw new Error('ASAR 配套文件校验失败')
          const dest = path.join(unpacked, rel)
          fs.mkdirSync(path.dirname(dest), { recursive: true })
          fs.writeFileSync(dest, data, { flag: 'wx', mode: entry.executable ? 0o755 : 0o644 })
        } else if (!/^\d+$/.test(entry.offset) || Number(entry.offset) + entry.size > size - headerSize - 8) {
          throw new Error('ASAR 条目位置无效')
        }
      }
    }
    visit(header.files, '')
    verifyManifest(extractFile(file, 'plugin.json', false), name)
  } finally { uncache(file) }
}

/** 上传时保持 ASAR 原样，在目标设备按 ZTools 的本地安装格式生成临时文件。 */
export async function prepareInstall(workspace: string, token: unknown, name: string, format: unknown, hasSidecar: boolean) {
  if (!validToken(token)) throw new Error('无效的暂存标识')
  const file = path.join(workspace, token)
  if (format === 'zip' && !hasSidecar) {
    validateZip(file, name)
    await fsp.rename(file, file + '.zip')
    return file + '.zip'
  }
  if (format !== 'asar') throw new Error('无效的插件包类型')
  await validateAsar(file, name, hasSidecar)
  let input = file
  if (hasSidecar) {
    const dir = file + '.content'
    try { extractAll(file, dir) } finally { uncache(file) }
    input = file + '.packed'
    await createPackage(dir, input)
  }
  await pipeline(fs.createReadStream(input), createGzip({ level: 1 }), fs.createWriteStream(file + '.zpx', { flags: 'wx' }))
  return file + '.zpx'
}
