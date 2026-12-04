// Estado "agora" das juntas mecânicas (veios, mancais, carros de fusos), lido a cada frame.
// O backend envia ~30 fotografias/s com live[id].mountAngle (graus, 90 = posição de montagem)
// e live[id].mountVel (graus/s); shaftMotion.js torna a rotação contínua entre fotografias.
// Deslizamentos: live[id].slide[mountId] (cm ao longo do eixo do mount).
import { DEFS } from '@shared/components.js'
import { mountSlide } from '@shared/parts/_mech.js'
import { simRef } from '../contexts/simRef.js'
import { createPace, createSpin, createGlide, shownStep } from './shaftMotion.js'

const D2R = Math.PI / 180
let engine = null
let lastLive = null
let stamp = 0
let pace = createPace()
let spins = new Map()
let glides = new Map()
const MAX_EXTRAP = 0.25 // s
const nowS = () => performance.now() / 1000

// deteta fotografias novas (ritmo da simulação) e simulações novas
function sync(now) {
  const e = simRef.engine
  if (e !== engine) {
    engine = e
    lastLive = null
    pace = createPace()
    spins = new Map()
    glides = new Map()
  }
  if (e && e.live !== lastLive) {
    lastLive = e.live
    stamp = now
    pace.snapshot(now, (e.timeMs || 0) / 1000)
  }
  return e && !e.halted ? pace.value : 0
}
const get = (map, key, make) => {
  let f = map.get(key)
  if (!f) map.set(key, (f = make()))
  return f
}

// segundos simulados por segundo real (0 em pausa)
export const simPace = () => sync(nowS())

// valor (graus) que chega nas fotografias sem velocidade, sem degraus
export function glideNow(key, value) {
  const now = nowS()
  sync(now)
  return get(glides, key, createGlide)(now, lastLive, value)
}

// ângulo "de servo" (graus, 90 = montagem) do(s) mount(s) com servo: true de uma peça
export function mountAngleNow(id) {
  const e = simRef.engine
  if (!e) return 90
  const s = e.servoOf?.get(id)
  if (s) return s.angle
  const L = e.live?.[id]
  if (!L || L.mountAngle == null) return 90
  if (L.mountVel == null) return glideNow(`${id}:mount`, L.mountAngle)
  const now = nowS()
  const k = sync(now)
  const v = L.mountVel * k
  return get(spins, id, createSpin)(now, L.mountAngle + v * Math.min(MAX_EXTRAP, now - stamp), v, (L.mountVmax || 0) * k)
}

// rotação (rad) em torno do y do mount: na física lê-se o grupo 3D movido pelo corpo rígido
export function mountRotNow(id, mountId) {
  const key = `${id}:${mountId}`
  if (simRef.physicsOwned.has(key)) {
    const g = simRef.mountObjects.get(key)
    if (g) {
      const q = g.quaternion
      return 2 * Math.atan2(q.y, q.w)
    }
  }
  return (mountAngleNow(id) - 90) * D2R
}

// deslocamento (cm) de um mount que desliza (carro do fuso, cremalheira, amortecedor);
// axis = eixo do deslizamento no referencial do mount (def.mounts[mountId].slide.axis)
export function slideNow(id, mountId, axis = [0, 1, 0]) {
  const key = `${id}:${mountId}`
  if (simRef.physicsOwned.has(key)) {
    const g = simRef.mountObjects.get(key)
    if (g) return g.position.x * axis[0] + g.position.y * axis[1] + g.position.z * axis[2]
  }
  return +simRef.engine?.live?.[id]?.slide?.[mountId] || 0
}

// eixo e limites de um mount deslizante de uma peça (para o MountGroup)
export function slideInfo(part, mountId) {
  const m = DEFS[part.type]?.mounts?.[mountId]
  return mountSlide(m, part.config || {})
}


// passo (rad) de uma hélice, disco… desenhado a rodar a `rpm` durante dt (velocidade visível limitada)
export const spinRad = (rpm, dt) => shownStep((rpm || 0) * 6 * simPace(), dt) * D2R

// ângulo (rad) de um veio desenhado a rodar por live.rpm / live.spin (+1 = horário visto do +y);
// sem simulação volta à posição de montagem
export function spinStep(angle, L, dt, running = true) {
  if (!running) return 0
  return (angle - (L?.spin || 1) * spinRad(L?.rpm, dt)) % (2 * Math.PI)
}
