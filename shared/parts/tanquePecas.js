// Chassi de lagartas (tipo TP101) em peças separadas, como vem no kit:
//   - cascoTanque: o casco de alumínio (a caixa), com os sítios das duas lagartas e do convés;
//   - lagartaTanque: uma lagarta completa — banda de borracha, roda motriz e roda tensora dentadas,
//     3 rodas de apoio e a longarina que as segura — com o encaixe do motor JGA25 com encoder na
//     roda motriz. É ela que empurra o chão (tração) e anda com o motor que tiver encaixado;
//   - convesTanque: a chapa de cima furada (convés), com os guarda-lamas, onde vai a eletrónica.
// Medidas e física iguais às do tankChassis (peça única, que continua a existir): as mesmas caixas
// de colisão, os mesmos pontos de tração e a mesma massa total (420 g).
// A lagarta direita é a esquerda rodada 180°: o motor fica à frente, com o veio para fora.
import { TANK } from './tankChassis.js'

const h = TANK.hull

export const cascoTanque = {
  type: 'cascoTanque',
  name: 'Casco de chassi de lagartas (tanque)',
  short: 'Casco tanque',
  cat: 'mech',
  description:
    'Casco de alumínio do chassi de lagartas tipo TP101 (17,2 × 9 × 4,8 cm), em peças separadas: encaixe uma "Lagarta de tanque" de cada lado e o "Convés de tanque" por cima. O motor de cada lado vai na lagarta (na roda motriz). Tem física real: anda com as lagartas que tiver montadas.',
  size: [h.x[1] - h.x[0], h.y[1], h.z[1] - h.z[0]],
  pins: [],
  mech: true,
  physics: 'dynamic',
  mass: 230,
  friction: 0.05,
  frictionMin: true,
  damping: [0.2, 0.8],
  collider: [{ size: [h.x[1] - h.x[0], h.y[1] - h.y[0], h.z[1] - h.z[0]], pos: [0, (h.y[0] + h.y[1]) / 2, 0] }],
  mounts: {
    top: { pos: [0, TANK.deck, 0], plane: true, label: 'convés (em cima do casco)' },
    lagartaL: { pos: [0, 0, -TANK.trackZ], slot: 'lagartaTanque', label: 'lagarta esquerda' },
    lagartaR: { pos: [0, 0, TANK.trackZ], rot: [0, 180, 0], slot: 'lagartaTanque', label: 'lagarta direita' },
    front: { pos: [h.x[1], 3.0, 0], rot: [0, 0, -90], plane: true, label: 'frente' },
  },
}

// referencial da lagarta: centro da banda no chão; −z é o lado de fora (o da porca das rodas)
export const lagartaTanque = {
  type: 'lagartaTanque',
  name: 'Lagarta de tanque (com rodas)',
  short: 'Lagarta',
  cat: 'mech',
  description:
    'Lagarta de borracha de 20 cm com a roda motriz e a roda tensora dentadas (Ø 40 mm), 3 rodas de apoio e a longarina, para o "Casco de chassi de lagartas". Encaixe um motor JGA25-370 com encoder na roda motriz (o veio fica no eixo da roda): a banda anda a rpm × 2π × 2 cm / 60 e empurra o chão. Na direita (rodada 180°) o motor fica à frente e espelhado: para andar em frente roda ao contrário da esquerda.',
  size: [TANK.L - 0.6, 4.8, TANK.trackW],
  pins: [],
  mech: true,
  mass: 70,
  friction: 0.05,
  frictionMin: true,
  collider: [{ size: [TANK.L - 0.6, 4.8, TANK.trackW], pos: [0, 2.4, 0], friction: 0.05, frictionMin: true }],
  drive: () => [{ kind: 'track', mount: 'motor', key: 'T', r: TANK.sprocketR }],
  traction: () => [-6, 0, 6].map((x) => ({ kind: 'belt', key: 'T', pos: [x, 0, 0], fwd: [1, 0, 0], mu: 1.0 })),
  mounts: {
    // veio do motor (x do motor) para fora, no eixo da roda motriz (atrás)
    motor: { pos: [-TANK.sprocketX, 0.85, TANK.trackZ - 4.25], rot: [0, 90, 0], slot: 'motorEnc', label: 'motor (roda motriz)' },
  },
}

export const convesTanque = {
  type: 'convesTanque',
  name: 'Convés de chassi de lagartas (chapa furada)',
  short: 'Convés tanque',
  cat: 'mech',
  description:
    'Chapa de alumínio de 20 × 15,2 cm com furos a cada 8 mm e os guarda-lamas dobrados dos lados, que aparafusa por cima do casco do tanque e tapa as lagartas. A bateria, o driver dos motores e o Arduino vão em cima.',
  size: [TANK.L, 1.0, 15.2],
  pins: [],
  mech: true,
  mass: 50,
  // os fios passam pelos furos da chapa (frontend/src/functions/wireRoute.js); grelha de 8 mm
  // (x −8,8…8,8, z −2,8…2,8, a mesma do desenho), um furo sim um não ao comprido
  plate: {
    x: [-TANK.L / 2, TANK.L / 2],
    z: [-7.6, 7.6],
    r: 0.08,
    y: [0, 0.3],
    holes: Array.from({ length: 12 }, (_, i) => Array.from({ length: 8 }, (_, j) => [+(-8.8 + i * 1.6).toFixed(2), +(-2.8 + j * 0.8).toFixed(2)])).flat(),
  },
  collider: [{ size: [TANK.L, 0.3, 15.2], pos: [0, 0.15, 0] }, ...[-1, 1].map((s) => ({ size: [TANK.L, 1.0, 0.2], pos: [0, -0.35, s * 7.5] }))],
  mounts: {
    top: { pos: [0, 0.3, 0], plane: true, label: 'em cima' },
    bottom: { pos: [0, 0, 0], rot: [180, 0, 0], plane: true, label: 'por baixo' },
  },
}
