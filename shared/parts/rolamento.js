// Rolamento de esferas solto (série métrica): anel de fora fixo na peça que o segura, anel de
// dentro livre (rotor passivo). Origem no centro da face de baixo, eixo +y.
// modelo: [furo, diâmetro de fora, largura (mm), massa (g)] das folhas de dados
export const ROLAMENTOS = {
  623: [3, 10, 4, 1.6],
  624: [4, 13, 5, 3],
  625: [5, 16, 5, 5],
  608: [8, 22, 7, 12],
  6000: [10, 26, 8, 19],
  6001: [12, 28, 8, 22],
  6202: [15, 35, 11, 45],
}
// medidas em cm: d furo, D fora, W largura
export const rolDims = (c = {}) => {
  const [d, D, W, g] = ROLAMENTOS[c.modelo] || ROLAMENTOS[624]
  return { d: d / 10, D: D / 10, W: W / 10, g }
}
const opt = Object.entries(ROLAMENTOS).map(([m, [d, D, W]]) => [+m, `${m} (${d} × ${D} × ${W} mm)`])

export default {
  type: 'rolamento',
  name: 'Rolamento de esferas',
  short: 'Rolamento',
  cat: 'mech',
  ownDims: true,
  description:
    'Rolamento de esferas solto, em vários tamanhos (furo × diâmetro de fora × largura). Fixe-o a uma placa ou bloco: o anel de fora fica preso e o de dentro roda quase sem atrito. Prenda um veio, roda ou engrenagem no "anel de dentro": roda solto, ou é movido por uma engrenagem ou correia. O 624 tem o furo de 4 mm, à medida do "Veio de aço 4 mm". Para um eixo comprido ponha um rolamento em cada ponta, alinhados, e prenda o veio só a um deles.',
  size: [1.3, 0.5, 1.3],
  pins: [],
  mech: true,
  config: { modelo: 624, vedante: 'metal' },
  fields: [
    { key: 'modelo', label: 'Tamanho', type: 'select', options: opt },
    { key: 'vedante', label: 'Tampa', type: 'select', options: [['metal', 'Metal (ZZ)'], ['borracha', 'Borracha (2RS)'], ['aberto', 'Aberto (esferas à vista)']] },
  ],
  mass: (c) => rolDims(c).g,
  collider: (c) => {
    const { D, W } = rolDims(c)
    return { radius: D / 2, height: W, pos: [0, W / 2, 0] }
  },
  // solto roda com muito pouco atrito (damping baixo, como no mancal)
  mounts: { inner: { pos: [0, 0, 0], servo: true, idler: true, torque: 30, damping: 0.2, label: 'anel de dentro (roda livre)' } },
}
