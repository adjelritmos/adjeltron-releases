// Valores Python ↔ bytes, para as chamadas genéricas do módulo _adj (micropython/port/modadj.c):
// N T F, I + int32, D + double, S/B + tamanho + bytes, L + n; nas respostas também E (ValueError)
// e O (OSError).
const enc = new TextEncoder()
const dec = new TextDecoder()

export class OsError extends Error {
  constructor(errno) {
    super(`OSError ${errno}`)
    this.errno = errno
  }
}

export function encode(v) {
  const out = []
  const u32 = (n) => out.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255)
  const blobs = [] // os bytes grandes entram no fim, sem passar por push()
  let size = 0
  const flush = () => {
    if (!out.length) return
    blobs.push(Uint8Array.from(out))
    size += out.length
    out.length = 0
  }
  const bytes = (tag, b) => {
    out.push(tag)
    u32(b.length)
    flush()
    blobs.push(b)
    size += b.length
  }
  const put = (x) => {
    if (x == null) out.push(78)
    else if (x === true || x === false) out.push(x ? 84 : 70)
    else if (typeof x === 'number') {
      if (Number.isInteger(x) && Math.abs(x) < 0x3fffffff) {
        out.push(73)
        u32(x)
      } else {
        out.push(68)
        out.push(...new Uint8Array(Float64Array.of(x).buffer))
      }
    } else if (typeof x === 'string') bytes(83, enc.encode(x))
    else if (x instanceof Uint8Array) bytes(66, x)
    else if (x instanceof OsError) {
      out.push(79)
      u32(x.errno)
    } else if (x instanceof Error) bytes(69, enc.encode(x.message))
    else if (Array.isArray(x)) {
      out.push(76)
      u32(x.length)
      x.forEach(put)
    } else throw new Error(`valor sem conversão: ${typeof x}`)
  }
  put(v)
  flush()
  const all = new Uint8Array(size)
  let at = 0
  for (const b of blobs) {
    all.set(b, at)
    at += b.length
  }
  return all
}

// lista dos valores que estão no pedido
export function decodeAll(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let p = 0
  const one = () => {
    const t = buf[p++]
    if (t === 84) return true
    if (t === 70) return false
    if (t === 73) return (p += 4), v.getInt32(p - 4, true)
    if (t === 68) return (p += 8), v.getFloat64(p - 8, true)
    if (t === 83 || t === 66) {
      const n = v.getUint32(p, true)
      p += 4 + n
      const b = buf.slice(p - n, p)
      return t === 83 ? dec.decode(b) : b
    }
    if (t === 76) {
      const n = v.getUint32(p, true)
      p += 4
      return Array.from({ length: n }, one)
    }
    return null
  }
  const out = []
  while (p < buf.length) out.push(one())
  return out
}
