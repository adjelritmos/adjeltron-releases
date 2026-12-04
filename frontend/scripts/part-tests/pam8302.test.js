// Amplificador mono PAM8302: o altifalante entre VO+ e VO− toca a nota do pino da entrada SIGNAL
// (ganho ×5), mais baixo com um divisor na entrada; sem VIN fica calado; VO− ao GND dá erro.
import { bench, part, wire, test, ok } from '../part-bench.js'

const TONE = 'void setup(){ tone(8, 440); } void loop(){}'
const G = 'uno.GND.1'
const amp = (ws = [], parts = [], power = true) =>
  bench({
    parts: [part('uno', 'arduino'), part('a', 'pam8302'), part('sp', 'speaker3w'), ...parts],
    wires: [...(power ? [wire('uno.5V', 'a.VIN')] : []), wire('a.GND', G), wire('a.VO+', 'sp.+'), wire('a.VO-', 'sp.-'), ...ws],
    code: TONE,
  })

test('PAM8302: tone() pela resistência de 10 kΩ → altifalante a 440 Hz, saída em ponte e sem avisos', async () => {
  const b = await amp([wire('uno.D8', 'r.1'), wire('r.2', 'a.SIGNAL')], [part('r', 'resistor', { ohms: 10000 })])
  b.advance(0.2)
  ok(b.live.sp.freq === 440, `altifalante a ${b.live.sp.freq} Hz`)
  ok(b.live.sp.vol > 0.5 && b.live.a.out[0] > 1.5 && b.live.a.out[0] <= 4.6, `volume ${b.live.sp.vol}, saída ${b.live.a.out[0]} V rms (ganho ×5)`)
  ok(Math.abs(b.v('a.VO+', G) + b.v('a.VO-', G) - b.v('a.VIN', G)) < 0.3, 'ponte: VO+ e VO− simétricos à volta de VIN/2')
  ok(!b.diagnose().issues.some((i) => i.parts?.includes('a') && i.level !== 'info'), `ligado bem: sem avisos (${b.diagnose().issues.map((i) => i.msg).join(' | ')})`)
})

test('PAM8302: divisor na entrada baixa o volume; sem VIN fica calado; VO− ao GND dá erro', async () => {
  const lo = await amp([wire('uno.D8', 'r.1'), wire('r.2', 'a.SIGNAL'), wire('a.SIGNAL', 'r2.1'), wire('r2.2', G)], [part('r', 'resistor', { ohms: 100000 }), part('r2', 'resistor', { ohms: 1000 })])
  lo.advance(0.2)
  const hi = await amp([wire('uno.D8', 'r.1'), wire('r.2', 'a.SIGNAL')], [part('r', 'resistor', { ohms: 10000 })])
  hi.advance(0.2)
  ok(lo.live.sp.freq === 440 && lo.live.sp.vol < hi.live.sp.vol, `divisor 100 k / 1 k: 440 Hz mais baixo (${lo.live.sp.vol} < ${hi.live.sp.vol})`)
  const off = await amp([wire('uno.D8', 'a.SIGNAL')], [], false)
  off.advance(0.2)
  ok(!off.live.sp.freq, `sem alimentação: calado (${off.live.sp.freq})`)
  ok(off.diagnose().issues.some((i) => i.parts?.includes('a') && /sem alimentação/.test(i.msg)), 'aviso: sem alimentação')
  const sh = await amp([wire('uno.D8', 'a.SIGNAL'), wire('a.VO-', G)])
  sh.advance(0.2)
  ok(sh.diagnose().issues.some((i) => i.level === 'error' && /VO- está ligada ao GND/.test(i.msg)), 'diagnóstico: VO− ao GND')
})
