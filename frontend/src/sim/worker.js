// Web Worker do simulador: o motor (src/engine/sim/session.js) corre aqui, no browser, sem
// servidor. Fala com simControl.js por postMessage (as mesmas mensagens que antes iam pelo
// WebSocket). No site só a compilação sai do browser (POST /api/compile); na app desktop o
// worker liga-se também ao servidor Rust do Tauri (desktop/net.js: compilação clang++/arduino-cli,
// broker MQTT na rede, TCP, HTTP e a página do WebServer do ESP32).
import './polyfills.js'
import { createSession } from '@engine/sim/session.js'
import { handleGateway, isStreamType } from '@engine/sim/gateway.js'
import { initDesktopNet } from './desktop/net.js'
import { wsConnect } from './wsTransport.js'
import { setSharedLang } from '@shared/i18n.js'

// idioma das mensagens do motor/catálogo (enviado por simControl.js)
// O idioma muda logo (as mensagens m(pt, en) ficam certas desde a 1.ª mensagem, mesmo que o
// 'start' chegue antes de os textos do catálogo carregarem); os overlays em inglês aplicam-se
// sozinhos ao registar-se, porque o idioma já é 'en'.
function setLang(lang) {
  setSharedLang(lang)
  if (lang === 'en') Promise.all([import('@shared/i18n/en/index.js'), import('@engine/i18n/en.js')]).catch(() => {})
}

const session = createSession((msg) => self.postMessage(msg))

// MicroPython: MQTT a brokers verdadeiros por WebSocket, quando não há servidor (mpy/net.js)
globalThis.__ADJ_WS_CONNECT__ = wsConnect

// respostas contínuas em curso (vídeo da ESP32-CAM, text/event-stream): reqId -> leitor
const streams = new Map()
const cancelGateway = (reqId) => streams.get(reqId)?.cancel().catch(() => {})

// pedido para a página do WebServer do ESP32 (site: service worker /gw-sw.js; desktop: servidor Rust).
// Resposta: gw-res { status, headers, body (Uint8Array) }; as contínuas trazem stream: true e seguem-se
// gw-chunk { body } e gw-end, até o browser fechar a página (gw-cancel)
async function gateway({ reqId, url, method, headers, body }, reply) {
  try {
    const req = new Request(url, { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body })
    const res = await handleGateway(req, new URL(url))
    if (!res) return reply({ type: 'gw-res', reqId, status: 404, headers: { 'content-type': 'text/plain' }, body: 'rota desconhecida' })
    const h = {}
    res.headers.forEach((v, k) => (h[k] = v))
    if (!isStreamType(h['content-type'])) return reply({ type: 'gw-res', reqId, status: res.status, headers: h, body: new Uint8Array(await res.arrayBuffer()) })
    const rd = res.body.getReader()
    streams.set(reqId, rd)
    reply({ type: 'gw-res', reqId, status: res.status, headers: h, stream: true })
    for (;;) {
      const { done, value } = await rd.read()
      if (done) break
      reply({ type: 'gw-chunk', reqId, body: value })
    }
    streams.delete(reqId)
    reply({ type: 'gw-end', reqId })
  } catch (e) {
    streams.delete(reqId)
    reply({ type: 'gw-res', reqId, status: 500, headers: { 'content-type': 'text/plain' }, body: e.message })
  }
}

self.onmessage = (e) => {
  const msg = e.data
  if (msg?.type === 'lang') return void setLang(msg.lang)
  if (msg?.type === 'desktop') return void initDesktopNet(msg.api, gateway, cancelGateway)
  if (msg?.type === 'gw') return void gateway(msg, (r) => self.postMessage(r))
  if (msg?.type === 'gw-cancel') return void cancelGateway(msg.reqId)
  session.message(msg).catch((err) => self.postMessage({ type: 'error', msg: err.message }))
}
