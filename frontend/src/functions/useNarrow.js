// Ecrã estreito (telemóvel, < 768 px): a bancada mostra um painel de cada vez (código OU
// circuito) em vez dos dois lado a lado, que não cabem.
import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 767px)'
const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null
const subscribe = (cb) => {
  mq?.addEventListener?.('change', cb)
  return () => mq?.removeEventListener?.('change', cb)
}
export const isNarrow = () => !!mq?.matches
export const useNarrow = () => useSyncExternalStore(subscribe, isNarrow, () => false)
