// Rolamento solto: anel de dentro livre sem nada ligado; movido por engrenagem à razão z1/z2
import { bench, part, wire, test, ok, near, DEFS } from '../part-bench.js'
import { ROLAMENTOS } from '../../../shared/parts/rolamento.js'

test('rolamento: medidas e massa plausíveis (menos do que aço maciço)', () => {
  for (const [m, [d, D, W, g]] of Object.entries(ROLAMENTOS)) {
    const full = (7.85 * (Math.PI / 4) * (D * D - d * d) * W) / 1000
    ok(g > 0.5 * full && g < full, `${m}: ${g} g (anel maciço ${full.toFixed(1)} g)`)
    ok(DEFS.rolamento.mass({ modelo: +m }) === g, m)
  }
})

test('rolamento sem transmissão: o anel de dentro fica solto (mountFree)', async () => {
  const b = await bench({ parts: [part('uno', 'arduino', {}, { pos: [0, 0, 30] }), part('r', 'rolamento'), part('v', 'axle', { length: 5 }, { parent: { id: 'r', mount: 'inner' } })], wires: [] })
  b.advance(0.2)
  ok(b.live.r?.mountFree === true, JSON.stringify(b.live.r))
})

test('rolamento com engrenagem de 40 movida por uma de 20: metade da velocidade, sentido contrário', async () => {
  const b = await bench({
    parts: [
      part('uno', 'arduino', {}, { pos: [0, 0, 40] }), part('bat', 'lipo3s', {}, { pos: [0, 0, 60] }),
      part('m', 'motor12v'), part('g1', 'spurGear', { teeth: 20 }, { parent: { id: 'm', mount: 'shaft' } }),
      part('r', 'rolamento', { modelo: 608 }, { pos: [0.45, DEFS.motor12v.mounts.shaft.pos[1], 3], rot: [0, 0, -90] }),
      part('g2', 'spurGear', { teeth: 40 }, { parent: { id: 'r', mount: 'inner' } }),
    ],
    wires: [wire('bat.+', 'm.M+'), wire('bat.-', 'm.M-')],
  })
  b.advance(1)
  ok(Math.abs(b.live.m.mountVel) > 100, `motor a ${b.live.m.mountVel} graus/s`)
  near(b.live.r.mountVel / b.live.m.mountVel, -0.5, 0.01, 'razão')
})
