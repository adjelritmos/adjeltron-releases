// Altifalante de 8 Ω (Ø 40 mm, 0,5 W) e fechadura elétrica de gaveta/armário de 12 V (tipo LY-03:
// corpo de aço inox, trinco de latão com a face em rampa, fios com ficha JST-XH) com a chapa do
// trinco em L. A bobina da fechadura recolhe o trinco enquanto tem corrente (abre); sem corrente
// a mola empurra-o para fora (fecha).

// bobina da fechadura (Ω): ~0,5 A a 12 V
export const LOCK_R = 24
// altifalante: impedância nominal
export const SPEAKER_R = 8

// íman, cesto em cone (cilindros empilhados) e placa dos terminais; k e ky: escala do modelo
export const speakerColliders = (k = 1, ky = 1) => [
  ...[[1.0, 0, 0.58], [0.85, 0.58, 0.9], [1.25, 0.9, 1.25], [1.65, 1.25, 1.5], [2.0, 1.5, 1.7]].map(([r, a, b]) => ({ radius: r * k, height: (b - a) * ky, pos: [0, ((a + b) / 2) * ky, 0] })),
  { size: [1.28 * k, 0.11 * ky, 0.95 * k], pos: [-1.46 * k, 0.935 * ky, 0] },
]
const speaker = {
  type: 'speaker',
  name: 'Altifalante 8 Ω 0,5 W (Ø 40 mm)',
  short: 'Altifalante',
  cat: 'output',
  description:
    'Toca sons e notas com tone(pino, frequência) — mais alto e mais grave do que o buzzer passivo — e "zumbe" à frequência do PWM com analogWrite(). É uma bobina de 8 Ω: ligado diretamente a um pino pediria ~150 mA (o pino só dá 40 mA e pode queimar). Ligue-o com uma resistência de 100–220 Ω em série (som baixo) ou, para mais volume, com um transístor (2N2222/BC547 com 1 kΩ na base, altifalante entre o 5V e o coletor, e um díodo 1N4007 em paralelo) ou com um amplificador (PAM8403, LM386). O terminal com a marca vermelha é o +.',
  size: [4.0, 1.75, 4.0],
  mass: 28,
  collider: speakerColliders(),
  pins: [
    { id: '+', label: '+ (terminal com a marca vermelha)', pos: [-2.05, 0.95, -0.3], kind: 'pass', conn: 'solder', dir: [-1, 0, 0] },
    { id: '-', label: '−', pos: [-2.05, 0.95, 0.3], kind: 'pass', conn: 'solder', dir: [-1, 0, 0] },
  ],
  view2d: { view: 'top', x: [-2.2, 2.05], z: [-2.05, 2.05] },
}

const fechaduraEletrica = {
  type: 'fechaduraEletrica',
  name: 'Fechadura elétrica 12 V (gaveta/armário, trinco de latão)',
  short: 'Fechadura 12 V',
  cat: 'motion',
  description:
    'Fechadura de solenoide para portas de armários, cacifos e gavetas: sem corrente o trinco de latão (com a face em rampa, para fechar sozinha ao empurrar a porta) fica de fora e tranca na chapa em L; com 12 V nos fios (vermelho + e preto −) a bobina recolhe-o e a porta abre. Pede ~0,5 A: NUNCA a ligue a um pino do Arduino — use um módulo de relé ou um MOSFET (IRLZ44N / IRF520 com o pino na porta) e uma fonte de 12 V (com GND comum ao Arduino), e um díodo 1N4007 em paralelo com a bobina (cátodo no +). É de serviço intermitente: abra-a só alguns segundos (no máximo ~10 s seguidos) ou aquece.',
  size: [6.4, 2.7, 4.1],
  mass: 150,
  pins: [
    { id: '+', label: '+ (fio vermelho, 12 V)', pos: [-3.75, 0.35, -0.125], kind: 'motor', conn: 'female', dir: [-1, 0, 0] },
    { id: '-', label: '− (fio preto)', pos: [-3.75, 0.35, 0.125], kind: 'motor', conn: 'female', dir: [-1, 0, 0] },
  ],
  // corpo (5,4 cm) e o trinco que sai 1 cm pela frente (+x); a ficha atrás fica de fora
  collider: { size: [6.4, 2.7, 4.1], pos: [0.5, 1.35, 0] },
  view2d: { view: 'top', x: [-3.9, 3.7], z: [-2.1, 2.1] },
}

const chapaFechadura = {
  type: 'chapaFechadura',
  name: 'Chapa do trinco (para a fechadura elétrica)',
  short: 'Chapa do trinco',
  cat: 'mech',
  description:
    'Cantoneira de aço inox com a janela quadrada onde entra o trinco da fechadura elétrica: aparafusa-se na porta (ou no aro), em frente ao trinco. Sem corrente o trinco entra na janela e a porta fica trancada.',
  size: [3.0, 2.6, 2.4],
  mass: 12,
  loose: true,
  pins: [],
  view2d: { view: 'top', x: [-1.5, 1.5], z: [-1.2, 1.2] },
}

export default [speaker, fechaduraEletrica, chapaFechadura]
