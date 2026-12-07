// Kit RFID (leitor RC522 azul com a antena impressa, cartão branco ISO e porta-chaves azul em
// gota com argola), altifalante de 8 Ω (cesto de aço, cone de papel, calota e íman de ferrite)
// e fechadura elétrica de 12 V (corpo de inox com abas de fixação, trinco de latão em rampa que
// recolhe com live.x, fios vermelho/preto com ficha JST-XH) e a chapa do trinco em L.
import { Box, Cyl, Leg, HeaderPins, GlowLed, Crystal, Chip, SilkText, THREE, geo, mat, mergedGeo, moldedGeo, roundRectShape, latheGeo, useFrame, useRef, liveOf, METAL } from '../kit.jsx'
import { PcbPlate, Smds } from './_boardKit.jsx'
import { simRef } from '../../../contexts/simRef.js'
import { toneVoice, pcmVoice } from '../../../functions/audio.js'
import rfidDefs from '@shared/parts/rfid.js'
import somDefs from '@shared/parts/somFechadura.js'

const DEF = Object.fromEntries([...rfidDefs, ...somDefs].map((d) => [d.type, d]))
const unitBox = () => geo('gull', () => new THREE.BoxGeometry(1, 1, 1))

// ---------------- leitor RC522 ----------------
const RW = 6.0
const RD = 3.9
const RT = 0.16
const R_HOLES = [[-2.65, -1.6, 0.16], [-2.65, 1.6, 0.16], [2.55, -1.6, 0.16], [2.55, 1.6, 0.16]]
// antena: espiras retangulares de cantos redondos (cobre por baixo do verniz azul)
const antennaGeo = () =>
  mergedGeo('rc522Ant', () => {
    const out = []
    for (let k = 0; k < 4; k++) {
      const w = 3.9 - k * 0.22
      const d = 2.6 - k * 0.2 // (entre os furos de fixação)
      const s = roundRectShape(w, d, 0.45 - k * 0.05)
      s.holes.push(roundRectShape(w - 0.1, d - 0.1, 0.4 - k * 0.05))
      out.push([moldedGeo(`rc522AntT${k}`, s, 0.012, 0), [0.75, RT, 0]])
    }
    return out
  })
// serigrafia das ondas: ponto ao centro da antena e 5 arcos de cada lado, cada vez maiores
const wavesGeo = () =>
  mergedGeo('rc522Waves', () => {
    const out = [[geo('rc522Dot', () => new THREE.CircleGeometry(0.06, 20).rotateX(-Math.PI / 2)), [0.75, RT + 0.004, 0]]]
    for (let k = 0; k < 5; k++) {
      const r = 0.24 + k * 0.27
      const a = 0.72 // meia abertura (rad)
      for (const c of [0, Math.PI]) out.push([geo(`rc522Arc${k},${c}`, () => new THREE.RingGeometry(r - 0.022, r + 0.022, 28, 1, c - a, 2 * a).rotateX(-Math.PI / 2)), [0.75, RT + 0.004, 0]])
    }
    return out
  })
const RC_SMDS = [[-1.25, -0.9, 0, 'C'], [-1.25, 0.9, 0, 'C'], [-1.35, -1.35, 1, 'r'], [-1.35, 1.35, 1, 'r'], [-1.65, -0.25, 1, 'C'], [-1.65, 0.3, 1, 'C'], [-1.75, -1.35, 1, 'K'], [-1.75, 1.35, 1, 'K'], [-2.0, -1.25, 0, 'r']]
function RC522Model({ part }) {
  return (
    <group>
      <PcbPlate id="rc522" w={RW} d={RD} t={RT} r={0.12} holes={R_HOLES} color="#1f4fc4" />
      <mesh geometry={antennaGeo()} material={mat('#3f74e0', 0.2, 0.45)} />
      <mesh geometry={wavesGeo()} material={mat('#f2f4f7', 0, 0.6)} />
      {/* MFRC522 (QFN-32), cristal de 27,12 MHz e passivos */}
      <Chip pos={[-1.2, RT, 0]} size={[0.5, 0.09, 0.5]} pkg="qfn" n={8} label="MFRC522" />
      <Crystal pos={[-1.95, RT, 0.75]} rotY={Math.PI / 2} l={1.05} h={0.33} d={0.42} />
      <Smds id="rc522" y={RT} items={RC_SMDS} />
      <GlowLed pos={[-2.05, RT + 0.04, -0.75]} size={[0.16, 0.08, 0.1]} color="#ff3030" read={() => (liveOf(part.id)?.powered ? 1 : 0)} />
      <SilkText text="RFID-RC522" pos={[0.75, RT + 0.014, 1.75]} w={1.9} d={0.32} />
      <SilkText text="SDA SCK MOSI MISO IRQ GND RST 3.3V" pos={[-2.38, RT + 0.014, 0]} w={1.95} d={0.2} rotY={-Math.PI / 2} font="bold 22px Arial" px={[512, 48]} />
      <HeaderPins pins={DEF.mfrc522.pins} base={0} up={0.45} />
    </group>
  )
}
const near = (live) => live?.near
function RC522Overlay({ info, live }) {
  if (!live) return null
  const txt = live.damaged ? 'queimado' : !live.powered ? null : live.near ? `📶 ${live.near}` : live.last ? `último: ${live.last}` : null
  if (!txt) return null
  const [x, y] = info.project([0.75, 0.3, 0])
  const w = txt.length * 6.2 + 14
  return (
    <g transform={`translate(${x}, ${y - info.h / 2 - 4})`} pointerEvents="none">
      <rect x={-w / 2} y={-9} width={w} height={17} rx={8} fill={live.damaged ? '#b91c1c' : near(live) ? '#2563eb' : '#334155'} opacity={0.94} />
      <text textAnchor="middle" y={4} fontSize={10.5} fill="#fff" fontWeight="700">
        {txt}
      </text>
    </g>
  )
}

// ---------------- cartão e porta-chaves ----------------
function CardModel({ part }) {
  const glow = useRef()
  useFrame(() => {
    if (glow.current) glow.current.visible = !!liveOf(part.id)?.near
  })
  return (
    <group>
      <mesh geometry={moldedGeo('rfidCard', roundRectShape(8.56, 5.4, 0.32), 0.08, 0.01)} material={mat('#f4f4f1', 0, 0.35)} castShadow receiveShadow />
      {/* realce quando está no campo do leitor */}
      <mesh ref={glow} position={[0, 0.085, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[1.0, 1.25, 40]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.55} toneMapped={false} />
      </mesh>
    </group>
  )
}
// gota com a ponta arredondada para a argola (+z) e o furo
const tagShape = () => {
  const s = new THREE.Shape()
  s.moveTo(-1.55, 0.4)
  s.absarc(0, 0.4, 1.55, Math.PI, 2 * Math.PI, true)
  s.bezierCurveTo(1.55, -1.0, 0.75, -1.4, 0.55, -1.75)
  s.absarc(0, -1.75, 0.55, 0, Math.PI, true)
  s.bezierCurveTo(-0.75, -1.4, -1.55, -1.0, -1.55, 0.4)
  const h = new THREE.Path()
  h.absarc(0, -1.72, 0.27, 0, Math.PI * 2, false)
  s.holes.push(h)
  return s
}
function TagModel({ part }) {
  const glow = useRef()
  useFrame(() => {
    if (glow.current) glow.current.visible = !!liveOf(part.id)?.near
  })
  return (
    <group position={[0, 0, -0.2]}>
      <mesh geometry={moldedGeo('rfidTag', tagShape(), 0.5, 0.12, 3)} material={mat('#2346c4', 0, 0.42)} castShadow receiveShadow />
      {/* rebaixo da face (onde vai o autocolante) */}
      <mesh position={[0, 0.505, 0.55]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.05, 36]} />
        <meshStandardMaterial color="#2a50d0" roughness={0.6} />
      </mesh>
      {/* argola de aço */}
      <mesh position={[0, 0.25, 2.6]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.95, 0.06, 10, 40]} />
        <meshStandardMaterial color="#cfd3d8" metalness={1} roughness={0.25} />
      </mesh>
      <mesh ref={glow} position={[0, 0.52, 0.4]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.6, 0.78, 32]} />
        <meshBasicMaterial color="#93c5fd" transparent opacity={0.7} toneMapped={false} />
      </mesh>
    </group>
  )
}

// ---------------- altifalante ----------------
const freqOf = (id) => (simRef.engine?.snap?.paused ? 0 : liveOf(id)?.freq || 0)
// clips de voz (libs/Talkie.js) a tocar neste altifalante
const pcmOf = (id) => (simRef.engine?.snap?.paused ? null : liveOf(id)?.pcm || null)
// cesto de chapa (perfil), cone de papel, rebordo de espuma, calota
const basketGeo = () => latheGeo('spkBasket', [[0.55, 0.62], [0.62, 0.62], [1.6, 1.45], [2.0, 1.62], [2.0, 1.7], [1.92, 1.7], [1.55, 1.52], [0.58, 0.7]], 40)
const coneGeo = () => latheGeo('spkCone', [[0.42, 1.12], [0.9, 1.25], [1.45, 1.47], [1.72, 1.6], [1.74, 1.6]], 40)
const surroundGeo = () => latheGeo('spkSurr', [[1.7, 1.6], [1.8, 1.66], [1.9, 1.62], [1.94, 1.62]], 40)
const capGeo = () => latheGeo('spkCap', [[0.001, 1.3], [0.2, 1.28], [0.38, 1.2], [0.44, 1.12]], 24)
export function SpeakerModel({ part }) {
  const cone = useRef()
  useFrame(({ clock }) => {
    const f = freqOf(part.id)
    const vol = liveOf(part.id)?.vol || 0
    const pcm = pcmOf(part.id)
    toneVoice(part.id, f, { vol, kind: 'speaker' })
    pcmVoice(part.id, pcm, { vol })
    if (cone.current) cone.current.position.y = f || pcm ? Math.sin(clock.elapsedTime * (f ? 140 : 97)) * 0.02 * (0.3 + vol) : 0
  })
  return (
    <group>
      {/* íman de ferrite entre duas placas de aço */}
      <Cyl r={1.0} h={0.08} pos={[0, 0.04, 0]} color="#bfc4c9" metal={1} rough={0.35} seg={36} />
      <Cyl r={1.0} h={0.42} pos={[0, 0.29, 0]} color="#1b1b1b" rough={0.7} seg={36} />
      <Cyl r={1.0} h={0.08} pos={[0, 0.54, 0]} color="#bfc4c9" metal={1} rough={0.35} seg={36} />
      <mesh geometry={basketGeo()} material={mat('#26292d', 0.6, 0.45, { side: THREE.DoubleSide })} castShadow receiveShadow />
      <group ref={cone}>
        <mesh geometry={coneGeo()} material={mat('#3a3a3a', 0, 0.85, { side: THREE.DoubleSide })} />
        <mesh geometry={surroundGeo()} material={mat('#1d1d1d', 0, 0.9, { side: THREE.DoubleSide })} />
        <mesh geometry={capGeo()} material={mat('#202020', 0, 0.5, { side: THREE.DoubleSide })} />
      </group>
      {/* placa de terminais (fenólica) rebitada à parede do cesto, com os dois terminais de estanho
          (marca vermelha no +) e os fios entrançados até ao cone */}
      <Box size={[1.28, 0.06, 0.95]} pos={[-1.46, 0.92, 0]} color="#b08a4a" rough={0.7} />
      <Box size={[0.36, 0.2, 0.5]} pos={[-1.02, 0.85, 0]} color="#26292d" metal={0.6} rough={0.45} />
      {[-0.3, 0.3].map((z) => (
        <group key={z}>
          <Box size={[0.42, 0.04, 0.14]} pos={[-1.95, 0.97, z]} color={METAL.tin} metal={1} rough={0.3} />
          <Cyl r={0.07} h={0.05} pos={[-1.72, 0.975, z]} color={METAL.tin} metal={1} rough={0.3} seg={12} />
          <Leg from={[-1.72, 0.98, z]} to={[-1.08, 1.1, z * 0.6]} r={0.03} color="#c58a4a" />
        </group>
      ))}
      <Cyl r={0.09} h={0.05} pos={[-1.2, 0.965, 0]} color="#bfc4c9" metal={1} rough={0.3} seg={14} />
      <Box size={[0.14, 0.02, 0.14]} pos={[-1.55, 0.955, -0.3]} color="#d32f2f" />
    </group>
  )
}
export function SpeakerOverlay({ part, info, live }) {
  const paused = simRef.engine?.snap?.paused
  const f = paused ? 0 : live?.freq || 0
  const pcm = paused ? null : live?.pcm
  toneVoice(part.id, f, { vol: live?.vol || 0, kind: 'speaker' })
  pcmVoice(part.id, pcm, { vol: live?.vol || 0 })
  if (!f && !pcm?.length) return null
  const txt = f ? `🔊 ${Math.round(f)} Hz` : '🔊 Talkie'
  const w = txt.length * 6.5 + 14
  return (
    <g transform={`translate(0, ${-info.h / 2 - 12})`} pointerEvents="none">
      <rect x={-w / 2} y={-9} width={w} height={17} rx={8} fill="#7c3aed" opacity={0.94} />
      <text textAnchor="middle" y={4} fontSize={11} fill="#fff" fontWeight="700">
        {txt}
      </text>
    </g>
  )
}

// ---------------- fechadura elétrica ----------------
const BOLT = 1.0 // quanto o trinco sai pela frente (cm) com live.x = 0
// trinco de latão: secção no plano xy com a face em rampa à frente, extrudido em z
const boltGeo = () =>
  geo('lockBolt', () => {
    const s = new THREE.Shape()
    s.moveTo(-1.6, 0)
    s.lineTo(0.35, 0)
    s.lineTo(1.0, 0.55)
    s.lineTo(1.0, 1.15)
    s.lineTo(-1.6, 1.15)
    s.lineTo(-1.6, 0)
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 })
    g.translate(0, 0, -0.6)
    g.computeVertexNormals()
    return g
  })
// base com as duas abas de fixação (rasgos ovais) e o corpo de chapa dobrada
const lockFlangeGeo = () =>
  geo('lockFlange', () => {
    const s = roundRectShape(5.4, 4.1, 0.12)
    for (const x of [-1.9, 1.9])
      for (const z of [-1.75, 1.75]) {
        const h = new THREE.Path()
        h.absellipse(x, z, 0.32, 0.14, 0, Math.PI * 2, false, 0)
        s.holes.push(h)
      }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    g.computeVertexNormals()
    return g
  })
function LockModel({ part }) {
  const bolt = useRef()
  useFrame(() => {
    const x = liveOf(part.id)?.x || 0
    // fechada: a ponta fica BOLT cm à frente da face (x = 2,7); aberta: só ~1 mm de fora
    if (bolt.current) bolt.current.position.x = 2.7 - (BOLT - 0.1) * x
  })
  const steel = mat('#c8ccd0', 1, 0.3)
  return (
    <group>
      <mesh geometry={lockFlangeGeo()} material={steel} castShadow receiveShadow />
      {/* corpo: caixa de chapa inox (topo, lados e traseira) */}
      <mesh geometry={unitBox()} material={steel} position={[0, 1.4, 0]} scale={[5.4, 2.6, 2.9]} castShadow receiveShadow />
      {/* janela do trinco na frente e o rasgo da patilha no topo */}
      <Box size={[0.02, 1.25, 1.3]} pos={[2.711, 0.75, 0]} color="#2a2a2a" rough={0.9} />
      <Box size={[0.7, 0.02, 0.45]} pos={[-0.3, 2.711, 0]} color="#2a2a2a" rough={0.9} />
      {/* parafusos de cruz do topo */}
      {[-1.6, 1.6].map((x) => (
        <group key={x} position={[x, 2.7, 0.9]}>
          <Cyl r={0.2} h={0.1} pos={[0, 0.05, 0]} color="#d6d9dc" metal={1} rough={0.25} seg={20} />
          <Box size={[0.26, 0.03, 0.05]} pos={[0, 0.1, 0]} color="#7b8086" metal={1} rough={0.4} />
          <Box size={[0.05, 0.03, 0.26]} pos={[0, 0.1, 0]} color="#7b8086" metal={1} rough={0.4} />
        </group>
      ))}
      {/* marcação estampada */}
      <SilkText lines={[{ text: 'DC 12V  0.5A', font: 'bold 34px Arial' }]} pos={[0.2, 2.712, -0.6]} w={2.2} d={0.3} color="#8a8f95" />
      {/* trinco de latão (recolhe para dentro com corrente) */}
      <group ref={bolt} position={[2.7, 0.1, 0]}>
        <mesh geometry={boltGeo()} material={mat('#c9a24a', 1, 0.32)} castShadow />
      </group>
      {/* fios e ficha JST-XH */}
      {DEF.fechaduraEletrica.pins.map((p, i) => (
        <Leg key={p.id} from={[-2.7, 0.55, (i - 0.5) * 0.35]} to={[-3.45, 0.4, p.pos[2]]} r={0.045} color={i ? '#161616' : '#e53935'} />
      ))}
      <Box size={[0.5, 0.42, 0.62]} pos={[-3.55, 0.35, 0]} color="#f2efe6" rough={0.55} />
    </group>
  )
}
function LockOverlay({ info, live }) {
  if (!live) return null
  const txt = live.open ? `aberta ${(live.i * 1000).toFixed(0)} mA` : 'trancada'
  const [x, y] = info.project([0, 0, 0])
  return (
    <text x={x} y={y - 22} textAnchor="middle" fontSize={10} fontWeight="700" fill={live.open ? '#22c55e' : '#f59e0b'} stroke="#000" strokeWidth={2.5} paintOrder="stroke" pointerEvents="none">
      {live.open ? '🔓 ' : '🔒 '}
      {txt}
    </text>
  )
}

// ---------------- chapa do trinco ----------------
const strikeBaseGeo = () =>
  geo('strikeBase', () => {
    const s = roundRectShape(3.0, 2.4, 0.12)
    for (const x of [-0.85, 0.85]) {
      const h = new THREE.Path()
      h.absarc(x, 0.35, 0.2, 0, Math.PI * 2, false)
      s.holes.push(h)
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    g.computeVertexNormals()
    return g
  })
const strikeWallGeo = () =>
  geo('strikeWall', () => {
    const s = roundRectShape(3.0, 2.5, 0.12)
    s.holes.push(roundRectShape(1.35, 1.35, 0.06))
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false })
    g.computeVertexNormals()
    return g
  })
function StrikeModel() {
  const steel = mat('#c8ccd0', 1, 0.3)
  return (
    <group>
      <mesh geometry={strikeBaseGeo()} material={steel} castShadow receiveShadow />
      <mesh geometry={strikeWallGeo()} material={steel} position={[0, 1.25, -1.2]} castShadow receiveShadow />
    </group>
  )
}

export default [
  { type: 'mfrc522', Model: RC522Model, Overlay2D: RC522Overlay },
  { type: 'rfidCard', Model: CardModel },
  { type: 'rfidTag', Model: TagModel },
  { type: 'speaker', Model: SpeakerModel, Overlay2D: SpeakerOverlay },
  { type: 'fechaduraEletrica', Model: LockModel, Overlay2D: LockOverlay },
  { type: 'chapaFechadura', Model: StrikeModel },
]
