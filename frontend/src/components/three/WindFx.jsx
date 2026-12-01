// Ar a sair das hélices e ventoinhas que estão a rodar (só durante a simulação): fios de ar
// claros que nascem no disco das pás, seguem o jato à velocidade do ar (shared/wind.js),
// abrem um pouco e desvanecem no alcance do jato — o mesmo jato que a física usa para empurrar
// o que está à frente (PhysicsWorld.jsx, blowAir). Liga/desliga em "Vento" (store.showWind).
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useStore } from '../../contexts/store.js'
import { simRef } from '../../contexts/simRef.js'
import { blows, windLocal } from '@shared/wind.js'

const MAX = 900 // fios de ar no total
const _o = new THREE.Vector3()
const _d = new THREE.Vector3()
const _u = new THREE.Vector3()
const _w = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _p = new THREE.Vector3()
const _c = new THREE.Color()
const Y = new THREE.Vector3(0, 1, 0)

export function WindFx() {
  const show = useStore((s) => s.showWind !== false)
  const mode = useStore((s) => s.mode)
  const parts = useStore((s) => s.parts)
  const sources = useMemo(() => parts.filter((p) => blows(p.type)), [parts])
  if (!show || mode !== 'sim' || !sources.length) return null
  return <WindParticles sources={sources} />
}

function WindParticles({ sources }) {
  const mesh = useRef()
  // partícula: posição, velocidade (cm/s), idade e vida (s), comprimento do fio
  const P = useMemo(() => Array.from({ length: MAX }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), age: 0, life: 1, len: 1 })), [])
  const spawnAcc = useRef(new Map())
  // fio de ar: tubo fino afunilado nas pontas, azul-claro meio transparente (visível sobre a mesa
  // clara e sobre fundos escuros; a mistura aditiva desaparecia no tampo bege)
  const geo = useMemo(() => new THREE.CylinderGeometry(0.03, 0.11, 1, 6, 1, true), [])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }), [])
  useFrame((_, dtRaw) => {
    const im = mesh.current
    if (!im) return
    const dt = Math.min(dtRaw, 0.1)
    const live = simRef.engine?.live || {}
    const paused = useStore.getState().paused
    let free = 0
    // nascem fios em cada fonte a soprar, à taxa da velocidade do ar e do tamanho do disco
    if (!paused)
      for (const f of sources) {
        const src = windLocal(f, live[f.id])
        const obj = simRef.objects.get(f.id)
        if (!src || !obj || src.v < 1) continue
        obj.updateWorldMatrix(true, false)
        _d.set(...src.dir).transformDirection(obj.matrixWorld)
        _o.set(...src.pos).applyMatrix4(obj.matrixWorld)
        _u.set(1, 0, 0)
        if (Math.abs(_u.dot(_d)) > 0.9) _u.set(0, 0, 1)
        _u.cross(_d).normalize()
        _w.crossVectors(_d, _u)
        // velocidade a que se desenha (cm/s): a do jato, mas entre 12 e 90 — mais depressa do que
        // isso o olho só via riscos soltos
        const v = Math.min(90, Math.max(12, src.v))
        const reach = Math.max(15, 16 * src.r)
        const rate = Math.min(320, 60 + src.r * 30) * Math.min(1, src.v / 30) // fios por segundo
        const acc = (spawnAcc.current.get(f.id) || 0) + rate * dt
        let n = Math.floor(acc)
        spawnAcc.current.set(f.id, acc - n)
        for (; n > 0; n--) {
          while (free < MAX && P[free].alive) free++
          if (free >= MAX) break
          const q = P[free]
          // ponto ao acaso no disco das pás (mais nas pontas, onde o ar anda mais)
          const a = Math.random() * Math.PI * 2
          const rr = src.r * Math.sqrt(0.15 + 0.85 * Math.random())
          q.p.copy(_o).addScaledVector(_u, Math.cos(a) * rr).addScaledVector(_w, Math.sin(a) * rr)
          // o jato abre ~8° e roda um pouco com as pás
          q.v.copy(_d).multiplyScalar(v).addScaledVector(_u, Math.cos(a) * v * 0.14).addScaledVector(_w, Math.sin(a) * v * 0.14).addScaledVector(_u, -Math.sin(a) * v * 0.08).addScaledVector(_w, Math.cos(a) * v * 0.08)
          q.age = 0
          q.life = (reach / v) * (0.6 + Math.random() * 0.6)
          q.len = Math.min(3.5, Math.max(0.8, v * 0.035))
          q.alive = true
        }
      }
    // move, desvanece e desenha
    let k = 0
    for (const q of P) {
      if (!q.alive) continue
      if (!paused) {
        q.age += dt
        q.v.multiplyScalar(1 - Math.min(0.9, dt * 0.8)) // o ar abranda
        q.p.addScaledVector(q.v, dt)
        if (q.age >= q.life || q.p.y < 0) {
          q.alive = false
          continue
        }
      }
      const t = q.age / q.life
      const fade = Math.sin(Math.PI * Math.min(1, t)) // aparece e desaparece suavemente
      _p.copy(q.p)
      _q.setFromUnitVectors(Y, _s.copy(q.v).normalize())
      // aparece e desvanece pela espessura e pelo comprimento (a transparência é a do material)
      _s.set(0.3 + 0.7 * fade, q.len * (0.3 + 0.7 * fade), 0.3 + 0.7 * fade)
      _m.compose(_p, _q, _s)
      im.setMatrixAt(k, _m)
      im.setColorAt(k, _c.setRGB(0.25 + 0.35 * (1 - fade), 0.6 + 0.2 * (1 - fade), 0.95))
      k++
    }
    im.count = k
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
  })
  return <instancedMesh ref={mesh} args={[geo, mat, MAX]} frustumCulled={false} renderOrder={5} />
}
