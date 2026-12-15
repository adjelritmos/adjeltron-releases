// Janela flutuante (Câmara, Página da placa): fica por cima de tudo (portal para o <body>, posição
// fixa), arrasta-se pelo cabeçalho e não sai do ecrã. Enquanto se arrasta, os iframes de dentro
// não "roubam" o rato (pointer-events desligados). z 45: acima dos painéis, abaixo dos menus e modais (z 50).
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Card, CardBody, CardHeader } from '@heroui/react'
import { GripHorizontal, X } from 'lucide-react'

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi))

// at: posição inicial (distância ao canto inferior direito do ecrã); width: px ou 'auto' (o conteúdo decide)
export function FloatingPanel({ icon, title, extra, onClose, closeLabel, at = { r: 16, b: 64 }, width = 344, z = 45, children }) {
  const [pos, setPos] = useState(at)
  const [dragging, setDragging] = useState(false)
  const drag = useRef(null)
  const box = useRef(null)
  // a janela do browser ficou mais pequena: a janela volta para dentro do ecrã
  useEffect(() => {
    const fit = () => {
      const el = box.current
      if (!el) return
      setPos((p) => ({ r: clamp(p.r, 0, window.innerWidth - 80), b: clamp(p.b, 0, window.innerHeight - el.offsetHeight) }))
    }
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])

  const onDown = (e) => {
    if (e.button !== 0 || e.target.closest?.('button,input,a,select,[role=button]')) return
    drag.current = { x: e.clientX, y: e.clientY, ...pos, h: box.current?.offsetHeight || 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onMove = (e) => {
    const d = drag.current
    if (!d) return
    // fica sempre pelo menos o cabeçalho à vista
    setPos({ r: clamp(d.r - (e.clientX - d.x), 80 - (box.current?.offsetWidth || 300), window.innerWidth - 80), b: clamp(d.b - (e.clientY - d.y), 40 - d.h, window.innerHeight - d.h) })
  }
  const onUp = () => {
    drag.current = null
    setDragging(false)
  }

  return createPortal(
    <Card ref={box} className="fixed max-w-[calc(100vw-16px)] border border-white/10 bg-[#0f0f0f]/95 backdrop-blur" style={{ right: pos.r, bottom: pos.b, width, zIndex: z }} shadow="lg" radius="lg">
      <CardHeader className="flex items-center gap-2 py-2 px-3 cursor-move select-none touch-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <GripHorizontal size={14} className="text-neutral-500 shrink-0" />
        {icon}
        <span className="text-sm font-medium text-white whitespace-nowrap">{title}</span>
        <span className="flex-1 min-w-0 flex justify-end overflow-hidden">{extra}</span>
        <Button size="sm" variant="light" isIconOnly radius="full" className="text-neutral-500 data-[hover=true]:text-white w-7 h-7 min-w-7" onPress={onClose} aria-label={closeLabel}>
          <X size={14} />
        </Button>
      </CardHeader>
      <CardBody className={`pt-0 px-3 pb-3 gap-2 ${dragging ? '[&_iframe]:pointer-events-none' : ''}`}>{children}</CardBody>
    </Card>,
    document.body,
  )
}
