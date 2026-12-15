// Multímetro digital portátil (de bolso, com capa de borracha amarela), deitado na bancada com o
// mostrador para cima. Quatro bornes de 4 mm em baixo (10A, mA, COM, VΩ) e o seletor rotativo
// das funções. As pontas de prova são os fios ligados aos bornes: na vista 3D aparecem como cabos
// de silicone com a ficha banana no borne e a ponta de prova na outra ponta (Wires3D.jsx).
//
// Como um aparelho verdadeiro:
//  - VΩ–COM: 10 MΩ nas funções de tensão; nas de Ω e díodo, fonte de teste de 3 V com 10 kΩ
//  - mA–COM: derivação de 1 Ω, fusível de 400 mA (sempre ligada, mesmo com o seletor noutra função)
//  - 10A–COM: derivação de 50 mΩ, fusível de 10 A (idem)
// A leitura é a média (DC) ou o valor eficaz sem a componente contínua (AC) dos últimos ~0,3 s.

export const MM = {
  W: 8.8, // largura (x), na zona dos para-choques (a meio a capa é 4 mm mais estreita)
  L: 17, // comprimento (z): mostrador para −z, bornes para +z
  H: 3.15, // altura da face (y)
  DIAL: { x: 0, z: 2.45, r: 1.95 },
  JACK_Z: 5.95,
  KEYS_Z: -1.75, // teclas HOLD, RANGE e a amarela (função secundária)
  KEYS_X: { hold: -2.4, range: -0.6, fn: 2.4 },
  LIGHT: { x: -3.0, z: 0.75, r: 0.36 }, // botão redondo da luz (sol), à esquerda do seletor
}

// posições do seletor (pela ordem do botão, no sentido dos ponteiros do relógio) e ângulo do
// ponteiro (graus a partir de "para o mostrador"). A tecla amarela escolhe a função secundária:
// Ω → continuidade → díodo; mV, A, mA e µA: DC ↔ AC.
export const MM_MODES = [
  { id: 'off', label: 'Desligado (OFF)', dial: 'OFF', ang: -112 },
  { id: 'vac', label: 'Tensão AC (V~)', dial: 'V', sym: 'ac', ang: -84 },
  { id: 'vdc', label: 'Tensão DC (V⎓)', dial: 'V', sym: 'dc', ang: -56 },
  { id: 'mv', label: 'Milivolts (mV, DC/AC)', dial: 'mV', sym: 'acdc', ang: -28 },
  { id: 'ohm', label: 'Resistência / continuidade / díodo (Ω)', dial: 'Ω', ang: 0 },
  { id: 'cap', label: 'Capacidade (⊣⊢)', dial: 'cap', ang: 28 },
  { id: 'adc', label: 'Corrente até 10 A (A, DC/AC)', dial: 'A', sym: 'acdc', ang: 56 },
  { id: 'madc', label: 'Corrente até 400 mA (mA, DC/AC)', dial: 'mA', sym: 'acdc', ang: 84 },
  { id: 'uadc', label: 'Microamperes (µA, DC/AC)', dial: 'µA', sym: 'acdc', ang: 112 },
]
export const MM_MODE = Object.fromEntries(MM_MODES.map((m) => [m.id, m]))

// funções secundárias de cada posição (tecla amarela), a primeira é a de arranque
export const MM_ALT = { ohm: ['ohm', 'cont', 'diode'], mv: ['dc', 'ac'], adc: ['dc', 'ac'], madc: ['dc', 'ac'], uadc: ['dc', 'ac'] }

// o que se mede em cada função: kind v (tensão), i (corrente), r, cont, diode, cap
export const MM_FN = {
  off: { kind: 'off' },
  vac: { kind: 'v', ac: true },
  vdc: { kind: 'v' },
  mvdc: { kind: 'v', mv: true },
  mvac: { kind: 'v', mv: true, ac: true },
  ohm: { kind: 'r' },
  cont: { kind: 'cont' },
  diode: { kind: 'diode' },
  cap: { kind: 'cap' },
  adc: { kind: 'i', pin: '10A' },
  aac: { kind: 'i', pin: '10A', ac: true },
  madc: { kind: 'i', pin: 'mA', sc: 'm' },
  maac: { kind: 'i', pin: 'mA', sc: 'm', ac: true },
  uadc: { kind: 'i', pin: 'mA', sc: 'u' },
  uaac: { kind: 'i', pin: 'mA', sc: 'u', ac: true },
}

// posição do seletor e função efetiva, a partir dos controlos (inp) e da configuração.
// A tecla amarela guarda "posição:função" (ao rodar o seletor volta à primeira função).
// (o valor antigo mode: 'diode', de antes da tecla amarela, é Ω com a função díodo)
export function mmState(inp, cfg) {
  let mode = inp?.mode ?? cfg?.mode ?? 'vdc'
  let alt = inp?.alt ?? cfg?.alt
  if (mode === 'diode') [mode, alt] = ['ohm', alt ?? 'ohm:diode']
  if (!MM_MODE[mode]) mode = 'vdc'
  const opts = MM_ALT[mode]
  const [am, av] = String(alt ?? '').split(':')
  const a = opts ? (am === mode && opts.includes(av) ? av : opts[0]) : null
  const fid = mode === 'ohm' ? a : mode === 'mv' ? `mv${a}` : a ? mode.replace('dc', a) : mode
  return { mode, alt: a, fid, fn: MM_FN[fid] }
}
export const mmAltOptions = (inp, cfg) => {
  const { mode } = mmState(inp, cfg)
  return (MM_ALT[mode] || ['-']).map((a) => `${mode}:${a}`)
}

export const MM_ELEC = {
  rIn: 10e6, // entrada de tensão
  vTest: 3, // fonte de teste do ohmímetro / continuidade / díodos
  rTest: 10e3,
  shuntMa: 1,
  shuntA: 0.05,
  fuseMa: 0.4,
  fuseA: 10,
  olOhm: 40e6, // acima disto: "OL"
  olDiode: 2.0, // V: acima disto o díodo está aberto (ou ao contrário)
  contMax: 30, // Ω: abaixo disto apita (continuidade)
}

// alcances manuais (tecla RANGE), por função: [máximo, casas decimais, prefixo da unidade]
const VR = [[6, 3, ''], [60, 2, ''], [600, 1, ''], [1000, 0, '']]
const AR = [[6, 3, ''], [10, 2, '']]
const MAR = [[0.06, 2, 'm'], [0.4, 1, 'm']]
const UAR = [[600e-6, 1, 'µ'], [6000e-6, 0, 'µ']]
export const MM_RANGES = {
  vdc: VR,
  vac: VR,
  ohm: [[600, 1, ''], [6e3, 3, 'k'], [60e3, 2, 'k'], [600e3, 1, 'k'], [6e6, 3, 'M'], [40e6, 2, 'M']],
  adc: AR,
  aac: AR,
  madc: MAR,
  maac: MAR,
  uadc: UAR,
  uaac: UAR,
}
const PREFIX = { '': 1, µ: 1e-6, m: 1e-3, k: 1e3, M: 1e6 }
// valor da tecla RANGE guardado como "função:índice" (ao mudar de função volta ao automático)
export const mmRangeIdx = (fid, range) => {
  const [m, i] = String(range ?? '').split(':')
  const n = MM_RANGES[fid]?.length ?? 0
  return m === fid && +i >= 0 && +i < n ? +i : null
}
// a tecla RANGE: automático → cada alcance fixo, do menor para o maior → automático
export const mmRangeOptions = (inp, cfg) => {
  const { fid } = mmState(inp, cfg)
  return ['auto', ...(MM_RANGES[fid] || []).map((_, i) => `${fid}:${i}`)]
}

const OL = (unit, extra) => ({ txt: '0.L', unit, ...extra })
// número com as casas decimais de um mostrador de 6000 contagens
const fit = (x) => (x < 6 ? 3 : x < 60 ? 2 : x < 600 ? 1 : 0)

// texto do mostrador (alcance automático ou o fixo da tecla RANGE): { txt, unit, beep?, manual? }
// fid: função (MM_FN); v: valor medido (V, A, Ω ou F)
export function mmReading(fid, v, extra = {}) {
  const fn = MM_FN[fid] || MM_FN.vdc
  if (fn.kind === 'off') return { txt: '', unit: '' }
  if (extra.fuse) return { txt: 'FUSE', unit: '' }
  const base = fn.kind === 'i' ? 'A' : fn.kind === 'r' || fn.kind === 'cont' ? 'Ω' : fn.kind === 'cap' ? 'F' : 'V'
  const ri = extra.range == null ? null : MM_RANGES[fid]?.[extra.range]
  const sign = (v ?? 0) < 0 ? '-' : ''
  if (ri) {
    const [max, dec, pre] = ri
    const u = `${pre}${base}`
    const bad = v == null || !isFinite(v) || (fn.kind === 'r' && v < 0)
    if (bad || Math.abs(v) > max * 1.0001) return OL(u, { manual: true })
    return { txt: sign + Math.abs(v / PREFIX[pre]).toFixed(dec), unit: u, manual: true }
  }
  switch (fn.kind) {
    case 'r': {
      if (v == null || !isFinite(v) || v > MM_ELEC.olOhm || v < 0) return OL('MΩ')
      if (v < 600) return { txt: v.toFixed(1), unit: 'Ω' }
      if (v < 600e3) return { txt: (v / 1e3).toFixed(fit(v / 1e3)), unit: 'kΩ' }
      return { txt: (v / 1e6).toFixed(fit(v / 1e6)), unit: 'MΩ' }
    }
    case 'cont':
      if (v == null || !isFinite(v) || v < 0 || v >= 600) return OL('Ω')
      return { txt: v.toFixed(1), unit: 'Ω', beep: v < MM_ELEC.contMax }
    case 'diode':
      if (v == null || v > MM_ELEC.olDiode) return OL('V')
      return { txt: Math.max(0, v).toFixed(3), unit: 'V', beep: v < 0.05 }
    case 'cap': {
      if (v == null) return { txt: '', unit: 'nF' } // ainda a medir
      if (!isFinite(v) || v > 10e-3) return OL('mF')
      const n = v * 1e9
      if (n < 1000) return { txt: n.toFixed(Math.min(2, fit(n))), unit: 'nF' }
      if (n < 1e6) return { txt: (n / 1e3).toFixed(fit(n / 1e3)), unit: 'µF' }
      return { txt: (n / 1e6).toFixed(fit(n / 1e6)), unit: 'mF' }
    }
    case 'i': {
      const a = Math.abs(v ?? 0)
      if (fn.sc === 'u') {
        const x = a * 1e6
        return x > 6000 ? OL('µA') : { txt: sign + x.toFixed(x < 600 ? 1 : 0), unit: 'µA' }
      }
      if (fn.sc === 'm') {
        const x = a * 1e3
        return x > 400 ? OL('mA') : { txt: sign + x.toFixed(x < 60 ? 2 : 1), unit: 'mA' }
      }
      if (a > 10.0001) return OL('A')
      return a < 0.6 ? { txt: sign + (a * 1e3).toFixed(fit(a * 1e3)), unit: 'mA' } : { txt: sign + a.toFixed(fit(a)), unit: 'A' }
    }
    default: {
      const a = Math.abs(v ?? 0)
      if (fn.mv) return a >= 0.6 ? OL('mV') : { txt: sign + (a * 1e3).toFixed(1), unit: 'mV' }
      if (a > 1000.1) return OL('V')
      return a < 0.6 ? { txt: sign + (a * 1e3).toFixed(fit(a * 1e3)), unit: 'mV' } : { txt: sign + a.toFixed(fit(a)), unit: 'V' }
    }
  }
}

const jack = (id, label, x, kind) => ({ id, label, pos: [x, MM.H, MM.JACK_Z], kind, conn: 'female', dir: [0, 1, 0] })
const D = MM.DIAL

export const MULTIMETRO_DEF = {
  type: 'multimetro',
  name: 'Multímetro digital',
  short: 'Multímetro',
  cat: 'power',
  description:
    'Multímetro digital portátil com pontas de prova: tensão DC e AC (V e mV), resistência, continuidade (apita abaixo de 30 Ω), teste de díodos, capacidade e corrente DC e AC (A até 10 A, mA até 400 mA, µA). Escolha a posição no seletor (clique na metade esquerda ou direita do botão durante a simulação, ou no painel "Controlos"); a tecla amarela escolhe a função secundária (em Ω: continuidade e díodo; em mV, A, mA e µA: DC ou AC). HOLD congela a leitura, RANGE fixa o alcance e o botão do sol acende a luz do mostrador. Ligue os fios aos bornes: são as pontas de prova (preta no COM, vermelha no VΩ, mA ou 10A). Tensão e resistência: vermelha no VΩ, ligue EM PARALELO (a resistência mede-se com o circuito desligado). Corrente: vermelha no mA ou no 10A e ligue EM SÉRIE, abrindo o circuito — nunca aos terminais de uma fonte: queima o fusível. Como num aparelho real, os bornes de corrente estão sempre ligados ao COM, seja qual for a função escolhida.',
  size: [MM.W, MM.H, MM.L],
  mass: 450, // g, com a capa de borracha
  collider: { size: [MM.W, MM.H, MM.L], pos: [0, MM.H / 2, 0] },
  pins: [
    jack('10A', 'A (vermelha: corrente até 10 A)', -2.85, 'in'),
    jack('mA', 'mA µA (vermelha: corrente até 400 mA)', -1.05, 'in'),
    jack('COM', 'COM (ponta preta)', 0.85, 'in'),
    jack('V', 'VΩ (vermelha: tensão, resistência, díodos, capacidade)', 2.85, 'in'),
  ],
  config: { mode: 'vdc' },
  fields: [{ key: 'mode', label: 'Função', type: 'select', options: MM_MODES.map((m) => [m.id, m.label]) }],
  interactive: {
    kind: 'fields',
    items: [
      // função a toda a largura (os nomes são compridos); HOLD e luz lado a lado
      { key: 'mode', label: 'Função', options: MM_MODES.map((m) => [m.id, m.label]), wide: true },
      { key: 'hold', label: 'HOLD', options: [[0, 'Desligado'], [1, 'Ligado']] },
      { key: 'light', label: 'Luz', options: [[0, 'Apagada'], [1, 'Acesa']] },
    ],
  },
  // seletor: metade esquerda = função anterior, metade direita = seguinte
  controls: [
    { kind: 'cycle', pos: [D.x - D.r / 2, MM.H, D.z], r: D.r / 2, key: 'mode', options: MM_MODES.map((m) => m.id), dir: -1 },
    { kind: 'cycle', pos: [D.x + D.r / 2, MM.H, D.z], r: D.r / 2, key: 'mode', options: MM_MODES.map((m) => m.id) },
    // teclas: HOLD congela a leitura, RANGE passa do automático aos alcances fixos, a amarela
    // escolhe a função secundária e o botão redondo (sol) acende a luz
    { kind: 'toggle', pos: [MM.KEYS_X.hold, MM.H, MM.KEYS_Z], r: 0.6, key: 'hold', values: [0, 1] },
    { kind: 'cycle', pos: [MM.KEYS_X.range, MM.H, MM.KEYS_Z], r: 0.6, key: 'range', options: mmRangeOptions },
    { kind: 'cycle', pos: [MM.KEYS_X.fn, MM.H, MM.KEYS_Z], r: 0.6, key: 'alt', options: mmAltOptions },
    { kind: 'toggle', pos: [MM.LIGHT.x, MM.H, MM.LIGHT.z], r: MM.LIGHT.r + 0.1, key: 'light', values: [0, 1] },
  ],
  view2d: { view: 'top', x: [-MM.W / 2 - 0.1, MM.W / 2 + 0.1], z: [-MM.L / 2 - 0.1, MM.L / 2 + 0.1] },
}

export default [MULTIMETRO_DEF]
