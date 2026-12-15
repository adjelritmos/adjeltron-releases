// Painel esquerdo: barra de simulação (como a do Velxio), editor de código e monitor série
import { Button, ButtonGroup, Tabs, Tab, Chip, Kbd, Tooltip } from '@heroui/react'
import { Cpu, Zap, ChevronDown, ChevronRight, Pause, Play, RotateCcw, Square, Terminal, X, CircuitBoard } from 'lucide-react'
import { useStore } from '../../contexts/store.js'
import { CodePanel, SerialMonitor } from '../panels/panels.jsx'
import { startSim, stopSim, restartSim, setPaused, cancelCompile } from '../../services/simControl.js'
import { useNarrow } from '../../functions/useNarrow.js'
import { SerialPlotter } from '../panels/SerialPlotter.jsx'
import { MqttPanel } from '../panels/MqttPanel.jsx'
import { WebGatewayButton } from '../panels/WebGatewayModal.jsx'
import { Oscilloscope } from '../panels/Oscilloscope.jsx'
import { clearNvm } from '../../services/simControl.js'
import { DatabaseZap, Waves } from 'lucide-react'
import { confirmDialog } from '../common/ConfirmDialog.jsx'
import { LibrariesButton } from './LibrariesButton.jsx'
import { useT } from '../../i18n/index.js'

// ---------------- barra de simulação (como a do Velxio, por cima do editor) ----------------
function SimToolbar() {
  const t = useT()
  const mode = useStore((s) => s.mode)
  const paused = useStore((s) => s.paused)
  const busy = useStore((s) => !!s.compiling)
  const compiling = useStore((s) => s.compiling === true)
  const engineUsed = useStore((s) => s.simEngineUsed)
  const narrow = useNarrow()
  const set = useStore((s) => s.set)
  const running = mode === 'sim'
  const engineName = engineUsed === 'micropython' ? 'MicroPython' : engineUsed === 'avr' ? t('wb.sim.engineReal') : t('wb.sim.engineTranslator')
  return (
    <div className="flex items-center gap-2 shrink-0">
      {!running ? (
        <Tooltip placement='bottom' content={<span>{t('wb.sim.startTip')}</span>}>
          <Button isIconOnly size="sm" color="primary" className="font-semibold" aria-label={t('wb.sim.run')} isLoading={compiling} onPress={startSim}>
            {!compiling && <Play size={14} />}
          </Button>
        </Tooltip>
      ) : (
        <ButtonGroup size="sm">
          <Button isIconOnly color="danger" className="font-semibold" aria-label={t('wb.sim.stop')} onPress={stopSim}>
            {<Square size={13} />}
          </Button>
          <Button variant="bordered" isIconOnly aria-label={paused ? t('wb.sim.resume') : t('wb.sim.pause')} onPress={() => setPaused(!paused)}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </Button>
          <Tooltip placement='bottom' content={t('wb.sim.restartTip')}>
            <Button variant="bordered" isIconOnly aria-label={t('wb.sim.restart')} onPress={restartSim}>
              <RotateCcw size={14} />
            </Button>
          </Tooltip>
        </ButtonGroup>
      )}
      {/* compilação a demorar (servidor ocupado): dá para desistir e tentar de novo */}
      {busy && !running && (
        <Tooltip placement="bottom" content={t('wb.sim.cancel')}>
          <Button isIconOnly size="sm" variant="bordered" aria-label={t('wb.sim.cancel')} onPress={cancelCompile}>
            <X size={14} />
          </Button>
        </Tooltip>
      )}
      {/* telemóvel: um painel de cada vez — volta ao circuito */}
      {narrow && (
        <Tooltip placement="bottom" content={t('wb.pane.showCircuitTip')}>
          <Button isIconOnly size="sm" variant="flat" aria-label={t('wb.pane.showCircuitTip')} onPress={() => set({ editorOpen: false })}>
            <CircuitBoard size={14} />
          </Button>
        </Tooltip>
      )}
      <LibrariesButton />
      {running && engineUsed && (
        <Tooltip placement="bottom" content={engineName}>
          <Chip
            size="sm"
            variant="flat"
            aria-label={engineName}
            color={engineUsed === 'transpiler' ? 'default' : 'success'}
            className="hidden md:flex shrink-0 min-w-6 justify-center @max-[609px]:px-0"
            classNames={{ content: 'hidden @min-[610px]:inline' }}
            startContent={<span className="shrink-0">{engineUsed === 'transpiler' ? <Zap size={12} /> : <Cpu size={12} />}</span>}
          >
            {engineName}
          </Chip>
        </Tooltip>
      )}
    </div>
  )
}

// ---------------- painel esquerdo: editor + monitor série ----------------
export function EditorPane() {
  const t = useT()
  const consoleOpen = useStore((s) => s.consoleOpen)
  const n = useStore((s) => s.serial.length)
  const set = useStore((s) => s.set)
  const consoleTab = useStore((s) => s.consoleTab)
  const scopeOpen = useStore((s) => s.scopeOpen)
  const hasNvm = useStore((s) => !!s.nvm)
  const narrow = useNarrow()
  return (
    <div className="flex flex-col h-full min-h-0 gap-1.5">
      <div className="flex-1 min-h-0 flex flex-col rounded-xl overflow-hidden border border-white/[0.07] bg-[#0d0d0d]">
        {/* telemóvel: a barra do editor não chega para tudo — os botões da simulação ficam numa linha própria */}
        {narrow && (
          <div className="flex items-center gap-2 px-3 h-11 border-b border-white/10 shrink-0">
            <SimToolbar />
          </div>
        )}
        <div className="flex-1 min-h-0">
          <CodePanel toolbar={narrow ? null : <SimToolbar />} />
        </div>
      </div>
      <div className={`shrink-0 rounded-xl overflow-hidden border border-white/[0.07] bg-[#0a0a0a] flex flex-col ${consoleOpen ? 'h-60' : 'h-9'}`}>
        <div className="flex items-center gap-2 px-3 h-9 shrink-0 text-xs">
          <Button
            size="sm"
            variant="light"
            className="h-7 px-1.5 gap-2 text-neutral-300 data-[hover=true]:text-white font-medium text-xs"
            onPress={() => set({ consoleOpen: !consoleOpen })}
            startContent={<span className="text-neutral-500 flex items-center gap-2">{consoleOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<Terminal size={14} className="text-neutral-400" /></span>}
            endContent={n > 0 ? <Chip size="sm" variant="flat" classNames={{ closeButton: 'cursor-pointer', base: 'h-4', content: 'text-[10px] px-1 text-neutral-400' }}>{n}</Chip> : null}
          >
            {t('wb.console.serial')}
          </Button>
          {consoleOpen && (
            <Tabs
              size="sm"
              variant="light"
              aria-label={t('wb.console.tabsAria')}
              selectedKey={consoleTab}
              onSelectionChange={(k) => set({ consoleTab: String(k) })}
              classNames={{ closeButton: 'cursor-pointer', tabList: 'p-0 gap-0.5', tab: 'h-6 px-2', tabContent: 'text-[11px]' }}
            >
              <Tab key="monitor" title="Monitor" />
              <Tab key="plotter" title="Plotter" />
              <Tab key="mqtt" title="MQTT" />
            </Tabs>
          )}
          <div className="ml-auto flex items-center gap-0.5">
            <WebGatewayButton />
            <Tooltip placement='bottom' content={t('wb.console.scopeTip')} size="sm" delay={300} closeDelay={0}>
              <Button size="sm" variant={scopeOpen ? 'flat' : 'light'} isIconOnly aria-label={t('wb.console.scope')} className="h-7 w-7 min-w-7 text-neutral-400 data-[hover=true]:text-white" onPress={() => set({ scopeOpen: !scopeOpen })}>
                <Waves size={14} />
              </Button>
            </Tooltip>
            <Tooltip placement='bottom' content={hasNvm ? t('wb.console.clearNvmTip') : t('wb.console.clearNvmEmpty')} size="sm" delay={300} closeDelay={0}>
              <Button
                size="sm"
                variant="light"
                aria-label={t('wb.console.clearNvm')}
                isIconOnly={narrow}
                className={`h-7 min-w-0 text-xs text-neutral-500 data-[hover=true]:text-white ${narrow ? 'w-7' : 'px-2'}`}
                startContent={narrow ? undefined : <DatabaseZap size={13} />}
                onPress={async () => {
                  if (
                    await confirmDialog({
                      title: t('wb.console.clearNvm'),
                      message: t('wb.console.clearNvmMsg'),
                      confirmLabel: t('common.delete'),
                      danger: true,
                    })
                  )
                    clearNvm()
                }}
              >
                {narrow ? <DatabaseZap size={13} /> : t('wb.console.clearNvm')}
              </Button>
            </Tooltip>
            <Button size="sm" variant="light" className="h-7 min-w-0 px-2 text-xs text-neutral-500 data-[hover=true]:text-white" onPress={() => set({ serial: [] })}>
              {t('wb.console.clear')}
            </Button>
          </div>
        </div>
        {consoleOpen && <div className="flex-1 min-h-0">{consoleTab === 'plotter' ? <SerialPlotter /> : consoleTab === 'mqtt' ? <MqttPanel /> : <SerialMonitor />}</div>}
        <Oscilloscope />
      </div>
    </div>
  )
}
