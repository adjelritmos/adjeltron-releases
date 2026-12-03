// Motor brushless (com a hélice de 5" de 3 pás já montada, ou só o motor: brushlessMotor, com a
// hélice que estiver presa no veio). Encontra o ESC ligado às fases A/B/C (a ordem dos fios decide
// o sentido de rotação) e resolve as equações do motor:
//   tensão    thr·Vbat = Ke·ω + R·i          Ke = 60 / (2π·KV)  (V·s/rad = N·m/A)
//   binário   J·dω/dt = Ke·(i − I0) − Q(ω)   Q = cq·ρ·n²·D⁵ (ar na hélice)
//   impulso   T = ct·ρ·n²·D⁴
//   o ESC é um conversor: corrente da bateria = thr · i
// R = 0,1 Ω (enrolamento ~0,06 + ESC e fios). Verificação: 2300 KV, 11,1 V a fundo, hélice de 5" de 3
// pás → ~19 900 rpm (78 % de KV·V), 6,5 N e ~24 A; sem hélice → KV·V e ~1 A.
// Na física: live.thrustN (N), live.jetDir (−1 = a soprar ao contrário), live.dragQ (N·m),
// live.spin (+1 CW / −1 CCW, visto de cima), live.rpm — na peça com hélice, ou na hélice do veio.
import * as i18n from '../../../../../shared/i18n.js'
import { DEFS, mountsOf, partGrams, scaleOf } from '../../../../../shared/components.js'
import { RHO, CT, CQ_FAN, fanK, PROP_COEF, REVERSE_PROP } from '../../../../../shared/wind.js'
import { propR } from '../../../../../shared/parts/propeller.js'
const R = 0.1 // Ω
const I0 = 1 // A sem carga
const J_BELL = 2.2e-6 // kg·m² (campânula com os ímanes: ~12 g a 13,5 mm)
const J_5IN = 5.8e-6 // kg·m² (hélice de 5" de 3 pás, ~4,5 g)
const I_MAX = 60 // A (limite de corrente do ESC no arranque)

// hélice: coeficientes (T = kt·ω², Q = kq·ω²) e inércia
const propOf = (blades, r, scale = 1) => {
  const c = PROP_COEF[blades] || PROP_COEF[2]
  const D = (2 * r * scale) / 100
  return { kt: (c.ct * RHO * D ** 4) / (2 * Math.PI) ** 2, kq: (c.cq * RHO * D ** 5) / (2 * Math.PI) ** 2, J: ((J_5IN * (blades === 3 ? 3 : 2)) / 3) * (D / 0.127) ** 4 }
}
const PROP_5045 = propOf(3, 6.35)

const PH = ['A', 'B', 'C']

// ESC nas fases do motor e paridade da ligação (+1 = A-A, B-B, C-C ou rotação; −1 = 2 fios trocados)
function findEsc(nets, part) {
  const map = PH.map((mp) => {
    const net = nets.netOf(part.id, mp)
    for (const q of nets.partsOnNet(net)) {
      if (q.type !== 'esc') continue
      const ep = PH.find((x) => nets.netOf(q.id, x) === net)
      if (ep) return { id: q.id, k: PH.indexOf(ep) }
    }
    return null
  })
  const ok = map.filter(Boolean)
  if (!ok.length) return { id: null }
  const id = ok[0].id
  if (ok.length < 3 || ok.some((m) => m.id !== id) || new Set(ok.map((m) => m.k)).size < 3) return { id, broken: true }
  // paridade da permutação das fases
  const p = map.map((m) => m.k)
  let inv = 0
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i] > p[j]) inv++
  return { id, dir: inv % 2 ? -1 : 1 }
}

// hélices presas no veio de um brushlessMotor (diretamente ou num veio/acoplador): de drone e de ventoinha
function shaftProps(parts, part) {
  const out = []
  const walk = (id, mount, n) => {
    for (const q of parts || []) {
      if (n > 16 || q.parent?.id !== id || (mount && q.parent.mount !== mount)) continue
      const P = (parts || []).find((x) => x.id === id)
      if (mountsOf(P)[q.parent.mount]?.servo) continue
      const d = DEFS[q.type]
      const sc = scaleOf(q).map(Math.abs)
      const k = (sc[0] + sc[2]) / 2
      if (q.type === 'propeller') out.push({ id: q.id, spin: q.config?.spin === 'CCW' ? -1 : 1, rev: REVERSE_PROP, ...propOf(+q.config?.blades || 2, propR(q.config || {}), k) })
      else if (d?.fan) {
        const f = d.fan(q.config || {})
        const D = (2 * f.r * k) / 100
        const K = fanK(f) / (2 * Math.PI) ** 2
        // ventoinha: o sentido normal é o anti-horário (sopra para a frente); inércia ~ m·r²/3
        out.push({ id: q.id, spin: (q.config?.spin ?? 'CCW') === 'CCW' ? -1 : 1, rev: 0.3, kt: CT * K * RHO * D ** 4, kq: CQ_FAN * K * RHO * D ** 5, J: ((partGrams(q) / 1000) * (D / 2) ** 2) / 3 })
      }
      walk(q.id, null, n + 1)
    }
  }
  walk(part.id, 'shaft', 0)
  return out
}

const make = (type) => ({
  type,
  step(ctx) {
    const { part, cfg, s, dt, log, circuit, env } = ctx
    if (!s.esc) {
      s.esc = findEsc(circuit.nets, part)
      s.props = type === 'brushless' ? [{ ...PROP_5045, rev: REVERSE_PROP, spin: cfg.spin === 'CCW' ? -1 : 1 }] : shaftProps(env?.parts, part)
      s.kq = s.props.reduce((a, p) => a + p.kq, 0)
      s.J = J_BELL + s.props.reduce((a, p) => a + p.J, 0)
    }
    const esc = s.esc.id ? circuit.st[s.esc.id] : null
    const armed = esc?.mode === 'armed' && esc.powered
    const vb = esc?.vb || 0
    let thr = armed ? esc.throttle || 0 : 0
    if (s.esc.broken && thr > 0) {
      // com uma fase solta o motor só treme (o ESC perde a sincronização)
      if (!s.warnedPh) {
        s.warnedPh = true
        log(i18n.m(`⚠ ${part.id}: o motor brushless precisa das 3 fases (A, B, C) ligadas ao mesmo ESC — só vibra.`, `⚠ ${part.id}: the brushless motor needs all 3 phases (A, B, C) connected to the same ESC — it only vibrates.`), 'warn')
      }
      thr = 0
    }
    const Ke = 60 / (2 * Math.PI * (+cfg.kv || 2300))
    const J = s.J
    const h = dt / 4
    let iSum = 0
    for (let k = 0; k < 4; k++) {
      const w = s.w || 0
      // parado o ESC não conduz (o motor gira solto); a conduzir trava ao baixar o acelerador (damped light)
      const i = thr > 0 ? Math.max(-I_MAX, Math.min(I_MAX, (thr * vb - Ke * w) / R)) : 0
      iSum += i
      // atrito constante e ar ∝ ω² (implícito no ar: estável com hélices grandes)
      const tq = Ke * i - (w > 0 || i > I0 ? Ke * I0 : Ke * i)
      s.w = Math.max(0, (w + (tq / J) * h) / (1 + ((s.kq * w) / J) * h))
    }
    if (s.w < 0.1) s.w = 0
    const amps = iSum / 4
    // os condensadores do ESC alisam a corrente pedida à bateria (~10 ms)
    s.amps = (s.amps || 0) + (Math.max(0, thr * amps) - (s.amps || 0)) * Math.min(1, dt / 0.01)
    if (esc) {
      esc.iLoad = s.amps // (um ESC por motor)
      s.over = s.amps > 30 ? (s.over || 0) + dt : 0
      if (s.over > 1 && !s.warnedI) {
        s.warnedI = true
        log(i18n.m(`⚠ ${part.id}: ${s.amps.toFixed(0)} A há mais de 1 s — acima dos 30 A do ESC, que no real aquece e queima. Use uma hélice mais pequena, menos tensão ou menos acelerador.`, `⚠ ${part.id}: ${s.amps.toFixed(0)} A for more than 1 s — above the ESC's 30 A; in real life it overheats and burns out. Use a smaller propeller, less voltage or less throttle.`), 'warn')
      }
    }
    const dir = s.esc.dir ?? 1
    // sentido de rotação visto do lado da hélice
    s.spin = type === 'brushless' ? s.props[0].spin * dir : dir
    const wrong = s.props.some((p) => p.spin !== s.spin)
    if (wrong && s.w > 314 && !s.warnedRev) {
      s.warnedRev = true
      log(i18n.m(`⚠ ${part.id}: o motor roda ao contrário da hélice (dois fios do ESC trocados, ou hélice do outro sentido) — sopra para o outro lado, com menos de metade da força. Troque dois dos fios A/B/C.`, `⚠ ${part.id}: the motor spins against the propeller (two ESC wires swapped, or a propeller of the other direction) — it blows the other way, with less than half the force. Swap two of the A/B/C wires.`), 'warn')
    }
    publish(ctx)
  },
  output(ctx) {
    if (ctx.s.esc) publish(ctx)
    ctx.live.i = Math.round((ctx.s.amps || 0) * 10) / 10
  },
  diagnose({ part, isC, nets, name, issues }) {
    const un = PH.filter((p) => !isC(p))
    if (un.length === 3) issues.push({ level: 'warn', msg: i18n.m(`${name}: ligue as 3 fases (A, B, C) às saídas de um ESC.`, `${name}: connect the 3 phases (A, B, C) to the outputs of an ESC.`), parts: [part.id] })
    else if (un.length) issues.push({ level: 'warn', msg: i18n.m(`${name}: fase(s) ${un.join(', ')} por ligar — o motor só vibra.`, `${name}: phase(s) ${un.join(', ')} not connected — the motor only vibrates.`), parts: [part.id] })
    for (const p of PH) {
      const q = nets.partsOnNet(nets.netOf(part.id, p)).find((x) => x.id !== part.id && x.type !== 'esc' && !DEFS[x.type]?.breadboard)
      if (q) {
        issues.push({ level: 'error', msg: i18n.m(`${name}: a fase ${p} está ligada a ${q.id} — um motor brushless só se liga a um ESC (pede até 25 A).`, `${name}: phase ${p} is connected to ${q.id} — a brushless motor only connects to an ESC (it draws up to 25 A).`), parts: [part.id, q.id] })
        break
      }
    }
    if (!part.parent) issues.push({ level: 'info', msg: i18n.m(`${name} não está montado numa estrutura (no Mundo 3D, "Fixar em" → braço do drone).`, `${name} is not mounted on a frame (in the 3D World, "Attach to" → drone arm).`), parts: [part.id] })
  },
})

function publish({ s, live, env }) {
  const rpm = Math.round(((s.w || 0) * 60) / (2 * Math.PI))
  const w2 = (s.w || 0) ** 2
  const r3 = (v) => Math.round(v * 1e5) / 1e5
  Object.assign(live, { rpm, spin: s.spin ?? 1, jetDir: 1, thrustN: 0, dragQ: 0 })
  for (const p of s.props || []) {
    const right = p.spin === s.spin
    const v = { rpm, spin: s.spin, jetDir: right ? 1 : -1, thrustN: r3(p.kt * w2 * (right ? 1 : p.rev)), dragQ: p.kq * w2 }
    if (!p.id) Object.assign(live, v)
    else {
      // a hélice do veio é que empurra o ar (física e vento); o motor só mostra os números
      const L = env?.live?.(p.id)
      if (L) Object.assign(L, v)
      live.thrustN = r3(live.thrustN + v.thrustN)
      live.jetDir = v.jetDir
    }
  }
}

export default make('brushless')
export const brushlessMotor = make('brushlessMotor')
