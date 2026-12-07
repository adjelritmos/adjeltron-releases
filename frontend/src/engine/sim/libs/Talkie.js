// Talkie.h (Peter Knight / Armin Joachimsmeyer): voz sintetizada por LPC (o chip TMS5220 do
// Speak & Spell). As palavras são tabelas PROGMEM (Vocab_US_Large.h/.cpp…, ficheiros do utilizador):
//   Talkie voice;  voice.say(sp2_HELLO);  voice.sayQ(sp2_ONE); voice.wait();  voice.isTalking()
// O sintetizador corre aqui (a mesma aritmética inteira da ISR de 8 kHz da biblioteca) e a voz sai
// no pino da biblioteca: GPIO25 (DAC) no ESP32, pino 3 (e 11 invertido) no Uno/Nano, 6/7 no Mega.
// O pino fica com os clips (pins[n].pcm) e o altifalante ligado a ele (direto, por transístor ou
// por um amplificador PAM8403/PAM8302) toca-os no browser (functions/audio.js pcmVoice).
// say() bloqueia durante a palavra (como no real); sayQ() põe-na na fila (até 24) e volta logo.
import * as i18n from '../../../../../shared/i18n.js'
import { blocking } from './_net.js'

// ---------- tabelas do TMS5220 (TalkieLPC.h) ----------
const ENERGY = [0x00, 0x02, 0x03, 0x04, 0x05, 0x07, 0x0a, 0x0f, 0x14, 0x20, 0x29, 0x39, 0x51, 0x72, 0xa1, 0xff]
const PERIOD = [
  0x00, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x2b, 0x2d, 0x2f, 0x31,
  0x33, 0x35, 0x36, 0x39, 0x3b, 0x3d, 0x3f, 0x42, 0x45, 0x47, 0x49, 0x4d, 0x4f, 0x51, 0x55, 0x57, 0x5c, 0x5f, 0x63, 0x66, 0x6a, 0x6e, 0x73, 0x77, 0x7b, 0x80, 0x85, 0x8a, 0x8f, 0x95, 0x9a, 0xa0,
]
const s16 = (v) => (v << 16) >> 16
const s8 = (v) => (v << 24) >> 24
const K1 = [
  0x82c0, 0x8380, 0x83c0, 0x8440, 0x84c0, 0x8540, 0x8600, 0x8780, 0x8880, 0x8980, 0x8ac0, 0x8c00, 0x8d40, 0x8f00, 0x90c0, 0x92c0, 0x9900, 0xa140, 0xab80, 0xb840, 0xc740, 0xd8c0, 0xebc0, 0x0000, 0x1440,
  0x2740, 0x38c0, 0x47c0, 0x5480, 0x5ec0, 0x6740, 0x6e40,
].map(s16)
const K2 = [
  0xae00, 0xb480, 0xbb80, 0xc340, 0xcb80, 0xd440, 0xddc0, 0xe780, 0xf180, 0xfbc0, 0x0600, 0x1040, 0x1a40, 0x2400, 0x2d40, 0x3600, 0x3e40, 0x45c0, 0x4cc0, 0x5300, 0x5880, 0x5dc0, 0x6240, 0x6640, 0x69c0,
  0x6cc0, 0x6f80, 0x71c0, 0x73c0, 0x7580, 0x7700, 0x7e80,
].map(s16)
const K3_10 = [
  [0x92, 0x9f, 0xad, 0xba, 0xc8, 0xd5, 0xe3, 0xf0, 0xfe, 0x0b, 0x19, 0x26, 0x34, 0x41, 0x4f, 0x5c],
  [0xae, 0xbc, 0xca, 0xd8, 0xe6, 0xf4, 0x01, 0x0f, 0x1d, 0x2b, 0x39, 0x47, 0x55, 0x63, 0x71, 0x7e],
  [0xae, 0xba, 0xc5, 0xd1, 0xdd, 0xe8, 0xf4, 0xff, 0x0b, 0x17, 0x22, 0x2e, 0x39, 0x45, 0x51, 0x5c],
  [0xc0, 0xcb, 0xd6, 0xe1, 0xec, 0xf7, 0x03, 0x0e, 0x19, 0x24, 0x2f, 0x3a, 0x45, 0x50, 0x5b, 0x66],
  [0xb3, 0xbf, 0xcb, 0xd7, 0xe3, 0xef, 0xfb, 0x07, 0x13, 0x1f, 0x2b, 0x37, 0x43, 0x4f, 0x5a, 0x66],
  [0xc0, 0xd8, 0xf0, 0x07, 0x1f, 0x37, 0x4f, 0x66],
  [0xc0, 0xd4, 0xe8, 0xfc, 0x10, 0x25, 0x39, 0x4d],
  [0xcd, 0xdf, 0xf1, 0x04, 0x16, 0x20, 0x3b, 0x4d],
].map((t) => t.map(s8))
const K_BITS = [5, 5, 4, 4, 4, 4, 4, 3, 3, 3]
const CHIRP = [
  0x00, 0x2a, 0xd4, 0x32, 0xb2, 0x12, 0x25, 0x14, 0x02, 0xe1, 0xc5, 0x02, 0x5f, 0x5a, 0x05, 0x0f, 0x26, 0xfc, 0xa5, 0xa5, 0xd6, 0xdd, 0xdc, 0xfc, 0x25, 0x2b, 0x22, 0x21, 0x0f, 0xff, 0xf8, 0xee, 0xed, 0xef,
  0xf7, 0xf6, 0xfa, 0x00, 0x03, 0x02, 0x01,
].map(s8)
const RATE = 8000
const SAMPLES_PER_FRAME = 200 // 25 ms
const MAX_FRAMES = 2400 // 60 s: dados sem trama de fim não ficam a tocar para sempre

const rev = (a) => {
  a = ((a >> 4) | (a << 4)) & 0xff
  a = ((a & 0xcc) >> 2) | ((a & 0x33) << 2)
  return ((a & 0xaa) >> 1) | ((a & 0x55) << 1)
}

// palavra (bytes da tabela) → amostras de 8 bits com sinal a 8 kHz (o valor do PWM/DAC − 128)
export function synthLPC(data) {
  const bytes = data && typeof data.length === 'number' ? data : []
  let ptr = 0
  let bit = 0
  let done = false
  const byte = (i) => (i < bytes.length ? (+bytes[i] || 0) & 0xff : 0)
  const getBits = (n) => {
    let d = rev(byte(ptr)) << 8
    if (bit + n > 8) d |= rev(byte(ptr + 1))
    d = (d << bit) & 0xffff
    const v = d >> (16 - n)
    bit += n
    if (bit >= 8) {
      bit -= 8
      ptr++
    }
    return v
  }
  let energy = 0
  let period = 0
  const k = new Array(10).fill(0)
  const nextFrame = () => {
    const e = getBits(4)
    if (e === 0) energy = 0
    else if (e === 0xf) {
      energy = 0
      k.fill(0)
      done = true // a fila (sayQ) é tratada por quem chama: cada palavra é um clip
    } else {
      energy = ENERGY[e]
      const repeat = getBits(1)
      period = PERIOD[getBits(6)]
      if (!repeat) {
        const n = period ? 10 : 4 // trama surda: só K1–K4
        for (let i = 0; i < n; i++) {
          const idx = getBits(K_BITS[i])
          k[i] = i === 0 ? K1[idx] : i === 1 ? K2[idx] : K3_10[i - 2][idx]
        }
      }
    }
    if (ptr >= bytes.length) done = true
  }
  const x = new Int16Array(10)
  const out = []
  let pc = 0
  let rnd = 1
  let next = 0x80
  nextFrame()
  for (let f = 0; f < MAX_FRAMES; f++) {
    for (let s = 0; s < SAMPLES_PER_FRAME; s++) {
      out.push(((next - 0x80) << 24) >> 24)
      let u10
      if (period) {
        pc = pc < period ? pc + 1 : 0
        u10 = pc < CHIRP.length ? s16((CHIRP[pc] * energy) >> 8) : 0
      } else {
        rnd = (rnd >> 1) ^ (rnd & 1 ? 0xb800 : 0)
        u10 = rnd & 1 ? energy : -energy
      }
      // filtro em treliça de 10 andares (inteiros de 16 bits, como na biblioteca)
      const u = new Array(11)
      u[10] = u10
      for (let i = 9; i >= 2; i--) u[i] = s16(u[i + 1] - ((k[i] * x[i]) >> 7))
      u[1] = s16(u[2] - ((Math.imul(k[1], x[1]) << 1) >> 16))
      u[0] = s16(u[1] - ((Math.imul(k[0], x[0]) << 1) >> 16))
      for (let i = 9; i >= 3; i--) x[i] = s16(x[i - 1] + ((k[i - 1] * u[i - 1]) >> 7))
      x[2] = s16(x[1] + ((Math.imul(k[1], u[1]) << 1) >> 16))
      x[1] = s16(x[0] + ((Math.imul(k[0], u[0]) << 1) >> 16))
      x[0] = u[0]
      next = ((u[0] >> 2) + 0x80) & 0xff
    }
    if (done) break
    nextFrame()
  }
  return Int8Array.from(out)
}

const FIFO = 24
let seq = 0

export default {
  header: 'Talkie.h',
  globals: { ORIGINAL_SAMPLE_RATE: RATE, SAMPLE_RATE_DEFAULT: RATE, FIFO_BUFFER_SIZE: FIFO, TALKIE_USE_PIN_FLAG: 0xff, TALKIE_DO_NOT_USE_PIN_FLAG: 0 },
  classes: {
    Talkie: (env) => {
      const prof = env.board || {}
      // pinos de saída da biblioteca em cada placa
      const defaults = () => {
        if (prof.dac?.length) return [prof.dac[0], 0] // ESP32: DAC no GPIO25
        if (/2560|1280/.test(prof.mcu || '')) return [6, 7] // Mega: OC4A / OC4B
        if (/^AT(mega|tiny)/.test(prof.mcu || '')) return [3, 11] // Uno/Nano: OC2B e OC2A (invertido)
        return [3, 0]
      }
      return class Talkie {
        constructor(nonInv = true, inv = true) {
          const [a, b] = defaults()
          this.NonInvertedOutputPin = nonInv ? a : 0
          this.InvertedOutputPin = inv ? b : 0
          this.free = FIFO
          this._end = 0 // fim (µs do programa) da última palavra na fila
          this._clips = []
          this._timer = null
          this._noted = false
          env.onReset(() => this.terminate())
        }
        _pins() {
          return [this.NonInvertedOutputPin, this.InvertedOutputPin].filter((n) => n > 0 && n < (env.pins?.length || 0))
        }
        // pinos a falar: saída (DAC a meio / PWM de 62,5 kHz a 50 %) com a lista de clips
        _drive(on) {
          const dac = !!prof.dac?.includes(this.NonInvertedOutputPin)
          for (const n of this._pins()) {
            const p = env.pins[n]
            if (on) Object.assign(p, { mode: 'OUTPUT', tone: 0, pcm: this._clips, ...(dac && n === this.NonInvertedOutputPin ? { pwm: false, dac: 1.65 } : { dac: null, out: 1, pwm: true, duty: 0.5, freq: 62500 }) })
            else Object.assign(p, { mode: 'INPUT', out: 0, pwm: false, duty: 0, dac: null, pcm: null })
          }
          env.touch()
        }
        _schedule(data) {
          const t = env.rt.t
          if (!this._noted && !this._pins().length) {
            this._noted = true
            env.warnOnce('talkiePin', i18n.m('Talkie: sem pino de saída — use voice.beginPWM(pino) ou ligue o altifalante ao pino da biblioteca.', 'Talkie: no output pin — use voice.beginPWM(pin) or connect the speaker to the library pin.'))
          }
          const samples = synthLPC(data)
          const t0 = Math.max(t, this._end)
          const dur = (samples.length / RATE) * 1e6
          this._clips = [...this._clips.filter((c) => c.t0 + c.dur > t), { seq: ++seq, t0, dur, rate: RATE, data: samples }]
          this._end = t0 + dur
          this._drive(true)
          // fim da fala: os pinos voltam a entrada (como terminateHardware())
          this._timer?.stop()
          this._timer = env.addTimer(this._end - t, () => {
            this._timer?.stop()
            this._timer = null
            if (env.rt.t >= this._end - 1) this._drive(false)
          })
          return t0 + dur
        }
        *_waitUntil(end) {
          while (env.rt.t < end) {
            env.rt.t = Math.min(end, env.rt.t + 5000)
            if (env.rt.t >= env.rt.target) yield
          }
        }
        beginPWM(pin) {
          this.NonInvertedOutputPin = pin
          this.InvertedOutputPin = 0
        }
        say(data) {
          if (!data) return undefined
          const end = this._schedule(data)
          const self = this
          return blocking(function* () {
            yield* self._waitUntil(end)
          })
        }
        sayQ(data) {
          if (!data) {
            this.stop()
            return this.free
          }
          this._schedule(data)
          return this.getFree()
        }
        getFree() {
          const t = env.rt.t
          const queued = this._clips.filter((c) => c.t0 > t).length
          this.free = Math.max(0, FIFO - queued)
          return this.free
        }
        wait() {
          const self = this
          return blocking(function* () {
            yield* self._waitUntil(self._end)
          })
        }
        isTalking() {
          return env.rt.t < this._end
        }
        getNumberOfWords() {
          const t = env.rt.t
          return this._clips.filter((c) => c.t0 + c.dur > t).length
        }
        // a palavra atual acaba; as da fila são descartadas
        stop() {
          const t = env.rt.t
          const cur = this._clips.find((c) => c.t0 <= t && c.t0 + c.dur > t)
          this._clips = cur ? [cur] : []
          this._end = cur ? cur.t0 + cur.dur : t
          if (!cur) this._drive(false)
          else this._drive(true)
        }
        terminate() {
          this._clips = []
          this._end = env.rt.t || 0
          this._timer?.stop()
          this._timer = null
          if (env.pins) this._drive(false)
        }
        resetFIFO() {
          this.stop()
        }
        initializeHardware() {}
        terminateHardware() {
          this.terminate()
        }
        doNotUseInvertedOutput(v = true) {
          if (v) this.InvertedOutputPin = 0
        }
        doNotUseNonInvertedOutput(v = true) {
          if (v) this.NonInvertedOutputPin = 0
        }
        digitalWriteInvertedOutput(v) {
          if (this.InvertedOutputPin) env.api.digitalWrite(this.InvertedOutputPin, v)
        }
        digitalWriteNonInvertedOutput(v) {
          if (this.NonInvertedOutputPin) env.api.digitalWrite(this.NonInvertedOutputPin, v)
        }
      }
    },
  },
}
