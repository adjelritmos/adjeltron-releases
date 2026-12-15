// O RP2040 (rp2040js) pronto a arrancar o MicroPython: ROM, flash, consola USB e o ciclo de
// execução. Usado pela simulação (runner.js) e pela verificação de sintaxe (check.js).
import { RP2040, USBCDC, ConsoleLogger, LogLevel } from 'rp2040js'
import { bootromB1 } from './bootrom.js'
import { createRomFloat } from './rom-float.js'
import { attachFlash } from './flash.js'
import { FLASH_SIZE } from './image.js'

const FLASH_BASE = 0x10000000
const romFloat = createRomFloat(bootromB1)
const WATCHDOG = 0x40058

// O rp2040js considera o TX da UART sempre pronto a interromper; o driver do MicroPython, que limpa
// essa interrupção e espera pela seguinte, ficava preso nela. No chip só há uma por cada envio.
const UART_TX = 1 << 5
function fixUart(u) {
  u.checkInterrupts = () => u.rp2040.setInterrupt(u.irq, !!(u.interruptStatus & u.interruptMask))
  const write = u.writeUint32.bind(u)
  u.writeUint32 = (o, v) => {
    write(o, v)
    if (o !== 0) return
    u.interruptStatus |= UART_TX
    u.checkInterrupts()
  }
}

// O I2C do rp2040js dá o byte por enviado (TX_EMPTY) quando o tira da fila. No chip é só quando ele
// acaba de sair; sem isso, o SDK desliga o I2C a meio de um readfrom_mem() e dá ETIMEDOUT.
const I2C_TX_EMPTY = 1 << 4
function fixI2c(bus) {
  const raise = bus.setInterrupts.bind(bus)
  const done = bus.completeWrite.bind(bus)
  let pending = false
  bus.setInterrupts = (mask) => {
    if (mask === I2C_TX_EMPTY && bus.busy) pending = true
    else raise(mask)
  }
  bus.completeWrite = (ack) => {
    if (pending) raise(I2C_TX_EMPTY)
    pending = false
    done(ack)
  }
  // sem resposta (NACK): a fila é esvaziada, e também aí o SDK espera por TX_EMPTY (EIO, não ETIMEDOUT)
  const abort = bus.abort.bind(bus)
  bus.abort = (reason) => {
    pending = false
    abort(reason)
    raise(I2C_TX_EMPTY)
  }
  const read = bus.completeRead.bind(bus)
  bus.completeRead = (v) => {
    if (pending) raise(I2C_TX_EMPTY)
    pending = false
    read(v)
  }
}

// onText(bytes): o que o programa escreve na consola (USB-CDC, como no Thonny)
// onReboot(): machine.reset() ou o watchdog (WDT)
export function createChip(flash, { onText, onReboot } = {}) {
  const rp = new RP2040()
  rp.logger = new ConsoleLogger(LogLevel.Error, false)
  rp.loadBootrom(bootromB1)
  rp.flash.set(flash)
  attachFlash(rp, FLASH_SIZE)
  rp.uart.forEach(fixUart)
  rp.i2c.forEach(fixI2c)

  // consola: o MicroPython só a abre quando um "computador" liga a porta USB
  const cdc = new USBCDC(rp.usbCtrl)
  let usbReady = false
  const rx = []
  cdc.onDeviceConnected = () => (usbReady = true)
  cdc.onSerialData = (buf) => onText?.(buf)
  rp.peripherals[WATCHDOG].onWatchdogTrigger = () => onReboot?.()

  // PIO: o rp2040js avança-as num setTimeout, fora do tempo simulado. Aqui andam com o relógio do
  // CPU, cada máquina com o seu divisor e os ciclos de espera de cada instrução ([n]).
  const machines = []
  for (const pio of rp.pio) {
    pio.run = () => {}
    for (const sm of pio.machines) machines.push({ pio, sm, acc: 0 })
  }
  function stepPio(cycles) {
    for (const m of machines) {
      if (!m.sm.enabled) continue
      const div = (m.sm.clockDivInt || 65536) + m.sm.clockDivFrac / 256
      m.acc += cycles
      while (m.acc >= div) {
        const before = m.sm.cycles
        m.sm.step()
        m.acc -= div * Math.max(1, m.sm.cycles - before)
        m.pio.checkChangedPins()
        // parada à espera de algo de fora (FIFO, pino ou IRQ): o tempo de espera não se acumula
        if (m.sm.waiting) m.acc = Math.min(m.acc, 0)
      }
    }
  }
  const pioActive = () => !rp.pio[0].stopped || !rp.pio[1].stopped
  // com o CPU a dormir, só vale a pena avançar devagar se alguma máquina tiver trabalho
  const pioBusy = () => pioActive() && machines.some((m) => m.sm.enabled && !m.sm.waiting)

  rp.core.PC = FLASH_BASE
  const { core, clock } = rp

  return {
    rp,
    get nanos() {
      return clock.nanos
    },
    at(nanos, fn) {
      clock.createAlarm(fn).schedule(Math.max(1, nanos - clock.nanos))
    },
    type(bytes) {
      for (const b of bytes) rx.push(b)
      if (rx.length > 4096) rx.splice(0, rx.length - 4096)
    },
    // corre até `until` (ns do relógio do chip) ou até stop() devolver true
    run(until, stop) {
      if (usbReady) while (rx.length && !cdc.txFIFO.full) cdc.sendSerialByte(rx.shift())
      while (clock.nanos < until) {
        const ns = 1e9 / rp.clkSys
        if (core.waiting) {
          // a dormir (time.sleep → WFE): salta para o próximo alarme, sem passar do fim deste passo
          const next = clock.nextAlarm ? Math.max(0, clock.nextAlarm.nanos - clock.nanos) : Infinity
          let jump = Math.min(next, until - clock.nanos)
          if (pioBusy()) jump = Math.min(jump, ns * 4)
          clock.tick(jump)
          if (pioActive()) stepPio(jump / ns)
        } else {
          const cycles = (core.PC < 0x4000 && romFloat(core)) || core.executeInstruction()
          clock.tick(cycles * ns)
          if (pioActive()) stepPio(cycles)
        }
        if (stop?.()) return
      }
    },
  }
}
