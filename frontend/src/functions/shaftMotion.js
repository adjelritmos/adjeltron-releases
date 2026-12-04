// Rotação contínua dos veios na vista 3D. O motor da simulação envia ~30 fotografias/s: copiar o
// ângulo recebido fazia o veio andar aos degraus e, a alta rotação (voltas inteiras entre duas
// imagens), parecer que saltava ou andava para trás. Aqui (tempos em segundos, ângulos em graus):
//   - com velocidade conhecida, o ângulo é integrado e puxado devagar para o verdadeiro, sem nunca
//     inverter o sentido;
//   - acima de MAX_DPS a velocidade MOSTRADA é limitada (as rpm reais continuam nos mostradores);
//   - sem velocidade (motores de passo…), desliza de uma fotografia para a seguinte.
export const MAX_DPS = 1500 // 250 rpm
export const MAX_FRAME_DEG = 24 // por imagem: menos de meia divisão de uma hélice de 7 pás
const wrap180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180

// ritmo da simulação (segundos simulados por segundo real), em média nas últimas fotografias;
// 0 em pausa
export function createPace() {
  const log = []
  let pace = 1
  return {
    snapshot(now, sim) {
      const last = log.at(-1)
      // nova simulação
      if (last && sim < last[1]) log.length = 0
      log.push([now, sim])
      if (log.length > 8) log.shift()
      if (last && sim === last[1]) {
        pace = 0
        log.splice(0, log.length - 1)
      } else if (log.length > 1) {
        const [t0, s0] = log[0]
        if (now - t0 > 0.02) pace = Math.min(2, (sim - s0) / (now - t0))
      }
      return pace
    },
    get value() {
      return pace
    },
  }
}

// velocidade mostrada de um veio a v graus/s; vmax = a do veio mais rápido ligado a ele
// (engrenagens e correias abrandam todas na mesma proporção)
export const shownSpeed = (v, vmax = 0) => v * Math.min(1, MAX_DPS / Math.max(1e-9, Math.abs(v), vmax))
// passo mostrado (graus) numa imagem de dt segundos
export function shownStep(v, dt, vmax = 0) {
  const top = Math.max(Math.abs(v), vmax)
  const s = shownSpeed(v, vmax) * Math.min(dt, 0.1)
  if (top <= MAX_DPS) return s
  const fast = MAX_DPS * Math.min(dt, 0.1) // passo do veio mais rápido do conjunto
  return fast > MAX_FRAME_DEG ? s * (MAX_FRAME_DEG / fast) : s
}

// veio com velocidade conhecida. target = ângulo verdadeiro agora; v = graus/s no ecrã
export function createSpin() {
  let ang = null
  let t = 0
  return (now, target, v, vmax = 0) => {
    if (ang == null) {
      ang = target
      t = now
      return ang
    }
    const dt = Math.max(0, now - t)
    t = now
    if (!dt) return ang
    const step = shownStep(v, dt, vmax)
    ang += step
    if (Math.max(Math.abs(v), vmax) > MAX_DPS) return ang
    let fix = wrap180(target - ang) * (1 - Math.exp(-6 * Math.min(dt, 0.1)))
    // a correção não pára nem inverte um veio que está a rodar
    if (Math.abs(v) > 5) fix = Math.max(-0.5 * Math.abs(step), Math.min(0.5 * Math.abs(step), fix))
    ang += fix
    return ang
  }
}

// veio sem velocidade conhecida: vai de uma fotografia à seguinte no tempo entre elas
export function createGlide() {
  let from = null
  let to = null
  let t0 = 0
  let span = 1 / 30
  let stamp = null
  const at = (now) => from + (to - from) * Math.min(1, (now - t0) / span)
  return (now, key, target) => {
    if (from == null) {
      from = to = target
      t0 = now
      stamp = key
    } else if (key !== stamp) {
      const cur = at(now)
      // (o ângulo recebido pode dar a volta nos 360°)
      to += wrap180(target - to)
      from = cur
      span = Math.max(0.02, Math.min(0.12, now - t0))
      t0 = now
      stamp = key
    }
    return at(now)
  }
}
