// PulseSensorPlayground (World Famous Electronics): deteção de batimentos no sensor de pulso.
// Como a biblioteca real: amostras de 2 em 2 ms (a interrupção do Timer), limiar adaptativo
// (metade da amplitude do último batimento), primeiro batimento descartado, BPM = média dos
// últimos 10 intervalos (IBI). As amostras dos ms que o programa passou noutra coisa saem da
// forma de onda do sensor (parts/heartbeat.js: fase atual − bpm × tempo).
import { ppg } from '../parts/heartbeat.js'

const SAMPLE_MS = 2

export default {
  header: 'PulseSensorPlayground.h',
  globals: { SERIAL_PLOTTER: 1, PROCESSING_VISUALIZER: 2, USE_ARDUINO_INTERRUPTS: 1 },
  classes: {
    PulseSensorPlayground: (env) =>
      class PulseSensorPlayground {
        constructor() {
          this.pin = null
          this.threshSetting = 550
          this.reset()
          this.lastUs = null
          this.started = false
        }
        reset() {
          Object.assign(this, { thresh: this.threshSetting ?? 550, P: 512, T: 512, IBI: 750, BPM: 0, amp: 100, Pulse: false, QS: false, firstBeat: true, secondBeat: false, rate: new Array(10).fill(0), sampleCounter: 0, lastBeatTime: 0, signal: 512, newSample: false })
        }
        analogInput(pin) {
          this.pin = pin
        }
        blinkOnPulse(pin) {
          this.blinkPin = pin
        }
        fadeOnPulse(pin) {
          this.fadePin = pin
        }
        setSerial() {}
        setOutputType() {}
        setThreshold(t) {
          this.threshSetting = +t
          this.thresh = +t
        }
        begin() {
          if (this.pin == null) return false
          this.reset()
          this.lastUs = env.rt.t
          this.started = true
          if (this.blinkPin != null) env.api.pinMode(this.blinkPin, 'OUTPUT')
          return true
        }
        pause() {
          this.started = false
          return true
        }
        resume() {
          this.lastUs = env.rt.t
          this.started = true
          return true
        }
        isPaused() {
          return !this.started
        }
        // amostras desde a última chamada (no máximo os últimos 5 s)
        _update() {
          if (!this.started || this.pin == null) return
          const now = env.rt.t
          let n = Math.floor((now - this.lastUs) / (SAMPLE_MS * 1000))
          if (n <= 0) return
          this.lastUs += n * SAMPLE_MS * 1000
          n = Math.min(n, 2500)
          const sensor = env.partsOnPin(this.pin, 'heartbeat')[0]
          const s = sensor && env.state(sensor.id)
          const counts = env.api.analogRead(this.pin)
          // escala contagens / fração de VCC (a mesma do analogRead agora)
          const k = s?.powered && s.frac ? counts / s.frac : null
          const bpm = sensor ? +(env.input(sensor.id).value ?? 72) : 0
          for (let i = n - 1; i >= 0; i--) {
            let v = counts
            if (k && bpm > 0) {
              const ph = ((((s.ph ?? 0) - (bpm / 60) * ((i * SAMPLE_MS) / 1000)) % 1) + 1) % 1
              v = Math.round(k * (0.5 + 0.16 * ppg(ph)))
            }
            this._process(v)
          }
          if (this.blinkPin != null) env.api.digitalWrite(this.blinkPin, this.Pulse ? 1 : 0)
        }
        // Pulse.cpp (processLatestSample), passo a passo
        _process(sig) {
          this.signal = sig
          this.newSample = true
          this.sampleCounter += SAMPLE_MS
          const N = this.sampleCounter - this.lastBeatTime
          if (sig < this.thresh && N > (this.IBI / 5) * 3 && sig < this.T) this.T = sig
          if (sig > this.thresh && sig > this.P) this.P = sig
          if (N > 250 && sig > this.thresh && !this.Pulse && N > (this.IBI / 5) * 3) {
            this.Pulse = true
            this.IBI = this.sampleCounter - this.lastBeatTime
            this.lastBeatTime = this.sampleCounter
            if (this.secondBeat) {
              this.secondBeat = false
              this.rate.fill(this.IBI)
            }
            if (this.firstBeat) {
              this.firstBeat = false
              this.secondBeat = true
              return
            }
            this.rate.shift()
            this.rate.push(this.IBI)
            this.BPM = Math.round(60000 / (this.rate.reduce((a, b) => a + b, 0) / 10))
            this.QS = true
          }
          if (sig < this.thresh && this.Pulse) {
            this.Pulse = false
            this.amp = this.P - this.T
            this.thresh = this.amp / 2 + this.T
            this.P = this.thresh
            this.T = this.thresh
          }
          if (N > 2500) {
            // 2,5 s sem batimento: recomeça (sem dedo)
            Object.assign(this, { thresh: this.threshSetting, P: 512, T: 512, lastBeatTime: this.sampleCounter, firstBeat: true, secondBeat: false, BPM: 0, QS: false })
          }
        }
        sawNewSample() {
          this._update()
          const r = this.newSample
          this.newSample = false
          return r
        }
        sawStartOfBeat() {
          this._update()
          const r = this.QS
          this.QS = false
          return r
        }
        isInsideBeat() {
          this._update()
          return this.Pulse
        }
        getLatestSample() {
          this._update()
          return this.signal
        }
        getBeatsPerMinute() {
          this._update()
          return this.BPM
        }
        getInterBeatIntervalMs() {
          this._update()
          return this.IBI
        }
        getPulseAmplitude() {
          return this.amp
        }
        getLastBeatTime() {
          return this.lastBeatTime
        }
        outputSample() {
          this._update()
          env.api.Serial.println(this.signal)
        }
        outputBeat() {
          env.api.Serial.print('BPM: ')
          env.api.Serial.println(this.BPM)
        }
      },
  },
}
