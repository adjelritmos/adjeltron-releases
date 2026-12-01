// APDS-9960 (0x39): só 3,3 V (sem regulador nos módulos simples: > 3,8 V danifica).
import { i2cSensor } from './_i2cSensor.js'
import { field, seenColor } from './_groupG.js'
export default i2cSensor({
  type: 'apds9960',
  amps: 0.001,
  vmin: 2.4,
  vmax: 3.8,
  output({ live, input, cfg, env, part }) {
    const seen = seenColor(env, part)
    live.prox = seen ? Math.round(255 * Math.min(1, (1.5 / Math.max(0.3, seen.d)) ** 2)) : field(input, cfg, 'prox')
    if (seen) live.rgb = seen.rgb
  },
})
