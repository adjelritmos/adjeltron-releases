#!/usr/bin/env node
// Auditoria dos colisores de todas as peças (modelo 3D desenhado × partBoxes), ver src/dev/ColliderAudit.jsx.
// Precisa do Vite em modo dev:
//   bun run dev                                   (noutro terminal; ou --url=http://localhost:5199)
//   node scripts/collider-audit.mjs               relatório das peças com problemas
//   node scripts/collider-audit.mjs --types=led,hcsr04 --all   todas as linhas destas peças
//   node scripts/collider-audit.mjs --json=saida.json          resultado completo em JSON
//   --tol=0.3   sobra/fora máxima aceite (cm, por omissão 0,3)   --fill=0.35  fração cheia mínima
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const URL0 = (arg('url') || 'http://localhost:5173').replace(/\/$/, '')
const TOL = +(arg('tol') || 0.3)
const FILL = +(arg('fill') || 0.35)
const ALL = process.argv.includes('--all')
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
const qs = new URLSearchParams()
if (arg('types')) qs.set('types', arg('types'))
if (arg('cfg')) qs.set('cfg', arg('cfg'))
await send('Page.navigate', { url: `${URL0}/collider-audit.html?${qs}` })
let ok = false
for (let i = 0; i < 600 && !ok; i++) {
  await wait(250)
  ok = (await ev('document.title')) === 'pronto'
}
if (!ok) throw new Error('a página de auditoria não ficou pronta (o Vite está a correr?)')
const res = await ev('window.__audit')
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(res, null, 1))
const F = ['-x', '+x', '-y', '+y', '-z', '+z']
const fmt = (a) => a.map((v, i) => (Math.abs(v) > TOL ? `${F[i]} ${v.toFixed(2)}` : null)).filter(Boolean).join(', ')
let bad = 0
for (const r of res) {
  if (r.error) {
    console.log(`✖ ${r.type}: ERRO ${r.error}`)
    continue
  }
  if (r.empty) continue
  const issues = []
  if (!r.colliders.length) issues.push('sem colisor')
  r.colliders.forEach((c, k) => {
    if (!c.gap) return issues.push(`colisor ${k} vazio (sem geometria dentro)`)
    const g = fmt(c.gap.map((v) => Math.max(0, v)))
    if (g) issues.push(`colisor ${k} sobra ${g}`)
    if (c.fill < FILL && !c.ball) issues.push(`colisor ${k} só ${(c.fill * 100).toFixed(0)}% cheio`)
  })
  if (r.outside) {
    const o = fmt(r.outside.map((v) => Math.max(0, v)))
    if (o) issues.push(`peça fora dos colisores ${o}`)
  }
  if (issues.length || ALL) {
    bad += issues.length ? 1 : 0
    console.log(`${issues.length ? '⚠' : '✔'} ${r.type} (${r.name})${r.hasCollider ? '' : ' [colisor = size]'}${r.colliderFn ? ' [f(config)]' : ''}: ${issues.join('; ') || 'ok'}`)
    if (ALL) console.log(`    malha ${JSON.stringify(r.mesh)}\n    colisores ${JSON.stringify(r.colliders.map((c) => ({ lo: c.lo, hi: c.hi, fill: c.fill })))}`)
  }
}
console.log(`\n${res.length} peças, ${bad} com problemas (tolerância ${TOL} cm, cheio ≥ ${FILL * 100}%)`)
process.exit(0)
