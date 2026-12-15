// Dados que antes vinham do backend (exemplos, trechos de código, diagnóstico elétrico),
// agora calculados no próprio browser. Carregado só quando é preciso (import dinâmico).
import { PRESETS, CODE_SNIPPETS, CODE_BLINK } from '@engine/sim/examples.js'
import { exampleGroup } from '@shared/exampleGroups.js'
import { trackInfo } from '@shared/tracks.js'
import { m } from '@shared/i18n.js'
import { DEFS } from '@shared/components.js'
import { diagnose as diagnoseCircuit } from '@engine/sim/electrical.js'

// exemplos extra (um ficheiro por tema em src/engine/sim/examples/), como o examples/index.js do Bun
const FILES = import.meta.glob(['../engine/sim/examples/*.js', '!../engine/sim/examples/index.js'], { eager: true })
for (const k of Object.keys(FILES).sort()) {
  Object.assign(PRESETS, FILES[k].PRESETS || {})
  Object.assign(CODE_SNIPPETS, FILES[k].SNIPPETS || {})
}
// versões em Fogu e em MicroPython dos exemplos em C++ (export FOGU / MICROPYTHON = { chave: código })
for (const m of Object.values(FILES)) for (const [k, code] of Object.entries(m.FOGU || {})) if (PRESETS[k]) PRESETS[k].fogu = code
for (const m of Object.values(FILES)) for (const [k, code] of Object.entries(m.MICROPYTHON || {})) if (PRESETS[k]) PRESETS[k].micropython = code

export function examples() {
  return Object.entries(PRESETS)
    .map(([id, p]) => {
      const g = exampleGroup(id, p.cat)
      return { id, name: p.name, track: p.track, cat: g.label, order: g.order }
    })
    .sort((a, b) => a.order - b.order)
}

// tipo de peça → exemplos que a usam (ficha da peça em /componentes); calculado uma vez
let byPart = null
export function examplesUsing(type) {
  if (!byPart) {
    byPart = {}
    for (const e of examples()) {
      let parts = []
      try {
        parts = PRESETS[e.id].build().parts || []
      } catch {
        continue
      }
      for (const t of new Set(parts.map((p) => p.type))) (byPart[t] ||= []).push(e.id)
    }
  }
  // o nome lido agora: segue o idioma escolhido
  return (byPart[type] || []).map((id) => ({ id, name: PRESETS[id].name }))
}

export function example(id) {
  const p = PRESETS[id]
  if (!p) throw new Error(m('exemplo desconhecido', 'unknown example'))
  const { parts, wires } = p.build()
  // coloca o veículo na partida da pista
  const st = trackInfo(p.track).start
  for (const q of parts) if (DEFS[q.type]?.vehicle && !q.parent) Object.assign(q, { pos: [st.x, 0, st.z], rot: [0, (st.theta * 180) / Math.PI, 0] })
  // as versões do programa (C/C++, Fogu com a biblioteca mcu, MicroPython), para o seletor de
  // linguagem do editor trocar o código do exemplo; as que faltam ficam a null (o editor avisa)
  const lang = p.lang || 'cpp'
  const alt = { cpp: p.cpp || null, fogu: p.fogu || null, micropython: p.micropython || null, [lang]: p.code }
  return { id, projectName: p.name, track: p.track, code: p.code, lang, alt, parts, wires }
}

export const snippets = () => ({ default: CODE_BLINK, snippets: CODE_SNIPPETS })
export const diagnose = (parts, wires) => diagnoseCircuit(parts, wires).issues
