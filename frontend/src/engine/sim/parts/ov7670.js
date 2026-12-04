// OV7670: só a parte elétrica (3,3 V; RESET ativo a LOW, PWDN ativo a HIGH). A imagem e a
// conferência dos fios de dados estão em libs/esp_camera.js.
import { modulePower, powerDiagnose } from './_util.js'
import * as i18n from '../../../../../shared/i18n.js'

export default {
  type: 'ov7670',
  stamp({ cond, s }) {
    cond('3V3', 'GND', s.damaged ? 1e-9 : 0.02 / 3.3)
    cond('RESET', 'GND', 1e-6)
    cond('PWDN', 'GND', 1e-5) // pull-down interno
  },
  update(ctx) {
    modulePower(ctx, 2.8, 3.6, 4.2, '3V3', 'GND')
  },
  output({ live, s }) {
    live.powered = !!s.powered && !s.damaged
  },
  diagnose(ctx) {
    powerDiagnose(ctx, { vmax: 3.6, pos: '3V3', label: i18n.m('3V3 → 3V3 da placa e GND → GND', '3V3 → board 3V3 and GND → GND') })
    if (!ctx.isC('RESET')) ctx.issues.push({ level: 'warn', msg: i18n.m(`${ctx.name}: ligue RESET a 3V3 (solto, a câmara pode não arrancar).`, `${ctx.name}: connect RESET to 3V3 (left floating, the camera may not start).`), parts: [ctx.part.id] })
  },
}
