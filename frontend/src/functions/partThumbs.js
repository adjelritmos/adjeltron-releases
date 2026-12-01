// Miniaturas das peças já prontas (public/thumbs, geradas por scripts/part-thumbs.mjs): quem visita
// o site já não tem de desenhar as ~360 peças em 3D no próprio browser antes de ver a paleta, o
// catálogo /componentes ou as peças no circuito 2D. Só as que mudaram desde a última geração (a
// versão não bate certo) é que o Studio (three/Studio.jsx) ainda desenha — e guarda — localmente.
// Módulo leve de propósito: não importa os modelos 3D.
import { PER_TYPE } from 'virtual:thumb-versions'
import MANIFEST from '../components/three/thumbs-manifest.json'

export const thumbVersion = (type) => PER_TYPE[type]
const BASE = `${import.meta.env.BASE_URL || '/'}thumbs/`

// { tipo: { iso, plan } } das miniaturas prontas e atualizadas
export function staticThumbs() {
  const out = {}
  for (const [type, [v, plan]] of Object.entries(MANIFEST)) {
    if (PER_TYPE[type] !== v) continue
    out[type] = { iso: `${BASE}${type}.iso.webp?v=${v}`, ...(plan ? { plan: `${BASE}${type}.plan.webp?v=${v}` } : {}) }
  }
  return out
}

// peças sem miniatura pronta (novas ou alteradas): o Studio tem de as desenhar
export const missingThumbs = () => Object.keys(PER_TYPE).filter((t) => MANIFEST[t]?.[0] !== PER_TYPE[t])
