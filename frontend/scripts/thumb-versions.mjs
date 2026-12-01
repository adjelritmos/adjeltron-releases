// Versão das miniaturas das peças (imagem da paleta e do editor 2D), calculada no Node a partir dos
// ficheiros-fonte — antes era o browser que a calculava, e para isso o site levava ~2 MB do código
// cru dos modelos (Studio.jsx com ?raw) e passava segundos a fazer hashes no arranque.
// Usado por:
//   - vite.shared.js → módulo virtual "virtual:thumb-versions" ({ ALL, PER_TYPE }) lido pelo Studio
//   - scripts/part-thumbs.mjs → gera public/thumbs/ (imagens já prontas para quem visita)
//   - scripts/vercel-bundle.mjs → avisa quando há miniaturas desatualizadas
// A versão de CADA peça junta o código comum (kit, ajudantes _*.jsx, luz do estúdio), o ficheiro do
// modelo da peça (ou models.jsx para os modelos de base) e a definição dela (shared/parts ou
// components.js) com as funções: mudar uma peça só invalida a miniatura dessa peça.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const THREE = path.join(FRONTEND, 'src', 'components', 'three')
const SHARED = path.resolve(FRONTEND, '..', 'shared')
const DPR = 3 // tem de ser o mesmo de Studio.jsx (nitidez das imagens 2D)

const hstr = (s, seed = 5381) => {
  let x = seed
  for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0
  return x
}
const read = (f) => fs.readFileSync(f, 'utf8')
const dir = (d, re) =>
  Object.fromEntries(
    fs
      .readdirSync(d)
      .filter((f) => re.test(f))
      .sort()
      .map((f) => [f, read(path.join(d, f))]),
  )

// ficheiros que contam para as versões (para o servidor de desenvolvimento saber quando recalcular)
export function watchedFile(file) {
  const f = path.resolve(file)
  return f.startsWith(path.join(THREE, 'parts') + path.sep) || f.startsWith(path.join(SHARED, 'parts') + path.sep) || [path.join(THREE, 'models.jsx'), path.join(THREE, 'kit.jsx'), path.join(THREE, 'StudioEnvironment.jsx'), path.join(SHARED, 'components.js')].includes(f)
}

export async function thumbVersions() {
  const THREE_SRC = dir(path.join(THREE, 'parts'), /\.jsx?$/)
  const SHARED_SRC = dir(path.join(SHARED, 'parts'), /\.js$/)
  const modelsSrc = read(path.join(THREE, 'models.jsx'))
  const catalogSrc = read(path.join(SHARED, 'components.js'))
  const kitSrc = read(path.join(THREE, 'kit.jsx'))
  const envSrc = read(path.join(THREE, 'StudioEnvironment.jsx'))
  // ?t= : no servidor de desenvolvimento o catálogo muda sem reiniciar o Node
  const { DEFS } = await import(`${pathToFileURL(path.join(SHARED, 'components.js')).href}?t=${Date.now()}`)

  const COMMON = hstr([`dpr${DPR}`, kitSrc, envSrc, ...Object.keys(THREE_SRC).filter((k) => k.startsWith('_')).map((k) => THREE_SRC[k])].join('\n'))
  const filesOf = (src, type) => {
    const exact = Object.keys(src).filter((k) => src[k].includes(`type: '${type}'`))
    return exact.length ? exact : Object.keys(src).filter((k) => src[k].includes(`'${type}'`))
  }
  // as funções contam só pelo nome: o código delas já entra pelo conteúdo do ficheiro, e o
  // Function.toString() não dá o mesmo texto no Node e no Bun (as versões têm de ser iguais nos dois)
  // os números calculados (sin/cos) também diferem no último dígito entre os dois: arredondados
  const defStr = (type) => JSON.stringify(DEFS[type], (_, v) => (typeof v === 'function' ? `fn:${v.name}` : typeof v === 'number' ? +v.toPrecision(10) : v))
  const PER_TYPE = {}
  for (const type of Object.keys(DEFS)) {
    const own = filesOf(THREE_SRC, type)
    const model = own.length ? own.map((k) => THREE_SRC[k]).join('\n') : modelsSrc // sem ficheiro próprio: modelo de base
    const def = own.length ? filesOf(SHARED_SRC, type).map((k) => SHARED_SRC[k]).join('\n') : catalogSrc
    PER_TYPE[type] = hstr(`${model}\n${def}\n${defStr(type)}`, COMMON).toString(36)
  }
  // versão de tudo junto (cache das pré-visualizações dos projetos, ProjectPreview.jsx)
  const ALL = hstr(Object.entries(PER_TYPE).map(([k, v]) => `${k}:${v}`).join('|')).toString(36)
  return { ALL, PER_TYPE }
}

// miniaturas prontas em public/thumbs: { tipo: [versão, temImagem2D] }
export const THUMBS_DIR = path.join(FRONTEND, 'public', 'thumbs')
export const MANIFEST = path.join(THREE, 'thumbs-manifest.json') // importado pelo browser (functions/partThumbs.js)
export function readManifest() {
  try {
    return JSON.parse(read(MANIFEST))
  } catch {
    return {}
  }
}

if (import.meta.main || process.argv[1] === fileURLToPath(import.meta.url)) {
  const { PER_TYPE } = await thumbVersions()
  const man = readManifest()
  const stale = Object.keys(PER_TYPE).filter((t) => man[t]?.[0] !== PER_TYPE[t])
  console.log(`${Object.keys(PER_TYPE).length} peças; miniaturas prontas desatualizadas ou em falta: ${stale.length}${stale.length ? ` (${stale.slice(0, 12).join(', ')}${stale.length > 12 ? '…' : ''})` : ''}`)
  if (process.argv.includes('--check') && stale.length) process.exit(1)
}
