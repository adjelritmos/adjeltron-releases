// Auditoria dos pinos 3D (só desenvolvimento, não faz parte da app):
//   /pin-audit.html?types=a,b   (sem types: todas as peças com modelo)
// Para cada pino de pins3d(peça) mede a distância ao triângulo visível mais próximo do modelo
// (referencial da peça, sem escala). Um pino longe de toda a geometria = header/borne desenhado
// noutro sítio ou modelo sem o conector: o fio liga ao ar. Resultado em window.__pins
// [{ type, pins: [{ id, d }] }] quando document.title = 'pronto'.
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame } from '@react-three/fiber'
import { Component, useRef } from 'react'
import * as THREE from 'three'
import { MODELS } from '../components/three/models.jsx'
import { defaultConfig, DEFS, pins3d } from '@shared/components.js'

const q = new URLSearchParams(location.search)
const TYPES = (q.get('types') ? q.get('types').split(',') : Object.keys(MODELS)).filter((t) => MODELS[t] && DEFS[t])
const partOf = (type) => ({ id: `__pa_${type}`, type, config: { ...defaultConfig(type) }, parent: null, pos: [0, 0, 0], rot: [0, 0, 0] })

class Guard extends Component {
  state = { err: null }
  static getDerivedStateFromError(e) {
    return { err: e }
  }
  render() {
    return this.state.err ? null : this.props.children
  }
}

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _p = new THREE.Vector3()
const _cp = new THREE.Vector3()
const _m = new THREE.Matrix4()
const tri = new THREE.Triangle()

function audit(type, group) {
  const inv = group.matrixWorld.clone().invert()
  const pins = pins3d(partOf(type)).map((p) => ({ id: p.id, pos: new THREE.Vector3(...p.pos), d: Infinity }))
  if (!pins.length) return { type, pins: [] }
  group.updateWorldMatrix(true, true)
  const walk = (o) => {
    if (!o.visible) return
    const mat = Array.isArray(o.material) ? o.material[0] : o.material
    if (o.isMesh && !o.isSprite && o.geometry?.attributes?.position && !(mat?.transparent && mat.opacity < 0.2)) {
      const pos = o.geometry.attributes.position
      const idx = o.geometry.index
      const n = idx ? idx.count : pos.count
      const insts = o.isInstancedMesh ? o.count : 1
      const im = new THREE.Matrix4()
      for (let k = 0; k < insts; k++) {
        _m.multiplyMatrices(inv, o.matrixWorld)
        if (o.isInstancedMesh) o.getMatrixAt(k, im), _m.multiply(im)
        for (let i = 0; i + 2 < n; i += 3) {
          _a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(_m)
          _b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(_m)
          _c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(_m)
          tri.set(_a, _b, _c)
          for (const p of pins) {
            tri.closestPointToPoint(p.pos, _cp)
            const d = _cp.distanceTo(p.pos)
            if (d < p.d) p.d = d
          }
        }
      }
    }
    for (const ch of o.children) walk(ch)
  }
  walk(group)
  return { type, pins: pins.map((p) => ({ id: p.id, d: Math.round(p.d * 1000) / 1000, pos: p.pos.toArray().map((v) => Math.round(v * 1000) / 1000) })) }
}

function Scene() {
  const refs = useRef({})
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current !== 20) return
    window.__pins = TYPES.map((t) => (refs.current[t] ? audit(t, refs.current[t]) : { type: t, error: 'sem grupo' }))
    document.title = 'pronto'
  })
  return TYPES.map((t, i) => {
    const Model = MODELS[t]
    return (
      <group key={t} position={[(i % 20) * 400, 0, Math.floor(i / 20) * 400]} ref={(g) => (refs.current[t] = g)}>
        <Guard>
          <Model part={partOf(t)} />
        </Guard>
      </group>
    )
  })
}

createRoot(document.getElementById('root')).render(
  <Canvas frameloop="always" gl={{ antialias: false }} dpr={1}>
    <Scene />
  </Canvas>,
)
