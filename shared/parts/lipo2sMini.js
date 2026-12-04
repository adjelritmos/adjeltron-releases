// Bateria LiPo 2S (7,4 V) pequena de 500 mAh com ficha JST de 2 vias: a dos robôs leves
// (seguidores de linha, mini-sumo). Comportamento: frontend/src/engine/sim/parts/bateriaLipo2s.js.
export const LIPO2_MINI = { cells: 2, mAh: 500, rint: 0.08 }
export const MINI = { L: 5.6, H: 1.4, W: 3.0, plugX: 3.75 }

export default {
  type: 'lipo2sMini',
  name: 'Bateria LiPo 2S 500 mAh (7,4 V, pequena)',
  short: 'LiPo 2S 500',
  cat: 'power',
  description:
    '2 células de lítio-polímero em série num pacote pequeno (56 × 30 × 14 mm, ~30 g): 7,4 V nominal, 8,4 V cheia, ~6,6 V vazia, 500 mAh e ~80 mΩ de resistência interna. É a bateria dos robôs leves (seguidores de linha, mini-sumo): ligue + ao VM do driver de motores e ao VIN do Arduino (o regulador dele dá os 5 V), − ao GND. Ficha JST de 2 vias (+ vermelho, − preto). Nunca a descarregue abaixo de 3,3 V por célula.',
  size: [MINI.L, MINI.H, MINI.W],
  pins: [
    { id: '+', label: '+ (ficha JST, vermelho)', pos: [MINI.plugX, 0.45, -0.1], kind: 'bat+' },
    { id: '-', label: '− (ficha JST, preto)', pos: [MINI.plugX, 0.45, 0.1], kind: 'bat-' },
  ],
  config: { charge: 100, color: '#f2f4f7' },
  fields: [
    { key: 'charge', label: 'Carga', type: 'range', min: 0, max: 100, step: 5, unit: '%' },
    { key: 'color', label: 'Cor da manga', type: 'color' },
  ],
  mass: 30,
  collider: { size: [MINI.L, MINI.H, MINI.W], pos: [0, MINI.H / 2, 0] },
  view2d: { view: 'top', x: [-MINI.L / 2 - 0.05, MINI.plugX + 0.3], z: [-MINI.W / 2 - 0.05, MINI.W / 2 + 0.05] },
}
