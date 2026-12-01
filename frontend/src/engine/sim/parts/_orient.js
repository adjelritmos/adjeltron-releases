// Orientação e posição reais de uma peça no mundo (pose atual: juntas, veículos, física livre),
// para os sensores que dependem dela (acelerómetros, giroscópios, bússolas, interruptor de
// inclinação, GPS). Referencial three.js: y para cima. Norte magnético/geográfico = +x do mundo
// (para onde apontam as peças e os veículos sem rotação); este = +z.
export const G = 9.80665

// eixos locais x, y, z da peça no mundo (vetores unitários) ou null (sem motor / sem pose)
export function axesOf(env, id) {
  if (!env?.worldDir) return null
  try {
    const a = [env.worldDir(id, [1, 0, 0]), env.worldDir(id, [0, 1, 0]), env.worldDir(id, [0, 0, 1])]
    return a.every((v) => v && v.every(Number.isFinite)) ? a : null
  } catch {
    return null
  }
}

// vetor do mundo → referencial local da peça (componentes segundo os eixos locais)
export const toLocal = (axes, v) => axes.map((d) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2])

// força específica (m/s²) de um corpo parado, no referencial local: a gravidade "para cima"
export const restAccel = (axes) => (axes ? axes.map((d) => G * d[1]) : [0, G, 0])

// ângulo (graus) entre o eixo y da peça e a vertical (0 = direita, 180 = de pernas para o ar)
export const tiltDeg = (axes) => (axes ? (Math.acos(Math.max(-1, Math.min(1, axes[1][1]))) * 180) / Math.PI : 0)

// velocidade angular (rad/s, referencial local) a partir da mudança de orientação entre leituras:
// para os sensores de peças sem física do browser (veículo cinemático a rodar, junta de servo).
// s guarda a última orientação; tUs = instante atual (µs de simulação).
export function angularVel(s, axes, tUs, key = 'orient') {
  const st = (s[key] ||= { R: null, t: 0, w: [0, 0, 0] })
  if (!axes) return [0, 0, 0]
  if (!st.R) {
    st.R = axes
    st.t = tUs
    return st.w
  }
  const dt = (tUs - st.t) / 1e6
  if (dt < 0.002) return st.w // várias leituras no mesmo instante: a última estimativa
  // rotação relativa no referencial antigo: Rrel[i][j] = eixo i antigo · eixo j novo
  const P = st.R
  const d = (i, j) => P[i][0] * axes[j][0] + P[i][1] * axes[j][1] + P[i][2] * axes[j][2]
  const w = [(d(2, 1) - d(1, 2)) / 2 / dt, (d(0, 2) - d(2, 0)) / 2 / dt, (d(1, 0) - d(0, 1)) / 2 / dt]
  st.w = dt > 0.5 ? [0, 0, 0] : w
  st.R = axes
  st.t = tUs
  return st.w
}

// posição (cm) de um ponto local da peça no mundo, ou null
export function worldPos(env, id, local = [0, 0, 0]) {
  if (!env?.worldPoint) return null
  try {
    const p = env.worldPoint(id, local)
    return p && p.every(Number.isFinite) ? p : null
  } catch {
    return null
  }
}
