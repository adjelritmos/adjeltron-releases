// Memória flash de uma Pico com o MicroPython: o firmware oficial (.uf2, o mesmo que se grava na
// placa verdadeira) mais um sistema de ficheiros LittleFS com o main.py e as bibliotecas .py do
// projeto. O chip emulado (runner.js) arranca a partir daqui e corre o main.py sozinho.
import createLittleFS from 'littlefs'

export const FIRMWARE = 'MicroPython v1.20.0'
export const FLASH_SIZE = 2 * 1024 * 1024
const FLASH_BASE = 0x10000000
// geometria da placa RPI_PICO no MicroPython: os últimos 1408 KB da flash
const FS_START = 0xa0000
const FS_BLOCK = 4096
const FS_BLOCKS = 352

// ---------- recursos (carregados uma vez; em Bun o fetch também lê file://) ----------
const load = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}
let assets = null
const loadAssets = () =>
  (assets ||= Promise.all([load(new URL('./firmware/RPI_PICO-20230426-v1.20.0.uf2', import.meta.url)), load(new URL('./firmware/littlefs.wasm', import.meta.url))]).catch((e) => {
    assets = null // a próxima simulação volta a tentar
    throw e
  }))

// ---------- UF2: blocos de 512 bytes com 256 de dados e o endereço de destino ----------
export function writeUf2(uf2, flash) {
  const v = new DataView(uf2.buffer, uf2.byteOffset, uf2.byteLength)
  for (let o = 0; o + 512 <= uf2.length; o += 512) {
    if (v.getUint32(o, true) !== 0x0a324655 || v.getUint32(o + 4, true) !== 0x9e5d5157) continue
    const at = v.getUint32(o + 12, true) - FLASH_BASE
    const size = v.getUint32(o + 16, true)
    if (at >= 0 && at + size <= flash.length) flash.set(uf2.subarray(o + 32, o + 32 + size), at)
  }
}

// ---------- LittleFS ----------
async function littleFs(wasmBinary, files) {
  const img = new Uint8Array(FS_BLOCKS * FS_BLOCK).fill(0xff)
  const lfs = await createLittleFS({ wasmBinary })
  const read = lfs.addFunction((_c, block, off, buf, size) => {
    const at = block * FS_BLOCK + off
    lfs.HEAPU8.set(img.subarray(at, at + size), buf)
    return 0
  }, 'iiiiii')
  const prog = lfs.addFunction((_c, block, off, buf, size) => {
    img.set(lfs.HEAPU8.subarray(buf, buf + size), block * FS_BLOCK + off)
    return 0
  }, 'iiiiii')
  const erase = lfs.addFunction((_c, block) => {
    img.fill(0xff, block * FS_BLOCK, (block + 1) * FS_BLOCK)
    return 0
  }, 'iii')
  const sync = lfs.addFunction(() => 0, 'ii')
  const cfg = lfs._new_lfs_config(read, prog, erase, sync, FS_BLOCKS, FS_BLOCK)
  const fs = lfs._new_lfs()
  lfs._lfs_format(fs, cfg)
  lfs._lfs_mount(fs, cfg)
  const write = lfs.cwrap('lfs_write_file', 'number', ['number', 'string', 'string', 'number'])
  const enc = new TextEncoder()
  // (o tamanho é em bytes UTF-8, não em caracteres: com acentos o ficheiro ficava cortado)
  for (const [name, text] of Object.entries(files)) write(fs, name, text, enc.encode(text).length)
  lfs._lfs_unmount(fs)
  lfs._free(fs)
  lfs._free(cfg)
  return img
}

// O boot.py que fica espera que a consola USB ligue: sem isso perdia-se o que um programa imprime
// nos primeiros milésimos de segundo (na placa verdadeira acontece o mesmo).
const BOOT = `# Espera que o Monitor Série (USB) ligue, para não perder os primeiros print()
import time
time.sleep_ms(40)
`
const py = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
// O LittleFS em WebAssembly não cria pastas. Os módulos de pacotes ("umqtt/simple.py") vão para a
// raiz com outro nome e um boot.py de uso único arruma-os na placa, antes do main.py.
function flatten(files) {
  const out = {}
  const moves = []
  for (const [path, text] of Object.entries(files)) {
    const clean = path.split('/').filter((s) => s && s !== '.' && s !== '..').join('/')
    if (!clean) continue
    if (clean.includes('/')) {
      const tmp = `_adj${moves.length}.tmp`
      out[tmp] = text
      moves.push([tmp, clean])
    } else out[clean] = text
  }
  if (!moves.length) return { 'boot.py': BOOT, ...out }
  const dirs = new Set()
  for (const [, to] of moves) {
    const segs = to.split('/').slice(0, -1)
    segs.forEach((_, i) => dirs.add(segs.slice(0, i + 1).join('/')))
  }
  const lines = ['import os']
  for (const d of dirs) lines.push(`os.mkdir(${py(d)})`)
  for (const [from, to] of moves) lines.push(`os.rename(${py(from)}, ${py(to)})`)
  // o boot.py definitivo (o do projeto, se o tiver) volta ao seu nome e corre a seguir
  out['_adj_boot.tmp'] = out['boot.py'] ?? BOOT
  lines.push("os.remove('boot.py')", "os.rename('_adj_boot.tmp', 'boot.py')", 'del os', "exec(open('boot.py').read())")
  out['boot.py'] = `${lines.join('\n')}\n`
  return out
}

// files: { 'main.py': texto, 'ssd1306.py': texto, 'umqtt/simple.py': texto… } → flash de 2 MB
export async function buildFlash(files) {
  const [uf2, wasm] = await loadAssets()
  const flash = new Uint8Array(FLASH_SIZE).fill(0xff)
  writeUf2(uf2, flash)
  flash.set(await littleFs(wasm, flatten(files)), FS_START)
  return flash
}

// ficheiros .py das bibliotecas do projeto: [{ name, files }] → { caminho: texto }
export function pythonLibs(libs = []) {
  const out = {}
  for (const l of libs) for (const [name, text] of Object.entries(l.files || {})) if (/\.py$/i.test(name) && name !== 'main.py') out[name] = text
  return out
}
