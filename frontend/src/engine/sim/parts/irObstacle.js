// FC-51: OUT ativo a LOW (coletor aberto do LM393 com pull-up de 10 kΩ) quando o
// obstáculo está mais perto do que o alcance do trimpot. Pequena histerese (±0,3 cm).
// Distância: o primeiro objeto do mundo 3D no feixe dos LEDs (def.tof, env.tofDistance; refeita
// de 10 em 10 ms) ou, sem nada à frente, o slider "Obstáculo a".
import { modulePower, powerDiagnose } from './_util.js'
import * as i18n from '../../../../../shared/i18n.js'

export default {
  type: 'irObstacle',
  stamp({ cond, src, s, vd }) {
    if (s.damaged) return cond('VCC', 'GND', 1e-9)
    cond('VCC', 'GND', 1 / 250) // LED IR ~20 mA
    if (!s.powered) return cond('OUT', 'VCC', 1e-4) // só o pull-up de 10 kΩ, para a linha VCC (≈ 0 V sem alimentação)
    src('OUT', 'GND', s.hit ? 0 : vd('VCC', 'GND'), s.hit ? 50 : 10000)
  },
  step({ s, env, part, timeUs, invalidate }) {
    if (!env?.tofDistance || timeUs - (s.tofT ?? -1e9) < 10000) return
    s.tofT = timeUs
    const seen = env.tofDistance(part.id)
    if (seen !== s.seen) invalidate()
    s.seen = seen
  },
  update(ctx) {
    const { input, cfg, set, s } = ctx
    modulePower(ctx, 3.0, 5.5, 6.5)
    const d = Number.isFinite(s.seen) ? s.seen : +(input.value ?? 40)
    s.dist = d
    const r = +(cfg.range ?? 10)
    set('hit', !!s.powered && d >= 0.5 && (s.hit ? d < r + 0.3 : d < r - 0.3))
  },
  output({ s, live, input }) {
    live.powered = !!s.powered && !s.damaged
    live.led = live.powered && !!s.hit
    live.dist = Math.round((s.dist ?? input.value ?? 40) * 10) / 10
  },
  diagnose(ctx) {
    const { isC, name, issues, part } = ctx
    powerDiagnose(ctx, { vmax: 5.5 })
    if (!isC('OUT')) issues.push({ level: 'info', msg: i18n.m(`${name}: ligue OUT a um pino digital (LOW = obstáculo).`, `${name}: connect OUT to a digital pin (LOW = obstacle).`), parts: [part.id] })
  },
}
