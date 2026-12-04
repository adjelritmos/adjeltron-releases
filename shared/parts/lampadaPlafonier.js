// Lâmpada LED A60 (E27) num plafonier branco de mesa/teto, em tamanho real. Origem no centro da
// base; a lâmpada cresce segundo +y. Os dois fios entram pelos furos da base, um de cada lado.
export const PLAFONIER_TIPOS = { 12: { v: 12, w: 9, cd: 64, name: '12 V · 9 W (LED)' }, 5: { v: 5, w: 5, cd: 36, name: '5 V · 5 W (LED)' } }
export const plafonierTipo = (c = {}) => PLAFONIER_TIPOS[c.tipo] || PLAFONIER_TIPOS[12]
// altura do centro do globo (de onde sai a luz)
export const PLAFONIER_LUZ_Y = 9.6

export default {
  type: 'lampadaPlafonier',
  name: 'Lâmpada com plafonier (E27)',
  short: 'Lâmpada E27',
  cat: 'casa',
  description:
    'Lâmpada LED de bolbo (A60, casquilho E27) num plafonier branco, em tamanho real. Tem dois fios (sem polaridade), um de cada lado da base. Aqui usa baixa tensão, não a da tomada: 12 V · 9 W pede 750 mA e 5 V · 5 W pede 1 A, muito mais do que um pino do Arduino dá (40 mA). Ligue-a a uma fonte por um relé (COM ao + da fonte, NO à lâmpada, o outro fio ao −) ou por um MOSFET (com PWM regula o brilho). Com metade da tensão dá ~¼ da luz. Acima de 1,5× a tensão nominal funde.',
  size: [10, 12.7, 10],
  pins: [
    { id: '1', label: 'Fio 1', pos: [-3.6, 1.25, 0], kind: 'pass', conn: 'screw', dir: [-1, 0, 0] },
    { id: '2', label: 'Fio 2', pos: [3.6, 1.25, 0], kind: 'pass', conn: 'screw', dir: [1, 0, 0] },
  ],
  config: { tipo: '12', luz: 'fria' },
  fields: [
    { key: 'tipo', label: 'Lâmpada', type: 'select', options: Object.entries(PLAFONIER_TIPOS).map(([k, t]) => [k, t.name]) },
    { key: 'luz', label: 'Cor da luz', type: 'select', options: [['quente', 'Branco quente (2700 K)'], ['neutra', 'Branco neutro (4000 K)'], ['fria', 'Branco frio (6500 K)']] },
  ],
  mass: 180,
  // peças redondas: caixas de lado ≈ 0,85 × diâmetro
  collider: () => [
    { size: [8.5, 1.2, 8.5], pos: [0, 0.6, 0] },
    { size: [3.6, 2.8, 3.6], pos: [0, 2.6, 0] },
    { size: [3.4, 3, 3.4], pos: [0, 5.5, 0] },
    { size: [5.1, 5.7, 5.1], pos: [0, 9.85, 0] },
  ],
  view2d: { view: 'top', x: [-5.1, 5.1], z: [-5.1, 5.1] },
}
