// Microfones (shared/parts/microfones.js):
//  - cápsula de eletreto solta (a dos módulos KY-037/038) com as 2 pernas
//  - MAX4466: placa azul de 22 × 14 mm, cápsula grande na frente, chip SOT-23-5 e os passivos
//  - MAX9814: placa azul-escura de 26 × 15 mm, cápsula, chip TDFN e 5 pinos
//  - FC-04: placa azul comprida, cápsula deitada ao lado do trimpot quadrado, LM393 e 2 LEDs
//  - INMP441: placa redonda de 14 mm com 2 filas de 3 pinos e a caixa metálica do MEMS com o furo
import { Box, Cyl, Leg, HeaderPins, THREE, geo, mat, pcbMat, METAL, liveOf } from '../kit.jsx'
import { Board, Chip, ElectretMic, Passive, PinLabels, Silk, SmdLed, Sot23, Trimpot } from './_analogModule.jsx'
import { Badge } from './group-c-ui.jsx'
import defs from '@shared/parts/microfones.js'

const DEF = Object.fromEntries(defs.map((d) => [d.type, d]))
const T = 0.16
const on = (id) => (liveOf(id)?.powered ? 1 : 0)

function Overlay2D({ info, live }) {
  if (live?.db == null) return null
  return <Badge info={info} text={`${Math.round(live.db)} dB`} color={live.led ? '#16a34a' : '#404040'} />
}

function Capsule() {
  return (
    <group>
      <ElectretMic pos={[0, 0.27, 0]} r={0.485} h={0.67} />
      {/* base (placa do FET) e as pernas */}
      <Cyl r={0.46} h={0.03} pos={[0, 0.265, 0]} color="#2f7d4f" rough={0.6} seg={28} />
      {DEF.electretMic.pins.map((p) => (
        <Leg key={p.id} from={p.pos} to={[0, 0.26, p.pos[2]]} r={0.03} />
      ))}
    </group>
  )
}

function Max4466() {
  const d = DEF.max4466
  return (
    <group>
      <Board x={[-1.1, 1.1]} z={[-0.7, 0.7]} t={T} color="#1d4ed8" r={0.1} />
      <ElectretMic pos={[0.55, T, 0]} r={0.485} h={0.55} />
      <Sot23 pos={[-0.25, T, 0.05]} n={5} />
      <Passive pos={[-0.25, T, -0.4]} kind="c" />
      <Passive pos={[-0.25, T, 0.4]} kind="r" />
      <Passive pos={[-0.02, T, 0.42]} kind="c" rotY={Math.PI / 2} />
      <Silk text="MAX4466" pos={[-0.25, T + 0.002, -0.58]} w={0.6} d={0.13} />
      <PinLabels pins={d.pins} y={T} w={0.28} d={0.12} />
      <HeaderPins pins={d.pins} base={0} up={0.45} />
      {/* trimpot do ganho, por baixo da placa */}
      <Box size={[0.36, 0.1, 0.36]} pos={[0.2, -0.05, 0.3]} color="#3b3b3b" rough={0.5} />
      <Cyl r={0.12} h={0.02} pos={[0.2, -0.11, 0.3]} color={METAL.brass} metal={1} rough={0.35} seg={14} />
    </group>
  )
}

function Max9814() {
  const d = DEF.max9814
  return (
    <group>
      <Board x={[-1.3, 1.3]} z={[-0.75, 0.75]} t={T} color="#1b2f7a" r={0.08} />
      <ElectretMic pos={[0.72, T, 0]} r={0.485} h={0.5} />
      <Chip pos={[-0.15, T, 0]} size={[0.3, 0.08, 0.3]} label="9814" />
      {[[-0.15, -0.35, 'c'], [-0.15, 0.35, 'c'], [-0.5, -0.5, 'r'], [0.1, -0.5, 'c'], [0.1, 0.5, 'r'], [-0.45, 0.55, 'c']].map(([x, z, k], i) => (
        <Passive key={i} pos={[x, T, z]} kind={k} />
      ))}
      <Silk text="MAX9814" pos={[-0.2, T + 0.002, -0.66]} w={0.6} d={0.12} />
      <PinLabels pins={d.pins} y={T} w={0.32} d={0.12} />
      <HeaderPins pins={d.pins} base={0} up={0.45} />
    </group>
  )
}

function Fc04({ part }) {
  const d = DEF.soundSensorFC04
  return (
    <group>
      <Board x={[-1.6, 1.6]} z={[-0.75, 0.75]} t={T} color="#1d4ed8" r={0.08} holes={[[0.75, -0.5, 0.15]]} />
      <ElectretMic pos={[1.05, T, 0.1]} r={0.485} h={0.6} />
      <Trimpot pos={[-0.65, T, -0.3]} kind="square" />
      <Chip pos={[0.05, T, 0.25]} label="LM393" />
      <SmdLed pos={[-0.15, T, -0.55]} color="#ff3030" read={() => on(part.id)} />
      <SmdLed pos={[0.2, T, -0.55]} color="#30ff60" read={() => (liveOf(part.id)?.led ? 1 : 0)} />
      {[[-0.15, -0.3, 'r'], [0.2, -0.3, 'r'], [-0.6, 0.3, 'c'], [-0.6, 0.5, 'r'], [0.42, -0.1, 'c']].map(([x, z, k], i) => (
        <Passive key={i} pos={[x, T, z]} kind={k} rotY={i < 2 ? Math.PI / 2 : 0} />
      ))}
      <Silk text="FC-04" pos={[-0.2, T + 0.002, 0.62]} w={0.5} d={0.14} />
      <PinLabels pins={d.pins} y={T} w={0.28} d={0.12} />
      <HeaderPins pins={d.pins} base={0} up={0.45} />
    </group>
  )
}

function Inmp441() {
  const d = DEF.inmp441
  return (
    <group>
      <mesh position={[0, T / 2, 0]} castShadow receiveShadow geometry={geo('inmpPcb', () => new THREE.CylinderGeometry(0.72, 0.72, T, 44))} material={pcbMat('#14213f')} />
      {/* caixa metálica do MEMS (4,72 × 3,76 mm) e o furo do som */}
      <Box size={[0.376, 0.1, 0.472]} pos={[0, T + 0.05, 0.08]} color="#d8c27a" metal={1} rough={0.35} />
      <Cyl r={0.04} h={0.01} pos={[0.07, T + 0.103, 0.2]} color="#0a0a0a" seg={14} />
      <Passive pos={[0, T, -0.32]} kind="c" />
      <Passive pos={[0, T, -0.5]} kind="r" />
      <Silk text="INMP441" pos={[0, T + 0.002, 0.48]} w={0.46} d={0.1} />
      <PinLabels pins={d.pins.slice(0, 3)} y={T} off={[0.2, 0]} w={0.15} d={0.08} />
      <PinLabels pins={d.pins.slice(3)} y={T} off={[-0.2, 0]} w={0.15} d={0.08} />
      <HeaderPins pins={d.pins.slice(0, 3)} base={0} up={0.45} />
      <HeaderPins pins={d.pins.slice(3)} base={0} up={0.45} />
    </group>
  )
}

export default [
  { type: 'electretMic', Model: Capsule, Overlay2D },
  { type: 'max4466', Model: Max4466, Overlay2D },
  { type: 'max9814', Model: Max9814, Overlay2D },
  { type: 'soundSensorFC04', Model: Fc04, Overlay2D },
  { type: 'inmp441', Model: Inmp441, Overlay2D },
]
