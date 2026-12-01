// RTClib (Adafruit): RTC_DS1307, RTC_DS3231, RTC_Millis, DateTime e TimeSpan.
// A hora vem do estado da peça RTC (../parts/_rtc.js), que anda com o tempo simulado.
// DateTime guarda segundos "locais" desde 1970 (como a biblioteca: sem fuso horário).
import { rtcSeconds, rtcSet, localNow } from '../parts/_rtc.js'
import { i2cHint } from './_i2c.js'
import * as i18n from '../../../../../shared/i18n.js'

// modos dos alarmes (valores da RTClib: Ds3231Alarm1Mode / Ds3231Alarm2Mode)
const DS3231_A1_PerSecond = 0x0f, DS3231_A1_Second = 0x0e, DS3231_A1_Minute = 0x0c, DS3231_A1_Hour = 0x08, DS3231_A1_Date = 0x00, DS3231_A1_Day = 0x10
const DS3231_A2_PerMinute = 0x7, DS3231_A2_Minute = 0x6, DS3231_A2_Hour = 0x4, DS3231_A2_Date = 0x0, DS3231_A2_Day = 0x8
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SECS_2000 = 946684800
const p2 = (v) => String(v).padStart(2, '0')

// DateTime: pode ser chamado com ou sem "new" (DateTime(2024, 1, 1) é comum em C++)
function DateTime(a, b, c, d, e, f) {
  if (!(this instanceof DateTime)) return new DateTime(a, b, c, d, e, f)
  let t
  if (a instanceof DateTime) t = a.t
  else if (a instanceof TimeSpan) t = a.s
  else if (typeof a === 'string') {
    // DateTime(F(__DATE__), F(__TIME__)): "Nov  4 2026", "19:30:05"
    const m = a.trim().split(/\s+/)
    const [hh, mm, ss] = String(b || '0:0:0').split(':').map(Number)
    t = Date.UTC(+m[2], Math.max(0, MON.indexOf(m[0])), +m[1], hh || 0, mm || 0, ss || 0) / 1000
  } else if (b === undefined) t = a === undefined ? SECS_2000 : Number(a)
  else t = Date.UTC(a < 100 ? 2000 + a : a, (b || 1) - 1, c ?? 1, d ?? 0, e ?? 0, f ?? 0) / 1000
  this.t = Math.floor(Number.isFinite(t) ? t : SECS_2000)
}
const D = (o) => new Date(o.t * 1000)
Object.assign(DateTime.prototype, {
  year() { return D(this).getUTCFullYear() },
  month() { return D(this).getUTCMonth() + 1 },
  day() { return D(this).getUTCDate() },
  hour() { return D(this).getUTCHours() },
  minute() { return D(this).getUTCMinutes() },
  second() { return D(this).getUTCSeconds() },
  dayOfTheWeek() { return D(this).getUTCDay() },
  twelveHour() { const h = this.hour() % 12; return h === 0 ? 12 : h },
  isPM() { return this.hour() >= 12 ? 1 : 0 },
  unixtime() { return this.t },
  secondstime() { return this.t - SECS_2000 },
  isValid() { return this.t >= SECS_2000 },
  // timestamp(DateTime::TIMESTAMP_FULL | _TIME | _DATE) — ISO 8601 como na biblioteca
  timestamp(opt = 0) {
    const date = `${this.year()}-${p2(this.month())}-${p2(this.day())}`
    const time = `${p2(this.hour())}:${p2(this.minute())}:${p2(this.second())}`
    return opt === 1 ? time : opt === 2 ? date : `${date}T${time}`
  },
  // aritmética como os operadores do C++ (DateTime + TimeSpan, DateTime − DateTime, <, >):
  // o número é o tempo em segundos; `DateTime b = a + TimeSpan(…)` volta a DateTime no tradutor
  valueOf() { return this.t },
  // toString("hh:mm:ss") / ("DD/MM/YYYY") — como a biblioteca, substitui os campos no texto
  toString(fmt = 'YYYY-MM-DD hh:mm:ss') {
    return String(fmt)
      .replace('YYYY', this.year())
      .replace('YY', p2(this.year() % 100))
      .replace('MMM', MON[this.month() - 1])
      .replace('MM', p2(this.month()))
      .replace('DDD', ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][this.dayOfTheWeek()])
      .replace('DD', p2(this.day()))
      .replace('hh', p2(this.hour()))
      .replace('mm', p2(this.minute()))
      .replace('ss', p2(this.second()))
  },
})

DateTime.TIMESTAMP_FULL = 0
DateTime.TIMESTAMP_TIME = 1
DateTime.TIMESTAMP_DATE = 2

function TimeSpan(days = 0, h, m, s) {
  if (!(this instanceof TimeSpan)) return new TimeSpan(days, h, m, s)
  this.s = h === undefined ? Number(days) || 0 : days * 86400 + h * 3600 + (m || 0) * 60 + (s || 0)
}
Object.assign(TimeSpan.prototype, {
  valueOf() { return this.s },
  days() { return Math.trunc(this.s / 86400) },
  hours() { return Math.trunc(this.s / 3600) % 24 },
  minutes() { return Math.trunc(this.s / 60) % 60 },
  seconds() { return this.s % 60 },
  totalseconds() { return this.s },
})

const rtcClass = (env, type, label) =>
  class {
    constructor() {
      this.p = null
    }
    _dev(quiet) {
      const p = env.i2c(0x68, type)
      if (!p || !env.powered(p.id)) {
        if (!quiet) env.warnOnce(`rtc${type}`, i18n.m(`${label} não responde em 0x68: VCC e GND ligados? ${i2cHint(env)}.`, `${label} does not respond at 0x68: VCC and GND connected? ${i2cHint(env)}.`))
        return null
      }
      return p
    }
    begin() {
      env.rt.t += 400
      this.p = this._dev()
      return !!this.p
    }
    now() {
      env.rt.t += 800 // 8 bytes por I2C a 100 kHz
      const p = this._dev()
      if (!p) return new DateTime(SECS_2000 + 165 * 86400 + 45 * 3600) // lixo (165/165/165…) como no real
      return new DateTime(rtcSeconds(env.state(p.id), env.rt.t))
    }
    adjust(dt) {
      env.rt.t += 900
      const p = this._dev()
      if (!p) return
      const st = env.state(p.id)
      rtcSet(st, env.rt.t, new DateTime(dt).t)
      // escreve os segundos com CH = 0 (o DS1307 volta a andar) e limpa o OSF do DS3231
      st.rtcHalt = false
      st.rtcLost = false
    }
    // DS1307: o relógio pára com o bit CH (segundos, bit 7) — isrunning() lê-o
    isrunning() {
      const p = this._dev(true)
      return p && !env.state(p.id).rtcHalt ? 1 : 0
    }
    // DS3231: bit OSF — o módulo tem pilha, por isso só depois de ficar sem alimentação e sem pilha
    lostPower() {
      const p = this._dev(true)
      return !!(p && env.state(p.id).rtcLost)
    }
    // DS1307: 56 bytes de RAM com pilha (0x08–0x3F)
    readnvram(a, b, c) {
      const p = this._dev()
      const ram = p ? env.state(p.id).ram || {} : {}
      // readnvram(endereço) → byte; readnvram(buf, n, endereço) → enche buf
      if (b === undefined) return ram[0x08 + (a & 63)] ?? 0
      for (let i = 0; i < b; i++) a[i] = ram[0x08 + ((c + i) & 63)] ?? 0
    }
    writenvram(a, b, c) {
      const p = this._dev()
      if (!p) return
      const ram = (env.state(p.id).ram ||= {})
      if (c === undefined) ram[0x08 + (a & 63)] = b & 0xff
      else for (let i = 0; i < c; i++) ram[0x08 + ((a + i) & 63)] = b[i] & 0xff
    }
    // DS3231: alarmes 1 (com segundos) e 2 (minutos). O bit de alarme (A1F/A2F) fica a 1 quando a
    // hora coincide segundo o modo e só volta a 0 com clearAlarm() — como no chip
    _al(p) {
      return (env.state(p.id).rtcAlarms ||= {})
    }
    setAlarm1(dt, mode = 0) {
      return this._setAl(1, dt, mode)
    }
    setAlarm2(dt, mode = 0) {
      return this._setAl(2, dt, mode)
    }
    _setAl(n, dt, mode) {
      env.rt.t += 900
      const p = this._dev()
      if (!p) return false
      const now = Math.floor(rtcSeconds(env.state(p.id), env.rt.t))
      this._al(p)[n] = { t: new DateTime(dt).t, mode: Number(mode) || 0, from: now, fired: false }
      return true
    }
    _match(a, n, t) {
      const x = new Date(t * 1000)
      const y = new Date(a.t * 1000)
      // o alarme 2 não tem segundos: dispara no segundo 0 do minuto
      const s = n === 2 ? x.getUTCSeconds() === 0 : x.getUTCSeconds() === y.getUTCSeconds()
      const m = x.getUTCMinutes() === y.getUTCMinutes()
      const h = x.getUTCHours() === y.getUTCHours()
      const date = x.getUTCDate() === y.getUTCDate()
      const dow = x.getUTCDay() === y.getUTCDay()
      // o que tem de coincidir em cada modo (os valores repetem-se entre o alarme 1 e o 2)
      const k = n === 1
        ? { [DS3231_A1_PerSecond]: 'any', [DS3231_A1_Second]: 's', [DS3231_A1_Minute]: 'sm', [DS3231_A1_Hour]: 'smh', [DS3231_A1_Date]: 'smhd', [DS3231_A1_Day]: 'smhw' }[a.mode]
        : { [DS3231_A2_PerMinute]: 's', [DS3231_A2_Minute]: 'sm', [DS3231_A2_Hour]: 'smh', [DS3231_A2_Date]: 'smhd', [DS3231_A2_Day]: 'smhw' }[a.mode]
      if (k === 'any') return true
      const need = k || 'smhd'
      return (!need.includes('s') || s) && (!need.includes('m') || m) && (!need.includes('h') || h) && (!need.includes('d') || date) && (!need.includes('w') || dow)
    }
    alarmFired(n) {
      env.rt.t += 300
      const p = this._dev()
      const a = p && this._al(p)[n]
      if (!a) return false
      const now = Math.floor(rtcSeconds(env.state(p.id), env.rt.t))
      // percorre os segundos desde a última verificação (no máximo 2 dias)
      for (let t = Math.max(a.from + 1, now - 172800); !a.fired && t <= now; t++) if (this._match(a, n, t)) a.fired = true
      a.from = Math.max(a.from, now)
      return a.fired
    }
    clearAlarm(n) {
      const p = this._dev(true)
      const a = p && this._al(p)[n]
      if (a) (a.fired = false), (a.from = Math.floor(rtcSeconds(env.state(p.id), env.rt.t)))
    }
    disableAlarm(n) {
      const p = this._dev(true)
      if (p) delete this._al(p)[n]
    }
    getAlarm1() {
      const p = this._dev(true)
      return new DateTime(p ? this._al(p)[1]?.t ?? SECS_2000 : SECS_2000)
    }
    getAlarm2() {
      const p = this._dev(true)
      return new DateTime(p ? this._al(p)[2]?.t ?? SECS_2000 : SECS_2000)
    }
    getTemperature() {
      env.rt.t += 300
      const p = this._dev()
      if (!p) return 0
      return Math.round((p.config?.temp ?? 24) * 4) / 4 // resolução de 0,25 °C
    }
    writeSqwPinMode() {}
    readSqwPinMode() { return 0 }
    enable32K() {}
    disable32K() {}
  }

export default {
  header: 'RTClib.h',
  globals: {
    DS1307_OFF: 0, DS1307_ON: 0x80, DS1307_SquareWave1HZ: 0x10, DS3231_OFF: 0x1c, DS3231_SquareWave1Hz: 0,
    DS3231_A1_PerSecond, DS3231_A1_Second, DS3231_A1_Minute, DS3231_A1_Hour, DS3231_A1_Date, DS3231_A1_Day,
    DS3231_A2_PerMinute, DS3231_A2_Minute, DS3231_A2_Hour, DS3231_A2_Date, DS3231_A2_Day,
  },
  env: () => {
    // data/hora "de compilação" (o simulador compila no arranque)
    const d = new Date(localNow() * 1000)
    return {
      __DATE__: `${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} ${d.getUTCFullYear()}`,
      __TIME__: `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`,
    }
  },
  classes: {
    DateTime: () => DateTime,
    TimeSpan: () => TimeSpan,
    RTC_DS1307: (env) => rtcClass(env, 'ds1307', 'RTC DS1307'),
    RTC_DS3231: (env) => rtcClass(env, 'ds3231', 'RTC DS3231'),
    RTC_Millis: (env) =>
      class RTC_Millis {
        begin(dt) {
          this.base = dt ? new DateTime(dt).t : SECS_2000
          this.t0 = env.rt.t
          return true
        }
        adjust(dt) {
          this.begin(dt)
        }
        now() {
          return new DateTime((this.base ?? SECS_2000) + Math.floor((env.rt.t - (this.t0 ?? 0)) / 1e6))
        }
      },
  },
}
