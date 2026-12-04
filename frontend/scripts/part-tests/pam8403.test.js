// Amplificador PAM8403: o altifalante nas saídas em ponte toca a nota do pino da entrada, mais alto
// do que com um transístor; volume pelo divisor da entrada; avisos de saída à massa e de 9 V.
import { bench, part, wire, test, ok } from '../part-bench.js'

const TONE = 'void setup(){ tone(8, 440); } void loop(){}'
const G = 'uno.GND.1'
const amp = (extra = [], ws = [], parts = []) =>
  bench({
    parts: [part('uno', 'arduino'), part('a', 'pam8403'), part('sp', 'speaker3w'), ...parts],
    wires: [wire('uno.5V', 'a.5V'), wire('a.GND', G), wire('a.G', G), wire('a.L+', 'sp.+'), wire('a.L-', 'sp.-'), ...extra, ...ws],
    code: TONE,
  })

test('PAM8403: tone() pela resistência de 10 kΩ → altifalante a 440 Hz, volume máximo, saída em ponte', async () => {
  const b = await amp([], [wire('uno.D8', 'r.1'), wire('r.2', 'a.L')], [part('r', 'resistor', { ohms: 10000 })])
  b.advance(0.2)
  ok(b.live.sp.freq === 440, `altifalante a ${b.live.sp.freq} Hz`)
  ok(b.live.sp.vol >= 0.99 && b.live.sp.mw > 1500, `volume ${b.live.sp.vol}, ${b.live.sp.mw} mW (2 W ou mais num 8 Ω)`)
  ok(b.live.a.out[0] > 3.5 && b.live.a.out[0] <= 4.6, `saída L com ${b.live.a.out[0]} V rms (satura a ~0,9 × 5 V)`)
  ok(!b.live.a.out[1], 'canal R calado (sem entrada)')
  ok(Math.abs(b.v('a.L+', G) + b.v('a.L-', G) - b.v('a.5V', G)) < 0.3, 'ponte: L+ e L− simétricos à volta de VCC/2')
  ok(!b.diagnose().issues.some((i) => i.parts?.includes('a') && i.level !== 'info'), `ligado bem: sem avisos (${b.diagnose().issues.map((i) => i.msg).join(' | ')})`)
})

test('PAM8403: divisor na entrada baixa o volume; sem 5V fica calado', async () => {
  const lo = await amp([], [wire('uno.D8', 'r.1'), wire('r.2', 'a.L'), wire('a.L', 'r2.1'), wire('r2.2', G)], [part('r', 'resistor', { ohms: 100000 }), part('r2', 'resistor', { ohms: 1000 })])
  lo.advance(0.2)
  ok(lo.live.sp.freq === 440 && lo.live.sp.vol > 0.05 && lo.live.sp.vol < 0.5, `divisor 100 k / 1 k: 440 Hz baixinho (volume ${lo.live.sp.vol})`)
  const off = await bench({
    parts: [part('uno', 'arduino'), part('a', 'pam8403'), part('sp', 'speaker3w')],
    wires: [wire('uno.D8', 'a.L'), wire('a.G', G), wire('a.L+', 'sp.+'), wire('a.L-', 'sp.-')],
    code: TONE,
  })
  off.advance(0.2)
  ok(!off.live.sp.freq, `sem alimentação: calado (${off.live.sp.freq})`)
  ok(off.diagnose().issues.some((i) => i.parts?.includes('a') && /sem alimentação/.test(i.msg)), 'aviso: sem alimentação')
})

test('PAM8403: saída − à massa dá erro; 9 V queima o chip', async () => {
  const b = await amp([], [wire('uno.D8', 'a.L'), wire('a.L-', G)])
  b.advance(0.2)
  ok(b.diagnose().issues.some((i) => i.level === 'error' && /L- está ligada ao GND/.test(i.msg)), 'diagnóstico: L− ao GND')
  ok(b.warnings.some((w) => /PAM8403: a saída L- está ligada ao GND/.test(w)), `aviso na simulação (${b.warnings.join(' | ')})`)
  const h = await bench({
    parts: [part('uno', 'arduino'), part('a', 'pam8403'), part('bt', 'battery9v'), part('sp', 'speaker3w')],
    wires: [wire('bt.+', 'a.5V'), wire('bt.-', G), wire('a.GND', G), wire('a.G', G), wire('uno.D8', 'a.L'), wire('a.L+', 'sp.+'), wire('a.L-', 'sp.-')],
    code: TONE,
  })
  h.advance(0.2)
  ok(!h.live.a.powered && !h.live.sp.freq, 'a 9 V: queimado e calado')
  ok(h.warnings.some((w) => /PAM8403.*queimou/.test(w)), 'aviso: queimou')
})
