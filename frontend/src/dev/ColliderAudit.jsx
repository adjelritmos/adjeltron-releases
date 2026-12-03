// Auditoria dos colisores (só desenvolvimento, não faz parte da app):
//   /collider-audit.html                    todas as peças com modelo 3D
//   /collider-audit.html?types=led,hcsr04   só estas
//   &cfg={"…":…}                            configuração extra (todas as peças)
// Cada modelo é montado na origem (referencial da peça, sem escala) e comparado com
// partBoxes(peça) — as caixas/bolas que a física (Rapier) e as colisões dos veículos usam:
//   sobra   quanto cada face de um colisor fica para lá da geometria que tem dentro
//           (colisor maior do que a peça → "colide" sem tocar)
//   fora    quanto a geometria da peça sai da união dos colisores (atravessa as coisas)
//   cheio   fração do volume do colisor ocupada por geometria (voxels de 2 mm: caixa grande
//           numa peça em L ou com buracos → pouco cheia)
// Resultado em window.__audit (lista) quando document.title passa a 'pronto'
// (frontend/scripts/collider-audit.mjs lê-o com o Chrome headless e escreve o relatório).
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame } from '@react-three/fiber'
import { Component, useRef, useState } from 'react'
import * as THREE from 'three'
import { PartCtx } from '../components/three/kit.jsx'
import { bake, bakeVariants, floating, samplePoints, supportError } from './colliderBake.js'
import { MODELS } from '../components/three/models.jsx'
import { defaultConfig, DEFS, partBoxes, pinOrient, pins3d, rawColliders, cylToBox } from '@shared/components.js'

// &bake=1: gera os colisores justos (scripts/collider-bake.mjs)
const q = new URLSearchParams(location.search)
const CFG = q.get('cfg') ? JSON.parse(q.get('cfg')) : {}
const TYPES = (q.get('types') ? q.get('types').split(',') : Object.keys(MODELS)).filter((t) => MODELS[t] && DEFS[t])
const partOf = (type) => ({ id: `__audit_${type}`, type, config: { ...defaultConfig(type), ...CFG }, parent: null, pos: [0, 0, 0], rot: [0, 0, 0] })

class Guard extends Component {
  state = { err: null }
  static getDerivedStateFromError(e) {
    return { err: e }
  }
  render() {
    if (this.state.err) {
      ;(window.__auditErr ||= {})[this.props.type] = String(this.state.err?.message || this.state.err)
      return null
    }
    return this.props.children
  }
}

const VOX = 0.2 // cm
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _im = new THREE.Matrix4()

// triângulos visíveis de um objeto no referencial `inv` (sem ajudantes invisíveis, sprites,
// linhas nem malhas quase transparentes) → chama fn(a, b, c)
export function eachTri(root, inv, fn) {
  root.updateWorldMatrix(true, true)
  const walk = (o) => {
    if (!o.visible) return
    const mat = Array.isArray(o.material) ? o.material[0] : o.material
    if (o.isMesh && !o.isSprite && o.geometry?.attributes?.position && !(mat?.transparent && mat.opacity < 0.2) && mat?.visible !== false && mat?.blending !== THREE.AdditiveBlending && !(mat?.colorWrite === false)) {
      const pos = o.geometry.attributes.position
      const idx = o.geometry.index
      const n = idx ? idx.count : pos.count
      const insts = o.isInstancedMesh ? o.count : 1
      for (let k = 0; k < insts; k++) {
        _m.multiplyMatrices(inv, o.matrixWorld)
        if (o.isInstancedMesh) o.getMatrixAt(k, _im), _m.multiply(_im)
        for (let i = 0; i + 2 < n; i += 3) {
          const ia = idx ? idx.getX(i) : i
          const ib = idx ? idx.getX(i + 1) : i + 1
          const ic = idx ? idx.getX(i + 2) : i + 2
          _a.fromBufferAttribute(pos, ia).applyMatrix4(_m)
          _b.fromBufferAttribute(pos, ib).applyMatrix4(_m)
          _c.fromBufferAttribute(pos, ic).applyMatrix4(_m)
          fn(_a, _b, _c)
        }
      }
    }
    for (const ch of o.children) walk(ch)
  }
  walk(root)
}

const r3 = (v) => Math.round(v * 1000) / 1000

function audit(type, group) {
  const part = partOf(type)
  const inv = group.matrixWorld.clone().invert()
  const boxes = partBoxes(part).map((b) => {
    const h = b.radius ? [b.radius, b.radius, b.radius] : b.size.map((v) => v / 2)
    return { lo: b.pos.map((p, i) => p - h[i]), hi: b.pos.map((p, i) => p + h[i]), ball: !!b.radius, src: b }
  })
  const mesh = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }
  // geometria dentro de cada colisor (caixa dos triângulos recortada pelo colisor, com 0,5 mm de tolerância)
  const inside = boxes.map(() => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }))
  // voxels ocupados pela superfície (para a fração cheia)
  const vox = new Set()
  let tris = 0
  // pinos 3D (def.pins com a orientação escolhida): distância ao triângulo-vértice mais próximo
  const pins = pins3d(part).map((p) => ({ id: p.id, pos: p.pos, d: Infinity }))
  const tlo = [0, 0, 0]
  const thi = [0, 0, 0]
  eachTri(group, inv, (a, b, c) => {
    tris++
    for (const p of pins) for (const v of [a, b, c]) {
      const d = Math.hypot(v.x - p.pos[0], v.y - p.pos[1], v.z - p.pos[2])
      if (d < p.d) p.d = d
    }
    for (let i = 0; i < 3; i++) {
      tlo[i] = Math.min(a.getComponent(i), b.getComponent(i), c.getComponent(i))
      thi[i] = Math.max(a.getComponent(i), b.getComponent(i), c.getComponent(i))
      mesh.lo[i] = Math.min(mesh.lo[i], tlo[i])
      mesh.hi[i] = Math.max(mesh.hi[i], thi[i])
    }
    boxes.forEach((bx, k) => {
      const lo = [0, 0, 0]
      const hi = [0, 0, 0]
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.max(tlo[i], bx.lo[i] - 0.05)
        hi[i] = Math.min(thi[i], bx.hi[i] + 0.05)
        if (lo[i] > hi[i]) return
      }
      const I = inside[k]
      for (let i = 0; i < 3; i++) (I.lo[i] = Math.min(I.lo[i], lo[i])), (I.hi[i] = Math.max(I.hi[i], hi[i]))
    })
    // voxeliza a caixa do triângulo (aproximação: triângulos pequenos face aos 2 mm)
    const span = Math.max(thi[0] - tlo[0], thi[1] - tlo[1], thi[2] - tlo[2])
    if (span / VOX > 40) {
      // triângulo grande: amostras na superfície
      const N = Math.ceil(span / VOX) * 2
      for (let u = 0; u <= N; u++)
        for (let v = 0; v <= N - u; v++) {
          const w = N - u - v
          const p = [0, 1, 2].map((i) => (a.getComponent(i) * u + b.getComponent(i) * v + c.getComponent(i) * w) / N)
          vox.add(p.map((x) => Math.floor(x / VOX)).join(','))
        }
    } else {
      for (let x = Math.floor(tlo[0] / VOX); x <= Math.floor(thi[0] / VOX); x++)
        for (let y = Math.floor(tlo[1] / VOX); y <= Math.floor(thi[1] / VOX); y++)
          for (let z = Math.floor(tlo[2] / VOX); z <= Math.floor(thi[2] / VOX); z++) vox.add(`${x},${y},${z}`)
    }
  })
  const out = { type, name: DEFS[type].name, tris, size: DEFS[type].size, hasCollider: DEFS[type].collider !== undefined, colliderFn: typeof DEFS[type].collider === 'function' }
  if (!tris) return { ...out, empty: true }
  out.pins = pins.map((p) => ({ id: p.id, d: r3(p.d) }))
  out.mesh = { lo: mesh.lo.map(r3), hi: mesh.hi.map(r3) }
  // voxels ocupados por coluna (x,z) → [ymin, ymax]: o "interior" de uma peça sólida conta como
  // cheio entre a superfície de baixo e a de cima (fração cheia por colunas)
  const cols = new Map()
  for (const k of vox) {
    const [x, y, z] = k.split(',').map(Number)
    const key = `${x},${z}`
    const c = cols.get(key)
    if (!c) cols.set(key, [y, y])
    else (c[0] = Math.min(c[0], y)), (c[1] = Math.max(c[1], y))
  }
  out.colliders = boxes.map((bx, k) => {
    const I = inside[k]
    const has = Number.isFinite(I.lo[0])
    // sobra por face: [-x, +x, -y, +y, -z, +z] (cm, positivo = o colisor passa da geometria)
    const gap = has ? [I.lo[0] - bx.lo[0], bx.hi[0] - I.hi[0], I.lo[1] - bx.lo[1], bx.hi[1] - I.hi[1], I.lo[2] - bx.lo[2], bx.hi[2] - I.hi[2]].map(r3) : null
    // fração cheia: colunas (x,z) do colisor com geometria × altura ocupada dentro do colisor
    let full = 0
    let total = 0
    const x0 = Math.floor(bx.lo[0] / VOX), x1 = Math.ceil(bx.hi[0] / VOX) - 1
    const z0 = Math.floor(bx.lo[2] / VOX), z1 = Math.ceil(bx.hi[2] / VOX) - 1
    const y0 = Math.floor(bx.lo[1] / VOX), y1 = Math.ceil(bx.hi[1] / VOX) - 1
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        total += y1 - y0 + 1
        const c = cols.get(`${x},${z}`)
        if (!c) continue
        const a = Math.max(c[0], y0)
        const b = Math.min(c[1], y1)
        if (b >= a) full += b - a + 1
      }
    return { lo: bx.lo.map(r3), hi: bx.hi.map(r3), ball: bx.ball, gap, fill: total ? r3(full / total) : 0 }
  })
  // geometria fora da união dos colisores (só pela caixa envolvente): [-x, +x, -y, +y, -z, +z]
  if (boxes.length) {
    const ulo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.lo[i])))
    const uhi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.hi[i])))
    out.outside = [ulo[0] - mesh.lo[0], mesh.hi[0] - uhi[0], ulo[1] - mesh.lo[1], mesh.hi[1] - uhi[1], ulo[2] - mesh.lo[2], mesh.hi[2] - uhi[2]].map(r3)
  }
  return out
}

function Scene() {
  const refs = useRef({})
  const frames = useRef(0)
  useFrame(() => {
    const n = ++frames.current
    if (n !== 20) return
    const res = []
    for (const t of TYPES) {
      const g = refs.current[t]
      try {
        res.push(g ? audit(t, g) : { type: t, error: window.__auditErr?.[t] || 'sem grupo' })
      } catch (e) {
        res.push({ type: t, error: String(e?.message || e) })
      }
    }
    window.__audit = res
    document.title = 'pronto'
  })
  // cada peça longe das outras (o recorte usa só a geometria de cada grupo)
  return TYPES.map((t, i) => {
    const Model = MODELS[t]
    return (
      <group key={t} position={[(i % 20) * 400, 0, Math.floor(i / 20) * 400]} ref={(g) => (refs.current[t] = g)}>
        <Guard type={t}>
          <PartCtx.Provider value={partOf(t)}>
            <Model part={partOf(t)} />
          </PartCtx.Provider>
        </Guard>
      </group>
    )
  })
}

// ---------- gerar colisores (&bake=1): uma peça de cada vez, com as suas variantes ----------
const SKIP = (d) => d.handColliders || d.collider === false || typeof d.collider === 'function' || ['breadboard', 'vehicle', 'car', 'walker', 'plate', 'jaws', 'liveCollider', 'thrust', 'fan', 'wheel', 'gear', 'worm', 'wormWheel', 'pulley', 'rack', 'drive', 'traction', 'rests', 'belt', 'rawScale'].some((k) => d[k] != null) || [d.collider || []].flat().some((c) => c.lift || c.load || c.jaw || c.massless || c.friction != null || c.frictionMin != null || c.restitution != null)
const toBoxes = (list) => list.map((n) => (typeof n[5] === 'string' ? cylToBox({ pos: n.slice(0, 3), radius: n[3], height: n[4], axis: n[5] }) : { pos: n.slice(0, 3), size: n.slice(3, 6) }))
const FLOAT = q.get('float')
const JOBS = FLOAT ? TYPES.map((t) => [t, null]) : q.get('bake') ? TYPES.filter((t) => !SKIP(DEFS[t])).flatMap((t) => [[t, null], ...bakeVariants(DEFS[t], pinOrient(t)).map((v) => [t, v])]) : []
const BATCH = 24

function BakeScene() {
  const refs = useRef({})
  const n = useRef(0)
  const [k, setK] = useState(0)
  const jobs = JOBS.slice(k, k + BATCH)
  useFrame(() => {
    if (++n.current < 5) return
    n.current = 0
    const res = (window.__bake ||= [])
    jobs.forEach(([type, v], i) => {
      const g = refs.current[k + i]
      const d = DEFS[type]
      try {
        g.updateWorldMatrix(true, true)
        if (FLOAT) {
          // pedaços a flutuar e pinos longe do modelo (o fio liga-se a nada)
          const S = samplePoints(eachTri, g, 0.04)
          const pins = pins3d(partOf(type)).map((p) => {
            let m = Infinity
            for (let j = 0; j < S.pts.length; j += 3) m = Math.min(m, (S.pts[j] - p.pos[0]) ** 2 + (S.pts[j + 1] - p.pos[1]) ** 2 + (S.pts[j + 2] - p.pos[2]) ** 2)
            return [p.id, Math.sqrt(m)]
          }).filter((x) => x[1] > 0.25)
          res.push({ type, pins, parts: Math.max(...d.size) > 18 || S.pts.length > 4e6 ? [] : floating(S) })
          delete refs.current[k + i]
          return
        }
        const old = rawColliders(d, defaultConfig(type), false).map((b) => ({ ...b, pos: b.pos || [0, 0, 0] }))
        const floor = Math.min(0, ...old.map((b) => b.pos[1] - (b.radius && !b.size ? b.radius : b.size[1] / 2)))
        const size = Math.max(...d.size)
        const S = samplePoints(eachTri, g, Math.min(0.12, Math.max(0.03, size / 180)))
        const list = bake(S, floor)
        res.push({ type, v, list, lo: S.lo, hi: S.hi, old: supportError(S, old, floor), neu: supportError(S, toBoxes(list), floor), nOld: old.length })
      } catch (e) {
        res.push({ type, v, error: String(e?.message || e) })
      }
      delete refs.current[k + i]
    })
    document.title = `${k}/${JOBS.length}`
    if (k + BATCH >= JOBS.length) document.title = 'pronto'
    else setK(k + BATCH)
  })
  if (k >= JOBS.length) return null
  return jobs.map(([t, v], i) => {
    const Model = MODELS[t]
    const part = { ...partOf(t), id: `__audit_${k + i}`, config: { ...defaultConfig(t), ...(v ? { [v[0]]: v[1] } : {}) } }
    return (
      <group key={k + i} position={[i * 400, 0, 0]} ref={(g) => g && (refs.current[k + i] = g)}>
        <Guard type={t}>
          <PartCtx.Provider value={part}>
            <Model part={part} />
          </PartCtx.Provider>
        </Guard>
      </group>
    )
  })
}

createRoot(document.getElementById('root')).render(
  <Canvas frameloop="always" gl={{ antialias: false }} dpr={1}>
    {q.get('bake') || FLOAT ? <BakeScene /> : <Scene />}
  </Canvas>,
)
