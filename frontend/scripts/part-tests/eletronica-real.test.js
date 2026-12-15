// Ensaios "como na bancada" de peças discretas, lógicas, de alimentação e instrumentos que ainda
// não tinham casos de uso reais: PC817 comandado pelo Arduino, BC557 e MOSFET de canal P no lado
// de cima, MOSFET N de nível lógico vs. não lógico com um pino de 5 V / 3,3 V, portas de 3/4
// entradas (histerese, cadeias), painel solar (Voc, Isc, MPP, luz), gerador de sinais, LiPo 2S
// 500 mAh, voltímetro e amperímetro (resistência interna e como carregam o circuito).
// Valores esperados = folhas de dados / funcionamento real; se um ensaio falhar corrige-se o
// simulador, não o ensaio.
import { bench, part, wire, test, near, ok, DEFS } from '../part-bench.js'

const psu = (id, volts, ilim = 5) => part(id, 'benchPsu', { volts, ilim })
const res = (id, ohms) => part(id, 'resistor', { ohms })
const between = (got, lo, hi, msg) => ok(typeof got === 'number' && got >= lo && got <= hi, `${msg}: esperado entre ${lo} e ${hi}, medido ${typeof got === 'number' ? +got.toFixed(4) : got}`)
const GND = 'uno.GND.1'
const G = 'ps.-'
const issues = (b) => b.diagnose().issues.map((i) => i.msg).join(' | ')
// sketch: um pino alterna HIGH/LOW a cada `ms`
const blink = (pin, ms = 200) => `void setup(){ pinMode(${pin}, OUTPUT); }\nvoid loop(){ digitalWrite(${pin}, HIGH); delay(${ms}); digitalWrite(${pin}, LOW); delay(${ms}); }`

// =====================================================================================
// PC817
// =====================================================================================
test('PC817: Vf do LED infravermelho ≈ 1,2 V a 20 mA (folha de dados: típ. 1,2 V, máx. 1,4 V)', async () => {
  // 5 V por 180 Ω → ~20 mA
  const b = await bench({
    parts: [psu('ps', 5), res('rl', 180), part('u', 'pc817')],
    wires: [wire('ps.+', 'rl.1'), wire('rl.2', 'u.A'), wire('u.K', G)],
  })
  b.advance(0.05)
  const i = b.v('rl.1', 'rl.2') / 180
  between(i, 0.017, 0.023, 'If')
  between(b.v('u.A', 'u.K'), 1.1, 1.4, 'Vf a 20 mA')
})
test('PC817: CTR configurável de 50 % a 600 % (gama da folha de dados a If = 5 mA, Vce = 5 V)', async () => {
  for (const ctr of [0.5, 6]) {
    // If = 5 mA; coletor por 10 Ω a 5 V (não satura): Ic = CTR × If
    const b = await bench({
      parts: [psu('ps', 5), psu('p2', 5), res('rl', (5 - 1.18) / 0.005), res('rc', 10), part('u', 'pc817', { ctr })],
      wires: [wire('ps.+', 'rl.1'), wire('rl.2', 'u.A'), wire('u.K', G), wire('p2.+', 'rc.1'), wire('rc.2', 'u.C'), wire('u.E', 'p2.-')],
    })
    b.advance(0.05)
    const ifw = b.v('rl.1', 'rl.2') / ((5 - 1.18) / 0.005)
    const ic = b.v('rc.1', 'rc.2') / 10
    near(ifw, 0.005, 0.0005, `If (CTR ${ctr * 100} %)`)
    near(ic / ifw, ctr, ctr * 0.1, `Ic/If (CTR ${ctr * 100} %)`)
  }
})
test('PC817 comandado por um pino: saída invertida lida com INPUT_PULLUP noutro pino', async () => {
  // D3 → 1 kΩ → LED; C → D2 (INPUT_PULLUP), E → GND. LED aceso → D2 lê LOW.
  const b = await bench({
    parts: [part('uno', 'arduino'), res('rl', 1000), part('u', 'pc817')],
    wires: [wire('uno.D3', 'rl.1'), wire('rl.2', 'u.A'), wire('u.K', GND), wire('u.C', 'uno.D2'), wire('u.E', GND)],
    code: `void setup(){ Serial.begin(9600); pinMode(3, OUTPUT); pinMode(2, INPUT_PULLUP); }
void loop(){ digitalWrite(3, HIGH); delay(100); Serial.print(digitalRead(2)); digitalWrite(3, LOW); delay(100); Serial.print(digitalRead(2)); }`,
  })
  b.advance(0.05)
  ok(b.v('u.C', GND) < 0.4, `LED aceso: coletor a ${b.v('u.C', GND).toFixed(2)} V (devia estar perto de 0 V)`)
  b.advance(0.1)
  ok(b.v('u.C', GND) > 4.5, `LED apagado: coletor a ${b.v('u.C', GND).toFixed(2)} V (pull-up interno)`)
  b.advance(0.3)
  ok(b.serial.startsWith('0101'), `digitalRead devia alternar 0/1: "${b.serial}"`)
})

// =====================================================================================
// BC557 (PNP) e MOSFET de canal P no lado de cima
// =====================================================================================
test('BC557 no lado de cima comandado por um pino: LOW liga, HIGH desliga (emissor a 5 V)', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), res('rb', 4700), res('rc', 330), part('q', 'bc557'), part('led', 'led')],
    wires: [wire('uno.5V', 'q.E'), wire('uno.D3', 'rb.1'), wire('rb.2', 'q.B'), wire('q.C', 'rc.1'), wire('rc.2', 'led.A'), wire('led.K', GND)],
    code: blink(3),
  })
  b.advance(0.1) // pino HIGH
  ok(b.v('rc.1', 'rc.2') / 330 < 1e-4, 'pino HIGH: base ao nível do emissor → PNP cortado')
  b.advance(0.2) // pino LOW
  const vec = b.v('q.E', 'q.C')
  between(vec, 0.02, 0.3, 'pino LOW: Vec(sat)')
  ok(b.v('rc.1', 'rc.2') / 330 > 0.008, `LED aceso (${((b.v('rc.1', 'rc.2') / 330) * 1000).toFixed(1)} mA)`)
  between(b.v('q.E', 'q.B'), 0.6, 0.85, 'Veb (a base fica ~0,7 V abaixo do emissor)')
})
test('BC557 com o emissor a 9 V e a base num pino de 5 V: nunca desliga (e o diagnóstico avisa)', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), psu('ps', 9), res('rb', 4700), res('rc', 1000), part('q', 'bc557')],
    wires: [wire('ps.-', GND), wire('ps.+', 'q.E'), wire('uno.D3', 'rb.1'), wire('rb.2', 'q.B'), wire('q.C', 'rc.1'), wire('rc.2', GND)],
    code: 'void setup(){ pinMode(3, OUTPUT); digitalWrite(3, HIGH); }\nvoid loop(){}',
  })
  b.advance(0.1)
  // Veb = 9 − 5 = 4 V ≫ 0,7 V: a base continua a ser puxada para baixo e o PNP conduz
  ok(b.v('rc.1', 'rc.2') / 1000 > 0.005, `com o pino a HIGH devia continuar ligado (Ic = ${((b.v('rc.1', 'rc.2') / 1000) * 1000).toFixed(1)} mA)`)
  ok(/NUNCA desliga|NEVER turns off/.test(issues(b)), `devia avisar: ${issues(b)}`)
})
for (const type of ['irf9540', 'fqp27p06', 'irf4905']) {
  const nm = DEFS[type].short
  test(`${nm} (canal P) no lado de cima com S a 5 V: pino LOW liga, HIGH desliga`, async () => {
    const b = await bench({
      parts: [part('uno', 'arduino'), psu('ps', 5), res('rl', 10), res('rp', 10000), part('q', type)],
      wires: [wire('ps.-', GND), wire('ps.+', 'q.S'), wire('q.D', 'rl.1'), wire('rl.2', GND), wire('uno.D3', 'q.G'), wire('q.G', 'rp.1'), wire('rp.2', 'q.S')],
      code: blink(3),
    })
    b.advance(0.1) // HIGH: Vgs = 0
    ok(b.v('rl.1', 'rl.2') < 0.01, `pino HIGH (Vgs = 0): carga a ${b.v('rl.1', 'rl.2').toFixed(3)} V`)
    b.advance(0.2) // LOW: Vgs = −5 V
    // a −5 V (|Vgs| ≈ 1–3 V acima do limiar) liga: a carga de 10 Ω (0,5 A) fica com quase toda a tensão
    ok(b.v('rl.1', 'rl.2') > 4.3, `pino LOW (Vgs = −5 V): carga a ${b.v('rl.1', 'rl.2').toFixed(2)} V`)
    ok(b.v('q.G', 'q.S') < -4.5, 'Vgs negativo')
  })
  test(`${nm} (canal P) com S a 12 V e a porta num pino de 5 V: nunca desliga (e o diagnóstico avisa)`, async () => {
    const b = await bench({
      parts: [part('uno', 'arduino'), psu('ps', 12), res('rl', 100), part('q', type)],
      wires: [wire('ps.-', GND), wire('ps.+', 'q.S'), wire('q.D', 'rl.1'), wire('rl.2', GND), wire('uno.D3', 'q.G')],
      code: 'void setup(){ pinMode(3, OUTPUT); digitalWrite(3, HIGH); }\nvoid loop(){}',
    })
    b.advance(0.1)
    // Vgs = 5 − 12 = −7 V: bem acima do limiar (|Vth| 2–4 V) → ligado
    ok(b.v('rl.1', 'rl.2') > 11, `pino HIGH com S a 12 V: carga a ${b.v('rl.1', 'rl.2').toFixed(2)} V (devia estar ligado)`)
    ok(/NUNCA desliga|NEVER turns off/.test(issues(b)), `devia avisar: ${issues(b)}`)
  })
}

// =====================================================================================
// MOSFET N: nível lógico vs. não lógico, comandados por pinos
// =====================================================================================
// carga de 12 V / 3 Ω (4 A se o MOSFET ligar a fundo; a fonte de bancada vai até 5 A); porta
// diretamente a um pino a HIGH
async function lowSide(type, board = 'arduino', ohms = 3) {
  const brd = board === 'arduino' ? 'uno' : 'esp'
  const gnd = `${brd}.GND.1`
  const pin = board === 'arduino' ? 'D3' : 'GPIO4'
  const n = board === 'arduino' ? 3 : 4
  const b = await bench({
    parts: [part(brd, board), psu('ps', 12, 5), res('rl', ohms), res('rp', 10000), part('q', type, { heatsink: true })],
    wires: [wire('ps.-', gnd), wire('ps.+', 'rl.1'), wire('rl.2', 'q.D'), wire('q.S', gnd), wire(`${brd}.${pin}`, 'q.G'), wire('q.G', 'rp.1'), wire('rp.2', gnd)],
    code: `void setup(){ pinMode(${n}, OUTPUT); digitalWrite(${n}, HIGH); }\nvoid loop(){}`,
  })
  b.advance(0.02)
  return { b, id: b.v('rl.1', 'rl.2') / ohms, vds: b.v('q.D', 'q.S'), vgs: b.v('q.G', 'q.S') }
}
test('IRF520N com 5 V na porta: só parcialmente ligado (não é de nível lógico; Rds 0,2 Ω só a 10 V)', async () => {
  const r = await lowSide('irf520n')
  near(r.vgs, 5, 0.1, 'Vgs')
  // folha de dados (curva de transferência típica): a Vgs = 5 V passam ~1–2 A, menos do que os 4 A da carga
  between(r.id, 0.3, 3, 'Id com 5 V na porta')
  ok(r.vds > 3, `fica com muita tensão aos terminais (Vds = ${r.vds.toFixed(1)} V)`)
  ok(/NÃO é de nível lógico|NOT logic-level/.test(issues(r.b)), 'diagnóstico avisa que não é de nível lógico')
})
test('IRL540N com 5 V na porta: liga a fundo (nível lógico, Rds ≤ 53 mΩ a 5 V)', async () => {
  const r = await lowSide('irl540n')
  ok(r.id > 3.9, `Id = ${r.id.toFixed(2)} A`)
  ok(r.vds / r.id <= 0.053 * 1.05, `Rds = ${(r.vds / r.id).toFixed(4)} Ω`)
  ok(!/NÃO é de nível lógico|NOT logic-level/.test(issues(r.b)), 'sem aviso de nível lógico')
})
test('IRLB8721 com 5 V (Uno) e com 3,3 V (ESP32) na porta: liga (Vth 1,35–2,35 V)', async () => {
  const r5 = await lowSide('irlb8721')
  ok(r5.id > 3.9 && r5.vds / r5.id <= 0.016 * 1.05, `5 V: Id = ${r5.id.toFixed(2)} A, Rds = ${(r5.vds / r5.id).toFixed(4)} Ω (≤ 16 mΩ a 4,5 V)`)
  // 3,3 V: carga moderada (12 V / 3 Ω = 4 A)
  const r3 = await lowSide('irlb8721', 'esp32')
  near(r3.vgs, 3.3, 0.1, 'Vgs do ESP32')
  ok(r3.id > 3.8 && r3.vds < 0.3, `3,3 V: Id = ${r3.id.toFixed(2)} A, Vds = ${r3.vds.toFixed(3)} V`)
})
test('IRF3205 e IRF520N com 10 V na porta atingem o Rds(on) da folha de dados (8 mΩ / 0,2 Ω)', async () => {
  for (const [type, rmax] of [['irf3205', 0.008], ['irf520n', 0.2]]) {
    const b = await bench({
      parts: [psu('ps', 12, 5), psu('pg', 10), res('rl', 3), part('q', type, { heatsink: true })],
      wires: [wire('ps.+', 'rl.1'), wire('rl.2', 'q.D'), wire('q.S', G), wire('pg.-', G), wire('pg.+', 'q.G')],
    })
    b.advance(0.02)
    const id = b.v('rl.1', 'rl.2') / 3
    between(b.v('q.D', 'q.S') / id, rmax * 0.45, rmax * 1.05, `${type}: Rds a 10 V`)
  }
})

// =====================================================================================
// Portas lógicas de 3/4 entradas
// =====================================================================================
test('Portas de 3/4 entradas: cadeia AND3 → OR4 → NOR3 → NAND4 estabiliza no mesmo passo', async () => {
  // D2 alterna; AND3(D2, 5V, 5V) = D2; OR4(and, 0, 0, 0) = D2; NOR3(or, 0, 0) = !D2; NAND4(nor, 5V, 5V, 5V) = D2
  const b = await bench({
    parts: [part('uno', 'arduino'), part('a', 'gateAnd3'), part('o', 'gateOr4'), part('n', 'gateNor3'), part('d', 'gateNand4')],
    wires: [
      wire('uno.D2', 'a.A'), wire('uno.5V', 'a.B'), wire('uno.5V', 'a.C'),
      wire('a.Y', 'o.A'), wire(GND, 'o.B'), wire(GND, 'o.C'), wire(GND, 'o.D'),
      wire('o.Y', 'n.A'), wire(GND, 'n.B'), wire(GND, 'n.C'),
      wire('n.Y', 'd.A'), wire('uno.5V', 'd.B'), wire('uno.5V', 'd.C'), wire('uno.5V', 'd.D'),
    ],
    code: blink(2, 20),
  })
  for (let k = 0; k < 6; k++) {
    b.advance(0.01)
    const d2 = b.v('uno.D2', GND) > 2.5
    near(b.v('a.Y', GND), d2 ? 5 : 0, 0.3, `AND3 (D2=${+d2})`)
    near(b.v('o.Y', GND), d2 ? 5 : 0, 0.3, `OR4 (D2=${+d2})`)
    near(b.v('n.Y', GND), d2 ? 0 : 5, 0.3, `NOR3 (D2=${+d2})`)
    near(b.v('d.Y', GND), d2 ? 5 : 0, 0.3, `NAND4 (D2=${+d2})`)
    b.advance(0.01)
  }
})
test('Porta NOR4 / AND4: entrada com histerese (abaixo de 40 % LOW, acima de 60 % HIGH)', async () => {
  // divisores de 5 V: 1,5 V (30 %) e 3,5 V (70 %) nas entradas A; as outras ligadas ao nível neutro
  const mk = async (va) => {
    const r2 = 10000
    const r1 = (r2 * (5 - va)) / va
    return bench({
      parts: [part('uno', 'arduino'), res('r1', r1), res('r2', r2), part('g', 'gateAnd4'), part('n', 'gateNor4')],
      wires: [wire('uno.5V', 'r1.1'), wire('r1.2', 'r2.1'), wire('r2.2', GND), wire('r1.2', 'g.A'), wire('uno.5V', 'g.B'), wire('uno.5V', 'g.C'), wire('uno.5V', 'g.D'), wire('r1.2', 'n.A')],
    })
  }
  const lo = await mk(1.5)
  lo.advance(0.05)
  near(lo.v('g.Y', GND), 0, 0.3, 'AND4 com A = 1,5 V')
  near(lo.v('n.Y', GND), 5, 0.3, 'NOR4 com A = 1,5 V (B, C, D soltas = LOW)')
  const hi = await mk(3.5)
  hi.advance(0.05)
  near(hi.v('g.Y', GND), 5, 0.3, 'AND4 com A = 3,5 V')
  near(hi.v('n.Y', GND), 0, 0.3, 'NOR4 com A = 3,5 V')
})
test('Porta OR2 / NAND3 num ESP32: HIGH = 3,3 V e entradas de 3,3 V contam como HIGH', async () => {
  const b = await bench({
    parts: [part('esp', 'esp32'), part('o', 'gateOr2'), part('n', 'gateNand3')],
    wires: [wire('esp.3V3', 'o.A'), wire('esp.3V3', 'n.A'), wire('esp.3V3', 'n.B'), wire('esp.3V3', 'n.C')],
  })
  b.advance(0.05)
  near(b.v('o.Y', 'esp.GND.1'), 3.3, 0.2, 'OR2')
  near(b.v('n.Y', 'esp.GND.1'), 0, 0.2, 'NAND3 com as 3 entradas a 3,3 V')
})

// =====================================================================================
// Painel solar
// =====================================================================================
async function solar(load, light = 1000, model = 'm1') {
  const parts = [part('pv', 'painelSolar', { model })]
  const wires = []
  if (load != null) {
    parts.push(res('rl', load))
    wires.push(wire('pv.+', 'rl.1'), wire('rl.2', 'pv.-'))
  }
  const b = await bench({ parts, wires, inputs: { pv: { value: light } } })
  b.advance(0.2)
  return { b, v: b.v('pv.+', 'pv.-'), i: load != null ? b.v('pv.+', 'pv.-') / load : 0 }
}
test('Painel solar 6 V 1 W: Voc ≈ 7,2 V e Isc ≈ 200 mA a 1000 W/m² (catálogo)', async () => {
  const oc = await solar(null)
  near(oc.v, 7.2, 0.15, 'Voc')
  ok(Math.abs(oc.b.live.pv.i) < 0.001, `em vazio não sai corrente (live.i = ${oc.b.live.pv.i} A)`)
  const sc = await solar(0.1)
  near(sc.i, 0.2, 0.01, 'Isc (carga de 0,1 Ω)')
})
test('Painel solar 6 V 1 W: ponto de potência máxima ~6 V × ~170 mA ≈ 1 W', async () => {
  let best = { p: 0 }
  for (const r of [20, 25, 30, 33, 36, 40, 50, 70]) {
    const s = await solar(r)
    const p = s.v * s.i
    if (p > best.p) best = { p, v: s.v, i: s.i, r }
  }
  between(best.p, 0.9, 1.25, 'Pmáx (W)')
  between(best.v, 5.5, 6.4, 'Vmp')
  between(best.i, 0.15, 0.2, 'Imp')
})
test('Painel solar: a corrente de curto-circuito é proporcional à luz; Voc quase não muda', async () => {
  const s1 = await solar(0.1, 1000)
  const s5 = await solar(0.1, 500)
  const s2 = await solar(0.1, 200)
  near(s5.i / s1.i, 0.5, 0.03, 'Isc a 500 W/m²')
  near(s2.i / s1.i, 0.2, 0.02, 'Isc a 200 W/m²')
  const v1 = (await solar(null, 1000)).v
  const v2 = (await solar(null, 200)).v
  // logarítmico: −n·Ns·Vt·ln(5) ≈ −0,6 V com 12 células
  between(v1 - v2, 0.3, 1.0, 'Voc desce pouco com 1/5 da luz')
  const dark = await solar(100, 0)
  ok(Math.abs(dark.v) < 0.01, `sem luz não dá tensão (${dark.v.toFixed(3)} V)`)
})
test('Painel solar: com o sol a 30° de elevação (painel horizontal) a luz útil é metade (cos 60°)', async () => {
  const b = await bench({ parts: [part('pv', 'painelSolar', { sunElev: 30 }), res('rl', 0.1)], wires: [wire('pv.+', 'rl.1'), wire('rl.2', 'pv.-')], inputs: { pv: { value: 1000 } } })
  b.advance(0.2)
  near(b.live.pv.G, 500, 10, 'irradiância útil')
  near(b.v('pv.+', 'pv.-') / 0.1, 0.1, 0.006, 'Isc a meia luz')
})

// =====================================================================================
// Gerador de sinais
// =====================================================================================
// amostra a saída a cada 1 ms durante `s` segundos
function sample(b, a, ref, s) {
  const out = []
  for (let k = 0; k < s * 1000; k++) {
    b.advance(0.001)
    out.push(b.v(a, ref))
  }
  return out
}
async function gen(cfg, load) {
  const parts = [part('sg', 'sigGen', cfg)]
  const wires = []
  if (load) {
    parts.push(res('rl', load))
    wires.push(wire('sg.OUT', 'rl.1'), wire('rl.2', 'sg.GND'))
  }
  return bench({ parts, wires })
}
test('Gerador de sinais: seno de 10 Hz, 2 V de pico com offset 2,5 V (0,5–4,5 V), em vazio', async () => {
  const b = await gen({ wave: 'sine', freq: 10, amp: 2, offset: 2.5 })
  const v = sample(b, 'sg.OUT', 'sg.GND', 1)
  between(Math.max(...v), 4.45, 4.51, 'máximo')
  between(Math.min(...v), 0.49, 0.55, 'mínimo')
  near(v.reduce((a, x) => a + x, 0) / v.length, 2.5, 0.03, 'média = offset')
  let up = 0
  for (let k = 1; k < v.length; k++) if (v[k - 1] < 2.5 && v[k] >= 2.5) up++
  between(up, 9, 11, 'passagens ascendentes pelo offset em 1 s (frequência)')
})
test('Gerador de sinais: impedância de saída 50 Ω (com 50 Ω de carga a amplitude cai para metade)', async () => {
  const b = await gen({ wave: 'dc', offset: 4 }, 50)
  b.advance(0.02)
  near(b.v('sg.OUT', 'sg.GND'), 2, 0.02, 'DC de 4 V em 50 Ω')
  const b2 = await gen({ wave: 'square', freq: 5, amp: 2, offset: 0 }, 50)
  const v = sample(b2, 'sg.OUT', 'sg.GND', 0.4)
  near(Math.max(...v), 1, 0.02, 'quadrada ±2 V em 50 Ω: +1 V')
  near(Math.min(...v), -1, 0.02, 'quadrada ±2 V em 50 Ω: −1 V')
})
test('Gerador de sinais: quadrada com duty de 25 % fica HIGH 1/4 do tempo', async () => {
  const b = await gen({ wave: 'square', freq: 10, amp: 2.5, offset: 2.5, duty: 25 })
  const v = sample(b, 'sg.OUT', 'sg.GND', 1)
  near(v.filter((x) => x > 2.5).length / v.length, 0.25, 0.02, 'fração do tempo a HIGH')
  near(Math.max(...v), 5, 0.01, 'nível alto')
  near(Math.min(...v), 0, 0.01, 'nível baixo')
})
test('Gerador de sinais: o diagnóstico avisa de tensões negativas num pino do Arduino', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), part('sg', 'sigGen', { wave: 'sine', amp: 2, offset: 0 })],
    wires: [wire('sg.OUT', 'uno.A0'), wire('sg.GND', GND)],
  })
  ok(/negativas|negative/.test(issues(b)), `devia avisar: ${issues(b)}`)
})

// =====================================================================================
// LiPo 2S 500 mAh
// =====================================================================================
async function lipoMini(cfg, rl) {
  const b = await bench({ parts: [part('bt', 'lipo2sMini', cfg), res('rl', rl ?? 1e6)], wires: [wire('bt.+', 'rl.1'), wire('rl.2', 'bt.-')] })
  b.advance(0.05)
  return { b, v: b.v('bt.+', 'bt.-') }
}
test('LiPo 2S 500 mAh: 8,4 V cheia, ~7,6 V a meio, ~6,5–6,7 V vazia (4,2 / ~3,8 / ~3,3 V por célula)', async () => {
  near((await lipoMini({ charge: 100 })).v, 8.4, 0.05, 'cheia')
  between((await lipoMini({ charge: 50 })).v, 7.4, 7.8, 'a 50 %')
  between((await lipoMini({ charge: 0 })).v, 6.4, 6.7, 'vazia')
})
test('LiPo 2S 500 mAh: resistência interna ~80 mΩ (cai ~0,4 V com 5 A)', async () => {
  const voc = (await lipoMini({ charge: 100 })).v
  const r = await lipoMini({ charge: 100 }, 1.6)
  const i = r.v / 1.6
  between((voc - r.v) / i, 0.05, 0.12, 'Rint')
  ok(r.b.live.bt.i > 4.5, `live.i = ${r.b.live.bt.i} A`)
})
test('LiPo 2S 500 mAh: descarrega com a carga (5 A durante 3,6 s = 5 mAh = 1 %)', async () => {
  const r = await lipoMini({ charge: 100 }, 1.6)
  r.b.advance(3.6)
  near(r.b.live.bt.charge, 99, 0.15, 'carga restante (%)')
})

// LiPo 1S de bolsa (103450 por omissão): 4,2 V cheia, ~3,0 V vazia, ~0,1 Ω (célula + proteção),
// capacidade pelo volume, proteção que corta acima de ~1,5 C e rearma sem carga
async function bolsa(cfg, rl) {
  const b = await bench({ parts: [part('bt', 'lipoBolsa', cfg), res('rl', rl ?? 1e6)], wires: [wire('bt.+', 'rl.1'), wire('rl.2', 'bt.-')] })
  b.advance(0.05)
  return { b, v: b.v('bt.+', 'bt.-') }
}
test('LiPo 1S de bolsa 103450: 4,2 V cheia, ~3,8 V a meio, ~3,0–3,4 V vazia', async () => {
  near((await bolsa({ charge: 100 })).v, 4.2, 0.03, 'cheia')
  between((await bolsa({ charge: 50 })).v, 3.7, 3.9, 'a 50 %')
  between((await bolsa({ charge: 0 })).v, 3.0, 3.4, 'vazia')
})
test('LiPo 1S de bolsa: capacidade e massa pelas medidas (103450 = 2000 mAh ~38 g; 503450 = 1000 mAh)', async () => {
  const { bolsaMah, bolsaCode } = await import('../../../shared/parts/lipoBolsa.js')
  near(bolsaMah({ t: 10, w: 34, l: 50 }), 2000, 1, '103450')
  near(bolsaMah({ t: 5, w: 34, l: 50 }), 1000, 1, '503450')
  ok(bolsaCode({ t: 5, w: 34, l: 50 }) === '503450' && bolsaCode({ t: 10, w: 34, l: 50 }) === '103450', 'código impresso')
  between(DEFS.lipoBolsa.mass({ t: 10, w: 34, l: 50 }), 34, 42, 'massa (g)')
})
test('LiPo 1S de bolsa: ~0,1 Ω (1 A num motor de 3 V cai ~0,1 V) e descarrega 0,1 % em 7,2 s a 1 A', async () => {
  const voc = (await bolsa({ charge: 100 })).v
  const r = await bolsa({ charge: 100 }, 4)
  const i = r.v / 4
  between((voc - r.v) / i, 0.08, 0.12, 'Rint')
  r.b.advance(7.2) // 1 A × 7,2 s = 2 mAh = 0,1 %
  near(r.b.live.bt.charge, 99.9, 0.03, 'carga restante (%)')
})
test('LiPo 1S de bolsa: a proteção corta a saída acima de ~3 A (2000 mAh)', async () => {
  const r = await bolsa({ charge: 100 }, 0.5) // ~7 A
  r.b.advance(0.1)
  ok(r.b.live.bt.cut === 'current', `proteção: ${r.b.live.bt.cut}`)
  ok(r.b.v('bt.+', 'bt.-') < 0.1, `saída cortada: ${r.b.v('bt.+', 'bt.-')} V`)
  ok(r.b.warnings.some((w) => /proteção|protection/.test(w)), 'aviso da proteção')
})

// =====================================================================================
// Voltímetro e amperímetro
// =====================================================================================
test('Voltímetro: lê a tensão com sinal e carrega um divisor de alta impedância (10 MΩ de entrada)', async () => {
  // divisor 10 kΩ / 10 kΩ de 10 V: 5,00 V (a carga de 10 MΩ é desprezável)
  const lowZ = await bench({
    parts: [psu('ps', 10), res('r1', 10000), res('r2', 10000), part('vm', 'voltimetro')],
    wires: [wire('ps.+', 'r1.1'), wire('r1.2', 'r2.1'), wire('r2.2', G), wire('vm.+', 'r1.2'), wire('vm.-', G)],
  })
  lowZ.advance(0.5)
  near(lowZ.live.vm.value, 5, 0.01, 'divisor de 10 kΩ')
  // divisor 10 MΩ / 10 MΩ: o voltímetro fica em paralelo com o de baixo (5 MΩ) → 10 × 5/15 = 3,33 V
  const hiZ = await bench({
    parts: [psu('ps', 10), res('r1', 10e6), res('r2', 10e6), part('vm', 'voltimetro')],
    wires: [wire('ps.+', 'r1.1'), wire('r1.2', 'r2.1'), wire('r2.2', G), wire('vm.+', 'r1.2'), wire('vm.-', G)],
  })
  hiZ.advance(0.5)
  near(hiZ.live.vm.value, 10 / 3, 0.03, 'divisor de 10 MΩ carregado pelo voltímetro')
  // ao contrário lê negativo
  const rev = await bench({ parts: [psu('ps', 5), part('vm', 'voltimetro')], wires: [wire('ps.+', 'vm.-'), wire('ps.-', 'vm.+')] })
  rev.advance(0.5)
  near(rev.live.vm.value, -5, 0.01, 'bornes trocados')
})
test('Amperímetro em série: lê I = V/R, com 50 mΩ de queda (shunt) e sinal pelo sentido da corrente', async () => {
  const b = await bench({
    parts: [psu('ps', 12), part('am', 'amperimetro'), res('rl', 100)],
    wires: [wire('ps.+', 'am.+'), wire('am.-', 'rl.1'), wire('rl.2', G)],
  })
  b.advance(0.5)
  near(b.live.am.value, 12 / 100.05, 0.0005, 'corrente')
  near(b.v('am.+', 'am.-'), 0.05 * (12 / 100.05), 0.0005, 'queda no shunt')
  ok(!b.live.am.fuse, 'fusível inteiro')
  const r = await bench({
    parts: [psu('ps', 12), part('am', 'amperimetro'), res('rl', 100)],
    wires: [wire('ps.+', 'am.-'), wire('am.+', 'rl.1'), wire('rl.2', G)],
  })
  r.advance(0.5)
  near(r.live.am.value, -12 / 100.05, 0.0005, 'sentido contrário → negativo')
})
test('Amperímetro em paralelo com uma LiPo: curto-circuito, o fusível de 10 A queima e abre o circuito', async () => {
  const b = await bench({ parts: [part('bt', 'lipo2sMini'), part('am', 'amperimetro')], wires: [wire('bt.+', 'am.+'), wire('am.-', 'bt.-')] })
  ok(/curto|short/i.test(issues(b)), `o diagnóstico devia avisar do curto: ${issues(b)}`)
  b.advance(0.2)
  ok(b.live.am.fuse, 'fusível queimado')
  near(b.v('bt.+', 'bt.-'), 8.4, 0.05, 'com o fusível aberto a bateria fica em vazio')
  ok(Math.abs(b.live.am.value) < 0.01, `leitura com o fusível aberto: ${b.live.am.value} A`)
  ok(b.warnings.some((w) => /fusível|fuse/.test(w)), 'registo do fusível')
})
test('Amperímetro aos terminais de uma fonte limitada a 1 A: lê o limite (CC), o fusível aguenta', async () => {
  const b = await bench({ parts: [psu('ps', 12, 1), part('am', 'amperimetro')], wires: [wire('ps.+', 'am.+'), wire('am.-', 'ps.-')] })
  b.advance(0.5)
  near(b.live.am.value, 1, 0.02, 'corrente limitada pela fonte')
  ok(!b.live.am.fuse, 'fusível inteiro')
})

// =====================================================================================
// Multímetro digital (bornes 10A / mA / COM / VΩ e seletor de funções)
// =====================================================================================
const mm = (mode, alt) => part('mm', 'multimetro', alt ? { mode, alt: `${mode}:${alt}` } : { mode })
test('Multímetro em V⎓: lê o divisor (10 MΩ de entrada) e o sinal; em OFF não mostra nada', async () => {
  const b = await bench({
    parts: [psu('ps', 10), res('r1', 10000), res('r2', 10000), mm('vdc')],
    wires: [wire('ps.+', 'r1.1'), wire('r1.2', 'r2.1'), wire('r2.2', G), wire('mm.V', 'r1.2'), wire('mm.COM', G)],
  })
  b.advance(0.6)
  near(b.live.mm.value, 5, 0.01, 'divisor de 10 kΩ')
  // (10 kΩ ∥ 10 MΩ = 9990 Ω: 4,9975 V, como num aparelho real)
  ok(/^4\.99[78]$/.test(b.live.mm.txt) && b.live.mm.unit === 'V', `mostrador: ${b.live.mm.txt} ${b.live.mm.unit}`)
  const rev = await bench({ parts: [psu('ps', 5), mm('vdc')], wires: [wire('ps.+', 'mm.COM'), wire('ps.-', 'mm.V')] })
  rev.advance(0.6)
  ok(rev.live.mm.txt === '-5.000', `bornes trocados: ${rev.live.mm.txt}`)
  const off = await bench({ parts: [psu('ps', 5), mm('off')], wires: [wire('ps.+', 'mm.V'), wire('ps.-', 'mm.COM')] })
  off.advance(0.2)
  ok(off.live.mm.txt === '', `OFF: "${off.live.mm.txt}"`)
})
test('Multímetro em V~: valor eficaz sem a componente contínua (seno de 2 V de pico → 1,414 V)', async () => {
  const b = await bench({
    parts: [part('sg', 'sigGen', { wave: 'sine', freq: 50, amp: 2, offset: 2.5 }), mm('vac')],
    wires: [wire('sg.OUT', 'mm.V'), wire('sg.GND', 'mm.COM')],
  })
  b.advance(2)
  near(b.live.mm.value, 2 / Math.SQRT2, 0.03, 'Vrms')
})
test('Multímetro em Ω: mede a resistência, apita na continuidade e mostra OL em aberto', async () => {
  const r = await bench({ parts: [res('r1', 4700), mm('ohm')], wires: [wire('r1.1', 'mm.V'), wire('r1.2', 'mm.COM')] })
  r.advance(0.6)
  near(r.live.mm.value, 4700, 5, 'R')
  ok(r.live.mm.txt === '4.700' && r.live.mm.unit === 'kΩ', `mostrador: ${r.live.mm.txt} ${r.live.mm.unit}`)
  ok(!r.live.mm.beep, 'em Ω não apita')
  // tecla amarela → continuidade: apita abaixo de 30 Ω
  const c = await bench({ parts: [res('r1', 10), mm('ohm', 'cont')], wires: [wire('r1.1', 'mm.V'), wire('r1.2', 'mm.COM')] })
  c.advance(0.6)
  ok(c.live.mm.beep && c.live.mm.txt === '10.0', `continuidade (10 Ω): ${c.live.mm.txt} beep=${c.live.mm.beep}`)
  const n = await bench({ parts: [res('r1', 100), mm('ohm', 'cont')], wires: [wire('r1.1', 'mm.V'), wire('r1.2', 'mm.COM')] })
  n.advance(0.6)
  ok(!n.live.mm.beep, 'continuidade com 100 Ω: não apita')
  const o = await bench({ parts: [mm('ohm')], wires: [] })
  o.advance(0.3)
  ok(o.live.mm.txt === '0.L', `aberto: ${o.live.mm.txt}`)
})
test('Multímetro em mA, em série: lê I = V/R (derivação de 1 Ω)', async () => {
  const b = await bench({
    parts: [psu('ps', 12), mm('madc'), res('rl', 1000)],
    wires: [wire('ps.+', 'mm.mA'), wire('mm.COM', 'rl.1'), wire('rl.2', G)],
  })
  b.advance(0.6)
  near(b.live.mm.value, 12 / 1001, 0.0002, 'corrente')
  ok(b.live.mm.unit === 'mA', `unidade: ${b.live.mm.unit}`)
})
test('Multímetro com a ponta vermelha no 10A aos terminais de uma LiPo: avisa e o fusível de 10 A queima', async () => {
  const b = await bench({ parts: [part('bt', 'lipo2sMini'), mm('vdc')], wires: [wire('bt.+', 'mm.10A'), wire('bt.-', 'mm.COM')] })
  ok(/borne de corrente A\b/.test(issues(b)), `o diagnóstico devia avisar da ponta no borne A: ${issues(b)}`)
  b.advance(0.2)
  near(b.v('bt.+', 'bt.-'), 8.4, 0.05, 'com o fusível aberto a bateria fica em vazio')
  ok(b.warnings.some((w) => /fusível|fuse/.test(w)), 'registo do fusível')
})
test('Multímetro: RANGE fixa o alcance (OL acima dele), HOLD congela a leitura', async () => {
  const { keyPress } = await import('../../../shared/controls3d.js')
  const b = await bench({ parts: [psu('ps', 9), mm('vdc')], wires: [wire('ps.+', 'mm.V'), wire('ps.-', 'mm.COM')], inputs: { mm: { mode: 'vdc' } } })
  b.advance(0.6)
  ok(b.live.mm.txt === '9.00' && !b.live.mm.manual, `automático: ${b.live.mm.txt}`)
  // a tecla RANGE: auto → 6 V (9 V passa: OL) → 60 V → …
  const key = { kind: 'cycle', key: 'range', options: (await import('../../../shared/parts/multimetro.js')).mmRangeOptions }
  const p = { config: { mode: 'vdc' } }
  Object.assign(b.inputs.mm, keyPress(p, key, b.inputs.mm))
  b.advance(0.1)
  ok(b.live.mm.txt === '0.L' && b.live.mm.manual, `alcance de 6 V: ${b.live.mm.txt}`)
  Object.assign(b.inputs.mm, keyPress(p, key, b.inputs.mm))
  b.advance(0.1)
  ok(b.live.mm.txt === '9.00', `alcance de 60 V: ${b.live.mm.txt}`)
  for (let i = 0; i < 3; i++) Object.assign(b.inputs.mm, keyPress(p, key, b.inputs.mm))
  ok(b.inputs.mm.range === 'auto', `volta ao automático: ${b.inputs.mm.range}`)
  // HOLD: a fonte muda para 5 V mas o mostrador fica nos 9 V
  b.inputs.mm.hold = 1
  b.advance(0.1)
  b.inputs.ps = { volts: 5 }
  b.advance(0.6)
  ok(b.live.mm.txt === '9.00' && b.live.mm.hold, `HOLD: ${b.live.mm.txt}`)
  b.inputs.mm.hold = 0
  b.advance(0.6)
  ok(b.live.mm.txt === '5.000', `sem HOLD: ${b.live.mm.txt}`)
})
test('Multímetro: mV (DC e AC pela tecla amarela), µA em série e díodo pela tecla amarela no Ω', async () => {
  const mv = await bench({
    parts: [psu('ps', 1), res('r1', 9000), res('r2', 1000), mm('mv')],
    wires: [wire('ps.+', 'r1.1'), wire('r1.2', 'r2.1'), wire('r2.2', G), wire('mm.V', 'r1.2'), wire('mm.COM', G)],
  })
  mv.advance(0.6)
  ok(mv.live.mm.txt === '100.0' && mv.live.mm.unit === 'mV', `mV: ${mv.live.mm.txt} ${mv.live.mm.unit}`)
  const ua = await bench({ parts: [psu('ps', 5), mm('uadc'), res('rl', 10000)], wires: [wire('ps.+', 'mm.mA'), wire('mm.COM', 'rl.1'), wire('rl.2', G)] })
  ua.advance(0.6)
  ok(ua.live.mm.unit === 'µA' && Math.abs(parseFloat(ua.live.mm.txt) - 500) < 1, `µA: ${ua.live.mm.txt} ${ua.live.mm.unit}`)
  const ac = await bench({ parts: [part('sg', 'sigGen', { wave: 'sine', freq: 50, amp: 2, offset: 0 }), res('rl', 100), mm('madc', 'ac')], wires: [wire('sg.OUT', 'mm.mA'), wire('mm.COM', 'rl.1'), wire('rl.2', 'sg.GND')] })
  ac.advance(2)
  near(ac.live.mm.value, 2 / Math.SQRT2 / (50 + 100 + 1), 0.0005, 'mA AC (eficaz)')
  const d = await bench({ parts: [part('d1', 'diode'), mm('ohm', 'diode')], wires: [wire('mm.V', 'd1.A'), wire('mm.COM', 'd1.K')] })
  d.advance(0.6)
  ok(d.live.mm.unit === 'V' && +d.live.mm.txt > 0.4 && +d.live.mm.txt < 0.9, `díodo direto: ${d.live.mm.txt} ${d.live.mm.unit}`)
})
test('Multímetro na capacidade: mede condensadores de 100 nF a 1000 µF (carga com corrente conhecida)', async () => {
  for (const uF of [0.1, 10, 1000]) {
    const b = await bench({ parts: [part('c1', 'capacitor', { uF, vmax: 50 }), mm('cap')], wires: [wire('mm.V', 'c1.+'), wire('mm.COM', 'c1.-')] })
    b.advance(uF > 100 ? 5 : 2)
    near(b.live.mm.value / (uF * 1e-6), 1, 0.05, `${uF} µF (lido ${b.live.mm.txt} ${b.live.mm.unit})`)
  }
})
