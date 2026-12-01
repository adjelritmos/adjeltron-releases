// Macros de bits do Arduino.h que ESCREVEM na variável: bitSet(x, n), bitClear(x, n),
// bitWrite(x, n, b) e bitToggle(x, n). Em C são macros (x |= 1UL << n); em JS os números passam
// por valor, por isso a chamada passa a uma atribuição: bitSet(v, 1) → v = __bitSet(v, 1).
// (bit, bitRead, highByte, lowByte, word e makeWord não escrevem: são funções da API, engine.js)
import { rewriteCalls } from './compiler-extras.js'

const MACROS = { bitSet: '__bitSet', bitClear: '__bitClear', bitWrite: '__bitWrite', bitToggle: '__bitToggle' }

// troca os literais "…" e '…' por marcas enquanto fn transforma o código, e repõe-nos
function outsideStrings(s, fn) {
  const marks = []
  const masked = s.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) => (marks.push(m), `\u0002${marks.length - 1}\u0002`))
  return fn(masked).replace(/\u0002(\d+)\u0002/g, (_, k) => marks[+k])
}

export function bitMacros(src) {
  if (!/\bbit(?:Set|Clear|Write|Toggle)\s*\(/.test(src)) return src
  // o próprio sketch define uma função com esse nome: fica a dele
  const names = Object.keys(MACROS).filter((n) => !new RegExp(`\\b[A-Za-z_][\\w:<>]*[\\s*&]+${n}\\s*\\([^;{]*\\)\\s*\\{`).test(src))
  if (!names.length) return src
  return outsideStrings(src, (s) =>
    rewriteCalls(s, names, (args, name) => {
      const lhs = (args[0] || '').trim()
      if (!lhs || args.length < (name === 'bitWrite' ? 3 : 2)) return null
      return `(${lhs} = ${MACROS[name]}(${args.map((a) => a.trim()).join(', ')}))`
    }),
  )
}
