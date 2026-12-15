// esp_http_server.h (ESP-IDF): o servidor HTTP dos exemplos da ESP32-CAM (CameraWebServer e
// derivados). Como no real, cada httpd_start() cria uma tarefa própria que atende um pedido de
// cada vez, ao mesmo tempo que o loop(); as páginas contínuas (multipart/x-mixed-replace) enviam
// cada bocado com httpd_resp_send_chunk(), que devolve ESP_FAIL quando o browser fecha a página.
import { callUser, sleepUs, wifiUp, netState, onDispose, cstr, outBytes, joinParts } from './_net.js'
import { setOut } from './_outParam.js'
import { isStreamType, listen, localNet, openStream, unlisten } from '../gateway.js'
import { encodeJpeg } from './_jpeg.js'
import * as i18n from '../../../../../shared/i18n.js'

const ESP_OK = 0
const ESP_FAIL = -1
const ESP_ERR_INVALID_ARG = 0x102
const ESP_ERR_NOT_FOUND = 0x105
const ESP_ERR_HTTPD_RESULT_TRUNC = 0xb006
const METHOD = { GET: 1, POST: 2, DELETE: 4, PUT: 8, PATCH: 16, HEAD: 32, OPTIONS: 64 } // os valores de WebServer.h
const ERR = [[500, 'Internal Server Error'], [501, 'Method Not Implemented'], [505, 'Version Not Supported'], [400, 'Bad Request'], [401, 'Unauthorized'], [403, 'Forbidden'], [404, 'Nothing matches the given URI'], [405, 'Method Not Allowed'], [408, 'Server closed this connection'], [411, 'Length Required'], [414, 'URI Too Long'], [431, 'Header Fields Too Long']]

class HttpdConfig {
  constructor() {
    Object.assign(this, { task_priority: 5, stack_size: 4096, core_id: 0x7fffffff, server_port: 80, ctrl_port: 32768, max_open_sockets: 7, max_uri_handlers: 8, max_resp_headers: 8, backlog_conn: 5, lru_purge_enable: false, recv_wait_timeout: 5, send_wait_timeout: 5, uri_match_fn: null })
  }
}
class HttpdUri {
  constructor() {
    Object.assign(this, { uri: '/', method: 1, handler: null, user_ctx: null })
  }
}
class HttpdReq {}

const wildcard = (pattern, uri) => {
  const p = cstr(pattern)
  const u = cstr(uri)
  if (p.endsWith('?*')) return u.startsWith(p.slice(0, -2))
  if (p.endsWith('*')) return u.startsWith(p.slice(0, -1))
  if (p.endsWith('?')) return u === p.slice(0, -1) || u === p.slice(0, -2)
  return p === u
}
// texto para um buffer do programa, com '\0' no fim
const put = (buf, text, cap) => {
  const n = Math.min(text.length, Math.max(0, (cap ?? buf.length) - 1))
  for (let i = 0; i < n; i++) buf[i] = text[i]
  buf[n] = 0
  return n === text.length
}

function httpd(env) {
  const servers = new Map() // handle -> servidor
  let next = 1
  const rt = env.rt

  function* task(s) {
    while (!s.stopped) {
      if (!s.queue.length) {
        yield* sleepUs(env, 1000)
        continue
      }
      const r = s.queue.shift()
      rt.t += 500
      const q = r.query.toString()
      const path = r.path
      const body = Buffer.from(r.body || '', 'utf8')
      const req = Object.assign(new HttpdReq(), { uri: q ? `${path}?${q}` : path, method: METHOD[r.method] || 1, content_len: body.length, user_ctx: null, handle: s.id, __r: { r, q, body, at: 0, type: 'text/html', status: 200, headers: {}, parts: [], done: false, stream: null } })
      const same = (u) => (s.cfg.uri_match_fn ? wildcard(u.uri, path) : cstr(u.uri) === path)
      const hit = s.uris.find((u) => same(u) && u.method === req.method)
      if (hit) {
        req.user_ctx = hit.user_ctx
        const e = yield* callUser(hit.handler, req)
        const c = req.__r
        // ESP_FAIL: o servidor fecha a ligação
        if (c.stream) c.stream.close()
        else if (!c.done) finish(req, e ? { status: 500, body: 'handler devolveu erro' } : null)
      } else error(req, s.uris.some(same) ? 7 : 6)
      rt.t += 100
    }
  }
  const finish = (req, o) => {
    const c = req.__r
    if (c.done) return
    c.done = true
    c.r.resolve({ status: o?.status ?? c.status, type: c.type, headers: c.headers, body: o?.body ?? joinParts(c.parts) })
  }
  const send = (req, data, len) => {
    const c = req.__r
    if (c.done) return ESP_FAIL
    if (data != null && len !== 0) {
      const b = outBytes(data, len > 0 ? len : undefined)
      c.parts.push(b)
      rt.t += 300 + b.length
    }
    finish(req)
    return ESP_OK
  }
  const chunk = (req, data, len) => {
    const c = req.__r
    if (c.done) return ESP_FAIL
    if (data == null || len === 0) {
      if (c.stream) c.stream.close()
      else finish(req)
      c.done = true
      return ESP_OK
    }
    const b = outBytes(data, len > 0 ? len : undefined)
    rt.t += 100 + b.length
    if (!c.stream && isStreamType(c.type)) {
      c.stream = openStream()
      onDispose(env, () => c.stream.close())
      c.r.resolve({ status: c.status, type: c.type, headers: c.headers, stream: c.stream.readable })
    }
    if (!c.stream) return c.parts.push(b), ESP_OK
    if (!c.stream.open) return ESP_FAIL
    c.stream.push(typeof b === 'string' ? Buffer.from(b, 'utf8') : b)
    return ESP_OK
  }
  const error = (req, code, msg) => {
    const [status, text] = ERR[code] || ERR[0]
    req.__r.type = 'text/html'
    finish(req, { status, body: msg == null ? text : cstr(msg) })
    return ESP_FAIL
  }

  return {
    HTTPD_DEFAULT_CONFIG: () => new HttpdConfig(),
    httpd_start(ref, cfg) {
      const id = next++
      const c = Object.assign(new HttpdConfig(), cfg?.v ?? cfg)
      const s = { id, cfg: c, uris: [], queue: [], stopped: false }
      const net = env.net || localNet()
      s.srv = {
        owner: env,
        port: c.server_port,
        reachable: () => wifiUp(env) || !!netState(env).wifi?.softAP(),
        enqueue: (r) => (s.queue.length < 16 ? s.queue.push(r) : r.resolve({ status: 503, type: 'text/plain', body: 'fila cheia' })),
        close: () => stop(s),
      }
      if (net.ports?.get(c.server_port)?.owner === env) {
        env.warnOnce(`httpd-port${c.server_port}`, i18n.m(`httpd_start(): o porto ${c.server_port} já está a ser usado por outro servidor.`, `httpd_start(): port ${c.server_port} is already in use by another server.`))
        return ESP_FAIL
      }
      s.net = net
      listen(net, s.srv)
      servers.set(id, s)
      onDispose(env, () => stop(s))
      setOut(ref, id)
      env.api.xTaskCreate(() => task(s), 'httpd', c.stack_size, null, c.task_priority)
      env.warnOnce('webok', i18n.m('Servidor web do ESP32 ativo — use o botão "Abrir página da placa" (globo, acima do Monitor Série) para o ver no browser.', 'ESP32 web server running — use the "Open board page" button (globe, above the Serial Monitor) to view it in the browser.'), 'info')
      return ESP_OK
    },
    httpd_stop(id) {
      const s = servers.get(id)
      if (!s) return ESP_ERR_INVALID_ARG
      stop(s)
      return ESP_OK
    },
    httpd_register_uri_handler(id, u) {
      const s = servers.get(id)
      if (!s) return ESP_ERR_INVALID_ARG
      if (s.uris.length >= s.cfg.max_uri_handlers) {
        env.warnOnce('httpd-full', i18n.m(`httpd_register_uri_handler(): já há ${s.cfg.max_uri_handlers} endereços registados — aumente config.max_uri_handlers.`, `httpd_register_uri_handler(): ${s.cfg.max_uri_handlers} addresses are already registered — increase config.max_uri_handlers.`))
        return 0xb001 // ESP_ERR_HTTPD_HANDLERS_FULL
      }
      s.uris.push(Object.assign(new HttpdUri(), u?.v ?? u))
      return ESP_OK
    },
    httpd_unregister_uri_handler(id, uri, method) {
      const s = servers.get(id)
      const i = s ? s.uris.findIndex((u) => cstr(u.uri) === cstr(uri) && u.method === method) : -1
      if (i < 0) return ESP_ERR_NOT_FOUND
      s.uris.splice(i, 1)
      return ESP_OK
    },
    httpd_uri_match_wildcard: (a, b) => wildcard(a, b),
    // ---- pedido ----
    httpd_req_get_url_query_len: (req) => req.__r.q.length,
    httpd_req_get_url_query_str: (req, buf, n) => (!req.__r.q ? ESP_ERR_NOT_FOUND : put(buf, req.__r.q, n) ? ESP_OK : ESP_ERR_HTTPD_RESULT_TRUNC),
    httpd_query_key_value(qry, key, val, n) {
      // (sem descodificar %xx, como no ESP-IDF)
      const k = cstr(key)
      const hit = cstr(qry).split('&').map((x) => x.split('=')).find((x) => x[0] === k)
      return !hit ? ESP_ERR_NOT_FOUND : put(val, hit.slice(1).join('='), n) ? ESP_OK : ESP_ERR_HTTPD_RESULT_TRUNC
    },
    httpd_req_get_hdr_value_len: (req, name) => (req.__r.r.headers[cstr(name).toLowerCase()] ?? '').length,
    httpd_req_get_hdr_value_str(req, name, buf, n) {
      const v = req.__r.r.headers[cstr(name).toLowerCase()]
      return v == null ? ESP_ERR_NOT_FOUND : put(buf, v, n) ? ESP_OK : ESP_ERR_HTTPD_RESULT_TRUNC
    },
    httpd_req_recv(req, buf, n) {
      const c = req.__r
      const k = Math.min(n, c.body.length - c.at)
      for (let i = 0; i < k; i++) buf[i] = c.body[c.at + i]
      c.at += k
      return k
    },
    httpd_req_to_sockfd: () => 54,
    // ---- resposta ----
    httpd_resp_set_type: (req, type) => ((req.__r.type = cstr(type)), ESP_OK),
    httpd_resp_set_status: (req, st) => ((req.__r.status = parseInt(cstr(st), 10) || 200), ESP_OK),
    httpd_resp_set_hdr: (req, k, v) => ((req.__r.headers[cstr(k)] = cstr(v)), ESP_OK),
    httpd_resp_send: send,
    httpd_resp_sendstr: (req, t) => send(req, cstr(t), -1),
    httpd_resp_send_chunk: chunk,
    httpd_resp_sendstr_chunk: (req, t) => chunk(req, t == null ? null : cstr(t), -1),
    httpd_resp_send_err: (req, code, msg) => error(req, code, msg),
    httpd_resp_send_404: (req) => (error(req, 6), ESP_OK),
    httpd_resp_send_500: (req) => (error(req, 0), ESP_OK),
    httpd_resp_send_408: (req) => (error(req, 8), ESP_OK),
    esp_timer_get_time: () => Math.floor(rt.t), // esp_timer.h: µs desde o arranque
    // ---- img_converters.h: imagem em bruto → JPEG ----
    frame2jpg(fb, quality, outBuf, outLen) {
      const n = fb.width * fb.height
      const rgb = new Uint8Array(n * 3)
      const b = fb.buf
      if (fb.format === 4) return false
      for (let i = 0; i < n; i++) {
        if (fb.format === 3) rgb.fill(b[i], i * 3, i * 3 + 3)
        else if (fb.format === 0) {
          const v = (b[2 * i] << 8) | b[2 * i + 1]
          rgb[3 * i] = (v >> 8) & 0xf8
          rgb[3 * i + 1] = (v >> 3) & 0xfc
          rgb[3 * i + 2] = (v << 3) & 0xf8
        } else for (let k = 0; k < 3; k++) rgb[3 * i + k] = b[3 * i + 2 - k]
      }
      const jpg = encodeJpeg(rgb, fb.width, fb.height, quality)
      setOut(outBuf, jpg)
      setOut(outLen, jpg.length)
      rt.t += n * 0.5 // ~150 ms em VGA
      return true
    },
  }
  function stop(s) {
    if (s.stopped) return
    s.stopped = true
    for (const r of s.queue.splice(0)) r.resolve({ status: 503, type: 'text/plain', body: 'servidor parado' })
    unlisten(s.net, s.srv)
    servers.delete(s.id)
  }
}

export default {
  header: 'esp_http_server.h',
  globals: {
    HTTPD_RESP_USE_STRLEN: -1, HTTPD_SOCK_ERR_TIMEOUT: -3, HTTPD_SOCK_ERR_FAIL: -1, HTTPD_SOCK_ERR_INVALID: -2,
    HTTPD_200: '200 OK', HTTPD_204: '204 No Content', HTTPD_400: '400 Bad Request', HTTPD_404: '404 Not Found', HTTPD_500: '500 Internal Server Error',
    HTTPD_TYPE_JSON: 'application/json', HTTPD_TYPE_TEXT: 'text/html', HTTPD_TYPE_OCTET: 'application/octet-stream',
    HTTPD_500_INTERNAL_SERVER_ERROR: 0, HTTPD_501_METHOD_NOT_IMPLEMENTED: 1, HTTPD_505_VERSION_NOT_SUPPORTED: 2, HTTPD_400_BAD_REQUEST: 3, HTTPD_401_UNAUTHORIZED: 4, HTTPD_403_FORBIDDEN: 5, HTTPD_404_NOT_FOUND: 6, HTTPD_405_METHOD_NOT_ALLOWED: 7, HTTPD_408_REQ_TIMEOUT: 8,
    // soc/soc.h, soc/rtc_cntl_reg.h: desligar o detetor de brownout não tem efeito no simulador
    RTC_CNTL_BROWN_OUT_REG: 0x3ff480d4, WRITE_PERI_REG: () => {}, READ_PERI_REG: () => 0, gpio_hold_dis: () => 0, gpio_hold_en: () => 0,
  },
  classes: { httpd_config_t: () => HttpdConfig, httpd_uri_t: () => HttpdUri, httpd_req_t: () => HttpdReq },
  env: (env) => (env.board?.id === 'esp32' ? httpd(env) : {}),
}
