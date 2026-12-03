// ESP_I2S.h (núcleo Arduino-ESP32 3.x) — só a receção, para o microfone INMP441:
//   I2SClass I2S;  I2S.setPins(sck, ws, dout, din);
//   I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)
//   I2S.read() → uma amostra;  I2S.readBytes((char *)buf, bytes);  I2S.available(), I2S.end()
// Amostra de 24 bits encostada à esquerda (bits 31–8): 94 dB = −26 dBFS eficaz, ruído ~33 dB,
// satura aos 120 dB. Com um buzzer/altifalante a tocar perto a onda tem a frequência dele; o ruído da
// sala (controlo do microfone) é ruído branco. Cada leitura gasta o tempo real da amostra.
import * as i18n from '../../../../../shared/i18n.js'
import { pascal } from '../parts/microfones.js'

const FS94 = 10 ** (-26 / 20) // fração eficaz do máximo a 94 dB (um seno de topo tem 1/√2)
const FULL = 2 ** 23
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())

export default {
  header: 'ESP_I2S.h',
  globals: {
    I2S_MODE_STD: 0, I2S_MODE_TDM: 1, I2S_MODE_PDM_TX: 2, I2S_MODE_PDM_RX: 3,
    I2S_DATA_BIT_WIDTH_8BIT: 8, I2S_DATA_BIT_WIDTH_16BIT: 16, I2S_DATA_BIT_WIDTH_24BIT: 24, I2S_DATA_BIT_WIDTH_32BIT: 32,
    I2S_SLOT_MODE_MONO: 1, I2S_SLOT_MODE_STEREO: 2, I2S_STD_SLOT_LEFT: 1, I2S_STD_SLOT_RIGHT: 2, I2S_STD_SLOT_BOTH: 3,
  },
  classes: {
    I2SClass: (env) =>
      class I2SClass {
        constructor() {
          Object.assign(this, { pins: null, rate: 0, bits: 16, slots: 1, mask: 1, ph: 0, ch: 0, next: 0 })
        }
        setPins(sck, ws, dout, din = -1) {
          this.pins = { sck, ws, din }
        }
        begin(mode, rate, bits = 16, slots = 1, mask = -1) {
          if (!this.pins || this.pins.din < 0) {
            env.warnOnce('i2sPins', i18n.m('I2S: chame antes setPins(SCK, WS, -1, SD) — o 4.º é o pino de entrada dos dados.', 'I2S: call setPins(SCK, WS, -1, SD) first — the 4th is the data input pin.'))
            return false
          }
          if (mode !== 0) {
            env.warnOnce('i2sMode', i18n.m('I2S: só o modo I2S_MODE_STD (o do INMP441) está simulado.', 'I2S: only I2S_MODE_STD (the INMP441 one) is simulated.'))
            return false
          }
          Object.assign(this, { rate: Math.max(1000, +rate || 16000), bits: bits | 0 || 16, slots: slots === 2 ? 2 : 1, mask: mask > 0 ? mask : 1, next: env.rt.t })
          if (this.bits < 24) env.warnOnce('i2sBits', i18n.m('I2S: o INMP441 precisa de 64 impulsos de SCK por amostra — use I2S_DATA_BIT_WIDTH_32BIT; com 16 bits o real pode não dar som.', 'I2S: the INMP441 needs 64 SCK pulses per sample — use I2S_DATA_BIT_WIDTH_32BIT; with 16 bits the real one may give no sound.'))
          return true
        }
        end() {
          this.rate = 0
          return true
        }
        available() {
          return this.rate ? this.bits / 8 : 0
        }
        lastError() {
          return 0
        }
        // microfone do canal pedido, com os 3 fios certos e alimentado
        _mic(right) {
          const { sck, ws, din } = this.pins
          const all = env.partsOnPin(din, 'inmp441')
          if (!all.length) {
            env.warnOnce('i2sSd', i18n.m(`I2S: nenhum microfone com SD no pino ${din}.`, `I2S: no microphone with SD on pin ${din}.`))
            return null
          }
          const good = all.filter((p) => env.pinsOf(p.id, 'SCK').includes(sck) && env.pinsOf(p.id, 'WS').includes(ws))
          if (!good.length) env.warnOnce('i2sClk', i18n.m(`I2S: o SCK tem de estar no pino ${sck} e o WS no pino ${ws}.`, `I2S: SCK must be on pin ${sck} and WS on pin ${ws}.`))
          const m = good.find((p) => env.powered(p.id) && !!env.state(p.id)?.right === right)
          if (!m && good.length) env.warnOnce(`i2sCh${right}`, i18n.m(`I2S: nenhum microfone alimentado no canal ${right ? 'direito (L/R ao VDD)' : 'esquerdo (L/R ao GND)'} — as amostras são 0.`, `I2S: no powered microphone on the ${right ? 'right (L/R to VDD)' : 'left (L/R to GND)'} channel — samples are 0.`))
          return m || null
        }
        _sample() {
          const stereo = this.slots === 2
          const right = stereo ? this.ch === 1 : this.mask === 2
          if (!stereo || this.ch === 1) this.ph += 1
          this.ch ^= stereo ? 1 : 0
          this.next = Math.max(env.rt.t, this.next) + 1e6 / this.rate / this.slots
          if (env.rt.t < this.next) env.rt.t = this.next
          const m = this._mic(right)
          if (!m) return 0
          const inp = env.input(m.id) || {}
          const amp = (db) => pascal(db) * FS94 * FULL
          let v = gauss() * Math.hypot(amp(inp.value ?? 40), amp(33))
          if (inp.sound > 0) v += amp(inp.sound) * Math.SQRT2 * Math.sin((2 * Math.PI * (inp.soundHz || 1000) * this.ph) / this.rate)
          const s24 = Math.round(Math.max(-FULL, Math.min(FULL - 1, v)))
          if (this.bits >= 32) return s24 * 256
          return this.bits === 24 ? s24 : s24 >> (24 - this.bits)
        }
        read() {
          return this.rate ? this._sample() : -1
        }
        readBytes(buf, n) {
          if (!this.rate || !buf) return 0
          const size = this.bits === 24 ? 4 : this.bits / 8
          const k = Math.min(Math.floor(n / size), buf.length ?? 0)
          for (let i = 0; i < k; i++) buf[i] = this._sample()
          return k * size
        }
      },
  },
}
