// Câmara OV7670: placa verde com 4 furos, barra de 2 × 9 pinos, suporte preto e objetiva roscada.
import { RBox, Cyl, HeaderPins, SilkText, mat, geo, THREE } from '../kit.jsx'
import { PcbPlate, Smds } from './_boardKit.jsx'
import def from '@shared/parts/ov7670.js'

const T = 0.16
const HOLES = [[1.5, -1.5, 0.13], [1.5, 1.5, 0.13], [-1.5, -1.5, 0.13], [-1.5, 1.5, 0.13]]
const SMDS = [[-0.7, -0.9, 1, 'c'], [-0.7, -0.4, 1, 'r'], [-0.7, 0.4, 1, 'r'], [-0.7, 0.9, 1, 'c'], [0.2, 1.1, 0, 'C'], [0.7, 1.1, 0, 'c'], [0.2, -1.1, 0, 'C'], [0.7, -1.1, 0, 'c']]

function Model() {
  return (
    <group>
      <PcbPlate id="ov7670" w={3.5} d={3.5} t={T} r={0.1} holes={HOLES} color="#14623a" />
      <Smds id="ov7670" y={T} items={SMDS} />
      <group position={[0.45, 0, 0]}>
        <RBox size={[1.4, 0.5, 1.4]} r={0.06} pos={[0, T + 0.25, 0]} color="#161616" rough={0.55} />
        <Cyl r={0.6} h={0.35} pos={[0, 0.8, 0]} color="#1b1b1b" rough={0.5} seg={32} />
        <Cyl r={0.5} h={0.4} pos={[0, 1.15, 0]} color="#222222" rough={0.45} seg={32} />
        {[1.02, 1.1, 1.18, 1.26].map((y) => (
          <Cyl key={y} r={0.515} h={0.025} pos={[0, y, 0]} color="#2b2b2b" rough={0.6} seg={32} />
        ))}
        <mesh position={[0, 1.355, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={geo('ov7670Glass', () => new THREE.CircleGeometry(0.28, 28))} material={mat('#1d3b78', 0.6, 0.06)} />
        <mesh position={[-0.08, 1.357, -0.08]} rotation={[-Math.PI / 2, 0, 0]} geometry={geo('ov7670Glint', () => new THREE.CircleGeometry(0.06, 12))} material={mat('#9fb9e8', 0.4, 0.1)} />
      </group>
      <SilkText text="OV7670" pos={[1.45, T + 0.014, 0]} w={1} d={0.22} rotY={-Math.PI / 2} />
      <HeaderPins pins={def.pins} base={T - 0.11} />
    </group>
  )
}

export default { type: 'ov7670', Model }
