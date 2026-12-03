// Motor brushless 2205/2207 com hélice de 5" (drone de corrida/freestyle).
export const PROP_R = 6.35 // hélice de 5" (127 mm)
export const PROP_Y = 2.25 // altura da hélice

const PINS = [
  { id: 'A', label: 'A (fase)', pos: [-1.75, 0.35, -0.4], kind: 'mout', conn: 'bullet', dir: [-1, 0, 0] },
  { id: 'B', label: 'B (fase)', pos: [-1.75, 0.35, 0], kind: 'mout', conn: 'bullet', dir: [-1, 0, 0] },
  { id: 'C', label: 'C (fase)', pos: [-1.75, 0.35, 0.4], kind: 'mout', conn: 'bullet', dir: [-1, 0, 0] },
]
// saída dos 3 fios (são flexíveis): de lado, ou por trás da base quando o motor está deitado — de lado
// iam parar dentro do suporte. 'auto' decide pela rotação da peça (rot em graus, ordem XYZ)
export function leadsBack(part) {
  const f = part?.config?.fios || 'auto'
  if (f !== 'auto') return f === 'tras'
  const [x, , z] = (part?.rot || [0, 0, 0]).map((v) => (v * Math.PI) / 180)
  // componente vertical do eixo do motor (y local): cos(x)·cos(z) − sin(x)·sin(y)·sin(z)
  const y = ((part?.rot?.[1] || 0) * Math.PI) / 180
  return Math.abs(Math.cos(x) * Math.cos(z) - Math.sin(x) * Math.sin(y) * Math.sin(z)) < 0.5
}
// pinos 3D conforme a saída dos fios (shared/components.js, pins3d)
const pins3d = (part, pins) => (leadsBack(part) ? pins.map((p) => ({ ...p, pos: [-1.0, -0.75, p.pos[2]], dir: [0, -1, 0] })) : pins)
const FIOS = { key: 'fios', label: 'Saída dos fios', type: 'select', options: [['auto', 'Automática'], ['lado', 'De lado'], ['tras', 'Por trás da base']] }
const KV = { key: 'kv', label: 'Motor (KV)', type: 'select', options: [[2300, '2205 · 2300 KV (3S/4S)'], [2600, '2207 · 2600 KV (3S)'], [1950, '2207 · 1950 KV (4S)']] }

// o mesmo motor sem hélice: no veio (mount "shaft") prende-se uma hélice de drone à escolha
export const brushlessMotor = {
  type: 'brushlessMotor',
  name: 'Motor brushless 2205 (sem hélice)',
  short: 'Brushless 2205',
  cat: 'motion',
  description:
    'Motor sem escovas de 28 mm (estator 2205/2207), ~30 g, com o veio roscado M5 livre. Liga-se SÓ a um ESC (fases A, B, C), nunca ao Arduino. Sozinho, sem carga, roda a KV × tensão (2300 KV × 11,1 V ≈ 25 000 rpm) e gasta só ~1 A. Arraste uma "Hélice de 2 pás" (ou de 3) para o veio: o ar trava o motor, a corrente sobe muito (até ~25 A com a de 5" de 3 pás em 3S) e aparece o impulso. Uma hélice grande demais pede corrente a mais ao ESC. Para ensaiar o código de um drone use-o assim, sem hélice — é a regra de segurança no real. Trocar dois dos três fios inverte o sentido.',
  size: [2.8, 2.7, 2.8],
  pins: PINS,
  pins3d,
  config: { kv: 2300, fios: 'auto' },
  fields: [KV, FIOS],
  mass: 30,
  collider: [
    { radius: 1.41, height: 1.9, pos: [0, 0.95, 0] },
    { radius: 0.42, height: 0.14, pos: [0, 1.97, 0] },
    { radius: 0.25, height: 0.6, pos: [0, 2.32, 0] },
  ],
  // fixo: a hélice roda no desenho e no ar (sim/parts/brushless.js), não numa junta da física —
  // a 25 000 rpm dava várias voltas por passo
  mounts: { shaft: { pos: [0, 2.0, 0], visualSpin: true, label: 'veio M5 (hélice)' } },
  view2d: { view: 'top', x: [-2.05, 1.65], z: [-1.85, 1.85] },
}

export default {
  type: 'brushless',
  name: 'Motor brushless 2205 + hélice 5"',
  short: 'Brushless',
  cat: 'motion',
  description:
    'Motor sem escovas de 22 mm (estator 2205/2207) com hélice de 5" (127 mm), ~30 g. Liga-se SÓ a um ESC (fases A, B, C), nunca ao Arduino. Sem carga a velocidade é KV × tensão (2300 KV × 11,1 V ≈ 25 000 rpm); com a hélice fica em ~20 000 rpm, porque a corrente que faz a força gasta parte da tensão na resistência do enrolamento. Com uma LiPo 3S dá até ~6,5 N (≈ 660 g) de impulso, que cresce com o quadrado da rotação, e gasta até ~25 A. Num quadricóptero em X as hélices rodam em sentidos alternados (CW/CCW) para os binários de reação se anularem — é assim que o drone controla o yaw. Se o motor rodar ao contrário da hélice, ela empurra para baixo e com menos de metade da força: troque dois dos três fios do ESC. Encaixa nos braços da estrutura do drone.',
  size: [2.8, 2.6, 2.8],
  pins: PINS,
  pins3d,
  config: { kv: 2300, spin: 'CW', fios: 'auto' },
  fields: [
    KV,
    FIOS,
    { key: 'spin', label: 'Sentido (visto de cima)', type: 'select', options: [['CW', 'CW — horário (hélice CW)'], ['CCW', 'CCW — anti-horário (hélice CCW)']] },
  ],
  mass: 34,
  thrust: { axis: [0, 1, 0], pos: [0, PROP_Y, 0] },
  // motor e cubo/porca da hélice (redondos: não mudam ao rodar)
  collider: [
    { size: [2.8, 1.9, 2.8], pos: [0, 0.95, 0] },
    { size: [1.1, 0.9, 1.1], pos: [0, 2.3, 0] },
    // disco que as pás de 5" varrem (cilindro de r = 6,35 cm, as pontas das pás): não
    // deixam o drone virado entrar no chão nem atravessar paredes (sem massa: a massa é do motor)
    { radius: 6.35, height: 0.42, pos: [0, 2.25, 0], massless: true },
  ],
  view2d: { view: 'top', x: [-2.05, 1.65], z: [-1.85, 1.85] },
}
