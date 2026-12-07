// Corre cada exemplo com servos uns segundos e mostra os servos que encravam numa peça (shared/servoClear.js).
// uso (em frontend/): bun scripts/servo-hits.mjs [segundos] [exemplo]
import { plugin } from 'bun'
const R = decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/\/$/, '')
plugin({ name: 'alias', setup(b) { b.onResolve({ filter: /^@shared\// }, (a) => ({ path: R + '/shared/' + a.path.slice(8) })); b.onResolve({ filter: /^@engine\// }, (a) => ({ path: R + '/frontend/src/engine/' + a.path.slice(8) })) } })
const { PRESETS } = await import(R + '/frontend/src/engine/sim/examples/index.js')
const { compileFast } = await import(R + '/frontend/src/engine/compile-fast.js')
const { createEngine } = await import(R + '/frontend/src/engine/sim/engine.js')
const { getTrackModel } = await import(R + '/frontend/src/engine/sim/track.js')
const { DEFS } = await import(R + '/shared/components.js')
const secs = +(process.argv[2] || 8)
const only = process.argv[3]
for (const [id, ex] of Object.entries(PRESETS)) {
  if (only && id !== only) continue
  const b = ex.build()
  if (!b.parts.some((p) => DEFS[p.type]?.servo)) continue
  const board = b.parts.find((p) => DEFS[p.type].board)?.type || 'arduino'
  const r = await compileFast(b.code ?? ex.code, { board, libs: b.libs || [] })
  if (!r.ok) { console.log(id, 'não compila'); continue }
  const warn = []
  let e
  try {
    e = createEngine({ parts: b.parts, wires: b.wires, code: b.code ?? ex.code, compiled: r.js, track: getTrackModel(b.track || 'mesa'), inputs: {}, onSerial: (t, lv) => lv && /bate em|hits/.test(t) && warn.push(t.trim()) })
    for (let t = 0; t < secs; t += 0.01) { e.invalidate(); e.advance(0.01, 1e9) }
  } catch (err) { console.log(id, 'erro', err.message); continue }
  if (warn.length) console.log(id, '\n   ' + warn.join('\n   '))
}
