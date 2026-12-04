// Amplificador mono PAM8302 (shared/parts/pam8302.js): placa preta de 25 × 18 mm com os furos
// dourados da fila de baixo (VO− VO+ SIGNAL VIN GND), os dois furos de fixação, os furos do borne
// do altifalante com solda, as 3 almofadas ovais da ficha à direita, o jumper do LED e a
// serigrafia branca; o chip e os passivos ficam por baixo.
import { Box, Cyl, RBox, Chip, mat, geo, THREE, METAL } from '../kit.jsx'
import { Board, Passive } from './_analogModule.jsx'
import { Art } from './mq2.jsx'
import def, { P8302 } from '@shared/parts/pam8302.js'

const { W, D, T } = P8302
const HOLES = [...def.pins.map((p) => [p.pos[0], p.pos[2], 0.05]), ...P8302.mount.map(([x, z]) => [x, z, 0.09]), ...P8302.load.map(([x, z]) => [x, z, 0.06])]

function draw(p) {
  const silk = { color: '#f4f4f4' }
  p.text('PAM8302', -0.04, -0.62, 0.28, silk)
  p.text('Mono 3W Class D Amp', 0.08, -0.37, 0.13, silk)
  p.text('Vin: 3-5VDC', 0.0, -0.2, 0.13, silk)
  p.text('Max gain 14dB/5x', 0.0, -0.04, 0.13, silk)
  p.text('4-8Ω Load', -1.12, -0.04, 0.12, { ...silk, rot: -Math.PI / 2 })
  for (const pin of def.pins) p.text(pin.id, pin.pos[0], pin.pos[2] - 0.32, 0.1, { ...silk, rot: -Math.PI / 2 })
  // anéis largos dos furos de fixação e as pistas finas até à ficha
  for (const [x, z] of P8302.mount) p.ring(x, z, 0.09, 0.15, METAL.gold)
  def.pins.slice(2).forEach((pin, i) => {
    const [jx, jz] = P8302.jst[i]
    p.line([[pin.pos[0], pin.pos[2] - 0.12], [pin.pos[0], pin.pos[2] - 0.4 + i * 0.04], [jx - 0.3, jz], [jx - 0.12, jz]], { lw: 0.012, stroke: '#2c2c2c' })
  })
  const [lx, lz] = P8302.led
  p.text('LED', lx, lz - 0.17, 0.1, silk)
  p.rect(lx, lz + 0.03, 0.16, 0.22, { lw: 0.014 })
}

const solderDome = () => geo('p8302:dome', () => new THREE.SphereGeometry(0.08, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2))

function Model() {
  const [lx, lz] = P8302.led
  return (
    <group>
      <Board x={[-W / 2, W / 2]} z={[-D / 2, D / 2]} t={T} color="#141414" r={0.12} holes={HOLES} plating={METAL.gold} />
      <Art id="pam8302" w={W} d={D} pos={[0, T + 0.0015, 0]} draw={draw} ppc={260} />
      {/* furos do borne do altifalante: estanhados, com solda */}
      {P8302.load.map(([x, z]) => (
        <mesh key={z} geometry={solderDome()} material={mat(METAL.tin, 1, 0.25)} position={[x, T, z]} scale={[1, 0.6, 1]} />
      ))}
      {/* almofadas ovais da ficha de 3 vias */}
      {P8302.jst.map(([x, z]) => (
        <group key={z} position={[x, T + 0.006, z]}>
          <Box size={[0.15, 0.012, 0.15]} color={METAL.gold} metal={1} rough={0.25} />
          {[-0.075, 0.075].map((dx) => (
            <Cyl key={dx} r={0.075} h={0.012} pos={[dx, 0, 0]} color={METAL.gold} metal={1} rough={0.25} seg={20} />
          ))}
          <Cyl r={0.035} h={0.014} pos={[0, 0.001, 0]} color="#0b0b0b" rough={0.6} seg={14} />
        </group>
      ))}
      {/* jumper do LED (duas almofadas) */}
      {[-0.05, 0.08].map((dz) => (
        <RBox key={dz} size={[0.1, 0.01, 0.08]} r={0.003} pos={[lx, T + 0.005, lz + dz]} color={METAL.gold} metal={1} rough={0.3} />
      ))}
      {/* por baixo: o chip MSOP-8 e os passivos */}
      <group rotation={[Math.PI, 0, 0]}>
        <Chip pos={[0.15, 0, 0]} size={[0.3, 0.1, 0.3]} label="8302" />
        {[
          [-0.35, 0.2],
          [-0.35, -0.2],
          [0.6, 0.15],
          [0.6, -0.15],
        ].map(([x, z], i) => (
          <Passive key={i} pos={[x, 0, z]} kind={i % 2 ? 'r' : 'c'} rotY={Math.PI / 2} />
        ))}
      </group>
    </group>
  )
}

export default { type: 'pam8302', Model }
