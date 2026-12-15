// Barramentos feitos por software nos pinos (machine.SoftI2C e machine.SoftSPI): os flancos que o
// MicroPython gera são descodificados aqui e entregues às mesmas peças do I2C/SPI por hardware.
import { SPI_PINS } from '../avr/protocols/index.js'
import { openI2c } from './i2c-bus.js'


// ---------- SoftI2C: um escravo por par de pinos SDA/SCL que tenha peças I2C ----------
function softI2c(host, api, models, sda, scl) {
  const SRC = `softi2c${sda}`
  let d = 1 // nível das linhas comandado pela placa (solta = 1 pelo pull-up do módulo)
  let c = 1
  let dev = null
  let phase = 'idle' // idle | addr | write | read
  let n = 0 // bits do byte atual
  let byte = 0
  let pullSda = false
  const setSda = (lv) => {
    pullSda = lv === 0
    api.drive(sda, SRC, lv === 0 ? 0 : 1)
  }
  const close = () => {
    dev?.close()
    dev = null
    phase = 'idle'
    setSda(1)
  }
  const onSda = (v) => {
    if (v === d) return
    d = v
    if (c !== 1 || pullSda) return
    if (v === 0) {
      // START (ou START repetido)
      close()
      phase = 'addr'
      n = byte = 0
    } else if (phase !== 'idle') close() // STOP
  }
  const onScl = (v) => {
    if (v === c) return
    c = v
    if (phase === 'idle') return
    if (v === 1) {
      // bit na subida do relógio (o 9.º é o ACK)
      if (n < 8) {
        if (phase !== 'read') byte = (byte << 1) | d
      } else if (phase === 'read' && d === 1) phase = 'done' // NACK da placa: acabou a leitura
      n++
      return
    }
    // descida do relógio: a peça muda a linha
    if (phase === 'done') return setSda(1)
    if (n === 8) {
      if (phase === 'read') return setSda(1) // solta a linha para o ACK da placa
      if (phase === 'addr') {
        const read = !!(byte & 1)
        dev = openI2c(host, models, { addr: byte >> 1, read, sda, scl })
        phase = !dev ? 'nack' : read ? 'toRead' : 'write'
      } else if (phase === 'write') dev.write(byte)
      setSda(phase === 'nack' ? 1 : 0)
      return
    }
    if (n >= 9) {
      n = 0
      byte = 0
      if (phase === 'nack') return void close()
      if (phase === 'toRead') phase = 'read'
      if (phase === 'read') byte = dev.read()
      else return setSda(1)
    }
    if (phase === 'read') setSda((byte >> (7 - n)) & 1)
  }
  api.watch(sda, (lv) => onSda(lv === 0 ? 0 : 1))
  api.watch(scl, (lv) => onScl(lv === 0 ? 0 : 1))
  const idle = () => {
    api.drive(sda, SRC, 1)
    api.drive(scl, SRC, 1)
  }
  idle()
  return {
    reset() {
      d = c = 1
      dev = null
      phase = 'idle'
      pullSda = false
      idle()
    },
  }
}

// ---------- SoftSPI: só para as peças que não descodificam elas próprias os pinos ----------
function softSpi(api, entry) {
  const { ctx, m, part } = entry
  const has = (names) => names.find((id) => id !== (m.spi.cs || 'CS') && ctx.pins(id).length)
  const sck = has(SPI_PINS.sck)
  const mosi = has(SPI_PINS.mosi)
  const miso = has(SPI_PINS.miso)
  const cs = m.spi.cs || 'CS'
  if (!sck || !mosi || part.type === 'max7219') return
  let byte = 0
  let n = 0
  let out = 0xff
  const on = () => ctx.level(cs) === 0 && ctx.powered()
  // a peça põe o bit em MISO na descida do relógio (o primeiro, quando CS desce)
  const put = () => {
    if (!miso) return
    if (n === 0 && m.spi.peek) out = m.spi.peek()
    ctx.drive(miso, m.spi.out ? m.spi.out() : m.spi.peek ? (out >> (7 - n)) & 1 : null)
  }
  ctx.watch(cs, (lv) => {
    byte = n = 0
    if (lv === 0 && on()) put()
    else if (miso) ctx.drive(miso, null)
  })
  ctx.watch(sck, (lv) => {
    if (!on()) return
    if (lv !== 1) return put()
    const bit = ctx.level(mosi) ? 1 : 0
    if (m.spi.clock) return void (n = (n + 1) & 7, m.spi.clock(bit))
    byte = ((byte << 1) | bit) & 0xff
    if (++n < 8) return
    m.spi.byte(byte)
    byte = n = 0
  })
}

export function createSoftBuses(host, api, models) {
  const { circuit, arduino, prof } = host
  const list = []
  if (!arduino) return list
  const { nets } = circuit
  const netPins = new Map() // rede → pinos da placa
  prof.pins.forEach((id, n) => {
    if (!id) return
    const net = nets.netOf(arduino.id, id)
    if (!netPins.has(net)) netPins.set(net, [])
    netPins.get(net).push(n)
  })
  const seen = new Set()
  for (const p of host.parts) {
    const pins = host.defs[p.type]?.pins || []
    if (p.id === arduino.id || !pins.some((x) => x.id === 'SDA') || !pins.some((x) => x.id === 'SCL')) continue
    const [sda] = netPins.get(nets.netOf(p.id, 'SDA')) || []
    const [scl] = netPins.get(nets.netOf(p.id, 'SCL')) || []
    if (sda == null || scl == null || seen.has(`${sda},${scl}`)) continue
    seen.add(`${sda},${scl}`)
    list.push({ sda, scl, ...softI2c(host, api, models, sda, scl) })
  }
  for (const x of models.list) if (x.m.spi) softSpi(api, x)
  return list
}
