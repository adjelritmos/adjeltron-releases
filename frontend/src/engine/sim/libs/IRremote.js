// IRremote (Arduino-IRremote 3.x/4.x e a API antiga 2.x).
//  Nova: IrReceiver.begin(pino); if (IrReceiver.decode()) { IrReceiver.decodedIRData.command … IrReceiver.resume(); }
//  Antiga: IRrecv irrecv(pino); decode_results r; irrecv.enableIRIn(); if (irrecv.decode(&r)) { r.value … irrecv.resume(); }
// As tramas NEC chegam ao recetor (peça irReceiver, s.irQ) vindas do Comando IR; só
// ficam completas 67,5 ms depois de a tecla ser premida (11,25 ms nas repetições).
import { NEC_US, REP_US } from '../parts/irReceiver.js'
import * as i18n from '../../../../../shared/i18n.js'

const NEC = 8
const FLAG_REPEAT = 0x01
const rev8 = (b) => parseInt((b & 0xff).toString(2).padStart(8, '0').split('').reverse().join(''), 2)

function makeRx(env) {
  return {
    pin: -1,
    held: false,
    started: false,
    decodedIRData: { protocol: 0, address: 0, command: 0, decodedRawData: 0, numberOfBits: 0, flags: 0 },
    _part() {
      const p = env.partsOnPin(this.pin, 'irReceiver')[0]
      if (!p) {
        env.warnOnce('irpin', i18n.m(`IRremote: não há nenhum recetor IR com DAT ligado ao pino ${this.pin}.`, `IRremote: no IR receiver has DAT connected to pin ${this.pin}.`))
        return null
      }
      return env.powered(p.id) ? p : null
    },
    begin(pin = 2) {
      this.pin = pin
      this.started = true
      env.api.pinMode(pin, 'INPUT')
      this._part()
    },
    enableIRIn() {
      this.started = true
      env.api.pinMode(this.pin, 'INPUT')
      this._part()
    },
    start() {
      this.started = true
    },
    stop() {
      this.started = false
    },
    // devolve a próxima trama completa (ou null)
    _next() {
      env.rt.t += 6
      if (!this.started) {
        env.warnOnce('irstart', i18n.m('IRremote: falta IrReceiver.begin(pino) (ou irrecv.enableIRIn()) no setup().', 'IRremote: IrReceiver.begin(pin) (or irrecv.enableIRIn()) is missing in setup().'))
        return null
      }
      if (this.held) return null
      const p = this._part()
      if (!p) return null
      const q = env.state(p.id).irQ
      if (!q?.length) return null
      const f = q[0]
      if (f.t + (f.rep ? REP_US : NEC_US) > env.rt.t) return null
      q.shift()
      this.held = true
      return f
    },
    decode(results) {
      const f = this._next()
      if (!f) return false
      const cmd = f.cmd & 0xff
      const addr = (f.addr ?? 0) & 0xff
      const raw = (((~cmd & 0xff) << 24) | (cmd << 16) | ((~addr & 0xff) << 8) | addr) >>> 0
      Object.assign(this.decodedIRData, { protocol: NEC, address: f.rep ? this.decodedIRData.address : addr, command: f.rep ? this.decodedIRData.command : cmd, decodedRawData: f.rep ? 0 : raw, numberOfBits: f.rep ? 0 : 32, flags: f.rep ? FLAG_REPEAT : 0 })
      if (results && typeof results === 'object') {
        // API antiga: valor de 32 bits MSB primeiro (0xFFA25D para POWER); repetição = 0xFFFFFFFF
        const legacy = ((rev8(addr) << 24) | (rev8(~addr & 0xff) << 16) | (rev8(cmd) << 8) | rev8(~cmd & 0xff)) >>> 0
        Object.assign(results, { decode_type: NEC, value: f.rep ? 0xffffffff : legacy, bits: 32, address: addr, command: cmd })
      }
      return true
    },
    resume() {
      this.held = false
      env.rt.t += 4
    },
    isIdle() {
      return true
    },
    available() {
      return !this.held
    },
    printIRResultShort(out) {
      const d = this.decodedIRData
      const a = `Address=0x${d.address.toString(16).toUpperCase()}`
      const t = d.flags & FLAG_REPEAT ? `Protocol=NEC ${a} Command=0x${d.command.toString(16).toUpperCase()} Repeat gap=108ms` : `Protocol=NEC ${a} Command=0x${d.command.toString(16).toUpperCase()} Raw-Data=0x${d.decodedRawData.toString(16).toUpperCase()} 32 bits LSB first`
      ;(out?.println ? out : env.api.Serial).println(t)
    },
    printIRResultMinimal(out) {
      ;(out?.print ? out : env.api.Serial).print(`P=NEC A=0x${this.decodedIRData.address.toString(16).toUpperCase()} C=0x${this.decodedIRData.command.toString(16).toUpperCase()}`)
    },
    printIRSendUsage() {},
  }
}

// ---------- emissor (LED IR num pino): IrSender (3.x/4.x) e IRsend (2.x) ----------
// Cada trama NEC chega a todos os recetores IR alimentados (como as do Comando IR) e o envio
// demora o que demora no real (67,5 ms a trama, + 108 ms por repetição). Sem nada ligado ao pino
// do LED não sai nada (aviso).
function necSend(env, pin, addr, cmd, repeats = 0) {
  if (pin == null || pin < 0) {
    env.warnOnce('irsendpin', i18n.m('IRremote: falta IrSender.begin(pino do LED IR) no setup().', 'IRremote: IrSender.begin(IR LED pin) is missing in setup().'))
    return
  }
  env.api.pinMode(pin, 'OUTPUT')
  const t0 = env.rt.t
  // LED (IR) no pino, direto ou através de uma resistência
  const isLed = (q) => q.type === 'led' || q.type === 'rgbled'
  const nets = env.circuit?.nets
  const viaR = (q) => q.type === 'resistor' && nets && ['1', '2'].some((t) => nets.partsOnNet(nets.netOf(q.id, t)).some(isLed))
  if (!env.partsOnPin(pin).some((q) => isLed(q) || viaR(q))) {
    env.warnOnce('irsendled', i18n.m(`IRremote: não há nenhum LED (IR) ligado ao pino ${pin} — a trama não sai.`, `IRremote: there is no (IR) LED on pin ${pin} — the frame is not sent.`))
  } else {
    for (const q of env.parts) {
      if (q.type !== 'irReceiver' || !env.powered(q.id)) continue
      const st = env.state(q.id)
      for (let k = 0; k <= repeats; k++) {
        const f = { t: t0 + (k ? NEC_US + 40000 + (k - 1) * 108000 : 0), cmd: cmd & 0xff, addr: addr & 0xff, rep: k > 0 }
        ;(st.irQ ||= []).push(f)
        if (st.irQ.length > 4) st.irQ.shift()
        ;(st.irLog ||= []).push(f)
      }
    }
  }
  env.rt.t = t0 + NEC_US + repeats * 108000
}
// valor antigo de 32 bits (MSB primeiro: 0x00FFA25D) → endereço e comando
const fromLegacy = (v) => ({ addr: rev8((v >>> 24) & 0xff), cmd: rev8((v >>> 8) & 0xff) })
function makeTx(env) {
  return {
    pin: -1,
    begin(pin = 3) {
      this.pin = typeof pin === 'number' ? pin : 3
      env.api.pinMode(this.pin, 'OUTPUT')
    },
    sendNEC(addr, cmd, repeats = 0) {
      // 2.x: sendNEC(valor de 32 bits, 32)
      if (cmd === 32 && addr > 0xffff) {
        const d = fromLegacy(addr >>> 0)
        return necSend(env, this.pin < 0 ? 3 : this.pin, d.addr, d.cmd, 0)
      }
      necSend(env, this.pin, addr, cmd, repeats | 0)
    },
    sendNECRaw(raw, repeats = 0) {
      necSend(env, this.pin, raw & 0xff, (raw >>> 16) & 0xff, repeats | 0)
    },
    sendNECMSB(v) {
      const d = fromLegacy(v >>> 0)
      necSend(env, this.pin, d.addr, d.cmd, 0)
    },
  }
}

export default {
  header: 'IRremote.h',
  globals: {
    ENABLE_LED_FEEDBACK: true, DISABLE_LED_FEEDBACK: false, USE_DEFAULT_FEEDBACK_LED_PIN: 0,
    NEC, UNKNOWN: -1, REPEAT: 0xffffffff, IRDATA_FLAGS_IS_REPEAT: FLAG_REPEAT,
    getProtocolString: (p) => (p === NEC ? 'NEC' : 'UNKNOWN'),
  },
  env: (env) => ({ IrReceiver: makeRx(env), IrSender: makeTx(env) }),
  classes: {
    IRrecv: (env) =>
      class IRrecv {
        constructor(pin = 2) {
          Object.assign(this, makeRx(env))
          this.pin = pin
          this.decodedIRData = { protocol: 0, address: 0, command: 0, decodedRawData: 0, numberOfBits: 0, flags: 0 }
        }
      },
    // 2.x: IRsend irsend; (LED no pino 3 no Uno) irsend.sendNEC(0xFFA25D, 32)
    IRsend: (env) =>
      class IRsend {
        constructor(pin = 3) {
          Object.assign(this, makeTx(env))
          this.pin = pin
        }
      },
    decode_results: () =>
      class decode_results {
        constructor() {
          Object.assign(this, { decode_type: 0, value: 0, bits: 0, address: 0, command: 0 })
        }
      },
  },
}
