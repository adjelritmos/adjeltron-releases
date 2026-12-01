// AD590: fonte de corrente I = 1 µA/K × T(K) do + para o −, para 4–30 V aos terminais. Abaixo de
// ~4 V a corrente cai (fica sem margem para regular); ao contrário não conduz (proteção a −20 V);
// acima de 44 V (máximo absoluto) queima. No circuito é um equivalente de Norton quase ideal:
// fonte de −I·RB com RB = 100 MΩ em série (erro < 0,1 % com 30 V aos terminais).
import { clamp } from './_util.js'
import { tempOf } from './_ambient.js'
import * as i18n from '../../../../../shared/i18n.js'

const RB = 1e8
const amps = (tC) => Math.max(0, tC + 273.15) * 1e-6

export default {
  type: 'ad590',
  stamp({ cond, src, s, input }) {
    if (s.damaged) return cond('+', '-', 1e-9)
    const i = amps(tempOf(input, 25)) * (s.comp ?? 1)
    src('+', '-', -i * RB, RB, { kind: 'ad590' })
  },
  update({ vd, set, s }) {
    const v = vd('+', '-')
    // margem para regular: cheia a partir de 4 V; abaixo a corrente cai até 0 V
    set('comp', s.damaged ? 0 : Math.round(clamp(v / 4, 0, 1) * 100) / 100)
    set('low', !s.damaged && v < 3.95)
  },
  step({ s, vd, log, invalidate }) {
    const v = vd('+', '-')
    s.overMs = v > 44 || v < -20 ? (s.overMs || 0) + 1 : 0
    if (s.overMs > 50 && !s.damaged) {
      s.damaged = true
      invalidate()
      log(i18n.m(`💥 O AD590 queimou: ${v.toFixed(1)} V aos terminais (máximo +44 V / −20 V).`, `💥 The AD590 burned out: ${v.toFixed(1)} V across its terminals (maximum +44 V / −20 V).`), 'error')
    }
  },
  output({ live, s, input, vd }) {
    const t = tempOf(input, 25)
    const v = vd('+', '-')
    Object.assign(live, { temp: t, uA: Math.round(amps(t) * (s.comp ?? 1) * 1e7) / 10, v: Math.round(v * 100) / 100, low: !!s.low, damaged: !!s.damaged })
  },
  diagnose({ vd, isC, s, name, issues, part }) {
    const v = vd('+', '-')
    if (s.damaged) return
    if (!isC('+') || !isC('-')) return issues.push({ level: 'info', msg: i18n.m(`${name}: ligue + à alimentação (5–30 V) e − a uma resistência para GND (V = I × R; 1 kΩ → 1 mV/K).`, `${name}: connect + to the supply (5–30 V) and − to a resistor to GND (V = I × R; 1 kΩ → 1 mV/K).`), parts: [part.id] })
    if (v < -0.5) issues.push({ level: 'warn', msg: i18n.m(`${name} ligado ao contrário (${v.toFixed(1)} V): não conduz. + do lado da alimentação, − do lado da resistência.`, `${name} connected backwards (${v.toFixed(1)} V): it does not conduct. + toward the supply, − toward the resistor.`), parts: [part.id] })
    else if (v < 3.95) issues.push({ level: 'warn', msg: i18n.m(`${name}: só ${v.toFixed(2)} V entre + e − (precisa de ≥ 4 V): a corrente já não é 1 µA/K. Baixe a resistência de saída ou suba a alimentação.`, `${name}: only ${v.toFixed(2)} V between + and − (needs ≥ 4 V): the current is no longer 1 µA/K. Lower the output resistor or raise the supply.`), parts: [part.id] })
    else if (v > 30) issues.push({ level: 'warn', msg: i18n.m(`${name}: ${v.toFixed(1)} V entre + e − (máximo de funcionamento 30 V).`, `${name}: ${v.toFixed(1)} V between + and − (operating maximum 30 V).`), parts: [part.id] })
  },
}
