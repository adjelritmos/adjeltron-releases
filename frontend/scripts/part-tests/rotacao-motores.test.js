// Rotação contínua dos motores: vista 3D (functions/shaftMotion.js) e física (physics/shaftDrive.js).
import RAPIER from '@dimforge/rapier3d-compat'
import { test, ok, near, bench, part, wire } from '../part-bench.js'
import { createPace, createSpin, createGlide, MAX_FRAME_DEG } from '../../src/functions/shaftMotion.js'
import { driveStep } from '../../src/components/three/physics/shaftDrive.js'

// fotografias a cada ~33 ms com atrasos irregulares; imagens a `fps`; devolve os passos por imagem
function watch({ dps, fps = 60, pace = 1, vmax = 0, secs = 4 }) {
  const spin = createSpin()
  const P = createPace()
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  let next = 0
  let stamp = 0
  let ang = 0
  const out = []
  let last = null
  for (let t = 0; t < secs; t += 1 / fps) {
    while (next <= t) {
      stamp = next
      ang = dps * pace * next
      P.snapshot(next, next * pace)
      next += 0.02 + rnd() * 0.03
    }
    const v = dps * P.value
    const a = spin(t, ang + v * Math.min(0.25, t - stamp), v, vmax)
    if (last != null && t > 1) out.push(a - last)
    last = a
  }
  return out
}

test('motores: em todas as velocidades, nos dois sentidos e a 30/60 fps, nunca pára nem anda para trás', () => {
  for (const rpm of [10, 60, 200, 240, 300, 1000, 8000, 16000])
    for (const sign of [1, -1])
      for (const fps of [30, 60])
        for (const pace of [1, 0.4]) {
          const d = watch({ dps: rpm * 6 * sign, fps, pace }).map((x) => x * sign)
          ok(d.every((x) => x > 0), `${rpm * sign} rpm, ${fps} fps: passo mínimo ${Math.min(...d)}`)
          const m = d.reduce((a, b) => a + b) / d.length
          ok(Math.max(...d) < 2 * m && Math.min(...d) > 0.4 * m, `${rpm * sign} rpm, ${fps} fps, ritmo ${pace}: ${Math.min(...d).toFixed(2)}–${Math.max(...d).toFixed(2)}°`)
          if (rpm >= 1000 && pace === 1) ok(Math.max(...d) <= MAX_FRAME_DEG + 1e-6, `passo de ${Math.max(...d)}°`)
        }
})

test('motores: a velocidade mostrada abaixo do limite é a verdadeira; engrenagens mantêm a razão', () => {
  const mean = (d) => d.reduce((a, b) => a + b) / d.length
  near(mean(watch({ dps: 600 })) * 60, 600, 12, 'graus/s')
  near(mean(watch({ dps: 2400, vmax: 4800 })) / mean(watch({ dps: 4800, vmax: 4800 })), 0.5, 0.01, 'razão')
})

test('motores: em pausa pára, e ao parar o motor não anda para trás', () => {
  const P = createPace()
  for (let i = 0; i < 5; i++) P.snapshot(i / 30, i / 30)
  near(P.value, 1, 0.05, 'ritmo')
  P.snapshot(6 / 30, 4 / 30)
  ok(P.value === 0, 'pausa')
})

test('motores de passo: desliza entre fotografias e não passa da posição final', () => {
  const g = createGlide()
  let key = 0
  let target = 0
  let last = 0
  for (let k = 0; k < 240; k++) {
    if (k % 2 === 0 && k < 120) (key++, (target += 12))
    const a = g(k / 60, key, target % 360)
    ok(a >= last - 1e-9, 'andou para trás')
    last = a
  }
  near(last, target, 0.01, 'posição final')
})

// veio na física (Rapier): hélice de 10 g num motor a `rpm`; devolve a velocidade em cada subpasso
await RAPIER.init()
function rig(rpm, { locked = false } = {}) {
  const h = 1 / 240
  const w = new RAPIER.World({ x: 0, y: 0, z: 0 })
  w.timestep = h
  const base = w.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setAdditionalMassProperties(0.01, { x: 0, y: 0, z: 0 }, { x: 0.1, y: 0.1, z: 0.1 }, { x: 0, y: 0, z: 0, w: 1 }))
  const j = w.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), base, b, true)
  j.configureMotorModel(RAPIER.MotorModel.ForceBased)
  if (locked) b.lockRotations(true, true)
  const k = 2000
  const d = 2 * Math.sqrt(k * 0.1)
  const om = (rpm * 2 * Math.PI) / 60
  let dr = null
  const out = []
  const errs = []
  for (let n = 0; n < 960; n++) {
    const q = b.rotation()
    dr = driveStep(dr, 2 * Math.atan2(q.y, q.w), om, rpm <= 250 ? om * Math.floor(n / 4) * 4 * h : null, h)
    errs.push(dr.err)
    j.configureMotor(2 * Math.atan2(q.y, q.w) + dr.err, om, k, d)
    w.step()
    if (n > 480) out.push(b.angvel().y)
  }
  return { out, errs }
}
test('física: o veio roda sempre no mesmo sentido e à velocidade pedida', () => {
  for (const rpm of [30, 100, 250, -250]) {
    const { out } = rig(rpm)
    const om = (rpm * 2 * Math.PI) / 60
    ok(out.every((v) => v * Math.sign(om) > 0.6 * Math.abs(om)), `${rpm} rpm: ${Math.min(...out).toFixed(2)} … ${Math.max(...out).toFixed(2)} rad/s`)
    near(out.reduce((a, b) => a + b) / out.length, om, Math.abs(om) * 0.1, `${rpm} rpm (média)`)
  }
})
test('física: com o veio bloqueado o binário não troca de sentido', () => {
  const { errs } = rig(250, { locked: true })
  ok(errs.every((e) => e > 0), 'inverteu')
})

// inércia da hélice no veio: J = m·R²/3 → τ = J·R/KE² (motor redondo + hélice de 8 cm: τ ≈ 0,8 s; sem hélice 0,03 s)
test('motor com hélice: ganha e perde rotação com a inércia da hélice, não num instante', async () => {
  const run = async (extra) => {
    const b = await bench({
      parts: [part('uno', 'arduino'), part('bat', 'bateriaLipo2s'), part('m', 'motorRedondoEnc', { ratio: 1 }, { pos: [0, 20, 40] }), ...extra],
      wires: [wire('bat.+', 'm.M+'), wire('bat.-', 'm.M-')],
    })
    let t = 0
    while (t < 5 && Math.abs(b.live.m?.rpm || 0) < 2500) (b.advance(0.02), (t += 0.02))
    b.advance(6)
    return { t, rpm: b.live.m.rpm }
  }
  const solo = await run([])
  const fan = await run([part('h', 'heliceMesa', { blades: 3, diameter: 8, pitch: 28 }, { parent: { id: 'm', mount: 'shaft' } })])
  ok(solo.t < 0.1 && fan.t > 0.12 && fan.t > 5 * solo.t && fan.t < 1.5, `até 2500 rpm: ${solo.t.toFixed(2)} s sem hélice, ${fan.t.toFixed(2)} s com hélice`)
  ok(fan.rpm < solo.rpm, `rpm final ${fan.rpm} < ${solo.rpm}`)
})
