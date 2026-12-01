// Vento das hélices e ventoinhas: de onde sai o ar, para onde vai, com que raio e velocidade.
// Usado pela física do browser (o jato empurra os corpos livres à frente — PhysicsWorld.jsx,
// blowAir) e pelo efeito visual do ar (Scene3D.jsx, WindFx), para os dois baterem certo.
//
// Impulso de uma hélice (teoria do disco atuador, como em frontend/src/engine/sim/mech.js):
//   T = CT · ρ · n² · D⁴      (N; n em rotações/s, D em m)
// e a velocidade do ar no jato, tirada do mesmo modelo (T = 2·ρ·A·v²):
//   v ≈ n · D · √(CT / (π / 2)) ≈ 0,25 · n · D   (m/s)
// Peças com o seu próprio motor (motor 130, ventoinhas da casa) calculam aqui o impulso a partir
// das rpm (parts/*.js → live.thrustN); as hélices em veios e os drones já o trazem do motor.
import { DEFS } from './components.js'
import { vpeDims } from './parts/ventoinhaPe.js'

export const RHO = 1.2 // kg/m³
export const CT = 0.1

// impulso (N) de uma hélice de diâmetro D (cm) a rpm rotações/minuto
export const fanThrust = (rpm, Dcm, k = 1) => CT * RHO * (rpm / 60) ** 2 * (Dcm / 100) ** 4 * k
// velocidade do ar no jato (cm/s)
export const jetSpeed = (rpm, Dcm) => 0.25 * (Math.abs(rpm) / 60) * Dcm

const v3 = (a) => [a[0], a[1], a[2]]
const rotY = ([x, y, z], deg) => {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [x * c + z * s, y, -x * s + z * c]
}

// peças que sopram com o seu próprio motor: geometria do disco das pás (referencial da peça)
const OWN = {
  // hélice laranja de 3 pás à frente do motor (x = 1,75, eixo a 3 cm do chão), sopra para +x
  dcMotor: () => ({ pos: [1.95, 3.0, 0], dir: [1, 0, 0], r: 2.38 }),
  // cabeça na coluna (oscila em torno de y), hélice em x ≈ 0,45, sopra para +x
  ventoinhaPe: (c, live) => {
    const d = vpeDims(c)
    const osc = +live?.osc || 0
    const p = rotY([0.45, 0, 0], osc)
    return { pos: [p[0], d.hub + p[1], p[2]], dir: rotY([1, 0, 0], osc), r: d.R }
  },
  // pendurada (y local = para baixo): as pás estão em y = 0,6 + haste + 0,75 e sopram para +y local
  ventoinhaTeto: (c) => ({ pos: [0, 0.6 + Math.max(0.3, +(c.haste ?? 1.5)) + 0.85, 0], dir: [0, 1, 0], r: 5.0 }),
}

// peça que pode soprar? (para a lista de fontes de vento)
export const blows = (type) => !!(DEFS[type]?.fan || DEFS[type]?.thrust || OWN[type])

// raio (cm) das pás de uma hélice com def.fan / def.thrust
function propRadius(part) {
  const d = DEFS[part.type]
  if (d.fan) return d.fan(part.config || {}).r
  const c = part.config || {}
  if (c.inches) return c.inches * 1.27
  if (part.type === 'brushless') return 6.35
  return d.size ? Math.max(d.size[0], d.size[2]) / 2 : 3
}

/**
 * Fonte de ar de uma peça, no referencial dela, ou null se não estiver a soprar.
 * @returns {{ pos: number[], dir: number[], r: number, N: number, v: number }}  N = impulso (N),
 *   v = velocidade do ar (cm/s); dir = sentido em que o ar sai (unitário)
 */
export function windLocal(part, live) {
  const d = DEFS[part?.type]
  if (!d) return null
  const N = +live?.thrustN || 0
  const rpm = +live?.rpm || 0
  if (!(N > 0) && !rpm) return null
  const c = part.config || {}
  let g
  if (OWN[part.type]) {
    g = OWN[part.type](c, live)
    // ao contrário a hélice ainda empurra algum ar, para trás (live.jetDir = −1)
    if ((live?.jetDir ?? 1) < 0) g = { ...g, dir: g.dir.map((x) => -x) }
  } else if (d.fan) {
    g = { pos: [0, 0.8, 0], dir: [0, live?.jetDir ?? 1, 0], r: propRadius(part) }
  } else {
    // impulso para +eixo → o ar vai para −eixo
    const ax = d.thrust.axis || [0, 1, 0]
    g = { pos: v3(d.thrust.pos || [0, 0, 0]), dir: [-ax[0], -ax[1], -ax[2]], r: propRadius(part) }
  }
  const v = rpm ? jetSpeed(rpm, 2 * g.r) : Math.sqrt(N / (2 * RHO * Math.PI * (g.r / 100) ** 2)) * 100
  return { ...g, N, v }
}
