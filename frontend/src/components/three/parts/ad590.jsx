// AD590 na lata metálica TO-52 (Ø 4,7 mm): flange com a patilha de referência, tampa niquelada
// com a marcação e as duas pernas (+ e −) dobradas para o passo de 2,54 mm da breadboard.
import { Cyl, Box, Leg, useCanvasTexture } from '../kit.jsx'
import def from '@shared/parts/ad590.js'
import def3 from '@shared/parts/ad590c.js'

// pernas da lata (círculo de 2,54 mm): duas (+ e −) ou três (a da caixa por trás, junto à patilha)
function Model({ part }) {
  const PINS = (part?.type === 'ad590c' ? def3 : def).pins.map((p) => p.pos)
  const label = useCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#c9ccd0'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#2b2d30'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 46px Arial'
      ctx.fillText('AD590', w / 2, h * 0.4)
      ctx.font = '34px Arial'
      ctx.fillText('JH', w / 2, h * 0.74)
    },
    ['ad590-top'],
    256,
    256,
  )
  return (
    <group>
      {/* pernas: da base da lata (círculo de 2,54 mm) até aos furos da breadboard */}
      {PINS.map((p, i) => (
        <group key={i}>
          <Leg from={[p[0], 0, p[2]]} to={[p[0], 0.45, p[2]]} r={0.022} metal />
          {/* (a da caixa sai do lado de trás do círculo das pernas) */}
          <Leg from={[p[0], 0.45, p[2]]} to={p[2] === 0 && PINS.length === 3 ? [-0.127, 0.72, 0] : [0, 0.72, p[2] * 0.5]} r={0.022} metal />
        </group>
      ))}
      {/* flange e patilha (marca a perna da caixa / +) */}
      <Cyl r={0.275} h={0.06} pos={[0, 0.75, 0]} color="#bfc3c8" metal={0.9} rough={0.3} seg={32} />
      <Box size={[0.09, 0.06, 0.07]} pos={[0.3, 0.75, -0.12]} color="#bfc3c8" metal={0.9} rough={0.3} />
      {/* lata */}
      <Cyl r={0.235} h={0.34} pos={[0, 0.95, 0]} color="#c9ccd0" metal={0.95} rough={0.25} seg={32} />
      <mesh position={[0, 1.121, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.22, 32]} />
        <meshStandardMaterial map={label} metalness={0.6} roughness={0.35} />
      </mesh>
    </group>
  )
}

export default { type: 'ad590', Model }
export const ad590c = { type: 'ad590c', Model }
