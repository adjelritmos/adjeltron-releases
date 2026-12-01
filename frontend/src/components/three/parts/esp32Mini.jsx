// Placas ESP32 pequenas (shared/parts/esp32Mini.js), com a USB à esquerda (−x) e as barras de
// pinos soldadas por baixo:
//  - ESP32-C3 SuperMini: placa preta de 22,5 × 18 mm, USB-C, botões BOOT/RST lado a lado logo a
//    seguir à ficha, ESP32-C3 (QFN-32, 5 × 5 mm) rodado 45°, regulador SOT-23-5, cristal de 40 MHz,
//    LED vermelho (alimentação) e azul (GPIO8) e a antena cerâmica na ponta oposta à USB
//  - D1 Mini ESP32 (MH-ET LIVE MiniKit): placa azul de 39 × 31 mm com o recorte de canto junto ao
//    botão RST e os cantos chanfrados do lado da antena, ESP-WROOM-32 com a antena rente à ponta,
//    micro-USB, ponte USB-série CP2104 (QFN-24), LEDs ON (vermelho) e L (azul, GPIO2)
//  - Seeed XIAO ESP32C3 / ESP32S3: 21 × 17,8 mm, furos acastelados com a pista até à borda, USB-C,
//    blindagem niquelada com a serigrafia da Seeed, conector U.FL e os botões (C3: BOOT/RESET em
//    baixo; S3: R/B ao lado da USB, LED laranja do GPIO21 e o conector B2B da câmara)
import { GlowLed, useCanvasTexture, eng, EspModule, MicroUsb, TactSwitch, Chip, Box, Cyl, mat, geo, mergedGeo, moldedGeo, roundRectShape, stadiumShape, THREE, METAL } from '../kit.jsx'
import { PcbPlate, PlatedHoles, PinBlocks, Smds, Sot23, SmdCrystal, MarkText } from './_boardKit.jsx'
import defs, { C3MINI, D1MINI, XIAO } from '@shared/parts/esp32Mini.js'
import { Glow2D } from './group-c-ui.jsx'

const DEF = Object.fromEntries(defs.map((d) => [d.type, d]))
const BY = 0.25 // face de baixo da placa (por cima dos espaçadores das barras de pinos)
const holesOf = (type) => DEF[type].pins.map((p) => [p.pos[0], p.pos[2]])
const unitBox = () => geo('gull', () => new THREE.BoxGeometry(1, 1, 1))

// brilho de um LED da placa ligado ao GPIO n (activeLow: acende com o pino a LOW)
const pinLed = (n, activeLow) => () => {
  const e = eng()
  if (!e || !e.arduinoRunning()) return 0
  const p = e.pins[n]
  if (p?.mode !== 'OUTPUT') return 0
  const v = p.pwm ? p.duty : p.out
  return activeLow ? 1 - v : v
}
const running = () => (eng()?.arduinoRunning() ? 1 : 0)

// USB-C fêmea (8,94 × 3,2 mm, 7,35 mm de fundo): concha de aço em estádio, oca, com a língua
// de plástico e os contactos; a boca aponta para −x
function UsbC({ pos, l = 0.735, w = 0.894, h = 0.32 }) {
  const shell = geo(`usbcShell${l},${w},${h}`, () => {
    const s = stadiumShape(w, h)
    const hole = stadiumShape(w - 0.05, h - 0.05)
    s.holes.push(new THREE.Path(hole.getPoints(24)))
    const g = new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: false, curveSegments: 12 })
    g.translate(0, 0, -l / 2)
    g.rotateY(Math.PI / 2)
    return g
  })
  return (
    <group position={[pos[0], pos[1] + h / 2, pos[2]]}>
      <mesh castShadow geometry={shell} material={mat(METAL.nickel, 1, 0.3)} />
      {/* fundo escuro, língua com os contactos dourados e as abas de solda dos lados */}
      <mesh position={[l / 2 - 0.03, 0, 0]} geometry={unitBox()} scale={[0.04, h - 0.06, w - 0.06]} material={mat('#0c0c0c', 0, 0.85)} />
      <mesh position={[0.02, 0, 0]} geometry={unitBox()} scale={[l * 0.8, 0.06, w * 0.68]} material={mat('#1a1a1a', 0, 0.5)} />
      <mesh position={[-0.01, 0.032, 0]} geometry={mergedGeo(`usbcPins${w}`, () => Array.from({ length: 12 }, (_, i) => [unitBox(), [0, 0, (i - 5.5) * w * 0.05], [0, 0, 0], [l * 0.5, 0.004, 0.022]]))} material={mat(METAL.gold, 1, 0.25)} />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[l * 0.15, -h / 2 + 0.03, s * (w / 2 + 0.03)]} geometry={unitBox()} scale={[0.18, 0.06, 0.06]} material={mat(METAL.nickel, 1, 0.3)} />
      ))}
    </group>
  )
}

// botão SMD 3 × 4 mm com o lado comprido em z (como nas placas pequenas)
const SmdButton = ({ pos, size = 0.38 }) => (
  <group position={pos} rotation={[0, Math.PI / 2, 0]}>
    <TactSwitch pos={[0, 0, 0]} size={size} round={false} cap="#2a2a2a" />
  </group>
)

// conector U.FL / IPEX (2 × 2 mm): base de plástico, anel dourado e pino central
const UFl = ({ pos }) => (
  <group position={pos}>
    <mesh position={[0, 0.02, 0]} geometry={unitBox()} scale={[0.26, 0.04, 0.26]} material={mat('#e9e6de', 0, 0.6)} />
    <Cyl r={0.095} h={0.12} pos={[0, 0.1, 0]} color={METAL.gold} metal={1} rough={0.25} seg={24} />
    <Cyl r={0.065} h={0.125} pos={[0, 0.1, 0]} color="#e9e6de" seg={20} />
    <Cyl r={0.022} h={0.13} pos={[0, 0.1, 0]} color={METAL.gold} metal={1} rough={0.25} seg={10} />
  </group>
)

// serigrafia: textos { t, x, z, rot?, size? } (cm, no referencial da placa), em px/cm
function useSilk(key, W, D, items, px = 220, color = '#f2f2f2') {
  return useCanvasTexture(
    (ctx) => {
      ctx.fillStyle = color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const it of items) {
        ctx.save()
        ctx.translate((it.x + W / 2) * px, (it.z + D / 2) * px)
        ctx.rotate(it.rot || 0)
        ctx.font = `bold ${Math.round((it.size || 0.075) * px)}px Arial`
        ctx.fillText(it.t, 0, 0)
        ctx.restore()
      }
    },
    [key],
    Math.round(W * px),
    Math.round(D * px),
  )
}
const SilkPlane = ({ tex, W, D, y }) => (
  <mesh position={[0, y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    <planeGeometry args={[W, D]} />
    <meshBasicMaterial map={tex} transparent />
  </mesh>
)

// ======================= ESP32-C3 SuperMini =======================
const M = C3MINI
const MT = 0.1
const MTOP = BY + MT
const MINI_LED_PWR = [-0.6, MTOP + 0.03, 0.58]
const MINI_LED_IO8 = [0.0, MTOP + 0.03, -0.33]
const MINI_HOLES = holesOf('esp32c3Mini')
const MINI_SMDS = [
  [-0.6, 0.38, 1, 'r'], [0.0, -0.15, 1, 'r'], [-0.62, -0.5, 1, 'c'], [-0.62, -0.25, 1, 'c'], [0.2, 0.3, 0, 'c'],
  [0.58, -0.38, 1, 'c'], [0.62, -0.18, 1, 'c'], [0.42, 0.42, 0, 'c'], [0.15, -0.5, 0, 'r'], [0.75, 0.2, 1, 'c'],
]
const miniLabel = (id) => (id === '5V' ? '5V' : id === 'GND.1' ? 'G' : id === '3V3' ? '3.3' : id.replace('GPIO', ''))
function C3MiniModel() {
  const silk = useSilk('c3mini', M.W, M.D, [
    ...DEF.esp32c3Mini.pins.map((p) => ({ t: miniLabel(p.id), x: p.pos[0], z: p.pos[2] - Math.sign(p.pos[2]) * 0.2, rot: -Math.PI / 2, size: 0.07 })),
    { t: 'BOOT', x: -0.25, z: 0.08, size: 0.055 },
    { t: 'RST', x: -0.25, z: -0.08, size: 0.055 },
    { t: 'PW', x: -0.6, z: 0.38, rot: -Math.PI / 2, size: 0.05 },
  ])
  return (
    <group>
      <PinBlocks id="c3mini" pts={MINI_HOLES} y={0} h={BY} />
      <PcbPlate id="c3mini" w={M.W} d={M.D} t={MT} y={BY} r={0.08} color="#121212" />
      <SilkPlane tex={silk} W={M.W} D={M.D} y={MTOP} />
      <PlatedHoles id="c3mini" pts={MINI_HOLES} y={MTOP} r={0.08} />
      <UsbC pos={[-M.W / 2 + 0.31, MTOP, 0]} />
      <SmdButton pos={[-0.25, MTOP, 0.25]} size={0.34} />
      <SmdButton pos={[-0.25, MTOP, -0.25]} size={0.34} />
      {/* ESP32-C3 (QFN-32 de 5 × 5 mm) rodado 45°, regulador de 3,3 V (SOT-23-5) e cristal de 40 MHz */}
      <Chip pos={[0.37, MTOP, 0]} size={[0.5, 0.08, 0.5]} pkg="qfn" n={8} rotY={Math.PI / 4} label="ESP32-C3" />
      <Sot23 pos={[0.17, MTOP, 0.5]} rotY={Math.PI / 2} n={5} label="LDO" />
      <SmdCrystal pos={[0.7, MTOP, 0.44]} rotY={Math.PI / 2} l={0.25} w={0.2} label="40.0" />
      <Smds id="c3mini" y={MTOP} items={MINI_SMDS} />
      {/* antena cerâmica (corpo branco com as pontas metalizadas) */}
      <mesh position={[0.97, MTOP + 0.045, 0]} castShadow geometry={unitBox()} scale={[0.2, 0.09, 0.62]} material={mat('#ece7dc', 0, 0.55)} />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0.97, MTOP + 0.046, s * 0.29]} geometry={unitBox()} scale={[0.205, 0.093, 0.05]} material={mat(METAL.tin, 1, 0.3)} />
      ))}
      <GlowLed pos={MINI_LED_PWR} size={[0.08, 0.05, 0.16]} color="#ff3b30" read={running} />
      <GlowLed pos={MINI_LED_IO8} size={[0.16, 0.05, 0.08]} color="#2a7bff" read={pinLed(8, true)} />
    </group>
  )
}
function C3MiniOverlay({ info }) {
  const on = !!eng()?.arduinoRunning()
  return (
    <g pointerEvents="none">
      <Glow2D info={info} pos={MINI_LED_PWR} color="#ff3b30" on={on} r={4} />
      <Glow2D info={info} pos={MINI_LED_IO8} color="#2a7bff" on={on && pinLed(8, true)() > 0.05} r={5} />
    </g>
  )
}

// ======================= D1 Mini ESP32 =======================
const D = D1MINI
const DT = 0.12
const DTOP = BY + DT
const D1_LED_ON = [-1.7, DTOP + 0.03, 1.32]
const D1_LED_L = [-1.49, DTOP + 0.03, 1.32]
const D1_HOLES = holesOf('esp32D1Mini')
// contorno: recorte no canto da USB do lado do RST (−x, −z) e cantos chanfrados junto à antena (+x)
const D1_OUTLINE = [[-1.95, 1.55], [-1.95, -1.29], [-1.29, -1.29], [-1.29, -1.55], [1.75, -1.55], [1.95, -1.35], [1.95, 1.35], [1.75, 1.55]]
const D1_SMDS = [
  [-1.7, 1.08, 0, 'r'], [-1.49, 1.08, 0, 'r'], [-1.35, 0.75, 1, 'c'], [-1.35, 0.55, 1, 'c'], [-1.15, 0.05, 0, 'r'],
  [-1.2, -0.3, 1, 'c'], [-0.75, -0.45, 0, 'c'], [-0.75, -0.9, 0, 'r'], [-1.45, -0.6, 0, 'c'], [-1.72, -0.75, 1, 'd'],
  [-0.72, 0.55, 1, 'r'], [-0.72, 0.3, 1, 'r'],
]
const d1Label = (id) => (id === 'VIN' ? '5V' : id === 'EN' ? 'RST' : /^GND/.test(id) ? 'GND' : /^NC/.test(id) ? 'NC' : id.replace(/^GPIO|^FLASH/, ''))
function D1MiniModel() {
  const silk = useSilk('d1mini', D.W, D.D, [
    // número de cada pino entre as duas colunas de cada lado (rodado, como na placa)
    ...DEF.esp32D1Mini.pins.map((p) => ({ t: d1Label(p.id), x: p.pos[0], z: p.pos[2] + (Math.abs(p.pos[2]) > 1.27 ? 1 : -1) * Math.sign(p.pos[2]) * 0.14, rot: -Math.PI / 2, size: 0.055 })),
    { t: 'ON', x: -1.85, z: 1.32, size: 0.06 },
    { t: 'L', x: -1.32, z: 1.32, size: 0.06 },
    { t: 'RST', x: -1.35, z: -1.05, size: 0.06 },
  ], 200)
  return (
    <group>
      <PinBlocks id="d1mini" pts={D1_HOLES} y={0} h={BY} />
      <PcbPlate id="d1mini" w={D.W} d={D.D} t={DT} y={BY} outline={D1_OUTLINE} color="#145d8c" />
      <SilkPlane tex={silk} W={D.W} D={D.D} y={DTOP} />
      <PlatedHoles id="d1mini" pts={D1_HOLES} y={DTOP} />
      <EspModule pos={[0.69, DTOP, 0.04]} l={2.55} w={1.8} />
      <MicroUsb pos={[-D.W / 2 + 0.28, DTOP, 0]} size={[0.6, 0.3, 0.8]} />
      <Chip pos={[-1.06, DTOP, -0.67]} size={[0.4, 0.08, 0.4]} pkg="qfn" n={6} label="CP2104" />
      <Sot23 pos={[-1.67, DTOP, 0.89]} n={5} label="LDO" />
      <Sot23 pos={[-1.0, DTOP, 0.34]} label="J3Y" />
      <Sot23 pos={[-0.94, DTOP, -0.03]} label="J3Y" />
      <Smds id="d1mini" y={DTOP} items={D1_SMDS} />
      {/* botão RST de lado, no recorte do canto (o atuador aponta para −z) */}
      <Box size={[0.34, 0.2, 0.2]} pos={[-1.67, DTOP + 0.1, -1.13]} color="#e9e9e6" rough={0.5} />
      <Box size={[0.16, 0.1, 0.1]} pos={[-1.67, DTOP + 0.1, -1.28]} color="#3a3a3a" rough={0.5} />
      <GlowLed pos={D1_LED_ON} size={[0.16, 0.05, 0.08]} color="#ff3b30" read={running} />
      <GlowLed pos={D1_LED_L} size={[0.16, 0.05, 0.08]} color="#2a7bff" read={pinLed(2, false)} />
    </group>
  )
}
function D1MiniOverlay({ info }) {
  const on = !!eng()?.arduinoRunning()
  return (
    <g pointerEvents="none">
      <Glow2D info={info} pos={D1_LED_ON} color="#ff3b30" on={on} r={5} />
      <Glow2D info={info} pos={D1_LED_L} color="#2a7bff" on={on && pinLed(2, false)() > 0.05} r={5} />
    </g>
  )
}

// ======================= Seeed XIAO (C3 e S3) =======================
const X = XIAO
const XT = 0.1
const XTOP = BY + XT
// pista dourada de cada furo até à borda e o meio-furo metalizado na borda (acastelado)
const xiaoCastGeo = (type) =>
  mergedGeo(`xiaoCast:${type}`, () =>
    DEF[type].pins.flatMap((p) => {
      const s = Math.sign(p.pos[2])
      const len = X.D / 2 - Math.abs(p.pos[2])
      return [
        [unitBox(), [p.pos[0], XTOP + 0.004, s * (Math.abs(p.pos[2]) + len / 2)], [0, 0, 0], [0.15, 0.008, len]],
        [unitBox(), [p.pos[0], BY + XT / 2, s * (X.D / 2 + 0.002)], [0, 0, 0], [0.12, XT + 0.008, 0.006]],
      ]
    }),
  )
const X_C3_LED_CH = [-0.92, XTOP + 0.03, -0.57]
const X_S3_LED_CH = [-0.6, XTOP + 0.03, 0.6]
const X_S3_LED_USR = [-0.6, XTOP + 0.03, -0.56]
function XiaoBase({ type, children, shieldX, shieldL, shieldW, lines }) {
  const holes = holesOf(type)
  return (
    <group>
      <PinBlocks id={type} pts={holes} y={0} h={BY} />
      <PcbPlate id={type} w={X.W} d={X.D} t={XT} y={BY} r={0.12} color="#111111" />
      <PlatedHoles id={type} pts={holes} y={XTOP} r={0.08} />
      <mesh geometry={xiaoCastGeo(type)} material={mat(METAL.gold, 1, 0.28)} />
      <UsbC pos={[-X.W / 2 + 0.3, XTOP, 0]} />
      {/* blindagem estampada com a serigrafia da Seeed (tinta preta sobre o níquel) */}
      <mesh position={[shieldX, XTOP, 0]} castShadow geometry={moldedGeo(`xiaoShield${shieldL},${shieldW}`, roundRectShape(shieldL, shieldW, 0.03), 0.24, 0.02, 2)} material={mat(METAL.nickel, 1, 0.3)} />
      <MarkText lines={lines} px={[512, 512]} pos={[shieldX, XTOP + 0.242, 0]} w={shieldW * 0.9} d={shieldL * 0.9} rotY={Math.PI / 2} color="#1c1c1c" />
      {children}
    </group>
  )
}
const SEEED = (model, fcc) => [
  { text: 'seeed studio', font: 'bold 62px Arial', y: 80 },
  { text: `Model:${model}`, font: 'bold 34px Arial', y: 150 },
  { text: 'FC   CE', font: 'bold 120px Arial', y: 300 },
  { text: fcc, font: 'bold 30px Arial', y: 430 },
]
function XiaoC3Model() {
  return (
    <XiaoBase type="xiaoEsp32c3" shieldX={0.12} shieldL={1.12} shieldW={1.35} lines={SEEED('XIAO-ESP32-C3', 'FCC:Z4T-XIAOESP32C3')}>
      <SmdButton pos={[0.86, XTOP, 0.455]} size={0.3} />
      <SmdButton pos={[0.86, XTOP, -0.44]} size={0.3} />
      <UFl pos={[0.86, XTOP, 0]} />
      <GlowLed pos={X_C3_LED_CH} size={[0.08, 0.05, 0.14]} color="#ff3b30" read={() => 0} />
    </XiaoBase>
  )
}
function XiaoS3Model() {
  return (
    <XiaoBase type="xiaoEsp32s3" shieldX={0.2} shieldL={1.03} shieldW={1.23} lines={SEEED('XIAO-ESP32-S3', 'FCC ID:Z4T-XIAOESP32S3')}>
      <SmdButton pos={[-0.83, XTOP, 0.6]} size={0.26} />
      <SmdButton pos={[-0.83, XTOP, -0.6]} size={0.26} />
      <UFl pos={[0.93, XTOP, 0.49]} />
      {/* conector B2B da placa de câmara (Sense) */}
      <mesh position={[0.93, XTOP + 0.04, -0.22]} castShadow geometry={unitBox()} scale={[0.2, 0.08, 0.72]} material={mat('#1a1a1a', 0, 0.5)} />
      <mesh position={[0.93, XTOP + 0.081, -0.22]} geometry={mergedGeo('xiaoB2B', () => Array.from({ length: 12 }, (_, i) => [unitBox(), [0, 0, (i - 5.5) * 0.05], [0, 0, 0], [0.14, 0.004, 0.02]]))} material={mat(METAL.gold, 1, 0.25)} />
      <GlowLed pos={X_S3_LED_CH} size={[0.08, 0.05, 0.14]} color="#ff3b30" read={() => 0} />
      <GlowLed pos={X_S3_LED_USR} size={[0.08, 0.05, 0.14]} color="#ff8a1f" read={pinLed(21, true)} />
    </XiaoBase>
  )
}
function XiaoS3Overlay({ info }) {
  const on = !!eng()?.arduinoRunning()
  return <Glow2D info={info} pos={X_S3_LED_USR} color="#ff8a1f" on={on && pinLed(21, true)() > 0.05} r={5} />
}

export default [
  { type: 'esp32c3Mini', Model: C3MiniModel, Overlay2D: C3MiniOverlay },
  { type: 'esp32D1Mini', Model: D1MiniModel, Overlay2D: D1MiniOverlay },
  { type: 'xiaoEsp32c3', Model: XiaoC3Model },
  { type: 'xiaoEsp32s3', Model: XiaoS3Model, Overlay2D: XiaoS3Overlay },
]
