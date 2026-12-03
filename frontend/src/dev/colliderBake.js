// Colisores justos a partir do modelo 3D (só desenvolvimento; scripts/collider-bake.mjs).
// 1) o modelo é amostrado em voxels, cada um com a extensão exata da geometria que tem dentro, e o
//    interior fechado é preenchido; 2) divide-se em caixas: parte-se sempre a caixa com mais ar no
//    plano que mais ar tira, até MAX caixas ou até já não valer a pena; 3) as redondas passam a cilindro.
import * as THREE from 'three'

const MAX = 22
const GAIN = 0.002 // fração do volume da peça que um corte tem de tirar de ar
const THIN = 0.2 // cm: fios soltos na horizontal mais finos do que isto não contam

// amostras da superfície → { pts: Float32Array, lo, hi }
export function samplePoints(eachTri, root, step) {
  const inv = root.matrixWorld.clone().invert()
  const out = []
  eachTri(root, inv, (a, b, c) => {
    const e = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
    const n = Math.min(400, Math.max(1, Math.ceil(e / step)))
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const k = n - i - j
        out.push((a.x * i + b.x * j + c.x * k) / n, (a.y * i + b.y * j + c.y * k) / n, (a.z * i + b.z * j + c.z * k) / n)
      }
  })
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < out.length; i++) {
    const k = i % 3
    if (out[i] < lo[k]) lo[k] = out[i]
    if (out[i] > hi[k]) hi[k] = out[i]
  }
  return { pts: out, lo, hi }
}

export function bake(S, floor) {
  if (!S.pts.length) return []
  const lo = [...S.lo]
  const hi = [...S.hi]
  lo[1] = Math.max(lo[1], floor)
  const dim = lo.map((v, i) => Math.max(0.02, hi[i] - v))
  const vox = Math.min(0.4, Math.max(0.05, Math.max(...dim) / 90))
  const N = dim.map((d) => Math.ceil(d / vox + 1e-6) + 2) // com uma margem vazia à volta
  const at = (x, y, z) => (x * N[1] + y) * N[2] + z
  const cell = new Map() // índice → [lo3, hi3] exatos
  for (let i = 0; i < S.pts.length; i += 3) {
    const p = [S.pts[i], S.pts[i + 1], S.pts[i + 2]]
    if (p[1] < floor - 1e-4) continue
    const g = p.map((v, k) => Math.min(N[k] - 2, 1 + Math.floor((v - lo[k]) / vox)))
    const id = at(...g)
    const c = cell.get(id)
    if (!c) cell.set(id, [...p, ...p])
    else for (let k = 0; k < 3; k++) (c[k] = Math.min(c[k], p[k])), (c[k + 3] = Math.max(c[k + 3], p[k]))
  }
  // de fora para dentro: o que não se alcança é interior
  const out = new Uint8Array(N[0] * N[1] * N[2])
  const st = [0]
  out[0] = 1
  while (st.length) {
    const id = st.pop()
    const z = id % N[2]
    const y = Math.floor(id / N[2]) % N[1]
    const x = Math.floor(id / N[2] / N[1])
    for (const [a, b, c] of [[x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]]) {
      if (a < 0 || b < 0 || c < 0 || a >= N[0] || b >= N[1] || c >= N[2]) continue
      const j = at(a, b, c)
      if (out[j] || cell.has(j)) continue
      out[j] = 1
      st.push(j)
    }
  }
  const vs = []
  for (let x = 1; x < N[0] - 1; x++)
    for (let y = 1; y < N[1] - 1; y++)
      for (let z = 1; z < N[2] - 1; z++) {
        const j = at(x, y, z)
        const c = cell.get(j)
        if (c) vs.push({ g: [x, y, z], lo: [c[0], c[1], c[2]], hi: [c[3], c[4], c[5]] })
        else if (!out[j]) vs.push({ g: [x, y, z], lo: [x, y, z].map((v, k) => lo[k] + (v - 1) * vox), hi: [x, y, z].map((v, k) => lo[k] + v * vox) })
      }
  if (!vs.length) return []
  const bounds = (list) => {
    const b = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }
    for (const v of list) grow(b, v)
    return b
  }
  const grow = (b, v) => {
    for (let k = 0; k < 3; k++) (b.lo[k] = Math.min(b.lo[k], v.lo[k])), (b.hi[k] = Math.max(b.hi[k], v.hi[k]))
  }
  const vol = (b) => [0, 1, 2].reduce((s, k) => s * Math.max(0.03, b.hi[k] - b.lo[k]), 1)
  const bestCut = (leaf) => {
    let best = null
    for (let k = 0; k < 3; k++) {
      const sl = new Map()
      for (const v of leaf.list) {
        let b = sl.get(v.g[k])
        if (!b) sl.set(v.g[k], (b = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }))
        grow(b, v)
      }
      const ks = [...sl.keys()].sort((a, b) => a - b)
      const suf = []
      let acc = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }
      for (let i = ks.length - 1; i > 0; i--) {
        acc = { lo: [...acc.lo], hi: [...acc.hi] }
        grow(acc, sl.get(ks[i]))
        suf[i] = acc
      }
      const pre = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }
      for (let i = 0; i < ks.length - 1; i++) {
        grow(pre, sl.get(ks[i]))
        const gain = leaf.vol - vol(pre) - vol(suf[i + 1])
        if (!best || gain > best.gain) best = { gain, k, at: ks[i] }
      }
    }
    return best
  }
  // cilindro: projeção redonda (cantos vazios) e cheia em toda a altura
  const fitCyl = (l) => {
    const s = [0, 1, 2].map((k) => l.hi[k] - l.lo[k])
    for (let a = 0; a < 3; a++) {
      const [u, v] = [0, 1, 2].filter((k) => k !== a)
      if (Math.abs(s[u] - s[v]) > 0.06 * Math.max(s[u], s[v]) || s[u] < 6 * vox) continue
      const R = (s[u] + s[v]) / 4
      const cu = (l.lo[u] + l.hi[u]) / 2
      const cv = (l.lo[v] + l.hi[v]) / 2
      let outR = 0
      for (const w of l.list) if (Math.hypot((w.lo[u] + w.hi[u]) / 2 - cu, (w.lo[v] + w.hi[v]) / 2 - cv) > R + 0.75 * vox) outR++
      const full = (Math.PI * R * R * Math.max(s[a], vox)) / vox ** 3
      if (outR <= 0.005 * l.list.length && l.list.length > 0.8 * full) return { a, R }
    }
    return null
  }
  const mk = (list) => {
    const b = bounds(list)
    const leaf = { list, ...b, vol: vol(b) }
    leaf.cyl = fitCyl(leaf)
    leaf.cut = leaf.cyl ? null : bestCut(leaf)
    return leaf
  }
  let leaves = [mk(vs)]
  const min = GAIN * leaves[0].vol
  while (leaves.length < MAX) {
    const i = leaves.reduce((m, l, j) => ((l.cut?.gain ?? -1) > (leaves[m].cut?.gain ?? -1) ? j : m), 0)
    const l = leaves[i]
    if (!l.cut || l.cut.gain < min) break
    leaves.splice(i, 1, mk(l.list.filter((v) => v.g[l.cut.k] <= l.cut.at)), mk(l.list.filter((v) => v.g[l.cut.k] > l.cut.at)))
  }
  // fios soltos na horizontal (terminais, cabos): no real dobram-se, não seguram nada
  const d = (l) => [0, 1, 2].map((k) => l.hi[k] - l.lo[k])
  const solid = new Set(vs.map((v) => at(...v.g)))
  // parte dos voxels de uma forma que toca noutra forma (uma tira da placa toca muito; um fio, só na ponta)
  const touch = (l) => {
    const own = new Set(l.list.map((v) => at(...v.g)))
    let n = 0
    for (const v of l.list) {
      const [x, y, z] = v.g
      if ([at(x - 1, y, z), at(x + 1, y, z), at(x, y - 1, z), at(x, y + 1, z), at(x, y, z - 1), at(x, y, z + 1)].some((j) => solid.has(j) && !own.has(j))) n++
    }
    return n / l.list.length
  }
  const keep = leaves.filter((l) => {
    const s = d(l)
    return !(s[1] < THIN && Math.min(s[0], s[2]) < THIN && Math.max(s[0], s[2]) > 0.6 && touch(l) < 0.12)
  })
  if (keep.length) leaves = keep
  // cada face acaba na superfície que se vê: o que continua para outra forma (o fundo de um chip na
  // mesma camada da placa) não conta
  for (const l of leaves) {
    if (l.cyl) continue
    for (let k = 0; k < 3; k++)
      for (const dir of [1, -1]) {
        let m = -Infinity
        for (const v of l.list) {
          const g = [...v.g]
          g[k] += dir
          if (!solid.has(at(...g))) m = Math.max(m, dir > 0 ? v.hi[k] : -v.lo[k])
        }
        const now = dir > 0 ? l.hi[k] : -l.lo[k]
        if (m === -Infinity || now - m > 1.01 * vox) continue
        if (dir > 0) l.hi[k] = Math.max(m, l.lo[k] + 0.02)
        else l.lo[k] = Math.min(-m, l.hi[k] - 0.02)
      }
  }
  const r3 = (v) => Math.round(v * 1000) / 1000
  return leaves.map((l) => {
    const s = d(l).map((v) => Math.max(0.03, v))
    const c = [0, 1, 2].map((k) => (l.lo[k] + l.hi[k]) / 2)
    if (l.cyl) return [...c.map(r3), r3(l.cyl.R), r3(s[l.cyl.a]), 'xyz'[l.cyl.a]]
    return [...c.map(r3), ...s.map(r3)]
  })
}

// erro de apoio visto de cima: fração da área onde o topo do colisor e o topo da peça diferem > tol
// (colisor mais alto = o que pousar fica a flutuar; mais baixo = entra na peça; a mais = fora da peça)
export function supportError(S, boxes, floor, tol = 0.12) {
  const g = Math.max(0.1, Math.max(S.hi[0] - S.lo[0], S.hi[2] - S.lo[2]) / 80)
  const top = new Map()
  for (let i = 0; i < S.pts.length; i += 3) {
    if (S.pts[i + 1] < floor) continue
    const k = `${Math.floor(S.pts[i] / g)},${Math.floor(S.pts[i + 2] / g)}`
    top.set(k, Math.max(top.get(k) ?? -Infinity, S.pts[i + 1]))
  }
  const all = new Set(top.keys())
  const ct = new Map()
  for (const b of boxes) {
    const h = b.radius && !b.size ? [b.radius, b.radius, b.radius] : b.size.map((v) => v / 2)
    for (let x = Math.floor((b.pos[0] - h[0]) / g); x <= Math.floor((b.pos[0] + h[0] - 1e-6) / g); x++)
      for (let z = Math.floor((b.pos[2] - h[2]) / g); z <= Math.floor((b.pos[2] + h[2] - 1e-6) / g); z++) {
        const dx = (x + 0.5) * g - b.pos[0]
        const dz = (z + 0.5) * g - b.pos[2]
        let y = h[1]
        if (b.cyl === 'y' && Math.hypot(dx, dz) > h[0] + g) continue
        if (b.cyl === 'x') y = Math.sqrt(Math.max(0, h[1] ** 2 - dz ** 2))
        if (b.cyl === 'z') y = Math.sqrt(Math.max(0, h[1] ** 2 - dx ** 2))
        if (b.radius && !b.size) y = Math.sqrt(Math.max(0, h[0] ** 2 - dx * dx - dz * dz))
        const k = `${x},${z}`
        ct.set(k, Math.max(ct.get(k) ?? -Infinity, b.pos[1] + y))
        all.add(k)
      }
  }
  let over = 0
  let under = 0
  for (const k of all) {
    const t = top.get(k) ?? floor
    const c = ct.get(k) ?? floor
    if (c - t > tol) over++
    else if (t - c > tol) under++
  }
  return { over: over / all.size, under: under / all.size }
}

// variantes da configuração que podem mudar a forma
// pedaços do modelo que não tocam em mais nada (a flutuar): [{ lo, hi, gap }]; gap = folga até ao resto
export function floating(S) {
  const vox = 0.06
  const cells = new Map()
  for (let i = 0; i < S.pts.length; i += 3) {
    const g = [0, 1, 2].map((k) => Math.floor(S.pts[i + k] / vox))
    const id = g.join(',')
    if (!cells.has(id)) cells.set(id, { g, c: -1 })
  }
  const comps = []
  for (const s of cells.values()) {
    if (s.c >= 0) continue
    const st = [s]
    const C = []
    s.c = comps.length
    while (st.length) {
      const v = st.pop()
      C.push(v)
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
        const n = cells.get(`${v.g[0] + x},${v.g[1] + y},${v.g[2] + z}`)
        if (n && n.c < 0) (n.c = s.c), st.push(n)
      }
    }
    comps.push(C)
  }
  if (comps.length < 2 || comps.length > 150) return []
  comps.sort((a, b) => b.length - a.length)
  return comps.slice(1).map((C) => {
    const lo = [0, 1, 2].map((k) => C.reduce((m, v) => Math.min(m, v.g[k]), Infinity) * vox)
    const hi = [0, 1, 2].map((k) => (C.reduce((m, v) => Math.max(m, v.g[k]), -Infinity) + 1) * vox)
    // folga até ao pedaço mais perto (procura à volta, até 6 voxels; mais do que isso = muito longe)
    let near = 7
    for (let i = 0; i < C.length && near > 2; i++)
      for (let r = 2; r < near; r++) {
        const [x, y, z] = C[i].g
        let hit = false
        for (let a = -r; a <= r && !hit; a++) for (let b = -r; b <= r && !hit; b++) for (let c = -r; c <= r && !hit; c++) {
          if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue
          const n = cells.get(`${x + a},${y + b},${z + c}`)
          if (n && n.c !== C[0].c) hit = true
        }
        if (hit) near = r
      }
    return { lo, hi, gap: near * vox, n: C.length, main: comps[0].length }
  }).filter((x) => x.gap > 0.11 && x.n > 3)
}

export function bakeVariants(def, orient) {
  const out = []
  if (orient) for (const o of orient.options) if (o !== orient.d0) out.push(['pinosDir', o])
  for (const f of def.fields || []) {
    if (f.type === 'select') for (const [v] of f.options || []) if (String(v) !== String(def.config?.[f.key])) out.push([f.key, v])
    if (f.type === 'range') for (const v of [f.min, f.max]) if (v !== def.config?.[f.key]) out.push([f.key, v, true])
  }
  return out
}
