// Trimpot Bourns 3296W: caixa azul com a marcação em relevo (BOURNS / 3296 / código do valor e o
// símbolo com o CW), parafuso de latão com fenda que roda com as voltas, três pinos a 2,54 mm.
import { Box, Cyl, Leg, inputOf, useFrame, useRef, useCanvasTexture } from '../kit.jsx'
import def, { TRIM, trimCode } from '@shared/parts/trimpot3296.js'

const BLUE = '#1f4fae'

function Model({ part }) {
  const screw = useRef()
  const code = trimCode(Number(part.config?.ohms) || 10000)
  const face = useCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = BLUE
      ctx.fillRect(0, 0, w, h)
      // relevo: o mesmo azul um pouco mais claro com uma sombra
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const emb = (t, y, px) => {
        ctx.font = `bold ${px}px Arial`
        ctx.fillStyle = '#163b85'
        ctx.fillText(t, w / 2 + 2, y + 2)
        ctx.fillStyle = '#3a6cc9'
        ctx.fillText(t, w / 2, y)
      }
      emb('BOURNS', h * 0.17, 44)
      emb('3296', h * 0.4, 62)
      emb(code, h * 0.62, 46)
      ctx.font = '26px Arial'
      ctx.fillStyle = '#3a6cc9'
      ctx.fillText('3 ⌇⌇⌇⌇ 1', w / 2, h * 0.82)
      ctx.fillText('CW      2', w / 2, h * 0.92)
    },
    [`trim3296-${code}`],
    256,
    272,
  )
  useFrame(() => {
    const v = Number(inputOf(part.id).value ?? part.config?.value ?? 12.5)
    if (screw.current) screw.current.rotation.y = -v * 2 * Math.PI
  })
  const y0 = TRIM.LIFT
  return (
    <group>
      {def.pins.map((p) => (
        <Leg key={p.id} from={[0, 0, p.pos[2]]} to={[0, y0 + 0.05, p.pos[2]]} r={0.025} metal />
      ))}
      <Box size={[TRIM.D, TRIM.H, TRIM.W]} pos={[0, y0 + TRIM.H / 2, 0]} color={BLUE} rough={0.55} />
      {/* marcação nas duas faces largas (±x) */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * (TRIM.D / 2 + 0.002), y0 + TRIM.H / 2, 0]} rotation={[0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
          <planeGeometry args={[TRIM.W * 0.96, TRIM.H * 0.96]} />
          <meshStandardMaterial map={face} roughness={0.55} />
        </mesh>
      ))}
      {/* parafuso de latão com fenda, no canto de cima (lado do pino 3) */}
      <group ref={screw} position={[0, y0 + TRIM.H, -(TRIM.W / 2 - 0.2)]}>
        <Cyl r={0.12} h={0.1} pos={[0, 0.05, 0]} color="#c9a227" metal={0.85} rough={0.3} seg={20} />
        <Box size={[0.25, 0.035, 0.04]} pos={[0, 0.1, 0]} color="#5e4a12" metal={0.5} rough={0.5} />
      </group>
    </group>
  )
}

export default { type: 'trimpot3296', Model }
