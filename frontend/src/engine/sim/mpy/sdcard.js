// Cartão microSD visto como dispositivo de blocos, com o mesmo conteúdo que a biblioteca SD do C++
// usa (s.fs: Map caminho → texto). O cartão é um FAT16 de 32 MB criado a partir de s.fs; depois de
// cada escrita os ficheiros voltam a ser lidos do FAT para s.fs (a lista que a peça mostra).
const SECTOR = 512
const SECTORS = 65536 // 32 MB
const SPC = 4 // setores por grupo (2 KB)
const RESERVED = 1
const FATS = 2
const ROOT = 512 // entradas na pasta principal
const FAT_LEN = 64
const ROOT_AT = RESERVED + FATS * FAT_LEN
const DATA_AT = ROOT_AT + (ROOT * 32) / SECTOR
const CLUSTERS = Math.floor((SECTORS - DATA_AT) / SPC)
const enc = new TextEncoder()
const bytesOf = (v) => (v instanceof Uint8Array ? v : /[^\x00-\xff]/.test(v) ? enc.encode(v) : Uint8Array.from(v, (c) => c.charCodeAt(0)))
const textOf = (b) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return s
}

function format(fs) {
  const img = new Uint8Array(SECTORS * SECTOR)
  const v = new DataView(img.buffer)
  img.set([0xeb, 0x3c, 0x90, ...enc.encode('MSDOS5.0')])
  v.setUint16(11, SECTOR, true)
  img[13] = SPC
  v.setUint16(14, RESERVED, true)
  img[16] = FATS
  v.setUint16(17, ROOT, true)
  v.setUint16(19, 0, true)
  img[21] = 0xf8
  v.setUint16(22, FAT_LEN, true)
  v.setUint16(24, 63, true)
  v.setUint16(26, 255, true)
  v.setUint32(32, SECTORS, true)
  img.set([0x80, 0, 0x29, 0x41, 0x44, 0x4a, 0x31, ...enc.encode('ADJELTRON  FAT16   ')], 36)
  img[510] = 0x55
  img[511] = 0xaa
  let next = 2
  const fat = (n, x) => {
    for (let k = 0; k < FATS; k++) v.setUint16((RESERVED + k * FAT_LEN) * SECTOR + n * 2, x, true)
  }
  fat(0, 0xfff8)
  fat(1, 0xffff)
  const alloc = (bytes, min = 0) => {
    const n = Math.max(min, Math.ceil(bytes.length / (SPC * SECTOR)))
    if (!n || next + n > CLUSTERS) return 0
    const first = next
    for (let i = 0; i < n; i++) fat(first + i, i === n - 1 ? 0xffff : first + i + 1)
    img.set(bytes, (DATA_AT + (first - 2) * SPC) * SECTOR)
    next += n
    return first
  }
  // entrada de pasta (com nome comprido quando não cabe em 8.3)
  const entry = (name, dir, first, size, used) => {
    const out = []
    const m = name.toUpperCase().match(/^([^.]{1,8})(?:\.([^.]{1,3}))?$/)
    let short
    if (m && name === name.toUpperCase() && /^[\w$~!#%&@^(){}'`.-]+$/.test(name)) short = (m[1].padEnd(8) + (m[2] || '').padEnd(3)).toUpperCase()
    else {
      const clean = name.toUpperCase().replace(/[^A-Z0-9_.]/g, '_')
      const dot = clean.lastIndexOf('.')
      const base = (dot > 0 ? clean.slice(0, dot) : clean).replace(/\./g, '').slice(0, 5)
      const ext = dot > 0 ? clean.slice(dot + 1, dot + 4) : ''
      let k = 1
      do short = `${base}~${k++}`.padEnd(8) + ext.padEnd(3)
      while (used.has(short))
      let sum = 0
      for (const c of enc.encode(short)) sum = (((sum & 1) << 7) + (sum >> 1) + c) & 255
      const u = [...name].flatMap((c) => c.charCodeAt(0))
      const n = Math.ceil(u.length / 13)
      for (let i = n; i >= 1; i--) {
        const e = new Uint8Array(32)
        const d = new DataView(e.buffer)
        e[0] = i | (i === n ? 0x40 : 0)
        e[11] = 0x0f
        e[13] = sum
        ;[1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30].forEach((at, j) => {
          const q = (i - 1) * 13 + j
          d.setUint16(at, q < u.length ? u[q] : q === u.length ? 0 : 0xffff, true)
        })
        out.push(e)
      }
    }
    used.add(short)
    const e = new Uint8Array(32)
    const d = new DataView(e.buffer)
    e.set(enc.encode(short))
    e[11] = dir ? 0x10 : 0x20
    d.setUint16(24, ((2026 - 1980) << 9) | (1 << 5) | 1, true)
    d.setUint16(26, first, true)
    d.setUint32(28, dir ? 0 : size, true)
    out.push(e)
    return out
  }
  const tree = { dirs: {}, files: {} }
  for (const [path, data] of fs) {
    const seg = path.split('/').filter(Boolean)
    let d = tree
    const last = data == null ? seg.length : seg.length - 1
    for (let i = 0; i < last; i++) d = d.dirs[seg[i]] ||= { dirs: {}, files: {} }
    if (data != null) d.files[seg.at(-1)] = data
  }
  const build = (node) => {
    const used = new Set()
    const list = []
    for (const [name, sub] of Object.entries(node.dirs)) list.push(...entry(name, true, alloc(build(sub), 1), 0, used))
    for (const [name, data] of Object.entries(node.files)) {
      const b = bytesOf(data)
      list.push(...entry(name, false, alloc(b), b.length, used))
    }
    const out = new Uint8Array(list.length * 32)
    list.forEach((e, i) => out.set(e, i * 32))
    return out
  }
  img.set(build(tree).subarray(0, ROOT * 32), ROOT_AT * SECTOR)
  return img
}

// FAT16 (o nosso ou o que o programa criou com VfsFat.mkfs) → Map caminho → texto; null se não é FAT16
function parse(img) {
  let base = 0
  const v = new DataView(img.buffer)
  if (v.getUint16(510, true) !== 0xaa55) return null
  if (v.getUint16(11, true) !== SECTOR) base = v.getUint32(454, true) // com tabela de partições
  const b = base * SECTOR
  if (b + SECTOR > img.length || v.getUint16(b + 11, true) !== SECTOR) return null
  const spc = img[b + 13]
  const res = v.getUint16(b + 14, true)
  const root = v.getUint16(b + 17, true)
  const len = v.getUint16(b + 22, true)
  if (!spc || !root || !len) return null
  const rootAt = base + res + img[b + 16] * len
  const data = rootAt + Math.ceil((root * 32) / SECTOR)
  const total = v.getUint16(b + 19, true) || v.getUint32(b + 32, true)
  const fat12 = (total - (data - base)) / spc < 4085
  const nextOf = (n) => {
    const at = (base + res) * SECTOR
    if (!fat12) return v.getUint16(at + n * 2, true)
    const w = v.getUint16(at + n + (n >> 1), true)
    const x = n & 1 ? w >> 4 : w & 0xfff
    return x >= 0xff8 ? 0xffff : x
  }
  const chain = (n) => {
    const parts = []
    for (let k = 0; n >= 2 && n < 0xfff0 && k < 70000; k++, n = nextOf(n)) {
      const at = (data + (n - 2) * spc) * SECTOR
      parts.push(img.subarray(at, at + spc * SECTOR))
    }
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
    let p = 0
    for (const x of parts) {
      out.set(x, p)
      p += x.length
    }
    return out
  }
  const fs = new Map()
  const walk = (dir, path, depth) => {
    let long = []
    const d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength)
    for (let i = 0; i + 32 <= dir.length; i += 32) {
      if (!dir[i]) break
      const attr = dir[i + 11]
      if (dir[i] === 0xe5) {
        long = []
        continue
      }
      if (attr === 0x0f) {
        const part = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30].map((at) => d.getUint16(i + at, true))
        long.unshift(...part)
        continue
      }
      // byte 12: nome e extensão em minúsculas (sem precisar de nome comprido)
      const part = (a, z, low) => {
        const t = textOf(dir.subarray(i + a, i + z)).trim()
        return dir[i + 12] & low ? t.toLowerCase() : t
      }
      const short = part(0, 8, 8) + (dir[i + 8] !== 32 ? `.${part(8, 11, 16)}` : '')
      const z = long.indexOf(0)
      const name = long.length ? String.fromCharCode(...(z < 0 ? long.filter((c) => c !== 0xffff) : long.slice(0, z))) : short
      long = []
      if (attr & 8 || short === '.' || short === '..') continue
      const full = `${path}/${name}`
      const body = chain(d.getUint16(i + 26, true))
      if (attr & 0x10) {
        fs.set(full, null)
        if (depth < 8) walk(body, full, depth + 1)
      } else fs.set(full, textOf(body.subarray(0, d.getUint32(i + 28, true))))
    }
  }
  walk(img.slice(rootAt * SECTOR, data * SECTOR), '', 0)
  return fs
}

// s: estado da peça (microSD ou a ranhura da placa); o mesmo cartão para machine.SDCard e para SPI
const cards = new WeakMap()
export function cardOf(s) {
  if (!cards.has(s)) cards.set(s, openCard(s))
  return cards.get(s)
}
function openCard(s) {
  if (!s.fs) s.fs = new Map()
  let img = format(s.fs)
  let seen = s.fs
  let dirty = false
  let timer = null
  const sync = () => {
    timer = null
    if (!dirty) return
    dirty = false
    const fs = parse(img)
    if (fs) s.fs = seen = fs
  }
  return {
    sectors: SECTORS,
    read(at, n) {
      // a biblioteca SD trocou o conteúdo (outra simulação com o mesmo cartão)
      if (s.fs !== seen) {
        img = format(s.fs)
        seen = s.fs
      }
      return img.slice(at, at + n)
    },
    write(at, bytes) {
      img.set(bytes, at)
      dirty = true
      timer ??= setTimeout(sync, 150)
    },
    sync,
  }
}
