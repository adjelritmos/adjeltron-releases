// "Página da placa": o WebServer do sketch numa janela flutuante (como a da Câmara) — arrasta-se
// pelo cabeçalho e redimensiona-se pelo canto, por isso a Montagem 3D continua à vista e vê-se o
// circuito a reagir aos botões da página.
// A página é servida em /api/gw/<sessão>/… pelo service worker /gw-sw.js no site (mesma origem do
// adjeltron) e pelo servidor Rust na app desktop (services/gateway.js, sim/desktop/net.js).
import { useState } from 'react'
import { Button, Input, Tooltip } from '@heroui/react'
import { ExternalLink, Globe, RotateCw } from 'lucide-react'
import { useStore } from '../../contexts/store.js'
import { useNet } from '../../contexts/netStore.js'
import { DEFS, boardProfile } from '@shared/components.js'
import { apiUrl } from '../../services/apiBase.js'
import { DESKTOP } from '../../services/platform.js'
import { useT } from '../../i18n/index.js'
import { FloatingPanel } from './FloatingPanel.jsx'

// placas com Wi-Fi (ESP32, Pico W, Pico 2 W) e a simulação a correr
const useWebBoard = () => {
  const isEsp = useStore((s) => s.parts.some((p) => boardProfile(p.type)?.wifi && DEFS[p.type]?.board))
  const running = useStore((s) => s.mode === 'sim')
  return isEsp && running
}

// botão da barra do editor: abre/fecha a janela
export function WebGatewayButton() {
  const t = useT()
  const show = useWebBoard()
  const session = useNet((s) => s.session)
  const open = useStore((s) => s.webOpen)
  const set = useStore((s) => s.set)
  if (!show) return null
  return (
    <Tooltip content={t('tools.web.openTip')} size="sm" delay={300} closeDelay={0}>
      <span>
        <Button size="sm" variant="light" isIconOnly aria-label={t('tools.web.open')} aria-pressed={open} className={`h-7 w-7 min-w-7 ${open ? 'text-white bg-white/10' : 'text-neutral-400'} data-[hover=true]:text-white`} isDisabled={!session} onPress={() => set({ webOpen: !open })}>
          <Globe size={14} />
        </Button>
      </span>
    </Tooltip>
  )
}

export function WebServerPanel() {
  const t = useT()
  const show = useWebBoard()
  const open = useStore((s) => s.webOpen)
  const set = useStore((s) => s.set)
  const session = useNet((s) => s.session)
  const [path, setPath] = useState('/')
  const [nonce, setNonce] = useState(0)

  if (!show || !open) return null
  const p = path.startsWith('/') ? path : `/${path}`
  // site: a própria origem (o service worker responde); desktop: o servidor Rust local
  const url = session ? (DESKTOP ? apiUrl(`/api/gw/${session}${p}`) : `/api/gw/${session}${p}`) : null

  return (
    <FloatingPanel
      icon={<Globe size={14} className="text-neutral-300 shrink-0" />}
      title={t('tools.web.title')}
      onClose={() => set({ webOpen: false })}
      closeLabel={t('common.close')}
      width="auto"
      at={{ r: 16, b: 64 }}
    >
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          setNonce((n) => n + 1)
        }}
      >
        <Input size="sm" variant="bordered" aria-label={t('tools.web.path')} value={path} onValueChange={setPath} classNames={{ input: 'font-mono text-xs', inputWrapper: 'h-7 min-h-7' }} />
        <Tooltip content={t('tools.web.reload')} size="sm" delay={300} closeDelay={0}>
          <Button size="sm" type="submit" variant="flat" isIconOnly aria-label={t('tools.web.reload')} className="h-7 w-7 min-w-7">
            <RotateCw size={13} />
          </Button>
        </Tooltip>
        <Tooltip content={t('tools.web.newTab')} size="sm" delay={300} closeDelay={0}>
          <Button size="sm" as="a" href={url || '#'} target="_blank" rel="noreferrer" variant="flat" isIconOnly aria-label={t('tools.web.newTab')} className="h-7 w-7 min-w-7">
            <ExternalLink size={13} />
          </Button>
        </Tooltip>
      </form>
      {/* redimensiona-se pelo canto inferior direito */}
      <div className="resize overflow-hidden rounded-md border border-white/10 bg-white" style={{ width: 420, height: 280, minWidth: 260, minHeight: 160, maxWidth: 'calc(100vw - 48px)', maxHeight: '70vh' }}>
        {url ? <iframe key={`${url}#${nonce}`} title={t('tools.web.iframe')} src={url} className="w-full h-full block border-0 bg-white" /> : <div className="text-neutral-500 text-sm p-6">{t('tools.web.notStarted')}</div>}
      </div>
    </FloatingPanel>
  )
}
