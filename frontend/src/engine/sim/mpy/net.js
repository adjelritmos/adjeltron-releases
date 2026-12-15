// Sockets do MicroPython (socket, e por cima dele requests, umqtt, ntptime, asyncio, microdot…):
//   - MQTT (1883, 8883…): broker do adjeltron em localhost, ou o broker verdadeiro pela Internet;
//   - HTTP e HTTPS: o pedido que o programa escreve é feito com fetch(), como no HTTPClient do C++;
//   - outros portos TCP: ligação verdadeira, quando há servidor (backend, app desktop);
//   - servidores da placa (bind/listen): respondem ao botão "Abrir página da placa";
//   - UDP: NTP (porto 123) e trocas entre sockets da própria placa.
import { createConnection, mqttInfo, usesInternalBroker } from '../mqtt-server.js'
import { createParser, T } from '../mqtt-packet.js'
import { isStreamType, listen, localNet, openStream, unlisten } from '../gateway.js'
import { OsError } from './codec.js'
import * as i18n from '../../../../../shared/i18n.js'

const E = { BADF: 9, AGAIN: 11, INVAL: 22, ADDRINUSE: 98, CONNRESET: 104, NOTCONN: 107, TIMEDOUT: 110, REFUSED: 111, UNREACH: 113 }
const MQTT_PORTS = new Set([1883, 8883, 8884, 8084, 8083, 9001])
const MAX_BODY = 4 * 1024 * 1024
const HTTP_START = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) \S+ HTTP\/1\.[01]\r?\n/
const enc = new TextEncoder()
const latin = (b) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return s
}
const concat = (list) => {
  const out = new Uint8Array(list.reduce((a, b) => a + b.length, 0))
  let p = 0
  for (const b of list) {
    out.set(b, p)
    p += b.length
  }
  return out
}
const isIp = (h) => /^\d+\.\d+\.\d+\.\d+$/.test(h)
const headEnd = (b) => {
  for (let i = 0; i + 3 < b.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i + 4
  for (let i = 0; i + 1 < b.length; i++) if (b[i] === 10 && b[i + 1] === 10) return i + 2
  return -1
}
// cabeçalho HTTP → { first, headers (minúsculas), body, raw: nomes originais }
function parseHead(bytes) {
  const at = headEnd(bytes)
  if (at < 0) return null
  const lines = latin(bytes.subarray(0, at)).split(/\r?\n/)
  const headers = {}
  for (const l of lines.slice(1)) {
    const i = l.indexOf(':')
    if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim()
  }
  return { first: lines[0], headers, body: bytes.subarray(at) }
}
// corpo em "chunked" → bytes, ou null se ainda não acabou
function dechunk(b) {
  const out = []
  let p = 0
  for (;;) {
    let e = p
    while (e < b.length && b[e] !== 10) e++
    if (e >= b.length) return null
    const n = parseInt(latin(b.subarray(p, e)), 16)
    if (!Number.isFinite(n)) return concat(out)
    p = e + 1
    if (n === 0) return concat(out)
    if (p + n > b.length) return null
    out.push(b.subarray(p, p + n))
    p += n + 2
  }
}

export function createSockets({ host, vm, now }) {
  const { env } = host
  let socks = new Map()
  let nextId = 1
  let names = new Map() // IP fictício -> nome
  let nextIp = 1
  const net = () => env.net || localNet()
  const wifi = () => env.api.WiFi
  // (sem contar tempo do programa: WiFi.status() lê o relógio das bibliotecas)
  const staUp = () => {
    env.rt.t = now()
    return !!wifi()?.isConnected()
  }
  const apUp = () => !!wifi()?.softAPSSID()
  const myIp = () => (staUp() ? wifi().localIP().toString() : apUp() ? '192.168.4.1' : '0.0.0.0')
  const isMe = (h) => h === '127.0.0.1' || h === 'localhost' || h === '192.168.4.42' || h === myIp() || (apUp() && h === '192.168.4.1')
  const get = (id) => {
    const s = socks.get(id)
    if (!s) throw new OsError(E.BADF)
    return s
  }
  const make = (type) => {
    const s = { id: nextId++, type, rx: [], eof: false, open: false, err: 0, tls: false, gen: socks }
    socks.set(s.id, s)
    return s
  }
  const feed = (s, bytes, peer) => {
    if (s.gen !== socks || !bytes.length) return
    if (s.type === 2) s.rx.push({ bytes, peer })
    else s.rx.push(bytes)
    vm.wake()
  }
  const finish = (s, err = 0) => {
    if (s.gen !== socks) return
    s.eof = true
    s.err ||= err
    vm.wake()
  }
  // resposta ao fim de `us` µs da simulação
  const after = (us, v) => ({ then: (ok) => vm.at(now() + us, () => ok(typeof v === 'function' ? v() : v)) })

  // ---------- MQTT ----------
  function mqtt(s, remote) {
    // o painel MQTT segue o broker e os tópicos do programa: lê-se o que a placa envia
    const parser = createParser(4)
    const topics = new Set()
    const info = { owner: s, topics, host: s.host, port: s.port, remote, clientId: '', connected: false, auth: {} }
    s.spy = (b) => {
      try {
        for (const pk of parser.push(b)) {
          if (pk.type === T.CONNECT) {
            Object.assign(info, { clientId: pk.clientId, connected: true, auth: { username: pk.username, password: pk.password, tls: s.tls, insecure: false } })
            if (env.net) env.net.mqtt = info
          }
          if (pk.type === T.PUBLISH) topics.add(pk.topic)
          if (pk.type === T.SUBSCRIBE) for (const f of pk.filters || pk.topics || []) topics.add(f.filter ?? f.topic ?? f)
        }
      } catch {
        s.spy = null
      }
    }
    s.onClose = () => (info.connected = false)
  }
  function localBroker(s) {
    const c = createConnection({ kind: 'sketch', remote: 'placa', write: (b) => vm.at(now() + 4000, () => feed(s, new Uint8Array(b))), end: () => vm.at(now() + 4000, () => finish(s)) })
    s.send = (b) => c.data(Buffer.from(b))
    s.end = () => c.closed()
    s.open = true
    host.warnOnce('mqttlocal', i18n.m(`MQTT: "${s.host}" é o broker do adjeltron${mqttInfo.tcpPort ? ` — o Node-RED, MQTT Explorer… ligam-se a mqtt://localhost:${mqttInfo.tcpPort}` : ' dentro deste browser: os programas de fora não o veem. Para trocar dados com o exterior use um broker verdadeiro, ex.: broker.hivemq.com'}.`, `MQTT: "${s.host}" is the adjeltron broker${mqttInfo.tcpPort ? ` — Node-RED, MQTT Explorer… connect to mqtt://localhost:${mqttInfo.tcpPort}` : ' inside this browser: outside programs cannot see it. To exchange data with the outside, use a real broker, e.g. broker.hivemq.com'}.`), 'info')
  }

  // ---------- TCP verdadeiro ----------
  const connector = (isMqtt) => (typeof Bun !== 'undefined' && Bun.connect ? (o) => Bun.connect(o) : isMqtt ? globalThis.__ADJ_WS_CONNECT__ : null)
  async function realTcp(s, isMqtt) {
    const connect = connector(isMqtt)
    const raw = await connect({
      hostname: s.host,
      port: s.port,
      tls: s.tls || s.port === 8883 ? { serverName: s.host } : undefined,
      socket: {
        data: (_s, b) => feed(s, Uint8Array.from(b)),
        close: () => finish(s),
        error: () => finish(s, E.CONNRESET),
      },
    })
    if (s.gen !== socks || s.closed) return raw.end()
    s.send = (b) => raw.write(Buffer.from(b))
    s.end = () => raw.end()
    s.open = true
    vm.wake()
  }

  // ---------- HTTP(S) com fetch() ----------
  function httpWrite(s, bytes) {
    s.req = s.req ? concat([s.req, bytes]) : bytes
    const h = parseHead(s.req)
    if (!h) return
    if (!HTTP_START.test(`${h.first}\n`)) return
    const len = +h.headers['content-length'] || 0
    let body = h.body
    if (/chunked/i.test(h.headers['transfer-encoding'] || '')) {
      body = dechunk(body)
      if (!body) return
    } else if (body.length < len) return
    s.req = null
    const [method, path] = h.first.split(' ')
    const name = isIp(s.host) && h.headers.host ? h.headers.host.replace(/:\d+$/, '') : s.host
    const secure = s.tls || s.port === 443
    const port = s.port === (secure ? 443 : 80) ? '' : `:${s.port}`
    const url = /^https?:/i.test(path) ? path : `${secure ? 'https' : 'http'}://${name}${port}${path}`
    const headers = { ...h.headers }
    for (const k of ['host', 'connection', 'content-length', 'transfer-encoding', 'accept-encoding']) delete headers[k]
    const init = { method, headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) }
    if (body.length && method !== 'GET' && method !== 'HEAD') init.body = body
    const run = async () => {
      let res = await fetch(url, init)
      if (res.type === 'opaqueredirect') res = await fetch(url, { ...init, redirect: 'follow' })
      const data = new Uint8Array(await res.arrayBuffer()).subarray(0, MAX_BODY)
      const head = [`HTTP/1.1 ${res.status} ${res.statusText || 'OK'}`]
      res.headers.forEach((v, k) => /^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k) || head.push(`${k}: ${v}`))
      head.push(`Content-Length: ${data.length}`, 'Connection: close', '', '')
      feed(s, enc.encode(head.join('\r\n')))
      if (method !== 'HEAD') feed(s, data)
      finish(s)
    }
    run().catch((e) => {
      host.warnOnce(`httpfail:${url}`, i18n.m(`${method} ${url}: falhou (${e.message || 'sem ligação'}) — o simulador precisa de acesso à Internet.`, `${method} ${url}: failed (${e.message || 'no connection'}) — the simulator needs Internet access.`), 'info')
      finish(s, E.CONNRESET)
    })
  }

  // ---------- servidor da placa ----------
  function serve(s) {
    s.queue = []
    const n = net()
    const srv = {
      owner: s,
      port: s.port,
      reachable: () => staUp() || apUp(),
      enqueue: (r) => {
        if (s.queue.length >= 16) return r.resolve({ status: 503, type: 'text/plain', body: 'fila cheia' })
        s.queue.push(fromBrowser(s, r))
        vm.wake()
      },
      close: () => shut(s),
    }
    s.srv = srv
    listen(n, srv)
    const pico = env.board.family === 'pico'
    if (staUp() || apUp()) host.warnOnce('webok', i18n.m(`Servidor web ${pico ? 'da Pico W' : 'da placa'} ativo no porto ${s.port} — use o botão "Abrir página da placa" (globo, acima do Monitor Série) para o ver no browser.`, `${pico ? 'Pico W' : 'Board'} web server running on port ${s.port} — use the "Open board page" button (globe, above the Serial Monitor) to view it in the browser.`), 'info')
    else host.warnOnce('webnowifi', i18n.m('O servidor arranca, mas só fica acessível depois de o Wi-Fi ligar (ou com um ponto de acesso, network.AP_IF).', 'The server starts, but it is only reachable after Wi-Fi connects (or with an access point, network.AP_IF).'), 'info')
  }
  // pedido do browser → um cliente TCP com o pedido HTTP em bruto; o que o programa escreve volta
  // ao browser quando a resposta fica completa (ou aos bocados, em multipart e event-stream)
  function fromBrowser(srv, r) {
    const q = r.query.toString()
    const body = typeof r.body === 'string' ? enc.encode(r.body) : r.body || new Uint8Array(0)
    const head = [`${r.method} ${encodeURI(r.path)}${q ? `?${q}` : ''} HTTP/1.1`, `Host: ${myIp()}`, ...Object.entries(r.headers).filter(([k]) => !/^(host|content-length|connection|accept-encoding)$/.test(k)).map(([k, v]) => `${k}: ${v}`), 'Connection: close']
    if (body.length || r.method === 'POST' || r.method === 'PUT') head.push(`Content-Length: ${body.length}`)
    const c = make(1)
    c.open = true
    c.rx.push(concat([enc.encode(`${head.join('\r\n')}\r\n\r\n`), body]))
    c.peer = ['192.168.4.2', 50000 + (c.id % 10000)]
    let tx = []
    let size = 0
    let parsed = null
    let stream = null
    const reply = (bytes) => {
      if (!parsed) return r.resolve({ status: 200, type: 'text/html', body: bytes })
      const st = +parsed.first.split(' ')[1] || 200
      const { 'content-type': type = 'text/html', ...headers } = parsed.headers
      r.resolve({ status: st, type, headers, ...(stream ? { stream: stream.readable } : { body: bytes }) })
    }
    c.send = (b) => {
      if (c.replied) return
      if (stream) return stream.push(b)
      tx.push(b)
      size += b.length
      if (!parsed) {
        const all = concat(tx)
        tx = [all]
        if (!/^HTTP\/1/.test(latin(all.subarray(0, 8)))) return
        parsed = parseHead(all)
        if (!parsed) return
        tx = [parsed.body]
        size = parsed.body.length
        if (isStreamType(parsed.headers['content-type'])) {
          stream = openStream(() => finish(c, E.CONNRESET))
          reply()
          if (parsed.body.length) stream.push(parsed.body)
          return
        }
      }
      const len = parsed.headers['content-length']
      if (len != null && size >= +len) {
        c.replied = true
        reply(concat(tx).subarray(0, +len))
      } else if (/chunked/i.test(parsed.headers['transfer-encoding'] || '')) {
        const all = dechunk(concat(tx))
        if (all) (c.replied = true), reply(all)
      }
    }
    c.end = () => {
      if (stream) return stream.close()
      if (c.replied) return
      c.replied = true
      reply(concat(tx))
    }
    return c
  }
  function shut(s) {
    for (const c of s.queue?.splice(0) || []) c.end?.()
    if (s.srv) unlisten(net(), s.srv)
  }

  // ---------- chamadas do módulo socket ----------
  const ops = {
    socket: (type) => make(type).id,
    dns(name) {
      if (!name || name === '0.0.0.0') return '0.0.0.0'
      if (isIp(name)) return name
      if (name === 'localhost') return '127.0.0.1'
      if (!staUp()) {
        host.warnOnce('nowifi', i18n.m(`"${name}": a placa ainda não está ligada ao Wi-Fi (network.WLAN).`, `"${name}": the board is not connected to Wi-Fi yet (network.WLAN).`), 'info')
        return new OsError(env.board.family === 'pico' ? -2 : -202)
      }
      for (const [ip, n] of names) if (n === name) return ip
      const ip = `203.0.${113 + (nextIp >> 8)}.${nextIp++ & 255}`
      names.set(ip, name)
      return after(25_000, ip)
    },
    connect(id, h, port, opt) {
      const s = get(id)
      s.host = names.get(h) || (h === '127.0.0.1' ? 'localhost' : h)
      s.port = port
      s.peer = [h, port]
      if (s.type === 2) return null
      const wait = opt === true ? 0 : typeof opt === 'number' ? opt * 1000 : 20e6
      // a própria placa
      if (isMe(h) && [...socks.values()].some((o) => o.queue && o.port === port)) {
        const srv = [...socks.values()].find((o) => o.queue && o.port === port)
        const c = make(1)
        c.peer = ['127.0.0.1', 50000 + c.id]
        for (const [a, b] of [[s, c], [c, s]]) {
          a.open = true
          a.send = (x) => feed(b, x)
          a.end = () => finish(b)
        }
        srv.queue.push(c)
        vm.wake()
        return null
      }
      const isMqtt = MQTT_PORTS.has(port) || port === mqttInfo.tcpPort
      const local = isMqtt && usesInternalBroker(s.host, port)
      if (!staUp() && !(local && apUp())) {
        host.warnOnce('nowifi', i18n.m(`connect(${s.host}:${port}): a placa não está ligada ao Wi-Fi (network.WLAN).`, `connect(${s.host}:${port}): the board is not connected to Wi-Fi (network.WLAN).`), 'info')
        return new OsError(E.UNREACH)
      }
      if (local) {
        mqtt(s, false)
        const go = () => void localBroker(s)
        if (opt === true) return void vm.at(now() + 30_000, () => (go(), vm.wake()))
        return after(30_000, () => (go(), null))
      }
      const tcp = connector(isMqtt)
      // HTTP: só se liga quando se sabe o pedido inteiro
      if (!isMqtt && (port === 80 || port === 443 || !tcp || /^80\d\d$/.test(port))) {
        s.http = true
        const ok = () => ((s.open = true), vm.wake(), null)
        if (opt === true) return void vm.at(now() + 30_000, ok)
        return after(30_000, ok)
      }
      if (isMqtt) mqtt(s, true)
      if (!tcp) return new OsError(E.UNREACH)
      // (o TLS decide-se em wrap_socket, que vem depois do connect: espera-se por ele no 1.º envio)
      if (isMqtt && !s.tls && port !== 8883 && port !== 1883) {
        s.lazy = () => realTcp(s, true)
        s.open = true
        return after(30_000, null)
      }
      const job = realTcp(s, isMqtt).then(
        () => null,
        (e) => {
          host.warnOnce(`tcp:${s.host}:${port}`, i18n.m(`connect(${s.host}:${port}): ${e.message || 'falhou'}.`, `connect(${s.host}:${port}): ${e.message || 'failed'}.`), 'info')
          finish(s, E.REFUSED)
          return new OsError(E.REFUSED)
        },
      )
      if (opt === true) return null
      return {
        then(ok) {
          let done = false
          const once = (v) => done || ((done = true), ok(v))
          job.then(once)
          vm.at(now() + wait, () => once(new OsError(E.TIMEDOUT)))
        },
      }
    },
    tls(id, name) {
      const s = get(id)
      s.tls = true
      if (name) s.host = name
      return null
    },
    bind(id, h, port) {
      const s = get(id)
      for (const o of socks.values()) if (o !== s && o.bound === port && o.type === s.type) throw new OsError(E.ADDRINUSE)
      s.port = s.bound = port
      return null
    },
    listen(id) {
      serve(get(id))
      return null
    },
    accept(id) {
      const s = get(id)
      const c = s.queue?.shift()
      if (!c) throw new OsError(E.AGAIN)
      return [c.id, ...c.peer]
    },
    sendto(id, data, h, port) {
      const s = get(id)
      const bytes = typeof data === 'string' ? enc.encode(data) : data
      s.bound ||= 49152 + s.id
      if (port === 123 && staUp()) {
        // servidor de horas: responde com a hora do computador
        const p = new Uint8Array(48)
        const v = new DataView(p.buffer)
        const sec = (t) => Math.floor(t / 1000) + 2208988800
        p.set([0x24, 1, 4, 0xec])
        for (const at of [16, 24, 32, 40]) {
          v.setUint32(at, sec(Date.now()) >>> 0)
          v.setUint32(at + 4, ((Date.now() % 1000) / 1000) * 2 ** 32)
        }
        vm.at(now() + 35_000, () => feed(s, p, [h, port]))
      } else
        for (const o of socks.values())
          if (o.type === 2 && o.bound === port && (isMe(h) || /\.255$/.test(h) || /^(22[4-9]|23\d)\./.test(h))) vm.at(now() + 1000, () => feed(o, Uint8Array.from(bytes), [myIp(), s.bound]))
      return bytes.length
    },
    peer(id) {
      const s = get(id)
      return s.last || s.peer || ['0.0.0.0', 0]
    },
    close(id) {
      const s = socks.get(id)
      if (!s) return null
      s.closed = true
      if (s.queue) shut(s)
      s.onClose?.()
      s.end?.()
      socks.delete(id)
      return null
    },
  }

  return {
    ops,
    myIp,
    staUp,
    reset() {
      const old = [...socks.values()]
      socks = new Map()
      for (const s of old) {
        try {
          s.closed = true
          if (s.queue) {
            for (const c of s.queue) c.end?.()
            if (s.srv) unlisten(net(), s.srv)
          }
          s.onClose?.()
          s.end?.()
        } catch {}
      }
      names = new Map()
    },
    poll(id) {
      const s = socks.get(id)
      if (!s) return 4
      if (s.queue) return s.queue.length ? 1 : 0
      const rd = s.rx.length || s.eof ? 1 : 0
      return rd | (s.type === 2 || (s.open && !s.eof) ? 2 : 0) | (s.eof && !s.rx.length ? 4 : 0)
    },
    read(id, buf) {
      const s = socks.get(id)
      if (!s) return -E.BADF
      if (s.type === 2) {
        const m = s.rx.shift()
        if (!m) return -E.AGAIN
        s.last = m.peer
        const n = Math.min(buf.length, m.bytes.length)
        buf.set(m.bytes.subarray(0, n))
        return n
      }
      let n = 0
      while (n < buf.length && s.rx.length) {
        const c = s.rx[0]
        const k = Math.min(buf.length - n, c.length)
        buf.set(c.subarray(0, k), n)
        n += k
        if (k === c.length) s.rx.shift()
        else s.rx[0] = c.subarray(k)
      }
      if (n) return n
      return s.err ? -s.err : s.eof ? 0 : -E.AGAIN
    },
    write(id, bytes) {
      const s = socks.get(id)
      if (!s) return -E.BADF
      if (s.type === 2) return s.peer ? ops.sendto(id, bytes, ...s.peer) : -E.NOTCONN
      if (s.eof && !s.http) return -E.CONNRESET
      if (!s.open) return -E.NOTCONN
      s.spy?.(bytes)
      if (s.lazy) {
        const go = s.lazy
        s.lazy = null
        const early = [bytes]
        s.send = (b) => early.push(b)
        go().then(() => early.forEach((b) => s.send(b)), () => finish(s, E.REFUSED))
      } else if (s.http) httpWrite(s, bytes)
      else s.send?.(bytes)
      return bytes.length
    },
    get serving() {
      return [...socks.values()].some((s) => s.queue)
    },
  }
}
