// Executa o MicroPython compilado para WebAssembly (micropython/port): carrega o firmware, reparte o
// tempo em fatias com o motor do simulador, troca de thread e entrega os acontecimentos.
//
// O programa Python corre à velocidade do computador e vai somando ao relógio `adj_now` (µs) o que
// cada passo demoraria na placa. Quando espera (sleep, socket…) ou chega ao fim da fatia, chama
// idle(), a única função importada que o pode suspender: o Asyncify guarda a pilha numa zona de
// memória e devolve o controlo ao JavaScript; na fatia seguinte a pilha é reposta e continua.
import { encode, decodeAll } from './codec.js'

const QUANTUM = 1000 // µs seguidos que uma thread corre quando há outras à espera

// ---------- firmware (compilado uma vez) ----------
const modules = new Map()
export function loadFirmware(family) {
  if (!modules.has(family)) {
    const url = family === 'rp2' ? new URL('./firmware/rp2.wasm', import.meta.url) : new URL('./firmware/esp32.wasm', import.meta.url)
    const job = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.arrayBuffer()
      })
      .then((b) => WebAssembly.compile(b))
      .catch((e) => {
        modules.delete(family) // a próxima simulação volta a tentar
        throw e
      })
    modules.set(family, job)
  }
  return modules.get(family)
}

// ---------- fila de acontecimentos com hora marcada ----------
export function createQueue() {
  const h = [] // [us, seq, fn]
  let seq = 0
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])
  return {
    add(us, fn) {
      let i = h.length
      h.push([us, seq++, fn])
      while (i && less(h[i], h[(i - 1) >> 1])) {
        const p = (i - 1) >> 1
        ;[h[i], h[p]] = [h[p], h[i]]
        i = p
      }
    },
    get next() {
      return h.length ? h[0][0] : Infinity
    },
    take() {
      const top = h[0]
      const last = h.pop()
      if (h.length) {
        h[0] = last
        for (let i = 0; ; ) {
          let k = i
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < h.length && less(h[c], h[k])) k = c
          if (k === i) break
          ;[h[i], h[k]] = [h[k], h[i]]
          i = k
        }
      }
      return top
    },
    clear: () => void (h.length = 0),
  }
}

// ---------- nome da placa ----------
// O firmware traz um texto de 64 letras no lugar do nome (aparece no arranque do REPL, em
// os.uname() e em sys.implementation): aqui fica o da placa escolhida.
const SLOT = '@adj-machine@'
function patchName(u8, dv, name) {
  const bytes = new TextEncoder().encode(name)
  const tag = new TextEncoder().encode(SLOT)
  const end = u8.length
  for (let i = u8.indexOf(64); i >= 0 && i < end; i = u8.indexOf(64, i + 1)) {
    if (!tag.every((c, k) => u8[i + k] === c)) continue
    let a = i
    while (a && u8[a - 1]) a--
    let z = i
    while (u8[z]) z++
    const len = z - a
    let e = i + tag.length
    while (u8[e] === 46) e++ // os pontos até ao fim do espaço reservado
    if (u8[e] === 32 && u8[e + 1] === 119) e = z // " with <processador>": já vem no nome
    u8.copyWithin(i + bytes.length, e, z + 1)
    u8.set(bytes, i)
    const now = len - (e - i) + bytes.length
    // objetos str constantes que apontam para o texto: { tipo, hash, tamanho, dados }
    for (let p = 8; p + 8 <= Math.min(end, 2 ** 22); p += 4) {
      const at = dv.getUint32(p + 4, true)
      const n = dv.getUint32(p, true)
      if (at === a && n === len) dv.setUint32(p, now, true)
      // (o compilador junta textos iguais no fim: o objeto pode apontar para o meio)
      else if (at === i && n === a + len - i) dv.setUint32(p, now - (i - a), true)
    }
    i = a + now
  }
}

// host: funções da placa (runner.js) — ver imports(); cfg: perfil (boards.js)
export function createVm(module, cfg, host) {
  let x // exports
  let u8
  let dv
  let f64
  let clock // índice de adj_now em f64
  let limitAt
  let sp // __stack_pointer
  const queue = createQueue()
  let threads = []
  let cur = null
  let sliceEnd = 0
  let boot = null // durante o arranque (montar a flash, gravar ficheiros) o tempo não conta
  let halted = false
  let trap = null
  const pending = new Map() // chamadas à espera de resposta
  let callId = 1
  let response = null

  const views = () => {
    u8 = new Uint8Array(x.memory.buffer)
    dv = new DataView(x.memory.buffer)
    f64 = new Float64Array(x.memory.buffer)
  }
  const now = () => (f64 ? f64[clock] : 0)
  const setNow = (us) => void (f64[clock] = us)
  const spend = (us) => void (f64[clock] += us)
  const others = () => {
    let t = Infinity
    for (const th of threads) if (th !== cur && th.wake < t) t = th.wake
    return t
  }
  // até onde o programa pode correr sem passar a vez
  function setLimit() {
    if (boot != null) return void (f64[limitAt] = Infinity)
    const t = now()
    let lim = Math.min(sliceEnd, queue.next)
    if (threads.length > 1) {
      const o = others()
      lim = Math.min(lim, o <= t ? t + QUANTUM : o)
    }
    // (passado o fim da fatia — interrupções desligadas, atraso longo — só conta o que aí vem)
    f64[limitAt] = lim > t ? lim : Math.min(t + 50, Math.max(queue.next, t + 0.1))
  }
  // acontecimentos até agora; devolve true se o programa deve acordar
  function deliver() {
    const t = now()
    while (queue.next <= t) queue.take()[2]()
    if (cur?.woke) {
      cur.woke = false
      return true
    }
    return false
  }
  const wakeAll = () => {
    for (const th of threads) {
      th.woke = true
      th.wake = -1
    }
  }
  const mark = (th, us) => void (th.wake = us)

  // ---------- a função que pode suspender ----------
  function idle(us) {
    if (x.asyncify_get_state() === 2) {
      x.asyncify_stop_rewind()
      return
    }
    if (boot != null) {
      setNow(boot + 1)
      deliver()
      return
    }
    const end = now() + us
    cur.wake = Infinity
    for (;;) {
      if (deliver() && !halted) break
      const t = now()
      if (!halted && (us > 0 ? t >= end : t < sliceEnd && (threads.length < 2 || others() > t))) break
      const o = threads.length > 1 ? others() : Infinity
      const next = Math.min(end, queue.next, us > 0 ? Infinity : t)
      if (!halted && us > 0 && next < sliceEnd && next < o) {
        setNow(Math.max(t, next))
        continue
      }
      // há outra thread a correr antes, ou acabou a fatia: suspende
      if (us > 0 && o > t) setNow(Math.max(t, Math.min(sliceEnd, o)))
      mark(cur, us > 0 ? end : now())
      cur.last = ++turn
      dv.setUint32(cur.ptr + 20, sp.value, true)
      const buf = dv.getUint32(cur.ptr + 12, true)
      dv.setUint32(buf, buf + 8, true)
      dv.setUint32(buf + 4, buf + dv.getUint32(cur.ptr + 16, true), true)
      x.asyncify_start_unwind(buf)
      return
    }
    cur.wake = -1
    setLimit()
  }
  let turn = 0

  function imports() {
    const pure = {}
    for (const [name, fn] of Object.entries(host)) pure[name] = fn
    return {
      adj: {
        ...pure,
        idle,
        sync() {
          deliver()
          setLimit()
        },
        out: (p, n) => host.out(u8.slice(p, p + n)),
        random: () => (Math.random() * 2 ** 32) | 0,
        thread_new(ptr) {
          threads.push({ ptr, wake: now(), started: false, last: 0, woke: false })
          setLimit()
        },
        i2c: (scl, sda, freq, addr, p, n, flags) => host.i2c(scl, sda, freq, addr, u8.subarray(p, p + n), flags),
        spi: (sck, mosi, miso, baud, n, src, dst) => host.spi(sck, mosi, miso, baud, u8.slice(src, src + n), dst ? u8.subarray(dst, dst + n) : null),
        uart_read: (id, p, n) => host.uart_read(id, u8.subarray(p, p + n)),
        uart_write: (id, p, n) => host.uart_write(id, u8.slice(p, p + n)),
        bitstream: (n, t, p, len) => host.bitstream(n, [0, 4, 8, 12].map((k) => dv.getUint32(t + k, true)), u8.slice(p, p + len)),
        flash: (op, off, p, n) => host.flash(op, off, n, p ? u8.subarray(p, p + n) : null),
        sock_read: (id, p, n) => host.sock_read(id, u8.subarray(p, p + n)),
        sock_write: (id, p, n) => host.sock_write(id, u8.slice(p, p + n)),
        call(p, n) {
          const [op, ...args] = decodeAll(u8.slice(p, p + n))
          let r
          try {
            r = host.call(op, args)
          } catch (e) {
            r = e
          }
          setLimit()
          if (typeof r?.then !== 'function') return (response = encode(r)).length
          const id = callId++
          const vm = x
          pending.set(id, null)
          const done = (v) => {
            if (vm !== x) return // a placa já reiniciou
            pending.set(id, encode(v))
            wakeAll()
          }
          r.then(done, done)
          return -id
        },
        call_poll(id) {
          const r = pending.get(-id)
          if (!r) return id
          pending.delete(-id)
          response = r
          return r.length
        },
        call_result: (p) => u8.set(response, p),
      },
      env: {
        emscripten_notify_memory_growth: views,
        get_fattime() {
          const d = new Date(host.epoch() / 1000)
          return ((d.getUTCFullYear() - 1980) << 25) | ((d.getUTCMonth() + 1) << 21) | (d.getUTCDate() << 16) | (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1)
        },
      },
    }
  }

  // ---------- arranque ----------
  function start(us, cause) {
    queue.clear()
    pending.clear()
    halted = false
    trap = null
    const stub = {}
    const imp = imports()
    for (const i of WebAssembly.Module.imports(module)) (stub[i.module] ||= {})[i.name] = imp[i.module]?.[i.name] ?? (() => 0)
    x = new WebAssembly.Instance(module, stub).exports
    views()
    patchName(u8, dv, cfg.machine)
    x._initialize?.()
    views()
    sp = x.__stack_pointer
    clock = x.adj_clock() >> 3
    limitAt = x.adj_limit_ptr() >> 3
    const c = x.adj_config()
    const mask = (list) => list.reduce((a, n) => a | (1n << BigInt(n)), 0n)
    dv.setBigUint64(c, mask(cfg.pins), true)
    dv.setBigUint64(c + 8, mask(cfg.inputOnly), true)
    dv.setBigUint64(c + 16, mask(cfg.adc), true)
    dv.setFloat64(c + 24, cfg.tick, true)
    dv.setUint32(c + 32, cfg.hz, true)
    dv.setUint32(c + 36, cfg.heap, true)
    const ints = [cause, cfg.led ?? -1, cfg.uarts, cfg.i2cs, cfg.spi[0], cfg.spi[1], ...cfg.i2cPins, ...cfg.spiPins, 0, cfg.flashBlocks]
    ints.forEach((v, i) => dv.setInt32(c + 40 + 4 * i, v, true))
    threads = [{ ptr: x.adj_main_thread(), wake: us, started: false, main: true, last: 0, woke: false }]
    views()
    boot = us
    setNow(us)
    cur = null
    sliceEnd = us
  }

  function resume(th) {
    cur = th
    th.wake = -1
    th.woke = false
    x.adj_current(th.ptr)
    setLimit()
    if (!th.started) {
      th.started = true
      sp.value = dv.getUint32(th.ptr + 4, true) + dv.getUint32(th.ptr + 8, true)
      if (!th.main) sp.value &= ~15
    } else {
      sp.value = dv.getUint32(th.ptr + 20, true)
      const buf = dv.getUint32(th.ptr + 12, true)
      x.asyncify_start_rewind(buf)
    }
    if (th.main) x.adj_main()
    else x.adj_thread_run(th.ptr)
    if (x.asyncify_get_state() === 1) return void x.asyncify_stop_unwind()
    // a thread acabou
    threads = threads.filter((t) => t !== th)
    x.adj_thread_free(th.ptr)
    cur = threads[0]
    x.adj_current(cur.ptr)
    sp.value = dv.getUint32(cur.ptr + 20, true)
  }

  return {
    start,
    get now() {
      return now()
    },
    get exports() {
      return x
    },
    get trap() {
      return trap
    },
    spend,
    deliver() {
      deliver()
      setLimit()
    },
    get limit() {
      return f64[limitAt]
    },
    at(us, fn) {
      queue.add(us, fn)
      if (cur && us < f64[limitAt]) f64[limitAt] = Math.max(us, now())
    },
    wake: wakeAll,
    fire: (kind, a, b = 0) => {
      x.adj_fire(kind, a, b)
      wakeAll()
    },
    // fim do arranque: o relógio volta ao instante em que a placa ligou, mais o tempo do arranque real
    booted(us) {
      if (boot == null) return
      setNow(boot + us)
      boot = null
      setLimit()
    },
    get booting() {
      return boot != null
    },
    halt: () => void (halted = true),
    // corre o programa até ao instante `us`; stop() interrompe (reset da placa)
    run(us, stop) {
      if (trap) return
      sliceEnd = us
      try {
        while (!stop() && !halted) {
          const t = now()
          if (boot == null && t >= us) break
          // a vez é de quem pode correr há mais tempo
          let th = null
          let first = Infinity
          for (const c of threads) {
            if (c.wake <= t && (!th || c.last < th.last)) th = c
            if (c.wake < first) first = c.wake
          }
          if (!th) {
            const next = Math.min(us, first, queue.next)
            if (next > t) setNow(next)
            cur = null
            const at = now()
            while (queue.next <= at) queue.take()[2]()
            if (next >= us && first > us) break
            continue
          }
          resume(th)
        }
      } catch (e) {
        trap = e
      }
    },
  }
}
