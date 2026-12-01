// Modo de física de cada montagem (peça-raiz + tudo o que está preso nela), usado pelo motor
// de física do browser (frontend/src/components/three/physics) e pelo backend (engine.setWorld).
//
//   dynamic   livre: o conjunto inteiro cai, tomba, choca e é movido pelos servos (robôs com
//             patas, drone, peças soltas). A pose real volta ao backend.
//   anchored  fixa à mesa: a peça-raiz não se mexe (aparafusada), mas cada junta de servo é
//             um motor com binário limitado e a gravidade puxa os elos — um braço com servos
//             fracos descai, uma carga pesada faz o servo ceder. Os ângulos reais voltam ao
//             backend (a garra segue a pose real).
//   static    sem física: as peças seguem a cinemática ideal (só servem de obstáculo).
//
// part.physics guarda a escolha do utilizador ('auto' ou ausente = automática).
import { m } from './i18n.js'
import { DEFS, mountsOf } from './components.js'

// peça pousada numa superfície virada para cima (esfera em cima de uma placa/rampa): na física é
// um corpo próprio (rola, cai), com o seu modo de física, em vez de soldada ao pai
export function restsOnSurface(part, parts) {
  const d = DEFS[part?.type]
  if (!d?.rests || !part.parent) return false
  if (!(typeof d.rests === 'function' ? d.rests(part.config || {}) : d.rests)) return false
  const par = parts.find((q) => q.id === part.parent.id)
  const mt = par && mountsOf(par)[part.parent.mount]
  return !!mt?.plane && !mt.servo && !mt.slide && !(mt.rot || []).some((v) => Math.abs(v) > 1e-6)
}
// peça que manda na física desta (a raiz da montagem, ou ela própria se estiver pousada)
export function physicsRootOf(part, parts) {
  let p = part
  for (let n = 0; n < 64 && p?.parent && !restsOnSurface(p, parts); n++) {
    const par = parts.find((q) => q.id === p.parent.id)
    if (!par) break
    p = par
  }
  return p
}

export const PHYSICS_MODES = [
  ['auto', 'Automática'],
  ['dynamic', 'Livre: cai, tomba e choca'],
  ['anchored', 'Fixa à mesa: juntas com gravidade'],
  ['static', 'Sem física (movimento ideal)'],
]

// a montagem tem juntas (mount com servo, rotor livre ou carro que desliza)?
export function isArticulated(root, parts) {
  const kids = new Map()
  for (const p of parts) if (p.parent) (kids.get(p.parent.id) || kids.set(p.parent.id, []).get(p.parent.id)).push(p)
  const seen = new Set()
  const visit = (p) => {
    if (seen.has(p.id)) return false
    seen.add(p.id)
    const ms = mountsOf(p) || {}
    for (const k of kids.get(p.id) || []) {
      const mt = ms[k.parent.mount]
      if (mt?.servo || mt?.slide) return true
      if (visit(k)) return true
    }
    return false
  }
  return visit(root)
}

// a montagem (raiz + o que está preso nela) tem alguma caixa de colisão? (sem nenhuma, um corpo
// livre atravessaria a mesa e cairia para sempre: veios, correias, hélices soltas…)
export function hasColliders(root, parts) {
  const kids = new Map()
  for (const p of parts) if (p.parent) (kids.get(p.parent.id) || kids.set(p.parent.id, []).get(p.parent.id)).push(p)
  const stack = [root]
  const seen = new Set()
  while (stack.length) {
    const p = stack.pop()
    if (seen.has(p.id)) continue
    seen.add(p.id)
    if (DEFS[p.type] && DEFS[p.type].collider !== false) return true
    stack.push(...(kids.get(p.id) || []))
  }
  return false
}

// modo automático: como no mundo real, tudo cai, tomba e choca — placas, sensores, motores, peças
// de construção, robôs e montagens com servos (braços, pan-tilt, portas: o servo move a junta e a
// base pode deslizar ou tombar). Exceções: os veículos (cinemática das rodas, suave e exata; em
// "Livre" caem e tombam), pessoas e o carro que anda (controlador próprio) e peças sem nenhum
// colisor (cairiam para sempre). Fixar à mesa ou "sem física" escolhem-se no painel.
export function autoPhysics(root, parts) {
  const d = DEFS[root.type]
  if (!d || d.vehicle || d.car || d.walker) return 'static'
  if (d.physics === 'dynamic') return 'dynamic'
  return hasColliders(root, parts) ? 'dynamic' : 'static'
}

export function physicsModeOf(root, parts) {
  const d = DEFS[root?.type]
  if (!d) return 'static'
  const m = root.physics
  // veículos (chassi 2WD/4WD): por omissão a pose vem da cinemática das rodas — anda suave e exato
  // (com física livre a pose chegava do browser com 30–80 ms de atraso e o seguidor de linha
  // ziguezagueava, com o rasto a ir para a frente e para trás). Em "Livre" o chassi é um corpo
  // do Rapier como os outros: cai, tomba, choca e as rodas empurram o chão (physics/traction.js)
  if (d.vehicle) return m === 'dynamic' && hasColliders(root, parts) ? 'dynamic' : 'static'
  if (d.car || d.walker) return 'static' // (o carro que anda: posição do backend; pessoas: controlador próprio)
  if (m === 'dynamic' || m === 'static') return m
  if (m === 'anchored') return isArticulated(root, parts) ? 'anchored' : 'static'
  return autoPhysics(root, parts)
}

export const physicsLabel = (mode) => ({ dynamic: m('livre (cai)', 'free (falls)'), anchored: m('fixa à mesa, juntas com gravidade', 'fixed to the table, joints with gravity'), static: m('sem física', 'no physics') })[mode] || mode
