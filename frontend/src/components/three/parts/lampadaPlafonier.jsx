// Lâmpada LED A60 num plafonier: prato branco com o porta-lâmpadas ao centro e dois furos por onde
// entram os fios, rosca E27, corpo de plástico branco e globo opalino que acende com live.b.
import { Cyl, Halo, mat, liveOf, useFrame, useRef } from '../kit.jsx'
import { LUZ } from '@shared/parts/lampadaCasa.js'
import { PLAFONIER_LUZ_Y } from '@shared/parts/lampadaPlafonier.js'
import { latheGeo } from './_casaKit.jsx'

const BASE = [[0.001, 0], [4.85, 0], [5, 0.15], [5, 0.65], [4.9, 0.85], [4.7, 0.98], [3.6, 1.2], [2.6, 1.4], [2.25, 1.6], [2.1, 1.95], [2, 3.7], [1.9, 3.95], [1.7, 4], [1.6, 3.9], [1.6, 3.3], [0.001, 3.3]]
const E27 = Array.from({ length: 25 }, (_, i) => [1 + 0.05 * Math.cos((i * Math.PI) / 3), i / 24])
const BODY = [[1.32, 4.25], [1.5, 4.5], [1.65, 5.2], [2.1, 6.6], [2.72, 8.1], [2.8, 8.35]]
// globo: bojo de raio 3 (centro em y = 9,6) que nasce do corpo
const GLOBE = [[2.74, 8.35], ...Array.from({ length: 17 }, (_, i) => {
  const a = (-20 + (110 * i) / 16) * (Math.PI / 180)
  return [3 * Math.cos(a), PLAFONIER_LUZ_Y + 3 * Math.sin(a)]
})]

function Model({ part }) {
  const color = LUZ[part.config?.luz] || LUZ.fria
  const read = () => liveOf(part.id)?.b || 0
  const m = useRef()
  const l = useRef()
  useFrame(() => {
    const b = Math.max(0, Math.min(1.5, read()))
    if (m.current) m.current.emissiveIntensity = b * 1.8
    if (l.current) l.current.intensity = b * 700
  })
  return (
    <group>
      <mesh geometry={latheGeo('plafonierBase', BASE, 56)} material={mat('#f4f3ef', 0, 0.35)} castShadow receiveShadow />
      {/* furos dos fios, com o anel de borracha */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 3.6, 1.2, 0]} rotation={[0, 0, -s * 0.2]}>
          <Cyl r={0.34} h={0.1} pos={[0, 0.03, 0]} color="#e2e0da" rough={0.6} seg={20} />
          <Cyl r={0.2} h={0.04} pos={[0, 0.07, 0]} color="#1a1a1a" rough={0.9} seg={16} />
        </group>
      ))}
      <mesh position={[0, 3.5, 0]} scale={[1.28, 0.85, 1.28]} geometry={latheGeo('plafonierE27', E27, 28)} material={mat('#c9cdd1', 1, 0.3)} />
      <mesh geometry={latheGeo('plafonierBody', BODY, 40)} material={mat('#f2f2f0', 0, 0.35)} castShadow />
      <mesh geometry={latheGeo('plafonierGlobe', GLOBE, 40)}>
        <meshStandardMaterial ref={m} color="#f3f4f4" emissive={color} emissiveIntensity={0} roughness={0.45} toneMapped={false} />
      </mesh>
      <group position={[0, PLAFONIER_LUZ_Y, 0]}>
        <pointLight ref={l} color={color} intensity={0} distance={200} decay={2} />
        <Halo size={16} color={color} read={() => Math.min(1, read())} />
      </group>
    </group>
  )
}

function Overlay2D({ live, part }) {
  const b = live?.b || 0
  if (b < 0.03) return null
  return <circle r={30 + Math.min(1.3, b) * 30} fill={LUZ[part?.config?.luz] || LUZ.fria} opacity={Math.min(0.85, 0.25 + b * 0.5)} filter="url(#glow)" pointerEvents="none" />
}

export default { type: 'lampadaPlafonier', Model, Overlay2D }
