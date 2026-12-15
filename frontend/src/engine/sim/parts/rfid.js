// Kit RFID de 13,56 MHz: leitor MFRC522 (RC522), cartão e porta-chaves MIFARE Classic 1K.
//
// Os cartões (peças rfidCard / rfidTag) não têm pinos: estão "no campo" do leitor quando ficam a
// menos de RFID_RANGE cm da antena (posição real no mundo 3D: o cartão agarrado com o rato e
// aproximado do leitor, ou pousado em cima dele). input.on (só nos ensaios automáticos) põe-no no
// campo sem o mexer. Cada cartão segue a máquina de estados da ISO 14443-3 (IDLE → READY → ACTIVE →
// HALT; volta a IDLE ao sair do campo ou com um comando inválido) e tem 1 KB de memória (16 setores
// × 4 blocos × 16 bytes; bloco 0 = UID + BCC + SAK + ATQA; o último de cada setor = chave A, bits de
// acesso e chave B, de fábrica FF FF FF FF FF FF).
//
// Duas camadas sobre os mesmos cartões:
//  - piccFrame(): uma trama no ar (REQA/WUPA, anticolisão, SELECT, HLTA, READ, WRITE) → resposta,
//    usada pela biblioteca MFRC522 do tradutor (libs/MFRC522.js);
//  - pinProto(): o chip MFRC522 ao nível dos registos SPI, para a emulação real (avr8js) com a
//    biblioteca MFRC522 verdadeira: CommandReg, FIFO, ComIrqReg, BitFramingReg, ControlReg,
//    CalcCRC (CRC_A), MFAuthent (Status2Reg.MFCrypto1On), VersionReg = 0x92 (v2.0).
import { RFID_ANTENNA, RFID_RANGE } from '../../../../../shared/parts/rfid.js'
import * as i18n from '../../../../../shared/i18n.js'

export const CARD_TYPES = new Set(['rfidCard', 'rfidTag'])
const RANGE = { rfidCard: RFID_RANGE, rfidTag: 3 }
const DEFAULT_UID = { rfidCard: [0xe2, 0x91, 0x7d, 0x4a], rfidTag: [0xa3, 0x5f, 0x1c, 0x0b] }
const SAK_1K = 0x08
const ATQA_1K = [0x04, 0x00]

export const hex = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')

// UID do painel ("E2 91 7D 4A", "e2917d4a"…) → 4 bytes; inválido → o de fábrica
export function parseUid(txt, type = 'rfidCard') {
  const h = String(txt || '').replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '')
  if (h.length !== 8) return DEFAULT_UID[type] || DEFAULT_UID.rfidCard
  return [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2), 16))
}

// CRC_A da ISO 14443-3 (valor inicial 0x6363), byte baixo primeiro
export function crcA(bytes) {
  let crc = 0x6363
  for (const b0 of bytes) {
    let b = (b0 ^ (crc & 0xff)) & 0xff
    b = (b ^ (b << 4)) & 0xff
    crc = ((crc >> 8) ^ (b << 8) ^ (b << 3) ^ (b >> 4)) & 0xffff
  }
  return [crc & 0xff, crc >> 8]
}
const withCrc = (bytes) => [...bytes, ...crcA(bytes)]
const crcOk = (bytes) => {
  if (bytes.length < 3) return false
  const [l, h] = crcA(bytes.slice(0, -2))
  return bytes.at(-2) === l && bytes.at(-1) === h
}

// estado de um cartão (no `s` persistente da peça): memória, estado ISO e setor autenticado
export function cardState(env, card) {
  const s = env.state(card.id)
  const uid = parseUid(card.config?.uid, card.type)
  const key = hex(uid)
  if (!s.mem || s.memUid !== key) {
    const m = new Uint8Array(1024)
    const bcc = uid.reduce((a, b) => a ^ b, 0)
    m.set([...uid, bcc, SAK_1K, ...ATQA_1K, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69], 0)
    for (let sec = 0; sec < 16; sec++) m.set([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x07, 0x80, 0x69, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], (sec * 4 + 3) * 16)
    Object.assign(s, { mem: m, memUid: key, picc: 'idle', auth: -1, writing: -1 })
  }
  s.uid = uid
  return s
}

// cartão no campo do leitor (o mais perto da antena) ou null. Os que saíram do campo voltam a IDLE.
export function cardInField(env, reader) {
  let best = null
  let bestD = Infinity
  const ant = safePoint(env, reader.id, RFID_ANTENNA)
  for (const p of env.parts || []) {
    if (!CARD_TYPES.has(p.type)) continue
    const held = !!env.input(p.id)?.on
    let d = Infinity
    if (ant) {
      const c = safePoint(env, p.id, [0, 0, 0])
      if (c) d = Math.hypot(c[0] - ant[0], c[1] - ant[1], c[2] - ant[2])
    }
    const inside = held || d <= (RANGE[p.type] || RFID_RANGE)
    const s = env.state(p.id)
    if (!inside) {
      if (s.inField) Object.assign(s, { picc: 'idle', auth: -1, writing: -1 })
      s.inField = false
      continue
    }
    s.inField = true
    const dd = held ? -1 : d
    if (dd < bestD) {
      bestD = dd
      best = p
    }
  }
  return best
}
function safePoint(env, id, local) {
  try {
    const v = env.worldPoint?.(id, local)
    return v ? [v.x ?? v[0], v.y ?? v[1], v.z ?? v[2]] : null
  } catch {
    return null
  }
}

// uma trama do leitor para o cartão no campo → { data: bytes, bits (válidos no último, 0 = 8) } |
// null (sem resposta: o leitor acaba por dar timeout)
export function piccFrame(env, reader, tx, txBits = 0) {
  const card = cardInField(env, reader)
  if (!card) return null
  const s = cardState(env, card)
  const ack = (v) => ({ data: [v], bits: 4 })
  const idle = () => {
    s.picc = 'idle'
    s.auth = -1
    s.writing = -1
    return null
  }
  // REQA / WUPA (7 bits)
  if (tx.length === 1 && txBits === 7) {
    if (tx[0] === 0x26 && s.picc === 'idle') return (s.picc = 'ready'), { data: ATQA_1K, bits: 0 }
    if (tx[0] === 0x52 && (s.picc === 'idle' || s.picc === 'halt')) return (s.picc = 'ready'), { data: ATQA_1K, bits: 0 }
    if (s.picc === 'active') idle() // comando inválido no estado ACTIVE → IDLE (sem resposta)
    return null
  }
  // escrita em dois passos: depois do ACK ao WRITE chegam os 16 bytes + CRC
  if (s.writing >= 0) {
    const blk = s.writing
    s.writing = -1
    if (tx.length !== 18 || !crcOk(tx)) return idle()
    s.mem.set(tx.slice(0, 16), blk * 16)
    env.live(card.id).writes = (env.live(card.id).writes || 0) + 1
    return ack(0x0a)
  }
  if (s.picc === 'ready' && tx[0] === 0x93) {
    // anticolisão do nível 1 (NVB 0x20): UID + BCC
    if (tx.length === 2 && tx[1] === 0x20) return { data: [...s.uid, s.uid.reduce((a, b) => a ^ b, 0)], bits: 0 }
    // SELECT (NVB 0x70 + UID + BCC + CRC): SAK + CRC
    if (tx.length === 9 && tx[1] === 0x70 && crcOk(tx) && s.uid.every((b, i) => tx[2 + i] === b)) {
      s.picc = 'active'
      return { data: withCrc([SAK_1K]), bits: 0 }
    }
    return idle()
  }
  if (s.picc !== 'active') return null
  // HLTA (50 00 + CRC): sem resposta
  if (tx.length === 4 && tx[0] === 0x50 && tx[1] === 0x00 && crcOk(tx)) {
    s.picc = 'halt'
    s.auth = -1
    return null
  }
  // READ (30 bloco + CRC) e WRITE (A0 bloco + CRC): só no setor autenticado
  if (tx.length === 4 && (tx[0] === 0x30 || tx[0] === 0xa0) && crcOk(tx)) {
    const blk = tx[1]
    if (blk > 63 || s.auth !== Math.floor(blk / 4)) return ack(0x04) // NAK: sem autenticação
    if (tx[0] === 0x30) return { data: withCrc([...s.mem.slice(blk * 16, blk * 16 + 16)]), bits: 0 }
    if (blk === 0) return ack(0x04) // bloco do fabricante: só de leitura
    s.writing = blk
    return ack(0x0a)
  }
  return idle()
}

// autenticação MIFARE (comando MFAuthent do leitor): [60|61, bloco, chave×6, UID×4] → true/false
export function piccAuth(env, reader, buf) {
  const card = cardInField(env, reader)
  if (!card) return false
  const s = cardState(env, card)
  const [cmd, blk] = buf
  if (s.picc !== 'active' || blk > 63 || !s.uid.every((b, i) => buf[8 + i] === b)) return false
  const t = (Math.floor(blk / 4) * 4 + 3) * 16
  const key = cmd === 0x61 ? s.mem.slice(t + 10, t + 16) : s.mem.slice(t, t + 6)
  if (!key.every((b, i) => buf[2 + i] === b)) {
    // chave errada: o cartão volta a IDLE (é preciso selecioná-lo outra vez)
    Object.assign(s, { picc: 'idle', auth: -1 })
    return false
  }
  s.auth = Math.floor(blk / 4)
  return true
}

export const cardUidOf = (env, reader) => {
  const c = cardInField(env, reader)
  return c ? hex(parseUid(c.config?.uid, c.type)) : null
}

// ---------- chip MFRC522 ao nível dos registos (emulação real) ----------
const REG = { Command: 0x01, ComIEn: 0x02, DivIEn: 0x03, ComIrq: 0x04, DivIrq: 0x05, Error: 0x06, Status1: 0x07, Status2: 0x08, FIFOData: 0x09, FIFOLevel: 0x0a, Control: 0x0c, BitFraming: 0x0d, Coll: 0x0e, TxControl: 0x14, CRCResultH: 0x21, CRCResultL: 0x22, Version: 0x37 }
const CMD = { Idle: 0x00, CalcCRC: 0x03, Transceive: 0x0c, MFAuthent: 0x0e, SoftReset: 0x0f }

function mfrc522Chip(ctx) {
  const regs = new Uint8Array(64)
  let fifo = []
  let phase = 0
  let ready = null // byte lido antes do tempo por peek()
  let addr = 0
  let read = false
  const reset = () => {
    regs.fill(0)
    Object.assign(regs, { [REG.Command]: 0x20, [REG.ComIEn]: 0x80, [REG.ComIrq]: 0x14, [REG.Control]: 0x10, [REG.TxControl]: 0x80, [REG.Version]: 0x92, 0x11: 0x3f, 0x15: 0x00, 0x2a: 0x00 })
    fifo = []
  }
  reset()
  const env = ctx.env
  const reader = ctx.part
  const live = () => ctx.live || env.live(reader.id)
  const field = () => (regs[REG.TxControl] & 0x03) !== 0
  const run = (cmd) => {
    regs[REG.Command] = (regs[REG.Command] & 0xf0) | cmd
    if (cmd === CMD.SoftReset) {
      reset()
      regs[REG.Command] = 0x00 // acabou o reset (PowerDown a 0)
      return
    }
    if (cmd === CMD.CalcCRC) {
      const [l, h] = crcA(fifo)
      regs[REG.CRCResultL] = l
      regs[REG.CRCResultH] = h
      regs[REG.DivIrq] |= 0x04 // CRCIRq
      return
    }
    if (cmd === CMD.MFAuthent) {
      const ok = field() && piccAuth(env, reader, fifo.slice(0, 12))
      fifo = []
      if (ok) {
        regs[REG.Status2] |= 0x08 // MFCrypto1On
        regs[REG.ComIrq] |= 0x10 // IdleIRq
      } else regs[REG.ComIrq] |= 0x01 // TimerIRq (o cartão não responde)
      regs[REG.Command] &= 0xf0
    }
  }
  // StartSend com o comando Transceive: a trama vai para o cartão; a resposta fica no FIFO
  const transceive = () => {
    const bits = regs[REG.BitFraming] & 0x07
    const tx = fifo.slice()
    fifo = []
    const r = field() ? piccFrame(env, reader, tx, bits) : null
    regs[REG.Error] = 0
    if (!r) {
      regs[REG.ComIrq] |= 0x41 // TxIRq + TimerIRq: sem resposta
      return
    }
    fifo = r.data.slice()
    regs[REG.Control] = (regs[REG.Control] & 0xf8) | (r.bits & 0x07)
    regs[REG.ComIrq] |= 0x70 // TxIRq + RxIRq + IdleIRq
    const L = live()
    if (r.data.length === 5 && tx[0] === 0x93 && tx[1] === 0x20) {
      L.last = hex(r.data.slice(0, 4))
      L.reads = (L.reads || 0) + 1
    }
  }
  const readReg = (a) => {
    if (a === REG.FIFOData) return fifo.length ? fifo.shift() : 0
    if (a === REG.FIFOLevel) return Math.min(64, fifo.length)
    return regs[a]
  }
  const writeReg = (a, v) => {
    switch (a) {
      case REG.Command:
        return run(v & 0x0f)
      case REG.ComIrq:
      case REG.DivIrq:
        // bit 7 (Set1): 1 põe a 1 os bits marcados, 0 limpa-os
        if (v & 0x80) regs[a] |= v & 0x7f
        else regs[a] &= ~(v & 0x7f)
        return
      case REG.FIFOData:
        if (fifo.length < 64) fifo.push(v)
        return
      case REG.FIFOLevel:
        if (v & 0x80) fifo = [] // FlushBuffer
        return
      case REG.BitFraming:
        regs[a] = v & 0x7f
        if (v & 0x80 && (regs[REG.Command] & 0x0f) === CMD.Transceive) transceive()
        return
      case REG.Status2:
        regs[a] = (regs[a] & ~0x08) | (v & 0x08) // PCD_StopCrypto1 limpa MFCrypto1On
        if (!(v & 0x08)) for (const p of env.parts || []) if (CARD_TYPES.has(p.type)) env.state(p.id).auth = -1
        return
      case REG.Version:
        return
      default:
        regs[a] = v
    }
  }
  // CS (SDA) sobe/desce: nova transação (o 1.º byte é o endereço)
  ctx.watch('SDA', () => {
    phase = 0
    ready = null
  })
  return {
    reset,
    spi: {
      cs: 'SDA',
      peek: () => (phase && read ? (ready ??= readReg(addr)) : 0), // SoftSPI: o byte já está pronto
      byte(b) {
        if (phase === 0) {
          phase = 1
          addr = (b >> 1) & 0x3f
          read = !!(b & 0x80)
          return 0
        }
        if (read) {
          const v = ready ?? readReg(addr)
          ready = null
          addr = (b >> 1) & 0x3f // o byte seguinte de uma leitura em série é o próximo endereço
          return v
        }
        writeReg(addr, b)
        return 0
      },
    },
  }
}

const mfrc522 = {
  type: 'mfrc522',
  stamp({ cond, s }) {
    if (s.damaged) return cond('3.3V', 'GND', 1 / 20)
    cond('3.3V', 'GND', 1 / 130) // ~25 mA com a antena ligada
  },
  update({ vd, set, s }) {
    const v = vd('3.3V', 'GND')
    set('powered', v >= 2.5 && v <= 4.4 && !s.damaged)
  },
  step({ s, vd, dt, log, part }) {
    const v = vd('3.3V', 'GND')
    if (v > 4.2 && !s.damaged) {
      s.overT = (s.overT || 0) + dt
      if (!s._warn5) {
        s._warn5 = true
        log(i18n.m(`⚠ ${part.label || 'RC522'}: ${v.toFixed(1)} V no pino 3.3V (máx. 3,6 V) — o MFRC522 é de 3,3 V e está a aquecer. Ligue-o ao 3.3V da placa, não ao 5V.`, `⚠ ${part.label || 'RC522'}: ${v.toFixed(1)} V on the 3.3V pin (max 3.6 V) — the MFRC522 is a 3.3 V chip and is heating up. Connect it to the board's 3.3V, not 5V.`), 'warn')
      }
      if (s.overT > 3) {
        s.damaged = true
        log(i18n.m(`💥 ${part.label || 'RC522'} queimado: esteve ${v.toFixed(1)} V no pino 3.3V. Deixa de ler cartões.`, `💥 ${part.label || 'RC522'} burned out: it had ${v.toFixed(1)} V on the 3.3V pin. It no longer reads cards.`), 'error')
      }
    } else s.overT = 0
  },
  output({ s, live, env, part }) {
    live.powered = !!s.powered && !s.damaged
    live.damaged = !!s.damaged
    live.near = live.powered && env ? cardUidOf(env, part) : null
  },
  diagnose({ part, isC, vd, name, issues, nets }) {
    const v = vd('3.3V', 'GND')
    if (v > 4.2) issues.push({ level: 'error', msg: i18n.m(`${name}: ${v.toFixed(1)} V no pino 3.3V — o MFRC522 é de 3,3 V (máx. 3,6 V) e queima. Ligue 3.3V ao pino 3.3V (ou 3V3) da placa.`, `${name}: ${v.toFixed(1)} V on the 3.3V pin — the MFRC522 is a 3.3 V chip (max 3.6 V) and burns out. Connect 3.3V to the board's 3.3V (or 3V3) pin.`), parts: [part.id] })
    else if (v < 2.5) issues.push({ level: 'warn', msg: i18n.m(`${name} sem alimentação: 3.3V → 3.3V da placa e GND → GND.`, `${name} has no power: 3.3V → the board's 3.3V and GND → GND.`), parts: [part.id] })
    const miss = ['SDA', 'SCK', 'MOSI', 'MISO'].filter((p) => !isC(p))
    if (miss.length) issues.push({ level: 'info', msg: i18n.m(`${name}: faltam fios no SPI (${miss.join(', ')}). No Uno: SDA → D10, SCK → D13, MOSI → D11, MISO → D12, RST → D9.`, `${name}: SPI wires missing (${miss.join(', ')}). On the Uno: SDA → D10, SCK → D13, MOSI → D11, MISO → D12, RST → D9.`), parts: [part.id] })
    void nets
  },
  pinProto: (ctx) => mfrc522Chip(ctx),
}

// cartão e porta-chaves: sem eletrónica; `live.near` acende o realce no 3D/2D
const card = (type) => ({
  type,
  // na emulação real também: quem fala com o cartão é o chip do leitor (pinProto do mfrc522)
  pinProto: () => null,
  output({ live, env, part }) {
    if (!env) return
    live.near = !!env.state(part.id).inField
  },
})

export default [mfrc522, card('rfidCard'), card('rfidTag')]
