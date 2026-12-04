// Vento (physics/aero.js com o Rapier verdadeiro, sem browser), motor brushless sem hélice e microfones:
// os resultados comparam-se com as fórmulas.
import { plugin } from 'bun'
import { bench, part, wire, test, ok, near, DEFS } from '../part-bench.js'
import { pascal } from '../../src/engine/sim/parts/microfones.js'
import { jetRadius, jetSpeedAt } from '../../../shared/wind.js'
const SH = decodeURIComponent(new URL('../../../shared/', import.meta.url).pathname)
plugin({ name: 'shared', setup: (b) => b.onResolve({ filter: /^@shared\// }, (a) => ({ path: SH + a.path.slice(8) })) })
const THREE = await import('three')
const R = (await import('../../node_modules/@dimforge/rapier3d-compat/rapier.mjs')).default
await R.init()
const { createAero } = await import('../../src/components/three/physics/aero.js')

const DT = 1 / 240
// túnel de vento: hélice de 5" a soprar para +x a partir da origem, uma placa à frente (colisor caixa)
function tunnel({ N = 1, x = 20, half = [0.1, 20, 20], rot = 0, mass = 1000, vx = 0, gravity = 0, shape = 'box', fanOn = true, pos }) {
  const world = new R.World({ x: 0, y: -gravity, z: 0 })
  world.timestep = DT
  world.lengthUnit = 100
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rot * Math.PI) / 180)
  const p = pos || [x, 0, 0]
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(q).setLinvel(vx, 0, 0).setCanSleep(false))
  const col = world.createCollider((shape === 'ball' ? R.ColliderDesc.ball(half[0]) : R.ColliderDesc.cuboid(...half)).setMass(mass), body)
  const runs = [{ asm: { segments: [{ parts: [{ id: 'p' }], colliders: [{ partId: 'p', radius: shape === 'ball' ? half[0] : 0, half, pos: new THREE.Vector3(), quat: new THREE.Quaternion() }] }] }, bodies: [body] }]
  const M = new THREE.Matrix4().makeRotationZ(Math.PI / 2) // +y → −x: o ar sai para +x
  const aero = createAero({ world, R, parts: [{ id: 'f', type: 'propeller', config: { inches: 5 } }], runs, colInfo: new Map([[col.handle, { partId: 'p' }]]), live: () => (fanOn ? { thrustN: N, rpm: 9000 } : null), worldOf: () => M, stepDt: DT })
  world.step()
  return { body, world, aero, run(n) { for (let i = 0; i < n; i++) (aero.step(), world.step()) } }
}
// força média (N) num corpo muito pesado (quase não se mexe)
function force(o) {
  const t = tunnel(o)
  t.run(8)
  const a = { ...t.body.linvel() }
  t.run(24)
  const b = t.body.linvel()
  const k = (o.mass || 1000) / (24 * DT) / 100
  return { x: (b.x - a.x) * k, y: (b.y - a.y) * k }
}

test('jato: momento conservado (ρ·A·v² = T) a qualquer distância; v = 2·vi à saída', () => {
  for (const x of [0, 10, 50]) {
    const A = Math.PI * (jetRadius(6.35, x) / 100) ** 2
    near(1.2 * A * (jetSpeedAt(2, 6.35, x) / 100) ** 2, 2, 1e-6, `ρAv² a ${x} cm`)
  }
  const vi = Math.sqrt(2 / (2 * 1.2 * Math.PI * 0.0635 ** 2))
  near(jetSpeedAt(2, 6.35, 0) / 100, 2 * vi, 1e-6, 'velocidade do jato')
})

test('placa grande de frente para o jato recebe o impulso inteiro (1 N), perto ou longe', () => {
  near(force({ x: 10 }).x, 1, 0.05, 'a 10 cm')
  near(force({ x: 40 }).x, 1, 0.05, 'a 40 cm')
  near(force({ x: 10, N: 4 }).x, 4, 0.2, 'a força é proporcional a T')
})

test('placa inclinada: a força é na normal (empurra também de lado) ≈ T·cos θ', () => {
  for (const th of [30, 45]) {
    const c = Math.cos((th * Math.PI) / 180)
    const f = force({ x: 15, rot: th, half: [0.1, 40, 40] })
    near(Math.hypot(f.x, f.y), c, 0.12, `módulo a ${th}°`)
    near(Math.abs(f.y / f.x), Math.tan((th * Math.PI) / 180), 0.02, `direção a ${th}°`)
  }
})

test('placa pequena mergulhada no jato: ½·ρ·Cd·A·v² com Cd ≈ 1,2; esfera com Cd ≈ 0,5', () => {
  const v = jetSpeedAt(1, 6.35, 60) / 100
  near(force({ x: 60, half: [0.1, 4, 4] }).x, 0.5 * 1.2 * 1.2 * 0.0064 * v * v, 0.07, 'placa de 8 × 8 cm a 60 cm')
  const s = force({ x: 60, half: [4, 4, 4], shape: 'ball' }).x / (0.5 * 1.2 * Math.PI * 0.0016 * jetSpeedAt(1, 6.35, 56) ** 2 / 1e4)
  ok(s > 0.4 && s < 0.85, `Cd da esfera ${s.toFixed(2)}`)
})

test('quem foge à velocidade do ar não é empurrado; o vento não acelera nada para lá da velocidade dele', () => {
  const v = jetSpeedAt(1, 6.35, 20)
  ok(Math.abs(force({ x: 20, vx: v * 1.05, mass: 1e6 }).x) < 0.02, 'placa à velocidade do jato')
  const t = tunnel({ x: 10, half: [0.02, 5, 5], mass: 0.001 }) // folha de 1 g
  let max = 0
  for (let i = 0; i < 240; i++) (t.run(1), (max = Math.max(max, t.body.linvel().x)))
  ok(max > 50 && max < jetSpeedAt(1, 6.35, 0) * 1.02, `folha leve: ${max.toFixed(0)} cm/s (ar a ${jetSpeedAt(1, 6.35, 0).toFixed(0)})`)
})

test('ar parado: uma folha a cair de lado atinge a velocidade terminal √(2mg / ρ·Cd·A)', () => {
  // 20 × 20 cm, 5 g, deitada: A = 0,04 m²
  const t = tunnel({ fanOn: false, half: [10, 0.02, 10], mass: 0.005, gravity: 981, pos: [0, 0, 0] })
  t.run(480)
  near(-t.body.linvel().y / 100, Math.sqrt((2 * 0.005 * 9.81) / (1.2 * 1.2 * 0.04)), 0.1, 'm/s')
})

// ---------- motor ----------
const escCode = (us) => `#include <Servo.h>\nServo e;\nvoid setup(){ e.attach(9); e.writeMicroseconds(1000); delay(1300); e.writeMicroseconds(${us}); }\nvoid loop(){}`
const motor = (type, us, extra = [], phases = 'ABC', cfg = {}) =>
  bench({
    parts: [part('uno', 'arduino'), part('bat', 'lipo3s'), part('esc', 'esc'), part('m', type, cfg), ...extra],
    wires: [wire('bat.+', 'esc.B+'), wire('bat.-', 'esc.B-'), wire('esc.GND', 'uno.GND.1'), wire('uno.D9', 'esc.SIG'), ...['A', 'B', 'C'].map((p, i) => wire(`esc.${p}`, `m.${phases[i]}`))],
    code: escCode(us),
  })
const prop = (cfg) => part('h', 'propeller', cfg, { parent: { id: 'm', mount: 'shaft' } })

test('brushless sem hélice: KV × V − I0·R, ~1 A e sem impulso', async () => {
  const b = await motor('brushlessMotor', 2000)
  b.advance(2.5)
  near(b.live.m.rpm, 2300 * (b.v('esc.B+', 'esc.B-') - 0.1), 400, 'rpm sem carga')
  near(b.live.m.i, 1, 0.3, 'corrente sem carga')
  ok(!b.live.m.thrustN, 'sem hélice não empurra')
})

test('brushless + hélice de 5" de 3 pás no veio = o motor que já a traz; 2 pás: menos impulso e corrente', async () => {
  const a = await motor('brushless', 2000)
  const c = await motor('brushlessMotor', 2000, [prop({ inches: 5, blades: 3 })])
  const d = await motor('brushlessMotor', 2000, [prop({ inches: 5, blades: 2 })])
  for (const b of [a, c, d]) b.advance(2.5)
  near(c.live.h.thrustN, a.live.m.thrustN, 0.05, 'mesmo impulso')
  near(c.live.m.i, a.live.m.i, 0.3, 'mesma corrente')
  ok(d.live.h.thrustN < a.live.m.thrustN && d.live.m.i < 0.75 * a.live.m.i && d.live.m.rpm > a.live.m.rpm, `2 pás: ${d.live.h.thrustN} N, ${d.live.m.i} A, ${d.live.m.rpm} rpm (3 pás: ${a.live.m.thrustN} N, ${a.live.m.i} A, ${a.live.m.rpm} rpm)`)
  // conservação de energia: elétrica (corrente média do motor = da bateria a fundo) > mecânica > ar
  const L = a.live.m
  const pe = L.i * a.v('esc.B+', 'esc.B-')
  const pm = L.dragQ * ((L.rpm * 2 * Math.PI) / 60)
  const pa = L.thrustN ** 1.5 / Math.sqrt(2 * 1.2 * Math.PI * 0.0635 ** 2)
  ok(pe > pm && pm > pa, `potências: ${pe.toFixed(0)} W elétricos > ${pm.toFixed(0)} W no veio > ${pa.toFixed(0)} W no ar`)
  // parada também depois
  console.log(`    5" 3 pás: ${L.rpm} rpm, ${L.thrustN} N, ${L.i} A; 2 pás: ${d.live.m.rpm} rpm, ${d.live.h.thrustN} N, ${d.live.m.i} A`)
})

test('brushless: hélice grande demais passa dos 30 A (aviso); fios trocados sopra para o outro lado', async () => {
  const b = await motor('brushlessMotor', 2000, [prop({ inches: 7, blades: 3 })])
  b.advance(4)
  ok(b.live.m.i > 30 && b.warnings.some((w) => /30 A/.test(w)), `7" de 3 pás: ${b.live.m.i} A`)
  const r = await motor('brushlessMotor', 1600, [prop({ inches: 5, blades: 3 })], 'BAC')
  r.advance(2.5)
  ok(r.live.h.jetDir === -1 && r.live.h.spin === -1 && r.live.h.thrustN > 0.5, `ao contrário: ${JSON.stringify(r.live.h)}`)
})

// ---------- microfones ----------
const pp = (n) => `void setup(){ Serial.begin(115200); } void loop(){ int a = 1023, z = 0; unsigned long t = millis(); while (millis() - t < 300) { int v = analogRead(A0); if (v < a) a = v; if (v > z) z = v; } Serial.print((a + z) / 2); Serial.print(" "); Serial.println(z - a); }`
const last = (b) => b.serial.trim().split('\n').at(-1).split(' ').map(Number)

test('MAX4466: repouso a VCC/2; amplitude 6,3 mV/Pa × ganho, ×10 por cada 20 dB; corta nas pontas', async () => {
  const mk = async (db, gain) => {
    const b = await bench({ parts: [part('uno', 'arduino'), part('m', 'max4466', { gain })], wires: [wire('uno.5V', 'm.VCC'), wire('uno.GND.1', 'm.GND'), wire('m.OUT', 'uno.A0')], code: pp(), inputs: { m: { value: db } } })
    b.advance(1.5)
    return last(b)
  }
  const want = (db, g) => ((2 * Math.SQRT2 * 6.3e-3 * g * pascal(db)) / 4.9) * 1023
  const [c, p80] = await mk(80, 100)
  near(c, 511, 12, 'centro')
  near(p80, want(80, 100), 10, '80 dB, 100×')
  near((await mk(80, 25))[1], want(80, 25), 4, '80 dB, 25×')
  ok((await mk(115, 125))[1] > 980, 'som muito forte: corta')
})

test('MAX9814: à volta de 1,25 V; AGC limita a 2 Vpp; GAIN ao VDD = 40 dB', async () => {
  const mk = async (db, gain) => {
    const b = await bench({ parts: [part('uno', 'arduino'), part('m', 'max9814')], wires: [wire('uno.5V', 'm.VDD'), wire('uno.GND.1', 'm.GND'), wire('m.OUT', 'uno.A0'), ...(gain ? [wire('m.GAIN', gain)] : [])], code: pp(), inputs: { m: { value: db } } })
    b.advance(2)
    return last(b).map((x) => (x / 1023) * 4.9)
  }
  const a = await mk(100)
  near(a[0], 1.25, 0.06, 'centro (V)')
  near(a[1], 2, 0.1, 'AGC: 2 Vpp')
  near((await mk(60))[1], 2 * Math.SQRT2 * 6.3 * pascal(60), 0.06, '60 dB com 1000×')
  near((await mk(70, 'uno.5V'))[1], 2 * Math.SQRT2 * 0.63 * pascal(70), 0.04, '70 dB com 100×')
})

test('eletreto: 0,25 mA → 4,45 V com 2,2 kΩ a 5 V; sem resistência ou ao contrário avisa', async () => {
  const mk = (w) => bench({ parts: [part('uno', 'arduino'), part('r', 'resistor', { ohms: 2200 }), part('m', 'electretMic')], wires: w, inputs: { m: { value: 30 } } })
  const b = await mk([wire('uno.5V', 'r.1'), wire('r.2', 'm.+'), wire('m.-', 'uno.GND.1')])
  b.advance(0.2)
  near(b.v('r.1', 'm.+'), 0.55, 0.02, 'queda na resistência')
  // variação com 94 dB: 6,3 mV eficazes
  b.inputs.m.value = 94
  let s2 = 0
  let s1 = 0
  for (let i = 0; i < 400; i++) {
    b.advance(0.002)
    const v = b.v('m.+', 'uno.GND.1')
    s1 += v
    s2 += v * v
  }
  near(Math.sqrt(s2 / 400 - (s1 / 400) ** 2) * 1000, 6.3, 0.8, 'mV eficazes a 94 dB')
  const r = await mk([wire('uno.5V', 'r.1'), wire('r.2', 'm.-'), wire('m.+', 'uno.GND.1')])
  ok(r.diagnose().issues.some((i) => /ao contrário/.test(i.msg)), 'polaridade trocada')
})

test('FC-04: HIGH em silêncio, impulsos a LOW com som acima do limiar', async () => {
  const b = await bench({ parts: [part('uno', 'arduino'), part('m', 'soundSensorFC04')], wires: [wire('uno.5V', 'm.VCC'), wire('uno.GND.1', 'm.GND'), wire('m.OUT', 'uno.D2')], code: 'volatile int n = 0; void f(){ n++; } void setup(){ Serial.begin(9600); pinMode(2, INPUT); attachInterrupt(digitalPinToInterrupt(2), f, FALLING); } void loop(){ delay(500); Serial.print(n); Serial.print(" "); Serial.println(digitalRead(2)); n = 0; }', inputs: { m: { value: 40 } } })
  b.advance(1.1)
  ok(last(b)[0] === 0 && last(b)[1] === 1, `silêncio: ${b.serial}`)
  b.inputs.m.value = 90
  b.advance(1.1)
  ok(last(b)[0] > 10, `com som: ${last(b)}`)
})

test('altifalante perto do microfone ouve-se: 104 dB a 10 cm com 1 W, −6 dB por duplicar a distância', async () => {
  const mk = async (d) => {
    const b = await bench({ parts: [part('uno', 'arduino', {}, { pos: [0, 0, 60] }), part('sm', 'speakerModule'), part('m', 'max4466', {}, { pos: [d, 0, 0] })], wires: [wire('uno.D8', 'sm.SIG'), wire('uno.5V', 'sm.VCC'), wire('sm.GND', 'uno.GND.1')], code: 'void setup(){ tone(8, 440); } void loop(){}', inputs: { m: { value: 40 } } })
    b.advance(0.3)
    b.engine.snapshot?.(true)
    b.live.sm.mw ||= 800
    b.advance(0.1)
    return [b.inputs.m.sound, b.live.sm.mw, b.inputs.m.soundHz]
  }
  const [s10, mw, hz] = await mk(10)
  near(s10, 104 + 10 * Math.log10(mw / 1000), 0.6, 'a 10 cm')
  near(s10 - (await mk(20))[0], 6, 0.6, 'ao dobro da distância')
  ok(hz === 440, `frequência ${hz}`)
})

test('INMP441 (I2S no ESP32): −26 dBFS a 94 dB; canal e fios errados avisam', async () => {
  const code = `#include <ESP_I2S.h>
I2SClass I2S;
void setup() {
  Serial.begin(115200);
  I2S.setPins(26, 25, -1, 33);
  if (!I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO)) Serial.println("erro");
}
int32_t buf[64];
void loop() {
  double s = 0;
  for (int i = 0; i < 1000; i++) { int32_t v = I2S.read() >> 8; s += (double)v * v; }
  size_t n = I2S.readBytes((char *)buf, sizeof(buf));
  Serial.print(n); Serial.print(" "); Serial.println(sqrt(s / 1000.0));
}`
  const mk = async (lr, sck = 'GPIO26') => {
    const b = await bench({ parts: [part('e', 'esp32'), part('m', 'inmp441')], wires: [wire('e.3V3', 'm.VDD'), wire('e.GND.1', 'm.GND'), wire(`e.${sck}`, 'm.SCK'), wire('e.GPIO25', 'm.WS'), wire('e.GPIO33', 'm.SD'), wire('m.L/R', lr)], code, inputs: { m: { value: 94 } } })
    b.advance(1)
    return b
  }
  const a = await mk('e.GND.1')
  near(last(a)[1] / (2 ** 23 * 10 ** (-26 / 20)), 1, 0.12, `rms (${a.serial.slice(0, 80)} ${a.warnings})`)
  ok(last(a)[0] === 256, `bytes lidos ${last(a)[0]}`)
  const r = await mk('e.3V3')
  ok(last(r)[1] === 0 && r.warnings.some((w) => /canal/.test(w)), 'L/R ao VDD: canal errado')
  const s = await mk('e.GND.1', 'GPIO27')
  ok(s.warnings.some((w) => /SCK/.test(w)), 'SCK no pino errado')
})

test('hélice de ventoinha no veio do brushless: roda com o motor, sopra e trava-o; através de um veio de aço também', async () => {
  const fan = part('h', 'heliceVentoinha', { diameter: 8, blades: 5 }, { parent: { id: 'm', mount: 'shaft' } })
  const b = await motor('brushlessMotor', 1400, [fan], 'BAC')
  b.advance(2.5)
  ok(b.live.h.rpm > 1000 && b.live.h.rpm === b.live.m.rpm, `roda: ${JSON.stringify(b.live.h)}`)
  ok(b.live.h.thrustN > 0.05 && b.live.h.jetDir === 1 && b.live.h.spin === -1, 'anti-horário: sopra para a frente')
  const n = await motor('brushlessMotor', 1400, [], 'BAC')
  n.advance(2.5)
  ok(b.live.m.rpm < n.live.m.rpm && b.live.m.i > n.live.m.i, `com ventoinha ${b.live.m.rpm} rpm / ${b.live.m.i} A; sem ${n.live.m.rpm} / ${n.live.m.i}`)
  const c = await motor('brushlessMotor', 1400, [fan], 'ABC')
  c.advance(2.5)
  ok(c.live.h.jetDir === -1 && c.warnings.some((w) => /contrário/.test(w)), 'horário: sopra para trás, com aviso')
  const v = await motor('brushlessMotor', 1400, [part('e', 'axle', { length: 5 }, { parent: { id: 'm', mount: 'shaft' } }), part('h', 'heliceVentoinha', { diameter: 8, blades: 5 }, { parent: { id: 'e', mount: 'end' } })], 'BAC')
  v.advance(2.5)
  ok(v.live.h.rpm > 1000 && v.live.h.thrustN > 0.05, 'num veio de aço')
})

test('placa pendurada num eixo com vento constante: assenta e não fica a balançar para sempre', () => {
  for (const [N, dist, drop] of [[0.112, 5, 6], [0.112, 12.5, 5.6], [0.112, 7, 10], [0.2, 8, 6], [0.07, 5, 6]]) {
    const world = new R.World({ x: 0, y: -981, z: 0 })
    world.timestep = 1 / 240
    world.lengthUnit = 100
    const base = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(dist, drop, 0))
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(dist, drop, 0).setCanSleep(false))
    const half = [0.025, 6.05, 4.355]
    const pos = new THREE.Vector3(0, -6.05, 0)
    const col = world.createCollider(R.ColliderDesc.cuboid(...half).setTranslation(0, -6.05, 0).setMass(0.004), body)
    world.createCollider(R.ColliderDesc.ball(0.2).setMass(0.002).setSensor(true), body)
    const j = world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), base, body, true)
    j.configureMotorModel(R.MotorModel.ForceBased)
    j.configureMotor(0, 0, 0, 0.2)
    const runs = [{ asm: { segments: [{ parts: [{ id: 'p' }], colliders: [{ partId: 'p', radius: 0, half, pos, quat: new THREE.Quaternion() }] }] }, bodies: [body] }]
    const M = new THREE.Matrix4().makeRotationZ(Math.PI / 2)
    const aero = createAero({ world, R, parts: [{ id: 'f', type: 'propeller', config: { inches: 3 } }], runs, colInfo: new Map([[col.handle, { partId: 'p' }]]), live: () => ({ thrustN: N, rpm: 7200 }), worldOf: () => M, stepDt: 1 / 240 })
    world.step()
    const a = []
    for (let i = 0; i < 12 * 240; i++) {
      aero.step()
      world.step()
      const q = body.rotation()
      if (i > 9 * 240) a.push((2 * Math.atan2(q.z, q.w) * 180) / Math.PI)
    }
    const sw = Math.max(...a) - Math.min(...a)
    ok(sw < 0.8 && a[0] > 10, `${N} N a ${dist} cm: balança ${sw.toFixed(2)}° à volta de ${a[0].toFixed(1)}°`)
  }
})
