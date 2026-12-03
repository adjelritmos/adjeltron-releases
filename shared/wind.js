// Vento das hélices e ventoinhas: de onde sai o ar, para onde vai, com que raio e velocidade.
// Usado pela física do browser (o jato empurra os corpos à frente — physics/aero.js)
// e pelo efeito visual do ar (Scene3D.jsx, WindFx), para os dois baterem certo.
//
// Impulso de uma hélice (parada no sítio, teoria do disco atuador):
//   T = CT · ρ · n² · D⁴      (N; n em rotações/s, D em m)
//   no disco o ar passa a  vi = √(T / (2·ρ·A));  mais à frente o jato aperta para metade da área
//   (raio R/√2) e vai ao dobro da velocidade:  vj = 2·vi   (ρ · A/2 · vj² = T)
//   depois o jato mistura-se com o ar parado: o raio cresce ~0,15 cm por cm (jato turbulento) e a
//   velocidade cai de modo a conservar o momento:  ρ · π · R(x)² · v(x)² = T
// Uma placa grande e parada à frente do jato recebe por isso o impulso T inteiro, a qualquer
// distância; um objeto pequeno recebe cada vez menos à medida que se afasta.
// Peças com o seu próprio motor (motor 130, ventoinhas da casa) calculam aqui o impulso a partir
// das rpm (parts/*.js → live.thrustN); as hélices em veios e os drones já o trazem do motor.
import { DEFS } from './components.js'
import { vpeDims } from './parts/ventoinhaPe.js'

export const RHO = 1.2 // kg/m³
export const CT = 0.1
// hélices de drone por número de pás: CT (impulso) e CQ (binário, Q = CQ·ρ·n²·D⁵). 2 pás: 5×3;
// 3 pás: 5045 (6,5 N a ~19 900 rpm). Ventoinhas (passo grande): CT·k e CQ_FAN·k (sim/mech.js).
export const PROP_COEF = { 2: { ct: 0.1, cq: 0.008 }, 3: { ct: 0.189, cq: 0.0224 } }
export const CQ_FAN = 0.012
// fator das ventoinhas: mais pás e mais inclinação movem mais ar (e travam mais o motor)
export const fanK = (f) => ((f.blades / 2) * Math.sin((f.pitch * Math.PI) / 180) / Math.sin((22 * Math.PI) / 180)) * 0.6
// uma hélice de drone a rodar ao contrário trabalha com o perfil às avessas: empurra para o outro
// lado com ~40 % da força
export const REVERSE_PROP = 0.4
export const JET_SPREAD = 0.15 // crescimento do raio do jato (cm por cm)
// raio (cm) e velocidade (cm/s) do jato a x cm da hélice
export const jetRadius = (r, x) => r / Math.SQRT2 + JET_SPREAD * Math.max(0, x)
export const jetSpeedAt = (N, r, x) => (Math.sqrt(N / (RHO * Math.PI)) / (jetRadius(r, x) / 100)) * 100

// impulso (N) de uma hélice de diâmetro D (cm) a rpm rotações/minuto
export const fanThrust = (rpm, Dcm, k = 1) => CT * RHO * (rpm / 60) ** 2 * (Dcm / 100) ** 4 * k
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

// a peça tem motor próprio: o impulso não vem de def.thrust (a reação aplica-se em aero.js)
export const ownMotor = (type) => !!OWN[type]
// peça que pode soprar? (para a lista de fontes de vento)
export const blows = (type) => !!(DEFS[type]?.fan || DEFS[type]?.thrust || OWN[type])

// raio (cm) das pás de uma hélice com def.fan / def.thrust
function propRadius(part) {
  const d = DEFS[part.type]
  if (d.fan) return d.fan(part.config || {}).r
  const c = part.config || {}
  if (part.type === 'brushless') return 6.35
  if (c.inches) return c.inches * 1.27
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
  if (!(N > 0)) return null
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
    const k = (live?.jetDir ?? 1) < 0 ? 1 : -1 // ao contrário (live.jetDir = −1) o ar sai para +eixo
    g = { pos: v3(d.thrust.pos || [0, 0, 0]), dir: [k * ax[0], k * ax[1], k * ax[2]], r: propRadius(part) }
  }
  return { ...g, N, v: N > 0 ? jetSpeedAt(N, g.r, 0) : 0 }
}
