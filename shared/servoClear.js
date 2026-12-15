// Peças arrastadas por um servo a bater noutras peças. Num servo real o braço (e tudo o que lá
// está montado) para quando bate num obstáculo: o servo encrava e puxa a corrente de bloqueio.
//   createServoClear(parts, worldMatrices) → { check(servoId, angle, angles) }
//     check devolve null (livre) ou { id, other, pen } — a primeira peça que bate e em quê;
//   - peças que se movem: as montadas num mount servo: true do servo e as que estão nelas;
//   - obstáculos: as outras peças (das árvores que andam, como os carros, só as do mesmo), com os colisores
//     (partBoxes, caixas OBB; bolas como caixas); o próprio servo conta (o braço bate no corpo);
//   - pares que já se sobrepõem na pose de construção (braço encaixado no servo, peça apoiada
//     noutra…) são ignorados: só conta um choque novo, provocado pelo movimento; também as faces
//     da junta encostadas (peça do braço contra o servo ou o seu suporte) e as peças de kits de
//     robô (cat 'robot') entre si e com os servos.
// Matemática pura sobre matrizes coluna a coluna (.elements, como THREE.Matrix4).
import { DEFS, mountsOf, partBoxes } from './components.js'

export const SERVO_TOL = 0.25 // cm: sobreposição tolerada (os colisores são caixas aproximadas: um roçar não encrava)

// cilindro (b.cyl = eixo): octógono inscrito = INTERSEÇÃO de duas caixas a 0° e a 45° em torno do
// eixo com meia largura r·cos(22,5°) (a penetração é a menor das duas, ver penC) — a caixa
// envolvente [2r, h, 2r] tinha os cantos 0,41·r fora do disco e acusava choques que não existem
// (pé redondo a rodar junto de um bloco)
const OCT = Math.cos(Math.PI / 8)
const S45 = Math.SQRT1_2
const ROT45 = {
  x: [[1, 0, 0], [0, S45, S45], [0, -S45, S45]],
  y: [[S45, 0, -S45], [0, 1, 0], [S45, 0, S45]],
  z: [[S45, S45, 0], [-S45, S45, 0], [0, 0, 1]],
}
const boxesOf = (p) => {
  try {
    return partBoxes(p)
      .filter((b) => b.size || b.radius)
      .flatMap((b) => {
        const pos = b.pos || [0, 0, 0]
        if (!b.cyl || !b.size) return [{ pos, h: b.size ? b.size.map((v) => v / 2) : [b.radius, b.radius, b.radius] }]
        const k = { x: 0, y: 1, z: 2 }[b.cyl] ?? 1
        const h = b.size.map((v, i) => (i === k ? v / 2 : (v / 2) * OCT))
        return [{ pos, h, alt: ROT45[b.cyl] || ROT45.y }]
      })
  } catch {
    return []
  }
}

function obb(e, b) {
  const [x, y, z] = b.pos
  const c = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]
  let ax = [0, 4, 8].map((k) => {
    const v = [e[k], e[k + 1], e[k + 2]]
    const l = Math.hypot(...v) || 1
    return [v[0] / l, v[1] / l, v[2] / l]
  })
  // caixa rodada no referencial da peça (b.rot: eixos locais da caixa, em linhas)
  if (b.rot) ax = b.rot.map((r) => [0, 1, 2].map((i) => r[0] * ax[0][i] + r[1] * ax[1][i] + r[2] * ax[2][i]))
  const o = { c, ax, h: b.h, r: Math.hypot(...b.h) }
  // cilindro: a 2.ª caixa do octógono (a 45°)
  if (b.alt) o.alt = obb(e, { pos: b.pos, h: b.h, rot: b.alt })
  return o
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
// penetração mínima (SAT) entre duas caixas orientadas; ≤ 0 = separadas
// com cilindros (octógono = interseção das duas caixas): a menor das penetrações
function penC(A, B) {
  let m = pen(A, B)
  if (A.alt && m > 0) m = Math.min(m, pen(A.alt, B))
  if (B.alt && m > 0) m = Math.min(m, pen(A, B.alt))
  if (A.alt && B.alt && m > 0) m = Math.min(m, pen(A.alt, B.alt))
  return m
}
function pen(A, B) {
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]]
  if (Math.hypot(...d) > A.r + B.r) return -1
  const axes = [...A.ax, ...B.ax]
  for (const a of A.ax)
    for (const b of B.ax) {
      const x = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
      const l = Math.hypot(...x)
      if (l > 1e-4) axes.push([x[0] / l, x[1] / l, x[2] / l])
    }
  let min = Infinity
  for (const L of axes) {
    const ra = A.ax.reduce((s, v, k) => s + Math.abs(dot(v, L)) * A.h[k], 0)
    const rb = B.ax.reduce((s, v, k) => s + Math.abs(dot(v, L)) * B.h[k], 0)
    min = Math.min(min, ra + rb - Math.abs(dot(d, L)))
    if (min <= 0) return min
  }
  return min
}

export function createServoClear(parts, worldMatrices) {
  const byId = new Map(parts.map((p) => [p.id, p]))
  const kids = new Map()
  for (const p of parts) if (p.parent && byId.has(p.parent.id)) (kids.get(p.parent.id) || kids.set(p.parent.id, []).get(p.parent.id)).push(p)
  const rootOf = (p) => {
    for (let i = 0; p.parent && byId.has(p.parent.id) && i < 100; i++) p = byId.get(p.parent.id)
    return p.id
  }
  const below = (id, out) => {
    for (const k of kids.get(id) || []) {
      out.add(k.id)
      below(k.id, out)
    }
    return out
  }
  const boxes = new Map(parts.map((p) => [p.id, boxesOf(p)]))
  // corpo de cada servo sem o braço (horn): as caixas à altura do braço rodam com ele, não são obstáculo
  for (const p of parts) {
    const hy = DEFS[p.type]?.servo && mountsOf(p).horn?.pos?.[1]
    if (hy != null) boxes.set(`${p.id}#corpo`, boxes.get(p.id).filter((b) => b.pos[1] - b.h[1] < hy - 0.12))
  }
  const world = (W, key) => (boxes.get(key) || []).map((b) => obb(W.get(key.split('#')[0]).elements, b))
  const pairPen = (W, a, b, cache) => {
    const A = cache.get(a) || cache.set(a, world(W, a)).get(a)
    const B = cache.get(b) || cache.set(b, world(W, b)).get(b)
    let m = -Infinity
    for (const x of A) for (const y of B) m = Math.max(m, penC(x, y))
    return m
  }
  // por servo: o que se move e com o que pode bater
  const sets = new Map()
  let W0 = null
  for (const sv of parts) {
    const d = DEFS[sv.type]
    if (!d?.servo || d.grab || d.jaws) continue
    const ms = mountsOf(sv)
    const moving = new Set()
    for (const k of kids.get(sv.id) || [])
      if (ms[k.parent.mount]?.servo) {
        moving.add(k.id)
        below(k.id, moving)
      }
    const mv = [...moving].filter((id) => boxes.get(id)?.length)
    if (!mv.length) continue
    // árvores diferentes só se cruzam se nenhuma andar (um carro sai do sítio da construção)
    const root = rootOf(sv)
    const goes = (id) => !!(DEFS[byId.get(id).type]?.vehicle || DEFS[byId.get(id).type]?.car)
    const near = (p) => {
      const r = rootOf(p)
      return r === root || (!goes(r) && !goes(root))
    }
    const obst = parts.filter((p) => !moving.has(p.id) && boxes.get(p.id)?.length && !DEFS[p.type]?.breadboard && near(p)).map((p) => (p.id === sv.id && boxes.has(`${p.id}#corpo`) ? `${p.id}#corpo` : p.id))
    // pares já sobrepostos na construção: não contam
    W0 ||= worldMatrices(parts)
    const c0 = new Map()
    const pairs = []
    // (encostados na construção: só conta se entrarem mais do que já estavam)
    // não contam: faces da junta encostadas na construção (a peça no braço e o servo ou a peça
    // que o segura: no real deslizam uma sobre a outra) e as peças de um kit de robô entre si e com
    // os servos (modelo oficial com folgas próprias; aqui são caixas grosseiras)
    const kit = (id) => DEFS[byId.get(id).type]?.cat === 'robot'
    const servoBody = (id) => !!DEFS[byId.get(id).type]?.servo
    for (const a of mv)
      for (const b of obst) {
        const bid = b.split('#')[0]
        if (kit(a) && (kit(bid) || servoBody(bid))) continue
        if (kit(bid) && servoBody(a)) continue
        const p0 = pairPen(W0, a, b, c0)
        if (p0 > SERVO_TOL) continue
        if (p0 > -0.05 && (bid === sv.id || bid === sv.parent?.id)) continue
        pairs.push([a, b, Math.max(0, p0) + SERVO_TOL])
      }
    if (pairs.length) sets.set(sv.id, pairs)
  }
  return {
    has: (id) => sets.has(id),
    // angle: ângulo pedido para o servo; angles(id): ângulo atual dos outros servos
    check(id, angle, angles) {
      const pairs = sets.get(id)
      if (!pairs) return null
      const W = worldMatrices(parts, { servo: (p) => (p.id === id ? angle : angles(p.id) ?? 90) })
      const cache = new Map()
      for (const [a, b, lim] of pairs) {
        const m = pairPen(W, a, b, cache)
        if (m > lim) return { id: a, other: b.split('#')[0], pen: m }
      }
      return null
    },
  }
}
