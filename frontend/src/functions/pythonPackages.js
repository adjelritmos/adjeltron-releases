// Bibliotecas de MicroPython: pacotes .py de um .zip e instalação a partir do índice oficial
// micropython-lib (o mesmo de "mip.install" e do gestor de pacotes do Thonny).
import { strFromU8 } from 'fflate'

const INDEX = 'https://micropython.org/pi/v2'
const SKIP = /^(setup|main|boot|conftest)\.py$/

// ficheiros de um .zip → { name, files }: guarda as pastas dos pacotes ("umqtt/simple.py") e tira as
// que só arrumam o repositório ("repo-main/", "src/", "lib/")
export function pythonLibFromZip(all, zipName) {
  let files = Object.entries(all).filter(([p]) => /\.py$/i.test(p) && !SKIP.test(p.split('/').at(-1)))
  const strip = () => {
    const top = files[0]?.[0].split('/')[0]
    if (!top || !files.every(([p]) => p.startsWith(`${top}/`))) return false
    const wrapper = /^(src|lib|micropython)$/i.test(top) || Object.keys(all).some((p) => p.startsWith(`${top}/`) && /^(readme.*|licen[cs]e.*|setup\.py|package\.json|manifest\.py|\.gitignore)$/i.test(p.slice(top.length + 1)))
    if (!wrapper || files.some(([p]) => p === `${top}/__init__.py`)) return false
    files = files.map(([p, d]) => [p.slice(top.length + 1), d])
    all = Object.fromEntries(Object.entries(all).filter(([p]) => p.startsWith(`${top}/`)).map(([p, d]) => [p.slice(top.length + 1), d]))
    return true
  }
  while (strip());
  if (!files.length) return null
  return { name: zipName.replace(/\.zip$/i, '').replace(/-(main|master)$/i, ''), files: Object.fromEntries(files.map(([p, d]) => [p, strFromU8(d)])) }
}

// módulos que o programa pode importar: "ssd1306.py" → ssd1306, "umqtt/simple.py" → umqtt.simple
export const pythonModules = (files) => [...new Set(Object.keys(files).filter((f) => /\.py$/i.test(f)).map((f) => f.replace(/\.py$/i, '').replace(/\/__init__$/, '').split('/').join('.')))]

const get = async (path) => {
  const res = await fetch(`${INDEX}/${path}`)
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status })
  return res
}

// nomes de todos os pacotes: [{ name, description }] (lido uma vez)
let index = null
export const pythonIndex = () =>
  (index ||= get('index.json')
    .then((r) => r.json())
    .then((j) => j.packages.map(({ name, description }) => ({ name, description })))
    .catch((e) => {
      index = null
      throw e
    }))

// pacote e as suas dependências → uma biblioteca por pacote
export async function installPython(name, seen = new Set()) {
  if (seen.has(name)) return []
  seen.add(name)
  const pkg = await (await get(`package/py/${encodeURIComponent(name)}/latest.json`)).json()
  const files = await Promise.all((pkg.hashes || []).map(async ([path, hash]) => [path, await (await get(`file/${hash.slice(0, 2)}/${hash}`)).text()]))
  const libs = files.length ? [{ name, files: Object.fromEntries(files) }] : []
  for (const [dep] of pkg.deps || []) libs.push(...(await installPython(dep, seen)))
  return libs
}
