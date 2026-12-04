// Alvo de um veio contínuo (motor, engrenagem movida) na física, um subpasso de cada vez (rad).
// cur = ângulo do corpo; w = velocidade pedida (rad/s); truth = ângulo do motor da simulação (ou
// null). Devolve { phase, err }: err limitado a ±SAT é o erro que a junta vê (binário ≤ o do motor).
export const DRIVE_SAT = (4 * Math.PI) / 180
export const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function driveStep(prev, cur, w, truth, h) {
  let phase = (prev?.phase ?? cur) + w * h
  let err = wrapPi(phase - cur)
  const stuck = Math.abs(err) >= DRIVE_SAT
  // preso ou em esforço: o alvo não foge, senão dava a volta e o binário invertia-se
  if (stuck) {
    err = Math.sign(err) * DRIVE_SAT
    phase = cur + err
  } else if (truth != null) {
    // puxa devagar para o ângulo verdadeiro, sem inverter o sentido
    const max = Math.abs(w) > 0.1 ? 0.3 * Math.abs(w) * h : Infinity
    phase += Math.max(-max, Math.min(max, wrapPi(truth - phase) * 3 * h))
    err = Math.max(-DRIVE_SAT, Math.min(DRIVE_SAT, wrapPi(phase - cur)))
  }
  return { phase, err }
}
