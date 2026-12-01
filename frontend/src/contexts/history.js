// Anular / refazer (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y) da montagem: peças e fios, no 2D e no 3D.
// Observa o store: cada mudança de parts/wires na construção guarda a montagem anterior. Uma
// rajada de mudanças seguidas (arrastar uma peça, escrever num campo) conta como um só passo:
// fecha-se 400 ms depois da última mudança e nunca a meio de um arrasto. Abrir outro projeto ou
// exemplo limpa o histórico. O código tem o anular do próprio editor (CodeMirror).
import { useStore } from './store.js'

const MAX = 100
let past = [] // montagens anteriores [{ parts, wires }]
let future = []
let pending = null // montagem antes da rajada em curso
let timer = null
let applying = false

const publish = () => {
  const s = useStore.getState()
  const canUndo = past.length > 0 || !!pending
  const canRedo = future.length > 0
  if (s.canUndo !== canUndo || s.canRedo !== canRedo) {
    applying = true
    useStore.setState({ canUndo, canRedo })
    applying = false
  }
}

function commit() {
  clearTimeout(timer)
  timer = null
  if (!pending) return
  // a meio de um arrasto (3D) ainda não fecha o passo
  if (useStore.getState().dragging3d) {
    timer = setTimeout(commit, 400)
    return
  }
  const s = useStore.getState()
  if (pending.parts !== s.parts || pending.wires !== s.wires) {
    past.push(pending)
    if (past.length > MAX) past.shift()
    future = []
  }
  pending = null
  publish()
}

export function clearHistory() {
  past = []
  future = []
  pending = null
  clearTimeout(timer)
  publish()
}

function restore(snap) {
  applying = true
  const s = useStore.getState()
  // a peça ou o fio selecionado pode já não existir
  const sel = s.selected
  const keep = sel && (sel.kind === 'part' ? snap.parts.some((p) => p.id === sel.id) : sel.kind === 'wire' ? snap.wires.some((w) => w.id === sel.id) : true)
  useStore.setState({ parts: snap.parts, wires: snap.wires, pendingPin: null, selected: keep ? sel : null })
  applying = false
}

export function undo() {
  commit()
  const s = useStore.getState()
  if (s.mode !== 'build' || !past.length) return false
  future.push({ parts: s.parts, wires: s.wires })
  restore(past.pop())
  publish()
  return true
}

export function redo() {
  commit()
  const s = useStore.getState()
  if (s.mode !== 'build' || !future.length) return false
  past.push({ parts: s.parts, wires: s.wires })
  restore(future.pop())
  publish()
  return true
}

useStore.subscribe((s, prev) => {
  if (applying) return
  // outro projeto / exemplo: o histórico não passa de um para o outro
  if (s.projectName !== prev.projectName || s.exampleId !== prev.exampleId) {
    clearHistory()
    return
  }
  if (s.parts === prev.parts && s.wires === prev.wires) return
  // durante a simulação a montagem não se edita (e a física não deve entrar no histórico)
  if (s.mode !== 'build' || prev.mode !== 'build') return
  if (!pending) pending = { parts: prev.parts, wires: prev.wires }
  clearTimeout(timer)
  timer = setTimeout(commit, 400)
  publish()
})
