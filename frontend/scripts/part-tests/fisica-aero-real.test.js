// Física "como no real": hélices e motores brushless (relações de hélice e de motor), drone no
// Rapier verdadeiro (massa, centro de massa, pairar, yaw/roll/pitch pelos sentidos das hélices),
// tração das lagartas limitada por μ·N, atrito em rampas, garras (μ·F ≥ m·g) e nada a mexer sozinho.
// Os valores esperados calculam-se aqui a partir das fórmulas (comentadas em cada ensaio).
import { plugin } from 'bun'
import { bench, part, wire, test, ok, near, DEFS } from '../part-bench.js'
const SH = decodeURIComponent(new URL('../../../shared/', import.meta.url).pathname)
plugin({ name: 'shared', setup: (b) => b.onResolve({ filter: /^@shared\// }, (a) => ({ path: SH + a.path.slice(8) })) })
const THREE = await import('three')
const R = (await import('../../node_modules/@dimforge/rapier3d-compat/rapier.mjs')).default
await R.init()
const { planAssemblies, colliderDesc, buildMatrices, lowestPoint, UNITS } = await import('../../src/components/three/physics/assembly.js')
const { createAero } = await import('../../src/components/three/physics/aero.js')
const { createTraction } = await import('../../src/components/three/physics/traction.js')
const { simRef } = await import('../../src/contexts/simRef.js')
const { PRESETS } = await import('../../src/engine/sim/examples/index.js')
const { partGrams } = await import('../../../shared/components.js')
const { RHO, PROP_COEF } = await import('../../../shared/wind.js')
const { MATERIALS } = await import('../../../shared/parts/_materials.js')

const STEP = 1 / 240
const G = 9.81
const D5 = 0.127 // m: hélice de 5"

// ---------- motor brushless 2205 2300 KV + ESC + LiPo 3S (motor da simulação) ----------
const escCode = (us) => `#include <Servo.h>\nServo e;\nvoid setup(){ e.attach(9); e.writeMicroseconds(1000); delay(1300); e.writeMicroseconds(${us}); }\nvoid loop(){}`
const motor = async (us, cfg = {}) => {
  const b = await bench({
    parts: [part('uno', 'arduino'), part('bat', 'lipo3s'), part('esc', 'esc'), part('m', 'brushless', cfg)],
    wires: [wire('bat.+', 'esc.B+'), wire('bat.-', 'esc.B-'), wire('esc.GND', 'uno.GND.1'), wire('uno.D9', 'esc.SIG'), ...['A', 'B', 'C'].map((p) => wire(`esc.${p}`, `m.${p}`))],
    code: escCode(us),
  })
  b.advance(2.5)
  return b
}
// acelerador (0–1) → µs do ESC (1040 µs = arranque, 2000 µs = fundo; sim/parts/esc.js)
const usOf = (thr) => Math.round(1040 + thr * 960)

test('brushless 2205 2300 KV + 5045 de 3 pás a fundo numa 3S: 7–9 N, 25–30 A, ~80 % de KV·V; T = Ct·ρ·n²·D⁴ e P = Cp·ρ·n³·D⁵', async () => {
  const b = await motor(2000)
  const L = b.live.m
  const V = b.v('esc.B+', 'esc.B-')
  const n = L.rpm / 60 // rotações por segundo
  // valores de bancada típicos (2205 2300 KV, 5" de 3 pás, 3S): ~7–9 N e ~25–30 A
  ok(L.thrustN > 6.5 && L.thrustN < 9, `impulso ${L.thrustN} N`)
  ok(L.i > 22 && L.i < 31, `corrente ${L.i} A`)
  // com carga a rotação fica a ~75–85 % de KV·V (a corrente gasta tensão em R)
  const f = L.rpm / (2300 * V)
  ok(f > 0.72 && f < 0.88, `rpm ${L.rpm} = ${(f * 100).toFixed(0)} % de KV·V (${V.toFixed(2)} V)`)
  // T = Ct·ρ·n²·D⁴ com o Ct da hélice de 3 pás
  const c = PROP_COEF[3]
  near(L.thrustN, c.ct * RHO * n * n * D5 ** 4, 0.02 * L.thrustN, 'T = Ct·ρ·n²·D⁴')
  // potência no veio P = Q·ω = Cp·ρ·n³·D⁵ com Cp = 2π·Cq
  const Pshaft = L.dragQ * 2 * Math.PI * n
  near(Pshaft, 2 * Math.PI * c.cq * RHO * n ** 3 * D5 ** 5, 0.02 * Pshaft, 'P = Cp·ρ·n³·D⁵')
  // energia: elétrica > veio > ideal no ar (teoria do disco T^1,5/√(2ρA)); figura de mérito 0,35–0,7
  const Pe = L.i * V
  const Pideal = L.thrustN ** 1.5 / Math.sqrt(2 * RHO * Math.PI * (D5 / 2) ** 2)
  const FM = Pideal / Pshaft
  ok(Pe > Pshaft && FM > 0.35 && FM < 0.7, `${Pe.toFixed(0)} W elétricos, ${Pshaft.toFixed(0)} W no veio, FM ${FM.toFixed(2)}`)
  // rendimento do motor + ESC a fundo: 65–85 %
  ok(Pshaft / Pe > 0.65 && Pshaft / Pe < 0.85, `rendimento ${((Pshaft / Pe) * 100).toFixed(0)} %`)
})

test('drone de 250 g paira com 20–35 % de acelerador (4 × m·g/4 = 4 × 0,61 N)', async () => {
  const need = (0.25 * G) / 4
  const lo = (await motor(usOf(0.2))).live.m.thrustN
  const hi = (await motor(usOf(0.35))).live.m.thrustN
  ok(lo < need && hi > need, `20 %: ${lo} N, 35 %: ${hi} N (precisa de ${need.toFixed(3)} N por motor)`)
  // impulso ∝ n² e n quase ∝ acelerador: de 20 % para 35 % o impulso sobe ~(35/20)² ≈ 3×
  ok(hi / lo > 2.4 && hi / lo < 3.6, `razão ${(hi / lo).toFixed(2)}`)
})

// ---------- drone do exemplo, no Rapier ----------
const droneParts = PRESETS.drone.build().parts
const dronePlan = planAssemblies(droneParts).find((a) => a.root.type === 'droneFrame')
const droneMass = dronePlan.segments.reduce((s, x) => s + x.mass, 0) // kg

test('drone do exemplo: massa = soma das peças (~476 g, real 450–650 g), um só corpo, centro de massa no meio dos motores', () => {
  const g = droneParts.filter((p) => p.type !== 'arduino').reduce((s, p) => s + partGrams(p), 0)
  ok(dronePlan.segments.length === 1, `${dronePlan.segments.length} corpos`)
  near(droneMass * 1000, g, 1, 'massa do corpo (g)')
  ok(g > 400 && g < 650, `${g.toFixed(0)} g`)
  // peças com massa realista: motor 2205 com hélice ~30–36 g, ESC 30 A ~10–25 g, LiPo 3S 1000–1500 mAh ~85–130 g
  ok(partGrams({ type: 'brushless', config: {} }) >= 28 && partGrams({ type: 'brushless', config: {} }) <= 40, 'motor')
  ok(partGrams({ type: 'esc', config: {} }) >= 8 && partGrams({ type: 'esc', config: {} }) <= 30, 'ESC')
  ok(partGrams({ type: 'lipo3s', config: {} }) >= 80 && partGrams({ type: 'lipo3s', config: {} }) <= 140, 'LiPo 3S')
})

test('drone do exemplo: PAIRAR (1377 µs) dá 4·T ≈ m·g com a LiPo cheia', async () => {
  const us = +PRESETS.drone.code.match(/PAIRAR\s*=\s*(\d+)/)[1]
  const T = (await motor(us)).live.m.thrustN
  near((4 * T) / (droneMass * G), 1, 0.12, `4 × ${T} N contra ${(droneMass * G).toFixed(2)} N`)
})

// mundo com a mesa (face de cima em y = 0, atrito 0,9 como na física do browser)
function newWorld(g = [0, -UNITS.gravity, 0]) {
  const world = new R.World({ x: g[0], y: g[1], z: g[2] })
  world.timestep = STEP
  world.lengthUnit = 100
  // parâmetros de PhysicsWorld.jsx: 8 iterações, 0,02 cm de interpenetração, contactos a 300 Hz
  const ip = world.integrationParameters
  ip.numSolverIterations = 8
  ip.numInternalPgsIterations = 2
  ip.normalizedAllowedLinearError = 0.0002
  ip.contact_natural_frequency = 300
  world.createCollider(R.ColliderDesc.cuboid(2000, 20, 2000).setTranslation(0, -19.98, 0).setFriction(0.9))
  return world
}
// corpo de uma montagem de um só segmento, como em PhysicsWorld.jsx (massas, atritos, regra Min)
function addAssembly(world, asm, y0 = null) {
  const seg = asm.segments[0]
  const _p = new THREE.Vector3()
  const _q = new THREE.Quaternion()
  seg.B0.decompose(_p, _q, new THREE.Vector3())
  const [lin, ang] = DEFS[asm.root.type]?.damping || [0.3, 1.0]
  const lift = y0 ?? Math.max(0, 0.05 - lowestPoint(asm))
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setLinearDamping(lin).setAngularDamping(ang).setTranslation(_p.x, _p.y + lift, _p.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }))
  const colInfo = new Map()
  for (const c of seg.colliders) {
    const cd = colliderDesc(R, c)
      .setMass(c.mass)
      .setFriction(c.friction ?? 0.8)
      .setFrictionCombineRule((c.frictionMin ?? DEFS[c.type]?.frictionMin) ? R.CoefficientCombineRule.Min : R.CoefficientCombineRule.Average)
      .setRestitution(0.05)
    colInfo.set(world.createCollider(cd, body).handle, { partId: c.partId })
  }
  return { body, colInfo, run: { asm, bodies: [body], dynamic: true } }
}
// hélices como em PhysicsWorld.jsx (beforeStep): força thrustN no eixo da peça e binário de
// reação spin·dragQ em torno do +y da peça, como forças durante o passo (reset a cada passo)
function thrusts(body, seg, L) {
  const t = body.translation()
  const r = body.rotation()
  const B = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), new THREE.Vector3(1, 1, 1))
  body.resetForces(false)
  body.resetTorques(false)
  for (const th of seg.thrusts) {
    const l = L[th.partId]
    if (!l) continue
    const M = B.clone().multiply(th.P)
    const ax = th.axis.clone().transformDirection(M)
    const pt = th.pos.clone().applyMatrix4(M)
    const f = l.thrustN * UNITS.N
    body.addForceAtPoint({ x: ax.x * f, y: ax.y * f, z: ax.z * f }, pt, true)
    const tq = l.spin * l.dragQ * UNITS.Nm
    const up = new THREE.Vector3(0, 1, 0).transformDirection(M)
    body.addTorque({ x: up.x * tq, y: up.y * tq, z: up.z * tq }, true)
  }
}
// rodar o vetor do mundo para o referencial do corpo
const toLocal = (body, v) => {
  const r = body.rotation()
  return new THREE.Vector3(v.x, v.y, v.z).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w).invert())
}
// sentido de cada motor do exemplo (config.spin: CW = +1 visto de cima) e Q/T da hélice 5045:
// Q = Cq·ρ·n²·D⁵, T = Ct·ρ·n²·D⁴ → Q/T = (Cq/Ct)·D
const SPIN = Object.fromEntries(droneParts.filter((p) => p.type === 'brushless').map((p) => [p.id, p.config.spin === 'CCW' ? -1 : 1]))
const Q_PER_T = (PROP_COEF[3].cq / PROP_COEF[3].ct) * D5
const droneLive = (thrustOf) => Object.fromEntries(Object.keys(SPIN).map((id) => [id, { thrustN: thrustOf(id), dragQ: thrustOf(id) * Q_PER_T, spin: SPIN[id] }]))
function droneSim(thrustOf, secs, y0 = 40) {
  const world = newWorld()
  const { body } = addAssembly(world, dronePlan, y0)
  const L = thrustOf && droneLive(thrustOf)
  const n = Math.round(secs / STEP)
  for (let i = 0; i < n; i++) {
    if (L) thrusts(body, dronePlan.segments[0], L)
    world.step()
  }
  return body
}

test('drone no Rapier: queda livre a 9,81 m/s²; com 4 × m·g/4 fica parado no ar (sem rodar)', () => {
  // 0,3 s em queda: v = g·t (amortecimento linear do drone, 0,3/s, tira ~4,5 %)
  const f = droneSim(null, 0.3, 100)
  near(-f.linvel().y / 100 / 0.3, G * (1 - 0.15 * 0.3), 0.15, 'aceleração em queda (m/s²)')
  // (1 s: o Nano a −1,9 cm e o MPU a +2,1 cm põem o centro de massa 0,03 mm atrás do centro dos
  // motores — como num drone real, sem controlo inclina-se devagar, ~0,05 rad/s ao fim de 1 s)
  const b = droneSim(() => (droneMass * G) / 4, 1)
  ok(Math.abs(b.linvel().y) < 0.3 && Math.abs(b.translation().y - 40) < 0.2, `a pairar: vy ${b.linvel().y.toFixed(3)} cm/s, y ${b.translation().y.toFixed(3)}`)
  const w = b.angvel()
  ok(Math.hypot(w.x, w.y, w.z) < 0.1, `sem rodar: ${JSON.stringify(w)}`)
})

test('drone no Rapier: yaw pelo binário das hélices CW contra CCW, roll e pitch pela diferença de impulso, com a inércia certa', () => {
  const T0 = (droneMass * G) / 4
  const t = 0.5
  // inércia do drone em torno do eixo vertical: 250-class real ~2–3·10⁻³ kg·m² (20–30 kg·cm²)
  const probe = droneSim(null, STEP)
  const Iy = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().copy(probe.principalInertiaLocalFrame()).invert())
  const I = probe.principalInertia()
  const Iyy = Math.abs(Iy.x) * I.x + Math.abs(Iy.y) * I.y + Math.abs(Iy.z) * I.z
  ok(Iyy > 18 && Iyy < 32, `Iyy = ${Iyy.toFixed(1)} kg·cm²`)
  // yaw: hélices CW (+1) com +10 % de impulso e CCW com −10 %: o impulso total não muda (pares
  // em diagonal: sem roll nem pitch) e o binário de reação Σ spin·Q roda o corpo no sentido
  // contrário às hélices mais rápidas — CW mais rápidas → o drone roda no anti-horário (+y)
  const dT = 0.1 * T0
  const yawTau = 4 * dT * Q_PER_T * UNITS.Nm // kg·cm²/s²
  const y = droneSim((id) => T0 + SPIN[id] * dT, t)
  const wy = toLocal(y, y.angvel()).y
  // com o amortecimento angular d = 1/s: ω = (τ/I)·(1 − e^(−d·t))/d
  const want = (yawTau / Iyy) * (1 - Math.exp(-t))
  ok(wy > 0, `CW mais rápidas → yaw anti-horário (+y): ${wy.toFixed(3)} rad/s`)
  near(wy, want, 0.15 * want, 'ω de yaw (rad/s)')
  ok(Math.abs(y.linvel().y) < 1, `yaw sem subir nem descer: ${y.linvel().y.toFixed(2)} cm/s`)
  // roll: motores da direita (+z) com mais impulso → a direita sobe (rotação −x)
  const right = new Set(droneParts.filter((p) => p.parent?.mount?.match(/^motor.R$/)).map((p) => p.id))
  ok(right.size === 2, 'dois motores à direita')
  const r = droneSim((id) => T0 * (right.has(id) ? 1.05 : 0.95), 0.2)
  ok(toLocal(r, r.angvel()).x < -0.05, `roll: ${JSON.stringify(toLocal(r, r.angvel()))}`)
  // pitch: os de trás com mais impulso → nariz para baixo (rotação −z: +x desce)
  const back = new Set(droneParts.filter((p) => p.parent?.mount?.match(/^motorB/)).map((p) => p.id))
  const p = droneSim((id) => T0 * (back.has(id) ? 1.05 : 0.95), 0.2)
  ok(toLocal(p, p.angvel()).z < -0.05, `pitch: ${JSON.stringify(toLocal(p, p.angvel()))}`)
})

test('drone pousado com os motores parados: não desliza nem treme (3 s)', () => {
  const world = newWorld()
  const { body } = addAssembly(world, dronePlan)
  for (let i = 0; i < 120; i++) world.step()
  const p0 = { ...body.translation() }
  for (let i = 0; i < 720; i++) world.step()
  const p = body.translation()
  ok(Math.hypot(p.x - p0.x, p.y - p0.y, p.z - p0.z) < 0.05, `moveu ${Math.hypot(p.x - p0.x, p.y - p0.y, p.z - p0.z).toFixed(3)} cm`)
})

test('vento das próprias hélices no drone (ESC por baixo das pás): perde menos de 10 % do impulso, como o braço real', () => {
  // o jato bate nos ESC (que estão por baixo das pás), e esse empurrão para baixo é do próprio
  // drone. Num drone real o braço e o ESC por baixo da hélice tiram ~3–10 % do impulso
  const world = newWorld([0, 0, 0])
  const { body, colInfo, run } = addAssembly(world, dronePlan, 40)
  const W = buildMatrices(droneParts)
  const inv = dronePlan.segments[0].B0.clone().invert()
  const T = 1.2
  const worldOf = (id) => {
    const t = body.translation()
    const r = body.rotation()
    return new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), new THREE.Vector3(1, 1, 1)).multiply(inv.clone().multiply(W.get(id)))
  }
  const aero = createAero({ world, R, parts: droneParts, runs: [run], colInfo, live: (id) => (SPIN[id] ? { thrustN: T, rpm: 9000, jetDir: 1 } : null), worldOf, stepDt: STEP })
  world.step()
  const v0 = body.linvel().y
  for (let i = 0; i < 48; i++) (aero.step(), world.step())
  const F = (((body.linvel().y - v0) / (48 * STEP)) * body.mass()) / 100 // N (negativo = para baixo)
  ok(F <= 0 && -F < 0.1 * 4 * T, `força do próprio vento ${F.toFixed(3)} N para 4 × ${T} N`)
})

// ---------- lagartas (traction.js): força limitada por μ·N ----------
function tank() {
  const parts = [part('t', 'tankChassis', {}, { pos: [0, 0, 0] })]
  const asm = planAssemblies(parts)[0]
  const world = newWorld()
  const { body, run } = addAssembly(world, asm)
  const tr = createTraction([run])
  const m = asm.segments[0].mass
  return {
    body,
    m,
    run(secs, track = { L: 0, R: 0 }, push = null) {
      simRef.engine = { live: { t: { track } } }
      for (let i = 0; i < Math.round(secs / STEP); i++) {
        tr.apply(STEP)
        if (push) body.applyImpulse({ x: push[0] * STEP, y: 0, z: push[2] * STEP }, true)
        world.step()
      }
      simRef.engine = null
    },
  }
}

test('lagartas: parado fica parado; as duas a 30 cm/s → anda a 30 cm/s em frente, sem fugir de lado', () => {
  const t = tank()
  t.run(0.5)
  const p0 = { ...t.body.translation() }
  t.run(2)
  const p1 = t.body.translation()
  ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.05, `parado moveu ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(3)} cm`)
  t.run(2, { L: 30, R: 30 })
  const v = t.body.linvel()
  near(v.x, 30, 1.5, 'velocidade (cm/s)')
  ok(Math.abs(v.z) < 0.5 && Math.abs(t.body.translation().z - p0.z) < 0.5, `de lado: vz ${v.z.toFixed(2)}, z ${t.body.translation().z.toFixed(2)}`)
  // aceleração do arranque ≤ μ·g (μ = 1): de 0 a 30 cm/s em não menos de 0,3/9,81 s
  const s = tank()
  s.run(0.3)
  s.run(0.02, { L: 30, R: 30 })
  ok(s.body.linvel().x / 0.02 <= 1.05 * 981, `aceleração ${(s.body.linvel().x / 0.02).toFixed(0)} cm/s²`)
})

test('lagartas em sentidos contrários: roda sobre si própria (sem fugir do sítio), mais devagar do que sem derrapar', () => {
  const t = tank()
  t.run(0.3)
  const p0 = { ...t.body.translation() }
  t.run(2, { L: 20, R: -20 })
  const w = Math.abs(t.body.angvel().y)
  const ideal = 20 / 6 // rad/s: v / (meia distância entre lagartas) sem derrapar
  // lagartas reais derrapam de lado nas pontas ao virar: ficam a 40–90 % do ideal
  ok(w > 0.4 * ideal && w < 0.9 * ideal, `ω = ${w.toFixed(2)} rad/s (ideal ${ideal.toFixed(2)})`)
  const p = t.body.translation()
  ok(Math.hypot(p.x - p0.x, p.z - p0.z) < 1, `o centro andou ${Math.hypot(p.x - p0.x, p.z - p0.z).toFixed(2)} cm`)
})

test('lagartas: um empurrão de lado abaixo de μ·m·g não as mexe; acima disso derrapam com a = F/m − μ·g', () => {
  // μ total de lado = 1,0 (lagarta, traction.js) + 0,05 (colisor, regra Min com a mesa)
  const mu = 1.0 + 0.05
  const a = tank()
  a.run(0.5)
  const z0 = a.body.translation().z
  a.run(1, { L: 0, R: 0 }, [0, 0, 0.8 * a.m * 981])
  ok(Math.abs(a.body.translation().z - z0) < 0.3, `0,8·μ·m·g: andou ${(a.body.translation().z - z0).toFixed(2)} cm`)
  const b = tank()
  b.run(0.5)
  b.run(0.2, { L: 0, R: 0 }, [0, 0, 1.5 * b.m * 981])
  const v1 = b.body.linvel().z
  b.run(0.3, { L: 0, R: 0 }, [0, 0, 1.5 * b.m * 981])
  const acc = (b.body.linvel().z - v1) / 0.3
  near(acc / 981, 1.5 - mu, 0.12, 'aceleração a derrapar (g)')
})

// ---------- atrito em rampas (o mesmo atrito do Rapier que levam rodas, pés e blocos) ----------
// bloco com o atrito do pneu de borracha (1,1) na mesa (0,9): média 1,0. Numa rampa de θ fica
// parado se tan θ < μ; senão escorrega com a = g·(sin θ − μ·cos θ). Um robô com rodas não sobe
// rampas mais inclinadas do que atan(μ) ≈ 45°.
function slope(deg, mu1 = DEFS.rubberWheel.friction) {
  const th = (deg * Math.PI) / 180
  const world = newWorld([UNITS.gravity * Math.sin(th), -UNITS.gravity * Math.cos(th), 0])
  const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, 1.0, 0).setCanSleep(false))
  world.createCollider(R.ColliderDesc.cuboid(3, 1, 3).setMass(0.2).setFriction(mu1), b)
  for (let i = 0; i < 60; i++) world.step()
  const x0 = b.translation().x
  const v0 = b.linvel().x
  for (let i = 0; i < 120; i++) world.step()
  return { dx: b.translation().x - x0, a: (b.linvel().x - v0) / 0.5 / 100, th }
}

test('rampa: borracha na mesa (μ = 1,0) aguenta 40°, escorrega a 52° com a = g(sin θ − μ cos θ)', () => {
  const mu = (DEFS.rubberWheel.friction + 0.9) / 2
  near(mu, 1.0, 0.11, 'μ borracha/mesa (real 0,7–1,0)')
  ok(Math.abs(slope(40).dx) < 0.05, `40°: ${slope(40).dx.toFixed(3)} cm`)
  const s = slope(52)
  near(s.a, G * (Math.sin(s.th) - mu * Math.cos(s.th)), 0.4, '52°: aceleração (m/s²)')
})

// ---------- garras: μ·F ≥ m·g com o binário de bloqueio do servo ----------
test('garras: o binário do servo aperta o cubo (2,5 cm) com força para o segurar, do material mais leve ao mais pesado', () => {
  // dois dedos: segura se 2·μ·F ≥ m·g. F = binário / braço; braço de ~3,5 cm (dedos de 3–4 cm,
  // estimativa conservadora) e μ = 0,35 (plástico em plástico/metal; a almofada real tem mais)
  const vol = 2.5 ** 3
  const heaviest = Math.max(...Object.values(MATERIALS).map((m) => m.dens))
  const m = (DEFS.cube.mass * heaviest) / MATERIALS.pla.dens / 1000 // kg (cubo de latão: ~137 g)
  near(DEFS.cube.mass, vol * MATERIALS.pla.dens, 1, 'cubo de PLA: volume × densidade (g)')
  for (const [k, d] of Object.entries(DEFS)) {
    if (!d.grab) continue
    const tq = d.servo?.torque ?? 1.8 // kg·cm
    const F = (tq * G) / 3.5 // N
    ok(2 * 0.35 * F >= m * G, `${k}: aperta ${F.toFixed(1)} N, segura até ${((2 * 0.35 * F) / G * 1000).toFixed(0)} g (cubo ${(m * 1000).toFixed(0)} g)`)
  }
})
