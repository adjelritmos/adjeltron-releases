// Chassi-PCB para seguidor de linha (forma de T): a própria placa de circuito impresso é o chassi,
// como nos seguidores de competição leves. FR-4 de 1,6 mm com máscara (azul por omissão).
//  - travessa de trás (10 × 5,4 cm, cantos boleados) com duas janelas fechadas nas asas; ao longo
//    da beira de trás: interruptor deslizante, LED verde e vermelho e botão amarelo
//  - os 2 micro motores N20 ficam em cima, deitados ao longo da beira de trás, com a caixa de
//    engrenagens na ponta da travessa e o veio para fora: as rodas ficam por fora da placa
//  - haste da frente (9,2 × 4 cm) com as pistas até à fila de 8 furos da ponta; por baixo da ponta
//    prende-se a régua de 8 sensores IR (peça lineTracker8, ponto "régua de sensores") e, antes
//    dela, a roda livre de esfera pequena
// Altura: veio do N20 0,65 cm acima da placa (0,81 cm acima da face de baixo) e roda de 43 mm
// (raio 2,15) → a face de baixo fica a 1,34 cm do chão; com a roda livre pequena (15 mm) a frente
// fica ~1,6 mm mais alta (~1°), como nos robôs reais.
//
// REFERENCIAL: origem na face de baixo da placa, por baixo do eixo das rodas; +x = frente,
// +z = direita, +y = cima. Só mecânica (sem pinos): os LEDs, o botão e o interruptor são da placa.

export const PCBT = {
  T: 0.16, // espessura (FR-4 de 1,6 mm)
  bar: { x: [-2.0, 3.4], z: 4.9, r: 0.6 }, // travessa: x, meia-largura e raio dos cantos
  stem: { x: [3.4, 12.6], z: 2.0, r: 0.6 }, // haste: x, meia-largura e raio da ponta
  fillet: 0.4, // concordância entre a travessa e a haste
  win: { x: [1.0, 2.7], z: [2.4, 4.0], r: 0.3 }, // janelas das asas (|z|)
  motorZ: 4.95, // |z| da face da caixa de engrenagens do N20 (na ponta da travessa)
  casterX: 10.3, // roda livre de esfera (pequena: 15 mm de altura)
  sensorX: 12.3, // centro da régua de 8 sensores (por baixo da ponta)
  // furos de M2/M3: braçadeiras dos motores, cantos e haste
  holes: [
    [-1.45, -4.3, 0.16],
    [-1.45, 4.3, 0.16],
    [2.95, -1.3, 0.16],
    [2.95, 1.3, 0.16],
    [8.0, 0, 0.16],
  ],
  // pormenores da beira de trás [x, z]
  switchAt: [-1.5, -2.9],
  ledG: [-1.55, 0.55],
  ledR: [-1.55, 1.15],
  button: [-1.45, 2.95],
  logoPad: [1.85, 0], // círculo dourado ao centro da travessa
}

// polígono [x, z] com cantos boleados: pts = [[x, z, r], …] (r = 0 → canto vivo); cada canto vira
// uma curva de Bézier quadrática tangente às duas arestas (n pontos)
function rounded(pts, n = 7) {
  const out = []
  pts.forEach(([x, z, r], i) => {
    if (!r) return out.push([x, z])
    const [ax, az] = pts[(i + pts.length - 1) % pts.length]
    const [bx, bz] = pts[(i + 1) % pts.length]
    const la = Math.hypot(ax - x, az - z)
    const lb = Math.hypot(bx - x, bz - z)
    const p0 = [x + ((ax - x) / la) * r, z + ((az - z) / la) * r]
    const p2 = [x + ((bx - x) / lb) * r, z + ((bz - z) / lb) * r]
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const a = (1 - t) * (1 - t)
      const b = 2 * t * (1 - t)
      const c = t * t
      out.push([a * p0[0] + b * x + c * p2[0], a * p0[1] + b * z + c * p2[1]])
    }
  })
  return out
}

// contorno exterior [x, z] (cantos boleados), sem as janelas nem os furos
export function pcbOutline() {
  const { bar, stem, fillet } = PCBT
  return rounded([
    [bar.x[0], -bar.z, bar.r],
    [bar.x[1], -bar.z, bar.r],
    [bar.x[1], -stem.z, fillet],
    [stem.x[1], -stem.z, stem.r],
    [stem.x[1], stem.z, stem.r],
    [bar.x[1], stem.z, fillet],
    [bar.x[1], bar.z, bar.r],
    [bar.x[0], bar.z, bar.r],
  ])
}
// contorno de cada janela [x, z] (s = −1 esquerda, 1 direita)
export function pcbWindow(s) {
  const { x, z, r } = PCBT.win
  const [z0, z1] = [s * z[0], s * z[1]]
  return rounded([
    [x[0], z0, r],
    [x[1], z0, r],
    [x[1], z1, r],
    [x[0], z1, r],
  ])
}

// retângulos [x0, x1, z0, z1] que compõem a placa (sem as janelas; colisor e sólidos)
export function pcbRects() {
  const { bar, stem, win } = PCBT
  return [
    [bar.x[0], win.x[0], -bar.z, bar.z], // faixa de trás (com os motores)
    [win.x[1], bar.x[1], -bar.z, bar.z], // faixa da frente da travessa
    [win.x[0], win.x[1], -win.z[0], win.z[0]], // entre as janelas
    [win.x[0], win.x[1], win.z[1], bar.z], // beira de fora (direita)
    [win.x[0], win.x[1], -bar.z, -win.z[1]], // beira de fora (esquerda)
    [stem.x[0], stem.x[1], -stem.z, stem.z], // haste
  ]
}

const area = () => pcbRects().reduce((a, [x0, x1, z0, z1]) => a + (x1 - x0) * (z1 - z0), 0)

export default {
  type: 'chassisPcbLinha',
  name: 'Chassi-PCB seguidor de linha (forma de T, N20)',
  short: 'Chassi PCB linha',
  cat: 'build',
  description:
    'Chassi leve feito da própria placa de circuito (FR-4 de 1,6 mm, forma de T com cantos boleados), como os seguidores de linha de competição. Na travessa de trás prenda um micro motor N20 em cada ponto "motor esquerdo/direito" (em cima, deitado ao longo da beira de trás, com o veio para fora) e uma roda de 43 mm no veio: as rodas ficam por fora da placa, que fica a ~1,3 cm do chão. Por baixo da ponta da haste vai a régua de 8 sensores IR (ponto "régua de sensores") e, antes dela, a roda livre de esfera pequena (ponto "roda livre"). Em cima cabem a bateria LiPo pequena (sobre as janelas), o driver de motores e o Arduino Nano ao longo da haste. Tem física livre (cai, choca e é empurrado pelas rodas). A cor da máscara muda-se no painel (Material → Cor).',
  size: [PCBT.stem.x[1] - PCBT.bar.x[0], PCBT.T, 2 * PCBT.bar.z],
  pins: [],
  mech: true,
  physics: 'dynamic',
  // medidas próprias (os motores e a régua dependem delas): sem "Dimensões" genéricas
  ownDims: true,
  mass: Math.round(area() * PCBT.T * 1.85 + 2),
  collider: () => pcbRects().map(([x0, x1, z0, z1]) => ({ size: [x1 - x0, PCBT.T, z1 - z0], pos: [(x0 + x1) / 2, PCBT.T / 2, (z0 + z1) / 2] })),
  // sólidos exatos (shared/spinClear.js verifica se uma roda toca na placa)
  solid: () => pcbRects().map(([x0, x1, z0, z1]) => ({ poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y: [0, PCBT.T] })),
  mounts: {
    top: { pos: [0, PCBT.T, 0], plane: true, label: 'em cima' },
    bottom: { pos: [0, 0, 0], rot: [180, 0, 0], plane: true, label: 'por baixo' },
    // N20 deitado em cima ao longo da beira de trás: a caixa na ponta da travessa, o corpo para
    // dentro e o veio para fora (a roda fica por fora da placa)
    motorL: { pos: [0, PCBT.T, -PCBT.motorZ], rot: [0, 90, 0], label: 'motor esquerdo (N20, em cima)' },
    motorR: { pos: [0, PCBT.T, PCBT.motorZ], rot: [0, -90, 0], label: 'motor direito (N20, em cima)' },
    rodizio: { pos: [PCBT.casterX, 0, 0], rot: [180, 0, 0], label: 'roda livre (esfera pequena, por baixo)' },
    // a régua de 8 sensores (lineTracker8) pendura-se por baixo: a origem dela é a face de cima
    sensores: { pos: [PCBT.sensorX, 0, 0], label: 'régua de sensores (por baixo da ponta)' },
  },
  view2d: { view: 'top', x: [PCBT.bar.x[0] - 0.05, PCBT.stem.x[1] + 0.05], z: [-PCBT.bar.z - 0.05, PCBT.bar.z + 0.05] },
}
