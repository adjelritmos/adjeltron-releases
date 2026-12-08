// Módulo sensor de luz: LDR de 5 mm em pé na ponta da placa azul, trimpot 3296, LM393,
// LEDs PWR e DO e pinos VCC GND DO AO.
import { makeModuleUI } from './_analogModule.jsx'
import ldr from './ldr.jsx'
import def from '@shared/parts/ldrModule.js'

const LdrUp = () => (
  <group position={[1.25, 0.16, 0]} rotation={[0, Math.PI / 2, 0]}>
    <ldr.Model />
  </group>
)

export default makeModuleUI({
  type: 'ldrModule',
  def,
  board: { x: [-1.6, 1.45], z: [-0.7, 0.7], color: '#1d4ed8' },
  holes: [[1.15, -0.5], [1.15, 0.5]],
  pot: [-0.4, -0.25],
  chip: [0.4, 0.3],
  leds: { pwr: [0.6, -0.45], dout: [0.9, -0.45] },
  passives: [[0.6, -0.22, 'r', Math.PI / 2], [0.9, -0.22, 'r', Math.PI / 2], [-0.15, 0.35, 'r'], [-0.1, 0.56, 'c'], [-0.45, 0.35, 'r']],
  pinLabels: ['VCC', 'GND', 'DO', 'AO'],
  Extra: LdrUp,
})
