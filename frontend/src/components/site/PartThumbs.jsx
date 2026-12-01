// Miniaturas das peças no site (/componentes): as mesmas do catálogo do simulador. Vêm prontas de
// public/thumbs (functions/partThumbs.js) — este ficheiro faz parte do pacote da página inicial,
// por isso não importa o store nem os modelos 3D. O estúdio 3D (Studio.jsx, pesado) e o store só se
// descarregam quando falta alguma miniatura (peça nova ou alterada desde a última geração).
import { Suspense } from 'react'
import { lazyReload } from '../../functions/staleChunks.js'
import { staticThumbs, missingThumbs } from '../../functions/partThumbs.js'

const FORCE_ALL = import.meta.env.DEV && new URLSearchParams(location.search).get('thumbs') === 'all'
const READY = FORCE_ALL ? {} : staticThumbs()
const MISSING = FORCE_ALL || missingThumbs().length > 0
const Studio = lazyReload(() => import('../three/Studio.jsx').then((m) => ({ default: m.Studio })))
const StoreThumb = lazyReload(() => import('./PartThumbsLive.jsx'))

export function ThumbHost() {
  if (!MISSING) return null
  return (
    <Suspense fallback={null}>
      <Studio />
    </Suspense>
  )
}

export const Dot = () => (
  <div className="w-full h-full grid place-items-center">
    <div className="w-3 h-3 rounded-full bg-neutral-600 animate-pulse" />
  </div>
)

export const ThumbImg = ({ src }) => <img src={src} alt="" loading="lazy" decoding="async" draggable={false} className="w-full h-full object-contain p-3" />

export function PartThumb({ type }) {
  if (READY[type]) return <ThumbImg src={READY[type].iso} />
  // ainda por desenhar: segue o store, onde o Studio a vai pôr
  return (
    <Suspense fallback={<Dot />}>
      <StoreThumb type={type} />
    </Suspense>
  )
}
