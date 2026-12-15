// LiPo 1S de bolsa (ex.: 103450, 3,7 V 2000 mAh) com as medidas da config: bolsa de alumínio
// prateada com o rótulo impresso (código, energia, tensão e capacidade calculados das medidas), fita
// amarela nos bordos dobrados e na cabeça (por cima da placa de proteção), fios vermelho e preto até
// à ficha JST-PH branca de 2 vias. Origem na ponta dos fios; o corpo vai de x = −L a 0.
import { useMemo } from 'react'
import { Box, RBox, Leg, METAL, THREE, useCanvasTexture } from '../kit.jsx'
import def, { bolsaDims, bolsaMah, bolsaCode, BOLSA_PLUG_X } from '@shared/parts/lipoBolsa.js'
import { Badge } from './group-c-ui.jsx'

const HEAD = 0.6 // cm: cabeça com a placa de proteção (sem rótulo)

function drawLabel(ctx, w, h, code, mAh) {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#eceef0')
  g.addColorStop(0.5, '#f7f8f9')
  g.addColorStop(1, '#e3e6e9')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  const wh = ((3.7 * mAh) / 1000).toFixed(1)
  const lines = [`−  JH ${code} ${wh}Wh`, `+  3.7V ${mAh}mAh 240531`]
  ctx.fillStyle = '#2b2f33'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  // o maior tipo de letra que cabe em 86 % da largura e em 2 linhas
  let px = Math.min(h * 0.24, 140)
  ctx.font = `${px}px "Courier New", monospace`
  const wide = Math.max(...lines.map((l) => ctx.measureText(l).width))
  if (wide > w * 0.86) px *= (w * 0.86) / wide
  ctx.font = `${px}px "Courier New", monospace`
  const x0 = w * 0.07
  lines.forEach((l, i) => ctx.fillText(l, x0, h / 2 + (i - 0.5) * px * 1.35))
}

function Model({ part }) {
  const c = part?.config || def.config
  const { T, W, L } = bolsaDims(c)
  const mAh = bolsaMah(c)
  const code = bolsaCode(c)
  const tape = c.color || def.config.color
  const lw = Math.max(0.4, L - HEAD - 0.35)
  const ld = Math.max(0.4, W - 0.4)
  const px = [1024, Math.max(64, Math.round((1024 * ld) / lw))]
  const tex = useCanvasTexture((ctx, w, h) => drawLabel(ctx, w, h, code, mAh), ['lipoBolsa', code, mAh, px[1]], px[0], px[1])
  const label = useMemo(() => new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3 }), [tex])
  const r = Math.min(0.12, T * 0.3)
  const ty = def.pins[0].pos[1]
  const exitZ = -W / 2 + Math.min(0.5, W * 0.2) // os fios saem junto a um canto, como na célula real
  const exitY = T * 0.5
  return (
    <group>
      {/* bolsa (alumínio laminado) */}
      <RBox size={[L - HEAD, T, W]} r={r} pos={[-(L + HEAD) / 2, T / 2, 0]} color="#c9cdd2" metal={0.6} rough={0.35} />
      {/* rótulo em cima e o verso liso */}
      <mesh position={[-(L + HEAD) / 2 - 0.05, T + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} material={label}>
        <planeGeometry args={[lw, ld]} />
      </mesh>
      {/* fita amarela nos bordos dobrados (lados compridos) e a cobrir a cabeça com a proteção */}
      {[-1, 1].map((s) => (
        <Box key={s} size={[L - HEAD, T * 0.92, 0.1]} pos={[-(L + HEAD) / 2, T / 2, s * (W / 2 - 0.03)]} color={tape} rough={0.3} />
      ))}
      <RBox size={[HEAD, T * 0.8, W - 0.12]} r={Math.min(0.1, T * 0.25)} pos={[-HEAD / 2, T * 0.42, 0]} color={tape} rough={0.3} />
      {/* fios até à ficha JST-PH (um pouco soltos: dobram no meio) */}
      {[
        ['#d32f2f', -0.1],
        ['#1a1a1a', 0.1],
      ].map(([col, dz]) => {
        const a = [0, exitY, exitZ + dz * 0.6]
        const m = [1.3, Math.max(0.12, exitY * 0.5), exitZ * 0.4 + dz]
        const b = [BOLSA_PLUG_X - 0.3, ty, dz]
        return (
          <group key={col}>
            <Leg from={a} to={m} r={0.04} color={col} />
            <Leg from={m} to={b} r={0.04} color={col} />
          </group>
        )
      })}
      {/* ficha JST-PH branca (2 vias, passo 2 mm) com os contactos */}
      <RBox size={[0.6, 0.45, 0.6]} r={0.03} pos={[BOLSA_PLUG_X - 0.15, ty, 0]} color="#f3f1ea" rough={0.5} />
      <Box size={[0.3, 0.05, 0.4]} pos={[BOLSA_PLUG_X - 0.15, ty + 0.24, 0]} color="#e6e3da" rough={0.5} />
      {[-0.1, 0.1].map((z) => (
        <Box key={z} size={[0.04, 0.12, 0.08]} pos={[BOLSA_PLUG_X + 0.16, ty, z]} color={METAL.tin} metal={1} rough={0.3} />
      ))}
    </group>
  )
}

function Overlay2D({ info, live }) {
  if (!live) return null
  return <Badge info={info} text={live.cut ? 'PROT.' : `${String(live.v?.toFixed(2)).replace('.', ',')} V · ${String(live.i).replace('.', ',')} A · ${Math.round(live.charge)}%`} color={live.cut || live.v < 3.3 ? '#c62828' : '#f5f5f5'} />
}

export default { type: 'lipoBolsa', Model, Overlay2D }
