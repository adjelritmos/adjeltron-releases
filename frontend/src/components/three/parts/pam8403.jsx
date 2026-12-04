// Amplificador PAM8403 (shared/parts/pam8403.js): placa verde de 21 × 18 mm com o chip SOP-16
// ao centro, os condensadores e resistências SMD de cada lado, os furos metalizados das saídas
// (L− L+ … R+ R−, em cima) e da entrada/alimentação (L ⊥ R … 5V+ −, em baixo) e a serigrafia.
import { Chip } from '../kit.jsx'
import { Board, Passive, Silk } from './_analogModule.jsx'
import def, { PAM } from '@shared/parts/pam8403.js'

const T = PAM.T
const HOLES = def.pins.map((p) => [p.pos[0], p.pos[2], 0.05])
const pinX = (id) => def.pins.find((p) => p.id === id).pos[0]
// [x, z, tipo]: condensadores 1206 (castanhos) e resistências "103" ao longo de z
const PASSIVES = [
  [-0.76, -0.2, 'c'],
  [-0.5, -0.2, 'c'],
  [-0.76, 0.17, 'c'],
  [-0.5, 0.17, 'r'],
  [0.5, -0.2, 'c'],
  [0.76, -0.2, 'c'],
  [0.5, 0.17, 'r'],
  [0.76, 0.17, 'c'],
]
const LABELS = [
  ['−', pinX('L-'), -0.47],
  ['+', pinX('L+'), -0.47],
  ['+', pinX('R+'), -0.47],
  ['−', pinX('R-'), -0.47],
  ['L', pinX('L'), 0.45],
  ['⊥', pinX('G'), 0.45],
  ['R', pinX('R'), 0.45],
  ['5V', pinX('5V'), 0.45],
  ['−', pinX('GND'), 0.45],
]

function Model() {
  return (
    <group>
      <Board x={[-PAM.W / 2, PAM.W / 2]} z={[-PAM.D / 2, PAM.D / 2]} t={T} color="#1f8a3c" r={0.06} holes={HOLES} />
      <Chip pos={[0, T, -0.02]} size={[0.95, 0.15, 0.39]} pkg="soic" n={8} rotY={Math.PI / 2} label="PAM8403" labelColor="#a8a8a8" />
      {PASSIVES.map(([x, z, k], i) => (
        <Passive key={i} pos={[x, T, z]} kind={k} rotY={Math.PI / 2} big />
      ))}
      <Silk text="OUT" pos={[0, T + 0.002, -0.74]} w={0.42} d={0.15} />
      {LABELS.map(([t, x, z], i) => (
        <Silk key={i} text={t} pos={[x, T + 0.002, z]} w={t.length > 1 ? 0.26 : 0.14} d={0.14} />
      ))}
    </group>
  )
}

export default { type: 'pam8403', Model }
