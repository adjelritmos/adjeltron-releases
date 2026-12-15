// MicroPython em todas as placas ESP32 e RP2040/RP2350: o interpretador verdadeiro (compilado para
// WebAssembly, ver micropython/port) com o módulo machine ligado aos pinos, barramentos e peças do
// simulador. Tem a mesma interface que avr/runner.js e rp2040/runner.js.
// O Wi-Fi, a câmara, o I2S, o DAC e a memória NVS são os mesmos objetos que os programas em C++
// usam (env.api): o comportamento é igual nas duas linguagens.
import { createWave } from '../avr/wave.js'
import { createModels } from '../avr/protocols/index.js'
import { PY_MODELS } from '../avr/protocols/micropython.js'
import { createUartBridge } from '../avr/uart-bridge.js'
import { uartSend, UartReader } from '../libs/_uart.js'
import { openI2c } from '../rp2040/i2c-bus.js'
import { createSoftBuses } from '../rp2040/soft-bus.js'
import { mpyBoard } from './boards.js'
import { createCalls } from './calls.js'
import { createPio } from './pio.js'
import { createSockets } from './net.js'
import { createVm } from './vm.js'
import * as i18n from '../../../../../shared/i18n.js'

const IN = 0
const OUT = 1
const OD = 2
const WDT_SLOT = 1000
const PULL_NONE = 0
const PULL_UP = 2

export function createMpyRunner(host, firmware) {
  const { pins, pinLog, servoOut, servoUs, prof, arduino, env } = host
  const cfg = mpyBoard(prof)
  const { toPin, toGpio } = cfg
  const wave = createWave()
  const watchers = new Map() // pino -> [fn(nível, us, conduzido)]
  const drives = new Map() // pino -> Map(fonte -> nível)
  const floatLv = new Map()
  const flash = new Uint8Array(cfg.flashBlocks * 4096).fill(0xff)
  const st = Array.from({ length: 64 }, () => ({})) // por GPIO
  let uarts = []
  let timers = new Map()
  let rx = [] // bytes do Monitor Série à espera do programa
  let epochBase = 0
  let epochAt = 0
  let reboot = null // causa do próximo arranque
  let quiet = new Set()
  let fresh = true // a flash ainda não tem os ficheiros do projeto

  const nowUs = () => vm.now
  const fail = (text, level = 'warn') => host.log(text, level)

  // executa código das bibliotecas C++ com o relógio delas (env.rt) igual ao do programa
  function lib(fn) {
    const t = nowUs()
    env.rt.t = t
    const r = fn()
    if (env.rt.t > t) vm.spend(env.rt.t - t)
    return r
  }

  // ---------- níveis ----------
  function inputLevel(n) {
    const d = drives.get(n)
    if (d?.size) return [...d.values()].includes(0) ? 0 : 1
    const lv = host.readLevel(n)
    if (lv != null) return lv
    if (!floatLv.has(n) || Math.random() < 0.05) floatLv.set(n, Math.random() < 0.5 ? 1 : 0)
    return floatLv.get(n)
  }
  // nível que a placa impõe no pino (null = não conduz)
  const driving = (g) => (st[g].mode === OUT ? st[g].out : st[g].mode === OD && !st[g].out ? 0 : null)
  function levelOf(g) {
    const d = driving(g)
    if (d != null) return d
    const n = toPin(g)
    return n == null ? st[g].pull === PULL_UP ? 1 : 0 : inputLevel(n)
  }

  // ---------- saídas ----------
  let irqPins = []
  function apply(g, us = nowUs()) {
    const p = st[g]
    const n = toPin(g)
    if (n == null) return
    const pin = pins[n]
    const lv = driving(g)
    const out = lv != null
    pin.mode = out ? 'OUTPUT' : p.pull === PULL_UP ? 'INPUT_PULLUP' : p.pull ? 'INPUT_PULLDOWN' : 'INPUT'
    pin.dac = null
    if (out) {
      if (!p.pwm) {
        if (!pin.pwm) pin.out = lv
        if (!quiet.has(n)) host.touch()
      }
      wave.edge(n, us, lv)
      if (pinLog.length < 200000) pinLog.push([us, n, lv])
    } else {
      pin.out = 0
      pin.pwm = false
      if (!quiet.has(n)) host.touch()
      if (p.was && pinLog.length < 200000) pinLog.push([us, n, inputLevel(n)])
    }
    p.was = out
    for (const fn of watchers.get(n) || []) fn(lv, us, out)
    // um fio direto entre dois pinos da placa: a interrupção do outro lado é imediata
    if (irqPins.length) {
      const net = env.netOfPin(n)
      for (const o of irqPins) if (o === g || env.netOfPin(toPin(o)) === net) checkIrq(o)
    }
  }
  function checkIrq(g) {
    const p = st[g]
    const lv = levelOf(g)
    if (lv === p.seen) return
    p.seen = lv
    const ev = (lv ? 1 | 8 : 2 | 4) & p.irq
    if (ev) vm.fire(0, g, lv ? 1 : 2)
  }

  function setPwm(g, freq, duty) {
    const n = toPin(g)
    const p = st[g]
    if (n == null) return
    const pin = pins[n]
    if (!(freq > 0)) {
      if (!p.pwm) return
      p.pwm = null
      Object.assign(pin, { pwm: false, duty: 0, tone: 0, freq: 0 })
      servoUs.delete(n)
      servoOut.delete(n)
      wave.edge(n, nowUs(), p.out)
      host.touch()
      apply(g)
      return
    }
    p.pwm = { freq, duty }
    p.mode = OUT
    const us = (duty * 1e6) / freq
    Object.assign(pin, { mode: 'OUTPUT', dac: null, pwm: duty > 0 && duty < 1, duty, freq, out: duty > 0 ? 1 : 0, tone: duty > 0.02 && duty < 0.98 && freq >= 20 && freq <= 20000 ? Math.round(freq) : 0 })
    if (1e6 / freq >= 2500 && 1e6 / freq <= 30000 && us >= 400 && us <= 2700) {
      servoUs.set(n, Math.round(us))
      servoOut.set(n, Math.max(0, Math.min(180, Math.round(((us - 544) / (2400 - 544)) * 1800) / 10)))
    } else {
      servoUs.delete(n)
      servoOut.delete(n)
    }
    host.touch()
    for (const fn of watchers.get(n) || []) if (duty === 0 || duty === 1) fn(duty, nowUs(), true)
  }

  // formas de onda feitas por software ou pelo PIO → PWM, servo e som (como em rp2040/runner.js)
  function updateWaves(simUs) {
    for (const [n, pin] of pins.entries()) {
      const g = toGpio(n)
      const p = g != null && st[g]
      if (!p || p.pwm || p.busy || driving(g) == null) continue
      let c = wave.classify(n, simUs)
      let tone = 0
      if (c?.kind === 'pwm' && c.freq < 400) {
        if (c.duty > 0.35 && c.duty < 0.65 && c.freq >= 20) tone = Math.round(c.freq)
        c = null
      }
      if (c) {
        const duty = Math.round(c.duty * 1000) / 1000
        if (!pin.pwm || Math.abs(pin.duty - duty) > 0.004 || Math.abs((pin.freq || 0) - c.freq) > c.freq * 0.02) host.touch()
        Object.assign(pin, { pwm: duty > 0 && duty < 1, duty, out: duty > 0 ? 1 : 0, freq: Math.round(c.freq * 10) / 10, tone: c.kind === 'pwm' && duty > 0.35 && duty < 0.65 && c.freq >= 20 ? Math.round(c.freq) : 0 })
        if (c.kind === 'servo') {
          servoUs.set(n, c.us)
          servoOut.set(n, Math.max(0, Math.min(180, Math.round(((c.us - 544) / (2400 - 544)) * 1800) / 10)))
        } else {
          servoUs.delete(n)
          servoOut.delete(n)
        }
        continue
      }
      if (pin.pwm || pin.tone || servoUs.has(n)) {
        Object.assign(pin, { pwm: false, duty: 0, out: p.out })
        servoUs.delete(n)
        servoOut.delete(n)
        host.touch()
      }
      pin.tone = tone
      pin.freq = tone
    }
  }

  // ---------- UART ----------
  function pullUart(u, id) {
    if (!u?.reader) return
    const before = u.reader.buf.length
    u.reader.pull(nowUs(), u.baud)
    const m = u.reader.mismatch
    if (m && !u.warned) {
      u.warned = true
      host.warnOnce(`baud${id}`, i18n.m(`UART(${id}) a ${u.baud} baud mas o módulo ligado ao RX (GPIO${u.rx}) envia a ${m.tx} baud: chega lixo. Use UART(${id}, baudrate=${m.tx}).`, `UART(${id}) at ${u.baud} baud but the module on RX (GPIO${u.rx}) sends at ${m.tx} baud: garbage arrives. Use UART(${id}, baudrate=${m.tx}).`))
    }
    if (u.reader.buf.length > before) {
      u.last = nowUs()
      if (u.irq) vm.fire(2, id, 1)
      else vm.wake()
    } else if (u.last != null && nowUs() - u.last > 3e7 / u.baud) {
      u.last = null
      if (u.irq) vm.fire(2, id, 2)
    }
  }

  // ---------- consola ----------
  // o REPL escreve sequências de terminal (apagar linha, mover o cursor): não são para mostrar
  let esc = 0
  function consoleOut(bytes) {
    for (const b of bytes) {
      if (esc === 1) esc = b === 0x5b ? 2 : 0
      else if (esc === 2) esc = b >= 0x40 && b <= 0x7e ? 0 : 2
      else if (b === 0x1b) esc = 1
      else if (b !== 8) host.serialOut(b)
    }
  }

  // ---------- funções importadas pelo firmware (micropython/port/adj.h) ----------
  const board = {
    out: consoleOut,
    getc: (peek) => (rx.length ? (peek ? rx[0] : rx.shift()) : -1),
    reset(kind) {
      if (kind === 4) {
        fail(i18n.m('ℹ machine.bootloader(): a placa está no modo de gravação. Volte a iniciar a simulação.\n', 'ℹ machine.bootloader(): the board is in bootloader mode. Start the simulation again.\n'), 'info')
        return vm.halt()
      }
      reboot = cfg.esp ? { 1: 2, 2: 3, 3: 4 }[kind] : kind === 3 ? 1 : 3
    },
    epoch: () => epochBase + (nowUs() - epochAt),
    set_epoch(us) {
      epochBase = us
      epochAt = nowUs()
    },
    pin_cfg(g, mode, pull) {
      const p = st[g]
      if (mode >= 0) p.mode = mode
      if (pull >= 0) p.pull = pull
      p.busy = false
      apply(g)
    },
    pin_write(g, v) {
      const p = st[g]
      vm.spend(0.4)
      p.out = v ? 1 : 0
      if (p.mode !== IN && !p.pwm) apply(g)
    },
    pin_read(g) {
      vm.spend(0.4)
      if (nowUs() >= vm.limit) vm.deliver()
      if (sms.active) sms.run(nowUs())
      return levelOf(g)
    },
    pin_out: (g) => st[g].out,
    pin_irq(g, trigger) {
      st[g].irq = trigger
      st[g].seen = levelOf(g)
      irqPins = st.flatMap((p, i) => (p.irq ? [i] : []))
    },
    pwm: setPwm,
    adc(g) {
      if (g < 0) return 0.706 - host.noise(0.5) * 0.001721 // sensor de temperatura interno (27 °C)
      const n = toPin(g)
      if (!cfg.esp && n == null) return host.circuit.vdiff(arduino.id, 'VSYS', 'GND.1') / 3
      const v = n == null ? null : host.readVolt(n)
      return Math.max(0, (v ?? 0.3 + Math.random() * 0.8) + host.noise(0.003))
    },
    i2c(scl, sda, freq, addr, buf, flags) {
      const a = toPin(sda)
      const b = toPin(scl)
      const bit = 1e6 / Math.max(1000, freq)
      const d = a != null && b != null ? lib(() => openI2c(host, models, { addr, read: !!(flags & 1), sda: a, scl: b })) : null
      vm.spend(11 * bit)
      if (!d) return cfg.esp ? -19 : -5
      vm.spend(9 * bit * buf.length)
      lib(() => {
        if (flags & 1) for (let i = 0; i < buf.length; i++) buf[i] = d.read()
        else for (const x of buf) d.write(x)
        d.close()
      })
      return flags & 1 ? 0 : buf.length
    },
    spi(sck, mosi, miso, baud, src, dst) {
      let hit = false
      const t0 = nowUs()
      const bit = 1e6 / Math.max(1e4, baud)
      const loop = mosi >= 0 && miso >= 0 && env.netOfPin(toPin(mosi)) === env.netOfPin(toPin(miso))
      const bus = { sck: toPin(sck), mosi: mosi >= 0 ? toPin(mosi) : null, miso: miso >= 0 ? toPin(miso) : null }
      for (let i = 0; i < src.length; i++) {
        const r = models.spiByte(src[i], bus)
        if (r != null) hit = true
        if (dst) dst[i] = r ?? (loop ? src[i] : 0xff)
      }
      // registos de deslocamento (74HC595…): seguem os flancos dos pinos
      const a = mosi >= 0 ? toPin(mosi) : null
      const c = sck >= 0 ? toPin(sck) : null
      if (!hit && a != null && c != null && src.length <= 256)
        src.forEach((v, i) => {
          for (let k = 0; k < 8; k++) {
            const t = t0 + (i * 8 + k) * bit
            pinLog.push([t, a, (v >> (7 - k)) & 1], [t + bit / 2, c, 1], [t + bit, c, 0])
          }
        })
      vm.spend(8 * bit * src.length)
    },
    uart_cfg(id, tx, rxPin, baud, irq) {
      const old = uarts[id]
      if (!(baud > 0)) return void (uarts[id] = null)
      const u = (uarts[id] = old || { free: 0, last: null })
      const moved = u.rx !== rxPin || !old
      Object.assign(u, { tx, rx: rxPin, baud, irq })
      if (moved) {
        const n = toPin(rxPin)
        u.reader = n == null ? null : new UartReader(host.circuit, () => env.netOfPin(n), 256)
        u.reader?.skip()
        if (st[tx]) {
          Object.assign(st[tx], { mode: OUT, out: 1, pwm: null })
          apply(tx)
        }
        if (n != null) {
          st[rxPin].mode = IN
          st[rxPin].pull = PULL_UP
          apply(rxPin)
        }
      }
    },
    uart_any(id) {
      pullUart(uarts[id], id)
      return uarts[id]?.reader?.buf.length ?? 0
    },
    uart_read(id, buf) {
      const q = uarts[id]?.reader?.buf
      const n = Math.min(buf.length, q?.length ?? 0)
      if (n) buf.set(q.splice(0, n))
      return n
    },
    uart_write(id, bytes) {
      const u = uarts[id]
      if (!u) return
      const n = toPin(u.tx)
      const start = Math.max(u.free, nowUs())
      u.free = start + (bytes.length * 1e7) / u.baud
      if (n != null) uartSend(host.circuit, env.netOfPin(n), bytes, start, u.baud)
      // a UART0 do ESP32 é também a da USB
      if (cfg.esp && id === 0) consoleOut(bytes)
    },
    uart_busy: (id) => Math.max(0, (uarts[id]?.free ?? 0) - nowUs()),
    timer(slot, period, repeat) {
      const token = {}
      if (!(period > 0)) return void timers.delete(slot)
      timers.set(slot, token)
      const arm = (at) =>
        vm.at(at, () => {
          if (timers.get(slot) !== token) return
          if (slot === WDT_SLOT) {
            fail(i18n.m('ℹ WDT: o programa não chamou feed() a tempo — a placa reiniciou.\n', 'ℹ WDT: the program did not call feed() in time — the board restarted.\n'), 'info')
            reboot = 3
            return
          }
          if (repeat) arm(Math.max(at + period, nowUs() - period))
          else timers.delete(slot)
          vm.fire(1, slot)
        })
      arm(nowUs() + period)
    },
    bitstream(g, [t0h, t0l, t1h, t1l], bytes) {
      const n = toPin(g)
      const fns = (n != null && watchers.get(n)) || []
      let t = nowUs()
      for (const b of bytes)
        for (let k = 7; k >= 0; k--) {
          const one = (b >> k) & 1
          const hi = (one ? t1h : t0h) / 1000
          for (const fn of fns) fn(1, t, true)
          for (const fn of fns) fn(0, t + hi, true)
          t += hi + (one ? t1l : t0l) / 1000
        }
      vm.spend(t - nowUs())
    },
    flash(op, off, len, buf) {
      if (op === 0) buf.set(flash.subarray(off, off + len))
      else if (op === 1) for (let i = 0; i < len; i++) flash[off + i] &= buf[i]
      else flash.fill(0xff, off, off + len)
    },
    sock_read: (id, buf) => net.read(id, buf),
    sock_write: (id, b) => net.write(id, b),
    sock_poll: (id) => net.poll(id),
    call: (op, args) => calls(op, args),
  }

  const vm = createVm(firmware.module, cfg, board)

  // ---------- modelos das peças ----------
  const api = {
    now: nowUs,
    at: (us, fn) => vm.at(us, fn),
    watch(n, fn) {
      if (!watchers.has(n)) watchers.set(n, [])
      watchers.get(n).push(fn)
    },
    drive(n, src, level) {
      let d = drives.get(n)
      if (!d) drives.set(n, (d = new Map()))
      if (level == null) d.delete(src)
      else d.set(src, level ? 1 : 0)
      const g = toGpio(n)
      if (g != null && st[g].irq) checkIrq(g)
    },
    level: (n) => {
      const g = toGpio(n)
      return g == null ? inputLevel(n) : levelOf(g)
    },
    driven: (n) => toGpio(n) != null && driving(toGpio(n)) != null,
    pinDdrOut: (n) => (toGpio(n) == null ? null : driving(toGpio(n))),
  }

  // PIO: muda os pinos nos instantes certos
  const sms = createPio({
    hz: cfg.hz,
    now: nowUs,
    level: levelOf,
    set(g, v, us) {
      const p = st[g]
      p.out = v
      if (p.mode === OUT && !p.pwm) apply(g, us)
    },
    dir(g, out, us) {
      const p = st[g]
      if ((p.mode === OUT) === out) return
      p.mode = out ? OUT : IN
      apply(g, us)
    },
    irq: (slot, flags) => vm.fire(4, slot, flags),
    at: (us, fn) => vm.at(us, fn),
  })
  const net = createSockets({ host, vm, now: nowUs, epoch: board.epoch })
  const calls = createCalls({
    host, vm, cfg, st, apply, board, sms, net, lib, firmware,
    watchers: (g) => watchers.get(toPin(g)) || [],
    files() {
      if (!fresh) return []
      const out = [...firmware.files]
      // o firmware oficial também deixa este ficheiro na flash
      if (!out.some(([n]) => n === 'boot.py')) out.unshift(['boot.py', '# Corre sempre que a placa arranca, antes do main.py\n'])
      fresh = false
      return out
    },
    stopTimers: () => timers.clear(),
    pinsOff: () => st.forEach((p, g) => (p.mode === OUT || p.pwm) && (setPwm(g, 0), (p.mode = IN), apply(g))),
  })
  env.rt.t = 0

  const models = createModels(host, api, PY_MODELS)
  const soft = createSoftBuses(host, api, models)
  quiet = new Set(soft.flatMap((b) => [b.sda, b.scl]))
  // pino RX de uma UART por hardware: os bytes do módulo são lidos diretamente da linha
  const uartRx = (n) => (uarts.some((u) => u && toPin(u.rx) === n) ? { rxEnable: true, writeByte() {} } : null)
  const uart = createUartBridge(host, api, () => [], uartRx)

  function start(us, cause) {
    reboot = null
    st.forEach((p) => {
      for (const k of Object.keys(p)) delete p[k]
      Object.assign(p, { mode: IN, pull: PULL_NONE, out: 0, pwm: null, irq: 0, seen: 0 })
    })
    for (const p of pins) Object.assign(p, { mode: 'INPUT', out: 0, duty: 0, pwm: false, tone: 0, dac: null, freq: 0, pcm: null })
    servoUs.clear()
    servoOut.clear()
    uarts = []
    timers = new Map()
    irqPins = []
    rx = []
    esc = 0
    drives.clear()
    wave.reset()
    if (cause === 1) {
      // hora ao ligar, sem rede nem computador: 1/1/2000 no ESP32 e 1/1/2021 na Pico
      epochBase = (cfg.esp ? 946684800 : 1609459200) * 1e6
      epochAt = us
    }
    net.reset()
    sms.reset()
    calls.reset(cause)
    vm.start(us, cause)
    host.touch()
  }
  start(0, 1)

  let reported = false
  return {
    models,
    reset(simUs) {
      start(simUs, 1)
      models.reset()
      for (const b of soft) b.reset()
      uart.reset()
    },
    run(simUs) {
      models.step(simUs - 1000)
      uart.step(simUs - 1000)
      uarts.forEach(pullUart)
      for (const g of irqPins) checkIrq(g)
      calls.step(simUs - 1000)
      vm.run(simUs, () => reboot != null)
      if (sms.active) sms.run(simUs)
      if (reboot != null) start(Math.max(nowUs(), simUs - 1000), reboot)
      if (vm.trap && !reported) {
        reported = true
        fail(i18n.m(`⚠ O MicroPython parou de forma inesperada: ${vm.trap.message}\n`, `⚠ MicroPython stopped unexpectedly: ${vm.trap.message}\n`), 'error')
        if (globalThis.process?.env?.MPY_DEBUG) console.error(vm.trap)
      }
      updateWaves(simUs)
    },
    // o Monitor Série envia "\n"; o REPL e o input() esperam "\r", como o de um terminal
    serialInput(bytes) {
      for (const b of bytes) {
        if (b === vm.exports.adj_interrupt_char()) vm.fire(3, 0)
        else rx.push(b === 10 ? 13 : b)
      }
      vm.wake()
    },
    get vm() {
      return vm
    },
  }
}
