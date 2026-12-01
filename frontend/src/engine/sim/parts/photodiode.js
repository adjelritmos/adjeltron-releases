// Fotodíodo: junção díodo (A → K, ~0,6 V) + fonte de corrente proporcional à luz que
// circula de K para A por dentro (polarizado ao contrário: a corrente sai pelo ânodo).
// Luz: a ambiente (slider) mais a dos LEDs e lâmpadas acesos perto (env.lightAt, mundo 3D).
import * as i18n from '../../../../../shared/i18n.js'
const K_LUX = 7e-8 // A por lux (~70 µA a 1000 lux)
const RBIG = 1e9

export default {
  type: 'photodiode',
  diodes: () => [{ key: 'j', a: 'A', k: 'K', vf: 0.6, r: 20 }],
  stamp({ input, src, s }) {
    const ip = Math.max(0, s.luxNow ?? input.value ?? 300) * K_LUX
    if (ip > 0) src('A', 'K', ip * RBIG, RBIG)
  },
  step({ s, env, part, input, invalidate }) {
    const lux = env?.lightAt ? env.lightAt(part.id, [0, 0.85, 0]) : (input.value ?? 300)
    if (s.luxNow == null || Math.abs(lux - s.luxNow) > Math.max(0.5, s.luxNow * 0.005)) invalidate()
    s.luxNow = lux
  },
  update({ set, input, s }) {
    set('lux', Math.round(s.luxNow ?? input.value ?? 300))
  },
  output({ input, live, vd, s }) {
    const lux = s.luxNow ?? input.value ?? 300
    live.lux = Math.round(lux)
    live.ua = Math.round(Math.max(0, lux) * K_LUX * 1e8) / 100
    live.v = Math.round(vd('A', 'K') * 100) / 100
  },
  diagnose({ part, isC, nets, name, issues, vd }) {
    if (!isC('A') || !isC('K')) return issues.push({ level: 'info', msg: i18n.m(`${name}: ligue K (perna curta) → 5V e A → pino analógico com 100 kΩ ao GND.`, `${name}: connect K (short leg) → 5V and A → analog pin with 100 kΩ to GND.`), parts: [part.id] })
    if (vd('A', 'K') > 0.3) issues.push({ level: 'warn', msg: i18n.m(`${name}: está polarizado no sentido direto (A a ${vd('A', 'K').toFixed(1)} V acima de K) — conduz como um díodo normal e não mede luz. Troque as pernas: K ao 5V.`, `${name}: it is forward-biased (A ${vd('A', 'K').toFixed(1)} V above K) — it conducts like a normal diode and does not measure light. Swap the legs: K to 5V.`), parts: [part.id] })
    const netA = nets.netOf(part.id, 'A')
    if (!nets.partsOnNet(netA).some((q) => q.type === 'resistor') && !nets.partsOnNet(nets.netOf(part.id, 'K')).some((q) => q.type === 'resistor'))
      issues.push({ level: 'warn', msg: i18n.m(`${name}: falta a resistência de carga (100 kΩ do A ao GND) — sem ela a corrente de µA não vira uma tensão que o Arduino consiga ler.`, `${name}: the load resistor is missing (100 kΩ from A to GND) — without it the µA current does not become a voltage the Arduino can read.`), parts: [part.id] })
  },
}
