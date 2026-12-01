// AD590 (fonte de corrente de 1 µA/K): o circuito clássico da aula — 15 V → AD590 → V(T), com RL
// e um reóstato R1 (potenciómetro com o cursor ligado a uma ponta) de V(T) para GND.
import { bench, part, wire, test, near, ok } from '../part-bench.js'

const circuito = (rl = 2000, pot = 0) => ({
  parts: [part('psu', 'benchPsu', { volts: 15, ilim: 0.1, out: 1 }), part('t', 'ad590'), part('rl', 'resistor', { ohms: rl }), part('r1', 'pot', { value: pot })],
  wires: [
    wire('psu.+', 't.+'),
    wire('t.-', 'rl.1'),
    wire('rl.2', 'psu.-'),
    // R1 como reóstato: A e W juntos (o cursor curto-circuita parte da pista), B a GND
    wire('t.-', 'r1.A'),
    wire('r1.A', 'r1.W'),
    wire('r1.B', 'psu.-'),
  ],
})

test('AD590: 1 µA/K — 298,2 µA a 25 °C, V(T) = I × (RL ∥ R1), segue a temperatura', async () => {
  // reóstato com o cursor em A: R1 = 0 Ω entre A e B? (o cursor junto a A deixa a pista inteira A–B)
  const b = await bench(circuito(2000, 0))
  b.advance(0.2)
  const vt = b.v('t.-', 'psu.-')
  const i = b.engine.live.t.uA
  near(i, 298.2, 0.6, 'corrente a 25 °C (µA)')
  ok(vt > 0 && vt <= 0.2982 * 2 + 0.01, `V(T) = I × (RL ∥ R1) ≤ I × RL (${vt.toFixed(3)} V)`)
  b.inputs.t = { value: 100 }
  b.advance(0.2)
  near(b.engine.live.t.uA, 373.2, 0.8, 'corrente a 100 °C (µA)')
  b.inputs.t = { value: -40 }
  b.advance(0.2)
  near(b.engine.live.t.uA, 233.2, 0.8, 'corrente a −40 °C (µA)')
})

test('AD590 sem RL nem R1 em paralelo: com 2 kΩ, V(T) = 0,596 V a 25 °C (2 mV/K)', async () => {
  const b = await bench({
    parts: [part('psu', 'benchPsu', { volts: 15, ilim: 0.1, out: 1 }), part('t', 'ad590'), part('rl', 'resistor', { ohms: 2000 })],
    wires: [wire('psu.+', 't.+'), wire('t.-', 'rl.1'), wire('rl.2', 'psu.-')],
  })
  b.advance(0.2)
  near(b.v('t.-', 'psu.-'), 0.5964, 0.003, 'V(T) a 25 °C')
  b.inputs.t = { value: 50 }
  b.advance(0.2)
  near(b.v('t.-', 'psu.-'), 2 * 0.32315, 0.003, 'V(T) a 50 °C')
})

test('AD590: precisa de ≥ 4 V aos terminais; ao contrário não conduz', async () => {
  // 5 V com 10 kΩ: V(T) ≈ 2,98 V → só ~2 V no AD590 → a corrente cai
  const b = await bench({
    parts: [part('psu', 'benchPsu', { volts: 5, ilim: 0.1, out: 1 }), part('t', 'ad590'), part('rl', 'resistor', { ohms: 10000 })],
    wires: [wire('psu.+', 't.+'), wire('t.-', 'rl.1'), wire('rl.2', 'psu.-')],
  })
  b.advance(0.3)
  ok(b.engine.live.t.uA < 290, `sem margem de tensão a corrente cai (${b.engine.live.t.uA} µA)`)
  const r = await bench({
    parts: [part('psu', 'benchPsu', { volts: 15, ilim: 0.1, out: 1 }), part('t', 'ad590'), part('rl', 'resistor', { ohms: 2000 })],
    wires: [wire('psu.+', 'rl.1'), wire('rl.2', 't.-'), wire('t.+', 'psu.-')],
  })
  r.advance(0.2)
  ok(Math.abs(r.v('rl.1', 'rl.2')) < 0.01, `ao contrário: + e − trocados não conduz? (${r.v('rl.1', 'rl.2').toFixed(3)} V na RL)`)
})

test('AD590 de 3 pernas (TO-52): a mesma corrente; a perna da caixa ligada ao GND não muda nada', async () => {
  const b = await bench({
    parts: [part('psu', 'benchPsu', { volts: 15, ilim: 0.1, out: 1 }), part('t', 'ad590c'), part('rl', 'resistor', { ohms: 2000 })],
    wires: [wire('psu.+', 't.+'), wire('t.-', 'rl.1'), wire('rl.2', 'psu.-'), wire('t.CASE', 'psu.-')],
  })
  b.advance(0.2)
  near(b.v('t.-', 'psu.-'), 0.5964, 0.003, 'V(T) a 25 °C com a caixa no GND')
})
