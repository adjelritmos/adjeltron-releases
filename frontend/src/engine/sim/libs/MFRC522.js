// MFRC522.h (biblioteca de miguelbalboa): leitor RFID RC522 por SPI. Fala com os cartões do
// projeto pelas mesmas tramas que o chip simulado ao nível dos registos (sim/parts/rfid.js):
// REQA/WUPA, anticolisão + SELECT (com CRC_A), HLTA, autenticação MIFARE e READ/WRITE de blocos.
// Tempos como no chip: ~25 ms de timeout quando não há cartão (TReload da PCD_Init), ~1 ms por
// troca de tramas a 106 kbit/s.
import { piccFrame, piccAuth, crcA, hex } from '../parts/rfid.js'
import { hwSpi } from './Adafruit_ILI9341.js'
import * as i18n from '../../../../../shared/i18n.js'

const STATUS = { STATUS_OK: 0, STATUS_ERROR: 1, STATUS_COLLISION: 2, STATUS_TIMEOUT: 3, STATUS_NO_ROOM: 4, STATUS_INTERNAL_ERROR: 5, STATUS_INVALID: 6, STATUS_CRC_WRONG: 7, STATUS_MIFARE_NACK: 0xff }
const STATUS_NAME = ['Success.', 'Error in communication.', 'Collission detected.', 'Timeout in communication.', 'A buffer is not big enough.', 'Internal error in the code. Should not happen.', 'Invalid argument.', 'The CRC_A does not match.']
const PICC_TYPE = { PICC_TYPE_UNKNOWN: 0, PICC_TYPE_ISO_14443_4: 1, PICC_TYPE_ISO_18092: 2, PICC_TYPE_MIFARE_MINI: 3, PICC_TYPE_MIFARE_1K: 4, PICC_TYPE_MIFARE_4K: 5, PICC_TYPE_MIFARE_UL: 6, PICC_TYPE_MIFARE_PLUS: 7, PICC_TYPE_MIFARE_DESFIRE: 8, PICC_TYPE_TNP3XXX: 9, PICC_TYPE_NOT_COMPLETE: 0xff }
const TYPE_NAME = ['Unknown type', 'PICC compliant with ISO/IEC 14443-4', 'PICC compliant with ISO/IEC 18092 (NFC)', 'MIFARE Mini, 320 bytes', 'MIFARE 1KB', 'MIFARE 4KB', 'MIFARE Ultralight or Ultralight C', 'MIFARE Plus', 'MIFARE DESFire', 'MIFARE TNP3XXX']
const PICC_CMD = { PICC_CMD_REQA: 0x26, PICC_CMD_WUPA: 0x52, PICC_CMD_CT: 0x88, PICC_CMD_SEL_CL1: 0x93, PICC_CMD_SEL_CL2: 0x95, PICC_CMD_SEL_CL3: 0x97, PICC_CMD_HLTA: 0x50, PICC_CMD_MF_AUTH_KEY_A: 0x60, PICC_CMD_MF_AUTH_KEY_B: 0x61, PICC_CMD_MF_READ: 0x30, PICC_CMD_MF_WRITE: 0xa0, PICC_CMD_MF_DECREMENT: 0xc0, PICC_CMD_MF_INCREMENT: 0xc1, PICC_CMD_MF_RESTORE: 0xc2, PICC_CMD_MF_TRANSFER: 0xb0, PICC_CMD_UL_WRITE: 0xa2 }
// registos (como no .h: endereço << 1) e ganhos da antena
const REGS = { CommandReg: 0x01 << 1, ComIEnReg: 0x02 << 1, ComIrqReg: 0x04 << 1, DivIrqReg: 0x05 << 1, ErrorReg: 0x06 << 1, Status2Reg: 0x08 << 1, FIFODataReg: 0x09 << 1, FIFOLevelReg: 0x0a << 1, ControlReg: 0x0c << 1, BitFramingReg: 0x0d << 1, CollReg: 0x0e << 1, ModeReg: 0x11 << 1, TxControlReg: 0x14 << 1, TxASKReg: 0x15 << 1, RFCfgReg: 0x26 << 1, TModeReg: 0x2a << 1, TPrescalerReg: 0x2b << 1, VersionReg: 0x37 << 1 }
const GAIN = { RxGain_18dB: 0x00 << 4, RxGain_23dB: 0x01 << 4, RxGain_18dB_2: 0x02 << 4, RxGain_23dB_2: 0x03 << 4, RxGain_33dB: 0x04 << 4, RxGain_38dB: 0x05 << 4, RxGain_43dB: 0x06 << 4, RxGain_48dB: 0x07 << 4, RxGain_min: 0x00 << 4, RxGain_avg: 0x04 << 4, RxGain_max: 0x07 << 4 }
const CONSTS = { ...STATUS, ...PICC_TYPE, ...PICC_CMD, ...REGS, ...GAIN, MF_ACK: 0x0a, MF_KEY_SIZE: 6, UNUSED_PIN: 255 }

class MIFARE_Key {
  constructor() {
    this.keyByte = new Array(6).fill(0)
  }
}
class Uid {
  constructor() {
    this.size = 0
    this.uidByte = new Array(10).fill(0)
    this.sak = 0
  }
}
// ponteiros vindos do tradutor: &variável → { get v, set v }; &objeto → o próprio objeto
const isRef = (r) => r && typeof r === 'object' && 'v' in r && !('uidByte' in r) && !('keyByte' in r)
const deref = (r) => (isRef(r) ? r.v : r)
const setRef = (r, val) => {
  if (isRef(r)) r.v = val
}

export default {
  header: 'MFRC522.h',
  globals: {},
  classes: {
    MFRC522: (env) => {
      class MFRC522 {
        constructor(ss = 10, rst = 255) {
          // MFRC522(rst) também existe (SS no pino SS da placa): com um só argumento é o RST
          if (arguments.length === 1) [ss, rst] = [10, ss]
          this.ss = ss
          this.rst = rst
          this.uid = new Uid()
          this.reader = null
          this.antenna = false
          this.gain = 0x04 << 4
        }
        _find() {
          const p = env.partsOnPin(this.ss, 'mfrc522')[0]
          if (!p) {
            env.warnOnce('rfidss', i18n.m(`MFRC522: nenhum leitor RC522 com SDA (SS) no pino ${this.ss} — o leitor não responde.`, `MFRC522: no RC522 reader with SDA (SS) on pin ${this.ss} — the reader does not respond.`))
            return null
          }
          if (!env.powered(p.id)) {
            env.warnOnce('rfidpwr', i18n.m('MFRC522: o leitor RC522 não tem alimentação (3.3V → 3.3V da placa, GND → GND).', 'MFRC522: the RC522 reader has no power (3.3V → the board\'s 3.3V, GND → GND).'))
            return null
          }
          const spi = hwSpi(env)
          const has = (pin, n) => env.pinsOf(p.id, pin).includes(n)
          if (!has('MOSI', spi.mosi) || !has('MISO', spi.miso) || !has('SCK', spi.sck)) {
            env.warnOnce('rfidspi', i18n.m(`MFRC522: o leitor não responde — MOSI → ${spi.mosi}, MISO → ${spi.miso}, SCK → ${spi.sck} (SPI por hardware).`, `MFRC522: the reader does not respond — MOSI → ${spi.mosi}, MISO → ${spi.miso}, SCK → ${spi.sck} (hardware SPI).`))
            return null
          }
          return p
        }
        _ok() {
          if (!this.reader || !env.powered(this.reader.id)) this.reader = this._find()
          if (this.reader && !this.antenna) env.warnOnce('rfidinit', i18n.m('MFRC522: falta rfid.PCD_Init() no setup() — a antena está desligada e não lê cartões.', 'MFRC522: rfid.PCD_Init() is missing in setup() — the antenna is off and it reads no cards.'))
          return this.reader && this.antenna ? this.reader : null
        }
        // uma troca de tramas: → bytes da resposta (e bits válidos) ou null (timeout)
        _tx(bytes, bits = 0) {
          const r = this._ok()
          if (!r) {
            env.rt.t += 25000
            return null
          }
          const res = piccFrame(env, r, bytes, bits)
          env.rt.t += res ? 1000 : 25000
          return res
        }
        PCD_Init(ss, rst) {
          if (ss != null) this.ss = ss
          if (rst != null) this.rst = rst
          env.rt.t += this.rst !== 255 ? 50000 : 150000 // reset por hardware (RST) ou por software
          this.reader = this._find()
          this.antenna = true
        }
        PCD_Reset() {
          env.rt.t += 50000
        }
        PCD_AntennaOn() {
          this.antenna = true
        }
        PCD_AntennaOff() {
          this.antenna = false
        }
        PCD_SetAntennaGain(mask) {
          this.gain = mask & 0x70
        }
        PCD_GetAntennaGain() {
          return this.gain
        }
        PCD_SoftPowerDown() {
          this.antenna = false
        }
        PCD_SoftPowerUp() {
          this.antenna = true
        }
        PCD_ReadRegister(reg) {
          const p = this._find()
          if (!p) return 0
          if (reg === REGS.VersionReg) return 0x92
          if (reg === REGS.TxControlReg) return this.antenna ? 0x83 : 0x80
          return 0
        }
        PCD_WriteRegister() {}
        PCD_PerformSelfTest() {
          env.rt.t += 60000
          return !!this._find()
        }
        PCD_DumpVersionToSerial() {
          const v = this.PCD_ReadRegister(REGS.VersionReg)
          env.api.Serial.print(`Firmware Version: 0x${v.toString(16).toUpperCase()}`)
          env.api.Serial.println(v === 0x92 ? ' = v2.0' : ' = (unknown)')
          if (!v) env.api.Serial.println('WARNING: Communication failure, is the MFRC522 properly connected?')
        }
        PICC_RequestA(buf, size) {
          return this._reqa(0x26, buf, size)
        }
        PICC_WakeupA(buf, size) {
          return this._reqa(0x52, buf, size)
        }
        _reqa(cmd, buf, size) {
          const r = this._tx([cmd], 7)
          if (!r) return STATUS.STATUS_TIMEOUT
          if (Array.isArray(buf)) r.data.forEach((b, i) => (buf[i] = b))
          setRef(size, 2)
          return STATUS.STATUS_OK
        }
        PICC_IsNewCardPresent() {
          return this._reqa(0x26) === STATUS.STATUS_OK
        }
        PICC_ReadCardSerial() {
          return this.PICC_Select(this.uid) === STATUS.STATUS_OK
        }
        PICC_Select(uidRef) {
          const u = deref(uidRef) || this.uid
          const ac = this._tx([0x93, 0x20])
          if (!ac || ac.data.length !== 5) return STATUS.STATUS_TIMEOUT
          const [a, b, c, d, bcc] = ac.data
          if ((a ^ b ^ c ^ d) !== bcc) return STATUS.STATUS_CRC_WRONG
          const sel = [0x93, 0x70, a, b, c, d, bcc]
          const r = this._tx([...sel, ...crcA(sel)])
          if (!r || r.data.length !== 3) return STATUS.STATUS_TIMEOUT
          const [l, h] = crcA([r.data[0]])
          if (r.data[1] !== l || r.data[2] !== h) return STATUS.STATUS_CRC_WRONG
          u.size = 4
          u.uidByte.fill(0)
          ;[a, b, c, d].forEach((x, i) => (u.uidByte[i] = x))
          u.sak = r.data[0]
          if (this.reader) {
            const L = env.live(this.reader.id)
            L.last = hex([a, b, c, d])
            L.reads = (L.reads || 0) + 1
          }
          return STATUS.STATUS_OK
        }
        PICC_HaltA() {
          const cmd = [0x50, 0x00]
          const r = this._tx([...cmd, ...crcA(cmd)])
          return r ? STATUS.STATUS_ERROR : STATUS.STATUS_OK // sem resposta = parou
        }
        PCD_StopCrypto1() {
          for (const p of env.parts || []) if (p.type === 'rfidCard' || p.type === 'rfidTag') env.state(p.id).auth = -1
        }
        PCD_Authenticate(cmd, block, keyRef, uidRef) {
          const key = deref(keyRef)
          const u = deref(uidRef) || this.uid
          const r = this._ok()
          env.rt.t += 2000
          if (!r) return STATUS.STATUS_TIMEOUT
          const buf = [cmd & 0xff, block & 0xff, ...(key?.keyByte || []).slice(0, 6), ...u.uidByte.slice(u.size - 4, u.size)]
          return piccAuth(env, r, buf) ? STATUS.STATUS_OK : STATUS.STATUS_TIMEOUT
        }
        MIFARE_Read(block, buffer, sizeRef) {
          const n = deref(sizeRef)
          if (!Array.isArray(buffer) || (n != null && n < 18)) return STATUS.STATUS_NO_ROOM
          const cmd = [0x30, block & 0xff]
          const r = this._tx([...cmd, ...crcA(cmd)])
          if (!r) return STATUS.STATUS_TIMEOUT
          if (r.bits === 4) return STATUS.STATUS_MIFARE_NACK
          r.data.forEach((b, i) => (buffer[i] = b))
          setRef(sizeRef, 18)
          return STATUS.STATUS_OK
        }
        MIFARE_Write(block, buffer, size) {
          if (!Array.isArray(buffer) || size < 16) return STATUS.STATUS_INVALID
          const cmd = [0xa0, block & 0xff]
          const a = this._tx([...cmd, ...crcA(cmd)])
          if (!a) return STATUS.STATUS_TIMEOUT
          if (a.data[0] !== 0x0a) return STATUS.STATUS_MIFARE_NACK
          const data = buffer.slice(0, 16).map((x) => (typeof x === 'string' ? x.charCodeAt(0) : x) & 0xff)
          const b = this._tx([...data, ...crcA(data)])
          if (!b) return STATUS.STATUS_TIMEOUT
          return b.data[0] === 0x0a ? STATUS.STATUS_OK : STATUS.STATUS_MIFARE_NACK
        }
        MIFARE_SetAccessBits(buf, g0, g1, g2, g3) {
          const c1 = ((g3 & 4) << 1) | ((g2 & 4) << 0) | ((g1 & 4) >> 1) | ((g0 & 4) >> 2)
          const c2 = ((g3 & 2) << 2) | ((g2 & 2) << 1) | ((g1 & 2) << 0) | ((g0 & 2) >> 1)
          const c3 = ((g3 & 1) << 3) | ((g2 & 1) << 2) | ((g1 & 1) << 1) | ((g0 & 1) << 0)
          buf[0] = ((~c2 & 0xf) << 4) | (~c1 & 0xf)
          buf[1] = (c1 << 4) | (~c3 & 0xf)
          buf[2] = (c3 << 4) | c2
        }
        PICC_GetType(sak) {
          sak &= 0x7f
          return sak === 0x08 ? 4 : sak === 0x18 ? 5 : sak === 0x09 ? 3 : sak === 0x00 ? 6 : sak === 0x20 ? 1 : sak === 0x40 ? 2 : sak === 0x10 || sak === 0x11 ? 7 : sak === 0x04 ? 0xff : 0
        }
        PICC_GetTypeName(t) {
          return t === 0xff ? 'SAK indicates UID is not complete.' : TYPE_NAME[t] || 'Unknown type'
        }
        GetStatusCodeName(c) {
          return c === 0xff ? 'A MIFARE PICC responded with NAK.' : STATUS_NAME[c] || 'Unknown error'
        }
        PICC_DumpDetailsToSerial(uidRef) {
          const u = deref(uidRef) || this.uid
          const S = env.api.Serial
          S.print('Card UID:')
          for (let i = 0; i < u.size; i++) S.print(`${u.uidByte[i] < 0x10 ? ' 0' : ' '}${u.uidByte[i].toString(16).toUpperCase()}`)
          S.println('')
          S.print(`Card SAK: ${u.sak < 0x10 ? '0' : ''}${u.sak.toString(16).toUpperCase()}`)
          S.println('')
          S.println(`PICC type: ${this.PICC_GetTypeName(this.PICC_GetType(u.sak))}`)
        }
        // como na biblioteca: detalhes e a memória dos 16 setores (com a chave A de fábrica)
        PICC_DumpToSerial(uidRef) {
          const u = deref(uidRef) || this.uid
          const S = env.api.Serial
          this.PICC_DumpDetailsToSerial(u)
          S.println('Sector Block   0  1  2  3   4  5  6  7   8  9 10 11  12 13 14 15  AccessBits')
          const key = new MIFARE_Key()
          key.keyByte.fill(0xff)
          const h2 = (b) => (b < 0x10 ? ' 0' : ' ') + b.toString(16).toUpperCase()
          for (let sec = 15; sec >= 0; sec--) {
            const first = sec * 4
            if (this.PCD_Authenticate(0x60, first + 3, key, u) !== 0) {
              S.println(`PCD_Authenticate() failed: ${this.GetStatusCodeName(3)}`)
              continue
            }
            for (let b = 3; b >= 0; b--) {
              const buf = new Array(18).fill(0)
              const blk = first + b
              let line = b === 3 ? `${String(sec).padStart(sec < 10 ? 4 : 3)}${' '.repeat(sec < 10 ? 3 : 4)}` : '       '
              line += `${String(blk).padStart(3)}  `
              if (this.MIFARE_Read(blk, buf, { v: 18 }) !== 0) {
                S.println(`${line}MIFARE_Read() failed`)
                continue
              }
              for (let i = 0; i < 16; i++) line += h2(buf[i]) + (i % 4 === 3 ? ' ' : '')
              S.println(line)
            }
          }
          this.PICC_HaltA()
          this.PCD_StopCrypto1()
        }
      }
      Object.assign(MFRC522, CONSTS, { MIFARE_Key, Uid })
      return MFRC522
    },
    MIFARE_Key: () => MIFARE_Key,
    MFRC522_Uid: () => Uid,
  },
}
