// Vírgula flutuante da ROM do RP2040 (soft_float_table e soft_double_table, datasheet §2.8.3.2).
// No chip, estas rotinas são uma biblioteca com licença própria, que só permite usá-la num RP2040
// verdadeiro: por isso NÃO vêm na nossa cópia da ROM (bootrom.js). O firmware chama-as nos mesmos
// endereços e aqui são calculadas em JavaScript, com as mesmas regras e durações do chip: NaN passa
// a infinito, os números desnormalizados a zero, e as conversões para inteiro arredondam para −∞
// e saturam.
const F32 = new Float32Array(1)
const U32 = new Uint32Array(F32.buffer)
const F64 = new Float64Array(1)
const U64 = new Uint32Array(F64.buffer)
const MIN32 = 2 ** -126
const MIN64 = 2 ** -1022

// precisão simples ou dupla: ler um operando dos registos (a partir de r[i]) e escrever o resultado
const single = {
  table: 'SF',
  words: 1,
  read(r, i) {
    U32[0] = r[i]
    const x = F32[0]
    return Number.isNaN(x) ? (r[i] >>> 31 ? -Infinity : Infinity) : Math.abs(x) < MIN32 ? x * 0 : x
  },
  write(r, i, x) {
    F32[0] = Number.isNaN(x) ? Infinity : x
    if (Math.abs(F32[0]) < MIN32) F32[0] *= 0
    r[i] = U32[0]
  },
}
const double = {
  table: 'SD',
  words: 2,
  read(r, i) {
    U64[0] = r[i]
    U64[1] = r[i + 1]
    const x = F64[0]
    return Number.isNaN(x) ? (r[i + 1] >>> 31 ? -Infinity : Infinity) : Math.abs(x) < MIN64 ? x * 0 : x
  },
  write(r, i, x) {
    F64[0] = Number.isNaN(x) ? Infinity : Math.abs(x) < MIN64 ? x * 0 : x
    r[i] = U64[0]
    r[i + 1] = U64[1]
  },
}

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(x)))
const big = (r, i) => (BigInt(r[i + 1]) << 32n) | BigInt(r[i])
const putBig = (r, b) => {
  r[0] = Number(b & 0xffffffffn)
  r[1] = Number((b >> 32n) & 0xffffffffn)
}
const toBig = (x, lo, hi) => (x >= Number(hi) ? hi : x <= Number(lo) ? lo : BigInt(Math.floor(x)))
const I64 = [-(1n << 63n), (1n << 63n) - 1n]
const U64R = [0n, (1n << 64n) - 1n]
// inteiro de 64 bits × 2^-n, arredondado uma só vez para a precisão pedida
function scaled(P, b, n) {
  if (P === double) return Number(b) * 2 ** -n
  const bits = b < 0n ? -b : b
  // float: guarda os bits perdidos no último ("sticky") antes de passar por double
  const extra = Math.max(0, bits.toString(2).length - 40)
  const kept = bits >> BigInt(extra)
  const sticky = kept << BigInt(extra) !== bits ? kept | 1n : kept
  return Number(b < 0n ? -sticky : sticky) * 2 ** (extra - n)
}

// funções pela posição na tabela: [duração float, duração double, f(registos, P, core)]
const unary = (fn) => (r, P) => P.write(r, 0, fn(P.read(r, 0)))
const binary = (fn) => (r, P) => P.write(r, 0, fn(P.read(r, 0), P.read(r, P.words)))
// ∞·0, 0/0 e ∞/∞ dão infinito, com o sinal de um produto
const signed = (x, a, b) => (Number.isNaN(x) ? (Object.is(a, -0) || a < 0) !== (Object.is(b, -0) || b < 0) ? -Infinity : Infinity : x)
const compare = (r, P, core) => {
  const a = P.read(r, 0)
  const b = P.read(r, P.words)
  core.N = a < b
  core.Z = a === b
  core.C = true
  core.V = false
  r[0] = a < b ? 0xffffffff : a > b ? 1 : 0
}
const toInt = (lo, hi, fixed) => (r, P) => {
  const n = fixed ? r[P.words] | 0 : 0
  r[0] = clamp(P.read(r, 0) * 2 ** n, lo, hi) >>> 0
}
const toInt64 = ([lo, hi], fixed) => (r, P) => {
  const n = fixed ? r[P.words] | 0 : 0
  putBig(r, toBig(P.read(r, 0) * 2 ** n, lo, hi))
}
const fromInt = (signed, fixed) => (r, P) => P.write(r, 0, (signed ? r[0] | 0 : r[0]) * 2 ** -(fixed ? r[1] | 0 : 0))
const fromInt64 = (signed, fixed) => (r, P) => P.write(r, 0, scaled(P, signed ? BigInt.asIntN(64, big(r, 0)) : big(r, 0), fixed ? r[2] | 0 : 0))
const I32 = [-0x80000000, 0x7fffffff]
const U32R = [0, 0xffffffff]

const FUNCTIONS = {
  0: [70, 81, binary((a, b) => a + b)],
  1: [70, 91, binary((a, b) => a - b)],
  2: [59, 155, binary((a, b) => signed(a * b, a, b))],
  3: [67, 203, binary((a, b) => signed(a / b, a, b))],
  4: [12, 24, compare],
  5: [12, 24, compare],
  6: [60, 154, unary((x) => (x < 0 ? -Infinity : Math.sqrt(x)))],
  7: [38, 67, toInt(...I32)],
  8: [37, 66, toInt(...I32, true)],
  9: [37, 59, toInt(...U32R)],
  10: [35, 53, toInt(...U32R, true)],
  11: [51, 59, fromInt(true)],
  12: [50, 65, fromInt(true, true)],
  13: [54, 57, fromInt(false)],
  14: [51, 63, fromInt(false, true)],
  15: [579, 1617, unary(Math.cos)],
  16: [571, 1605, (r, P) => {
    const x = P.read(r, 0)
    P.write(r, 0, Math.sin(x))
    if (P === single) P.write(r, 1, Math.cos(x)) // o SDK aproveita os dois em sincosf()
  }],
  17: [648, 1865, unary(Math.tan)],
  19: [511, 835, unary(Math.exp)],
  20: [790, 913, unary((x) => (x <= 0 ? -Infinity : Math.log(x)))],
  21: [24, 36, compare],
  22: [660, 2175, binary(Math.atan2)],
  23: [58, 54, fromInt64(true)],
  24: [57, 60, fromInt64(true, true)],
  25: [61, 52, fromInt64(false)],
  26: [60, 58, fromInt64(false, true)],
  27: [50, 59, toInt64(I64)],
  28: [49, 57, toInt64(I64, true)],
  29: [40, 51, toInt64(U64R)],
  30: [33, 44, toInt64(U64R, true)],
  31: [15, 24, (r, P) => (P === single ? double : single).write(r, 0, P.read(r, 0))], // float ↔ double
}

// endereços das rotinas, lidos das tabelas da própria ROM → call(core): ciclos gastos, ou 0 se o PC
// não estiver numa delas
export function createRomFloat(rom) {
  const v = new DataView(rom.buffer, rom.byteOffset, rom.byteLength)
  const data = {}
  for (let p = v.getUint16(0x16, true); v.getUint16(p, true); p += 4) data[String.fromCharCode(v.getUint8(p), v.getUint8(p + 1))] = v.getUint16(p + 2, true)
  const at = new Map()
  for (const P of [single, double])
    for (const [i, [f, d, fn]] of Object.entries(FUNCTIONS)) at.set(v.getUint32(data[P.table] + i * 4, true) & ~1, { P, fn, cycles: P === single ? f : d })
  const from = data.FS
  const to = data.DE
  return (core) => {
    const pc = core.PC
    if (pc < from || pc >= to) return 0
    const x = at.get(pc)
    if (!x) return 0
    x.fn(core.registers, x.P, core)
    core.PC = core.LR & ~1
    core.cycles += x.cycles
    return x.cycles
  }
}
