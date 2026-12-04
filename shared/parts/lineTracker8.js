// Régua de 8 sensores de linha (IR, SMD): placa preta comprida e fina com 8 sensores de reflexão
// por baixo (passo de 9,5 mm), um LED vermelho por canal e os números 1–8 por cima, e a fila de
// 10 furos (GND, VCC, S1–S8) na beira da frente para o cabo plano.
//
// REFERENCIAL: origem na face de CIMA da placa (pendura-se por baixo de um chassi: ponto
// "régua de sensores" do chassi-PCB em T); +x = frente, +z = direita (S1 = esquerda), +y = cima.
// Comportamento elétrico: frontend/src/engine/sim/parts/lineTracker.js (makeLineSensors).
import { LINE_W } from './lineTracker.js'

export const BAR8 = {
  T: 0.16,
  w: 1.6, // fundura (x)
  W: 8.6, // comprimento (z)
  sensorX: -0.1, // fila dos sensores (por baixo)
  sensorH: 0.25, // altura do sensor SMD abaixo da placa
  sensorZ: Array.from({ length: 8 }, (_, i) => +((i - 3.5) * 0.95).toFixed(3)),
  pinX: 0.55, // fila de furos (na beira da frente)
  pitch: 0.254,
}
export const BAR8_IDS = ['GND', 'VCC', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']
const SIDE = ['esquerda', '', '', '', '', '', '', 'direita']

export default {
  type: 'lineTracker8',
  name: 'Régua de 8 sensores de linha (IR)',
  short: 'Linha 8',
  cat: 'sensor',
  description: `Régua preta com 8 sensores de reflexão IR (passo de 9,5 mm, cada um com o seu comparador e um LED vermelho que acende sobre a linha), para seguidores de linha rápidos. GND → GND, VCC → 5V e S1–S8 (S1 = o da esquerda) → pinos digitais: cada saída fica HIGH sobre a linha preta. Com 8 sensores o erro é a média das posições dos que veem a linha (−3,5 … +3,5) e o robô sabe quanto se desviou. Monte-a por baixo da ponta do chassi, a 5–10 mm do chão (no chassi-PCB em T: ponto "régua de sensores"). Na simulação, montada num robô, cada sensor lê a pista por baixo dele; solta na bancada, a posição da linha (cm, 0 = centro) ajusta-se no painel "Controlos" (fita preta de ${String(LINE_W).replace('.', ',')} cm).`,
  size: [BAR8.w, BAR8.T + BAR8.sensorH, BAR8.W],
  mass: 6,
  collider: [
    { size: [BAR8.w, BAR8.T, BAR8.W], pos: [0, -BAR8.T / 2, 0] },
    { size: [0.4, BAR8.sensorH, BAR8.W - 0.6], pos: [BAR8.sensorX, -BAR8.T - BAR8.sensorH / 2, 0] },
  ],
  pins: BAR8_IDS.map((id, i) => ({
    id,
    label: id[0] === 'S' ? `${id} (sensor ${id[1]}${SIDE[+id[1] - 1] ? ', ' + SIDE[+id[1] - 1] : ''})` : id,
    pos: [BAR8.pinX, 0, +((i - (BAR8_IDS.length - 1) / 2) * BAR8.pitch).toFixed(3)],
    kind: id === 'GND' ? 'gnd' : id === 'VCC' ? 'pwr' : 'out',
    conn: 'solder',
    dir: [0, 1, 0],
  })),
  config: { invert: false },
  fields: [{ key: 'invert', label: 'Saída', type: 'select', options: [[false, 'HIGH sobre preto'], [true, 'LOW sobre preto (módulos invertidos)']] }],
  interactive: { kind: 'slider', label: 'Posição da linha', unit: 'cm', min: -4.5, max: 4.5, step: 0.1, default: 0 },
  view2d: { view: 'top', x: [-BAR8.w / 2 - 0.05, BAR8.w / 2 + 0.05], z: [-BAR8.W / 2 - 0.05, BAR8.W / 2 + 0.05] },
}
