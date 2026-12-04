// Chassi-PCB seguidor de linha (shared/parts/chassisPcbLinha.js): placa FR-4 em T de cantos
// boleados, extrudida do contorno com as janelas das asas e os furos recortados; máscara da cor
// escolhida (config.matColor, azul por omissão), pistas sob a máscara (mais claras) da ponta da
// haste até à travessa, círculo dourado ao centro e, na beira de trás, o interruptor deslizante,
// os LEDs verde e vermelho e o botão de tampa amarela.
import { Box, RBox, Cyl, geo, pcbMat, THREE, METAL } from '../kit.jsx'
import { Silk } from './_analogModule.jsx'
import { PCBT, pcbOutline, pcbWindow } from '@shared/parts/chassisPcbLinha.js'
import { MATERIALS } from '@shared/parts/_materials.js'

const T = PCBT.T

function plateGeo() {
  return geo('chassisPcbLinha:2', () => {
    // forma no plano (x, s) com s = −z; a extrusão (de 0 a T) roda −90° em x: z → y, s → −z
    const path = (pts, p) => pts.forEach(([x, z], i) => (i ? p.lineTo(x, -z) : p.moveTo(x, -z)))
    const sh = new THREE.Shape()
    path(pcbOutline(), sh)
    sh.closePath()
    for (const s of [-1, 1]) {
      const h = new THREE.Path()
      path(pcbWindow(s), h)
      h.closePath()
      sh.holes.push(h)
    }
    for (const [x, z, r] of PCBT.holes) {
      const h = new THREE.Path()
      h.absarc(x, -z, r, 0, Math.PI * 2, true)
      sh.holes.push(h)
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 16 })
    g.rotateX(-Math.PI / 2)
    g.computeVertexNormals()
    return g
  })
}

// cor da pista de cobre sob a máscara: a máscara mais clara
const traceColor = (c) => '#' + new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.3).getHexString()

// pistas [[x0, z0], [x1, z1]]: 8 sinais da ponta da haste até à travessa (em leque nas pontas)
// e a alimentação (mais larga) junto às beiras da haste
const TRACES = (() => {
  const out = []
  const tip = PCBT.stem.x[1] - 0.3
  for (let i = 0; i < 8; i++) {
    const zt = (i - 3.5) * 0.2
    const zs = (i - 3.5) * 0.34
    out.push([[tip, zt], [tip - 1.0, zs], 0.05], [[tip - 1.0, zs], [4.6, zs], 0.05], [[4.6, zs], [3.7, zs * 1.8], 0.05])
  }
  for (const s of [-1, 1]) out.push([[tip - 0.6, s * 1.7], [4.0, s * 1.7], 0.11], [[4.0, s * 1.7], [2.9, s * 2.3], 0.11], [[2.9, s * 2.3], [-0.95, s * 2.3], 0.11])
  return out
})()

function Model({ part }) {
  const color = part.config?.matColor || MATERIALS.fr4.color
  const tc = traceColor(color)
  const y = T + 0.003
  const [swx, swz] = PCBT.switchAt
  const [btx, btz] = PCBT.button
  return (
    <group>
      <mesh geometry={plateGeo()} material={pcbMat(color)} castShadow receiveShadow />
      {/* pistas (caixas finas ao longo de cada troço) */}
      {TRACES.map(([[x0, z0], [x1, z1], w], i) => {
        const L = Math.hypot(x1 - x0, z1 - z0)
        return <Box key={i} size={[L + w, 0.004, w]} pos={[(x0 + x1) / 2, y, (z0 + z1) / 2]} rot={[0, -Math.atan2(z1 - z0, x1 - x0), 0]} color={tc} rough={0.5} />
      })}
      {/* anéis estanhados dos furos de fixação */}
      {PCBT.holes.map(([x, z, r]) => (
        <mesh key={`${x},${z}`} position={[x, T + 0.002, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r, r + 0.14, 24]} />
          <meshStandardMaterial color={METAL.tin} metalness={1} roughness={0.3} />
        </mesh>
      ))}
      {/* círculo dourado ao centro da travessa */}
      <Cyl r={0.42} h={0.01} pos={[PCBT.logoPad[0], T + 0.005, PCBT.logoPad[1]]} color={METAL.gold} metal={1} rough={0.25} seg={32} />
      {/* interruptor deslizante (corpo preto, chapa metálica e alavanca) */}
      <group position={[swx, T, swz]}>
        <Box size={[0.4, 0.32, 0.86]} pos={[0, 0.16, 0]} color="#151515" rough={0.5} />
        <Box size={[0.42, 0.04, 0.88]} pos={[0, 0.33, 0]} color={METAL.nickel} metal={1} rough={0.3} />
        <Box size={[0.16, 0.22, 0.18]} pos={[0, 0.45, -0.12]} color="#202020" rough={0.4} />
        {[-0.25, 0, 0.25].map((z) => (
          <Box key={z} size={[0.06, 0.04, 0.06]} pos={[0.24, 0.02, z]} color={METAL.tin} metal={1} rough={0.3} />
        ))}
      </group>
      <Silk text="ON" pos={[swx + 0.38, y, swz - 0.25]} w={0.3} d={0.15} />
      {/* LEDs SMD verde (ligado) e vermelho */}
      {[
        [PCBT.ledG, '#2bd45a'],
        [PCBT.ledR, '#ff3b30'],
      ].map(([[x, z], c]) => (
        <group key={c} position={[x, T, z]}>
          <Box size={[0.2, 0.08, 0.13]} pos={[0, 0.04, 0]} color={c} rough={0.25} />
          {[-1, 1].map((s) => (
            <Box key={s} size={[0.04, 0.07, 0.13]} pos={[s * 0.09, 0.035, 0]} color={METAL.tin} metal={1} rough={0.3} />
          ))}
        </group>
      ))}
      {/* botão de pressão 6 × 6 mm com tampa amarela */}
      <group position={[btx, T, btz]}>
        <RBox size={[0.6, 0.34, 0.6]} r={0.03} pos={[0, 0.17, 0]} color="#1b1b1b" rough={0.5} />
        <Box size={[0.62, 0.02, 0.62]} pos={[0, 0.35, 0]} color={METAL.nickel} metal={1} rough={0.3} />
        <Cyl r={0.2} h={0.2} pos={[0, 0.46, 0]} color="#f2c21b" rough={0.4} seg={20} />
      </group>
      {/* serigrafia */}
      <Silk text="LF-T8" pos={[-1.55, y, -0.85]} w={1.0} d={0.28} />
      <Silk text="L" pos={[-1.6, y, -3.75]} w={0.24} d={0.24} />
      <Silk text="R" pos={[-1.6, y, 3.75]} w={0.24} d={0.24} />
    </group>
  )
}

export default { type: 'chassisPcbLinha', Model }
