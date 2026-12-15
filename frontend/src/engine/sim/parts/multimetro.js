// Multímetro digital: bornes A (10A) / mA µA / COM / VΩ (shared/parts/multimetro.js).
//  - 10A–COM e mA–COM: derivações sempre ligadas (como num aparelho real), cada uma com o seu fusível
//  - VΩ–COM: 10 MΩ nas tensões; fonte de teste de 3 V / 10 kΩ em Ω, continuidade e díodo; aberto
//    em OFF; na capacidade, ciclos de descarga e carga com corrente conhecida (C = Q / ΔV)
// A posição do seletor e a função secundária (tecla amarela) vêm de ctx.input / da configuração.
import { MM_ELEC as E, MM_MODE, mmReading, mmRangeIdx, mmState } from '../../../../../shared/parts/multimetro.js'
import * as i18n from '../../../../../shared/i18n.js'

const TAU_DC = 0.1 // s: média do mostrador (DC)
const TAU_AC = 0.3 // s: valor eficaz (AC)
const TRIP_S = 0.02 // s acima do limite até o fusível queimar
// capacidade: carga com 10 µA (fonte de 10 V por 1 MΩ) ou 100 nA (por 100 MΩ, condensadores
// pequenos) até subir 1 V, ou 1 s; antes de cada carga descarrega por 10 Ω
const CAP_V = 10
const CAP_HI = 1e6
const CAP_LO = 1e8
const CAP_DV = 1
const CAP_TMAX = 1
const DIS_R = 10

const stateOf = (ctx) => mmState(ctx.input, ctx.cfg)
const isR = (k) => k === 'r' || k === 'cont' || k === 'diode'

// valor medido agora (antes da média), na unidade da função
function measure(fn, vd, s) {
  if (fn.kind === 'i') {
    const shunt = fn.pin === '10A' ? E.shuntA : E.shuntMa
    const blown = fn.pin === '10A' ? s.fuseA : s.fuseMa
    return blown ? 0 : vd(fn.pin, 'COM') / shunt
  }
  if (fn.kind === 'r' || fn.kind === 'cont') {
    const v = vd('V', 'COM')
    return E.vTest - v < 1e-6 ? Infinity : (E.rTest * v) / (E.vTest - v)
  }
  return vd('V', 'COM')
}

// capacidade: máquina de estados (descarrega → carrega → calcula), um passo de cada vez
function capStep(s, v, dt, invalidate) {
  const c = (s.cap ||= { st: 'dis', t: 0, R: CAP_HI, C: null })
  c.t += dt
  if (c.st === 'dis') {
    if ((c.t > 0.05 && Math.abs(v) < 0.005) || c.t > 1) Object.assign(c, { st: 'chg', t: 0, q: 0, v0: v }), invalidate()
    return
  }
  c.q += ((CAP_V - v) / c.R) * dt
  const dv = v - c.v0
  if (dv >= CAP_DV || c.t >= CAP_TMAX) {
    c.C = dv > 1e-4 ? c.q / dv : Infinity
    // carga demasiado rápida com 10 µA (condensador pequeno): a seguinte com 100 nA; demasiado
    // lenta com 100 nA (grande): volta aos 10 µA
    if (c.R === CAP_HI && c.t < 0.02) c.R = CAP_LO
    else if (c.R === CAP_LO && dv < 0.1) c.R = CAP_HI
    Object.assign(c, { st: 'dis', t: 0 })
    invalidate()
  }
}

export default {
  type: 'multimetro',
  stamp(ctx) {
    const { s, cond, src } = ctx
    const { fn } = stateOf(ctx)
    cond('10A', 'COM', s.fuseA ? 1e-9 : 1 / E.shuntA)
    cond('mA', 'COM', s.fuseMa ? 1e-9 : 1 / E.shuntMa)
    if (isR(fn.kind)) src('V', 'COM', E.vTest, E.rTest)
    else if (fn.kind === 'cap') {
      const c = s.cap
      if (c?.st === 'chg') src('V', 'COM', CAP_V, c.R)
      else src('V', 'COM', 0, DIS_R)
    } else cond('V', 'COM', fn.kind === 'off' ? 1e-9 : 1 / E.rIn)
  },
  step(ctx) {
    const { s, vd, log, invalidate, part, dt = 0.001 } = ctx
    const { fid, fn } = stateOf(ctx)
    if (s.fid !== fid) {
      // outra função: o circuito interno muda (fonte de teste / entrada) e a medida recomeça
      s.fid = fid
      s.avg = s.m1 = s.m2 = null
      s.cap = null
      invalidate()
    }
    // fusíveis (os bornes de corrente estão sempre ligados ao COM)
    const name = part.label || 'Multímetro'
    for (const [k, pin, R, max, label] of [
      ['A', '10A', E.shuntA, E.fuseA, '10 A'],
      ['Ma', 'mA', E.shuntMa, E.fuseMa, '400 mA'],
    ]) {
      if (s[`fuse${k}`]) continue
      const i = Math.abs(vd(pin, 'COM')) / R
      s[`over${k}`] = i > max ? (s[`over${k}`] || 0) + dt : 0
      if (s[`over${k}`] > TRIP_S) {
        s[`fuse${k}`] = true
        invalidate()
        const shown = i >= 1 ? `${i.toFixed(1)} A` : `${(i * 1000).toFixed(0)} mA`
        const jack = pin === '10A' ? 'A' : 'mA µA'
        log(
          i18n.m(
            `💥 ${name}: passaram ${shown} pelo borne ${jack} — o fusível de ${label} queimou. Para medir corrente a ponta vermelha vai no ${jack} e o multímetro liga-se EM SÉRIE (abrindo o circuito); para medir tensão a ponta vermelha tem de estar no VΩ.`,
            `💥 ${name}: ${shown} flowed through the ${jack} jack — the ${label} fuse blew. To measure current the red lead goes in ${jack} and the meter is connected IN SERIES (breaking the circuit); to measure voltage the red lead must be in VΩ.`,
          ),
          'error',
        )
      }
    }
    if (fn.kind === 'off') return
    if (fn.kind === 'cap') {
      capStep(s, vd('V', 'COM'), dt, invalidate)
      s.avg = s.cap.C
      return
    }
    const x = measure(fn, vd, s)
    if (fn.ac) {
      // valor eficaz sem a componente contínua (acoplamento AC)
      const k = Math.min(1, dt / TAU_AC)
      s.m1 = s.m1 == null ? x : s.m1 + (x - s.m1) * k
      s.m2 = s.m2 == null ? x * x : s.m2 + (x * x - s.m2) * k
      s.avg = Math.sqrt(Math.max(0, s.m2 - s.m1 * s.m1))
    } else if (!isFinite(x)) s.avg = Infinity
    else {
      const k = Math.min(1, dt / TAU_DC)
      s.avg = s.avg == null || !isFinite(s.avg) ? x : s.avg + (x - s.avg) * k
    }
  },
  output(ctx) {
    const { s, live } = ctx
    const { mode, fid, fn } = stateOf(ctx)
    const fuse = fn.kind === 'i' ? !!(fn.pin === '10A' ? s.fuseA : s.fuseMa) : false
    const hold = +(ctx.input?.hold ?? 0) === 1
    // HOLD: o mostrador fica com a última leitura (a medição continua por trás)
    if (!hold || !s.held || s.held.fid !== fid) s.held = { fid, ...mmReading(fid, s.avg, { fuse, range: mmRangeIdx(fid, ctx.input?.range) }) }
    const r = s.held
    live.hold = hold
    live.manual = !!r.manual
    live.mode = mode
    live.fid = fid
    live.value = s.avg == null || !isFinite(s.avg) ? null : Math.round(s.avg * 1e12) / 1e12
    live.txt = r.txt
    live.unit = r.unit
    live.beep = !!r.beep
    live.fuse = fuse
  },
  diagnose(ctx) {
    const { part, isC, vd, name, issues } = ctx
    const { mode, fn } = stateOf(ctx)
    const any = isC('V') || isC('mA') || isC('10A')
    const push = (level, pt, en) => issues.push({ level, msg: i18n.m(`${name}: ${pt}`, `${name}: ${en}`), parts: [part.id] })
    const dial = MM_MODE[mode].dial
    if (!isC('COM') && any) push('info', 'ligue a ponta preta ao borne COM — sem ela o multímetro não mede nada.', 'connect the black lead to the COM jack — without it the meter measures nothing.')
    if (fn.kind === 'off') {
      if (any) push('info', 'o seletor está em OFF: escolha a função (V, Ω, mA, A).', 'the selector is OFF: choose a function (V, Ω, mA, A).')
    } else if (fn.kind !== 'i') {
      if (!isC('V') && (isC('10A') || isC('mA'))) {
        const pin = isC('10A') ? '10A' : 'mA'
        const jack = pin === '10A' ? 'A' : 'mA µA'
        const i = Math.abs(vd(pin, 'COM')) / (pin === '10A' ? E.shuntA : E.shuntMa)
        push(i > (pin === '10A' ? E.fuseA : E.fuseMa) ? 'error' : 'warn', `a ponta vermelha está no borne de corrente ${jack}, mas o seletor está em ${dial}. Para tensão, resistência, díodos ou capacidade passe-a para o VΩ (o borne ${jack} é quase um curto-circuito ao COM).`, `the red lead is in the ${jack} current jack, but the selector is on ${dial}. For voltage, resistance, diodes or capacitance move it to VΩ (the ${jack} jack is almost a short to COM).`)
      }
    } else {
      const other = fn.pin === '10A' ? 'mA' : '10A'
      const jack = (p) => (p === '10A' ? 'A' : 'mA µA')
      if (!isC(fn.pin) && isC(other)) push('warn', `a ponta vermelha está no borne ${jack(other)}, mas o seletor está em ${dial}: rode-o para ${other === '10A' ? 'A' : 'mA ou µA'}.`, `the red lead is in the ${jack(other)} jack, but the selector is on ${dial}: turn it to ${other === '10A' ? 'A' : 'mA or µA'}.`)
      else if (!isC(fn.pin) && isC('V')) push('info', `para medir corrente a ponta vermelha vai no borne ${jack(fn.pin)} (não no VΩ) e o multímetro liga-se EM SÉRIE.`, `to measure current the red lead goes in the ${jack(fn.pin)} jack (not VΩ) and the meter is connected IN SERIES.`)
    }
  },
}
