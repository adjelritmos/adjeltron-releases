// Memória flash SPI da Pico (W25Q16, 2 MB) para o rp2040js. O rp2040js só lê a flash (XIP);
// apagar e programar faz-se pelas rotinas da ROM, que falam com o chip byte a byte pelo SSI com
// o CS forçado no IO_QSPI. Sem isto, open('dados.csv', 'w') no MicroPython dá OSError.
// Só intervém enquanto a ROM tem o CS forçado (LOW: o chip ouve; HIGH: relógios em vazio, usados
// para sair do modo XIP); o resto (boot2) segue para o SSI original do rp2040js.
const SSI = 0x18000
const IO_QSPI = 0x40018

const SS_CTRL = 0x0c // GPIO_QSPI_SS_CTRL: OUTOVER nos bits 9:8 (2 = LOW, 3 = HIGH)
const TXFLR = 0x20
const RXFLR = 0x24
const SR = 0x28
const DR0 = 0x60
const SR_IDLE = 0x02 | 0x04 // TFNF | TFE
const SR_RFNE = 0x08

const UNIQUE_ID = [0xe6, 0x61, 0x41, 0x04, 0x03, 0x2d, 0x4c, 0x2a]
const ERASE = { 0x20: 4096, 0x52: 32768, 0xd8: 65536 }

// o chip: recebe os bytes de uma transação (CS a LOW) e devolve o que sai em MISO
function createChip(flash, size) {
  let cmd = null
  let n = 0 // bytes recebidos depois do comando
  let addr = 0
  let wel = false // write enable latch
  let page = null
  return {
    begin() {
      cmd = null
      n = 0
      addr = 0
      page = null
    },
    byte(b) {
      if (cmd == null) {
        cmd = b
        if (b === 0x06) wel = true
        else if (b === 0x04) wel = false
        return 0xff
      }
      const i = n++
      if (cmd === 0x05) return wel ? 0x02 : 0 // nunca ocupado: as escritas são imediatas
      if (cmd === 0x35) return 0x02 // QE
      if (cmd === 0x9f) return [0xef, 0x40, 0x15][i] ?? 0
      if (cmd === 0x4b) return i < 4 ? 0xff : UNIQUE_ID[(i - 4) & 7]
      if (cmd === 0x02 || cmd === 0x03 || ERASE[cmd]) {
        if (i < 3) addr = (addr << 8) | b
        else if (cmd === 0x03) return flash[(addr + i - 3) % size]
        else if (cmd === 0x02) (page ||= []).push(b)
      }
      return 0xff
    },
    // CS a HIGH: é aqui que o chip executa o apagar/programar
    end() {
      if (!wel) return
      if (ERASE[cmd] && n >= 3) {
        const a = (addr % size) & ~(ERASE[cmd] - 1)
        flash.fill(0xff, a, a + ERASE[cmd])
        wel = false
      } else if (cmd === 0x02 && page) {
        const base = (addr % size) & ~0xff
        // só passa bits de 1 para 0 e dá a volta dentro da página de 256 bytes, como no chip
        page.forEach((b, k) => (flash[base + ((addr + k) & 0xff)] &= b))
        wel = false
      }
    },
  }
}

export function attachFlash(rp, size) {
  const chip = createChip(rp.flash, size)
  const ssi = rp.peripherals[SSI]
  const regs = new Uint32Array(0x1000 / 4) // IO_QSPI: só guarda o que se escreve
  let forced = false // CS comandado à mão pela ROM
  let selected = false // … e a LOW
  let rx = []

  const readSsi = ssi.readUint32.bind(ssi)
  const writeSsi = ssi.writeUint32.bind(ssi)
  ssi.readUint32 = (o) => {
    if (forced) {
      if (o === TXFLR) return 0
      if (o === RXFLR) return rx.length
      if (o === SR) return SR_IDLE | (rx.length ? SR_RFNE : 0)
      if (o === DR0) return rx.shift() ?? 0
    }
    return readSsi(o)
  }
  ssi.writeUint32 = (o, v) => {
    if (forced && o === DR0) return void rx.push(selected ? chip.byte(v & 0xff) : 0xff)
    writeSsi(o, v)
  }

  rp.peripherals[IO_QSPI] = {
    readUint32: (o) => regs[(o & 0xfff) >> 2],
    writeUint32Atomic(o, v, type) {
      const i = o >> 2
      const old = regs[i]
      regs[i] = type === 1 ? old ^ v : type === 2 ? old | v : type === 3 ? old & ~v : v
      if (o !== SS_CTRL) return
      const over = (regs[i] >> 8) & 3
      forced = over >= 2
      const low = over === 2
      if (low === selected) return
      selected = low
      rx = []
      if (low) chip.begin()
      else chip.end()
    },
  }
}
