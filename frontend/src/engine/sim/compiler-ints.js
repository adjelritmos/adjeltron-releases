// Tipos inteiros, char e float do C/C++ no tradutor (que guarda tudo em números de JavaScript):
//  - protectStrings: os literais "…" ficam guardados à parte enquanto os passos com expressões
//    regulares trabalham (um "int overflow" ou "delay(5)" dentro de um texto não é código);
//  - scopeRename: uma variável local com o nome de outra de tipo diferente (float val numa função,
//    int val noutra) ganha um nome próprio, para os passos que olham para o tipo pelo nome;
//  - intWrap: atribuições, ++/--, return e casts dão a volta como na placa (int de 16 bits no
//    AVR e de 32 no ESP32/Pico, byte de 8…), char faz contas com o código ASCII e float tem 32 bits.
// Os ajudantes __u8, __wi, __u32, __wc, __f32… estão no motor (engine.js), que sabe a placa.

// ---------- literais de texto ----------
const PH = /"\u0002([-]+)\u0002"/g
const enc = (n) => {
  let t = ''
  do {
    t += String.fromCharCode(0xe000 + (n % 6000))
    n = Math.floor(n / 6000)
  } while (n > 0)
  return t
}
const dec = (t) => [...t].reduceRight((n, ch) => n * 6000 + (ch.charCodeAt(0) - 0xe000), 0)

function skipLit(s, i) {
  const q = s[i]
  let j = i + 1
  while (j < s.length && s[j] !== q && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1
  return Math.min(j, s.length - 1)
}

// "texto" → "\u0002#\u0002" (os literais de carácter 'x' ficam); restore() repõe-nos
export function protectStrings(s) {
  const table = []
  let out = ''
  let last = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === "'") {
      i = skipLit(s, i)
      continue
    }
    if (c !== '"') continue
    const j = skipLit(s, i)
    out += s.slice(last, i) + `"\u0002${enc(table.length)}\u0002"`
    table.push(s.slice(i, j + 1))
    last = j + 1
    i = j
  }
  out += s.slice(last)
  return { s: out, restore: (t) => (table.length ? t.replace(PH, (_, k) => table[dec(k)] ?? '""') : t) }
}

// ---------- estrutura: parênteses, chavetas e literais ----------
function brackets(s) {
  const n = s.length
  const close = new Int32Array(n).fill(-1)
  const encl = new Int32Array(n).fill(-1)
  const lit = new Uint8Array(n)
  const st = []
  for (let i = 0; i < n; i++) {
    const c = s[i]
    const top = st.length ? st[st.length - 1] : -1
    encl[i] = top
    if (c === '"' || c === "'") {
      const j = skipLit(s, i)
      for (let k = i; k <= j; k++) (lit[k] = 1), (encl[k] = top)
      i = j
      continue
    }
    if (c === '(' || c === '{' || c === '[') st.push(i)
    else if (c === ')' || c === '}' || c === ']') {
      const o = st.pop()
      if (o != null) close[o] = i
    }
  }
  return { close, encl, lit }
}
const ws = (s, i) => {
  while (i < s.length && /\s/.test(s[i])) i++
  return i
}
const wsBack = (s, i) => {
  while (i >= 0 && /\s/.test(s[i])) i--
  return i
}
const KW = new Set(['return', 'case', 'sizeof', 'new', 'delete', 'if', 'while', 'for', 'switch', 'do', 'else', 'const', 'volatile', 'static', 'operator', 'PROGMEM', 'unsigned', 'signed', 'long', 'short', 'int', 'char'])

// ---------- declarações ----------
// → [{ name, type, ptr, ref, arr, pos, ctx: 'global'|'member'|'local', end }] e fns: Map nome → tipo devolvido
function scanDecls(s, TYPES, br, stmtEnd) {
  const re = new RegExp(`(?<![\\w$.])(${TYPES})(?![\\w$])`, 'g')
  const decls = []
  const fns = new Map()
  const { close, encl, lit } = br
  let m
  while ((m = re.exec(s))) {
    if (lit[m.index]) continue
    const type = m[1].replace(/\s+/g, ' ')
    if (type === 'void') continue
    // cast "(int)", "sizeof(int)", modelo "<int>": não é declaração
    let i = m.index + m[0].length
    for (let guard = 0; guard < 40; guard++) {
      i = ws(s, i)
      let ptr = false
      let ref = false
      while (s[i] === '*' || s[i] === '&' || s.startsWith('const ', i)) {
        if (s[i] === '*') ptr = true
        else if (s[i] === '&') ref = true
        i = ws(s, s[i] === 'c' ? i + 5 : i + 1)
      }
      const id = /^[A-Za-z_]\w*/.exec(s.slice(i, i + 80))
      if (!id || KW.has(id[0])) break
      const name = id[0]
      const pos = i
      i = ws(s, i + name.length)
      if (s[i] === '(') {
        if (!ptr && !ref) fns.set(name, fns.has(name) && fns.get(name) !== type ? null : type)
        break
      }
      let arr = false
      while (s[i] === '[' && close[i] > 0) (arr = true), (i = ws(s, close[i] + 1))
      decls.push({ name, type, ptr, ref, arr, pos, ...context(s, pos, br, stmtEnd) })
      // salta o inicializador até à vírgula / ; do mesmo nível
      for (; i < s.length; i++) {
        const c = s[i]
        if (c === '(' || c === '[' || c === '{') {
          if (close[i] < 0) break
          i = close[i]
        } else if (c === ',' || c === ';' || c === ')' || c === ']' || c === '}') break
        else if (lit[i]) while (lit[i + 1] && i + 1 < s.length) i++
      }
      if (s[i] !== ',') break
      i++
      // parâmetros: "int a, float b" — o próximo tem tipo próprio (o ciclo exterior apanha-o)
      if (/^\s*(?:const\s+)?(?:unsigned|signed|long|int|short|float|double|bool|boolean|byte|char|word|size_t|u?int\d+_t|String|void)\b/.test(s.slice(i, i + 40))) break
      if (s[encl[pos]] === '(' && !/^\s*(?:for|if|while|switch)\s*$/.test(s.slice(Math.max(0, encl[pos] - 8), encl[pos]))) break
    }
  }
  // declarações com outros tipos (classes, structs, auto…): Servo s;  FgPin a;  void f(Motor &m) —
  // contam para os nomes repetidos (um long a numa função e um FgPin a global não são a mesma coisa)
  const ore = /(?<![\w$.])([A-Za-z_]\w*)(?![\w$])(\s*<[^<>;(){}]*(?:<[^<>;(){}]*>[^<>;(){}]*)*>)?(\s*[*&]+\s*|\s+|(?<=>))([A-Za-z_]\w*)\s*(?=[=;,[)]|\{)/g
  while ((m = ore.exec(s))) {
    const [all, type, , stars, name] = m
    ore.lastIndex = m.index + type.length
    if (lit[m.index] || OTHER_KW.has(type) || OTHER_KW.has(name) || PRIM_T.test(type) || type === name) continue
    const pos = m.index + all.lastIndexOf(name)
    // antes do tipo: início de instrução ({ ; } ou "public:"), ou lista de parâmetros de uma definição
    let b = wsBack(s, m.index - 1)
    for (let g = 0; g < 4; g++) {
      const q = /(?:const|static|volatile|struct|class|enum|union|extern|inline|mutable|register|constexpr)$/.exec(s.slice(Math.max(0, b - 10), b + 1))
      if (!q || /\w/.test(s[b - q[0].length] || '')) break
      b = wsBack(s, b - q[0].length)
    }
    const pc = s[b]
    let ok = b < 0 || pc === ';' || pc === '{' || pc === '}' || (pc === ':' && s[b - 1] !== ':')
    if (!ok && (pc === '(' || pc === ',') && s[encl[pos]] === '(') {
      const o = encl[pos]
      const c = close[o]
      const before = s.slice(Math.max(0, o - 8), o)
      const nx = c > 0 ? ws(s, c + 1) : -1
      ok = !/\b(?:for|if|while|switch|return)\s*$/.test(before) && c > 0 && (s[nx] === '{' || s[nx] === ':' || /^(?:const|override|noexcept)\b/.test(s.slice(nx, nx + 8)) || encl[o] < 0)
    }
    if (!ok) continue
    let i = ws(s, pos + name.length)
    let arr = false
    while (s[i] === '[' && close[i] > 0) (arr = true), (i = ws(s, close[i] + 1))
    decls.push({ name, type: `@${type}`, ptr: stars.includes('*'), ref: stars.includes('&'), arr, pos, ...context(s, pos, br, stmtEnd) })
  }
  return { decls, fns }
}
const OTHER_KW = new Set(['return', 'else', 'case', 'goto', 'delete', 'new', 'throw', 'typedef', 'using', 'namespace', 'struct', 'class', 'enum', 'union', 'public', 'private', 'protected', 'sizeof', 'operator', 'template', 'typename', 'do', 'if', 'while', 'for', 'switch', 'const', 'static', 'volatile', 'extern', 'inline', 'virtual', 'explicit', 'friend', 'register', 'mutable', 'constexpr', 'default', 'break', 'continue', 'define', 'include', 'PROGMEM', 'yield', 'let', 'var', 'function'])
const PRIM_T = /^(?:unsigned|signed|long|int|short|float|double|bool|boolean|byte|char|word|size_t|u?int\d+_t|String|void)$/

// onde vale uma declaração: global, membro de struct/classe, ou local (com o fim do alcance)
function context(s, pos, br, stmtEnd) {
  const { close, encl } = br
  const o = encl[pos]
  if (o < 0) return { ctx: 'global' }
  const before = s.slice(Math.max(0, o - 240), o)
  if (s[o] === '{') {
    if (/\b(?:struct|class|union)\b[^;{}()]*$/.test(before)) return { ctx: 'member' }
    if (/\bnamespace\b[^;{}()]*$/.test(before) || /\bextern\s+"[^"]*"\s*$/.test(before)) return { ctx: 'global' }
    return { ctx: 'local', end: close[o] < 0 ? s.length : close[o] }
  }
  if (s[o] !== '(') return { ctx: 'other' }
  const c = close[o]
  if (c < 0) return { ctx: 'other' }
  if (/\b(?:for|if|while|switch)\s*$/.test(before)) return { ctx: 'local', end: stmtEnd(s, c + 1) }
  // parâmetros: o alcance é o corpo da função (depois de const/override, -> tipo e da lista de inicialização)
  let k = ws(s, c + 1)
  for (;;) {
    const q = /^(?:const|override|noexcept|mutable|final|volatile)\b/.exec(s.slice(k, k + 12))
    if (q) k = ws(s, k + q[0].length)
    else if (s.startsWith('->', k)) {
      k += 2
      while (k < s.length && !/[{;]/.test(s[k])) k++
    } else break
  }
  if (s[k] === ':' && s[k + 1] !== ':') {
    k = ws(s, k + 1)
    for (let guard = 0; guard < 60 && k < s.length && s[k] !== '{'; guard++) {
      const id = /^[\w.:]+/.exec(s.slice(k, k + 80))
      if (id) k = ws(s, k + id[0].length)
      if ((s[k] === '(' || s[k] === '{') && close[k] > 0) {
        const after = ws(s, close[k] + 1)
        if (s[k] === '{' && s[after] !== ',' && s[after] !== '{') break
        k = after
      }
      if (s[k] === ',') k = ws(s, k + 1)
      else if (!id) break
    }
  }
  if (s[k] === '{' && close[k] > 0) return { ctx: 'local', end: close[k] }
  return { ctx: 'local', end: c }
}

const keyOf = (d) => `${d.type}${d.ptr ? '*' : ''}${d.ref ? '&' : ''}${d.arr ? '[]' : ''}`

// ---------- nomes iguais com tipos diferentes ----------
export function scopeRename(s, TYPES, stmtEnd) {
  const br = brackets(s)
  const { decls } = scanDecls(s, TYPES, br, stmtEnd)
  const kinds = new Map()
  for (const d of decls) {
    if (d.ctx === 'other') continue
    if (!kinds.has(d.name)) kinds.set(d.name, new Set())
    kinds.get(d.name).add(keyOf(d))
  }
  const ren = decls.filter((d) => d.ctx === 'local' && kinds.get(d.name)?.size > 1)
  if (!ren.length) return s
  ren.forEach((d, k) => (d.newName = `${d.name}__${k}`))
  ren.sort((a, b) => a.end - a.pos - (b.end - b.pos))
  const byName = new Map()
  for (const d of ren) (byName.get(d.name) || byName.set(d.name, []).get(d.name)).push(d)
  const re = new RegExp(`(?<![\\w$])(?:${[...byName.keys()].join('|')})(?![\\w$])`, 'g')
  const edits = []
  let m
  while ((m = re.exec(s))) {
    const p = m.index
    if (br.lit[p]) continue
    const b = wsBack(s, p - 1)
    if (s[b] === '.' || (s[b] === '>' && s[b - 1] === '-') || (s[b] === ':' && s[b - 1] === ':')) continue
    const a = ws(s, p + m[0].length)
    if (s[a] === '(' || s.startsWith('::', a)) continue
    const d = byName.get(m[0]).find((x) => x.pos <= p && p <= x.end)
    if (d) edits.push([p, m[0].length, d.newName])
  }
  let out = ''
  let last = 0
  for (const [p, len, t] of edits) {
    out += s.slice(last, p) + t
    last = p + len
  }
  return out + s.slice(last)
}

// ---------- tipos das variáveis (depois de scopeRename) ----------
// ajudante do motor que converte um valor para o tipo C (como uma atribuição na placa)
const HELPER = {
  char: '__wc', 'unsigned char': '__u8', byte: '__u8', uint8_t: '__u8', 'signed char': '__i8', int8_t: '__i8',
  short: '__i16', 'short int': '__i16', int16_t: '__i16', 'unsigned short': '__u16', 'unsigned short int': '__u16', uint16_t: '__u16',
  int: '__wi', signed: '__wi', unsigned: '__wu', 'unsigned int': '__wu', word: '__wu', size_t: '__wu',
  long: '__i32', 'long int': '__i32', int32_t: '__i32', 'unsigned long': '__u32', 'unsigned long int': '__u32', uint32_t: '__u32',
  float: '__f32', double: '__fd',
}
export const helperOf = (type) => HELPER[String(type).replace(/\s+/g, ' ')] || null

// nome → { h: ajudante, arr, ref } (só nomes declarados de uma única maneira); fns: nome → ajudante do valor devolvido
export function varTypes(s, TYPES, stmtEnd) {
  const br = brackets(s)
  const { decls, fns } = scanDecls(s, TYPES, br, stmtEnd)
  const all = new Map()
  for (const d of decls) {
    if (d.ctx === 'other') continue
    if (!all.has(d.name)) all.set(d.name, [])
    all.get(d.name).push(d)
  }
  const vars = new Map()
  for (const [name, ds] of all) {
    if (new Set(ds.map(keyOf)).size !== 1 || ds[0].ptr) continue
    const h = helperOf(ds[0].type)
    if (h) vars.set(name, { h, arr: ds[0].arr, ref: ds[0].ref })
  }
  const fnh = new Map()
  for (const [n, t] of fns) if (t && helperOf(t)) fnh.set(n, helperOf(t))
  return { vars, fns: fnh }
}

// ---------- atribuições, ++/--, return, casts ----------
const RANK = { __wi: 1, __i8: 1, __u8: 1, __i16: 1, __u16: 1, __wu: 2, __i32: 3, __u32: 4 }
const RANK_H = ['', '__wi', '__wu', '__i32', '__u32']
// funções da API e ajudantes com valor inteiro conhecido
const API_RANK = { millis: 4, micros: 4, analogRead: 1, digitalRead: 1, random: 3, __u32: 4, __i32: 3, __wi: 1, __wu: 2, __u8: 1, __i8: 1, __i16: 1, __u16: 1, __idiv: 0, __imod: 0, __toInt: 3, bitRead: 1, abs: 0, constrain: 0, min: 0, max: 0 }
const isOperandEnd = (c) => /[\w)\]$]/.test(c || '')

export function intWrap(s, { vars, fns }) {
  s = funcCasts(s)
  const br = brackets(s)
  const { close, lit } = br
  const edits = [] // [pos, apagar, texto]
  const ins = (p, t) => edits.push([p, 0, t])
  // fim da expressão de uma atribuição que começa em i
  const rhsEnd = (i) => {
    let q = 0
    for (; i < s.length; i++) {
      const c = s[i]
      if (lit[i]) continue
      if (c === '(' || c === '[' || c === '{') {
        if (close[i] < 0) return i
        i = close[i]
      } else if (c === ';' || c === ',' || c === ')' || c === ']' || c === '}') return i
      else if (c === '?') q++
      else if (c === ':' && s[i + 1] !== ':' && s[i - 1] !== ':') {
        if (!q) return i
        q--
      } else if (c === '\n' && /^\s*#/.test(s.slice(i + 1, i + 40))) return i
    }
    return i
  }
  // nomes char dentro de uma conta: c + 1 → __ord(c) + 1
  const ordAt = new Set() // posições já envolvidas em __ord()
  const ordChars = (a, b) => {
    if (!/[-+*/%^|&<>~]/.test(s.slice(a, b).replace(/"[^"]*"|'[^']*'/g, ''))) return
    const re = /(?<![\w$.])[A-Za-z_]\w*(?![\w$])/g
    re.lastIndex = a
    let m
    while ((m = re.exec(s)) && m.index < b) {
      const v = vars.get(m[0])
      if (!v || v.h !== '__wc' || v.arr || lit[m.index]) continue
      const nx = ws(s, m.index + m[0].length)
      if (s[nx] === '(' || s[nx] === '[' || s[nx] === '.' || s.startsWith('++', nx) || s.startsWith('--', nx) || (s[nx] === '=' && s[nx + 1] !== '=')) continue
      const bk = wsBack(s, m.index - 1)
      if ((s[bk] === '>' && s[bk - 1] === '-') || s[bk] === '.' || ((s[bk] === '+' || s[bk] === '-') && s[bk - 1] === s[bk])) continue
      // &c (endereço, ex.: sscanf(…, "%c", &c)) não é uma conta: o & só é "e" bit a bit com um
      // operando à esquerda (a & c)
      if (s[bk] === '&' && s[bk - 1] !== '&' && !isOperandEnd(s[wsBack(s, bk - 1)])) continue
      if (ordAt.has(m.index)) continue
      ordAt.add(m.index)
      ins(m.index, '__ord(')
      ins(m.index + m[0].length, ')')
    }
  }
  const val = (h, e) => (h === '__wc' ? `__ord(${e})` : e)
  const re = /(?<![\w$])[A-Za-z_]\w*(?![\w$])/g
  let m
  while ((m = re.exec(s))) {
    const p = m.index
    if (lit[p]) continue
    const name = m[0]
    const v = vars.get(name)
    if (!v) continue
    const b = wsBack(s, p - 1)
    if (s[b] === '.' || (s[b] === '>' && s[b - 1] === '-') || (s[b] === ':' && s[b - 1] === ':')) continue
    // linhas do pré-processador
    const ls = s.lastIndexOf('\n', p) + 1
    if (/^\s*#/.test(s.slice(ls, p))) continue
    let e = p + name.length
    let k = ws(s, e)
    if (v.arr) {
      if (s[k] !== '[') continue
      while (s[k] === '[' && close[k] > 0) {
        // índices sem efeitos (x[i], t[j + 1]): a expressão aparece duas vezes na conta
        if (/\+\+|--|[^=!<>]=(?!=)|\(/.test(s.slice(k + 1, close[k]))) {
          e = -1
          break
        }
        e = close[k] + 1
        k = ws(s, e)
      }
      if (e < 0) continue
    } else if (s[k] === '[' || s[k] === '(' || s[k] === '.') continue
    const lhs = s.slice(p, e)
    const W = v.h
    // prefixo: ++x / --x
    const pre = s.slice(b - 1, b + 1)
    if ((pre === '++' || pre === '--') && !isOperandEnd(s[wsBack(s, b - 2)])) {
      edits.push([b - 1, e - (b - 1), `(${lhs} = ${W}(${val(W, lhs)} ${pre[0]} 1))`])
      re.lastIndex = e
      continue
    }
    const op3 = s.slice(k, k + 3)
    const op2 = s.slice(k, k + 2)
    if (op2 === '++' || op2 === '--') {
      const after = s[ws(s, k + 2)]
      const prevCh = s[b]
      const stmt = (after === ';' || after === ')' || after === ',') && (b < 0 || /[;{}]/.test(prevCh) || (prevCh === ')' && after === ';') || /\belse$/.test(s.slice(Math.max(0, b - 3), b + 1)))
      const o = op2[0]
      const inv = o === '+' ? '-' : '+'
      edits.push([p, k + 2 - p, stmt ? `${lhs} = ${W}(${val(W, lhs)} ${o} 1)` : `(${lhs} = ${W}(${val(W, lhs)} ${o} 1), ${W}(${val(W, lhs)} ${inv} 1))`])
      re.lastIndex = k + 2
      continue
    }
    let op = null
    if (op3 === '<<=' || op3 === '>>=') op = op3
    else if (/^[-+*/%&|^]=$/.test(op2)) op = op2
    else if (s[k] === '=' && s[k + 1] !== '=') op = '='
    if (!op) continue
    // referência local (int &r = v): o inicializador fica (é a variável original)
    if (op === '=' && v.ref && s[b] === '&') continue
    // declaração de um vetor (int t[3] = {…}; char msg[] = "…"): o inicializador fica
    if (v.arr && /\w/.test(s[b] || '') && /(?:^|[^\w$])(?:const\s+)?[A-Za-z_]\w*$/.test(s.slice(Math.max(0, b - 40), b + 1)) && !/\b(?:return|else|case)$/.test(s.slice(Math.max(0, b - 6), b + 1))) continue
    // valor por omissão de um parâmetro (void f(int x = 0)): fica (as definições de funções
    // são reconhecidas mais à frente com os parênteses tal como estão)
    if (op === '=' && s[br.encl[p]] === '(' && !/\b(?:for|if|while|switch)\s*$/.test(s.slice(Math.max(0, br.encl[p] - 8), br.encl[p]))) continue
    const r0 = ws(s, k + op.length)
    const r1 = rhsEnd(r0)
    if (r1 <= r0) continue
    let r1t = r1
    while (r1t > r0 && /\s/.test(s[r1t - 1])) r1t--
    // inicializador { … } de struct/vetor: fica
    if (s[r0] === '{') continue
    if (op === '=') {
      ins(r0, `${W}(`)
      ordChars(r0, r1t)
      ins(r1t, ')')
    } else {
      const bin = op.slice(0, -1)
      const mod = bin === '%' && W !== '__f32' && W !== '__fd'
      edits.push([e, r0 - e, ` = ${W}(${mod ? `__imod(${val(W, lhs)}, ` : `${val(W, lhs)} ${bin} (`}`])
      ordChars(r0, r1t)
      ins(r1t, '))')
    }
  }
  // return nas funções com tipo inteiro/float: o valor é convertido ao tipo devolvido
  if (fns.size) {
    const fre = new RegExp(`(?<![\\w$.])(${[...fns.keys()].join('|')})\\s*\\(`, 'g')
    while ((m = fre.exec(s))) {
      if (lit[m.index]) continue
      const o = m.index + m[0].length - 1
      if (close[o] < 0) continue
      // definição: o nome vem depois do tipo e o ) é seguido de {
      const bk = wsBack(s, m.index - 1)
      if (!/\w/.test(s[bk] || '') || /\b(?:return|else|case|new)$/.test(s.slice(Math.max(0, bk - 6), bk + 1))) continue
      const ob = ws(s, close[o] + 1)
      if (s[ob] !== '{' || close[ob] < 0) continue
      const body = s.slice(ob, close[ob])
      if (/function\*/.test(body)) continue
      const W = fns.get(m[1])
      const rr = /\breturn\b/g
      let x
      while ((x = rr.exec(body))) {
        const at = ob + x.index
        if (lit[at]) continue
        const r0 = ws(s, at + 6)
        const r1 = rhsEnd(r0)
        if (s[r1] !== ';' || r1 <= r0) continue
        let r1t = r1
        while (r1t > r0 && /\s/.test(s[r1t - 1])) r1t--
        ins(r0, `${W}(`)
        ordChars(r0, r1t)
        ins(r1t, ')')
      }
    }
  }
  // char numa conta fora de uma atribuição (Serial.println(c + 1), if (c > 96), f(c & 0x0F), ~c):
  // em C++ o char entra na conta como o seu código (int); em JavaScript é texto ('a' + 1 → "a1",
  // 'a' > 96 → false). Envolve-se em __ord() quando um operador numérico lhe toca; com + só se o
  // outro lado for um número (String + char e "x" + c continuam a juntar texto, como em C++).
  {
    const NUM_OP = /^(?:<<|>>|<=|>=|[-*/%&|^<>~])$/
    const numericTok = (t) => /^(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?)[uUlLfF]*$/.test(t) || /^'(?:\\.|[^'\\])'$/.test(t) || (/^[A-Za-z_]\w*$/.test(t) && !!vars.get(t) && !vars.get(t).arr)
    // operador logo depois de i (ignora espaços): devolve [op, posição a seguir]
    const opAfter = (i) => {
      const j = ws(s, i)
      const two = s.slice(j, j + 2)
      if (two === '&&' || two === '||' || two === '==' || two === '!=' || two === '->' || two === '++' || two === '--') return [null, j]
      if (/^(?:<<|>>|<=|>=)$/.test(two)) return s[j + 2] === '=' ? [null, j] : [two, j + 2]
      const c = s[j]
      if (/[-+*/%&|^<>]/.test(c || '')) return s[j + 1] === '=' ? [null, j] : [c, j + 1]
      return [null, j]
    }
    // operador logo antes de i: [op, posição do 1.º carácter do operador]
    const opBefore = (i) => {
      const j = wsBack(s, i)
      const two = s.slice(j - 1, j + 1)
      if (two === '&&' || two === '||' || two === '==' || two === '!=' || two === '++' || two === '--' || two === '->') return [null, j]
      if (/^(?:<<|>>|<=|>=)$/.test(two)) return [two, j - 1]
      const c = s[j]
      if (/[-+*/%&|^<>~!]/.test(c || '')) return [c, j]
      return [null, j]
    }
    const tokAfter = (i) => /^(?:'(?:\\.|[^'\\])'|[\w.]+)/.exec(s.slice(ws(s, i)))?.[0] || ''
    const tokBefore = (i) => {
      const j = wsBack(s, i)
      if (s[j] === "'") {
        const k = s.lastIndexOf("'", j - 1)
        return k >= 0 ? s.slice(k, j + 1) : ''
      }
      let k = j
      while (k >= 0 && /[\w.]/.test(s[k])) k--
      return s.slice(k + 1, j + 1)
    }
    const cre = /(?<![\w$.])[A-Za-z_]\w*(?![\w$])/g
    let cm
    while ((cm = cre.exec(s))) {
      const p = cm.index
      const v = vars.get(cm[0])
      if (!v || v.h !== '__wc' || v.arr || lit[p] || ordAt.has(p)) continue
      const e = p + cm[0].length
      const nx = ws(s, e)
      if (s[nx] === '(' || s[nx] === '[' || s[nx] === '.') continue
      const [aOp, aNext] = opAfter(e)
      const [bOp, bAt] = opBefore(p - 1)
      // &c: endereço; c-- / --c: tratados acima
      if (bOp === '&' && !isOperandEnd(s[wsBack(s, bAt - 1)])) continue
      const bUnary = bOp && !isOperandEnd(s[wsBack(s, bAt - 1)])
      let wrap = false
      if (aOp && aOp !== '+' && NUM_OP.test(aOp)) wrap = true
      else if (aOp === '+' && numericTok(tokAfter(aNext))) wrap = true
      if (bOp && bOp !== '+' && bOp !== '!' && (NUM_OP.test(bOp) || bUnary)) wrap = true
      else if (bOp === '+' && !bUnary && numericTok(tokBefore(bAt - 1))) wrap = true
      if (!wrap) continue
      ordAt.add(p)
      ins(p, '__ord(')
      ins(e, ')')
    }
  }
  // Serial.print(300 * 300): a conta faz-se no tipo C dos operandos (int de 16 bits no Uno)
  const pre = /(?<![\w$.])Serial\d?\s*\.\s*print(?:ln)?\s*\(/g
  while ((m = pre.exec(s))) {
    if (lit[m.index]) continue
    const o = m.index + m[0].length - 1
    if (close[o] < 0) continue
    let a0 = ws(s, o + 1)
    let a1 = rhsEnd(a0)
    while (a1 > a0 && /\s/.test(s[a1 - 1])) a1--
    if (a1 <= a0) continue
    const r = rankOf(s.slice(a0, a1), vars, fns)
    if (r) ins(a0, `${RANK_H[r]}(`), ins(a1, ')')
  }
  if (!edits.length) return s
  edits.sort((x, y) => x[0] - y[0])
  let out = ''
  let last = 0
  for (const [p, del, t] of edits) {
    if (p < last) continue // sobreposto (não devia acontecer)
    out += s.slice(last, p) + t
    last = p + del
  }
  return out + s.slice(last)
}

// tipo inteiro (posição em RANK_H) de uma expressão com contas de inteiros, ou 0 (desconhecido,
// float, comparação…). Só interessa se houver uma conta (+ - * <<) ou um elemento de vetor.
function rankOf(t, vars, fns) {
  let rank = 0
  let ops = 0
  let i = 0
  const bump = (r) => (rank = Math.max(rank, r))
  while (i < t.length) {
    const c = t[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '"' || c === "'" ) return 0
    const num = /^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)([uUlL]*)(?![\w.])/.exec(t.slice(i))
    if (num && !/\w/.test(t[i - 1] || '')) {
      const suf = num[1].toUpperCase()
      const v = Number(num[0].replace(/[uUlL]+$/, '').replace(/^0[bB]/, '0b'))
      bump(suf.includes('L') ? (suf.includes('U') ? 4 : 3) : suf.includes('U') ? (v > 65535 ? 4 : 2) : v > 32767 ? 3 : 1)
      i += num[0].length
      continue
    }
    const id = /^[A-Za-z_]\w*/.exec(t.slice(i))
    if (id) {
      const n = id[0]
      let j = i + n.length
      while (/\s/.test(t[j] || '')) j++
      if (t[j] === '(') {
        // chamada: função do sketch ou da API com valor inteiro; os argumentos não contam
        let d = 0
        let k = j
        for (; k < t.length; k++) {
          if (t[k] === '(') d++
          else if (t[k] === ')' && --d === 0) break
        }
        if (k >= t.length) return 0
        const fr = fns.has(n) ? RANK[fns.get(n)] : API_RANK[n]
        if (fr == null) return 0
        bump(fr || rankOf(t.slice(j + 1, k).split(',')[0], vars, fns) || 1)
        if (fr === 0 && /^__i(?:div|mod)$/.test(n)) ops++
        i = k + 1
        continue
      }
      const v = vars.get(n)
      if (!v || RANK[v.h] == null) return 0
      if (v.arr) {
        if (t[j] !== '[') return 0
        ops++ // elemento de vetor (fora dos limites dá 0, não "undefined")
        while (t[j] === '[') {
          let d = 0
          let k = j
          for (; k < t.length; k++) {
            if (t[k] === '[') d++
            else if (t[k] === ']' && --d === 0) break
          }
          j = k + 1
        }
      }
      bump(RANK[v.h])
      i = j
      continue
    }
    if (c === '(' || c === ')') {
      i++
      continue
    }
    if (t.startsWith('<<', i)) {
      ops++
      i += 2
      continue
    }
    if (/[-+*]/.test(c)) {
      if (t[i + 1] === c || t[i + 1] === '=') return 0 // ++ --
      ops++
      i++
      continue
    }
    if (c === '~') {
      i++
      continue
    }
    return 0
  }
  return ops ? rank : 0
}

// casts funcionais do C++: int(x), long(x), byte(x), char(x), float(x)… → ajudantes do motor
const FCAST = { int: '__wi', long: '__i32', byte: '__u8', short: '__i16', unsigned: '__wu', char: '__wc', float: '__f32', double: '__fd', uint8_t: '__u8', int8_t: '__i8', int16_t: '__i16', uint16_t: '__u16', int32_t: '__i32', uint32_t: '__u32', size_t: '__wu', bool: '!!', boolean: '!!' }
function funcCasts(s) {
  if (!/\b(?:int|long|byte|short|unsigned|char|float|double|u?int(?:8|16|32)_t|size_t|bool|boolean)\s*\(/.test(s)) return s
  return s.replace(/(?<![\w$.]|\b(?:unsigned|signed|long|short)\s+)\b(int|long|byte|short|unsigned|char|float|double|u?int(?:8|16|32)_t|size_t|bool|boolean)\s*\((?!\s*\*)/g, (all, t, off) => {
    // dentro de um literal de texto? (os literais "…" estão guardados à parte; 'x' não tem parênteses)
    const before = s.slice(Math.max(0, off - 30), off)
    if (/\b(?:operator)\s*$/.test(before)) return all
    return `${FCAST[t]}(`
  })
}
