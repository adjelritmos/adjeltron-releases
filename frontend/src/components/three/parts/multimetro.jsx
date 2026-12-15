// Multímetro digital de bolso deitado na bancada: capa de borracha amarela, face cinzenta com o
// mostrador LCD (segmentos pretos sobre fundo cinza-esverdeado, "Auto" por baixo, unidade e AC/DC à
// direita), as teclas HOLD, RANGE e a amarela (função secundária), o botão redondo da luz, o
// seletor rotativo com as posições à volta (OFF, V~, V⎓, mV, Ω, ⊣⊢, A, mA, µA) e os quatro
// bornes de 4 mm em baixo (A, mA µA, COM, VΩ) com a serigrafia dos fusíveis e da categoria.
// As pontas de prova são os fios ligados aos bornes (desenhadas em Wires3D.jsx).
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MULTIMETRO_DEF as DEF, MM, MM_MODES, MM_MODE, mmState } from '@shared/parts/multimetro.js'
import { THREE, geo, mat, liveOf, inputOf, SilkText } from '../kit.jsx'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { useLiveCanvas } from './_groupF.jsx'
import { drawDigit } from './_groupA.jsx'
import { simRef } from '../../../contexts/simRef.js'
import { toneVoice } from '../../../functions/audio.js'

// aviso sonoro da continuidade (abaixo de 30 Ω, ou díodo em curto): piezo de ~2,7 kHz.
// toneVoice tem de ser chamado a cada imagem; sem chamadas (simulação parada) cala-se sozinho
const BEEP_HZ = 2700
const beepOf = (live) => (!simRef.engine?.snap?.paused && live?.beep && !live.hold && (live.fid === 'cont' || live.fid === 'diode') ? BEEP_HZ : 0)

const { W, L, H, DIAL, JACK_Z, LIGHT } = MM
const FW = W - 0.9 // face cinzenta (dentro da capa)
const FL = L - 0.9
const LCD = { z: -4.5, w: 6.2, d: 3.6 }
// moldura: à volta do LCD, mais alta em cima para a faixa do nome
const BEZEL = { w: LCD.w + 0.5, z: LCD.z - 0.42, d: LCD.d + 0.5 + 0.84 }
const KEYS_Z = MM.KEYS_Z
const KX = MM.KEYS_X
const stOf = (part) => mmState(inputOf(part.id), part.config)

// ---------- serigrafia da face (estática) ----------
const PX = 80 // px por cm
const WHITE = '#f1f1f1'
const ORANGE = '#f5a623'
let faceTex = null
function faceTexture() {
  if (faceTex) return faceTex
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(FW * PX), height: Math.round(FL * PX) })
  const g = c.getContext('2d')
  const X = (x) => (x + FW / 2) * PX
  const Z = (z) => (z + FL / 2) * PX
  const lw = (cm) => (g.lineWidth = cm * PX)
  g.fillStyle = '#4a4e55'
  g.fillRect(0, 0, c.width, c.height)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineCap = 'round'
  const text = (t, x, z, size, color = WHITE, weight = 'bold', style = '') => {
    g.font = `${style} ${weight} ${Math.round(size * PX)}px Arial`
    g.fillStyle = color
    g.fillText(t, X(x), Z(z))
  }
  const line = (pts, color = WHITE, w = 0.035) => {
    g.strokeStyle = color
    lw(w)
    g.beginPath()
    pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))))
    g.stroke()
  }
  // símbolos: ~ (AC), ⎓ (DC: traço cheio e tracejado), condensador, díodo, continuidade, terra
  const acSym = (x, z, w = 0.36, color = WHITE) => {
    g.strokeStyle = color
    lw(0.04)
    g.beginPath()
    g.moveTo(X(x - w / 2), Z(z + 0.02))
    g.bezierCurveTo(X(x - w / 4), Z(z - 0.12), X(x - w / 8), Z(z - 0.1), X(x), Z(z))
    g.bezierCurveTo(X(x + w / 8), Z(z + 0.1), X(x + w / 4), Z(z + 0.12), X(x + w / 2), Z(z - 0.02))
    g.stroke()
  }
  const dcSym = (x, z, w = 0.4, color = WHITE) => {
    line([[x - w / 2, z - 0.05], [x + w / 2, z - 0.05]], color, 0.04)
    for (let i = 0; i < 3; i++) {
      const a = x - w / 2 + (i * w) / 3 + 0.02
      line([[a, z + 0.06], [a + w / 3 - 0.07, z + 0.06]], color, 0.04)
    }
  }
  const capSym = (x, z, s = 1, color = WHITE) => {
    line([[x - 0.3 * s, z], [x - 0.06 * s, z]], color, 0.04)
    line([[x + 0.06 * s, z], [x + 0.3 * s, z]], color, 0.04)
    line([[x - 0.06 * s, z - 0.16 * s], [x - 0.06 * s, z + 0.16 * s]], color, 0.05)
    line([[x + 0.06 * s, z - 0.16 * s], [x + 0.06 * s, z + 0.16 * s]], color, 0.05)
  }
  const diodeSym = (x, z, s = 1, color = WHITE) => {
    line([[x - 0.32 * s, z], [x + 0.3 * s, z]], color, 0.04)
    g.fillStyle = color
    g.beginPath()
    g.moveTo(X(x - 0.12 * s), Z(z - 0.14 * s))
    g.lineTo(X(x + 0.12 * s), Z(z))
    g.lineTo(X(x - 0.12 * s), Z(z + 0.14 * s))
    g.closePath()
    g.fill()
    line([[x + 0.13 * s, z - 0.15 * s], [x + 0.13 * s, z + 0.15 * s]], color, 0.05)
  }
  const contSym = (x, z, color = ORANGE) => {
    g.fillStyle = color
    g.fillRect(X(x - 0.2), Z(z - 0.07), 0.07 * PX, 0.14 * PX)
    g.strokeStyle = color
    lw(0.035)
    for (let k = 1; k <= 3; k++) {
      g.beginPath()
      g.arc(X(x - 0.15), Z(z), k * 0.09 * PX, -0.8, 0.8)
      g.stroke()
    }
  }
  const warnSym = (x, z) => {
    line([[x, z - 0.22], [x + 0.24, z + 0.18], [x - 0.24, z + 0.18], [x, z - 0.22]], WHITE, 0.04)
    text('!', x, z + 0.04, 0.24)
  }


  // posições do seletor: risco junto ao botão e o nome (com os símbolos por cima)
  for (const m of MM_MODES) {
    const a = (m.ang * Math.PI) / 180
    const rx = Math.sin(a)
    const rz = -Math.cos(a)
    // (encostados ao botão, como no aparelho)
    const lx = DIAL.x + rx * (DIAL.r + 0.58)
    const lz = DIAL.z + rz * (DIAL.r + 0.58)
    const amp = m.id === 'adc' || m.id === 'madc' || m.id === 'uadc'
    if (m.dial === 'cap') capSym(lx, lz, 1.1)
    else text(m.dial, lx, lz, m.dial.length > 1 && m.id !== 'off' ? 0.42 : m.id === 'off' ? 0.34 : 0.46, WHITE)
    if (m.sym === 'ac') acSym(lx, lz - 0.38)
    if (m.sym === 'dc') dcSym(lx, lz - 0.36)
    if (m.sym === 'acdc') {
      acSym(lx, lz - 0.52, 0.3, amp ? ORANGE : WHITE)
      dcSym(lx, lz - 0.34, 0.34)
    }
    if (m.id === 'ohm') {
      // funções secundárias do Ω (tecla amarela): continuidade e díodo, num arco laranja
      contSym(lx - 0.42, lz - 0.48)
      diodeSym(lx + 0.42, lz - 0.48, 0.85, ORANGE)
      g.strokeStyle = ORANGE
      lw(0.03)
      g.beginPath()
      g.arc(X(lx), Z(lz + 0.05), 0.5 * PX, Math.PI * 1.08, Math.PI * 1.92)
      g.stroke()
    }
  }

  // bornes: nomes por cima, 1000V entre COM e VΩ, aviso, chavetas dos fusíveis e da categoria
  const [pA, pMa, pCom, pV] = DEF.pins.map((p) => p.pos[0])
  const jz = JACK_Z
  text('A', pA, jz - 0.8, 0.34)
  text('mA µA', pMa, jz - 0.8, 0.34)
  text('COM', pCom, jz - 0.8, 0.34)
  text('V Ω', pV, jz - 1.15, 0.32)
  diodeSym(pV - 0.3, jz - 0.72, 0.75)
  capSym(pV + 0.38, jz - 0.72, 0.8)
  warnSym((pMa + pCom) / 2, jz - 0.05)
  text('1000V', (pCom + pV) / 2, jz - 0.32, 0.22)
  line([[pCom + 0.42, jz - 0.32], [(pCom + pV) / 2 - 0.4, jz - 0.32]])
  line([[(pCom + pV) / 2 + 0.4, jz - 0.32], [pV - 0.42, jz - 0.32]])
  // chavetas (linhas cortadas onde passa o texto, como na serigrafia verdadeira):
  // 10A FUSED (do borne A ao COM), 400mA FUSED (do mA ao COM), CAT III 600 V (do COM ao VΩ)
  const hgap = (x1, x2, z, tx, tw) => {
    line([[x1, z], [tx - tw / 2, z]])
    line([[tx + tw / 2, z], [x2, z]])
  }
  const top = jz + 0.6
  const zIn = jz + 0.88 // linha da chaveta de dentro (400mA)
  const zOut = jz + 1.18 // linha de fora (10A e CAT III)
  const mid = (pMa + pCom) / 2
  line([[pMa, top], [pMa, zIn]])
  line([[pCom - 0.22, top], [pCom - 0.22, zIn]])
  hgap(pMa, pCom - 0.22, zIn, mid, 0.85)
  text('400mA', mid, jz + 0.62, 0.2)
  text('FUSED', mid, zIn, 0.2)
  line([[pA, top], [pA, zOut]])
  line([[pCom - 0.1, top], [pCom - 0.1, zOut]])
  hgap(pA, pCom - 0.1, zOut, pA + 0.75, 0.85)
  text('10A', pA + 0.75, jz + 0.88, 0.2)
  text('FUSED', pA + 0.75, zOut, 0.2)
  const midV = (pCom + pV) / 2 + 0.05
  line([[pCom + 0.1, top], [pCom + 0.1, zOut]])
  line([[pV, top], [pV, zOut]])
  hgap(pCom + 0.1, pV, zOut, midV, 0.8)
  text('CAT III', midV, jz + 0.85, 0.21)
  text('600 V', midV, zOut, 0.21)
  // terra, por baixo da chaveta da categoria
  line([[midV, zOut + 0.14], [midV, zOut + 0.26]])
  line([[midV - 0.16, zOut + 0.26], [midV + 0.16, zOut + 0.26]])
  line([[midV - 0.1, zOut + 0.33], [midV + 0.1, zOut + 0.33]])
  line([[midV - 0.04, zOut + 0.4], [midV + 0.04, zOut + 0.4]])

  faceTex = new THREE.CanvasTexture(c)
  faceTex.colorSpace = THREE.SRGBColorSpace
  faceTex.anisotropy = 8
  return faceTex
}

// sol do botão da luz (textura do topo do botão)
let sunTex = null
function sunTexture() {
  if (sunTex) return sunTex
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 })
  const g = c.getContext('2d')
  g.fillStyle = '#2b2e33'
  g.fillRect(0, 0, 128, 128)
  g.strokeStyle = '#e6e6e6'
  g.lineWidth = 7
  g.beginPath()
  g.arc(64, 64, 18, 0, Math.PI * 2)
  g.stroke()
  g.lineCap = 'round'
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    g.beginPath()
    g.moveTo(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30)
    g.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44)
    g.stroke()
  }
  sunTex = new THREE.CanvasTexture(c)
  sunTex.colorSpace = THREE.SRGBColorSpace
  return sunTex
}

// ---------- mostrador LCD ----------
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', L: 'def', F: 'aefg', U: 'bcdef', S: 'acdfg', E: 'adefg', ' ': '' }
function cells(txt, n) {
  const out = []
  let neg = false
  for (const ch of txt) {
    if (ch === '-' && !out.length) neg = true
    else if (ch === '.' && out.length) out[out.length - 1].dp = 1
    else out.push({ c: ch, dp: 0 })
  }
  while (out.length < n) out.unshift({ c: ' ', dp: 0 })
  return { cs: out.slice(-n), neg }
}
const INK = '#1c2117'
const GHOST = 'rgba(28,33,23,0.06)'
// d: { fid, kind, ac, txt, unit, beep, fuse, hold, manual, light }
function drawLcd(ctx, w, h, d) {
  const on = d.kind !== 'off'
  // luz do mostrador: fundo verde-água aceso
  ctx.fillStyle = on && d.light ? '#bff3dc' : '#a9b59c'
  ctx.fillRect(0, 0, w, h)
  if (!on) return
  const { cs, neg } = cells(d.txt, 4)
  // como nos multímetros de bolso: 4 algarismos grandes à esquerda (até ~78 % da largura), a
  // unidade e AC/DC numa coluna à direita e "Auto" por baixo dos algarismos
  // (margens como no aparelho: o 1.º algarismo afastado da borda, o último antes da coluna da unidade)
  const s = h * 0.25
  const step = s * 1.34
  const x0 = w * 0.15
  cs.forEach((cell, i) => {
    const seg = SEG[cell.c] ?? ''
    const lit = [...'abcdefg'].map((k) => (seg.includes(k) ? 1 : 0))
    lit.push(cell.dp)
    drawDigit(ctx, x0 + i * step, h * 0.47, s, lit, INK, GHOST)
  })
  ctx.fillStyle = INK
  ctx.strokeStyle = INK
  if (neg) ctx.fillRect(w * 0.03, h * 0.45, w * 0.04, h * 0.04)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.font = `bold ${Math.round(h * 0.13)}px Arial`
  ctx.fillText(d.unit, w * 0.86, h * 0.4)
  ctx.font = `bold ${Math.round(h * 0.1)}px Arial`
  if (d.kind === 'v' || d.kind === 'i') ctx.fillText(d.ac ? 'AC' : 'DC', w * 0.86, h * 0.56)
  if (d.kind === 'diode') ctx.fillText('→|', w * 0.86, h * 0.22)
  if (d.fuse) ctx.fillText('FUSE', w * 0.86, h * 0.75)
  ctx.textAlign = 'center'
  ctx.font = `${Math.round(h * 0.09)}px Arial`
  ctx.fillText(d.manual ? 'Manual' : 'Auto', w * 0.36, h * 0.86)
  if (d.hold) {
    ctx.font = `bold ${Math.round(h * 0.1)}px Arial`
    ctx.fillText('HOLD', w * 0.14, h * 0.86)
  }
  if (d.kind === 'cont') {
    // símbolo da continuidade (aceso quando apita)
    ctx.globalAlpha = d.beep ? 1 : 0.25
    ctx.lineWidth = h * 0.02
    for (let k = 1; k <= 3; k++) {
      ctx.beginPath()
      ctx.arc(w * 0.06, h * 0.12, k * w * 0.022, -0.7, 0.7)
      ctx.stroke()
    }
    ctx.fillRect(w * 0.035, h * 0.09, w * 0.014, h * 0.06)
    ctx.globalAlpha = 1
  }
}

// ---------- peças da caixa ----------
// Contorno visto de cima (como no aparelho): retângulo de cantos muito redondos com os lados
// ligeiramente cavados (mais largo nos para-choques de cima e de baixo do que a meio).
// hwEnd / hwMid: meia largura nas pontas / a meio; z0, z1: topo e fundo; R: raio dos cantos
function outline(hwEnd, hwMid, z0, z1, R) {
  const sh = new THREE.Shape()
  const cx = 2 * hwMid - hwEnd // controlo da curva do lado (passa por hwMid a meio)
  sh.moveTo(-hwEnd + R, z0)
  sh.lineTo(hwEnd - R, z0)
  sh.quadraticCurveTo(hwEnd, z0, hwEnd, z0 + R)
  sh.quadraticCurveTo(cx, (z0 + z1) / 2, hwEnd, z1 - R)
  sh.quadraticCurveTo(hwEnd, z1, hwEnd - R, z1)
  sh.lineTo(-hwEnd + R, z1)
  sh.quadraticCurveTo(-hwEnd, z1, -hwEnd, z1 - R)
  sh.quadraticCurveTo(-cx, (z0 + z1) / 2, -hwEnd, z0 + R)
  sh.quadraticCurveTo(-hwEnd, z0, -hwEnd + R, z0)
  return sh
}
// placa extrudida com as arestas boleadas, de y0 a y1 (o contorno no plano xz)
function slab(sh, y0, y1, bevel) {
  const b = Math.min(bevel, (y1 - y0) / 2 - 0.01)
  const e = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0 - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 24 })
  e.rotateX(Math.PI / 2) // forma (x, y) → (x, z); a extrusão vai para −y
  e.translate(0, y1 - b, 0)
  return e
}
const HW = W / 2
// capa de borracha amarela (para-choques de 1 cm em cima e em baixo, 0,5 cm dos lados)
const holsterGeo = () => geo('mmHolster3', () => slab(outline(HW - 0.2, HW - 0.4, -L / 2 + 0.2, L / 2 - 0.2, 1.5), 0, H - 0.08, 0.2))
// corpo cinzento escuro (o rebordo escuro à volta da face)
const bodyGeo = () => geo('mmBody3', () => slab(outline(HW - 0.45, HW - 0.6, -L / 2 + 0.75, L / 2 - 0.75, 1.2), H - 0.5, H - 0.01, 0.06))
// face cinzenta com a serigrafia: o mesmo contorno, mais para dentro; UV pelo retângulo FW × FL
const faceTopGeo = () =>
  geo('mmFaceTop3', () => {
    const g = new THREE.ShapeGeometry(outline(HW - 0.65, HW - 0.8, -L / 2 + 0.95, L / 2 - 0.95, 1.0), 24)
    const p = g.attributes.position
    const uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = (p.getX(i) + FW / 2) / FW
      uv[i * 2 + 1] = (p.getY(i) + FL / 2) / FL // y da forma = −z (o topo da imagem é o mostrador)
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.rotateX(-Math.PI / 2) // (x, y) → (x, −z), virada para cima (o contorno é simétrico em z)
    return g
  })

function Jack({ pin }) {
  const com = pin.id === 'COM'
  return (
    <group position={[pin.pos[0], H, pin.pos[2]]}>
      <mesh position={[0, 0.05, 0]} geometry={geo('mmJackRing2', () => new THREE.CylinderGeometry(0.5, 0.54, 0.1, 28))} material={mat('#1a1a1a', 0, 0.45)} castShadow />
      <mesh position={[0, 0.1, 0]} geometry={geo('mmJackCollar', () => new THREE.TorusGeometry(0.3, 0.06, 8, 24).rotateX(Math.PI / 2))} material={mat(com ? '#111' : '#c62828', 0, 0.45)} />
      <mesh position={[0, 0.101, 0]} geometry={geo('mmJackHole', () => new THREE.CylinderGeometry(0.24, 0.24, 0.01, 20))} material={mat('#050505', 0, 0.9)} />
      <mesh position={[0, 0.105, 0]} geometry={geo('mmJackPin', () => new THREE.TorusGeometry(0.15, 0.03, 8, 20).rotateX(Math.PI / 2))} material={mat('#c9a227', 0.9, 0.3)} />
    </group>
  )
}

// tecla de borracha com o nome impresso por cima (HOLD / RANGE); as de alternar ficam afundadas
// enquanto estão ligadas
function Key({ part, x, color, label, k }) {
  const g = useRef()
  useFrame(() => {
    if (g.current) g.current.position.y = k && +(inputOf(part.id)[k] ?? 0) === 1 ? -0.07 : 0
  })
  return (
    <group ref={g}>
      <mesh position={[x, H + 0.07, KEYS_Z]} geometry={geo('mmKey', () => new RoundedBoxGeometry(1.25, 0.18, 0.62, 2, 0.08))} material={mat(color, 0, 0.55)} castShadow />
      {label && <SilkText lines={[{ text: label, font: 'bold 44px Arial' }]} px={[256, 80]} pos={[x, H + 0.162, KEYS_Z]} w={1.0} d={0.31} color="#f4f4f4" />}
    </group>
  )
}

// botão redondo da luz, com o sol (afundado enquanto a luz está acesa)
function LightButton({ part }) {
  const g = useRef()
  useFrame(() => {
    if (g.current) g.current.position.y = +(inputOf(part.id).light ?? 0) === 1 ? -0.06 : 0
  })
  return (
    <group position={[LIGHT.x, H, LIGHT.z]}>
      <mesh position={[0, 0.03, 0]} geometry={geo('mmLightRing', () => new THREE.CylinderGeometry(LIGHT.r + 0.08, LIGHT.r + 0.1, 0.06, 32))} material={mat('#222428', 0, 0.6)} />
      <group ref={g}>
        <mesh position={[0, 0.1, 0]} geometry={geo('mmLightBtn', () => new THREE.CylinderGeometry(LIGHT.r, LIGHT.r, 0.16, 32))} material={mat('#2b2e33', 0, 0.5)} castShadow />
        <mesh position={[0, 0.181, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={geo('mmLightTop', () => new THREE.CircleGeometry(LIGHT.r - 0.02, 32))}>
          <meshStandardMaterial map={sunTexture()} roughness={0.5} />
        </mesh>
      </group>
    </group>
  )
}

// seletor: base, botão com a pega ao comprido e o risco na ponta que aponta a posição
const KNOB_R = DIAL.r - 0.1
function Dial({ part }) {
  const g = useRef()
  const angOf = () => -(MM_MODE[stOf(part).mode].ang * Math.PI) / 180
  useFrame((_, dt) => {
    if (!g.current) return
    const cur = g.current.rotation.y
    g.current.rotation.y = cur + (angOf() - cur) * Math.min(1, dt * 18)
  })
  return (
    <group position={[DIAL.x, H, DIAL.z]}>
      <mesh position={[0, 0.05, 0]} geometry={geo('mmDialBase2', () => new THREE.CylinderGeometry(DIAL.r, DIAL.r, 0.1, 48))} material={mat('#2b2e33', 0, 0.6)} />
      <group ref={g} rotation={[0, angOf(), 0]}>
        <mesh position={[0, 0.35, 0]} geometry={geo('mmDialKnob2', () => new THREE.CylinderGeometry(KNOB_R, KNOB_R + 0.08, 0.5, 48))} material={mat('#3a3e45', 0, 0.5)} castShadow />
        {/* pega ao comprido (mais estreita na ponta que aponta), de lado a lado do botão */}
        <mesh position={[0, 0.85, 0]} geometry={geo('mmDialGrip2', () => {
          const r = KNOB_R
          const sh = new THREE.Shape()
          sh.moveTo(-0.2, -r)
          sh.lineTo(0.2, -r)
          sh.lineTo(0.4, r - 0.15)
          sh.quadraticCurveTo(0, r + 0.02, -0.4, r - 0.15)
          sh.closePath()
          const e = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 })
          e.rotateX(Math.PI / 2) // perfil no plano xz, altura para −y
          e.translate(0, 0.25, 0)
          return e
        })} material={mat('#33363c', 0, 0.45)} castShadow />
        {/* risco (ranhura clara) na ponta que aponta */}
        <mesh position={[0, 1.17, -(KNOB_R - 0.45)]} geometry={geo('mmDialMark2', () => new THREE.BoxGeometry(0.09, 0.02, 0.6))} material={mat('#d9d9d9', 0, 0.5)} />
      </group>
    </group>
  )
}

// com a luz acesa o LCD brilha (não depende da luz da cena)
function LcdMat({ part, tex }) {
  const m = useRef()
  useFrame(() => {
    if (!m.current) return
    const lit = +(inputOf(part.id).light ?? 0) === 1 && stOf(part).fn.kind !== 'off'
    m.current.emissiveIntensity = lit ? 0.75 : 0
  })
  return <meshStandardMaterial ref={m} map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0} roughness={0.35} />
}

// o que o mostrador mostra (3D e 2D)
function lcdData(part, l, inp) {
  const { fid, fn } = mmState(inp, part.config)
  const idle = fn.kind === 'off' ? '' : fn.kind === 'r' || fn.kind === 'cont' || fn.kind === 'diode' ? '0.L' : fn.kind === 'cap' ? '' : '0.000'
  const unit = fn.kind === 'i' ? (fn.sc === 'u' ? 'µA' : fn.sc === 'm' ? 'mA' : 'A') : fn.kind === 'r' || fn.kind === 'cont' ? 'Ω' : fn.kind === 'cap' ? 'nF' : fn.mv ? 'mV' : 'V'
  const fresh = l && l.fid === fid
  return { fid, kind: fn.kind, ac: !!fn.ac, txt: fresh ? l.txt : idle, unit: fresh ? l.unit : fn.kind === 'off' ? '' : unit, beep: !!(fresh && l.beep), fuse: !!(fresh && l.fuse), hold: !!(fresh && l.hold), manual: !!(fresh && l.manual), light: +(inp?.light ?? 0) === 1 }
}

function Beeper({ part }) {
  useFrame(() => toneVoice(part.id, beepOf(liveOf(part.id)), { vol: 0.6 }))
  return null
}

function Model({ part }) {
  const tex = useLiveCanvas(600, 350, drawLcd, () => lcdData(part, liveOf(part.id), inputOf(part.id)))
  return (
    <group>
      <mesh geometry={holsterGeo()} material={mat('#f2b705', 0, 0.75)} castShadow receiveShadow />
      <mesh geometry={bodyGeo()} material={mat('#2c2f34', 0, 0.55)} receiveShadow />
      <mesh position={[0, H + 0.003, 0]} geometry={faceTopGeo()}>
        <meshStandardMaterial map={faceTexture()} roughness={0.65} />
      </mesh>
      {/* moldura escura do mostrador, com a faixa do nome por cima do LCD (como no aparelho) */}
      <mesh geometry={geo('mmLcdBezel4', () => slab(outline(BEZEL.w / 2, BEZEL.w / 2, BEZEL.z - BEZEL.d / 2, BEZEL.z + BEZEL.d / 2, 0.45), H - 0.02, H + 0.06, 0.03))} material={mat('#2a2d32', 0, 0.45)} />
      <SilkText lines={[{ text: 'DIGITAL MULTIMETER', font: 'italic 44px Arial' }]} px={[640, 72]} pos={[0.35, H + 0.062, LCD.z - LCD.d / 2 - 0.42]} w={4.6} d={0.52} color="#e6e6e6" />
      <mesh position={[0, H + 0.062, LCD.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[LCD.w, LCD.d]} />
        <LcdMat part={part} tex={tex} />
      </mesh>
      <mesh position={[0, H + 0.066, LCD.z]} rotation={[-Math.PI / 2, 0, 0]} geometry={geo('mmLcdGlass2', () => new THREE.PlaneGeometry(LCD.w, LCD.d))} material={mat('#ffffff', 0, 0.05, { transparent: true, opacity: 0.08, depthWrite: false })} />
      <Key part={part} x={KX.hold} color="#6f8fb3" label="HOLD" k="hold" />
      <Key part={part} x={KX.range} color="#2d3036" label="RANGE" />
      <Key part={part} x={KX.fn} color="#f5a623" />
      <LightButton part={part} />
      <Dial part={part} />
      <Beeper part={part} />
      {DEF.pins.map((p) => (
        <Jack key={p.id} pin={p} />
      ))}
    </group>
  )
}

// ---------- vista 2D (circuito) ----------
// O desenho 2D é a miniatura (imagem fixa, com o mostrador a 0.000 e o seletor em V⎓): por cima
// desenha-se o mostrador ao vivo (o mesmo desenho do LCD 3D, num canvas → imagem) e o botão do
// seletor rodado para a posição escolhida.
const lcd2d = new Map() // id da peça → { key, url }
function lcdUrl(id, d) {
  const key = JSON.stringify(d)
  const c = lcd2d.get(id)
  if (c?.key === key) return c.url
  const cv = Object.assign(document.createElement('canvas'), { width: 360, height: 210 })
  drawLcd(cv.getContext('2d'), cv.width, cv.height, d)
  const url = cv.toDataURL()
  lcd2d.set(id, { key, url })
  return url
}
// pega do seletor (a mesma forma do 3D, vista de cima), em cm à volta do centro do botão
const GRIP2D = [[-0.2, -KNOB_R], [0.2, -KNOB_R], [0.4, KNOB_R - 0.15], [0, KNOB_R], [-0.4, KNOB_R - 0.15]]

function Overlay2D({ part, info, live, input }) {
  toneVoice(part.id, beepOf(live), { vol: 0.6 })
  const d = lcdData(part, live, input)
  const [x0, y0] = info.project([-LCD.w / 2, 0, LCD.z - LCD.d / 2])
  const [x1, y1] = info.project([LCD.w / 2, 0, LCD.z + LCD.d / 2])
  const [cx, cy] = info.project([DIAL.x, 0, DIAL.z])
  const k = info.project([1, 0, 0])[0] - info.project([0, 0, 0])[0] // px por cm
  const ang = MM_MODE[mmState(input, part.config).mode].ang
  return (
    <g pointerEvents="none">
      <image href={lcdUrl(part.id, d)} x={x0} y={y0} width={x1 - x0} height={y1 - y0} preserveAspectRatio="none" />
      {d.light && d.kind !== 'off' && <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="#c8ffe6" opacity={0.18} />}
      <g transform={`translate(${cx} ${cy}) rotate(${ang})`}>
        <circle r={(KNOB_R + 0.05) * k} fill="#3a3e45" stroke="#2b2e33" strokeWidth={0.12 * k} />
        {/* (y do SVG = +z: a ponta estreita aponta para o mostrador, −z) */}
        <polygon points={GRIP2D.map(([x, z]) => `${x * k},${z * k}`).join(' ')} fill="#2f3237" stroke="#1d1f23" strokeWidth={0.05 * k} />
        <rect x={-0.045 * k} y={-(KNOB_R - 0.15) * k} width={0.09 * k} height={0.6 * k} fill="#d9d9d9" />
      </g>
    </g>
  )
}

export default [{ type: 'multimetro', Model, Overlay2D }]
