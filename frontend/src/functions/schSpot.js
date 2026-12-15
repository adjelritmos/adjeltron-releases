// Onde fica uma peça nova no esquema 2D: no espaço livre mais perto do centro da zona visível, sem
// tapar peças nem fios. Sem espaço no ecrã, fica no sítio livre mais próximo e a vista vai até ela.
import { view2dInfo, pin2dWorld } from '@shared/components.js'
import { wirePolyline } from './wires.js'

const GAP = 16 // folga à volta das peças (px do esquema)
const EDGE = 48 // faixa junto às margens do ecrã, com os botões do zoom (px do ecrã)

const hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
const inside = (a, v) => a.x0 >= v.x0 && a.x1 <= v.x1 && a.y0 >= v.y0 && a.y1 <= v.y1
const boxAt = (x, y, w, h) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 })

function obstacles(parts, wires) {
  const out = []
  for (const p of parts) {
    const info = p.sch && view2dInfo(p.type)
    if (!info) continue
    const turned = (p.sch.rot || 0) % 180 !== 0
    out.push(boxAt(p.sch.x, p.sch.y, (turned ? info.h : info.w) + 2 * GAP, (turned ? info.w : info.h) + 2 * GAP))
  }
  for (const wr of wires) {
    const pa = parts.find((p) => p.id === wr.a.part)
    const pb = parts.find((p) => p.id === wr.b.part)
    const a = pa?.sch && pin2dWorld(pa, wr.a.pin)
    const b = pb?.sch && pin2dWorld(pb, wr.b.pin)
    if (!a || !b) continue
    const poly = wirePolyline(a, wr.pts || [], b)
    for (let i = 1; i < poly.length; i++) {
      const [[x0, y0], [x1, y1]] = [poly[i - 1], poly[i]]
      out.push({ x0: Math.min(x0, x1) - 4, x1: Math.max(x0, x1) + 4, y0: Math.min(y0, y1) - 4, y1: Math.max(y0, y1) + 4 })
    }
  }
  return out
}

// view = { x, y, zoom } (centro e zoom do 2D); size = { w, h, right } do ecrã em px (right = faixa
// tapada pelo painel de propriedades), ou null com o 2D escondido
// → { x, y, view }: centro da peça e a vista a usar (a mesma, se a peça já fica visível)
export function schSpot(parts, wires, type, view, size) {
  const right = size?.right || 0
  if (!right) return spotIn(parts, wires, type, view, size)
  // a zona livre é a da esquerda: o centro dela está right/2 px à esquerda do centro do 2D
  const left = { ...view, x: view.x - right / 2 / view.zoom }
  const s = spotIn(parts, wires, type, left, { w: size.w - right, h: size.h })
  return { ...s, view: s.view === left ? view : { ...s.view, x: s.view.x + right / 2 / s.view.zoom } }
}

function spotIn(parts, wires, type, view, size) {
  const { w, h } = view2dInfo(type)
  const obs = obstacles(parts, wires)
  const shown = size?.w > 0 && size?.h > 0
  if (!shown && !obs.length) return { x: 0, y: 0, view }
  if (!shown) return { x: Math.max(...obs.map((o) => o.x1)) + 44 + w / 2, y: Math.min(...obs.map((o) => o.y0)) + GAP + h / 2, view }

  const usable = (zoom) => [Math.max(size.w - 2 * EDGE, size.w / 2) / zoom, Math.max(size.h - 2 * EDGE, size.h / 2) / zoom]
  const [vw, vh] = usable(view.zoom)
  const vis = boxAt(view.x, view.y, vw, vh)
  const free = (x, y) => {
    const b = boxAt(x, y, w, h)
    return !obs.some((o) => hits(b, o))
  }
  // anéis quadrados à volta do centro: o primeiro sítio livre visível, ou o livre mais perto
  const step = Math.max(20, Math.max(vw, vh) / 60)
  const reach = Math.max(vw, vh, ...obs.map((o) => Math.max(Math.abs(o.x0 - view.x), Math.abs(o.x1 - view.x), Math.abs(o.y0 - view.y), Math.abs(o.y1 - view.y)))) + Math.max(w, h)
  const rings = Math.min(400, Math.ceil(reach / step) + 1)
  const visRings = Math.ceil(Math.max(vw, vh) / 2 / step)
  let best = null
  let near = null
  for (let r = 0; r <= rings && !best; r++) {
    if (near && r > visRings) break
    let ringVis = null
    let ringAny = null
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : Math.max(1, 2 * r)) {
        const [x, y] = [view.x + i * step, view.y + j * step]
        const d = i * i + j * j
        const seen = inside(boxAt(x, y, w, h), vis)
        if (seen ? ringVis && d >= ringVis.d : near || (ringAny && d >= ringAny.d)) continue
        if (!free(x, y)) continue
        if (seen) ringVis = { x, y, d }
        else ringAny = { x, y, d }
      }
    }
    best = ringVis
    near ??= ringAny
  }
  if (best) return { x: best.x, y: best.y, view }
  const { x, y } = near || { x: Math.max(...obs.map((o) => o.x1)) + 44 + w / 2, y: view.y }
  // desloca a vista só o necessário (e afasta-a se a peça não couber no ecrã)
  const zoom = Math.min(view.zoom, (view.zoom * vw) / (w + 2 * GAP), (view.zoom * vh) / (h + 2 * GAP))
  const [uw, uh] = usable(zoom)
  const pan = (c, v, full, p) => Math.min(Math.max(c, v + p / 2 - full / 2), v - p / 2 + full / 2)
  return { x, y, view: { ...view, zoom, x: pan(view.x, x, uw, w + 2 * GAP), y: pan(view.y, y, uh, h + 2 * GAP) } }
}
