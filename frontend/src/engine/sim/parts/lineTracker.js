// Seguidores de linha de 3 e 5 canais: cada canal é um TCRT5000 + comparador;
// saída HIGH (ou LOW, se invertido) quando a fita preta está debaixo do sensor.
// Montado num robô (peça com pai): cada canal lê o chão da pista por baixo dele (env.irReflect:
// linha preta, altura, cubos) — como o TCRT5000 sozinho. Solto na bancada: a posição da linha
// vem do slider "Posição da linha".
import { modulePower, powerDiagnose } from './_util.js'
import { TRACKER_Z, LINE_W } from '../../../../../shared/parts/lineTracker.js'
import { BAR8 } from '../../../../../shared/parts/lineTracker8.js'
import { DEFS } from '../../../../../shared/components.js'
import * as i18n from '../../../../../shared/i18n.js'

// opt (régua de 8): zs e o ponto de leitura pt(z) no referencial da peça
export function makeLineSensors(type, opt = {}) {
  const zs = opt.zs || TRACKER_Z[type]
  const pt = opt.pt || ((zi) => [0.55, -0.6, zi])
  const outs = () => DEFS[type].pins.slice(2).map((p) => p.id)
  return {
    type,
    stamp({ cond, src, s, cfg, vd }) {
      if (s.damaged) return cond('VCC', 'GND', 1e-9)
      cond('VCC', 'GND', (zs.length * 0.015) / 5) // ~15 mA por LED IR
      if (!s.powered) return outs().forEach((id) => cond(id, 'VCC', 1e-4)) // só os pull-ups de 10 kΩ, para a linha VCC (≈ 0 V)
      const v = vd('VCC', 'GND')
      outs().forEach((id, i) => {
        const black = !!s.black?.[i]
        const high = cfg.invert ? !black : black
        src(id, 'GND', high ? v : 0, high ? 10000 : 100)
      })
    },
    // montado num robô: o chão por baixo de cada TCRT5000 (face a y = −0,6, x = 0,55; o
    // comparador muda a ~50 % do reflexo), a cada ms com a pose atual
    step({ s, part, env, invalidate }) {
      if (!part.parent || !env?.irReflect) return (s.world = null)
      const w = zs.map((zi) => env.irReflect(part.id, pt(zi)) < 0.5)
      if (!s.world || w.some((v, i) => v !== s.world[i])) invalidate()
      s.world = w
    },
    update(ctx) {
      const { input, set, s } = ctx
      modulePower(ctx, 3.0, 5.5, 6.5)
      const z = +(input.value ?? 0)
      const black = s.world || zs.map((zi) => Math.abs(zi - z) < LINE_W / 2 + 0.15)
      set('blk', black.reduce((a, b, i) => a | ((b ? 1 : 0) << i), 0))
      s.black = black
    },
    output({ s, live, input, part }) {
      live.powered = !!s.powered && !s.damaged
      live.black = live.powered ? (s.black || []).map(Number) : zs.map(() => 0)
      live.line = input.value ?? 0
      live.onTrack = !!part.parent
    },
    diagnose(ctx) {
      const { isC, name, issues, part } = ctx
      powerDiagnose(ctx, { vmax: 5.5 })
      const miss = outs().filter((p) => !isC(p))
      if (miss.length === outs().length) issues.push({ level: 'info', msg: i18n.m(`${name}: ligue as saídas ${outs().join(', ')} a pinos digitais.`, `${name}: connect outputs ${outs().join(', ')} to digital pins.`), parts: [part.id] })
    },
  }
}

export const lineTracker3 = makeLineSensors('lineTracker3')
export const lineTracker5 = makeLineSensors('lineTracker5')
// régua de 8 (origem na face de cima; sensores 0,41 cm abaixo dela)
export const lineTracker8 = makeLineSensors('lineTracker8', { zs: BAR8.sensorZ, pt: (z) => [BAR8.sensorX, -BAR8.T - BAR8.sensorH, z] })
