// Régua de 8 sensores de linha (shared/parts/lineTracker8.js): placa preta de 86 × 16 mm com a face
// de cima na origem, os 8 sensores IR SMD por baixo (corpo preto, lente azulada do emissor e
// lente escura do recetor), um LED vermelho por canal (acende sobre a linha), os números 1–8, as
// resistências SMD e a fila de 10 furos dourados na beira da frente.
import { liveOf, mat, mergedGeo, geo, THREE } from '../kit.jsx'
import { ShapedPcb, Art, SmdField, SmdLed } from './mq2.jsx'
import { PlatedHoles } from './_boardKit.jsx'
import def, { BAR8 } from '@shared/parts/lineTracker8.js'
import { LINE_W } from '@shared/parts/lineTracker.js'

const { T, w, W, sensorX, sensorH, sensorZ } = BAR8
const LED_X = -0.45
const holes = [
  [-0.35, -W / 2 + 0.3, 0.12],
  [-0.35, W / 2 - 0.3, 0.12],
]

// serigrafia: números dos canais por trás de cada LED, nomes dos furos e o contorno dos sensores
function draw(p) {
  sensorZ.forEach((z, i) => {
    p.text(String(i + 1), -0.68, z, 0.16)
    p.rect(sensorX, z, 0.42, 0.62, { lw: 0.012 })
  })
  for (const pin of def.pins) p.text(pin.id === 'GND' ? 'G' : pin.id === 'VCC' ? 'V' : pin.id[1], 0.28, pin.pos[2], 0.07)
  for (const [x, z, r] of holes) p.ring(x, z, r, r + 0.12)
}

const bodies = () => mergedGeo('lt8:body', () => sensorZ.map((z) => [geo('lt8:bodyG', () => new THREE.BoxGeometry(0.38, sensorH, 0.58)), [sensorX, -T - sensorH / 2, z]]))
const lens = (dz) => mergedGeo(`lt8:lens${dz}`, () => sensorZ.map((z) => [geo('lt8:lensG', () => new THREE.CylinderGeometry(0.1, 0.1, 0.02, 14)), [sensorX, -T - sensorH - 0.005, z + dz]]))

function Model({ part }) {
  return (
    <group>
      <group position={[0, -T, 0]}>
        <ShapedPcb id="lt8" w={w} d={W} t={T} r={0.15} holes={holes} color="#141414" />
        <Art id="lt8" w={w} d={W} pos={[0, T + 0.0015, 0]} draw={draw} ppc={120} />
      </group>
      <mesh geometry={bodies()} material={mat('#101010', 0, 0.55)} castShadow />
      <mesh geometry={lens(-0.14)} material={mat('#3a5bd0', 0, 0.15)} />
      <mesh geometry={lens(0.14)} material={mat('#0a0a0a', 0, 0.15)} />
      {sensorZ.map((z, i) => (
        <SmdLed key={z} pos={[LED_X, 0, z]} rotY={Math.PI / 2} color="#ff3030" read={() => (liveOf(part.id)?.black?.[i] ? 1 : 0)} />
      ))}
      <SmdField id="lt8" y={0} items={sensorZ.flatMap((z) => [[-0.1, z - 0.28, Math.PI / 2, 'r'], [-0.1, z + 0.28, Math.PI / 2, 'r']])} />
      <PlatedHoles id="lt8-hdr" pts={def.pins.map((p) => [p.pos[0], p.pos[2]])} y={0} r={0.085} hole={0.045} solder={false} square={1} />
    </group>
  )
}

// 2D: a fita preta sob a régua (solta na bancada) e os LEDs acesos
function Overlay2D({ info, live }) {
  if (!live) return null
  const [, y0] = info.project([0, 0, -W / 2 - 0.05])
  const [, y1] = info.project([0, 0, W / 2 + 0.05])
  const line = live.line ?? 0
  const [, ya] = info.project([0, 0, line - LINE_W / 2])
  const [, yb] = info.project([0, 0, line + LINE_W / 2])
  const [xs] = info.project([sensorX, 0, 0])
  const top = Math.max(y0, Math.min(y1, ya))
  const bot = Math.max(y0, Math.min(y1, yb))
  return (
    <g pointerEvents="none">
      {!live.onTrack && bot > top && <rect x={xs - 14} y={top} width={28} height={bot - top} fill="#000" opacity={0.55} />}
      {sensorZ.map((z, i) => {
        const [x, y] = info.project([LED_X, 0, z])
        return live.black?.[i] ? <circle key={z} cx={x} cy={y} r={5} fill="#ff3030" opacity={0.9} filter="url(#glow)" /> : null
      })}
    </g>
  )
}

export default { type: 'lineTracker8', Model, Overlay2D }
