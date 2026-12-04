// Altifalante de 8 Ω e fechadura elétrica de 12 V.
//  - altifalante: bobina de 8 Ω. Soa à frequência de tone() (ou do PWM de analogWrite()) do pino
//    que o comanda — ligado ao pino (com uma resistência) ou através de um transístor/MOSFET cujo
//    coletor/dreno está do lado do altifalante. O volume segue a potência na bobina. Ligado direto
//    a um pino pede ~150 mA (o motor avisa da sobrecorrente do pino).
//  - fechadura: bobina de 24 Ω (~0,5 A a 12 V). O trinco recolhe com ≥ 0,3 A (~30 ms) e a mola
//    devolve-o abaixo de 0,15 A (~40 ms). Serviço intermitente: aquece se ficar aberta > ~10 s.
import { boardIoOnNet } from './group-c-util.js'
import { hasFlyback } from './relayG.js'
import { LOCK_R, SPEAKER_R } from '../../../../../shared/parts/somFechadura.js'
import { DEFS, isBoard } from '../../../../../shared/components.js'
import * as i18n from '../../../../../shared/i18n.js'

const HOLD_US = 50000

// pinos da placa que comandam a rede `net`: ligados a ela diretamente, por uma resistência ou um
// condensador de acoplamento, pela base/porta de um transístor/MOSFET cujo coletor/dreno (ou
// emissor/fonte) está nessa rede, ou pela entrada de um amplificador (PAM8403) cuja saída lá está
const THROUGH = { resistor: ['1', '2'], ceramicCap: ['1', '2'], capacitor: ['+', '-'], pot: ['A', 'W', 'B'] }
export function driverPins(nets, parts, net, depth = 0) {
  const board = parts.find((p) => isBoard(p.type))
  if (!board) return []
  const bpins = DEFS[board.type].pins.map((p) => p.id)
  const onNet = (n) => bpins.filter((id) => nets.netOf(board.id, id) === n)
  const out = new Set(onNet(net))
  for (const q of nets.partsOnNet(net)) {
    const pins = DEFS[q.type]?.pins.map((p) => p.id) || []
    const ctrl = pins.includes('B') ? 'B' : pins.includes('G') ? 'G' : null
    const through = THROUGH[q.type] || null
    const amp = DEFS[q.type]?.amp
    if (amp) {
      if (depth > 1) continue
      for (const [o, inp] of Object.entries(amp)) if (nets.netOf(q.id, o) === net) for (const id of driverPins(nets, parts, nets.netOf(q.id, inp), depth + 1)) out.add(id)
    } else if (ctrl && pins.some((p) => p !== ctrl && nets.netOf(q.id, p) === net)) {
      const cn = nets.netOf(q.id, ctrl)
      for (const id of onNet(cn)) out.add(id)
      // base com a resistência de 1 kΩ até ao pino
      for (const r of nets.partsOnNet(cn)) if (r.type === 'resistor') for (const t of ['1', '2']) for (const id of onNet(nets.netOf(r.id, t))) out.add(id)
    } else if (through) {
      for (const t of through) for (const id of onNet(nets.netOf(q.id, t))) out.add(id)
    }
  }
  return [...out]
}

// altifalante de 8 Ω (`type`): também os outros formatos (altifalantes.js)
export const makeSpeaker = (type) => ({
  type,
  stamp({ cond }) {
    cond('+', '-', 1 / SPEAKER_R)
  },
  step({ s, vd, boardPins, circuit, part, env, timeUs }) {
    const nets = circuit.nets
    const parts = env?.parts || []
    if (!s._drv) s._drv = [...new Set([...driverPins(nets, parts, nets.netOf(part.id, '+')), ...driverPins(nets, parts, nets.netOf(part.id, '-'))])]
    const board = parts.find((p) => isBoard(p.type))
    let f = 0
    if (board) {
      const prof = env.board
      for (const id of s._drv) {
        const n = prof?.pins?.indexOf(id) ?? -1
        const p = n >= 0 ? boardPins[n] : null
        if (!p || p.mode !== 'OUTPUT') continue
        if (p.tone > 0) f = p.tone
        else if (p.pwm && p.duty > 0.02 && p.duty < 0.98 && !f) f = p.freq || 490 // zumbido do PWM
      }
    }
    // potência média na bobina (com a onda quadrada de tone() a média é ~metade)
    const v = Math.abs(vd('+', '-'))
    const w = (v * v) / SPEAKER_R
    if (f && w < 1e-4) f = 0
    s.freq = f
    s.w = w
    if (f) {
      s.lastF = f
      s.lastUs = timeUs
      s.lastW = w
    }
  },
  output({ s, live, timeUs }) {
    const hold = s.lastF && timeUs - s.lastUs < HOLD_US
    live.freq = s.freq || (hold ? s.lastF : 0)
    // volume 0–1: ~0,5 W (o nominal) = 1; 25 mW (pino com 100 Ω) ≈ 0,3
    const w = s.freq ? s.w : hold ? s.lastW : 0
    live.vol = Math.round(Math.min(1, Math.sqrt(w / 0.5)) * 100) / 100
    live.mw = Math.round(w * 1000)
  },
  diagnose({ part, isC, nets, name, issues }) {
    if (!isC('+') || !isC('-')) return issues.push({ level: 'warn', msg: i18n.m(`${name}: ligue + a um pino digital (com uma resistência de 100–220 Ω) ou a um transístor, e − ao GND.`, `${name}: connect + to a digital pin (with a 100–220 Ω resistor) or to a transistor, and − to GND.`), parts: [part.id] })
    for (const t of ['+', '-']) {
      const pins = boardIoOnNet(nets, nets.netOf(part.id, t))
      if (pins.length) {
        issues.push({ level: 'warn', msg: i18n.m(`${name} ligado diretamente ao pino ${pins[0]}: com 8 Ω pede ~150 mA e o pino só dá 40 mA. Ponha uma resistência de 100–220 Ω em série ou um transístor.`, `${name} connected directly to pin ${pins[0]}: at 8 Ω it draws ~150 mA and the pin only gives 40 mA. Add a 100–220 Ω series resistor or a transistor.`), parts: [part.id] })
        return
      }
    }
  },
})
const speaker = makeSpeaker('speaker')

const fechaduraEletrica = {
  type: 'fechaduraEletrica',
  stamp({ cond }) {
    cond('+', '-', 1 / LOCK_R)
  },
  step({ s, vd, dt, log, part, circuit }) {
    const i = Math.abs(vd('+', '-')) / LOCK_R
    const target = s.open ? i > 0.15 : i > 0.3
    if (target !== s.open) {
      if (!target && (s.iPrev || 0) > 0.3 && !s._warnFly && !hasFlyback(circuit.nets, part, '+', '-')) {
        s._warnFly = true
        log(i18n.m('⚠ Fechadura: a corrente foi cortada sem díodo em paralelo — o pico de tensão da bobina pode queimar o MOSFET/transístor. Ponha um 1N4007 entre + e − (cátodo no +).', '⚠ Lock: the current was cut without a parallel diode — the coil voltage spike may burn out the MOSFET/transistor. Put a 1N4007 between + and − (cathode to +).'), 'warn')
      }
      s.open = target
      if (target) s.opens = (s.opens || 0) + 1
    }
    // o trinco recolhe em ~30 ms e volta em ~40 ms
    s.x = Math.max(0, Math.min(1, (s.x || 0) + (s.open ? dt / 0.03 : -dt / 0.04)))
    // aquecimento: ~6 W na bobina; arrefece devagar
    s.heat = Math.max(0, (s.heat || 0) + (s.open ? i * i * LOCK_R : -2) * dt)
    if (s.heat > 60 && !s._warnHot) {
      s._warnHot = true
      log(i18n.m('🔥 Fechadura a aquecer: está aberta há demasiado tempo seguido. É de serviço intermitente — abra-a só uns segundos (no máximo ~10 s).', '🔥 Lock heating up: it has been open for too long in a row. It is intermittent duty — open it only for a few seconds (at most ~10 s).'), 'warn')
    }
    s.iPrev = i
  },
  output({ s, live, vd }) {
    live.x = Math.round((s.x || 0) * 100) / 100
    live.open = !!s.open
    live.i = Math.round((Math.abs(vd('+', '-')) / LOCK_R) * 1000) / 1000
    live.opens = s.opens || 0
  },
  diagnose({ part, isC, nets, name, issues, vd }) {
    if (!isC('+') || !isC('-')) return issues.push({ level: 'warn', msg: i18n.m(`${name} com fios por ligar: + (vermelho) à fonte de 12 V e − (preto) ao relé/MOSFET.`, `${name} has unconnected wires: + (red) to the 12 V supply and − (black) to the relay/MOSFET.`), parts: [part.id] })
    for (const t of ['+', '-']) {
      const pins = boardIoOnNet(nets, nets.netOf(part.id, t))
      if (pins.length) {
        issues.push({ level: 'error', msg: i18n.m(`${name} ligada diretamente ao pino ${pins[0]}: pede ~0,5 A a 12 V e um pino só dá 40 mA a 5 V (pode queimar e nem abre). Use um relé ou um MOSFET com uma fonte de 12 V, e um díodo 1N4007 em paralelo.`, `${name} connected directly to pin ${pins[0]}: it draws ~0.5 A at 12 V and a pin only gives 40 mA at 5 V (it may burn out and won't even open). Use a relay or a MOSFET with a 12 V supply, and a 1N4007 diode in parallel.`), parts: [part.id] })
        return
      }
    }
    if (!hasFlyback(nets, part, '+', '-')) issues.push({ level: 'warn', msg: i18n.m(`${name}: falta o díodo de roda livre — ponha um 1N4007 entre + e − (cátodo/risco no +) para o pico ao desligar não queimar o transístor.`, `${name}: the flyback diode is missing — put a 1N4007 between + and − (cathode/stripe to +) so the spike when turning off does not burn out the transistor.`), parts: [part.id] })
    const v = Math.abs(vd('+', '-'))
    if (v > 14) issues.push({ level: 'warn', msg: i18n.m(`${name}: ${v.toFixed(1)} V na bobina de 12 V — aquece depressa.`, `${name}: ${v.toFixed(1)} V on the 12 V coil — it heats up quickly.`), parts: [part.id] })
  },
}

// chapa do trinco: só mecânica
const chapaFechadura = { type: 'chapaFechadura' }

export default [speaker, fechaduraEletrica, chapaFechadura]
