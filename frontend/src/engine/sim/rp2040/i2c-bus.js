// Dispositivos I2C vistos pela Pico emulada: abre uma transação com a peça que está no endereço e
// nos pinos pedidos (modelos de avr/protocols ou o gancho i2c das peças), seja pelo I2C por
// hardware (runner.js) ou pelo SoftI2C (soft-bus.js).
import { i2cDevice } from '../libs/_i2c.js'

const BLOCK = 32

export function openI2c(host, models, { addr, read, sda, scl }) {
  host.env.i2cPins = { sda, scl } // barramento que a pesquisa das peças deve usar
  const model = models.twiDevice(addr)
  let write
  let readN
  let state = null // estado da peça: para ler em blocos sem avançar mais do que o pedido
  if (model) {
    write = (b) => model.write(b)
    readN = (n) => model.read(n)
    state = model.state || null
  } else {
    const d = i2cDevice(host.env, addr)
    // (uma peça com modelo só responde no endereço do modelo: o VL53L0X muda-o por programa)
    if (!d || models.list.some((x) => x.part.id === d.part.id && x.m.i2c)) return null
    const B = host.behaviors[d.part.type]
    write = d.write
    readN = d.read
    if (B?.i2c) state = host.env.state(d.part.id)
  }
  const sent = []
  let out = null
  let pos = 0
  let snap = null
  const fill = () => {
    snap = state && { ...state }
    out = readN(BLOCK) || []
    pos = 0
  }
  // o bloco foi lido de uma vez (dados coerentes): repõe a peça e volta a ler só os bytes usados
  const settle = () => {
    if (!snap) return
    Object.assign(state, snap)
    if (pos) readN(pos)
    snap = null
  }
  return {
    write: (b) => void sent.push(b),
    read() {
      if (!out || pos >= BLOCK) {
        settle()
        fill()
      }
      return (out[pos++] ?? 0xff) & 0xff
    },
    close() {
      if (read) settle()
      else if (sent.length) write(sent)
    },
  }
}
