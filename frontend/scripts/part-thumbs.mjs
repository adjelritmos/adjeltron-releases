#!/usr/bin/env node
// Miniaturas das peças já prontas para o site e a app desktop (public/thumbs), para quem visita não
// ter de desenhar as ~360 peças em 3D no próprio browser (era o que tornava lentos a paleta, o
// /componentes e as peças no circuito 2D na primeira visita):
//   public/thumbs/<tipo>.iso.webp     256×256, vista isométrica (paleta, /componentes)
//   public/thumbs/<tipo>.plan.webp    vista do editor 2D (à escala, 3× de nitidez)
//   src/components/three/thumbs-manifest.json   { tipo: [versão, temImagem2D] }
// A versão de cada peça vem dos ficheiros-fonte (scripts/thumb-versions.mjs): depois de mudar ou
// criar uma peça, voltar a correr isto (só redesenha as que mudaram). As que ficarem por gerar são
// desenhadas no browser, como antes, por isso nada parte — só fica mais lento.
//
// Precisa do Vite em modo dev (usa window.__store) e do cwebp (brew install webp):
//   bun run dev                              (noutro terminal; ou --url=http://localhost:5199)
//   node scripts/part-thumbs.mjs             só as desatualizadas ou em falta
//   node scripts/part-thumbs.mjs --force     todas de novo
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { thumbVersions, readManifest, THUMBS_DIR, MANIFEST } from './thumb-versions.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1]
const URL0 = (arg('url') || 'http://localhost:5173').replace(/\/$/, '')
const FORCE = process.argv.includes('--force')
// Chrome instalado, ou o Chromium do Playwright (~/Library/Caches/ms-playwright), ou CHROME=…
const pwChromium = () => {
  const base = path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright')
  const d = fs.existsSync(base) ? fs.readdirSync(base).filter((x) => /^chromium-\d+$/.test(x)).sort().pop() : null
  const bin = d && path.join(base, d, process.platform === 'darwin' ? 'chrome-mac/Chromium.app/Contents/MacOS/Chromium' : 'chrome-linux/chrome')
  return bin && fs.existsSync(bin) ? bin : null
}
const SYS_CHROME = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome'
const CHROME = process.env.CHROME || (fs.existsSync(SYS_CHROME) ? SYS_CHROME : pwChromium() || SYS_CHROME)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

execFileSync('cwebp', ['-version'], { stdio: 'ignore' }) // falha cedo se faltar
fs.mkdirSync(THUMBS_DIR, { recursive: true })
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'adjeltron-thumbs-'))

const { PER_TYPE } = await thumbVersions()
const man = readManifest()
const exists = (t) => fs.existsSync(path.join(THUMBS_DIR, `${t}.iso.webp`))
const todo = Object.keys(PER_TYPE).filter((t) => FORCE || man[t]?.[0] !== PER_TYPE[t] || !exists(t))
console.log(`${Object.keys(PER_TYPE).length} peças, ${todo.length} por desenhar → ${path.relative(ROOT, THUMBS_DIR)}`)

// apaga as de peças que já não existem
for (const t of Object.keys(man)) if (!PER_TYPE[t]) delete man[t]
for (const f of fs.readdirSync(THUMBS_DIR)) if (!PER_TYPE[f.split('.')[0]]) fs.rmSync(path.join(THUMBS_DIR, f))

if (todo.length) {
  const port = 9300 + Math.floor(Math.random() * 500)
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(TMP, 'profile')}`, '--use-angle=metal', '--hide-scrollbars', '--window-size=1200,800', 'about:blank'], { stdio: 'ignore' })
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
    if (pend[m.id]) {
      pend[m.id](m.result ?? { error: m.error })
      delete pend[m.id]
    }
  }
  const send = (method, params = {}) => new Promise((r) => ((pend[++id] = r), ws.send(JSON.stringify({ id, method, params }))))
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
  await send('Page.enable')
  // ?thumbs=all: o Studio ignora as prontas e desenha todas (só em desenvolvimento)
  await send('Page.navigate', { url: `${URL0}/componentes?thumbs=all` })

  const want = JSON.stringify(todo)
  // desenhada = imagem data: nova; {} = a peça deu erro no estúdio (não fica à espera dela)
  const count = `(() => { const s = window.__store?.getState(); if (!s) return -1; return ${want}.filter((k) => { const t = s.thumbs[k]; return t && (!t.iso || t.iso.startsWith('data:')) }).length })()`
  let n = -1
  let last = -1
  let still = 0
  const t0 = Date.now()
  for (;;) {
    await wait(1000)
    n = await ev(count)
    if (n === -1 && Date.now() - t0 > 60000) throw new Error(`a página não abriu em ${URL0} (o Vite está a correr em modo dev?)`)
    process.stdout.write(`\rdesenhadas ${Math.max(0, n)}/${todo.length}`.padEnd(40))
    if (n >= todo.length) break
    still = n === last ? still + 1 : 0
    last = n
    if (still > 60) break // parou (alguma peça com erro): guarda as que foram feitas
  }
  console.log()

  const failed = []
  let done = 0
  for (const type of todo) {
    const th = await ev(`(() => { const t = window.__store.getState().thumbs[${JSON.stringify(type)}]; return t && (t.iso || '').startsWith('data:') ? t : null })()`)
    if (!th?.iso) {
      failed.push(type)
      continue
    }
    for (const kind of ['iso', 'plan']) {
      const out = path.join(THUMBS_DIR, `${type}.${kind}.webp`)
      if (!th[kind]) {
        fs.rmSync(out, { force: true })
        continue
      }
      const png = path.join(TMP, `${type}.${kind}.png`)
      fs.writeFileSync(png, Buffer.from(th[kind].split(',')[1], 'base64'))
      // a do 2D leva os pinos e as letras da serigrafia: mais qualidade
      execFileSync('cwebp', ['-quiet', '-q', kind === 'plan' ? '88' : '82', '-alpha_q', '90', '-m', '6', png, '-o', out])
    }
    man[type] = [PER_TYPE[type], th.plan ? 1 : 0]
    done++
  }
  ws.close()
  chrome.kill()
  console.log(`feito: ${done}${failed.length ? ` · falharam (ficam a ser desenhadas no browser): ${failed.join(', ')}` : ''}`)
}

const sorted = Object.fromEntries(Object.keys(man).sort().map((k) => [k, man[k]]))
fs.writeFileSync(MANIFEST, JSON.stringify(sorted) + '\n')
const files = fs.readdirSync(THUMBS_DIR)
const size = (re) => files.filter((f) => re.test(f)).reduce((a, f) => a + fs.statSync(path.join(THUMBS_DIR, f)).size, 0) / 1024
console.log(`public/thumbs: ${files.length} imagens · paleta ${size(/\.iso\.webp$/).toFixed(0)} KB · 2D ${size(/\.plan\.webp$/).toFixed(0)} KB`)
// o Chromium ainda pode estar a fechar o perfil: a pasta temporária fica para o sistema limpar
try {
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
} catch {}
