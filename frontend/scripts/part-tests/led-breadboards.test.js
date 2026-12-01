// LED com resistência em série montado em cada tipo de breadboard: o diagnóstico não pode dizer
// "sem resistência" (antes só a breadboard de 400 furos era ignorada; a 830 e a mini contavam
// como uma peça no nó e escondiam a resistência)
import { part, wire, test, ok, DEFS } from '../part-bench.js'
import { diagnose } from '../../src/engine/sim/electrical.js'

for (const bb of Object.keys(DEFS).filter((t) => DEFS[t].breadboard)) {
  const holes = DEFS[bb].pins.map((p) => p.id)
  const grp = (DEFS[bb].internal || []).filter((g) => g.length >= 3)
  const [g1, g2] = grp // dois nós diferentes da breadboard
  const run = (withR) => {
    const parts = [part('uno', 'arduino'), part('bb', bb), part('d1', 'led'), ...(withR ? [part('r1', 'resistor')] : [])]
    // D12 → furo do nó 1 → LED A ; LED K → furo do nó 2 → resistência → GND
    const wires = [wire('uno.D12', `bb.${g1[0]}`), wire(`bb.${g1[1]}`, 'd1.A'), wire('d1.K', `bb.${g2[0]}`)]
    if (withR) wires.push(wire(`bb.${g2[1]}`, 'r1.1'), wire('r1.2', 'uno.GND.1'))
    else wires.push(wire(`bb.${g2[1]}`, 'uno.GND.1'))
    return diagnose(parts, wires).issues.filter((i) => /resistência em série|series resistor/.test(i.msg) && i.parts?.includes('d1'))
  }
  test(`LED com 220 Ω numa ${bb} (${holes.length} furos): sem aviso`, () => ok(run(true).length === 0, JSON.stringify(run(true))))
  test(`LED sem resistência numa ${bb}: com aviso`, () => ok(run(false).length === 1, 'devia avisar'))
}
