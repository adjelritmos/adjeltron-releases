// ESP32-CAM da AI-Thinker (shared/parts/esp32cam.js), sozinha ou encaixada na base ESP32-CAM-MB:
//  - por cima: ranhura microSD niquelada (cartão a sair por −x), câmara OV2640 (módulo preto de
//    8 × 8 mm com a objetiva) pousada nela, fita flexível laranja dobrada até ao conector FPC
//    branco de patilha preta, LED de flash 5050 no canto, transístor do flash e passivos
//  - por baixo: módulo ESP32-S com a blindagem, LED vermelho (GPIO33) e o botão RST
//  - base MB: placa preta com duas barras fêmea de 8 pinos, CH340, micro-USB e botões IO0 e RST
import { GlowLed, useCanvasTexture, eng, liveOf, EspModule, MicroUsb, TactSwitch, Chip, Box, RBox, Cyl, mat, geo, mergedGeo, bentStripGeo, THREE, METAL } from '../kit.jsx'
import { PcbPlate, PlatedHoles, PinBlocks, Smds, Sot23, Sot223 } from './_boardKit.jsx'
import { ESPCAM as C, esp32cam } from '@shared/parts/esp32cam.js'
import { CAMERA_LENS } from '@shared/cameras.js'
import { Glow2D } from './group-c-ui.jsx'

const HOLES = esp32cam.pins.map((p) => [p.pos[0], p.pos[2]])
const unitBox = () => geo('gull', () => new THREE.BoxGeometry(1, 1, 1))
const SILK = (id) => (id.startsWith('GND') ? 'GND' : id === 'GPIO3' ? 'U0R' : id === 'GPIO1' ? 'U0T' : id.replace('GPIO', 'IO'))
const LENS_X = CAMERA_LENS.esp32cam[0]
const FLASH = [1.62, -0.72]
const SMDS = [
  [0.95, 0.75, 1, 'c'], [0.95, 0.5, 1, 'r'], [1.18, 0.75, 1, 'r'], [1.18, 0.5, 1, 'c'], [1.42, 0.62, 1, 'c'], [0.95, -0.72, 1, 'r'],
  [1.18, -0.78, 1, 'c'], [0.95, -0.4, 0, 'r'], [1.75, 0.5, 1, 'C'],
]

const out = (n, activeLow) => () => {
  const e = eng()
  const p = e?.arduinoRunning() && e.pins[n]
  if (!p || p.mode !== 'OUTPUT') return 0
  const v = p.pwm ? p.duty : p.out
  return activeLow ? 1 - v : v
}
const flash = out(4)

function silk(items, W, D, px) {
  return (ctx) => {
    ctx.fillStyle = '#f4f4f4'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const { t, x, z, rot = -Math.PI / 2, size = 0.075 } of items) {
      ctx.save()
      ctx.translate((x + W / 2) * px, (z + D / 2) * px)
      ctx.rotate(rot)
      ctx.font = `bold ${Math.round(size * px)}px Arial`
      ctx.fillText(t, 0, 0)
      ctx.restore()
    }
  }
}
const Silk = ({ id, items, W, D, y, px = 220 }) => {
  const tex = useCanvasTexture(silk(items, W, D, px), [id], Math.round(W * px), Math.round(D * px))
  return (
    <mesh position={[0, y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[W, D]} />
      <meshBasicMaterial map={tex} transparent />
    </mesh>
  )
}
const BOARD_SILK = [
  ...esp32cam.pins.map((p) => ({ t: SILK(p.id), x: p.pos[0], z: p.pos[2] - Math.sign(p.pos[2]) * 0.17, size: 0.07 })),
  { t: 'ESP32-CAM', x: 1.82, z: 0.05, size: 0.17 },
]

// placa com a face de baixo em y = by
function Board({ id, by }) {
  const top = by + C.T
  const sd = top + 0.17 // face de cima da ranhura
  return (
    <group>
      <PcbPlate id="espcam" w={C.W} d={C.D} t={C.T} y={by} r={0.04} color="#101012" />
      <Silk id="espcam" items={BOARD_SILK} W={C.W} D={C.D} y={top} />
      <PlatedHoles id="espcam" pts={HOLES} y={top} r={0.085} />
      {/* ranhura microSD: chapa niquelada com as janelas das molas, e o cartão meio de fora */}
      <Box size={[1.42, 0.16, 1.44]} pos={[-1.2, top + 0.085, 0]} color="#c9cdd2" metal={1} rough={0.3} />
      <mesh position={[-1.2, sd + 0.001, 0]} geometry={mergedGeo('espcamSdWin', () => [-0.45, -0.15, 0.15, 0.45].map((z) => [unitBox(), [0.42, 0, z], [0, 0, 0], [0.3, 0.006, 0.07]]))} material={mat('#6d7278', 0.6, 0.5)} />
      <Box size={[0.3, 0.08, 1.1]} pos={[-2.0, top + 0.08, 0]} color="#1a1a1a" rough={0.5} />
      {/* conector FPC de 24 vias: corpo branco e patilha preta */}
      <RBox size={[0.3, 0.14, 1.6]} r={0.02} pos={[0.42, top + 0.07, 0]} color="#ebe7dd" rough={0.55} />
      <RBox size={[0.14, 0.07, 1.62]} r={0.015} pos={[0.3, top + 0.16, 0]} color="#1b1b1b" rough={0.5} />
      <mesh position={[0.6, top + 0.012, 0]} geometry={mergedGeo('espcamFpc', () => Array.from({ length: 24 }, (_, i) => [unitBox(), [0, 0, (i - 11.5) * 0.05], [0, 0, 0], [0.1, 0.02, 0.025]]))} material={mat(METAL.tin, 1, 0.3)} />
      {/* fita flexível do sensor: sai do conector e dobra-se para cima da ranhura */}
      <mesh geometry={bentStripGeo(`espcamFlex${by}`, [[0.3, top + 0.11], [0.05, top + 0.14], [-0.12, sd + 0.03], [-0.5, sd + 0.035], [LENS_X - 0.3, sd + 0.035]], 0.014, 0.72)} material={mat('#c9761a', 0.1, 0.4, { side: THREE.DoubleSide })} castShadow />
      <Camera y={sd + 0.045} />
      {/* flash 5050: corpo branco com o fósforo amarelo redondo */}
      <RBox size={[0.5, 0.14, 0.5]} r={0.02} pos={[FLASH[0], top + 0.07, FLASH[1]]} color="#f2f1ea" rough={0.5} />
      <Cyl r={0.19} h={0.01} pos={[FLASH[0], top + 0.142, FLASH[1]]} color="#f3d22b" rough={0.35} seg={28} />
      <GlowLed pos={[FLASH[0], top + 0.14, FLASH[1]]} size={[0.26, 0.012, 0.26]} color="#ffffff" read={flash} halo={1.8} />
      <Sot23 pos={[1.2, top, -0.45]} label="J3Y" />
      <Smds id="espcam" y={top} items={SMDS} />
      {/* face de baixo: módulo ESP32-S, LED vermelho, RST e o regulador */}
      <group position={[0, by, 0]} rotation={[Math.PI, 0, 0]}>
        <EspModule pos={[0.72, 0, 0]} l={2.4} w={1.6} title="ESP32-S" sub="AI-Thinker" />
        <Sot223 pos={[-1.15, 0, 0.35]} label="AMS1117" sub="3.3" />
        <TactSwitch pos={[-1.7, 0, -0.7]} size={0.3} round={false} cap="#d8d8d8" />
        <GlowLed pos={[-0.75, 0.03, -0.75]} size={[0.16, 0.06, 0.08]} color="#ff3b30" read={out(33, true)} />
      </group>
    </group>
  )
}

// OV2640: base preta quadrada, barril e vidro da objetiva
function Camera({ y }) {
  const x = LENS_X
  return (
    <group position={[x, y, 0]}>
      <RBox size={[0.82, 0.3, 0.82]} r={0.03} pos={[0, 0.15, 0]} color="#161616" rough={0.55} />
      <Cyl r={0.36} h={0.12} pos={[0, 0.36, 0]} color="#1c1c1c" rough={0.5} seg={32} />
      <Cyl r={0.3} h={0.06} pos={[0, 0.44, 0]} color="#0d0d0d" rough={0.35} seg={32} />
      <mesh position={[0, 0.472, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={geo('espcamGlass', () => new THREE.CircleGeometry(0.16, 28))} material={mat('#2a2f66', 0.6, 0.06)} />
      <mesh position={[-0.05, 0.474, -0.05]} rotation={[-Math.PI / 2, 0, 0]} geometry={geo('camGlint', () => new THREE.CircleGeometry(0.04, 12))} material={mat('#9fb9e8', 0.4, 0.1)} />
    </group>
  )
}

function Bare({ part }) {
  return (
    <group>
      <PinBlocks id="espcam" pts={HOLES} y={C.BARE - 0.25} h={0.25} />
      <Board id={part?.id} by={C.BARE} />
    </group>
  )
}

const MB_Y = 0.12
const MB_T = 0.16
const MB_TOP = MB_Y + MB_T
const MB_SILK = [{ t: 'ESP32-CAM-MB', x: 0.9, z: 0, size: 0.16 }, { t: 'IO0', x: -1.15, z: -0.55, size: 0.08 }, { t: 'RST', x: -1.15, z: 0.55, size: 0.08 }]
function Mb({ part }) {
  const sock = C.MB - 0.25 - MB_TOP
  return (
    <group>
      <PcbPlate id="espcamMb" w={4.1} d={2.75} t={MB_T} y={MB_Y} r={0.06} color="#101012" />
      <Silk id="espcamMb" items={MB_SILK} W={4.1} D={2.75} y={MB_TOP} />
      <PlatedHoles id="espcamMb" pts={HOLES} y={MB_TOP} r={0.085} />
      {/* barras fêmea, com o plástico das barras macho da ESP32-CAM por cima */}
      {[1, -1].map((s) => (
        <RBox key={s} size={[8 * 0.254, sock, 0.25]} r={0.01} pos={[C.X0 + 3.5 * 0.254, MB_TOP + sock / 2, s * C.ROW_Z]} color="#141414" rough={0.6} />
      ))}
      <PinBlocks id="espcamMb" pts={HOLES} y={C.MB - 0.25} h={0.25} />
      <MicroUsb pos={[-1.85, MB_TOP, 0]} size={[0.56, 0.28, 0.78]} />
      <Chip pos={[-0.2, MB_TOP, 0]} size={[0.99, 0.15, 0.39]} n={8} label="CH340C" />
      <TactSwitch pos={[-1.62, MB_TOP, -0.68]} size={0.36} round={false} cap="#2a2a2a" />
      <TactSwitch pos={[-1.62, MB_TOP, 0.68]} size={0.36} round={false} cap="#2a2a2a" />
      <GlowLed pos={[0.6, MB_TOP + 0.03, 0.6]} size={[0.16, 0.06, 0.08]} color="#ff3b30" read={() => (liveOf(part?.id)?.powered ? 1 : 0)} />
      <Board id={part?.id} by={C.MB} />
    </group>
  )
}

function Overlay2D({ info }) {
  const v = eng()?.arduinoRunning() ? flash() : 0
  return <Glow2D info={info} pos={[FLASH[0], 0, FLASH[1]]} color="#ffffff" on={v > 0.02} r={14} />
}

export default [
  { type: 'esp32cam', Model: Bare, Overlay2D },
  { type: 'esp32camMB', Model: Mb, Overlay2D },
]
