// App desktop: avisa quando há uma versão nova (última Release do repositório adjeltron-releases) e
// atualiza com um botão. Quem descarrega e instala é a app (src-tauri/src/update.rs).
import { useEffect, useState } from 'react'
import { Button, Popover, PopoverTrigger, PopoverContent } from '@heroui/react'
import { Download, ExternalLink, RefreshCw } from 'lucide-react'
import { DESKTOP } from '../../services/platform.js'
import { useStore, projectHash } from '../../contexts/store.js'
import { confirmDialog } from '../common/ConfirmDialog.jsx'
import { useT } from '../../i18n/index.js'

const tauri = () => globalThis.__TAURI_INTERNALS__
const EVERY = 6 * 60 * 60 * 1000 // volta a perguntar a cada 6 h (a app pode ficar aberta dias)
let warned = null // versão já anunciada (um aviso por versão, também ao mudar de idioma)

// notas da Release sem o markdown mais comum (só para ler no popover)
const plain = (md) =>
  String(md || '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .trim()

export function UpdateButton() {
  const t = useT()
  const [info, setInfo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!DESKTOP || !tauri()) return
    const check = () =>
      tauri()
        .invoke('update_check')
        .then((u) => {
          if (!u?.available) return
          setInfo(u)
          if (warned !== u.version) {
            warned = u.version
            useStore.getState().notify(t('wb.update.toast', { version: u.version }))
          }
        })
        .catch(() => {}) // sem rede: tenta outra vez mais tarde
    const first = setTimeout(check, 4000)
    const again = setInterval(check, EVERY)
    return () => {
      clearTimeout(first)
      clearInterval(again)
    }
  }, [t])

  if (!info) return null

  const install = async () => {
    if (!info.asset) return tauri().invoke('update_open_page', { url: info.page })
    // a app fecha para se atualizar: avisa se houver alterações por guardar
    const st = useStore.getState()
    if (st.parts.length && projectHash(st) !== st.savedHash) {
      const go = await confirmDialog({ title: t('wb.update.title', { version: info.version }), message: t('wb.update.unsaved'), confirmLabel: t('wb.update.now'), danger: true })
      if (!go) return
    }
    setBusy(true)
    try {
      const mode = await tauri().invoke('update_install', { url: info.asset })
      st.notify(mode === 'restart' ? t('wb.update.restarting') : t('wb.update.manual'))
      if (mode !== 'restart') setBusy(false)
    } catch (e) {
      st.notify(t('wb.update.failed', { error: String(e?.message || e) }))
      setBusy(false)
    }
  }

  return (
    <Popover placement="bottom-end" isOpen={open} onOpenChange={setOpen}>
      <PopoverTrigger>
        <Button size="sm" color="primary" variant="flat" className="bg-sky-500/15 text-sky-300 data-[hover=true]:bg-sky-500/25 min-w-0 px-2 sm:px-3" startContent={<Download size={14} />} aria-label={t('wb.update.title', { version: info.version })}>
          <span className="hidden sm:inline">{t('wb.update.button')}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0 border border-white/10 bg-neutral-950">
        <div className="flex flex-col gap-3 p-4 w-full">
          <div>
            <div className="text-sm font-semibold text-white">{t('wb.update.title', { version: info.version })}</div>
            <div className="text-xs text-neutral-500 mt-0.5">{t('wb.update.current', { version: info.current })}</div>
          </div>
          {plain(info.notes) && <div className="max-h-40 overflow-auto text-xs text-neutral-400 whitespace-pre-wrap leading-relaxed">{plain(info.notes)}</div>}
          <div className="flex gap-2">
            <Button size="sm" color="primary" className="flex-1 font-medium" isLoading={busy} startContent={busy ? null : <RefreshCw size={14} />} onPress={install}>
              {busy ? t('wb.update.downloading') : t('wb.update.now')}
            </Button>
            <Button size="sm" variant="flat" isDisabled={busy} startContent={<ExternalLink size={14} />} onPress={() => tauri().invoke('update_open_page', { url: info.page }).catch(() => {})}>
              {t('wb.update.notes')}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
