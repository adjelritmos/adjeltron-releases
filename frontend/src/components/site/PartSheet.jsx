// Ficha da peça em /componentes ("datasheet"): abre ao lado quando se escolhe um componente.
// Tudo vem do catálogo real (shared/components.js): o que o simulador usa é o que aqui se mostra —
// medidas, massa, pinos, propriedades configuráveis, biblioteca de Arduino, perfil da placa e os
// exemplos que usam a peça.
import { useEffect, useState } from 'react'
import { Link as RouterLink } from 'react-router'
import { Drawer, DrawerContent, DrawerHeader, DrawerBody, DrawerFooter, Button, Chip, Tabs, Tab, Spinner } from '@heroui/react'
import { Cpu, Ruler, Weight, Plug, SlidersHorizontal, BookOpen, PlayCircle, ExternalLink } from 'lucide-react'
import { DEFS, boardProfile } from '@shared/components.js'
import { CATALOG } from '@shared/catalog.js'
import { staticThumbs } from '../../functions/partThumbs.js'
import { api } from '../../services/api.js'
import { useT, useLang, locale } from '../../i18n/index.js'

const READY = staticThumbs()
const pinsVisible = (def) => (def.pins || []).filter((p) => !['bb', 'bbn', 'bbp'].includes(p.kind))
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString(locale(), { maximumFractionDigits: d })
// tipo elétrico do pino, por extenso (os tipos sem tradução mostram o código)
const kindName = (tr, kind) => {
  const k = tr(`site.sheet.kinds.${kind}`)
  return k.startsWith('site.') ? kind : k
}

// família e grupo do catálogo onde a peça aparece
function placeOf(type) {
  for (const f of CATALOG) for (const g of f.groups) if (g.types.includes(type)) return { family: f.label, group: g.label }
  return null
}

function Section({ icon, title, children }) {
  return (
    <section className="mb-6">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2.5">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  )
}

// tabela de duas colunas (nome → valor)
function Specs({ rows }) {
  const list = rows.filter(([, v]) => v !== undefined && v !== null && v !== '')
  if (!list.length) return null
  return (
    <dl className="grid grid-cols-[minmax(0,40%)_1fr] text-sm border border-white/10 rounded-lg overflow-hidden">
      {list.map(([k, v], i) => (
        <div key={k} className={`contents ${i % 2 ? '' : '[&>*]:bg-white/[0.03]'}`}>
          <dt className="px-3 py-2 text-neutral-400">{k}</dt>
          <dd className="px-3 py-2 text-neutral-100 tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function boardRows(type, tr) {
  const b = boardProfile(type)
  if (!b || !DEFS[type]?.board) return []
  const gpios = (b.pins || []).filter(Boolean).length
  const bits = b.adcMax ? Math.round(Math.log2(b.adcMax + 1)) : null
  return [
    [tr('site.sheet.mcu'), b.mcu || b.chip],
    [tr('site.sheet.clock'), b.cpuMHz ? `${b.cpuMHz} MHz` : null],
    [tr('site.sheet.sram'), b.sram ? `${b.sram} KB` : null],
    [tr('site.sheet.logic'), b.vio ? `${num(b.vio)} V` : null],
    [tr('site.sheet.gpio'), gpios || null],
    [tr('site.sheet.adc'), b.analog?.length ? `${b.analog.length} × ${bits} bits` : bits ? `${bits} bits` : null],
    [tr('site.sheet.pwm'), b.pwm === 'all' ? tr('site.sheet.pwmAll') : Array.isArray(b.pwm) ? b.pwm.length : null],
    [tr('site.sheet.dac'), b.dac?.length ? b.dac.map((n) => `GPIO${n}`).join(', ') : null],
    [tr('site.sheet.i2c'), b.i2c ? `SDA ${b.i2c.sda} · SCL ${b.i2c.scl}` : null],
    [tr('site.sheet.wireless'), b.wifi ? [b.wireless || 'Wi‑Fi', b.bluetooth && 'Bluetooth'].filter(Boolean).join(' · ') : null],
    [tr('site.sheet.fqbn'), b.fqbn ? <code className="text-xs">{b.fqbn}</code> : null],
  ]
}

function PinTable({ pins, tr }) {
  return (
    <div className="border border-white/10 rounded-lg overflow-hidden max-h-80 overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-neutral-900 text-neutral-400 text-xs">
          <tr>
            <th className="text-left font-medium px-3 py-2 w-28">{tr('site.sheet.pin')}</th>
            <th className="text-left font-medium px-3 py-2">{tr('site.sheet.function')}</th>
            <th className="text-left font-medium px-3 py-2 w-28">{tr('site.sheet.kind')}</th>
          </tr>
        </thead>
        <tbody>
          {pins.map((p, i) => (
            <tr key={p.id + i} className={i % 2 ? '' : 'bg-white/[0.03]'}>
              <td className="px-3 py-1.5 font-mono text-xs text-white">{p.id}</td>
              <td className="px-3 py-1.5 text-neutral-300">{p.label && p.label !== p.id ? p.label : '—'}</td>
              <td className="px-3 py-1.5 text-neutral-400 text-xs">{kindName(tr, p.kind)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function fieldRange(f, cfg, tr) {
  const unit = f.unit ? ` ${f.unit}` : ''
  if (f.type === 'select') {
    const cur = (f.options || []).find((o) => (Array.isArray(o) ? o[0] : o) === cfg)
    const label = Array.isArray(cur) ? cur[1] : cur
    return { range: tr('site.sheet.options', { n: (f.options || []).length }), def: label ?? cfg }
  }
  if (f.type === 'color') return { range: tr('site.sheet.anyColor'), def: cfg ? <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full border border-white/20" style={{ background: cfg }} />{cfg}</span> : null }
  if (f.type === 'range' || f.type === 'number') return { range: f.min !== undefined && f.max !== undefined ? `${f.min} … ${f.max}${unit}` : '', def: cfg !== undefined ? `${cfg}${unit}` : null }
  return { range: '', def: cfg !== undefined ? String(cfg) : null }
}

function Examples({ type, tr, onOpen }) {
  const [list, setList] = useState(null)
  const ver = useLang((s) => s.ver)
  useEffect(() => {
    let live = true
    setList(null)
    // os exemplos são pesados (modelos de montagem): só quando a ficha abre, e sem bloquear a animação
    const id = setTimeout(() => api.examplesUsing(type).then((l) => live && setList(l)).catch(() => live && setList([])), 250)
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [type, ver])
  if (list === null) return <Spinner size="sm" color="white" />
  if (!list.length) return <p className="text-sm text-neutral-500">{tr('site.sheet.noExamples')}</p>
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((e) => (
        <Button key={e.id} as={RouterLink} to={`/app?exemplo=${encodeURIComponent(e.id)}`} onPress={onOpen} size="sm" variant="bordered" className="border-white/15 text-neutral-200" startContent={<PlayCircle size={14} />}>
          {e.name}
        </Button>
      ))}
    </div>
  )
}

export function PartSheet({ type: chosen, onClose }) {
  const tr = useT()
  useLang((s) => s.ver) // nomes e textos do catálogo mudam com o idioma
  // a última escolhida continua no painel enquanto ele fecha (animação)
  const [type, setType] = useState(chosen)
  if (chosen && chosen !== type) setType(chosen)
  const def = type ? DEFS[type] : null
  const img = type ? READY[type] : null
  const place = type ? placeOf(type) : null
  const pins = def ? pinsVisible(def) : []
  const fields = def?.fields || []
  const [w, h, d] = def?.size || []
  return (
    <Drawer isOpen={!!chosen && !!def} onOpenChange={(o) => !o && onClose()} placement="right" size="2xl" backdrop="blur" classNames={{ base: 'bg-neutral-950 border-l border-white/10', closeButton: 'cursor-pointer' }}>
      <DrawerContent>
        {def && (
          <>
            <DrawerHeader className="flex flex-col gap-1.5 border-b border-white/10">
              <span className="text-[11px] uppercase tracking-wider text-neutral-500">{place ? `${place.family} · ${place.group}` : tr('site.sheet.title')}</span>
              <span className="text-xl font-semibold text-white leading-snug pr-8">{def.name}</span>
              <div className="flex flex-wrap gap-1.5">
                {def.short && def.short !== def.name && <Chip size="sm" variant="flat">{def.short}</Chip>}
                {def.board && <Chip size="sm" variant="flat" startContent={<Cpu size={12} className="ml-1" />}>{tr('site.sheet.board')}</Chip>}
                {def.lib?.header && <Chip size="sm" variant="flat" className="font-mono">{def.lib.header}</Chip>}
                {def.interactive && <Chip size="sm" variant="flat">{tr('site.sheet.interactive')}</Chip>}
              </div>
            </DrawerHeader>
            <DrawerBody className="py-5">
              {img && (
                <Tabs aria-label={tr('site.sheet.views')} size="sm" variant="bordered" classNames={{ tabList: 'border-1 border-white/10', cursor: '!bg-white', tabContent: 'group-data-[selected=true]:!text-black text-neutral-400 text-xs', panel: 'px-0' }}>
                  <Tab key="3d" title={tr('site.sheet.view3d')}>
                    <div className="relative h-72 rounded-xl overflow-hidden bg-[radial-gradient(ellipse_at_50%_40%,#2a2a2e,#141416)]">
                      <img src={img.iso} alt={def.name} draggable={false} className="absolute inset-0 w-full h-full object-contain p-4" />
                    </div>
                  </Tab>
                  {img.plan && (
                    <Tab key="2d" title={tr('site.sheet.view2d')}>
                      {/* a imagem do 2D pode ser muito maior do que o quadro (placas): encolhe para caber */}
                      <div className="relative h-72 rounded-xl overflow-hidden bg-[#141416]">
                        <img src={img.plan} alt={def.name} draggable={false} className="absolute inset-0 w-full h-full object-contain p-4" />
                      </div>
                    </Tab>
                  )}
                </Tabs>
              )}

              <p className="text-sm text-neutral-300 leading-relaxed mb-6 whitespace-pre-line">{def.description}</p>

              <Section icon={<Ruler size={14} />} title={tr('site.sheet.specs')}>
                <Specs
                  rows={[
                    [tr('site.sheet.size'), w ? `${num(w * 10)} × ${num(d * 10)} × ${num(h * 10)} mm` : null],
                    [tr('site.sheet.mass'), def.mass ? <span className="inline-flex items-center gap-1"><Weight size={12} className="text-neutral-500" />{num(def.mass)} g</span> : null],
                    [tr('site.sheet.pinCount'), pins.length || null],
                    ...boardRows(type, tr),
                  ]}
                />
                <p className="text-[11px] text-neutral-600 mt-1.5">{tr('site.sheet.sizeNote')}</p>
              </Section>

              {pins.length > 0 && (
                <Section icon={<Plug size={14} />} title={tr('site.sheet.pinout')}>
                  <PinTable pins={pins} tr={tr} />
                </Section>
              )}

              {fields.length > 0 && (
                <Section icon={<SlidersHorizontal size={14} />} title={tr('site.sheet.props')}>
                  <div className="border border-white/10 rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-neutral-900 text-neutral-400 text-xs">
                        <tr>
                          <th className="text-left font-medium px-3 py-2">{tr('site.sheet.prop')}</th>
                          <th className="text-left font-medium px-3 py-2">{tr('site.sheet.range')}</th>
                          <th className="text-left font-medium px-3 py-2">{tr('site.sheet.default')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fields.map((f, i) => {
                          const r = fieldRange(f, def.config?.[f.key], tr)
                          return (
                            <tr key={f.key || i} className={i % 2 ? '' : 'bg-white/[0.03]'}>
                              <td className="px-3 py-1.5 text-neutral-200">{f.label || f.key}</td>
                              <td className="px-3 py-1.5 text-neutral-400 tabular-nums">{r.range || '—'}</td>
                              <td className="px-3 py-1.5 text-neutral-300 tabular-nums">{r.def ?? '—'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </Section>
              )}

              {def.lib && (
                <Section icon={<BookOpen size={14} />} title={tr('site.sheet.library')}>
                  {def.lib.header && !def.lib.usage?.includes(`<${def.lib.header}>`) && (
                    <p className="text-sm text-neutral-300 mb-2">
                      <code className="font-mono text-white">#include &lt;{def.lib.header}&gt;</code>
                    </p>
                  )}
                  {def.lib.usage && <pre className="text-xs font-mono bg-black/50 border border-white/10 rounded-lg p-3 overflow-x-auto text-neutral-200 leading-relaxed">{def.lib.usage}</pre>}
                </Section>
              )}

              <Section icon={<PlayCircle size={14} />} title={tr('site.sheet.examples')}>
                <Examples type={type} tr={tr} onOpen={onClose} />
              </Section>
            </DrawerBody>
            <DrawerFooter className="border-t border-white/10">
              <Button variant="light" onPress={onClose} className="text-neutral-300">
                {tr('site.sheet.close')}
              </Button>
            </DrawerFooter>
          </>
        )}
      </DrawerContent>
    </Drawer>
  )
}
