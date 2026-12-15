// Peças novas no esquema 2D (functions/schSpot.js): ficam sempre à vista e não tapam outras peças.
import { plugin } from 'bun'
import { test, ok } from '../part-bench.js'
const SH = new URL('../../../shared/', import.meta.url).pathname.replace(/%20/g, ' ')
plugin({ name: 'shared', setup: (b) => b.onResolve({ filter: /^@shared\// }, (a) => ({ path: SH + a.path.slice(8) })) })
const { schSpot } = await import('../../src/functions/schSpot.js')
const { view2dInfo } = await import('../../../shared/components.js')

const box = (type, s) => {
  const { w, h } = view2dInfo(type)
  return { x0: s.x - w / 2, x1: s.x + w / 2, y0: s.y - h / 2, y1: s.y + h / 2 }
}
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
const SIZES = [{ w: 1100, h: 700 }, { w: 820, h: 600, right: 332 }, { w: 420, h: 380 }]
const TYPES = ['arduino', 'breadboard', 'led', 'resistor', 'button', 'pot', 'hcsr04', 'buzzer', 'led', 'motor', 'esp32cam', 'multimetro', 'led', 'resistor']

for (const size of SIZES)
  for (const start of [{ x: 0, y: 0, zoom: 0.9 }, { x: -3000, y: 1500, zoom: 2 }])
    test(`peças novas à vista e sem se taparem (${size.w}×${size.h}, zoom ${start.zoom})`, () => {
      let view = start
      const parts = []
      for (const type of TYPES) {
        const s = schSpot(parts, [], type, view, size)
        view = s.view
        const b = box(type, s)
        const [W, H] = [size.w / 2 / view.zoom, size.h / 2 / view.zoom]
        ok(b.x0 >= view.x - W && b.x1 <= view.x + W - (size.right || 0) / view.zoom, `${type} fora do ecrã (x)`)
        ok(b.y0 >= view.y - H && b.y1 <= view.y + H, `${type} fora do ecrã (y)`)
        for (const p of parts) ok(!overlap(b, box(p.type, p.sch)), `${type} por cima de ${p.type}`)
        parts.push({ id: `p${parts.length}`, type, sch: { x: s.x, y: s.y, rot: 0 } })
      }
    })

test('com espaço no ecrã a vista não se mexe', () => {
  const view = { x: 500, y: 200, zoom: 1 }
  for (const size of SIZES) ok(schSpot([], [], 'led', view, size).view === view, 'a vista mexeu-se')
})

test('2D escondido: ao lado do que já lá está', () => {
  const s = schSpot([{ id: 'a', type: 'arduino', sch: { x: 0, y: 0 } }], [], 'led', { x: 0, y: 0, zoom: 1 }, null)
  ok(s.x > view2dInfo('arduino').w / 2, 'por cima da placa')
})
