// Amplificador de áudio PAM8403 (placa verde mini, 2 × 3 W em classe D, 5 V).
// Placa de 21 × 18 mm sem pinos soldados: furos para soldar fios.
//  - em baixo: entrada L, ⊥ (massa do áudio), R e a alimentação 5V (+) e GND (−)
//  - em cima: as saídas em ponte (BTL) L− L+ (esquerda) e R+ R− (direita)
// As saídas são em ponte: nenhuma delas é massa — o altifalante liga-se SÓ entre + e − do canal.
// Comportamento: frontend/src/engine/sim/parts/pam8403.js. O campo `amp` diz a que entrada
// corresponde cada saída (os altifalantes usam-no para saber de que pino vem o som).

// furos (x, z) em cm; +x à direita no editor 2D, +z para baixo
export const PAM = {
  W: 2.1,
  D: 1.8,
  T: 0.12,
  top: -0.68, // fila das saídas
  bot: 0.68, // fila da entrada e da alimentação
}
const P = 0.254
const pin = (id, label, x, z, kind) => ({ id, label, pos: [x, PAM.T, z], kind, conn: 'solder', dir: [0, 1, 0] })

export default {
  type: 'pam8403',
  name: 'Amplificador de áudio PAM8403 (2 × 3 W, 5 V)',
  short: 'PAM8403',
  cat: 'output',
  amp: { 'L+': 'L', 'L-': 'L', 'R+': 'R', 'R-': 'R' },
  description:
    'Placa mini com o chip PAM8403: amplificador estéreo de classe D (2 × 3 W a 5 V, ganho de 24 dB) para pôr altifalantes de 4–8 Ω a tocar alto a partir de um pino do Arduino/ESP32 ou de um DAC. Ligações: 5V (+) e GND (−) a uma fonte de 5 V (a USB dá para volume moderado; o PAM8403 aguenta no máximo 5,5 V), L e/ou R ao pino que faz tone() (de preferência por uma resistência de 10 kΩ ou um potenciómetro, que serve de volume) e ⊥ ao GND da placa. Altifalante esquerdo entre L+ e L−, direito entre R+ e R−. As saídas são em ponte: NUNCA ligue L− nem R− ao GND (é um curto-circuito que desliga ou queima o chip) e não junte os dois canais.',
  size: [PAM.W, 0.3, PAM.D],
  mass: 2,
  collider: { size: [PAM.W, 0.3, PAM.D], pos: [0, 0.15, 0] },
  pins: [
    pin('L-', 'L− (saída esquerda −)', -0.76, PAM.top, 'out'),
    pin('L+', 'L+ (saída esquerda +)', -0.76 + P, PAM.top, 'out'),
    pin('R+', 'R+ (saída direita +)', 0.76 - P, PAM.top, 'out'),
    pin('R-', 'R− (saída direita −)', 0.76, PAM.top, 'out'),
    pin('L', 'L (entrada esquerda)', -0.8, PAM.bot, 'in'),
    pin('G', '⊥ (massa da entrada)', -0.8 + P, PAM.bot, 'gnd'),
    pin('R', 'R (entrada direita)', -0.8 + 2 * P, PAM.bot, 'in'),
    pin('5V', '5V + (alimentação)', 0.5, PAM.bot, 'pwr'),
    pin('GND', '− GND (alimentação)', 0.5 + P, PAM.bot, 'gnd'),
  ],
  view2d: { view: 'top', x: [-PAM.W / 2 - 0.02, PAM.W / 2 + 0.02], z: [-PAM.D / 2 - 0.02, PAM.D / 2 + 0.02] },
}
