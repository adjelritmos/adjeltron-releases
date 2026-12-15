// Janela flutuante "Câmara": a vista ao vivo de uma câmara da montagem (módulo ou ESP32-CAM) (renderizada em
// three/CameraFeeds.jsx a partir da objetiva). Fica por cima de tudo e arrasta-se pelo cabeçalho
// (FloatingPanel). Só há imagem com a simulação a correr e o programa a usar a câmara. Se o programa usa a
// câmara (esp_camera.h) mostra o tamanho/formato pedido e, em tons de cinzento, a imagem como o
// programa a recebe.
import { useEffect, useMemo, useRef, useState } from 'react'
import { FloatingPanel } from './FloatingPanel.jsx'
import { Button, Chip, Select, SelectItem, Tooltip } from '@heroui/react'
import { Camera } from 'lucide-react'
import { useStore } from '../../contexts/store.js'
import { simRef } from '../../contexts/simRef.js'
import { camFeed, CAM_W, CAM_H } from '../three/CameraFeeds.jsx'
import { isCamera } from '@shared/cameras.js'
import { useT } from '../../i18n/index.js'

const GRAY = 3 // PIXFORMAT_GRAYSCALE (libs/esp_camera.js)
const JPEG = 4

// botão da barra da Montagem 3D (só aparece se houver uma câmara na montagem)
export function CameraToggle() {
  const t = useT()
  const has = useStore((s) => s.parts.some(isCamera))
  const open = useStore((s) => s.camOpen)
  const set = useStore((s) => s.set)
  if (!has) return null
  return (
    <Tooltip content={t('wb.cam.tip')}>
      <Button size="sm" variant="flat" aria-pressed={open} className={`border border-white/10 ${open ? 'bg-white text-black' : 'bg-black/70'}`} onPress={() => set({ camOpen: !open })} startContent={<Camera size={14} />}>
        {t('wb.cam.button')}
      </Button>
    </Tooltip>
  )
}

export function CameraPanel() {
  const t = useT()
  const open = useStore((s) => s.camOpen)
  const parts = useStore((s) => s.parts)
  const camSel = useStore((s) => s.camSel)
  const set = useStore((s) => s.set)
  const cams = useMemo(() => parts.filter(isCamera), [parts])
  const id = cams.some((c) => c.id === camSel) ? camSel : cams[0]?.id
  const canvasRef = useRef(null)
  const [info, setInfo] = useState({ has: false, w: CAM_W, h: CAM_H, prog: null })

  useEffect(() => {
    if (!open || !id) return
    const draw = (fid) => {
      if (fid !== id) return
      const f = camFeed.frames.get(id)
      const cv = canvasRef.current
      // sem imagem (a simulação parou ou o programa ainda não ligou a câmara): "à espera"
      if (!f) return setInfo((o) => (o.has ? { ...o, has: false, prog: null } : o))
      if (!cv) return
      const cam = simRef.engine?.live?.[id]?.cam
      const prog = cam?.on ? { w: cam.w, h: cam.h, fmt: cam.fmt } : null
      let data = f.rgba
      // o programa pede tons de cinzento: mostra a imagem como ele a recebe (mesma fórmula)
      if (prog?.fmt === GRAY) {
        data = new Uint8ClampedArray(f.rgba)
        for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      }
      if (cv.width !== f.w) {
        cv.width = f.w
        cv.height = f.h
      }
      cv.getContext('2d').putImageData(new ImageData(data, f.w, f.h), 0, 0)
      setInfo((o) => (o.has && o.w === f.w && o.prog?.w === prog?.w && o.prog?.h === prog?.h && o.prog?.fmt === prog?.fmt ? o : { has: true, w: f.w, h: f.h, prog }))
    }
    draw(id)
    return camFeed.subscribe(draw)
  }, [open, id])

  if (!open || !cams.length) return null
  const fmtName = (f) => (f === JPEG ? 'JPEG' : f === GRAY ? t('wb.cam.gray') : t('wb.cam.color'))

  return (
    <FloatingPanel
      icon={<Camera size={14} className="text-neutral-300 shrink-0" />}
      title={t('wb.cam.title')}
      onClose={() => set({ camOpen: false })}
      closeLabel={t('common.close')}
      extra={
        info.prog && (
          <Chip size="sm" variant="flat" color="success" classNames={{ content: 'text-[10px]' }}>
            {t('wb.cam.program', { w: info.prog.w, h: info.prog.h, fmt: fmtName(info.prog.fmt) })}
          </Chip>
        )
      }
    >
        {cams.length > 1 && (
          <Select size="sm" aria-label={t('wb.cam.pick')} selectedKeys={[id]} onSelectionChange={(k) => set({ camSel: [...k][0] || null })}>
            {cams.map((c) => (
              <SelectItem key={c.id}>{c.label || c.id}</SelectItem>
            ))}
          </Select>
        )}
        <div className="relative rounded-md overflow-hidden bg-black border border-white/10" style={{ aspectRatio: `${CAM_W} / ${CAM_H}` }}>
          <canvas ref={canvasRef} width={CAM_W} height={CAM_H} className="w-full h-full block" />
          {!info.has && <div className="absolute inset-0 bg-black flex items-center justify-center text-xs text-neutral-500 px-4 text-center">{t('wb.cam.waiting')}</div>}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500">
          <span>{t('wb.cam.preview', { w: info.w, h: info.h })}</span>
        </div>
        {!info.prog && <p className="text-[11px] text-neutral-500 leading-snug">{t('wb.cam.hint')}</p>}
    </FloatingPanel>
  )
}
