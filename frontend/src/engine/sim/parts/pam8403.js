// Amplificadores de classe D com saídas em ponte (BTL): PAM8403 (shared/parts/pam8403.js, estéreo,
// ganho fixo de 24 dB = ×15,8, 2,5–5,5 V) e PAM8302 (shared/parts/pam8302.js, mono, ganho ×5).
// Por canal, as duas saídas em ponte estão em repouso a VCC/2; com sinal, X+ sobe e X− desce de
// metade da amplitude cada uma — o altifalante entre elas vê a diferença.
//  - entrada: R_IN até à massa da entrada. O sinal é a onda quadrada de tone() (ou o PWM de
//    analogWrite()) do pino que comanda a entrada (direto, por resistência, potenciómetro ou
//    condensador). A amplitude vem da tensão média que o solver vê na entrada (divisor).
//  - saída: Vout_rms = min(ganho × Vin_rms, ~0,9 × VCC) — corta (satura) como o real.
//  - consumo: ~10 mA em repouso + a potência entregue / 85 % de rendimento.
//  - acima de vburn na alimentação queima o chip; saída ligada ao GND: aviso (no real a proteção
//    desliga-o).
import { driverPins, pinSignal } from './somFechadura.js'
import { isBoard } from '../../../../../shared/components.js'
import * as i18n from '../../../../../shared/i18n.js'

const R_OUT = 0.15
const V_ON = 2.5

// o: chip (nome nos avisos), CH ([[entrada, saída+, saída−], …]), pwr / gnd (pinos da
// alimentação), ig (massa da entrada), gain, rin, vmin, vmax, vburn e inHint ([pt, en]: como ligar
// a entrada)
export function makeClassD(type, o) {
  const { chip, CH, pwr, gnd, ig, gain, rin } = o
  const vOn = o.vmin ?? V_ON
  return {
    type,
    stamp({ s, cond, src, vd }) {
      for (const [inp] of CH) cond(inp, ig, 1 / rin)
      const v = Math.max(0, vd(pwr, gnd))
      const on = s.on && !s.damaged
      const i = on ? 0.01 + (s.pw || 0) / 0.85 / Math.max(vOn, v) : 0
      cond(pwr, gnd, on ? Math.max(1e-6, i / Math.max(vOn, v)) : 1e-6)
      // tensões aplicadas (step() mede a corrente com as mesmas que o solver resolveu)
      s.e = CH.map(([, p, n], k) => {
        if (!on) {
          cond(p, gnd, 1e-6)
          cond(n, gnd, 1e-6)
          return null
        }
        const a = s.out?.[k] || 0
        const e = [v / 2 + a / 2, v / 2 - a / 2]
        src(p, gnd, e[0], R_OUT)
        src(n, gnd, e[1], R_OUT)
        return e
      })
    },
    update({ vd, set }) {
      set('on', vd(pwr, gnd) >= vOn)
    },
    step({ s, vd, boardPins, circuit, part, env, log, invalidate, timeUs }) {
      const nets = circuit.nets
      const parts = env?.parts || []
      const v = vd(pwr, gnd)
      if (v > o.vburn && !s.damaged) {
        s.damaged = true
        invalidate()
        log(i18n.m(`🔥 ${chip}: ${v.toFixed(1)} V no ${pwr} (máx. ${String(o.vmax).replace('.', ',')} V) — o chip queimou. Alimente-o com 5 V (USB, regulador 7805 ou conversor).`, `🔥 ${chip}: ${v.toFixed(1)} V on ${pwr} (max ${o.vmax} V) — the chip burned out. Power it from 5 V (USB, a 7805 regulator or a converter).`), 'error')
      }
      if (!s._drv) s._drv = CH.map(([inp]) => driverPins(nets, parts, nets.netOf(part.id, inp)))
      const prof = parts.some((p) => isBoard(p.type)) ? env.board : null
      const on = s.on && !s.damaged
      // tensão de alimentação filtrada (o condensador da placa): o corte da saída segue-a sem
      // oscilar com a queda que a própria carga provoca
      s.vs = s.vs == null ? v : s.vs + (v - s.vs) * 0.05
      const out = []
      const fr = []
      CH.forEach(([inp], k) => {
        let f = 0
        let duty = 0
        let pcm = false
        for (const id of s._drv[k]) {
          const idx = prof?.pins?.indexOf(id) ?? -1
          const sg = pinSignal(idx >= 0 ? boardPins[idx] : null, timeUs)
          if (!sg) continue
          // voz (Talkie): sinal de áudio com o nível do DAC/PWM do pino; os altifalantes vão
          // buscar os clips ao pino da placa (driverPins atravessa o amplificador)
          if (sg.pcm) (pcm = true), (f = 0), (duty = 0.5)
          else if (!pcm && (!sg.hum || !f)) (f = sg.f), (duty = sg.duty)
        }
        let a = 0
        if (on && (f || pcm)) {
          // amplitude pico a pico na entrada: a média que o solver vê é Vpp × duty. Sem média
          // (condensador de acoplamento em série) conta o nível lógico de 3,3 V
          const avg = Math.max(0, vd(inp, ig))
          const vpp = avg > 0.02 ? avg / duty : 3.3
          const vin = vpp * Math.sqrt(duty * (1 - duty))
          a = Math.min(gain * vin, 0.9 * Math.max(0, s.vs))
        }
        out.push(Math.round(a * 100) / 100)
        fr.push(a > 0.01 ? f : 0)
      })
      // só volta a resolver o circuito quando a saída muda a sério (> 0,1 V ou liga/desliga)
      const prev = s.out || CH.map(() => 0)
      if (out.some((a, k) => Math.abs(a - prev[k]) > 0.1 || !a !== !prev[k])) {
        s.out = out
        invalidate()
      }
      s.freq = fr
      // potência entregue (para o consumo): pela corrente nas saídas +
      const iOut = (k, j, t) => (s.e?.[k] ? (s.e[k][j] - vd(t, gnd)) / R_OUT : 0)
      s.pw = on ? CH.reduce((t, [, p, n], k) => t + Math.abs(vd(p, n) * iOut(k, 0, p)), 0) : 0
      // saída − (ou +) ligada à massa: a saída (que devia estar a ~VCC/2) é puxada a 0 com > 2 A
      if (on && !s._warnShort) {
        for (const [k, [, p, n]] of CH.entries()) {
          for (const [j, t] of [p, n].entries()) {
            if (s.e?.[k] && s.e[k][j] > 1 && Math.abs(vd(t, gnd)) < 0.3 && iOut(k, j, t) > 2) {
              s._warnShort = true
              log(i18n.m(`⚠ ${chip}: a saída ${t} está ligada ao GND. As saídas são em ponte: o altifalante liga-se só entre ${p} e ${n}, nenhuma vai à massa (o chip entra em proteção ou queima).`, `⚠ ${chip}: output ${t} is connected to GND. The outputs are bridged: the speaker goes only between ${p} and ${n}, neither goes to ground (the chip goes into protection or burns out).`), 'warn')
            }
          }
        }
      }
    },
    output({ s, live, vd }) {
      live.powered = !!s.on && !s.damaged
      live.v = Math.round(vd(pwr, gnd) * 10) / 10
      live.out = s.out || CH.map(() => 0)
      live.freq = s.freq || CH.map(() => 0)
      live.mw = Math.round((s.pw || 0) * 1000)
    },
    diagnose({ part, isC, nets, name, issues, vd }) {
      if (!isC(pwr) || !isC(gnd)) issues.push({ level: 'warn', msg: i18n.m(`${name} sem alimentação: ${pwr} (+) a uma fonte de 5 V e GND (−) ao GND.`, `${name} has no power: ${pwr} (+) to a 5 V supply and GND (−) to GND.`), parts: [part.id] })
      const v = vd(pwr, gnd)
      if (v > o.vmax + 0.05) issues.push({ level: 'error', msg: i18n.m(`${name}: ${v.toFixed(1)} V no ${pwr} — o ${chip} aguenta no máximo ${String(o.vmax).replace('.', ',')} V (queima acima de ~${String(Math.round(o.vburn)).replace('.', ',')} V).`, `${name}: ${v.toFixed(1)} V on ${pwr} — the ${chip} takes at most ${o.vmax} V (it burns above ~${Math.round(o.vburn)} V).`), parts: [part.id] })
      if (CH.every(([inp]) => !isC(inp))) issues.push({ level: 'info', msg: i18n.m(`${name}: ${o.inHint[0]}`, `${name}: ${o.inHint[1]}`), parts: [part.id] })
      else if (ig !== gnd && !isC(ig) && nets.netOf(part.id, ig) !== nets.netOf(part.id, gnd)) issues.push({ level: 'warn', msg: i18n.m(`${name}: o ⊥ da entrada está solto — ligue-o ao GND do Arduino (senão o sinal não tem referência).`, `${name}: the input ⊥ is floating — connect it to the Arduino GND (otherwise the signal has no reference).`), parts: [part.id] })
      const g = nets.netOf(part.id, gnd)
      for (const [, p, n] of CH) {
        for (const t of [p, n]) if (isC(t) && nets.netOf(part.id, t) === g) issues.push({ level: 'error', msg: i18n.m(`${name}: a saída ${t} está ligada ao GND. As saídas do ${chip} são em ponte — ligue o altifalante só entre ${p} e ${n}.`, `${name}: output ${t} is connected to GND. The ${chip} outputs are bridged — connect the speaker only between ${p} and ${n}.`), parts: [part.id] })
      }
      if (CH.length > 1 && isC(CH[0][1]) && nets.netOf(part.id, CH[0][1]) === nets.netOf(part.id, CH[1][1])) issues.push({ level: 'warn', msg: i18n.m(`${name}: ${CH[0][1]} e ${CH[1][1]} estão juntos — não junte as saídas dos dois canais; use um altifalante por canal.`, `${name}: ${CH[0][1]} and ${CH[1][1]} are joined — do not join the two channels' outputs; use one speaker per channel.`), parts: [part.id] })
    },
  }
}

export default makeClassD('pam8403', {
  chip: 'PAM8403',
  CH: [
    ['L', 'L+', 'L-'],
    ['R', 'R+', 'R-'],
  ],
  pwr: '5V',
  gnd: 'GND',
  ig: 'G',
  gain: 15.8,
  rin: 20000,
  vmax: 5.5,
  vburn: 6.2,
  inHint: ['ligue a entrada L (ou R) ao pino que faz tone(), de preferência por uma resistência de 10 kΩ, e o ⊥ ao GND.', 'connect input L (or R) to the pin that calls tone(), preferably through a 10 kΩ resistor, and ⊥ to GND.'],
})

export const pam8302 = makeClassD('pam8302', {
  chip: 'PAM8302',
  CH: [['SIGNAL', 'VO+', 'VO-']],
  pwr: 'VIN',
  gnd: 'GND',
  ig: 'GND',
  gain: 5,
  rin: 10000,
  vmin: 2.0,
  vmax: 5.5,
  vburn: 6.2,
  inHint: ['ligue SIGNAL ao pino que faz tone() (de preferência por uma resistência de 10 kΩ, ou por um potenciómetro que serve de volume).', 'connect SIGNAL to the pin that calls tone() (preferably through a 10 kΩ resistor, or a potentiometer that acts as volume).'],
})
