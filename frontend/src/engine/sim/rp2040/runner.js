// MicroPython numa Pico emulada, como no Velxio: o firmware oficial corre instrução a instrução no
// rp2040js (ARM Cortex-M0+ a 125 MHz), em fatias de 1 ms sincronizadas com o motor (engine.js).
// Tem a mesma interface que avr/runner.js e liga-se ao simulador da mesma maneira:
//   - GPIO → estado dos pinos (modo, nível, PWM/servo/tone pelo analisador avr/wave.js) e pinLog;
//   - entradas ← tensões do circuito (resolvido outra vez quando o programa lê os pinos depois de
//     uma saída mudar) e os "drives" dos modelos de protocolo das peças (avr/protocols);
//   - ADC, I2C0/1, SPI0/1, UART0/1 e PIO do RP2040 ↔ peças ligadas a esses pinos;
//   - consola USB (REPL, print, input) ↔ Monitor Série.
import { createWave } from '../avr/wave.js'
import { createModels } from '../avr/protocols/index.js'
import { PY_MODELS } from '../avr/protocols/micropython.js'
import { createUartBridge } from '../avr/uart-bridge.js'
import { uartSend } from '../libs/_uart.js'
import { createChip } from './chip.js'
import { openI2c } from './i2c-bus.js'
import { createSoftBuses } from './soft-bus.js'

// função do pino (registo GPIOx_CTRL.FUNCSEL)
const F_SPI = 1
const F_UART = 2
const F_I2C = 3
const F_PWM = 4
const LED_GPIO = 25
const SIO_GPIO_IN = 0x04
const SIO_QSPI_IN = 0x08
const QSPI_SS = 1 << 1 // o botão BOOTSEL liga o CS da flash à massa (rp2.bootsel_button())

// UART: TX nos GPIO 0, 4, 8, 12… (RX no seguinte), alternando UART0/UART1 como na folha de dados
const uartOf = (g) => ((g + 4) >> 3) & 1
const i2cOf = (g) => (g >> 1) & 1

export function createRp2040Runner(host, firmware) {
  const { pins, pinLog, servoOut, servoUs, prof, arduino } = host
  const wave = createWave()
  const watchers = new Map() // pino -> [fn(nivel, us, conduzido)]
  const drives = new Map() // pino -> Map(fonte -> nível)
  let flash = firmware.flash
  let chip
  let rp
  let base = 0 // µs da simulação quando o chip arrancou
  let reboot = false
  let last = [] // pino -> { out: bool, lv }
  let floatLv = new Map()
  let quiet = new Set() // pinos de barramentos I2C: não mexem no resto do circuito

  // GPIO do RP2040 ↔ número do pino na placa. Na Pico W o LED está no chip Wi-Fi, que não é
  // emulado: o GP25 (o LED do firmware da Pico) comanda-o.
  const pinOfGpio = (g) => (prof.pins[g] ? g : g === LED_GPIO && prof.led != null ? prof.led : null)
  const gpioOfPin = (n) => (n < 30 ? n : n === prof.led ? LED_GPIO : null)
  const nowUs = () => base + chip.nanos / 1000

  // ---------- entradas ----------
  let gen = 0
  const lvCache = new Map()
  function circuitLevel(n) {
    const c = lvCache.get(n)
    if (c && c.gen === gen) return c.lv
    const lv = host.readLevel(n)
    lvCache.set(n, { gen, lv })
    return lv
  }
  function inputLevel(n) {
    const d = drives.get(n)
    if (d?.size) return [...d.values()].includes(0) ? 0 : 1
    const lv = circuitLevel(n)
    if (lv != null) return lv
    // a flutuar: ruído, como no real
    if (!floatLv.has(n) || Math.random() < 0.05) floatLv.set(n, Math.random() < 0.5 ? 1 : 0)
    return floatLv.get(n)
  }
  function setInput(g, lv) {
    const pin = rp.gpio[g]
    if (pin.rawInputValue !== !!lv) pin.setInputValue(!!lv)
  }
  function refreshInputs() {
    host.solve()
    gen++
    for (let g = 0; g < 30; g++) {
      const n = pinOfGpio(g)
      if (n != null && !last[n]?.out) setInput(g, inputLevel(n))
    }
  }

  // ---------- saídas ----------
  function onGpio(g, state) {
    const n = pinOfGpio(g)
    if (n == null) return
    const us = nowUs()
    const pin = pins[n]
    const out = state <= 1
    const was = last[n]
    last[n] = { out, lv: out ? state : null }
    pin.mode = out ? 'OUTPUT' : state === 3 ? 'INPUT_PULLUP' : state === 4 ? 'INPUT_PULLDOWN' : 'INPUT'
    if (out) {
      if (!pin.pwm) {
        pin.out = state
        if (!quiet.has(n)) host.touch()
      }
      wave.edge(n, us, state)
      if (pinLog.length < 200000) pinLog.push([us, n, state])
      setInput(g, state) // Pin.value() de uma saída lê o nível do próprio pino
    } else {
      pin.out = 0
      pin.pwm = false
      if (!quiet.has(n)) host.touch()
      if (was?.out && pinLog.length < 200000) pinLog.push([us, n, inputLevel(n)])
      if (drives.get(n)?.size) setInput(g, inputLevel(n))
    }
    for (const fn of watchers.get(n) || []) fn(out ? state : null, us, out)
  }

  // ---------- consola ----------
  // o REPL escreve sequências de terminal (apagar linha, mover o cursor): não são para mostrar
  let esc = 0
  function onText(bytes) {
    for (const b of bytes) {
      if (esc === 1) esc = b === 0x5b ? 2 : 0
      else if (esc === 2) esc = b >= 0x40 && b <= 0x7e ? 0 : 2
      else if (b === 0x1b) esc = 1
      else if (b !== 8) host.serialOut(b)
    }
  }

  // ---------- periféricos ----------
  const pinsWith = (func, test) => {
    for (let g = 0; g < 30; g++) if (rp.gpio[g].functionSelect === func && test(g)) return pinOfGpio(g)
    return null
  }

  function wireAdc() {
    rp.adc.onADCRead = (ch) => {
      let v = 0
      if (ch === 4) v = 0.706 - (27 + host.noise(0.5) - 27) * 0.001721 // sensor de temperatura interno
      else if (ch === 3) v = host.circuit.vdiff(arduino.id, 'VSYS', 'GND.1') / 3
      else v = host.readVolt(26 + ch) ?? 0.6 + Math.random() * 1.2
      const raw = Math.max(0, Math.min(4095, Math.round((v / 3.3) * 4095 + host.noise(4))))
      chip.at(chip.nanos + 2000, () => rp.adc.completeADCRead(raw, false))
    }
  }

  function wireI2c(i) {
    const bus = rp.i2c[i]
    let cur = null
    const later = (bits, fn) => {
      const hz = rp.clkSys / Math.max(1, bus.sclLowPeriod + bus.sclHighPeriod)
      chip.at(chip.nanos + (bits * 1e9) / hz, fn)
    }
    const finish = () => {
      cur?.close()
      cur = null
    }
    bus.onStart = () => {
      finish()
      later(1, () => bus.completeStart())
    }
    bus.onConnect = (addr, mode) => {
      const sda = pinsWith(F_I2C, (g) => i2cOf(g) === i && !(g & 1))
      const scl = pinsWith(F_I2C, (g) => i2cOf(g) === i && !!(g & 1))
      if (sda != null && scl != null) cur = openI2c(host, models, { addr, read: mode === 1, sda, scl })
      const ack = !!cur
      later(9, () => bus.completeConnect(ack))
    }
    bus.onWriteByte = (b) => {
      cur?.write(b)
      later(9, () => bus.completeWrite(true))
    }
    bus.onReadByte = () => {
      const b = cur ? cur.read() : 0xff
      later(9, () => bus.completeRead(b))
    }
    bus.onStop = () => {
      finish()
      later(1, () => bus.completeStop())
    }
  }

  function wireSpi(i) {
    const spi = rp.spi[i]
    spi.onTransmit = (v) => {
      const pin = (role) => pinsWith(F_SPI, (g) => ((g >> 3) & 1) === i && (g & 3) === role)
      const miso = models.spiByte(v, { sck: pin(2), mosi: pin(3), miso: pin(0) }) ?? 0xff
      chip.at(chip.nanos + (spi.dataBits * 1e9) / Math.max(1e4, spi.clockFrequency), () => spi.completeTransmit(miso))
    }
  }

  function wireUart(i) {
    const u = rp.uart[i]
    let free = 0 // o rp2040js entrega os bytes sem demora: aqui saem ao ritmo do baud
    u.onByte = (b) => {
      const tx = pinsWith(F_UART, (g) => uartOf(g) === i && !(g & 3))
      if (tx == null) return
      const baud = u.baudRate || 115200
      const start = Math.max(free, nowUs())
      free = start + 1e7 / baud
      uartSend(host.circuit, host.env.netOfPin(tx), [b], start, baud)
    }
  }

  function build() {
    reboot = false
    chip = createChip(flash, { onText, onReboot: () => (reboot = true) })
    rp = chip.rp
    last = []
    floatLv = new Map()
    esc = 0
    rp.gpio.forEach((pin, g) => pin.addListener((state) => onGpio(g, state)))
    // ler os pinos: se uma saída mudou desde o último cálculo, resolve o circuito outra vez
    const sioRead = rp.sio.readUint32.bind(rp.sio)
    rp.sio.readUint32 = (o) => {
      if (o === SIO_GPIO_IN && host.isDirty()) refreshInputs()
      if (o === SIO_QSPI_IN) return host.env.input(arduino?.id)?.pressed ? 0 : QSPI_SS
      return sioRead(o)
    }
    wireAdc()
    for (const i of [0, 1]) {
      wireI2c(i)
      wireSpi(i)
      wireUart(i)
    }
    wave.reset()
    refreshInputs()
  }

  // ---------- modelos das peças ----------
  const api = {
    now: nowUs,
    at: (us, fn) => chip.at((us - base) * 1000, fn),
    watch(n, fn) {
      if (!watchers.has(n)) watchers.set(n, [])
      watchers.get(n).push(fn)
    },
    drive(n, src, level) {
      let d = drives.get(n)
      if (!d) drives.set(n, (d = new Map()))
      if (level == null) d.delete(src)
      else d.set(src, level ? 1 : 0)
      const g = gpioOfPin(n)
      if (rp && g != null && !last[n]?.out) setInput(g, inputLevel(n))
    },
    level: (n) => (last[n]?.out ? last[n].lv : inputLevel(n)),
    driven: (n) => !!last[n]?.out,
    pinDdrOut: (n) => (last[n]?.out ? last[n].lv : null),
  }
  const models = createModels(host, api, PY_MODELS)
  const soft = createSoftBuses(host, api, models)
  quiet = new Set(soft.flatMap((b) => [b.sda, b.scl]))
  // pino RX de uma UART por hardware: os bytes do módulo entram direto no recetor
  const uartRx = (n) => {
    const g = gpioOfPin(n)
    if (g == null || (g & 3) !== 1 || rp.gpio[g].functionSelect !== F_UART) return null
    const u = rp.uart[uartOf(g)]
    return { rxEnable: u.enabled, writeByte: (b) => u.feedByte(b) }
  }
  const uart = createUartBridge(host, api, () => [], uartRx)

  build()

  // ---------- formas de onda → estado dos pinos (PWM, servo, buzzer) ----------
  function updateWaves(simUs) {
    for (const [n, pin] of pins.entries()) {
      if (pin.mode !== 'OUTPUT') continue
      const hwPwm = rp.gpio[gpioOfPin(n) ?? 0].functionSelect === F_PWM
      let c = wave.classify(n, simUs)
      // sinais lentos feitos por software (piscar, passo a passo): o circuito segue-os ms a ms
      let tone = 0
      if (c?.kind === 'pwm' && c.freq < 400 && !hwPwm) {
        if (c.duty > 0.35 && c.duty < 0.65 && c.freq >= 20) tone = Math.round(c.freq)
        c = null
      }
      if (c) {
        const duty = Math.round(c.duty * 1000) / 1000
        if (!pin.pwm || Math.abs(pin.duty - duty) > 0.004 || Math.abs((pin.freq || 0) - c.freq) > c.freq * 0.02) host.touch()
        pin.pwm = duty > 0 && duty < 1
        pin.duty = duty
        pin.out = duty > 0 ? 1 : 0
        pin.freq = Math.round(c.freq * 10) / 10
        pin.tone = c.kind === 'pwm' && duty > 0.35 && duty < 0.65 && c.freq >= 20 ? Math.round(c.freq) : 0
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
        pin.pwm = false
        pin.duty = 0
        pin.out = last[n]?.lv ?? 0
        servoUs.delete(n)
        servoOut.delete(n)
        host.touch()
      }
      pin.tone = tone
      pin.freq = tone
    }
  }

  // flash atual: o que o programa gravou (dados.csv…) fica depois de um RESET, como na placa
  const restart = (simUs) => {
    flash = rp.flash.slice(0, flash.length)
    for (const p of pins) Object.assign(p, { mode: 'INPUT', out: 0, duty: 0, pwm: false, tone: 0, freq: 0 })
    servoUs.clear()
    servoOut.clear()
    base = simUs
    drives.clear()
    build()
    models.reset()
    for (const b of soft) b.reset()
    uart.reset()
    host.touch()
  }

  return {
    models,
    reset: restart,
    // avança o chip até ao instante simUs (µs da simulação)
    run(simUs) {
      models.step(simUs - 1000)
      uart.step(simUs - 1000)
      refreshInputs()
      chip.run((simUs - base) * 1000, () => reboot)
      if (reboot) restart(nowUs())
      updateWaves(simUs)
    },
    // o Monitor Série envia "\n"; o REPL e o input() esperam "\r", como o de um terminal
    serialInput: (bytes) => chip.type(bytes.map((b) => (b === 10 ? 13 : b))),
    get pc() {
      return rp.core.PC
    },
  }
}
