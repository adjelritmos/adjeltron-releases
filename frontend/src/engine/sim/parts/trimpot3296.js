// Trimpot multivoltas 3296: pista linear, 25 voltas de ponta a ponta. A–W = R·f, W–B = R·(1 − f)
// (com f = voltas / 25) e um resto de ~1 % nas pontas (o cursor não chega ao fim da pista).
import * as i18n from '../../../../../shared/i18n.js'

const pos = (cfg, input) => Math.max(0, Math.min(1, (input.value ?? cfg.value ?? 12.5) / 25))

export default {
  type: 'trimpot3296',
  stamp({ cfg, input, cond }) {
    const R = Number(cfg.ohms) || 10000
    const f = 0.005 + 0.99 * pos(cfg, input)
    cond('A', 'W', 1 / (R * f + 0.5))
    cond('W', 'B', 1 / (R * (1 - f) + 0.5))
  },
  step({ cfg, input, s, invalidate }) {
    const p = pos(cfg, input)
    if (p !== s.p) {
      s.p = p
      invalidate()
    }
  },
  output({ cfg, input, live }) {
    live.pos = pos(cfg, input)
    live.turns = Math.round(pos(cfg, input) * 2500) / 100
  },
  diagnose({ part, isC, name, issues }) {
    if (!isC('W')) issues.push({ level: 'info', msg: i18n.m(`${name}: o pino do meio (2, cursor) é a saída — ou, como reóstato, ligue-o a uma das pontas (1 ou 3).`, `${name}: the middle pin (2, wiper) is the output — or, as a rheostat, tie it to one end (1 or 3).`), parts: [part.id] })
  },
}
