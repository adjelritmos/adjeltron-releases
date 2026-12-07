// ESP_I2S.h (núcleo Arduino-ESP32 3.x):
//   I2SClass I2S;  I2S.setPins(sck, ws, dout, din);
//   I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)
// Receção (microfone INMP441 no din):
//   I2S.read() → uma amostra;  I2S.readBytes((char *)buf, bytes);  I2S.available(), I2S.end()
// Envio (amplificador MAX98357A no dout):
//   I2S.write(byte);  I2S.write((uint8_t *)amostras, bytes);  I2S.playWAV(wav, len)
//   As amostras vão em pedaços de ~40 ms (clips) para o pino DOUT, como o Talkie; os altifalantes
//   ligados ao amplificador tocam-nos (sim/parts/somFechadura.js). O write() bloqueia quando o
//   buffer de DMA (~30 ms) está cheio, como o real: o programa fica ao ritmo da taxa de amostragem.
// Amostra de 24 bits encostada à esquerda (bits 31–8): 94 dB = −26 dBFS eficaz, ruído ~33 dB,
// satura aos 120 dB. Com um buzzer/altifalante a tocar perto a onda tem a frequência dele; o ruído da
// sala (controlo do microfone) é ruído branco. Cada leitura gasta o tempo real da amostra.
import * as i18n from '../../../../../shared/i18n.js'
import { pascal } from '../parts/microfones.js'
import { blocking } from './_net.js'

const FS94 = 10 ** (-26 / 20) // fração eficaz do máximo a 94 dB (um seno de topo tem 1/√2)
const FULL = 2 ** 23
const OUT_MAX = 16000 // taxa dos clips para o browser (acima disto faz-se a média de k amostras)
const CHUNK_US = 40000 // duração de cada clip
const BUF_US = 30000 // buffer de DMA (6 × 240 tramas a 44,1 kHz ≈ 33 ms)
let clipSeq = 0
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
          Object.assign(this, { pins: null, rate: 0, bits: 16, slots: 1, mask: 1, ph: 0, ch: 0, next: 0, tx: null })
          env.onReset(() => this._txOff())
        }
        setPins(sck, ws, dout = -1, din = -1) {
          this.pins = { sck, ws, dout, din }
        }
        begin(mode, rate, bits = 16, slots = 1, mask = -1) {
          if (!this.pins || (this.pins.din < 0 && this.pins.dout < 0)) {
            env.warnOnce('i2sPins', i18n.m('I2S: chame antes setPins(BCLK, WS, DOUT, DIN) — DOUT para um amplificador (MAX98357A), DIN para um microfone (INMP441); o que não usar fica -1.', 'I2S: call setPins(BCLK, WS, DOUT, DIN) first — DOUT for an amplifier (MAX98357A), DIN for a microphone (INMP441); use -1 for the one you do not use.'))
            return false
          }
          if (mode !== 0) {
            env.warnOnce('i2sMode', i18n.m('I2S: só o modo I2S_MODE_STD (o do INMP441) está simulado.', 'I2S: only I2S_MODE_STD (the INMP441 one) is simulated.'))
            return false
          }
          Object.assign(this, { rate: Math.max(1000, +rate || 16000), bits: bits | 0 || 16, slots: slots === 2 ? 2 : 1, mask: mask > 0 ? mask : 1, txMask: mask > 0 ? mask : 3, next: env.rt.t })
          if (this.pins.dout >= 0) this._txOn()
          if (this.pins.din >= 0 && this.bits < 24) env.warnOnce('i2sBits', i18n.m('I2S: o INMP441 precisa de 64 impulsos de SCK por amostra — use I2S_DATA_BIT_WIDTH_32BIT; com 16 bits o real pode não dar som.', 'I2S: the INMP441 needs 64 SCK pulses per sample — use I2S_DATA_BIT_WIDTH_32BIT; with 16 bits the real one may give no sound.'))
          return true
        }
        end() {
          this._txOff()
          this.rate = 0
          return true
        }
        // ---------- envio (DOUT) ----------
        _txOn() {
          this._txOff()
          const k = Math.max(1, Math.ceil(this.rate / OUT_MAX))
          this.tx = { k, rate: this.rate / k, aL: 0, aR: 0, n: 0, L: [], R: [], slot: 0, bytes: [], end: env.rt.t, clips: [], timer: null, fL: 0 }
          this._drive(true)
        }
        _txOff() {
          if (!this.tx) return
          this._flush()
          this.tx.timer?.stop()
          this.tx = null
          this._drive(false)
        }
        // pinos do I2S a enviar: DOUT com a lista de clips (e quem são o BCLK e o WS, para o
        // amplificador confirmar os fios); BCLK e WS com os relógios
        _drive(on) {
          const { sck, ws, dout } = this.pins || {}
          const ok = (n) => n >= 0 && n < (env.pins?.length || 0)
          const idle = { mode: 'INPUT', out: 0, pwm: false, duty: 0, dac: null, tone: 0, pcm: null, i2s: null }
          if (ok(dout)) Object.assign(env.pins[dout], on ? { mode: 'OUTPUT', out: 0, pwm: false, duty: 0, dac: null, tone: 0, pcm: this.tx.clips, i2s: { bclk: sck, ws } } : idle)
          for (const [n, f] of [[sck, this.rate * 64], [ws, this.rate]]) if (ok(n)) Object.assign(env.pins[n], on ? { mode: 'OUTPUT', out: 1, pwm: true, duty: 0.5, freq: f, dac: null, tone: 0 } : idle)
          env.touch()
        }
        // uma amostra com sinal de `width` bits → canal(is) da trama atual
        _put(v, width) {
          const tx = this.tx
          const f = Math.max(-1, Math.min(1, v / 2 ** (width - 1)))
          let L
          let R
          if (this.slots === 2) {
            if (tx.slot === 0) {
              tx.fL = f
              tx.slot = 1
              return
            }
            tx.slot = 0
            L = tx.fL
            R = f
          } else {
            // mono: a amostra vai para o(s) slot(s) da máscara (por omissão os dois)
            L = this.txMask & 1 ? f : 0
            R = this.txMask & 2 ? f : 0
          }
          tx.aL += L
          tx.aR += R
          if (++tx.n < tx.k) return
          tx.L.push(tx.aL / tx.k)
          tx.R.push(tx.aR / tx.k)
          tx.aL = tx.aR = tx.n = 0
          if (tx.L.length >= (tx.rate * CHUNK_US) / 1e6) this._flush()
        }
        _byte(b) {
          const tx = this.tx
          const wb = this.bits === 24 ? 3 : Math.max(1, this.bits >> 3)
          tx.bytes.push(b & 255)
          if (tx.bytes.length < wb) return
          let v = 0
          for (let i = wb - 1; i >= 0; i--) v = v * 256 + tx.bytes[i]
          tx.bytes.length = 0
          if (v >= 2 ** (wb * 8 - 1)) v -= 2 ** (wb * 8)
          this._put(v, wb * 8)
        }
        // pedaço pronto → clip no pino DOUT (toca a seguir ao anterior, ou já, se o buffer esvaziou)
        _flush() {
          const tx = this.tx
          if (!tx?.L.length) return
          const t = env.rt.t
          const n = tx.L.length
          const dur = (n / tx.rate) * 1e6
          const t0 = Math.max(t, tx.end)
          const i8 = (a) => Int8Array.from(a, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127))
          const same = tx.L.every((x, i) => x === tx.R[i])
          const L = i8(tx.L)
          const R = same ? L : i8(tx.R)
          const M = same ? L : i8(tx.L.map((x, i) => (x + tx.R[i]) / 2))
          const rms = (a) => Math.sqrt(a.reduce((q, x) => q + x * x, 0) / a.length) / 127
          const clip = { seq: ++clipSeq, t0, dur, rate: tx.rate, data: M, L, R, rms: { L: rms(L), R: rms(R), M: same ? rms(L) : rms(M) } }
          tx.clips = [...tx.clips.filter((c) => c.t0 + c.dur > t), clip]
          tx.end = t0 + dur
          tx.L = []
          tx.R = []
          const p = env.pins?.[this.pins.dout]
          if (p) p.pcm = tx.clips
        }
        // tempo de áudio ainda por tocar (buffer de DMA): acima de BUF_US o write() espera
        _queued() {
          const tx = this.tx
          return Math.max(0, tx.end - env.rt.t) + (tx.L.length / tx.rate) * 1e6
        }
        _pace(ret) {
          const tx = this.tx
          // restos que não chegam a um clip: tocam ao fim de 15 ms sem mais escritas
          tx.timer?.stop()
          tx.timer = tx.L.length ? env.addTimer(15000, () => (tx.timer?.stop(), (tx.timer = null), this.tx === tx && this._flush())) : null
          const over = this._queued() - BUF_US
          if (over <= 0) return ret
          const until = env.rt.t + over
          return blocking(function* () {
            while (env.rt.t < until) {
              env.rt.t = Math.min(until, env.rt.t + 5000)
              if (env.rt.t >= env.rt.target) yield
            }
            return ret
          })
        }
        // write(byte) ou write(buffer, bytes). O tradutor não guarda o tipo dos arrays: o tamanho de
        // cada elemento sai de bytes / comprimento (int16_t buf[256] com sizeof(buf) → 2 bytes)
        write(a, n) {
          if (!this.rate || !this.tx) return 0
          if (typeof a === 'number' || n == null) {
            this._byte(Number(a) || 0)
            return this._pace(1)
          }
          const len = a?.length ?? 0
          n = Math.max(0, n | 0)
          if (!len || !n) return 0
          const wb = this.bits === 24 ? 3 : Math.max(1, this.bits >> 3)
          let es = n % len === 0 && [1, 2, 4].includes(n / len) ? n / len : n <= len ? 1 : wb
          const count = Math.min(len, Math.floor(n / es))
          if (es === 1) {
            for (let i = 0; i < count; i++) {
              const v = a[i]
              if (v > 255 || v < -128) {
                es = wb // são amostras, não bytes
                break
              }
            }
          }
          const m = Math.min(len, Math.floor(n / es))
          if (es === wb && wb > 1) {
            for (let i = 0; i < m; i++) this._put(Number(a[i]) || 0, wb * 8)
          } else {
            // elementos de outro tamanho: os bytes (little-endian) como o DMA os vê
            for (let i = 0; i < m; i++) {
              let v = Math.trunc(Number(a[i]) || 0)
              for (let j = 0; j < es; j++) {
                this._byte(v & 255)
                v = Math.floor(v / 256)
              }
            }
          }
          return this._pace(m * es)
        }
        // playWAV(dados, bytes): lê o cabeçalho (taxa, canais, bits) e toca os dados PCM
        playWAV(data, len) {
          const b = (i) => (data?.[i] ?? 0) & 255
          const u16 = (i) => b(i) | (b(i + 1) << 8)
          const u32 = (i) => (u16(i) + u16(i + 2) * 65536) >>> 0
          const tag = (i) => String.fromCharCode(b(i), b(i + 1), b(i + 2), b(i + 3))
          if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
            env.warnOnce('i2sWav', i18n.m('I2S.playWAV: os dados não são um ficheiro WAV (falta "RIFF…WAVE").', 'I2S.playWAV: the data is not a WAV file ("RIFF…WAVE" missing).'))
            return undefined
          }
          let i = 12
          let fmt = null
          let at = -1
          let size = 0
          while (i + 8 <= (len ?? data.length)) {
            const id = tag(i)
            const sz = u32(i + 4)
            if (id === 'fmt ') fmt = { ch: u16(i + 10), rate: u32(i + 12), bits: u16(i + 22) }
            if (id === 'data') {
              at = i + 8
              size = Math.min(sz, (len ?? data.length) - at)
              break
            }
            i += 8 + sz + (sz & 1)
          }
          if (!fmt || at < 0) return undefined
          if (!this.pins || this.pins.dout < 0) {
            env.warnOnce('i2sPins', i18n.m('I2S.playWAV: chame antes setPins(BCLK, WS, DOUT) — o 3.º é o pino que vai ao DIN do amplificador.', 'I2S.playWAV: call setPins(BCLK, WS, DOUT) first — the 3rd is the pin going to the amplifier DIN.'))
            return undefined
          }
          // (como o núcleo: reconfigura o envio com o formato do ficheiro)
          Object.assign(this, { rate: fmt.rate || 16000, bits: fmt.bits || 16, slots: fmt.ch === 2 ? 2 : 1, txMask: 3 })
          this._txOn()
          const bytes = Array.from({ length: size }, (_, k) => b(at + k))
          if (this.bits === 8) {
            // WAV de 8 bits é sem sinal (128 = silêncio)
            for (const x of bytes) this._put(x - 128, 8)
            return this._pace(undefined)
          }
          for (const x of bytes) this._byte(x)
          return this._pace(undefined)
        }
        configureTX(rate, bits, slots) {
          Object.assign(this, { rate: Math.max(1000, +rate || 16000), bits: bits | 0 || 16, slots: slots === 2 ? 2 : 1 })
          if (this.pins?.dout >= 0) this._txOn()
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
          return this.rate && this.pins?.din >= 0 ? this._sample() : -1
        }
        readBytes(buf, n) {
          if (!this.rate || !buf || this.pins?.din < 0) return 0
          const size = this.bits === 24 ? 4 : this.bits / 8
          const k = Math.min(Math.floor(n / size), buf.length ?? 0)
          for (let i = 0; i < k; i++) buf[i] = this._sample()
          return k * size
        }
      },
  },
}
