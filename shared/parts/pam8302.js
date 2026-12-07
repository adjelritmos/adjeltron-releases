// Amplificador de áudio mono PAM8302 (placa preta de 25 × 18 mm, 3 W em classe D, 2–5,5 V).
// Furos para soldar ao longo da beira de baixo: VO− VO+ (saídas em ponte para o altifalante),
// SIGNAL (entrada; a massa do sinal é o GND), VIN e GND. À esquerda, os dois furos para o borne do
// altifalante (4–8 Ω, os mesmos VO−/VO+) e, à direita, as almofadas da ficha de 3 vias (SIGNAL,
// VIN, GND). As saídas são em ponte: nenhuma delas é massa.
// Comportamento: frontend/src/engine/sim/parts/pam8403.js (makeClassD). O campo `amp` diz a que
// entrada corresponde cada saída (os altifalantes usam-no para saber de que pino vem o som).

// furos (x, z) em cm; +x à direita no editor 2D, +z para baixo
export const P8302 = {
  W: 2.54,
  D: 1.78,
  T: 0.16,
  row: 0.67, // fila dos pinos (em baixo)
  x0: -0.17, // centro da fila
  mount: [
    [-0.95, -0.6],
    [-0.95, 0.6],
  ],
  load: [
    [-0.82, -0.18],
    [-0.82, 0.11],
  ],
  jst: [
    [0.9, -0.2],
    [0.9, 0.03],
    [0.9, 0.27],
  ],
  led: [0.52, 0.32],
}
const PITCH = 0.254
const IDS = [
  ['VO-', 'VO− (saída −, altifalante)', 'out'],
  ['VO+', 'VO+ (saída +, altifalante)', 'out'],
  ['SIGNAL', 'SIGNAL (entrada de áudio)', 'in'],
  ['VIN', 'VIN (alimentação 2–5,5 V)', 'pwr'],
  ['GND', 'GND (massa da alimentação e do sinal)', 'gnd'],
]

export default {
  type: 'pam8302',
  name: 'Amplificador de áudio mono PAM8302 (3 W, 2–5,5 V)',
  short: 'PAM8302',
  cat: 'output',
  amp: { 'VO+': 'SIGNAL', 'VO-': 'SIGNAL' },
  description:
    'Placa pequena com o chip PAM8302: amplificador mono de classe D (até 3 W num altifalante de 4 Ω a 5 V, ganho de 14 dB = ×5) para pôr um altifalante de 4–8 Ω a tocar alto a partir de um pino do Arduino/ESP32 ou de um DAC. Ligações: VIN a 3–5 V (5V ou 3V3 da placa) e GND ao GND, SIGNAL ao pino que faz tone() (de preferência por uma resistência de 10 kΩ ou por um potenciómetro, que serve de volume). O altifalante vai entre VO+ e VO− (ou no borne "4–8 Ω Load"). As saídas são em ponte: NUNCA ligue VO− ao GND (é um curto-circuito que desliga ou queima o chip). Para estéreo use o PAM8403.',
  size: [P8302.W, 0.3, P8302.D],
  mass: 2,
  collider: { size: [P8302.W, 0.3, P8302.D], pos: [0, 0.15, 0] },
  plugDown: true, // fila de furos a 2,54 mm: com uma barra de pinos por baixo entra na breadboard (shared/seating.js)
  pins: IDS.map(([id, label, kind], i) => ({ id, label, pos: [+(P8302.x0 + (i - 2) * PITCH).toFixed(3), P8302.T, P8302.row], kind, conn: 'solder', dir: [0, 1, 0] })),
  view2d: { view: 'top', x: [-P8302.W / 2 - 0.02, P8302.W / 2 + 0.02], z: [-P8302.D / 2 - 0.02, P8302.D / 2 + 0.02] },
}
