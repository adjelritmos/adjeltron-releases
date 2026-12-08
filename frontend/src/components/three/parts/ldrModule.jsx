// Módulos sensor de luz (LM393), de 4 e de 3 pinos: placa azul de 3,2 × 1,4 cm. Numa ponta a barra
// em ângulo reto (VCC GND DO AO, ou VCC GND DO) e, logo a seguir, os LEDs PWR e DO com o furo de fixação entre eles;
// ao meio o trimpot quadrado e o LM393; na outra ponta dois condensadores, duas resistências e o
// LDR deitado, com as pernas dobradas a 90° nos furos + e − e a face virada para fora.
import { Leg, OrientedHeader, HeaderPins, PITCH } from '../kit.jsx'
import { pinOrient, pinOrientMode } from '@shared/components.js'
import { makeModuleUI } from './_analogModule.jsx'
import ldr from './ldr.jsx'
import def4, { ldrModule3 as def3 } from '@shared/parts/ldrModule.js'

const T = 0.16
const PAD_X = 1.3
const LEG_Y = 0.3 // altura das pernas depois da dobra (centro do LDR)

// barra original em ângulo reto; noutra orientação (painel), a barra genérica
const makeHeader = (def) =>
  function Header({ part }) {
    const info = pinOrient(def.type)
    if (pinOrientMode(part) === info.d0) return <OrientedHeader info={info} mode={info.d0} ids={def.pins.map((p) => p.id)} />
    return <HeaderPins pins={def.pins} part={part} />
  }

// LDR deitado: o modelo da peça "ldr" (de pé, face para +y) rodado para a face olhar para +x
function LdrFlat() {
  return (
    <group>
      {[-1, 1].map((k) => (
        <Leg key={k} from={[PAD_X, T + 0.01, k * 0.5 * PITCH]} to={[PAD_X, LEG_Y, k * 0.5 * PITCH]} />
      ))}
      <group position={[PAD_X, LEG_Y, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <group rotation={[0, Math.PI / 2, 0]}>
          <ldr.Model />
        </group>
      </group>
    </group>
  )
}

const ldrModuleUI = (def) =>
  makeModuleUI({
    type: def.type,
    def,
    board: { x: [-1.6, 1.6], z: [-0.7, 0.7], color: '#1d4ed8' },
    holes: [
      [-0.72, 0, 0.15],
      [PAD_X, -0.5 * PITCH, 0.05],
      [PAD_X, 0.5 * PITCH, 0.05],
      [1.42, -0.55, 0.09],
      [1.42, 0.55, 0.09],
    ],
    pot: [-0.05, -0.3],
    potKind: 'square',
    chip: [0.02, 0.34],
    leds: { pwr: [-0.72, -0.45], dout: [-0.72, 0.45] },
    passives: [
      [-0.42, -0.45, 'r'],
      [-0.42, 0.45, 'r'],
      [0.5, -0.45, 'r', Math.PI / 2],
      [0.5, 0.1, 'r', Math.PI / 2],
      [0.88, -0.45, 'c', Math.PI / 2],
      [0.88, -0.16, 'c', Math.PI / 2],
      [0.88, 0.16, 'r', Math.PI / 2],
      [0.88, 0.45, 'r', Math.PI / 2],
    ],
    silk: [
      // nomes dos pinos na placa, ao lado da barra
      ...def.pins.map((p) => ({
        text: p.id,
        pos: [-1.1, p.pos[2]],
        w: 0.3,
        d: 0.12,
      })),
      { text: '+', pos: [PAD_X - 0.2, -0.13], w: 0.1, d: 0.1 },
      { text: '−', pos: [PAD_X - 0.2, 0.13], w: 0.1, d: 0.1 },
    ],
    Header: makeHeader(def),
    Extra: LdrFlat,
  })

export default ldrModuleUI(def4)
export const ldrModule3 = ldrModuleUI(def3)
