// Trimpot multivoltas Bourns 3296W (cermet, 25 voltas, ajuste por cima): caixa azul de 9,5 × 4,8 ×
// 10 mm, parafuso de latão num canto e três pinos em linha a 2,54 mm (1, 2 = cursor, 3).
import { PITCH } from '../geometry.js'

// valores de série e o código impresso na caixa (2 algarismos + nº de zeros: 103 = 10 kΩ)
export const TRIM_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000]
export const trimCode = (r) => {
  const e = Math.floor(Math.log10(r)) - 1
  return `${Math.round(r / 10 ** e)}${e}`
}
const fmtR = (r) => (r >= 1e6 ? `${r / 1e6} MΩ` : r >= 1000 ? `${r / 1000} kΩ` : `${r} Ω`)
export const TRIM = { W: 0.953, D: 0.483, H: 1.003, LIFT: 0.06, TURNS: 25 }

export default {
  type: 'trimpot3296',
  name: 'Trimpot multivoltas 3296 (25 voltas)',
  short: 'Trimpot 3296',
  cat: 'input',
  description:
    'Potenciómetro de ajuste de precisão (Bourns 3296W): o parafuso de latão dá 25 voltas de uma ponta à outra, para acertar calibrações, ganhos, referências e offsets com finura (ex.: calibrar um sensor de temperatura). Pinos 1 e 3 nas pontas da pista e 2 no cursor; como reóstato, ligue o 2 a uma das pontas. A resistência total escolhe-se nas propriedades (10 Ω a 2 MΩ, código impresso: 103 = 10 kΩ); no componente real a tolerância é ±10 % (a simulação usa o valor nominal). Na simulação: rode-o no slider "Voltas" dos Controlos ou com a roda do rato por cima.',
  // face larga (com a marcação) virada para +x; pinos em linha ao longo de z
  size: [TRIM.D, TRIM.H + TRIM.LIFT, TRIM.W],
  pins: [
    { id: 'A', label: '1', pos: [0, 0, PITCH], kind: 'pass' },
    { id: 'W', label: '2 (cursor)', pos: [0, 0, 0], kind: 'pass' },
    { id: 'B', label: '3', pos: [0, 0, -PITCH], kind: 'pass' },
  ],
  config: { ohms: 10000, value: 12.5 },
  fields: [
    { key: 'ohms', label: 'Resistência total', type: 'select', options: TRIM_VALUES.map((v) => [v, `${fmtR(v)} (${trimCode(v)})`]) },
    { key: 'value', label: 'Voltas iniciais (0–25)', type: 'range', min: 0, max: 25, step: 0.25, unit: 'voltas' },
  ],
  interactive: { kind: 'slider', label: 'Voltas', unit: 'voltas', min: 0, max: 25, step: 0.05, default: 12.5, knob: true, wheelStep: 0.25 },
  collider: { size: [TRIM.D, TRIM.H, TRIM.W], pos: [0, TRIM.LIFT + TRIM.H / 2, 0] },
  mass: 0.9,
  view2d: { view: 'front', z: [-0.55, 0.55], y: [-0.1, 1.2] },
}
