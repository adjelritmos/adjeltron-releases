// Dados da aplicação — tudo no browser (sem backend sempre ligado):
//  - exemplos, trechos de código e diagnóstico elétrico: calculados localmente (sim/localData.js);
//  - projetos guardados: localStorage deste browser (+ os projetos de src/data/projects, só de leitura,
//    até serem guardados por cima ou escondidos);
//  - miniaturas dos componentes: IndexedDB (podem ter vários MB).
// A única coisa que vai à rede é a compilação (POST /api/compile, ver simControl.js).

import { t, t as tr } from '../i18n/index.js'

const local = () => import('../sim/localData.js')

// ---------- projetos ----------
const PKEY = 'adjeltron:projects' // { [id]: { ...projeto, updated } }
const HIDDEN = 'adjeltron:projects-hidden' // ids de projetos de src/data/projects apagados aqui
const BUNDLED = import.meta.glob('../data/projects/*.json', { import: 'default' })
const bundledId = (path) => path.split('/').pop().replace(/\.json$/, '')
const bundledById = Object.fromEntries(Object.entries(BUNDLED).map(([p, load]) => [bundledId(p), load]))

// chave de um projeto: letras de qualquer alfabeto (cirílico, CJK…) e algarismos; sem acentos.
// (antes só a-z0-9: "Проект один", "日本語" e "🤖" davam todos "projeto" e substituíam-se uns aos outros)
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'projeto'
const readJson = (k, def) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? def
  } catch {
    return def
  }
}
const writeJson = (k, v) => localStorage.setItem(k, JSON.stringify(v))

async function listProjects() {
  const mine = readJson(PKEY, {})
  const hidden = new Set(readJson(HIDDEN, []))
  const out = Object.entries(mine).map(([id, p]) => ({ id, name: p.projectName, parts: p.parts?.length ?? 0, wires: p.wires?.length ?? 0, updated: p.updated || 0 }))
  for (const [id, load] of Object.entries(bundledById)) {
    if (mine[id] || hidden.has(id)) continue
    const p = await load()
    out.push({ id, name: p.projectName, parts: p.parts?.length ?? 0, wires: p.wires?.length ?? 0, updated: 0 })
  }
  return out.filter((p) => p.name).sort((a, b) => b.updated - a.updated)
}

async function loadProject(id) {
  const key = slug(id)
  const mine = readJson(PKEY, {})[key]
  if (mine) {
    const { updated: _, ...p } = mine
    return p
  }
  if (bundledById[key]) return structuredClone(await bundledById[key]())
  throw new Error(t({ pt: 'não encontrado', en: 'not found' }))
}

async function saveProject({ projectName, parts, wires, code, track, nvm, libs, lang }) {
  const all = readJson(PKEY, {})
  // a mesma chave só é reutilizada pelo projeto com o mesmo nome; outro nome que dê a mesma
  // chave ("Teste!" e "Teste?") fica com um sufixo (-2, -3…) em vez de apagar o outro
  const base = slug(projectName)
  const taken = (k) => (all[k] && all[k].projectName !== projectName) || (!all[k] && bundledById[k] && !readJson(HIDDEN, []).includes(k) && k !== base)
  let id = base
  for (let n = 2; taken(id); n++) id = `${base}-${n}`
  all[id] = { projectName, parts, wires, code, track, nvm, libs: libs?.length ? libs : undefined, lang: lang && lang !== 'cpp' ? lang : undefined, updated: Date.now() }
  try {
    writeJson(PKEY, all)
  } catch {
    throw new Error(t({ pt: 'O armazenamento do browser está cheio', en: 'The browser storage is full' }))
  }
  return { ok: true, id }
}

async function deleteProject(id) {
  const key = slug(id)
  const all = readJson(PKEY, {})
  // apagar o projeto do utilizador só apaga esse; o projeto incluído com a mesma chave (que ele
  // tapava) volta a aparecer. Só se esconde o incluído quando é ele que se apaga.
  if (all[key]) {
    delete all[key]
    writeJson(PKEY, all)
  } else if (bundledById[key]) writeJson(HIDDEN, [...new Set([...readJson(HIDDEN, []), key])])
  return { ok: true }
}

// ---------- miniaturas (IndexedDB) ----------
let dbp = null
function db() {
  dbp ||= new Promise((resolve, reject) => {
    const r = indexedDB.open('adjeltron', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('thumbs')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  return dbp
}
async function idb(mode, fn) {
  const d = await db()
  return new Promise((resolve, reject) => {
    const tx = d.transaction('thumbs', mode)
    const r = fn(tx.objectStore('thumbs'))
    tx.oncomplete = () => resolve(r?.result)
    tx.onerror = () => reject(tx.error)
  })
}
// uma entrada por peça: chave "tipo|versão" (versão por peça: three/Studio.jsx thumbVersion).
// Devolve { tipo: miniatura } das que estão na versão atual e apaga as antigas (e o formato antigo,
// uma entrada só com todas)
async function getThumbs(verOf) {
  const d = await db()
  const all = await new Promise((resolve, reject) => {
    const st = d.transaction('thumbs').objectStore('thumbs')
    const out = {}
    const r = st.openCursor()
    r.onsuccess = () => {
      const c = r.result
      if (!c) return resolve(out)
      out[c.key] = c.value
      c.continue()
    }
    r.onerror = () => reject(r.error)
  })
  const ok = {}
  const stale = []
  for (const [k, v] of Object.entries(all)) {
    const i = String(k).lastIndexOf('|')
    const type = i > 0 ? String(k).slice(0, i) : null
    if (type && v?.iso && String(k).slice(i + 1) === verOf(type)) ok[type] = v
    else stale.push(k)
  }
  if (stale.length) idb('readwrite', (s) => stale.forEach((k) => s.delete(k))).catch(() => {})
  return ok
}
async function putThumb(type, v, thumb) {
  await idb('readwrite', (s) => s.put(thumb, `${type}|${v}`))
  return { ok: true }
}

export const api = {
  examples: async () => (await local()).examples(),
  example: async (id) => (await local()).example(id),
  examplesUsing: async (type) => (await local()).examplesUsing(type),
  snippets: async () => (await local()).snippets(),
  diagnose: async (parts, wires) => (await local()).diagnose(parts, wires),
  listProjects,
  loadProject,
  saveProject,
  deleteProject,
  getThumbs,
  putThumb,
}
