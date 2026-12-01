// Sensor de temperatura AD590 (lata metálica TO-52): fonte de corrente de 1 µA/K entre + e −.
import { rowZ } from '../geometry.js'

export default {
  type: 'ad590',
  name: 'Sensor de temperatura AD590 (1 µA/K)',
  short: 'AD590',
  cat: 'sensor',
  description:
    'Transdutor de temperatura de dois terminais que se comporta como uma fonte de corrente: deixa passar 1 µA por kelvin (298,2 µA a 25 °C), seja qual for a tensão, desde que tenha entre 4 V e 30 V entre + e −. Para ter uma tensão, ponha uma resistência em série do lado do −: com 1 kΩ a GND, V = 1 mV/K (298 mV a 25 °C); com 10 kΩ, 10 mV/K. Um reóstato em série acerta a calibração. Ligado ao contrário não conduz (tem proteção até −20 V). Mede de −55 a 150 °C.',
  size: [0.55, 1.15, 0.55],
  mass: 0.4,
  // lata e flange (as pernas são flexíveis: não colidem)
  collider: [
    { radius: 0.275, height: 0.06, pos: [0, 0.75, 0] },
    { radius: 0.235, height: 0.34, pos: [0, 0.95, 0] },
  ],
  pins: rowZ(['+', '-'], 0, 0, ['pwr', 'io']).map((p) => ({ ...p, label: p.id === '+' ? '+ (V+)' : '− (corrente de saída)' })),
  interactive: { kind: 'slider', label: 'Temperatura', unit: '°C', min: -55, max: 150, step: 0.5, default: 25 },
  view2d: { view: 'front', z: [-0.4, 0.4], y: [-0.1, 1.2] },
}
