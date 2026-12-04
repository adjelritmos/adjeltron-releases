// LiPo 2S 500 mAh (56 × 30 × 14 mm): bolsa em manga clara com a etiqueta azul impressa, tampa
// rígida na ponta e os fios vermelho e preto até à ficha JST branca de 2 vias.
import { Box, RBox, Leg, METAL, THREE, useCanvasTexture } from '../kit.jsx'
import def, { MINI } from '@shared/parts/lipo2sMini.js'
import { LipoPack } from './lipo3s.jsx'
import { Badge } from './group-c-ui.jsx'

const { L, H, W, plugX } = MINI
const shade = (c, l) => new THREE.Color(c).offsetHSL(0, 0, l).getStyle()

function drawLabel(ctx, w, h, color) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  // faixa azul com o texto
  ctx.fillStyle = '#1e56d8'
  ctx.fillRect(w * 0.04, h * 0.14, w * 0.92, h * 0.6)
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = 'bold 120px Arial'
  ctx.fillText('LiPo', w * 0.08, h * 0.36)
  ctx.font = 'bold 64px Arial'
  ctx.fillText('7.4V  500mAh', w * 0.08, h * 0.6)
  ctx.textAlign = 'right'
  ctx.font = 'bold 54px Arial'
  ctx.fillText('2S 25C', w * 0.92, h * 0.36)
  ctx.fillStyle = '#1e56d8'
  ctx.textAlign = 'center'
  ctx.font = 'bold 30px Arial'
  ctx.fillText('CHARGE WITH LIPO BALANCE CHARGER · MAX 8.4V', w / 2, h * 0.86)
}

function Model({ part }) {
  const color = part?.config?.color || def.config.color
  const tex = useCanvasTexture((c, w, h) => drawLabel(c, w, h, color), ['lipo2sMini', color], 1024, 540)
  const ty = def.pins[0].pos[1]
  return (
    <group>
      <LipoPack L={L} H={H} W={W} tex={tex} color={shade(color, -0.06)} cap="#d9dde2" />
      {/* fios até à ficha JST */}
      <Leg from={[L / 2 - 0.1, 0.55, -0.1]} to={[plugX - 0.3, ty, -0.1]} r={0.05} color="#d32f2f" />
      <Leg from={[L / 2 - 0.1, 0.55, 0.1]} to={[plugX - 0.3, ty, 0.1]} r={0.05} color="#1a1a1a" />
      <RBox size={[0.5, 0.32, 0.5]} r={0.03} pos={[plugX, ty, 0]} color="#f3f1ea" rough={0.5} />
      {[-0.1, 0.1].map((z) => (
        <Box key={z} size={[0.04, 0.12, 0.08]} pos={[plugX + 0.24, ty, z]} color={METAL.tin} metal={1} rough={0.3} />
      ))}
    </group>
  )
}

function Overlay2D({ info, live }) {
  if (!live) return null
  return <Badge info={info} text={`${String(live.v?.toFixed(1)).replace('.', ',')} V · ${String(live.i).replace('.', ',')} A · ${Math.round(live.charge)}%`} color={live.cell < 3.4 ? '#c62828' : '#f5f5f5'} />
}

export default { type: 'lipo2sMini', Model, Overlay2D }
