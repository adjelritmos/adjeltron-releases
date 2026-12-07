// Amplificador I2S MAX98357A (shared/parts/max98357.js): placa azul de 19,4 × 17,8 mm com a fila de
// 7 furos dourados em baixo (LRC BCLK DIN GAIN SD GND Vin), os dois furos grandes de fixação, o chip
// QFN de 3 × 3 mm, os condensadores e as ferrites, o borne verde de 3,5 mm do altifalante (+ / −) e a
// serigrafia branca.
import { Chip, METAL } from '../kit.jsx'
import { Board, Passive } from './_analogModule.jsx'
import { ScrewTerminal } from './_boardKit.jsx'
import { Art } from './mq2.jsx'
import def, { MAX357 } from '@shared/parts/max98357.js'

const { W, D, T, term } = MAX357
const ROW = def.pins.filter((p) => p.conn === 'solder')
const TERM_X = [-term.pitch / 2, term.pitch / 2]
const HOLES = [...ROW.map((p) => [p.pos[0], p.pos[2], 0.05]), ...MAX357.mount.map(([x, z]) => [x, z, 0.11]), ...TERM_X.map((x) => [x, term.z, 0.05])]
const LABEL = { VIN: 'Vin' }

function draw(p) {
  const silk = { color: '#f4f4f4' }
  // nomes dos pinos por cima da fila (na vertical, como na placa)
  for (const pin of ROW) p.text(LABEL[pin.id] || pin.id, pin.pos[0], pin.pos[2] - 0.27, 0.095, { ...silk, rot: -Math.PI / 2 })
  p.text('MAX', -0.62, -0.06, 0.15, silk)
  p.text('98357A', -0.5, 0.11, 0.15, silk)
  p.text('I2S Amp', -0.48, 0.27, 0.13, silk)
  // + e − do altifalante junto ao borne e anéis largos dos furos de fixação
  p.text('−', -0.46, -0.62, 0.24, silk)
  p.text('+', 0.46, -0.62, 0.24, silk)
  for (const [x, z] of MAX357.mount) p.ring(x, z, 0.11, 0.19, METAL.gold)
  // estrela (logótipo) no canto
  p.text('★', -0.78, 0.36, 0.16, silk)
}

const PASSIVES = [
  [0.12, 0.24, 'c', 0],
  [0.36, 0.24, 'r', 0],
  [0.86, 0.06, 'c', Math.PI / 2],
  [0.86, -0.26, 'r', Math.PI / 2],
  [0.6, 0.24, 'c', 0],
  [-0.1, 0.12, 'r', 0],
]

function Model() {
  const [cx, cz] = MAX357.chip
  return (
    <group>
      <Board x={[-W / 2, W / 2]} z={[-D / 2, D / 2]} t={T} color="#1d4fc4" r={0.12} holes={HOLES} plating={METAL.gold} />
      <Art id="max98357" w={W} d={D} pos={[0, T + 0.0015, 0]} draw={draw} ppc={260} />
      <Chip pos={[cx, T, cz]} size={[0.3, 0.08, 0.3]} pkg="qfn" n={4} label="98357" />
      {PASSIVES.map(([x, z, kind, r], i) => (
        <Passive key={i} pos={[x, T, z]} kind={kind} rotY={r} />
      ))}
      {/* borne de 2 vias de 3,5 mm, bocas viradas para a beira de cima */}
      <ScrewTerminal n={2} pitch={term.pitch} pos={[0, T, term.z]} color="#3fa66b" h={term.h} d={term.d} />
    </group>
  )
}

export default { type: 'max98357', Model }
