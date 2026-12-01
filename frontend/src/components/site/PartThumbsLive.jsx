// Miniatura que ainda não estava pronta: aparece quando o Studio a desenhar (ver PartThumbs.jsx).
import { useStore } from '../../contexts/store.js'
import { Dot, ThumbImg } from './PartThumbs.jsx'

export default function PartThumbLive({ type }) {
  const t = useStore((s) => s.thumbs[type])
  return t?.iso ? <ThumbImg src={t.iso} /> : <Dot />
}
