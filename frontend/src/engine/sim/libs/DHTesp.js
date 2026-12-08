// DHTesp ("DHT sensor library for ESPx", beegee-tokyo): a biblioteca do DHT11/DHT22 mais usada
// no ESP32 (é a dos exemplos do Wokwi). A leitura do sensor é a mesma da DHT.js; aqui fica a API:
//   dht.setup(pino, DHTesp::DHT22)  getTemperature()  getHumidity()  getTempAndHumidity()
//   getStatus() / getStatusString()  computeHeatIndex / DewPoint / Perception / AbsoluteHumidity
// Como no real: entre leituras com menos de getMinimumSamplingPeriod() (2 s no DHT22, 1 s no
// DHT11) devolve a leitura anterior; com erro (sem sensor, sem alimentação…) devolve NaN e
// getStatus() dá ERROR_TIMEOUT. AUTO_DETECT tenta DHT22 e, se falhar, DHT11.
import { makeDHT } from './DHT.js'
import * as i18n from '../../../../../shared/i18n.js'

const AUTO_DETECT = 0
const DHT11 = 1
const DHT22 = 2
const AM2302 = 3
const RHT03 = 4
const ERROR_NONE = 0
const ERROR_TIMEOUT = 1

class TempAndHumidity {
  constructor(temperature = NaN, humidity = NaN) {
    this.temperature = temperature
    this.humidity = humidity
  }
}

const toFahrenheit = (c) => 1.8 * c + 32
const toCelsius = (f) => (f - 32) / 1.8

const makeDHTesp = (env) => {
  const DHT = makeDHT(env)
  return class DHTesp {
    static AUTO_DETECT = AUTO_DETECT
    static DHT11 = DHT11
    static DHT22 = DHT22
    static AM2302 = AM2302
    static RHT03 = RHT03
    static ERROR_NONE = ERROR_NONE
    static ERROR_TIMEOUT = ERROR_TIMEOUT
    static ERROR_CHECKSUM = 2
    constructor() {
      this.pin = -1
      this.model = AUTO_DETECT
      this.error = ERROR_TIMEOUT
      this.temperature = NaN
      this.humidity = NaN
      this.dht = null
    }
    setup(pin, model = AUTO_DETECT) {
      this.pin = pin
      this.model = model
      this._open()
      if (model === AUTO_DETECT) {
        this.model = DHT22
        this._open()
        this.readSensor()
        if (this.error === ERROR_TIMEOUT) {
          this.model = DHT11
          this._open()
          this.readSensor()
        }
      }
    }
    _open() {
      this.dht = new DHT(this.pin, this.model === DHT11 ? 11 : 22)
      this.dht.begin() // a primeira leitura é já (como o resetTimer() da biblioteca)
    }
    resetTimer() {
      if (this.dht) this.dht.last = -Infinity
    }
    readSensor() {
      if (!this.dht) {
        env.warnOnce('dhtespSetup', i18n.m('DHTesp: chame dht.setup(pino, DHTesp::DHT22) no setup() antes de ler o sensor.', 'DHTesp: call dht.setup(pin, DHTesp::DHT22) in setup() before reading the sensor.'))
        this.error = ERROR_TIMEOUT
        this.temperature = this.humidity = NaN
        return
      }
      const before = this.dht.last
      const ok = this.dht.read()
      if (this.dht.last === before) return // dentro do intervalo mínimo: fica a leitura anterior
      this.error = ok ? ERROR_NONE : ERROR_TIMEOUT
      this.temperature = ok ? this.dht.result.t : NaN
      this.humidity = ok ? this.dht.result.h : NaN
    }
    getTemperature() {
      this.readSensor()
      return this.error === ERROR_NONE ? this.temperature : NaN
    }
    getHumidity() {
      this.readSensor()
      return this.error === ERROR_NONE ? this.humidity : NaN
    }
    getTempAndHumidity() {
      this.readSensor()
      return this.error === ERROR_NONE ? new TempAndHumidity(this.temperature, this.humidity) : new TempAndHumidity()
    }
    getStatus() {
      return this.error
    }
    getStatusString() {
      return ['OK', 'TIMEOUT', 'CHECKSUM'][this.error] || 'UNKNOWN'
    }
    getModel() {
      return this.model
    }
    getPin() {
      return this.pin
    }
    getMinimumSamplingPeriod() {
      return this.model === DHT11 ? 1000 : 2000
    }
    getNumberOfDecimalsTemperature() {
      return this.model === DHT11 ? 0 : 1
    }
    getNumberOfDecimalsHumidity() {
      return this.model === DHT11 ? 0 : 1
    }
    getLowerBoundTemperature() {
      return this.model === DHT11 ? 0 : -40
    }
    getUpperBoundTemperature() {
      return this.model === DHT11 ? 50 : 125
    }
    getLowerBoundHumidity() {
      return this.model === DHT11 ? 20 : 0
    }
    getUpperBoundHumidity() {
      return this.model === DHT11 ? 90 : 100
    }
    static toFahrenheit(c) {
      return toFahrenheit(c)
    }
    static toCelsius(f) {
      return toCelsius(f)
    }
    toFahrenheit(c) {
      return toFahrenheit(c)
    }
    toCelsius(f) {
      return toCelsius(f)
    }
    // índice de calor (NOAA/Rothfusz); aqui, ao contrário da Adafruit, o omissão é °C
    computeHeatIndex(temperature, humidity, isFahrenheit = false) {
      return new DHT(this.pin, 22).computeHeatIndex(temperature, humidity, !!isFahrenheit)
    }
    // ponto de orvalho (algoritmo de wahiduddin.net usado pela biblioteca)
    computeDewPoint(temperature, humidity, isFahrenheit = false) {
      const t = isFahrenheit ? toCelsius(temperature) : temperature
      const a0 = 373.15 / (273.15 + t)
      let sum = -7.90298 * (a0 - 1)
      sum += 5.02808 * Math.log10(a0)
      sum += -1.3816e-7 * (Math.pow(10, 11.344 * (1 - 1 / a0)) - 1)
      sum += 8.1328e-3 * (Math.pow(10, -3.49149 * (a0 - 1)) - 1)
      sum += Math.log10(1013.246)
      const vp = Math.pow(10, sum - 3) * humidity
      let td = Math.log(vp / 0.61078)
      td = (241.88 * td) / (17.558 - td)
      return isFahrenheit ? toFahrenheit(td) : td
    }
    // perceção humana a partir do ponto de orvalho: 0 (seco) … 7 (muito desconfortável)
    computePerception(temperature, humidity, isFahrenheit = false) {
      const dp = this.computeDewPoint(isFahrenheit ? toCelsius(temperature) : temperature, humidity, false)
      const limits = [10, 13, 16, 18, 21, 24, 26]
      const i = limits.findIndex((l) => dp < l)
      return i < 0 ? 7 : i
    }
    // humidade absoluta em g/m³
    computeAbsoluteHumidity(temperature, humidity, isFahrenheit = false) {
      const t = isFahrenheit ? toCelsius(temperature) : temperature
      return (6.112 * Math.exp((17.67 * t) / (243.5 + t)) * humidity * 2.1674) / (t + 273.15)
    }
  }
}

export default {
  header: 'DHTesp.h',
  globals: {
    // enum Perception
    Perception_Dry: 0,
    Perception_VeryComfy: 1,
    Perception_Comfy: 2,
    Perception_Ok: 3,
    Perception_UnComfy: 4,
    Perception_QuiteUnComfy: 5,
    Perception_VeryUnComfy: 6,
    Perception_SevereUncomfy: 7,
  },
  classes: { DHTesp: makeDHTesp, TempAndHumidity: () => TempAndHumidity },
}
