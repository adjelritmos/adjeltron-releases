// Bateria LiPo 1S de bolsa (3,7 V) com placa de proteção e ficha JST-PH de 2 vias, com as medidas à
// escolha (espessura × largura × comprimento, em mm, como no código impresso: 103450 = 10 × 34 × 50).
// A capacidade, a energia, a massa e a resistência interna saem do volume (como nas células reais da
// mesma família: ~118 mAh/cm³, ~2,2 g/cm³). Comportamento: frontend/src/engine/sim/parts/lipoBolsa.js.
//
// Origem na ponta de onde saem os fios (a da placa de proteção): o corpo vai de x = −L a 0 e a ficha
// fica sempre no mesmo sítio, à frente (os pinos não mudam de lugar quando se mudam as medidas).
export const BOLSA_PLUG_X = 3.0 // cm: ficha JST à frente da ponta
const PLUG_Y = 0.23

// medidas em cm a partir da config (em mm)
export const bolsaDims = (c = {}) => {
  const T = Math.max(0.2, (c.t ?? 10) / 10)
  const W = Math.max(1, (c.w ?? 34) / 10)
  const L = Math.max(1.5, (c.l ?? 50) / 10)
  return { T, W, L }
}
// capacidade (mAh, arredondada a 10) pelo volume: 103450 (17 cm³) = 2000 mAh
export const bolsaMah = (c = {}) => {
  const { T, W, L } = bolsaDims(c)
  return Math.max(20, Math.round((T * W * L * (2000 / 17)) / 10) * 10)
}
// código impresso: espessura (abaixo de 10 mm em décimas: 503450 = 5,0 mm), largura e comprimento em mm
export const bolsaCode = (c = {}) => {
  const t = c.t ?? 10
  const tt = t < 10 ? Math.round(t * 10) : Math.round(t)
  const two = (v) => String(v).padStart(2, '0')
  return `${two(tt)}${two(Math.round(c.w ?? 34))}${two(Math.round(c.l ?? 50))}`
}
// parâmetros elétricos: 1 célula; resistência interna (célula + MOSFETs da proteção) ~ 1/capacidade
// (~0,1 Ω numa de 2000 mAh); a proteção corta acima de ~1,5 C (mín. 1 A) e abaixo de 2,9 V
export const bolsaElec = (c = {}) => {
  const mAh = bolsaMah(c)
  return { cells: 1, mAh, rint: Math.min(1, 200 / mAh), iMax: Math.max(1, (1.5 * mAh) / 1000), vCut: 2.9 }
}

export default {
  type: 'lipoBolsa',
  name: 'Bateria LiPo 1S de bolsa (3,7 V, medidas à escolha)',
  short: 'LiPo 1S',
  cat: 'power',
  ownDims: true, // medidas editadas pelos campos próprios
  description:
    'Célula de lítio-polímero em bolsa (a "103450 3,7 V 2000 mAh" dos projetos e brinquedos), com placa de proteção (PCM) debaixo da fita amarela e ficha JST-PH de 2 vias (+ vermelho, − preto). Escolha a espessura, a largura e o comprimento em mm: o código impresso, a capacidade (~118 mAh/cm³), a massa e a resistência interna seguem as medidas. 4,2 V cheia, 3,7 V nominal, ~3,0 V vazia. A proteção desliga a saída com mais de ~1,5 C de corrente ou abaixo de 2,9 V. Dá diretamente um motor 130 de 3 V ou, com um elevador (boost) de 5 V, um Arduino/ESP32.',
  size: [8, 1, 3.4],
  pins: [
    { id: '+', label: '+ (ficha JST, vermelho)', pos: [BOLSA_PLUG_X, PLUG_Y, -0.1], kind: 'bat+' },
    { id: '-', label: '− (ficha JST, preto)', pos: [BOLSA_PLUG_X, PLUG_Y, 0.1], kind: 'bat-' },
  ],
  config: { t: 10, w: 34, l: 50, charge: 100, color: '#d9ad2b' },
  fields: [
    { key: 't', label: 'Espessura', type: 'range', min: 2, max: 20, step: 0.5, unit: 'mm' },
    { key: 'w', label: 'Largura', type: 'range', min: 10, max: 80, step: 1, unit: 'mm' },
    { key: 'l', label: 'Comprimento', type: 'range', min: 15, max: 120, step: 1, unit: 'mm' },
    { key: 'charge', label: 'Carga', type: 'range', min: 0, max: 100, step: 5, unit: '%' },
    { key: 'color', label: 'Cor da fita', type: 'color' },
  ],
  mass: (c) => {
    const { T, W, L } = bolsaDims(c)
    return Math.round(T * W * L * 2.2 * 10) / 10 + 1 // célula + fios e ficha
  },
  collider: (c) => {
    const { T, W, L } = bolsaDims(c)
    return [
      { size: [L, T, W], pos: [-L / 2, T / 2, 0] },
      { size: [0.6, 0.45, 0.6], pos: [BOLSA_PLUG_X - 0.15, PLUG_Y, 0] },
    ]
  },
  view2d: { view: 'top', x: [-5.1, BOLSA_PLUG_X + 0.35], z: [-1.8, 1.8] },
}
