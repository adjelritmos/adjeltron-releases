// Mais altifalantes (shared/parts/altifalantes.js):
//  - redondos, retangulares e o de 3 W em caixa: a mesma bobina de 8 Ω do altifalante de Ø 40 mm
//    (somFechadura.js, makeSpeaker) — soam à frequência do pino que os comanda (direto, por uma
//    resistência ou por um transístor/MOSFET), com o volume da potência na bobina
//  - módulo de altifalante: o S8050 da placa liga o altifalante entre o VCC e o GND quando o SIG
//    está HIGH. O pino só vê a base (~1 kΩ + Vbe: ~4 mA); a corrente do altifalante vem do VCC.
//    Soa à frequência de tone() / do PWM no SIG; o volume segue o VCC (5 V = máximo).
import { makeSpeaker, driverPins, pinSignal, pcmOutput } from './somFechadura.js'
import { isBoard } from '../../../../../shared/components.js'
import * as i18n from '../../../../../shared/i18n.js'

const HOLD_US = 50000
const R_BASE = 1000 + 300 // resistência da base + a junção, vista do pino
const R_SPK = 8 + 4 // altifalante + Vce(sat) do transístor (equivalente), quando conduz

const speakerModule = {
  type: 'speakerModule',
  stamp({ cond }) {
    cond('SIG', 'GND', 1 / R_BASE)
    cond('VCC', 'GND', 1 / 20000) // fugas do transístor em repouso
  },
  step({ s, vd, boardPins, circuit, part, env, timeUs }) {
    const nets = circuit.nets
    const parts = env?.parts || []
    if (!s._drv) s._drv = driverPins(nets, parts, nets.netOf(part.id, 'SIG'))
    let f = 0
    let duty = 0
    let pcm = null
    if (parts.some((p) => isBoard(p.type))) {
      const prof = env.board
      for (const id of s._drv) {
        const n = prof?.pins?.indexOf(id) ?? -1
        const sg = pinSignal(n >= 0 ? boardPins[n] : null, timeUs)
        if (!sg) continue
        if (sg.pcm) (pcm = sg.pcm), (duty = 0.5)
        else if (!sg.hum || !f) (f = sg.f), (duty = sg.duty)
      }
    }
    if (pcm) f = 0
    const vcc = Math.max(0, vd('VCC', 'GND'))
    // potência média no altifalante: VCC² / R durante a parte HIGH da onda
    const w = vcc > 2 ? ((vcc * vcc) / R_SPK) * duty * 0.5 : 0
    if (f && w < 1e-4) f = 0
    if (pcm && w >= 1e-4) Object.assign(s, { pcm, pcmUs: timeUs, pcmW: w })
    s.freq = f
    s.w = w
    if (f) {
      s.lastF = f
      s.lastUs = timeUs
      s.lastW = w
    }
  },
  output({ s, live, timeUs, vd }) {
    const hold = s.lastF && timeUs - s.lastUs < HOLD_US
    live.freq = s.freq || (hold ? s.lastF : 0)
    const pw = pcmOutput(s, live, timeUs)
    const w = s.freq ? s.w : hold ? s.lastW : pw
    live.vol = Math.round(Math.min(1, Math.sqrt(w / 0.5)) * 100) / 100
    live.mw = Math.round(w * 1000)
    live.powered = vd('VCC', 'GND') > 2
  },
  diagnose({ part, isC, name, issues, vd }) {
    if (!isC('VCC') || !isC('GND')) return issues.push({ level: 'warn', msg: i18n.m(`${name} sem alimentação: VCC ao 5V (ou 3,3 V) e GND ao GND.`, `${name} has no power: VCC to 5V (or 3.3 V) and GND to GND.`), parts: [part.id] })
    if (!isC('SIG')) issues.push({ level: 'info', msg: i18n.m(`${name}: ligue o SIG a um pino digital e use tone(pino, frequência).`, `${name}: connect SIG to a digital pin and use tone(pin, frequency).`), parts: [part.id] })
    const v = vd('VCC', 'GND')
    if (v > 6) issues.push({ level: 'warn', msg: i18n.m(`${name}: ${v.toFixed(1)} V no VCC — o módulo é de 3,3–5 V e o altifalante aquece.`, `${name}: ${v.toFixed(1)} V on VCC — the module is 3.3–5 V and the speaker heats up.`), parts: [part.id] })
  },
}

export default [...['speaker28', 'speaker50', 'speaker57', 'speaker2030', 'speaker4028', 'speaker3w'].map(makeSpeaker), speakerModule]
