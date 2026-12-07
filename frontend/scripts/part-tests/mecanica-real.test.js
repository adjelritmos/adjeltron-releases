// Mecanismos contra as relações reais (src/engine/sim/mech.js): engrenagens, roda intermédia,
// engrenagem dupla, sem-fim (redução e autobloqueio), cremalheira, fuso T8, polias GT2 com
// correia, polias de elástico, mesa giratória, rodas mecanum/omni e amortecedor.
// A transmissão ensaia-se diretamente com createMechanics: um NEMA 17 (rotor ativo) com o ângulo
// do veio imposto em live.<id>.mountAngle e mancais (rotores passivos) onde ficam as peças movidas.
import { test, ok, near, part, DEFS } from '../part-bench.js'
import { createMechanics } from '../../src/engine/sim/mech.js'
import { worldMatrices, mountMatrix, THREE } from '../../src/engine/sim/kinematics.js'
import { pulleyR, GT2 } from '../../../shared/parts/_mech.js'
import { beltLength2 } from '../../../shared/parts/_belt.js'
import { PRESETS } from '../../src/engine/sim/examples/index.js'

const D2R = Math.PI / 180
const NEMA_Y = 6.3 // veio do NEMA 17 (vertical) acima da base do motor

// posição mundo de um ponto de fixação
const mountAt = (parts, id, mid) => {
  const W = worldMatrices(parts)
  const p = parts.find((q) => q.id === id)
  return new THREE.Vector3().applyMatrix4(W.get(id).clone().multiply(mountMatrix(p, mid)))
}
// mancal com o veio na vertical (+y) e o ponto "shaft" em `at` = [x, y, z]
const vMancal = (id, at) => {
  const probe = part(id, 'pillowBlock', {}, { rot: [-90, 0, 0] })
  const o = mountAt([probe], id, 'shaft')
  return { ...probe, pos: [at[0] - o.x, at[1] - o.y, at[2] - o.z] }
}
// mancal deitado (veio segundo +z) com o ponto "shaft" em `at`
const hMancal = (id, at) => {
  const probe = part(id, 'pillowBlock')
  const o = mountAt([probe], id, 'shaft')
  return { ...probe, pos: [at[0] - o.x, at[1] - o.y, at[2] - o.z] }
}
const on = (id, type, config, parentId, mount) => part(id, type, config, { parent: { id: parentId, mount } })

// monta a transmissão; turn(graus) roda o veio do motor e devolve o live
function rig(parts, motor = 'm') {
  const live = {}
  const logs = []
  const M = createMechanics({ parts, live, servoAngle: () => undefined, log: (t) => logs.push(t) })
  return {
    live,
    logs,
    M,
    turn(deg, vel = 360) {
      live[motor] = { ...(live[motor] || {}), mountAngle: 90 + deg, mountVel: vel }
      M.step(0.001)
      return live
    },
  }
}
// ângulo (graus) de um rotor passivo em relação à montagem
const ang = (live, id) => (live[id]?.mountAngle ?? 90) - 90

// ---------------- engrenagens retas ----------------
test('engrenagens 20 → 40: metade da velocidade e sentido contrário (ω2 = −ω1·z1/z2)', () => {
  const r = rig([part('m', 'nema17'), on('g1', 'spurGear', { teeth: 20 }, 'm', 'shaft'), vMancal('pb', [3, NEMA_Y, 0]), on('g2', 'spurGear', { teeth: 40 }, 'pb', 'shaft')])
  const L = r.turn(90, 360)
  near(ang(L, 'pb'), -45, 1e-3, 'ângulo da movida')
  near(L.pb.mountVel, -180, 0.01, 'velocidade da movida (graus/s)')
})

test('roda intermédia (20 → 30 → 40): não muda a relação, só repõe o sentido (+z1/z3)', () => {
  // 20 (r 10 mm) no motor; 30 (r 15) a 25 mm; 40 (r 20) a 35 mm da intermédia, longe do pinhão
  const r = rig([
    part('m', 'nema17'), on('g1', 'spurGear', { teeth: 20 }, 'm', 'shaft'),
    vMancal('pi', [2.5, NEMA_Y, 0]), on('gi', 'spurGear', { teeth: 30 }, 'pi', 'shaft'),
    vMancal('pf', [2.5, NEMA_Y, 3.5]), on('gf', 'spurGear', { teeth: 40 }, 'pf', 'shaft'),
  ])
  const L = r.turn(120)
  near(ang(L, 'pi'), -120 * (20 / 30), 1e-3, 'intermédia: −z1/z2')
  near(ang(L, 'pf'), 120 * (20 / 40), 1e-3, 'final: +z1/z3 (a intermédia não conta)')
})

test('engrenagem dupla 40/10 em cadeia: 10 → 40|10 → 40 = (10/40)² = 1/16, mesmo sentido', () => {
  // a roda grande da dupla (y 0–0,5 cm) engrena no pinhão do motor; o pinhão dela (y 0,5–1,2)
  // engrena na final, 5,5 mm mais acima (plano do pinhão da dupla)
  const ax = [2.5, NEMA_Y, 0]
  const r = rig([
    part('m', 'nema17'), on('p', 'spurGear', { teeth: 10 }, 'm', 'shaft'),
    vMancal('pd', ax), on('dupla', 'compoundGear', { big: 40, small: 10 }, 'pd', 'shaft'),
    vMancal('pf', [ax[0] + 1.25, NEMA_Y + 0.55, 2.165]), on('gf', 'spurGear', { teeth: 40 }, 'pf', 'shaft'),
  ])
  const L = r.turn(16 * 22.5)
  near(ang(L, 'pd'), -16 * 22.5 * (10 / 40), 1e-3, 'dupla: −1/4')
  near(ang(L, 'pf'), 22.5, 1e-3, 'final: +1/16')
  // binário (real): ×16 menos o rendimento de 2 pares (~0,95² ≈ 0,9) — a simulação é só cinemática
})

test('acoplador de veios: a engrenagem presa na ponta roda com o veio do motor', () => {
  const r = rig([
    part('m', 'nema17'), on('ac', 'shaftCoupler', {}, 'm', 'shaft'), on('g1', 'spurGear', { teeth: 20 }, 'ac', 'out'),
    vMancal('pb', [3, NEMA_Y + 2.5, 0]), on('g2', 'spurGear', { teeth: 40 }, 'pb', 'shaft'),
  ])
  near(ang(r.turn(60), 'pb'), -30, 1e-3, 'transmite através do acoplador')
})

test('mesa giratória: pinhão de 12 na coroa de 96 → 8:1, sentido contrário', () => {
  // coroa: z 96, plano a 0,4–1,0 cm da base; pinhão a 48 + 6 mm do centro, à mesma altura
  const r = rig([part('tt', 'turntable'), part('m', 'nema17', {}, { pos: [5.4, 0.7 - NEMA_Y - 0.3, 0] }), on('p', 'spurGear', { teeth: 12 }, 'm', 'shaft')])
  near(ang(r.turn(360), 'tt'), -45, 1e-3, '1 volta do motor = 1/8 de volta da mesa')
})

// ---------------- sem-fim ----------------
// sem-fim no veio vertical do NEMA (centro da rosca 13 mm acima do veio); coroa de 30 num mancal
// deitado, com o centro a 5 + 15 mm do eixo do sem-fim
const wormRig = () =>
  rig([part('m', 'nema17'), on('w', 'wormGear', {}, 'm', 'shaft'), hMancal('pb', [2.0, NEMA_Y + 1.3, -0.3]), on('cw', 'wormWheel', { teeth: 30 }, 'pb', 'shaft')])

test('sem-fim + coroa de 30: 30 voltas do motor = 1 volta da coroa (redução = dentes / entradas)', () => {
  const r = wormRig()
  ok(r.logs.some((t) => /sem-fim/.test(t)), 'ligação sem-fim detetada: ' + r.logs.join(' | '))
  const a = ang(r.turn(360 * 3), 'pb')
  near(Math.abs(a), 36, 1e-3, '3 voltas → 36°')
  const b = ang(r.turn(-360 * 3), 'pb')
  near(b, -a, 1e-3, 'ao contrário, a coroa inverte')
  near(Math.abs(r.live.pb.mountVel), 12, 0.01, '360 graus/s no sem-fim → 12 graus/s na coroa')
})

test('sem-fim autobloqueante: a coroa movida pelo motor NÃO faz rodar o sem-fim', () => {
  // coroa no NEMA (vertical); sem-fim num mancal deitado (eixo +z), à distância certa
  const r = rig([part('m', 'nema17'), on('cw', 'wormWheel', { teeth: 30 }, 'm', 'shaft'), hMancal('pw', [2.0, NEMA_Y + 0.3, -1.3]), on('w', 'wormGear', {}, 'pw', 'shaft')])
  r.turn(90)
  ok(r.live.pw?.mountAngle == null, `o sem-fim rodou: ${JSON.stringify(r.live.pw)}`)
  ok(r.logs.some((t) => /autobloqueante/.test(t)), 'aviso: no real o motor encravava')
})

test('binário pela transmissão: 20 → 40 dobra o binário (× 95 %); sem-fim de 30 × 30 (× 40 %)', () => {
  // o eixo movido não tem o binário do mancal (30 kg·cm): tem o do motor ÷ |razão| × rendimento
  const tq = DEFS.nema17.mounts.shaft.torque
  const g = rig([part('m', 'nema17'), on('g1', 'spurGear', { teeth: 20 }, 'm', 'shaft'), vMancal('pb', [3, NEMA_Y, 0]), on('g2', 'spurGear', { teeth: 40 }, 'pb', 'shaft')])
  g.turn(90)
  near(g.live.pb.mountTq, tq * 2 * 0.95, 1e-3, 'binário na engrenagem de 40 (kg·cm)')
  const w = wormRig()
  w.turn(360)
  near(w.live.pb.mountTq, tq * 30 * 0.4, 1e-3, 'binário na coroa do sem-fim (kg·cm)')
})

// ---------------- cremalheira ----------------
test('cremalheira: cada volta do pinhão de 20 anda π·m·z = 62,8 mm', () => {
  // NEMA deitado (veio segundo +z) a 10 cm; pinhão com o centro r = 10 mm acima da linha primitiva
  const parts = [part('m', 'nema17', {}, { pos: [0, 10, 0], rot: [90, 0, 0] }), on('p', 'spurGear', { teeth: 20 }, 'm', 'shaft'), part('rk', 'gearRack', { length: 20 }, { pos: [0, 10 - 1 - 1.4, NEMA_Y + 0.3] })]
  const r = rig(parts)
  const x1 = r.turn(360).rk?.slide?.bar
  near(Math.abs(x1), (Math.PI * 1 * 20) / 10, 0.002, 'cm por volta')
  near(r.turn(90).rk.slide.bar, x1 / 4, 0.002, '¼ de volta → ¼ do avanço')
})

// ---------------- fuso T8 ----------------
for (const [lead, nome] of [[0.8, 'T8×8 (4 entradas, passo 2 mm, avanço 8 mm)'], [0.2, 'T8×2']])
  test(`fuso ${nome}: 1 volta = ${lead * 10} mm; 200 passos/volta → ${200 / (lead * 10)} passos/mm`, () => {
    const r = rig([part('ls', 'leadScrew', { length: 30, lead }), on('m', 'nema17', {}, 'ls', 'motor')])
    const x = r.turn(360).ls?.slide?.carriage
    near(Math.abs(x), lead, 1e-4, 'avanço por volta (cm)')
    near(Math.abs(r.turn(1.8).ls.slide.carriage) * 10, lead * 10 / 200, 1e-3, 'mm por passo inteiro')
  })

test('fuso: o carro pára no fim do curso (e avisa)', () => {
  const r = rig([part('ls', 'leadScrew', { length: 30, lead: 0.8 }), on('m', 'nema17', {}, 'ls', 'motor')])
  const x = r.turn(360 * 20).ls.slide.carriage // 16 cm pedidos; curso ±9 cm
  near(Math.abs(x), 9, 1e-3, 'limitado ao curso')
  ok(r.logs.some((t) => /fim do curso/.test(t)), 'aviso de fim de curso')
})

// ---------------- polias GT2 e correias ----------------
test('GT2: passo 2 mm → perímetro primitivo = dentes × 2 mm (20 dentes: 40 mm por volta)', () => {
  for (const z of [16, 20, 40, 60]) {
    near(2 * Math.PI * pulleyR(z), z * GT2, 1e-9, `${z} dentes`)
    near(DEFS.gt2Pulley.pulley({ teeth: z }).r, pulleyR(z), 1e-9, `raio da definição (${z})`)
  }
  // correia fechada em 2 polias iguais: L = 2·C + π·d
  near(beltLength2(pulleyR(20), pulleyR(20), 10), 20 + 20 * GT2, 1e-9, 'comprimento da correia')
})

const gt2Rig = (extra = [], pulleys = ['a', 'b']) =>
  rig([
    part('m', 'nema17'), on('a', 'gt2Pulley', { teeth: 20, belt: '-' }, 'm', 'shaft'),
    vMancal('pb', [8, NEMA_Y, 0]), on('b', 'gt2Pulley', { teeth: 60, belt: '-' }, 'pb', 'shaft'),
    ...extra,
    part('c', 'correiaGt2', { pulleys }),
  ])

test('correia GT2 20 → 60: mesmo sentido, 1/3 da velocidade (ω2 = +ω1·z1/z2)', () => {
  const r = gt2Rig()
  const L = r.turn(90, 360)
  near(ang(L, 'pb'), 30, 1e-3, 'ângulo')
  near(L.pb.mountVel, 120, 0.01, 'graus/s')
  // velocidade linear da correia = dentes × 2 mm × rot/s = 20 × 2 mm × 1 = 40 mm/s nas duas polias
  near(pulleyR(20) * 360 * D2R, pulleyR(60) * L.pb.mountVel * D2R, 1e-9, 'a correia anda o mesmo nas duas polias')
})

test('correias por letra (projetos antigos): mesma relação', () => {
  const r = rig([part('m', 'nema17'), on('a', 'gt2Pulley', { teeth: 20, belt: 'A' }, 'm', 'shaft'), vMancal('pb', [8, NEMA_Y, 0]), on('b', 'gt2Pulley', { teeth: 40, belt: 'A' }, 'pb', 'shaft')])
  near(ang(r.turn(90), 'pb'), 45, 1e-3, '20 → 40')
})

test('polia por dentro da correia (fora do contorno) não toca na correia: não é movida', () => {
  // a 3.ª polia (16 dentes) fica no meio, entre as duas, sem tocar na correia esticada
  const r = gt2Rig([vMancal('pm', [4, NEMA_Y, 0]), on('i', 'gt2Pulley', { teeth: 16, belt: '-' }, 'pm', 'shaft')], ['a', 'b', 'i'])
  const L = r.turn(90)
  near(ang(L, 'pb'), 30, 1e-3, 'a de 60 continua movida')
  ok(L.pm?.mountAngle == null, `a polia de dentro rodou: ${JSON.stringify(L.pm)}`)
})

test('polia tensora no contorno (3 polias em triângulo): roda no mesmo sentido, pela relação dos dentes', () => {
  const r = gt2Rig([vMancal('pt', [4, NEMA_Y, 4]), on('t', 'gt2Pulley', { teeth: 16, belt: '-' }, 'pt', 'shaft')], ['a', 'b', 't'])
  const L = r.turn(80)
  near(ang(L, 'pt'), 80 * (20 / 16), 1e-3, 'tensora')
  near(ang(L, 'pb'), 80 * (20 / 60), 1e-3, 'movida')
})

test('elástico entre polias de plástico de 20 e 60 mm: mesmo sentido, relação dos raios no fundo da gola', () => {
  const r = rig([
    part('m', 'nema17'), on('a', 'poliaElastico', { diameter: 2 }, 'm', 'shaft'),
    vMancal('pb', [8, NEMA_Y, 0]), on('b', 'poliaElastico', { diameter: 6 }, 'pb', 'shaft'),
    part('e', 'elastico', { pulleys: ['a', 'b'] }),
  ])
  // raio da gola = Ø/2 − 1,8 mm: 8,2 / 28,2 mm (≈ 3,4× mais devagar, como diz a descrição)
  near(ang(r.turn(100), 'pb'), 100 * (0.82 / 2.82), 1e-3, 'relação')
})

// ---------------- rodas mecanum e omni (cinemática no chão) ----------------
// Cada roda só resiste ao escorregamento segundo o eixo do rolo de baixo (como em
// physics/traction.js): v_contacto·d = r·ω·(f·d), com f = eixo × cima. Resolve-se (mínimos
// quadrados) a velocidade do chassi (vx, vz, ωy) para um padrão de velocidades das rodas.
function groundKin(parts, wheelType) {
  const W = worldMatrices(parts)
  const UP = new THREE.Vector3(0, 1, 0)
  const ws = []
  for (const p of parts.filter((q) => q.type === wheelType)) {
    const [s] = DEFS[p.type].traction(p.config)
    const M = W.get(p.id)
    const c = new THREE.Vector3(...s.center).applyMatrix4(M)
    const a = new THREE.Vector3(...s.axis).transformDirection(M)
    const f = new THREE.Vector3().crossVectors(a, UP).normalize()
    const lat = a.clone().addScaledVector(UP, -a.dot(UP)).normalize()
    const rho = s.roller * D2R
    const d = lat.clone().multiplyScalar(Math.cos(rho)).addScaledVector(f, Math.sin(rho)).normalize()
    ws.push({ id: p.id, c, d, f, r: s.r })
  }
  const cx = ws.reduce((t, w) => t + w.c.x, 0) / ws.length
  const cz = ws.reduce((t, w) => t + w.c.z, 0) / ws.length
  // velocidade do contacto com o chassi a (vx, vz, w): (vx + w·dz, vz − w·dx); a roda a ω em torno
  // do seu eixo soma −r·ω·f no contacto → para não escorregar segundo d: v·d = r·ω·(f·d)
  const solve = (omega) => {
    const A = ws.map((w) => [w.d.x, w.d.z, w.d.x * (w.c.z - cz) - w.d.z * (w.c.x - cx)])
    const b = ws.map((w, i) => w.r * omega[i] * w.f.dot(w.d))
    const AtA = [0, 1, 2].map((i) => [0, 1, 2].map((j) => A.reduce((s, row) => s + row[i] * row[j], 0)))
    const Atb = [0, 1, 2].map((i) => A.reduce((s, row, k) => s + row[i] * b[k], 0))
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    const D = det(AtA)
    const x = [0, 1, 2].map((k) => det(AtA.map((row, i) => row.map((v, j) => (j === k ? Atb[i] : v)))) / D)
    const res = Math.max(...A.map((row, i) => Math.abs(row[0] * x[0] + row[1] * x[1] + row[2] * x[2] - b[i])))
    return { vx: x[0], vz: x[1], w: x[2], res }
  }
  return { ws, solve }
}

test('mecanum (exemplo robotMecanum): frente, lado e rodar sem escorregar — cinemática inversa real', () => {
  const { parts } = PRESETS.robotMecanum.build()
  const { ws, solve } = groundKin(parts, 'mecanumWheel')
  ok(ws.length === 4, '4 rodas')
  const by = Object.fromEntries(ws.map((w) => [w.id, w]))
  const r = by.rFE.r
  // "para a frente" de cada roda = o sentido de ω que empurra o chassi para +x (o contacto anda
  // −r·ω·f em relação ao centro, por isso o chassi anda +r·ω·f)
  const fwd = (id) => Math.sign(by[id].f.x)
  const pat = (k) => ['rFE', 'rFD', 'rTE', 'rTD'].map((id, i) => fwd(id) * k[i])
  const Om = 10 // rad/s
  // frente: as 4 rodas para a frente → vx = r·ω, sem andar de lado nem rodar
  const F = solve(pat([Om, Om, Om, Om]))
  ok(F.res < 1e-6, 'padrão consistente')
  near(F.vx, r * Om, 1e-6, 'frente: vx = r·ω')
  near(F.vz, 0, 1e-6, 'frente: vz')
  near(F.w, 0, 1e-6, 'frente: ω')
  // de lado: frente-esq. e trás-dir. num sentido, as outras duas no outro (rolos a 45°: |v| = r·ω)
  const S = solve(pat([Om, -Om, -Om, Om]))
  ok(S.res < 1e-6, 'lado: consistente (rolos em X)')
  near(S.vx, 0, 1e-6, 'lado: vx')
  near(Math.abs(S.vz), r * Om, 1e-6, 'lado: |vz| = r·ω')
  near(S.w, 0, 1e-6, 'lado: sem rodar')
  // rodar: esquerda para trás, direita para a frente
  const R = solve(pat([-Om, Om, -Om, Om]))
  near(R.vx, 0, 1e-6, 'rodar: vx')
  near(R.vz, 0, 1e-6, 'rodar: vz')
  ok(Math.abs(R.w) > 0.1, 'rodar: ω ≠ 0')
})

test('omni (exemplo robotKiwi, 3 rodas a 120°): holonómico — qualquer (vx, vz, ω) tem solução', () => {
  const key = Object.keys(PRESETS).find((k) => k === 'robotKiwi')
  const { parts } = PRESETS[key].build()
  const { ws, solve } = groundKin(parts, 'omniWheel')
  ok(ws.length === 3, `3 rodas (${ws.length})`)
  // omni: o rolo de baixo está no sentido de rolamento (roller 90°) → d = f
  for (const w of ws) near(Math.abs(w.d.dot(w.f)), 1, 1e-9, `${w.id}: resiste só no sentido de rolamento`)
  // 3 equações, 3 incógnitas: matriz invertível (rodas a 120°) → um padrão qualquer é exato
  const s = solve([3, -1, 2])
  ok(s.res < 1e-6, `resíduo ${s.res}`)
})

// ---------------- amortecedor ----------------
test('amortecedor: mola k (N/cm) e óleo c (N·s/cm) da configuração; curso de compressão ~30 %', () => {
  const d = DEFS.shockAbsorber
  const top = d.mounts.top
  const sp = top.spring({ k: 2, c: 0.05 })
  ok(sp.k === 2 && sp.c === 0.05, JSON.stringify(sp))
  const sl = top.slide({ length: 7 })
  near(sl.min, -2.1, 1e-9, 'compressão (cm)')
  ok(sl.max > 0 && sl.max < 1, 'pouca extensão')
  // por omissão, 100 g em cima abatem m·g/k = 0,98 N / 1,5 N/cm ≈ 6,5 mm (dentro do curso) e
  // o amortecimento c = 0,03 N·s/cm dá ζ = c / (2·√(k·m)) ≈ 0,12 (sub-amortecido, como um RC)
  const k = d.config.k * 100 // N/m
  const c = d.config.c * 100 // N·s/m
  const sag = (0.1 * 9.81) / k
  ok(sag * 100 < -sl.min, `abatimento ${(sag * 1000).toFixed(1)} mm`)
  const zeta = c / (2 * Math.sqrt(k * 0.1))
  ok(zeta > 0.05 && zeta < 1, `ζ = ${zeta.toFixed(2)}`)
})
