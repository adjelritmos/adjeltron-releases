#!/usr/bin/env node
// Gera shared/colliders-auto.js: colisores justos (poucas caixas e cilindros) tirados do modelo 3D das
// peças cujo colisor declarado não bate certo com ele — o que se pousasse em cima ficava a flutuar (caixa
// mais alta do que a peça) ou entrava na peça. Algoritmo em src/dev/colliderBake.js. Não mexe nas peças
// com colisores em função da configuração, rodas, garras, veículos… (SKIP em src/dev/ColliderAudit.jsx).
// Correr depois de criar ou mudar o modelo de uma peça, com o Vite em modo dev:
//   node scripts/collider-bake.mjs [--url=http://localhost:5198] [--dry]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const URL0 = (arg('url') || 'http://localhost:5173').replace(/\/$/, '')
const CHROME = process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'adjeltron-audit-'))
const port = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${TMP}`, '--use-angle=metal', '--window-size=800,600', 'about:blank'], { stdio: 'ignore' })
process.on('exit', () => chrome.kill())
let t
for (let i = 0; i < 80 && !t; i++) {
  try {
    t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page')
  } catch {
    await wait(250)
  }
}
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const pend = {}
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (pend[m.id]) (pend[m.id](m.result ?? { error: m.error }), delete pend[m.id])
}
const send = (method, params = {}) => new Promise((r) => ((pend[++id] = r), ws.send(JSON.stringify({ id, method, params }))))
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
await send('Page.enable')
await send('Page.navigate', { url: `${URL0}/collider-audit.html?${process.argv.includes('--float') ? 'float' : 'bake'}=1${arg('types') ? `&types=${arg('types')}` : ''}` })
let title = ''
for (let i = 0; i < 2400 && title !== 'pronto'; i++) {
  await wait(250)
  title = await ev('document.title')
  if (i % 8 === 0) process.stdout.write(`\r${title}   `)
}
if (title !== 'pronto') throw new Error('a geração não acabou: ' + title)
const res = await ev('window.__bake')
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(res, null, 1))
if (arg('types') && !process.argv.includes('--dry')) throw new Error('--types só com --dry (o ficheiro gerado tem de ter todas)')
// --float: procura defeitos do modelo em vez de gerar (pedaços a flutuar, pinos sem nada por perto)
if (process.argv.includes('--float')) {
  for (const r of res) {
    const f = (a) => a.map((v) => v.toFixed(2)).join(' ')
    for (const p of r.parts || []) console.log(`${r.type}: pedaço solto a ${p.gap.toFixed(2)} cm do resto, de [${f(p.lo)}] a [${f(p.hi)}] (${p.n} de ${p.main})`)
    if (r.pins?.length) console.log(`${r.type}: pinos longe do modelo: ${r.pins.map(([i, d]) => `${i} ${d.toFixed(2)}`).join(', ')}`)
  }
  process.exit(0)
}
const OUT = new URL('../../shared/colliders-auto.js', import.meta.url)
const auto = {}
const by = new Map()
for (const r of res) (by.get(r.type) || by.set(r.type, []).get(r.type)).push(r)
const far = (a, b, t = 0.06) => a.some((v, i) => Math.abs(v - b[i]) > t)
for (const [type, rs] of [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const base = rs.find((r) => !r.v)
  if (!base || base.error || !base.list.length) {
    if (base?.error) console.log(`✖ ${type}: ${base.error}`)
    continue
  }
  const bad = (e) => e.over + e.under
  if (bad(base.old) < 0.1) continue
  if (bad(base.neu) > 0.75 * bad(base.old)) {
    console.log(`– ${type}: não melhora (${(bad(base.old) * 100).toFixed(0)}% → ${(bad(base.neu) * 100).toFixed(0)}%)`)
    continue
  }
  const diff = rs.filter((r) => r.v && !r.error && r.list.length && (far(r.lo, base.lo) || far(r.hi, base.hi)))
  if (diff.some((r) => r.v[2])) {
    console.log(`– ${type}: a forma muda com ${diff.find((r) => r.v[2]).v[0]} (intervalo): fica o colisor declarado`)
    continue
  }
  const v = {}
  for (const r of diff) (v[r.v[0]] ||= {})[r.v[1]] = r.list
  auto[type] = { b: base.list, ...(Object.keys(v).length ? { v } : {}) }
  console.log(`✔ ${type}: erro ${(base.old.over * 100).toFixed(0)}% a mais + ${(base.old.under * 100).toFixed(0)}% a menos → ${(base.neu.over * 100).toFixed(0)}% + ${(base.neu.under * 100).toFixed(0)}% (${base.nOld} → ${base.list.length} formas${diff.length ? `, ${diff.length} variantes` : ''})`)
}
if (!process.argv.includes('--dry')) fs.writeFileSync(OUT, `// GERADO por frontend/scripts/collider-bake.mjs — não editar à mão. Colisores tirados do modelo 3D:
// tipo: { b: [formas], v: { campo: { opção: [formas] } } }; forma = [x, y, z, sx, sy, sz] (caixa) ou
// [x, y, z, raio, altura, eixo] (cilindro), cm, no referencial da peça (ver rawColliders).
export default {
${Object.entries(auto).map(([t, a]) => `  ${t}: ${JSON.stringify(a)},`).join('\n')}
}
`)
console.log(`${Object.keys(auto).length} peças com colisores gerados de ${by.size} examinadas`)
process.exit(0)
