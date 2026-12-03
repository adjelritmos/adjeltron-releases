// MQTT por WebSocket direto do browser, para quando não há servidor que abra TCP. Imita o pouco
// do Bun.connect que o mqtt-client.js usa, por isso o protocolo MQTT é exatamente o mesmo.
// Os brokers têm o WebSocket noutra porta que não a 1883: conhecidos vêm da tabela; para os
// outros tentam-se as portas habituais ao mesmo tempo e fica a primeira que responder.
import { m as tr } from '@shared/i18n.js'

const KNOWN = [
  [/^(broker\.hivemq\.com|broker\.mqtt-dashboard\.com)$/, 'wss://broker.hivemq.com:8884/mqtt'], // o mesmo broker (o certificado só tem o 1.º nome)
  [/\.hivemq\.cloud$/, 'wss://$:8884/mqtt'],
  [/(^broker|\.emqxsl)\.emqx\.io$|\.emqxsl\.(com|cn)$|\.emqxcloud\.(com|cn)$/, 'wss://$:8084/mqtt'],
  [/^test\.mosquitto\.org$/, 'wss://$:8081/mqtt'],
  [/^(mqtt\.eclipseprojects\.io|io\.adafruit\.com|mqtt\.flespi\.io|mqtt3\.thingspeak\.com)$|\.shiftr\.io$/, 'wss://$:443/mqtt'],
]
const TLS_PORTS = new Set([443, 8081, 8084, 8883, 8884])
const TCP_PORTS = new Set([1883, 8883]) // MQTT sobre TCP: aqui nunca há WebSocket
const isLoopback = (h) => /^(localhost|127\.[\d.]+|::1)$/i.test(h)
const isIp = (h) => /^[\d.]+$/.test(h) || h.includes(':')

export function wsUrls(host, port, tls = false, pageHttps = globalThis.location?.protocol === 'https:') {
  const h = String(host).trim().toLowerCase().replace(/^wss?:\/\//, '').replace(/^\[|\]$|\/.*$/g, '')
  const at = h.includes(':') ? `[${h}]` : h
  for (const [re, url] of KNOWN) if (re.test(h)) return [url.replace('$', at)]
  const out = []
  if (!TCP_PORTS.has(port)) {
    if (tls || TLS_PORTS.has(port)) out.push(`wss://${at}:${port}/mqtt`)
    if (!tls) out.push(`ws://${at}:${port}/mqtt`)
  } else {
    if (!isIp(h) && !isLoopback(h)) for (const p of [8884, 8084, 8081, 443]) out.push(`wss://${at}:${p}/mqtt`)
    if (!tls) for (const p of [9001, 8083, 8000, 8080]) out.push(`ws://${at}:${p}/mqtt`)
  }
  // uma página https só pode abrir ws:// para o próprio computador
  return out.filter((u) => u.startsWith('wss:') || !pageHttps || isLoopback(h))
}

export function wsConnect({ hostname, port, tls, socket: handlers }) {
  const urls = wsUrls(hostname, Number(port) || 1883, !!tls)
  return new Promise((resolve, reject) => {
    const fail = () =>
      reject(
        new Error(
          urls.length
            ? tr(`o broker não respondeu por WebSocket (tentado: ${urls.join(', ')})`, `the broker did not answer over WebSocket (tried: ${urls.join(', ')})`)
            : tr('uma página https não pode ligar-se a um broker da rede local sem TLS', 'an https page cannot connect to a local-network broker without TLS'),
        ),
      )
    if (!urls.length) return fail()
    let left = urls.length
    let winner = null
    const all = []
    const giveUp = setTimeout(() => {
      if (winner) return
      for (const w of all) w.close()
      fail()
    }, 8000)
    const lost = () => {
      if (--left === 0 && !winner) {
        clearTimeout(giveUp)
        fail()
      }
    }
    for (const url of urls) {
      let ws
      try {
        ws = new WebSocket(url, ['mqtt'])
      } catch {
        queueMicrotask(lost)
        continue
      }
      all.push(ws)
      ws.binaryType = 'arraybuffer'
      const sock = {
        remoteAddress: url,
        write(buf) {
          if (ws.readyState === 1) ws.send(buf)
          return buf.length
        },
        end: () => ws.close(),
      }
      ws.onopen = () => {
        if (winner) return ws.close()
        winner = ws
        clearTimeout(giveUp)
        for (const w of all) if (w !== ws) w.close()
        handlers.open?.(sock)
        resolve(sock)
      }
      ws.onmessage = (e) => winner === ws && handlers.data?.(sock, Buffer.from(e.data))
      ws.onclose = () => (winner === ws ? handlers.close?.(sock) : lost())
    }
  })
}
