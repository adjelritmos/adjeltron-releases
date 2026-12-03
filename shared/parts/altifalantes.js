// Mais altifalantes (o de Ø 40 mm está em somFechadura.js). Todos são bobinas de 8 Ω e soam como
// esse (frontend/src/engine/sim/parts/altifalantes.js): à frequência de tone() / do PWM do pino que
// os comanda, com o volume da potência na bobina.
//  - redondos de cone (cesto, íman de ferrite e a placa de terminais): Ø 28, 50 e 57 mm
//  - retangulares finos (caixa de plástico com a membrana à vista, fios com ficha JST-PH de 2 mm):
//    20 × 30 mm e 40 × 28 mm
//  - de 3 W numa caixa fechada (ABS preto com grelha e orelhas de fixação), para o PAM8403 / MAX98357
//  - módulo de altifalante (placa com o transístor S8050 e a resistência da base): VCC / GND / SIG
import { rowZ } from '../geometry.js'
import { speakerColliders } from './somFechadura.js'

const SOLDER = 'É uma bobina de 8 Ω: ligada diretamente a um pino pediria ~150 mA (o pino só dá 40 mA e pode queimar). Ligue-o com uma resistência de 100–220 Ω em série (som baixo) ou, para mais volume, com um transístor (2N2222/BC547 com 1 kΩ na base, altifalante entre o 5V e o coletor, e um díodo 1N4007 em paralelo) ou com um amplificador (PAM8403, LM386, MAX98357).'

// redondo de cone: o modelo do de 40 mm à escala k (diâmetro) e ky (altura)
export const ROUND = {
  speaker28: { k: 0.7, ky: 0.42 },
  speaker50: { k: 1.25, ky: 1.0 },
  speaker57: { k: 1.425, ky: 1.1 },
}
const round = (type, mm, watts, mass, extra) => {
  const { k, ky } = ROUND[type]
  return {
    type,
    name: `Altifalante 8 Ω ${String(watts).replace('.', ',')} W (Ø ${mm} mm)`,
    short: `Altifalante Ø${mm}`,
    cat: 'output',
    speaker: { watts },
    description: `Altifalante redondo de ${mm} mm (8 Ω, ${String(watts).replace('.', ',')} W): toca sons e notas com tone(pino, frequência) e "zumbe" à frequência do PWM com analogWrite(). ${extra} ${SOLDER} O terminal com a marca vermelha é o +.`,
    size: [4.0 * k, 1.75 * ky, 4.0 * k],
    mass,
    collider: speakerColliders(k, ky),
    pins: [
      { id: '+', label: '+ (terminal com a marca vermelha)', pos: [-2.05 * k, 0.95 * ky, -0.3 * k], kind: 'pass', conn: 'solder', dir: [-1, 0, 0] },
      { id: '-', label: '−', pos: [-2.05 * k, 0.95 * ky, 0.3 * k], kind: 'pass', conn: 'solder', dir: [-1, 0, 0] },
    ],
    view2d: { view: 'top', x: [-2.2 * k, 2.05 * k], z: [-2.05 * k, 2.05 * k] },
  }
}

// retangular fino: corpo L × W (x × z) e h de altura, fios para −x até à ficha JST-PH
export const RECT = {
  speaker2030: { L: 3.0, W: 2.0, h: 0.42, wire: 1.4 },
  speaker4028: { L: 4.0, W: 2.8, h: 0.5, wire: 1.6 },
}
const rect = (type, label, watts, mass) => {
  const { L, W, h, wire } = RECT[type]
  const px = -L / 2 - wire - 0.25
  return {
    type,
    name: `Altifalante retangular ${label} mm (8 Ω ${watts} W, com fios)`,
    short: `Altifalante ${label}`,
    cat: 'output',
    speaker: { watts },
    description: `Altifalante fino retangular de ${label} mm (8 Ω, ${watts} W), dos usados em brinquedos, campainhas e leitores de MP3: caixa de plástico com a membrana à frente e dois fios (vermelho + e preto −) com uma ficha JST-PH de 2 mm. Toca com tone(pino, frequência). ${SOLDER}`,
    size: [L, h, W],
    mass,
    collider: { size: [L, h, W], pos: [0, h / 2, 0] },
    pins: [
      { id: '+', label: '+ (fio vermelho)', pos: [px, 0.2, -0.1], kind: 'pass', conn: 'female', dir: [-1, 0, 0] },
      { id: '-', label: '− (fio preto)', pos: [px, 0.2, 0.1], kind: 'pass', conn: 'female', dir: [-1, 0, 0] },
    ],
    view2d: { view: 'top', x: [px - 0.15, L / 2 + 0.05], z: [-W / 2 - 0.05, W / 2 + 0.05] },
  }
}

// 3 W em caixa: 70 × 31 × 17 mm (com as orelhas), fios para −x até à ficha JST-PH
export const BOX3W = { L: 7.0, W: 3.1, H: 1.7, wire: 1.4 }
const box3w = {
  type: 'speaker3w',
  name: 'Altifalante 8 Ω 3 W em caixa (com fios)',
  short: 'Altifalante 3 W',
  cat: 'output',
  speaker: { watts: 3 },
  description:
    'Altifalante de 3 W e 8 Ω dentro de uma caixa fechada de ABS preto (70 × 31 × 17 mm) com grelha e orelhas para aparafusar: a caixa dá muito mais graves e volume do que um altifalante solto. É para usar com um amplificador — PAM8403 (2 × 3 W a 5 V), MAX98357 (I2S, 3 W) ou LM386 — e não diretamente num pino (pediria ~150 mA; o pino só dá 40 mA). Fios vermelho (+) e preto (−) com ficha JST-PH de 2 mm. Na simulação toca com tone(pino, frequência) através de um transístor ou do amplificador.',
  size: [BOX3W.L, BOX3W.H, BOX3W.W],
  mass: 60,
  collider: { size: [BOX3W.L, BOX3W.H, BOX3W.W], pos: [0, BOX3W.H / 2, 0] },
  pins: [
    { id: '+', label: '+ (fio vermelho)', pos: [-BOX3W.L / 2 - BOX3W.wire - 0.25, 0.2, -0.1], kind: 'pass', conn: 'female', dir: [-1, 0, 0] },
    { id: '-', label: '− (fio preto)', pos: [-BOX3W.L / 2 - BOX3W.wire - 0.25, 0.2, 0.1], kind: 'pass', conn: 'female', dir: [-1, 0, 0] },
  ],
  view2d: { view: 'top', x: [-BOX3W.L / 2 - BOX3W.wire - 0.4, BOX3W.L / 2 + 0.05], z: [-BOX3W.W / 2 - 0.05, BOX3W.W / 2 + 0.05] },
}

// módulo: placa 3,2 × 2,4 cm com o altifalante de Ø 20 mm, o S8050 e a barra de 3 pinos
const speakerModule = {
  type: 'speakerModule',
  name: 'Módulo altifalante (com transístor, 3 pinos)',
  short: 'Módulo altifalante',
  cat: 'output',
  speaker: { watts: 0.5 },
  description:
    'Placa com um altifalante de Ø 20 mm já com o transístor (S8050) e a resistência da base: liga-se diretamente ao Arduino — SIG a um pino digital (ou PWM), VCC ao 5V (ou 3,3 V, mais baixo) e GND ao GND. Toca notas com tone(pino, frequência) e cala com noTone(pino). A corrente do altifalante vem do VCC, não do pino, por isso não há perigo para a placa.',
  size: [3.2, 1.2, 2.4],
  mass: 12,
  collider: { size: [3.2, 1.0, 2.4], pos: [0.05, 0.5, 0] },
  pins: rowZ(['SIG', 'VCC', 'GND'], -1.35, 0.3, ['io', 'pwr', 'gnd']),
  view2d: { view: 'top', x: [-1.65, 1.65], z: [-1.25, 1.25] },
}

export default [
  round('speaker28', 28, 0.5, 8, 'É pequeno (cabe em caixas e brinquedos) e o som é mais agudo e mais baixo do que o dos maiores.'),
  round('speaker50', 50, 0.5, 40, 'Mais graves e mais volume do que o de 40 mm.'),
  round('speaker57', 57, 1, 55, 'Aguenta 1 W: com um amplificador (PAM8403, LM386) é dos mais altos para robôs e campainhas.'),
  rect('speaker2030', '20 × 30', 1, 5),
  rect('speaker4028', '40 × 28', 1, 10),
  box3w,
  speakerModule,
]
