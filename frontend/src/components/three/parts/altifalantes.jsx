// Mais altifalantes (shared/parts/altifalantes.js):
//  - redondos Ø 28 / 50 / 57 mm: o modelo do de 40 mm (rfidSom.jsx — cesto, cone de papel, calota,
//    íman de ferrite e placa de terminais) à escala
//  - retangulares finos 20 × 30 e 40 × 28 mm: caixa de plástico preto de cantos boleados com a
//    membrana branca de Mylar à frente (com a cúpula ao centro), o íman por trás e os fios
//    vermelho/preto até à ficha JST-PH de 2 mm
//  - 3 W em caixa: ABS preto de 70 × 31 × 17 mm com as orelhas e os furos dos parafusos, a grelha
//    de rasgos por cima do cone, e os fios com a ficha JST-PH
//  - módulo: placa vermelha com o altifalante de Ø 20 mm, o S8050 (SOT-23), a resistência da base,
//    o díodo e a barra de 3 pinos (SIG, VCC, GND)
import { Box, Cyl, Leg, HeaderPins, THREE, geo, mat, mergedGeo, moldedGeo, roundRectShape, latheGeo, useFrame, useRef, liveOf, METAL, SilkText } from '../kit.jsx'
import { Board, Passive, PinLabels, Sot23 } from './_analogModule.jsx'
import { simRef } from '../../../contexts/simRef.js'
import { toneVoice, pcmVoice } from '../../../functions/audio.js'
import { SpeakerModel, SpeakerOverlay } from './rfidSom.jsx'
import defs, { ROUND, RECT, BOX3W } from '@shared/parts/altifalantes.js'

const DEF = Object.fromEntries(defs.map((d) => [d.type, d]))
const unitBox = () => geo('gull', () => new THREE.BoxGeometry(1, 1, 1))
const freqOf = (id) => (simRef.engine?.snap?.paused ? 0 : liveOf(id)?.freq || 0)
// clips de voz (libs/Talkie.js) a tocar neste altifalante
const pcmOf = (id) => (simRef.engine?.snap?.paused ? null : liveOf(id)?.pcm || null)

// som e vibração da membrana (o grupo `ref` sobe e desce com a nota)
function useVoice(part, ref, amp) {
  useFrame(({ clock }) => {
    const f = freqOf(part.id)
    const vol = liveOf(part.id)?.vol || 0
    const pcm = pcmOf(part.id)
    toneVoice(part.id, f, { vol, kind: 'speaker' })
    pcmVoice(part.id, pcm, { vol })
    if (ref.current) ref.current.position.y = f || pcm ? Math.sin(clock.elapsedTime * (f ? 140 : 97)) * amp * (0.3 + vol) : 0
  })
}

// ---------- redondos (o de 40 mm à escala) ----------
const roundUI = (type) => {
  const { k, ky } = ROUND[type]
  function Model({ part }) {
    return (
      <group scale={[k, ky, k]}>
        <SpeakerModel part={part} />
      </group>
    )
  }
  return { type, Model, Overlay2D: SpeakerOverlay }
}

// ficha JST-PH de 2 pinos (2 mm) com os fios vermelho/preto desde (x0, y0) até à ficha
function PhWires({ def, x0, y0, z0 = 0 }) {
  const px = def.pins[0].pos[0]
  return (
    <group>
      {def.pins.map((p, i) => (
        <Leg key={p.id} from={[x0, y0, z0 + (i - 0.5) * 0.25]} to={[px + 0.3, 0.2, p.pos[2]]} r={0.035} color={i ? '#161616' : '#e53935'} />
      ))}
      {/* corpo da ficha (fêmea, nylon branco) com a abertura dos contactos para −x */}
      <Box size={[0.6, 0.32, 0.48]} pos={[px + 0.25, 0.2, 0]} color="#f2efe6" rough={0.55} />
      <Box size={[0.02, 0.12, 0.34]} pos={[px - 0.05, 0.2, 0]} color="#3a3a3a" rough={0.8} />
    </group>
  )
}

// ---------- retangulares finos ----------
const rectUI = (type) => {
  const { L, W, h } = RECT[type]
  const frame = () => {
    const s = roundRectShape(L, W, 0.25)
    s.holes.push(roundRectShape(L - 0.3, W - 0.3, 0.18))
    return s
  }
  function Model({ part }) {
    const memb = useRef()
    useVoice(part, memb, 0.012)
    return (
      <group>
        {/* íman e copo por trás (por baixo) e a caixa de plástico com a moldura à frente */}
        <Cyl r={Math.min(L, W) * 0.3} h={0.12} pos={[0, 0.06, 0]} color="#bfc4c9" metal={1} rough={0.35} seg={32} />
        <mesh position={[0, 0.1, 0]} castShadow receiveShadow geometry={moldedGeo(`spkRb${L},${W}`, roundRectShape(L, W, 0.25), h - 0.16, 0.02)} material={mat('#151515', 0, 0.55)} />
        <mesh position={[0, h - 0.06, 0]} castShadow geometry={moldedGeo(`spkRf${L},${W}`, frame(), 0.06, 0.01)} material={mat('#1c1c1c', 0, 0.45)} />
        {/* membrana de Mylar (branca, com o rebordo ondulado) e a cúpula central */}
        <group ref={memb}>
          <mesh position={[0, h - 0.055, 0]} geometry={moldedGeo(`spkRm${L},${W}`, roundRectShape(L - 0.3, W - 0.3, 0.18), 0.01, 0)} material={mat('#e9e7e2', 0, 0.45)} />
          <mesh position={[0, h - 0.05, 0]} geometry={latheGeo(`spkRd${W}`, [[0.001, 0.06], [W * 0.12, 0.05], [W * 0.2, 0.02], [W * 0.22, 0]], 28)} material={mat('#d8d6d0', 0, 0.35)} />
        </group>
        <SilkText text="8Ω 1W" pos={[L * 0.32, h + 0.001, W * 0.32]} w={L * 0.18} d={W * 0.08} color="#7a7a7a" font="bold 40px Arial" />
        <PhWires def={DEF[type]} x0={-L / 2 + 0.05} y0={0.2} />
      </group>
    )
  }
  return { type, Model, Overlay2D: SpeakerOverlay }
}

// ---------- 3 W em caixa ----------
const { L: BL, W: BW, H: BH } = BOX3W
const EAR = 0.6 // orelhas de fixação nas pontas (fazem parte dos 70 mm)
const earGeo = () =>
  geo('spk3wEar', () => {
    const s = roundRectShape(EAR * 2, BW * 0.55, 0.22)
    const hole = new THREE.Path()
    hole.absarc(0, 0, 0.16, 0, Math.PI * 2, true)
    s.holes.push(hole)
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false, curveSegments: 12 })
    g.rotateX(-Math.PI / 2)
    g.computeVertexNormals()
    return g
  })
const slotGeo = () =>
  mergedGeo('spk3wSlots', () => Array.from({ length: 11 }, (_, i) => [unitBox(), [(i - 5) * 0.4, 0, 0], [0, 0, 0], [0.16, 0.006, BW * 0.62]]))
function Box3WModel({ part }) {
  const cone = useRef()
  useVoice(part, cone, 0.004)
  const body = BL - 2 * EAR
  return (
    <group>
      <mesh castShadow receiveShadow geometry={moldedGeo('spk3wBody', roundRectShape(body, BW, 0.35), BH, 0.08, 2)} material={mat('#141414', 0, 0.5)} />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (BL / 2 - EAR / 2 - 0.05), 0, 0]} geometry={earGeo()} material={mat('#141414', 0, 0.5)} castShadow />
      ))}
      {/* grelha: rasgos escuros com o cone por baixo (visível pela grelha) */}
      <group ref={cone}>
        <mesh position={[0, BH + 0.002, 0]} geometry={slotGeo()} material={mat('#3a3d42', 0.2, 0.6)} />
      </group>
      <SilkText text="8Ω 3W" pos={[body / 2 - 0.55, BH + 0.002, BW / 2 - 0.3]} w={0.7} d={0.2} color="#6e6e6e" font="bold 40px Arial" />
      {/* os fios saem da ponta ao lado da orelha */}
      <PhWires def={DEF.speaker3w} x0={-body / 2} y0={0.45} z0={1.1} />
    </group>
  )
}

// ---------- módulo ----------
const MT = 0.16
function ModuleModel({ part }) {
  const def = DEF.speakerModule
  return (
    <group>
      <Board x={[-1.6, 1.6]} z={[-1.2, 1.2]} t={MT} color="#c4161c" holes={[[1.2, -0.85, 0.15], [1.2, 0.85, 0.15]]} />
      <HeaderPins pins={def.pins} base={0} up={0.45} />
      <PinLabels pins={def.pins} names={['S', '+', '−']} y={MT} />
      <Sot23 pos={[-0.65, MT, -0.45]} />
      <Passive pos={[-0.65, MT, 0.05]} kind="r" rotY={Math.PI / 2} />
      <Passive pos={[-0.65, MT, 0.5]} kind="d" rotY={Math.PI / 2} />
      {/* altifalante de Ø 20 mm colado à placa (cone para cima) */}
      <group position={[0.45, MT, 0]} scale={[0.5, 0.42, 0.5]}>
        <SpeakerModel part={part} />
      </group>
    </group>
  )
}

export default [
  roundUI('speaker28'),
  roundUI('speaker50'),
  roundUI('speaker57'),
  rectUI('speaker2030'),
  rectUI('speaker4028'),
  { type: 'speaker3w', Model: Box3WModel, Overlay2D: SpeakerOverlay },
  { type: 'speakerModule', Model: ModuleModel, Overlay2D: SpeakerOverlay },
]
