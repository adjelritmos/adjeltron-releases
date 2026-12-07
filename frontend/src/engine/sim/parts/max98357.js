// Amplificador I2S MAX98357A (shared/parts/max98357.js): entrada digital (BCLK, LRC, DIN) e saídas
// em ponte (BTL) para o altifalante, como o PAM8302 mas sem entrada analógica.
//  - áudio: os clips que o ESP_I2S.h põe no pino da placa ligado ao DIN (libs/ESP_I2S.js), só se o
//    BCLK e o LRC estiverem nos pinos de relógio desse I2S. Os altifalantes vão buscar os mesmos
//    clips (somFechadura.js, através do `amp` da definição) e tocam o canal escolhido aqui (s.sel).
//  - SD (com 1 MΩ da placa até ao Vin e ~100 kΩ dentro do chip até ao GND): < 0,16 V desligado,
//    até 0,77 V (L+R)/2, até 1,4 V canal direito, acima canal esquerdo.
//  - GAIN: lido pela tensão no pino (divisor interno a Vin/2): solto 9 dB, GND 12 dB, Vin 6 dB,
//    100 kΩ ao GND 15 dB, 100 kΩ ao Vin 3 dB.
//  - nível: tensão eficaz na saída = (eficaz do clip, 0–1 da escala) × 10^(ganho/20) × 0,8 V,
//    cortada a ~0,9 × Vin (aproximação: com 9 dB um seno no máximo dá ~1,6 V eficazes).
//  - consumo: ~2,4 mA a funcionar, < 1 µA desligado, + potência entregue / 90 % de rendimento.
import * as i18n from '../../../../../shared/i18n.js'

const R_OUT = 0.15
const V_ON = 2.5
const V_MAX = 5.5
const V_BURN = 6.2
const FS_V = 0.8

export const sdChannel = (vsd) => (vsd < 0.16 ? null : vsd < 0.77 ? 'M' : vsd < 1.4 ? 'R' : 'L')
export function gainDb(vg, vin) {
  const r = vin > 0.5 ? vg / vin : 0.5
  return r < 0.12 ? 12 : r < 0.37 ? 15 : r < 0.63 ? 9 : r < 0.88 ? 3 : 6
}

export default {
  type: 'max98357',
  stamp({ s, cond, src, vd }) {
    // SD: 1 MΩ até ao Vin (placa) e 100 kΩ até ao GND (chip); GAIN: divisor interno 200 k / 200 k
    cond('SD', 'VIN', 1e-6)
    cond('SD', 'GND', 1e-5)
    cond('GAIN', 'VIN', 1 / 200000)
    cond('GAIN', 'GND', 1 / 200000)
    for (const p of ['BCLK', 'LRC', 'DIN']) cond(p, 'GND', 1e-7)
    const v = Math.max(0, vd('VIN', 'GND'))
    const on = s.on && !s.damaged && !!s.sel
    const i = on ? 0.0024 + (s.pw || 0) / 0.9 / Math.max(V_ON, v) : 1e-6
    cond('VIN', 'GND', Math.max(1e-7, i / Math.max(V_ON, v)))
    if (!on) {
      cond('SPK+', 'GND', 1e-6)
      cond('SPK-', 'GND', 1e-6)
      s.e = null
      return
    }
    const a = s.out || 0
    s.e = [v / 2 + a / 2, v / 2 - a / 2]
    src('SPK+', 'GND', s.e[0], R_OUT)
    src('SPK-', 'GND', s.e[1], R_OUT)
  },
  update({ vd, set }) {
    const v = vd('VIN', 'GND')
    set('on', v >= V_ON)
    set('sel', v >= V_ON ? sdChannel(vd('SD', 'GND')) : null)
    set('gain', gainDb(vd('GAIN', 'GND'), v))
  },
  step({ s, vd, boardPins, boardPinsOn, log, invalidate, timeUs }) {
    const v = vd('VIN', 'GND')
    if (v > V_BURN && !s.damaged) {
      s.damaged = true
      invalidate()
      log(i18n.m(`🔥 MAX98357A: ${v.toFixed(1)} V no Vin (máx. 5,5 V) — o chip queimou. Alimente-o com 5 V ou 3,3 V.`, `🔥 MAX98357A: ${v.toFixed(1)} V on Vin (max 5.5 V) — the chip burned out. Power it from 5 V or 3.3 V.`), 'error')
    }
    s.vs = s.vs == null ? v : s.vs + (v - s.vs) * 0.05
    const on = s.on && !s.damaged && !!s.sel
    // fluxo I2S no DIN: o pino da placa a enviar (ESP_I2S.h), com o BCLK e o LRC certos
    let clips = null
    const din = boardPinsOn('DIN')
    for (const n of din) {
      const p = boardPins[n]
      if (!p?.i2s || !p.pcm) continue
      const bclk = boardPinsOn('BCLK')
      const lrc = boardPinsOn('LRC')
      if (!bclk.includes(p.i2s.bclk) || !lrc.includes(p.i2s.ws)) {
        if (!s._warnClk) {
          s._warnClk = true
          const swapped = bclk.includes(p.i2s.ws) && lrc.includes(p.i2s.bclk)
          log(
            swapped
              ? i18n.m(`⚠ MAX98357A: BCLK e LRC trocados — o BCLK vai ao pino ${p.i2s.bclk} e o LRC (WS) ao pino ${p.i2s.ws}. Sem os relógios certos não há som.`, `⚠ MAX98357A: BCLK and LRC swapped — BCLK goes to pin ${p.i2s.bclk} and LRC (WS) to pin ${p.i2s.ws}. Without the right clocks there is no sound.`)
              : i18n.m(`⚠ MAX98357A: o I2S tem o BCLK no pino ${p.i2s.bclk} e o WS no pino ${p.i2s.ws} — ligue lá o BCLK e o LRC do amplificador (sem os relógios não há som).`, `⚠ MAX98357A: the I2S has BCLK on pin ${p.i2s.bclk} and WS on pin ${p.i2s.ws} — connect the amplifier BCLK and LRC there (without the clocks there is no sound).`),
            'warn',
          )
        }
        continue
      }
      clips = p.pcm
    }
    if (!clips && din.length && !s._warnDin && timeUs > 3e6) {
      // o DIN está num pino que não envia I2S (ex.: ligado ao DIN/SD de entrada em vez do DOUT)
      const any = boardPins.some((p) => p?.i2s)
      if (any) {
        s._warnDin = true
        log(i18n.m('⚠ MAX98357A: o DIN não está no pino de dados que o I2S envia — no setPins(BCLK, WS, DOUT, DIN) o DIN do amplificador vai ao 3.º (DOUT).', '⚠ MAX98357A: DIN is not on the data pin the I2S sends — in setPins(BCLK, WS, DOUT, DIN) the amplifier DIN goes to the 3rd one (DOUT).'), 'warn')
      }
    }
    s.clips = clips
    // nível: eficaz do clip que está a tocar agora, no canal escolhido pelo SD
    let a = 0
    if (on && clips) {
      const c = clips.find((x) => timeUs >= x.t0 && timeUs < x.t0 + x.dur)
      const rms = c?.rms?.[s.sel] ?? 0
      a = Math.min(rms * 10 ** ((s.gain ?? 9) / 20) * FS_V, 0.9 * Math.max(0, s.vs))
    }
    a = Math.round(a * 100) / 100
    if (Math.abs(a - (s.out || 0)) > 0.1 || !a !== !s.out) {
      s.out = a
      invalidate()
    }
    const iOut = (j, t) => (s.e ? (s.e[j] - vd(t, 'GND')) / R_OUT : 0)
    s.pw = on ? Math.abs(vd('SPK+', 'SPK-') * iOut(0, 'SPK+')) : 0
    if (on && !s._warnShort && s.e) {
      for (const [j, t] of ['SPK+', 'SPK-'].entries()) {
        if (s.e[j] > 1 && Math.abs(vd(t, 'GND')) < 0.3 && iOut(j, t) > 2) {
          s._warnShort = true
          log(i18n.m(`⚠ MAX98357A: a saída ${t === 'SPK+' ? '+' : '−'} está ligada ao GND. As saídas são em ponte: o altifalante liga-se só entre + e − do borne.`, `⚠ MAX98357A: output ${t === 'SPK+' ? '+' : '−'} is connected to GND. The outputs are bridged: the speaker goes only between + and − of the terminal.`), 'warn')
        }
      }
    }
  },
  output({ s, live, vd }) {
    live.powered = !!s.on && !s.damaged
    live.v = Math.round(vd('VIN', 'GND') * 10) / 10
    live.sel = s.on ? s.sel || 'off' : 'off'
    live.gain = s.gain ?? 9
    live.out = s.out || 0
    live.playing = !!s.out
    live.mw = Math.round((s.pw || 0) * 1000)
  },
  diagnose({ part, isC, nets, name, issues, vd }) {
    if (!isC('VIN') || !isC('GND')) issues.push({ level: 'warn', msg: i18n.m(`${name} sem alimentação: Vin a 5 V (ou 3,3 V) e GND ao GND.`, `${name} has no power: Vin to 5 V (or 3.3 V) and GND to GND.`), parts: [part.id] })
    const v = vd('VIN', 'GND')
    if (v > V_MAX + 0.05) issues.push({ level: 'error', msg: i18n.m(`${name}: ${v.toFixed(1)} V no Vin — o MAX98357A aguenta no máximo 5,5 V.`, `${name}: ${v.toFixed(1)} V on Vin — the MAX98357A takes at most 5.5 V.`), parts: [part.id] })
    const miss = ['BCLK', 'LRC', 'DIN'].filter((p) => !isC(p))
    if (miss.length === 3) issues.push({ level: 'info', msg: i18n.m(`${name}: ligue BCLK, LRC e DIN aos pinos do I2S (ESP_I2S.h: i2s.setPins(BCLK, LRC, DOUT)).`, `${name}: connect BCLK, LRC and DIN to the I2S pins (ESP_I2S.h: i2s.setPins(BCLK, LRC, DOUT)).`), parts: [part.id] })
    else if (miss.length) issues.push({ level: 'warn', msg: i18n.m(`${name}: falta ligar ${miss.join(', ')} — o I2S precisa dos três fios.`, `${name}: ${miss.join(', ')} not connected — I2S needs all three wires.`), parts: [part.id] })
    if (isC('SD') && nets.netOf(part.id, 'SD') === nets.netOf(part.id, 'GND')) issues.push({ level: 'info', msg: i18n.m(`${name}: SD está ao GND — o amplificador fica desligado (sem som).`, `${name}: SD is tied to GND — the amplifier stays shut down (no sound).`), parts: [part.id] })
    const g = nets.netOf(part.id, 'GND')
    for (const t of ['SPK+', 'SPK-']) if (isC(t) && nets.netOf(part.id, t) === g) issues.push({ level: 'error', msg: i18n.m(`${name}: a saída ${t === 'SPK+' ? '+' : '−'} do altifalante está ligada ao GND. As saídas são em ponte — ligue o altifalante só entre + e −.`, `${name}: speaker output ${t === 'SPK+' ? '+' : '−'} is connected to GND. The outputs are bridged — connect the speaker only between + and −.`), parts: [part.id] })
    if (!isC('SPK+') && !isC('SPK-')) issues.push({ level: 'info', msg: i18n.m(`${name}: ligue um altifalante de 4–8 Ω ao borne (+ e −).`, `${name}: connect a 4–8 Ω speaker to the terminal (+ and −).`), parts: [part.id] })
  },
}
