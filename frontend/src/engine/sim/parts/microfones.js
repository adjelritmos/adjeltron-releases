// Microfones (shared/parts/microfones.js). Do nível sonoro à tensão, como nas folhas de dados:
//   pressão   p = 20 µPa · 10^(dB/20)      (94 dB = 1 Pa eficaz)
//   eletreto  −44 dBV/Pa = 6,3 mV/Pa com 2,2 kΩ → 2,87 µA/Pa, sobre ~0,25 mA de repouso
//   MAX4466   6,3 mV/Pa × ganho (25–125), à volta de VCC/2, corta a ~50 mV das pontas
//   MAX9814   6,3 mV/Pa × 100 / 316 / 1000 (40/50/60 dB), à volta de 1,25 V; o AGC baixa o ganho
//             para a onda não passar de 2 V de ponta a ponta (ataca depressa, recupera em ~0,5 s)
//   INMP441   −26 dBFS a 94 dB (a amostra de 24 bits faz-se na biblioteca, libs/ESP_I2S.js)
// A onda é amostrada a cada 1 ms com fase ao acaso (o som nunca está em fase com as leituras).
import { clamp, modulePower, powerDiagnose } from './_util.js'
import { soundOf } from './_ambient.js'
import { noise } from './_groupG.js'
import * as i18n from '../../../../../shared/i18n.js'

const MIC = 6.3e-3 // V/Pa
const MIC_A = MIC / 2200 // A/Pa
const I_DC = 0.25e-3 // A
const RB = 1e6 // fonte de corrente quase ideal (Norton)
export const pascal = (db) => 20e-6 * 10 ** (db / 20) // Pa eficaz
// tensão/corrente instantânea de um seno com valor eficaz a
const wave = (a) => a * Math.SQRT2 * Math.sin(Math.random() * 2 * Math.PI)
const r1 = (x, k = 10) => Math.round(x * k) / k
const showDb = ({ live, input }) => (live.db = r1(soundOf(input)))

const electretMic = {
  type: 'electretMic',
  stamp({ cond, src, s }) {
    // com menos de ~1 V (ou ao contrário) o FET não regula: comporta-se como uma resistência
    if (!s.on) return cond('+', '-', 1 / 4000)
    src('+', '-', -(I_DC + (s.wave || 0)) * RB, RB, { kind: 'mic' })
  },
  update({ vd, set }) {
    const v = vd('+', '-')
    set('on', v > 1)
    set('high', v > 10)
  },
  step({ s, input, invalidate, vd, log, part }) {
    if (vd('+', '-') > 10.5 && !s.warned) {
      s.warned = true
      log(i18n.m(`⚠ ${part.id}: mais de 10 V no microfone (máximo da folha de dados). Baixe a alimentação ou aumente a resistência.`, `⚠ ${part.id}: more than 10 V on the microphone (datasheet maximum). Lower the supply or increase the resistor.`), 'warn')
    }
    s.wave = s.on ? wave(MIC_A * pascal(soundOf(input))) : 0
    if (s.on) invalidate()
  },
  output(ctx) {
    showDb(ctx)
    ctx.live.v = r1(ctx.vd('+', '-'), 1000)
    ctx.live.powered = !!ctx.s.on
  },
  diagnose({ isC, vd, name, issues, part }) {
    if (!isC('+') || !isC('-')) return issues.push({ level: 'info', msg: i18n.m(`${name}: − ao GND e + a uma resistência de 2,2 kΩ para o 5V (ou 3,3 V).`, `${name}: − to GND and + to a 2.2 kΩ resistor going to 5V (or 3.3 V).`), parts: [part.id] })
    const v = vd('+', '-')
    if (v < -0.3) issues.push({ level: 'warn', msg: i18n.m(`${name} ligado ao contrário: o − é o terminal ligado à caixa de metal.`, `${name} connected backwards: − is the terminal tied to the metal case.`), parts: [part.id] })
    else if (v < 1) issues.push({ level: 'warn', msg: i18n.m(`${name}: só ${v.toFixed(2)} V no + (precisa de ≥ 1 V). Falta a resistência de ~2,2 kΩ ao VCC, ou é grande demais.`, `${name}: only ${v.toFixed(2)} V on + (needs ≥ 1 V). The ~2.2 kΩ resistor to VCC is missing or too large.`), parts: [part.id] })
    else if (v > 10) issues.push({ level: 'warn', msg: i18n.m(`${name}: ${v.toFixed(1)} V (máximo 10 V).`, `${name}: ${v.toFixed(1)} V (maximum 10 V).`), parts: [part.id] })
  },
}

const ampModule = ({ type, vcc, amps, vmin, vmax, vdmg, label, sample }) => ({
  type,
  stamp({ cond, src, s, vd }) {
    if (s.damaged) return cond(vcc, 'GND', 1e-9)
    cond(vcc, 'GND', amps / 5)
    if (!s.powered) return cond('OUT', 'GND', 1e-5)
    const v = vd(vcc, 'GND')
    src('OUT', 'GND', clamp(s.out ?? 0, 0.05, v - 0.05), 200)
  },
  update: (ctx) => modulePower(ctx, vmin, vmax, vdmg, vcc),
  step(ctx) {
    const { s, invalidate, vd } = ctx
    if (!s.powered) return
    s.out = sample(ctx, vd(vcc, 'GND'))
    invalidate()
  },
  output(ctx) {
    showDb(ctx)
    ctx.live.powered = !!ctx.s.powered && !ctx.s.damaged
    ctx.live.vout = r1(ctx.s.out ?? 0, 1000)
    if (ctx.s.g) ctx.live.gain = Math.round(ctx.s.g)
  },
  diagnose(ctx) {
    powerDiagnose(ctx, { vmax, pos: vcc, label })
    if (!ctx.isC('OUT')) ctx.issues.push({ level: 'info', msg: i18n.m(`${ctx.name}: ligue OUT a uma entrada analógica.`, `${ctx.name}: connect OUT to an analog input.`), parts: [ctx.part.id] })
  },
})

const max4466 = ampModule({
  type: 'max4466', vcc: 'VCC', amps: 0.5e-3, vmin: 2.3, vmax: 5.6, vdmg: 6.1,
  label: 'VCC → 3,3 V (ou 5V) e GND → GND',
  sample: ({ cfg, input }, v) => v / 2 + wave(MIC * (+cfg.gain || 100) * pascal(soundOf(input))) + noise(0.003),
})

const max9814 = ampModule({
  type: 'max9814', vcc: 'VDD', amps: 3e-3, vmin: 2.6, vmax: 5.6, vdmg: 6.1,
  label: 'VDD → 3,3 V (ou 5V) e GND → GND',
  sample: ({ s, part, input, circuit, dt }) => {
    const net = (p) => circuit.nets.netOf(part.id, p)
    if (!s.gMax) s.gMax = net('GAIN') === net('GND') ? 316 : net('GAIN') === net('VDD') ? 100 : 1000
    const a = MIC * pascal(soundOf(input)) * Math.SQRT2
    const want = Math.min(s.gMax, 1 / Math.max(a, 1e-9)) // 1 V de pico
    const g = s.g ?? s.gMax
    s.g = g + (want - g) * Math.min(1, dt / (want < g ? 0.002 : 0.5))
    return 1.25 + clamp(wave((a / Math.SQRT2) * s.g), -1, 1) + noise(0.004)
  },
})

const fc04 = {
  type: 'soundSensorFC04',
  stamp({ cond, src, s, vd }) {
    if (s.damaged) return cond('VCC', 'GND', 1e-9)
    cond('VCC', 'GND', 4e-3 / 5)
    if (!s.powered) return cond('OUT', 'VCC', 1e-4)
    // coletor aberto com pull-up de 10 kΩ
    src('OUT', 'GND', s.trig ? 0 : vd('VCC', 'GND'), s.trig ? 50 : 10000)
  },
  update: (ctx) => modulePower(ctx, 3.0, 6, 6.5),
  step({ s, cfg, input, invalidate }) {
    // só os picos da onda passam o limiar
    const trig = !!s.powered && wave(pascal(soundOf(input))) > pascal(+cfg.db || 70) * Math.SQRT2
    if (trig !== !!s.trig) {
      s.trig = trig
      invalidate()
    }
  },
  output(ctx) {
    showDb(ctx)
    ctx.live.powered = !!ctx.s.powered && !ctx.s.damaged
    ctx.live.led = ctx.live.powered && !!ctx.s.trig
  },
  diagnose(ctx) {
    powerDiagnose(ctx)
    if (!ctx.isC('OUT')) ctx.issues.push({ level: 'info', msg: i18n.m(`${ctx.name}: ligue OUT a um pino digital.`, `${ctx.name}: connect OUT to a digital pin.`), parts: [ctx.part.id] })
  },
}

const inmp441 = {
  type: 'inmp441',
  stamp({ cond, s }) {
    cond('VDD', 'GND', s.damaged ? 1e-9 : 1.4e-3 / 3.3)
    cond('SD', 'GND', 1e-5)
    cond('L/R', 'GND', 1e-7)
  },
  update: (ctx) => modulePower(ctx, 1.6, 3.65, 4.2, 'VDD'),
  step({ s, vd }) {
    s.right = vd('L/R', 'GND') > 0.5 * vd('VDD', 'GND')
  },
  output(ctx) {
    showDb(ctx)
    ctx.live.powered = !!ctx.s.powered && !ctx.s.damaged
  },
  diagnose(ctx) {
    const { isC, issues, name, part } = ctx
    powerDiagnose(ctx, { vmax: 3.65, pos: 'VDD', label: 'VDD → 3,3 V e GND → GND' })
    const miss = ['SCK', 'WS', 'SD'].filter((p) => !isC(p))
    if (miss.length) issues.push({ level: 'info', msg: i18n.m(`${name}: falta ligar ${miss.join(', ')} a GPIO da placa (I2S).`, `${name}: ${miss.join(', ')} still to be connected to board GPIOs (I2S).`), parts: [part.id] })
    if (!isC('L/R')) issues.push({ level: 'warn', msg: i18n.m(`${name}: L/R no ar — ligue-o ao GND (canal esquerdo) ou ao VDD (direito).`, `${name}: L/R floating — connect it to GND (left channel) or VDD (right).`), parts: [part.id] })
  },
}

export default [electretMic, max4466, max9814, fc04, inmp441]
