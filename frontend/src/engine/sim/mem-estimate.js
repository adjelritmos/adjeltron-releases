// Estimativa da RAM ocupada pelos vetores globais de um sketch, para as placas AVR (Uno/Nano:
// 2 KB, Mega: 8 KB). O tradutor rápido corre em JavaScript, onde a memória "não acaba": sem
// isto, int big[3000]; (6 KB) corria no Uno, que numa placa verdadeira nem chega a ser
// carregado (o arduino-cli recusa: "data section exceeds available space in board").
// É conservadora: só conta vetores globais com tamanho conhecido (números ou #define/const).
import { boardProfile, DEFS } from '../../../../shared/components.js'
import { mcuOfProfile } from './avr/mcu.js'
import * as i18n from '../../../../shared/i18n.js'

const SIZES = [
  [/^(?:unsigned\s+)?long\s+long$|^u?int64_t$/, 8],
  [/^(?:unsigned\s+)?long(?:\s+int)?$|^float$|^double$|^u?int32_t$/, 4],
  [/^(?:unsigned\s+)?(?:int|short)$|^unsigned$|^word$|^u?int16_t$|^short\s+int$/, 2],
  [/^(?:unsigned\s+|signed\s+)?char$|^byte$|^bool(?:ean)?$|^u?int8_t$/, 1],
]
const sizeOf = (t) => SIZES.find(([re]) => re.test(t.trim().replace(/\s+/g, ' ')))?.[1] ?? 0

// código sem comentários nem textos, com as linhas no mesmo sítio
function clean(src) {
  return String(src)
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/.*$/gm, '')
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""')
}

// → { bytes, sram, mcu, worst: { name, line, bytes } } | null (placa sem limite conhecido)
export function estimateGlobalRam(code, board) {
  const prof = boardProfile(DEFS[board] ? board : 'arduino')
  const mcu = mcuOfProfile(prof)
  if (!mcu?.sram) return null
  const src = clean(code)
  const consts = new Map()
  for (const m of src.matchAll(/^\s*#\s*define\s+(\w+)\s+\(?\s*(\d+)\s*\)?\s*$/gm)) consts.set(m[1], +m[2])
  for (const m of src.matchAll(/\bconst\s+(?:unsigned\s+)?(?:int|long|byte|uint8_t|uint16_t|size_t|short)\s+(\w+)\s*=\s*(\d+)\s*;/g)) consts.set(m[1], +m[2])
  const evalDim = (e) => {
    const t = e.replace(/\b[A-Za-z_]\w*\b/g, (w) => (consts.has(w) ? String(consts.get(w)) : 'NaN')).replace(/[uUlL]+\b/g, '')
    if (!/^[\d\s+*()-]*$/.test(t.replace(/NaN/g, ''))) return NaN
    try {
      return Number(Function(`"use strict";return (${t})`)()) // só algarismos e + - * ( )
    } catch {
      return NaN
    }
  }
  // só o nível de topo (fora de funções e classes)
  let depth = 0
  let top = ''
  for (const ch of src) {
    if (ch === '{') depth++
    if (depth === 0 || ch === '\n') top += ch
    else top += ' '
    if (ch === '}') depth = Math.max(0, depth - 1)
  }
  let bytes = 0
  let worst = null
  const DECL = /(^|[;\n])\s*((?:(?:static|volatile|const)\s+)*)((?:unsigned\s+|signed\s+)?(?:long\s+long|long\s+int|short\s+int|long|int|short|char|float|double|byte|bool|boolean|word|unsigned|u?int(?:8|16|32|64)_t))\s+(\w+)\s*((?:\[[^\]]*\]\s*)+)([^;]*);/g
  for (const m of top.matchAll(DECL)) {
    if (/\bPROGMEM\b/.test(m[0])) continue // fica na flash
    if (/\bconst\b/.test(m[2])) continue // o compilador pode pô-las só na flash / otimizá-las
    const dims = [...m[5].matchAll(/\[([^\]]*)\]/g)].map((d) => (d[1].trim() ? evalDim(d[1]) : NaN))
    if (dims.some((d) => !Number.isFinite(d) || d <= 0)) continue
    const b = dims.reduce((a, d) => a * d, 1) * sizeOf(m[3])
    bytes += b
    if (!worst || b > worst.bytes) worst = { name: m[4], bytes: b, line: top.slice(0, m.index + m[1].length).split('\n').length }
  }
  // o core do Arduino (Serial com 2 buffers de 64 bytes, millis, …) usa ~190 bytes
  const core = /\bSerial\s*\./.test(src) ? 190 : 20
  return { bytes: bytes + core, sram: mcu.sram, mcu: prof.mcu, worst }
}

// junta um erro ao resultado da compilação rápida se os vetores globais não cabem na RAM
export function withRamCheck(result, code, board) {
  if (!result?.ok) return result
  const est = estimateGlobalRam(code, board)
  if (!est || est.bytes <= est.sram || !est.worst) return result
  const { worst } = est
  const d = {
    line: worst.line,
    col: 0,
    severity: 'error',
    message: i18n.m(
      `Memória RAM insuficiente: as variáveis globais precisam de ~${est.bytes} bytes e o ${est.mcu} só tem ${est.sram} (o vetor "${worst.name}" ocupa ${worst.bytes} bytes). Numa placa verdadeira o arduino-cli recusa o programa. Reduza o vetor ou use PROGMEM.`,
      `Not enough RAM: global variables need ~${est.bytes} bytes and the ${est.mcu} only has ${est.sram} (the array "${worst.name}" takes ${worst.bytes} bytes). On a real board arduino-cli refuses the program. Make the array smaller or use PROGMEM.`,
    ),
  }
  return { ...result, ok: false, js: null, diagnostics: [...(result.diagnostics || []), d] }
}
