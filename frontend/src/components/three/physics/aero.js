// Aerodinâmica da física do browser: o vento das hélices nos corpos e a resistência do ar nas placas.
// UNIDADES do mundo: cm, kg, s (1 N = 100 kg·cm/s²). Só mexe em corpos dinâmicos.
//
// 1) JATO (geometria e velocidade em shared/wind.js). O disco do jato divide-se em 19 tubos de ar de
//    área igual que abrem com ele; cada um é um raio que procura a primeira superfície à frente. Com
//    w = velocidade do ar − velocidade desse ponto da superfície e n = normal da superfície, a pressão
//    empurra NA NORMAL (não no sentido do vento: é por isso que uma placa inclinada é desviada):
//        F = K · ρ · dA · |w| · (w · −n)      dA = área do tubo
//    Uma placa maior do que o jato desvia-o todo e recebe ρ·A·v² (K = 1); um corpo pequeno
//    mergulhado no jato deixa o ar passar à volta: placa Cd ≈ 1,2 → ½·ρ·1,2 = 0,6 (K = 0,6). Entre os
//    dois, conforme a parte do jato que ele tapa. Numa esfera ou cilindro a mesma soma dá Cd ≈ 0,6–0,8.
//    Quem foge do vento à velocidade do ar deixa de ser empurrado (w → 0).
//    O vento não atinge: a própria hélice, o que a segura (motor, braço, chassi — o impulso de
//    catálogo já conta com o suporte) nem os discos varridos por outras hélices. Tudo o resto leva
//    vento, mesmo na mesma montagem: uma vela presa ao carro que leva a ventoinha anula o impulso.
// 2) REAÇÃO nas peças com motor próprio (motor 130 com hélice, ventoinhas): T no sentido contrário ao
//    ar (3.ª lei de Newton). As outras hélices têm a reação em PhysicsWorld (def.thrust).
// 3) AR PARADO: placas finas e leves que se mexem são travadas por ½·ρ·Cd·A·v² (Cd = 1,2), em 4
//    pontos de cada face (trava também a rotação): uma folha plana no ar, um pêndulo de placa.
import * as THREE from 'three'
import { DEFS } from '@shared/components.js'
import { RHO, blows, ownMotor, windLocal, jetRadius, jetSpeedAt, JET_SPREAD } from '@shared/wind.js'

const NEWTON = 100 // kg·cm/s²
const CAST_EVERY = 4 // passos entre procuras de superfícies (60 Hz); as forças aplicam-se em todos
const V_MIN = 30 // cm/s: abaixo disto o jato já não empurra nada
const K_FREE = 0.6
const MAX_REACH = 600 // cm
const PLATE = 0.3 // m/s² que o ar parado trava a 1 m/s para contar como placa leve

// 19 tubos de área igual: 1 + 6 + 12 (fração do raio do jato)
export const TUBES = [[0, 0]]
for (const [n, r] of [[6, Math.sqrt(4 / 19)], [12, Math.sqrt(13 / 19)]]) for (let i = 0; i < n; i++) TUBES.push([r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)])

export function createAero({ world, R, parts, runs, colInfo, live, worldOf, stepDt }) {
  const byId = new Map(parts.map((p) => [p.id, p]))
  const bodyOfPart = new Map()
  // discos varridos (massless): não param o vento
  const swept = new Set()
  for (const run of runs)
    run.asm.segments.forEach((seg, i) => {
      const body = run.bodies[i]
      for (const p of seg.parts) if (body) bodyOfPart.set(p.id, body)
      // os colisores foram criados pela ordem de seg.colliders
      if (body) seg.colliders.forEach((c, k) => c.massless && k < body.numColliders() && swept.add(body.collider(k).handle))
    })
  const fans = parts
    .filter((p) => blows(p.type))
    .map((part, n) => {
      const skip = new Set([part.id])
      for (let q = byId.get(part.parent?.id), k = 0; q && k < 64; q = byId.get(q.parent?.id), k++) skip.add(q.id)
      return { part, skip, own: ownMotor(part.type), body: bodyOfPart.get(part.id), hits: [], phase: n % CAST_EVERY }
    })

  // faces das placas leves: { body, local, normal, area (m²) } — 4 pontos por face
  const plates = []
  for (const run of runs)
    run.asm.segments.forEach((seg, i) => {
      const body = run.bodies[i]
      if (!body?.isDynamic()) return
      const m = Math.max(1e-6, body.mass())
      for (const c of seg.colliders) {
        if (c.radius || c.cyl || c.massless || swept.has(c.handle)) continue
        const h = [c.half.x ?? c.half[0], c.half.y ?? c.half[1], c.half.z ?? c.half[2]]
        const k = h.indexOf(Math.min(...h))
        const [a, b] = [0, 1, 2].filter((x) => x !== k)
        const area = (4 * h[a] * h[b]) / 1e4
        if ((K_FREE * RHO * area) / m < PLATE || Math.min(h[a], h[b]) < 4 * h[k]) continue
        const axis = (j, v) => new THREE.Vector3().setComponent(j, v).applyQuaternion(c.quat)
        const n = axis(k, 1)
        const pts = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([u, v]) => c.pos.clone().add(axis(a, (u * h[a]) / 2)).add(axis(b, (v * h[b]) / 2)))
        plates.push({ body, n, pts, area: area / 4, m })
      }
    })

  const _o = new THREE.Vector3()
  const _d = new THREE.Vector3()
  const _u = new THREE.Vector3()
  const _w = new THREE.Vector3()
  const _p = new THREE.Vector3()
  const _r = new THREE.Vector3()
  const _n = new THREE.Vector3()
  const _v = new THREE.Vector3()
  const _q = new THREE.Quaternion()
  const rot = (b) => {
    const r = b.rotation()
    return _q.set(r.x, r.y, r.z, r.w)
  }
  // velocidade (cm/s) de um ponto do mundo de um corpo
  const velAt = (b, p, out) => {
    const c = b.worldCom()
    const l = b.linvel()
    const w = b.angvel()
    _r.set(p.x - c.x, p.y - c.y, p.z - c.z)
    return out.set(l.x + w.y * _r.z - w.z * _r.y, l.y + w.z * _r.x - w.x * _r.z, l.z + w.x * _r.y - w.y * _r.x)
  }
  // força F (N, em −n) num ponto, sem deixar o ar inverter num só passo a velocidade normal de um
  // corpo muito leve (semi-implícito; a massa efetiva na ponta de uma placa que roda é ~1/3)
  const push = (b, F, total, n, p, vn) => {
    const m = Math.max(1e-6, b.mass()) / 3
    const J = (F * NEWTON * stepDt) / (1 + (total * NEWTON * stepDt) / (m * Math.max(vn, 1)))
    b.applyImpulseAtPoint({ x: -n.x * J, y: -n.y * J, z: -n.z * J }, p, true)
  }

  const cast = (f, src) => {
    f.hits.length = 0
    _u.set(1, 0, 0)
    if (Math.abs(_u.dot(_d)) > 0.9) _u.set(0, 0, 1)
    _u.cross(_d).normalize()
    _w.crossVectors(_d, _u)
    const ok = (col) => {
      const info = colInfo.get(col.handle)
      return !swept.has(col.handle) && !(info && f.skip.has(info.partId))
    }
    const r0 = jetRadius(src.r, 0)
    // até onde o jato ainda tem V_MIN
    const reach = Math.min(MAX_REACH, Math.max(15, ((jetSpeedAt(src.N, src.r, 0) / V_MIN) * r0 - r0) / JET_SPREAD))
    const n = new Map() // tubos que cada corpo tapa
    for (const [a, b] of TUBES) {
      const s = { x: _o.x + (_u.x * a + _w.x * b) * r0, y: _o.y + (_u.y * a + _w.y * b) * r0, z: _o.z + (_u.z * a + _w.z * b) * r0 }
      // (não normalizado: t = distância ao longo do eixo)
      const dir = { x: _d.x + (_u.x * a + _w.x * b) * JET_SPREAD, y: _d.y + (_u.y * a + _w.y * b) * JET_SPREAD, z: _d.z + (_u.z * a + _w.z * b) * JET_SPREAD }
      const hit = world.castRayAndGetNormal(new R.Ray(s, dir), reach, true, undefined, undefined, undefined, undefined, ok)
      const body = hit?.collider.parent()
      if (!body?.isDynamic()) continue
      const x = hit.timeOfImpact ?? hit.toi ?? 0
      if (x < 1e-4) continue // a hélice já está dentro da peça
      _q.copy(rot(body)).invert()
      const t = body.translation()
      const local = new THREE.Vector3(s.x + dir.x * x - t.x, s.y + dir.y * x - t.y, s.z + dir.z * x - t.z).applyQuaternion(_q)
      const normal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z).applyQuaternion(_q)
      f.hits.push({ body, local, normal, x, air: new THREE.Vector3(dir.x, dir.y, dir.z).normalize(), F: 0 })
      n.set(body.handle, (n.get(body.handle) || 0) + 1)
    }
    for (const h of f.hits) h.K = K_FREE + (1 - K_FREE) * (n.get(h.body.handle) / TUBES.length)
  }

  let tick = 0
  const blown = new Set() // corpos com vento neste passo (não levam também o ar parado)
  return {
    fans,
    plates,
    step() {
      tick++
      blown.clear()
      for (const f of fans) {
        const src = windLocal(f.part, live(f.part.id))
        const M = src && worldOf(f.part.id)
        if (!M) {
          f.hits.length = 0
          continue
        }
        _d.set(...src.dir).transformDirection(M)
        _o.set(...src.pos).applyMatrix4(M)
        if (f.own && f.body?.isDynamic()) {
          const J = src.N * NEWTON * stepDt
          f.body.applyImpulseAtPoint({ x: -_d.x * J, y: -_d.y * J, z: -_d.z * J }, _o, true)
        }
        if ((tick + f.phase) % CAST_EVERY === 0) cast(f, src)
        // forças (N) com as velocidades deste passo; depois aplicam-se com o total de cada corpo
        const total = new Map()
        for (const h of f.hits) {
          if (!h.body.isValid()) continue
          const q = rot(h.body)
          const t = h.body.translation()
          h.p = (h.p || new THREE.Vector3()).copy(h.local).applyQuaternion(q).add(t)
          h.n = (h.n || new THREE.Vector3()).copy(h.normal).applyQuaternion(q)
          velAt(h.body, h.p, _v)
          const rel = _w.copy(h.air).multiplyScalar(jetSpeedAt(src.N, src.r, h.x)).sub(_v)
          const wn = -rel.dot(h.n)
          const dA = (Math.PI * (jetRadius(src.r, h.x) / 100) ** 2) / TUBES.length
          h.wn = wn
          h.F = wn > 0 ? (h.K * RHO * dA * rel.length() * wn) / 1e4 : 0
          total.set(h.body.handle, (total.get(h.body.handle) || 0) + h.F)
        }
        for (const h of f.hits) {
          if (!(h.F > 0) || !h.body.isValid()) continue
          blown.add(h.body.handle)
          push(h.body, h.F, total.get(h.body.handle), h.n, h.p, h.wn)
        }
      }
      for (const P of plates) {
        const b = P.body
        if (b.isSleeping() || blown.has(b.handle)) continue
        const l = b.linvel()
        const w = b.angvel()
        if (l.x * l.x + l.y * l.y + l.z * l.z + w.x * w.x + w.y * w.y + w.z * w.z < 25) continue
        const q = rot(b).clone()
        const t = b.translation()
        _n.copy(P.n).applyQuaternion(q)
        for (const pt of P.pts) {
          _p.copy(pt).applyQuaternion(q).add(t)
          velAt(b, _p, _v)
          const vn = _v.dot(_n)
          if (Math.abs(vn) < 5) continue
          const F = (K_FREE * RHO * P.area * _v.length() * Math.abs(vn)) / 1e4
          const s = Math.sign(vn)
          push(b, F, 4 * F, { x: _n.x * s, y: _n.y * s, z: _n.z * s }, { x: _p.x, y: _p.y, z: _p.z }, Math.abs(vn))
        }
      }
    },
  }
}
