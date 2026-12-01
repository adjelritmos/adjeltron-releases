// SW-520D: esferas fecham o contacto na vertical; inclinado abre. Ao mudar, as
// esferas saltitam (~5 ms de ressaltos), como no real.
import * as i18n from '../../../../../shared/i18n.js'
import { axesOf, tiltDeg } from './_orient.js'
const BOUNCE_MS = 5
// a esfera rola para fora dos contactos acima de ~45° de inclinação (folha de dados do SW-520D);
// com 5° de histerese para não oscilar no limite
const OPEN_DEG = 45
const HYST = 5
// inclinado = o botão do painel OU a peça realmente inclinada no mundo (num braço, num robô que
// tomba, montada de lado — o corpo direito é com o eixo y na vertical, pernas para baixo)
function isTilted(ctx) {
  if (ctx.input.on) return true
  const axes = axesOf(ctx.env, ctx.part.id)
  if (!axes) return false
  const a = tiltDeg(axes)
  return ctx.s.tilted ? a > OPEN_DEG - HYST : a > OPEN_DEG
}

export default {
  type: 'tilt',
  stamp({ cond, s, input }) {
    const closed = s.closed ?? !input.on
    cond('1', '2', closed ? 1 / 5 : 1e-10)
  },
  step(ctx) {
    const { s, timeUs, invalidate } = ctx
    const now = timeUs / 1000
    const tilted = isTilted(ctx)
    if (s.tilted == null) {
      s.tilted = tilted
      s.closed = !tilted
    }
    if (tilted !== s.tilted) {
      s.tilted = tilted
      s.bounceUntil = now + BOUNCE_MS
    }
    const closed = now < (s.bounceUntil ?? 0) ? Math.random() < 0.5 : !tilted
    if (closed !== s.closed) {
      s.closed = closed
      invalidate()
    }
  },
  output({ live, s, input }) {
    live.tilted = s.tilted ?? !!input.on
    live.closed = s.closed ?? !input.on
  },
  diagnose({ isC, name, issues, part }) {
    const un = ['1', '2'].filter((p) => !isC(p))
    if (un.length) issues.push({ level: 'info', msg: i18n.m(`${name}: ${un.length === 2 ? 'as pernas não estão ligadas' : `perna ${un[0]} sem ligação`} (uma ao GND, a outra a um pino com INPUT_PULLUP).`, `${name}: ${un.length === 2 ? 'the legs are not connected' : `leg ${un[0]} not connected`} (one to GND, the other to a pin with INPUT_PULLUP).`), parts: [part.id] })
  },
}
