// Codificador JPEG (baseline, YCbCr 4:2:0) para a câmara simulada: o programa recebe um ficheiro
// .jpg verdadeiro, como o que o OV2640 entrega (esp_camera.h e módulo camera do MicroPython).
// Tabelas e DCT: norma ITU-T T.81, anexos A e K.
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]
const QY = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99]
const QC = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array(32).fill(99)]
const DC_Y = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]
const DC_C = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]
const hex = (s) => s.match(/../g).map((x) => parseInt(x, 16))
const AC_Y = [
  [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d],
  hex('01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa'),
]
const AC_C = [
  [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77],
  hex('000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa'),
]
const codes = ([bits, vals]) => {
  const out = []
  let code = 0
  let k = 0
  for (let n = 1; n <= 16; n++) {
    for (let i = 0; i < bits[n - 1]; i++) out[vals[k++]] = [code++, n]
    code <<= 1
  }
  return out
}
const H = { dy: codes(DC_Y), ay: codes(AC_Y), dc: codes(DC_C), ac: codes(AC_C) }
// DCT de 8 pontos por multiplicação de matriz (pré-calculada)
const COS = Float32Array.from({ length: 64 }, (_, i) => ((i >> 3 ? 1 : Math.SQRT1_2) / 2) * Math.cos(((2 * (i & 7) + 1) * (i >> 3) * Math.PI) / 16))

// rgb: w×h×3; quality 1–100 → Uint8Array com o ficheiro .jpg
export function encodeJpeg(rgb, w, h, quality = 80) {
  const q = Math.max(1, Math.min(100, quality))
  const s = q < 50 ? 5000 / q : 200 - q * 2
  const scale = (t) => t.map((v) => Math.max(1, Math.min(255, Math.floor((v * s + 50) / 100))))
  const ty = scale(QY)
  const tc = scale(QC)
  let out = new Uint8Array(Math.max(4096, (w * h) >> 1))
  let n = 0
  const byte = (b) => {
    if (n === out.length) {
      const big = new Uint8Array(n * 2)
      big.set(out)
      out = big
    }
    out[n++] = b
  }
  const word = (v) => (byte(v >> 8), byte(v & 255))
  const all = (a) => a.forEach(byte)
  all([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
  all([0xff, 0xdb, 0, 132, 0, ...ZIG.map((z) => ty[z]), 1, ...ZIG.map((z) => tc[z])])
  all([0xff, 0xc0, 0, 17, 8])
  word(h)
  word(w)
  all([3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])
  for (const [id, t] of [[0x00, DC_Y], [0x10, AC_Y], [0x01, DC_C], [0x11, AC_C]]) {
    all([0xff, 0xc4])
    word(19 + t[1].length)
    all([id, ...t[0], ...t[1]])
  }
  all([0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])

  let acc = 0
  let cnt = 0
  const put = (v, len) => {
    for (let i = len - 1; i >= 0; i--) {
      acc = (acc << 1) | ((v >> i) & 1)
      if (++cnt === 8) {
        byte(acc)
        if (acc === 255) byte(0)
        acc = 0
        cnt = 0
      }
    }
  }
  const tmp = new Float32Array(64)
  const z = new Int32Array(64)
  const block = (px, table, dcPrev, hd, ha) => {
    for (let y = 0; y < 8; y++)
      for (let u = 0; u < 8; u++) {
        let a = 0
        for (let x = 0; x < 8; x++) a += px[y * 8 + x] * COS[u * 8 + x]
        tmp[y * 8 + u] = a
      }
    for (let i = 0; i < 64; i++) {
      const at = ZIG[i]
      const u = at & 7
      const v = at >> 3
      let a = 0
      for (let y = 0; y < 8; y++) a += tmp[y * 8 + u] * COS[v * 8 + y]
      z[i] = Math.round(a / table[at])
    }
    const coef = (v, run, hm) => {
      const m = Math.abs(v)
      const len = m ? 32 - Math.clz32(m) : 0
      const c = hm[(run << 4) | len]
      put(c[0], c[1])
      if (len) put(v < 0 ? v + (1 << len) - 1 : v, len)
    }
    coef(z[0] - dcPrev, 0, hd)
    let last = 63
    while (last > 0 && !z[last]) last--
    for (let i = 1, run = 0; i <= last; i++) {
      if (!z[i]) {
        run++
        continue
      }
      while (run > 15) {
        put(ha[0xf0][0], ha[0xf0][1])
        run -= 16
      }
      coef(z[i], run, ha)
      run = 0
    }
    if (last < 63) put(ha[0][0], ha[0][1])
    return z[0]
  }
  const Y = new Float32Array(256)
  const Cb = new Float32Array(64)
  const Cr = new Float32Array(64)
  const b8 = new Float32Array(64)
  let dy = 0
  let db = 0
  let dr = 0
  for (let my = 0; my < h; my += 16)
    for (let mx = 0; mx < w; mx += 16) {
      Cb.fill(0)
      Cr.fill(0)
      for (let y = 0; y < 16; y++) {
        const sy = Math.min(h - 1, my + y)
        for (let x = 0; x < 16; x++) {
          const o = (sy * w + Math.min(w - 1, mx + x)) * 3
          const r = rgb[o]
          const g = rgb[o + 1]
          const b = rgb[o + 2]
          Y[y * 16 + x] = 0.299 * r + 0.587 * g + 0.114 * b - 128
          const c = (y >> 1) * 8 + (x >> 1)
          Cb[c] += (-0.168736 * r - 0.331264 * g + 0.5 * b) / 4
          Cr[c] += (0.5 * r - 0.418688 * g - 0.081312 * b) / 4
        }
      }
      for (let k = 0; k < 4; k++) {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) b8[y * 8 + x] = Y[((k >> 1) * 8 + y) * 16 + (k & 1) * 8 + x]
        dy = block(b8, ty, dy, H.dy, H.ay)
      }
      db = block(Cb, tc, db, H.dc, H.ac)
      dr = block(Cr, tc, dr, H.dc, H.ac)
    }
  if (cnt) put(0xff, 8 - cnt)
  all([0xff, 0xd9])
  return out.slice(0, n)
}
