// Rolamento de esferas: anel de fora (parado), anel de dentro (roda com o mount "inner") com os
// cantos chanfrados, e a tampa de metal, de borracha, ou a gaiola com as esferas à vista.
import { THREE, latheGeo, geo, mat, useFrame, useRef } from '../kit.jsx'
import { mountRotNow } from '../../../functions/mechLive.js'
import { rolDims } from '@shared/parts/rolamento.js'

// anel de r0 a r1 com chanfro b
const ring = (r0, r1, y0, y1, b) => latheGeo(`rol${r0},${r1},${y0},${y1}`, [[r0 + b, y0], [r1 - b, y0], [r1, y0 + b], [r1, y1 - b], [r1 - b, y1], [r0 + b, y1], [r0, y1 - b], [r0, y0 + b], [r0 + b, y0]], 48)

function Model({ part }) {
  const c = part.config || {}
  const { d, D, W } = rolDims(c)
  const t = (D - d) / 2 // espessura total entre o furo e o exterior
  const b = Math.min(0.03, t * 0.08)
  const ri = d / 2 + t * 0.28
  const ro = D / 2 - t * 0.22
  const inner = useRef()
  useFrame(() => {
    if (inner.current) inner.current.rotation.y = mountRotNow(part.id, 'inner')
  })
  const steel = mat('#d3d8dc', 0.95, 0.2)
  const open = c.vedante === 'aberto'
  const rb = Math.min((ro - ri) / 2 + t * 0.06, W * 0.4)
  const rm = (ri + ro) / 2
  const n = Math.max(6, Math.floor((2 * Math.PI * rm) / (rb * 2.6)))
  return (
    <group>
      <mesh geometry={ring(ro, D / 2, 0, W, b)} material={steel} castShadow receiveShadow />
      <group ref={inner}>
        <mesh geometry={ring(d / 2, ri, 0, W, b)} material={steel} castShadow />
        {/* risco de caneta no anel: vê-se a rodar */}
        <mesh position={[(d / 2 + ri) / 2, W + 0.001, 0]} geometry={geo(`rolMark${t}`, () => new THREE.BoxGeometry(t * 0.2, 0.004, t * 0.1))} material={mat('#e53935', 0, 0.5)} />
        {open && (
          <group rotation={[0, 0.4, 0]}>
            {Array.from({ length: n }, (_, k) => (
              <mesh key={k} position={[Math.cos((k * 2 * Math.PI) / n) * rm, W / 2, Math.sin((k * 2 * Math.PI) / n) * rm]} geometry={geo(`rolBall${rb}`, () => new THREE.SphereGeometry(rb, 16, 12))} material={mat('#e6e9eb', 1, 0.1)} />
            ))}
          </group>
        )}
      </group>
      {open ? (
        <mesh position={[0, W / 2, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={geo(`rolCage${rm},${rb}`, () => new THREE.TorusGeometry(rm, rb * 0.35, 8, 40))} material={mat('#b8923f', 0.8, 0.4)} />
      ) : (
        <mesh geometry={ring(ri + 0.005, ro, W * 0.06, W * 0.94, 0.005)} material={c.vedante === 'borracha' ? mat('#17181a', 0, 0.6) : mat('#a9afb4', 0.85, 0.35)} />
      )}
    </group>
  )
}

export default { type: 'rolamento', Model }
