// Prepara o site para a Vercel numa pasta autónoma (frontend/.vercel-out): o build do Vite (dist/)
// como site estático + regra SPA. O backend (Render) é indicado em VITE_API_URL no momento do build.
//   bun run thumbs            (com o bun run dev a correr: miniaturas das peças novas/alteradas)
//   VITE_API_URL=https://adjeltron-backend.onrender.com bun run build
//   bun scripts/vercel-bundle.mjs
//   cd .vercel-out && vercel deploy --prod   → publica (projeto adjeltron)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { thumbVersions, readManifest } from './thumb-versions.mjs'

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(FRONTEND, 'dist')
const OUT = path.join(FRONTEND, '.vercel-out')
if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('falta o build: corra primeiro bun run build')

// mantém a ligação ao projeto Vercel (.vercel/) entre execuções
for (const f of fs.existsSync(OUT) ? fs.readdirSync(OUT) : []) if (f !== '.vercel') fs.rmSync(path.join(OUT, f), { recursive: true, force: true })
fs.cpSync(DIST, path.join(OUT, 'public'), { recursive: true })
fs.writeFileSync(
  path.join(OUT, 'vercel.json'),
  JSON.stringify(
    {
      $schema: 'https://openapi.vercel.sh/vercel.json',
      framework: null,
      installCommand: '',
      buildCommand: '',
      outputDirectory: 'public',
      // os ficheiros existentes são servidos primeiro; o resto (/app, /exemplos…) é a SPA
      // (menos as imagens: uma que falte dá 404, e não a página HTML com 200 guardada em cache)
      rewrites: [{ source: '/((?!previews/|thumbs/|assets/).*)', destination: '/index.html' }],
      headers: [
        { source: '/assets/(.*)', headers: [{ key: 'cache-control', value: 'public, max-age=31536000, immutable' }] },
        // imagens dos exemplos: cache de uma semana
        { source: '/previews/(.*)', headers: [{ key: 'cache-control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
        // miniaturas das peças: o endereço leva a versão (?v=), por isso podem ficar em cache muito tempo
        { source: '/thumbs/(.*)', headers: [{ key: 'cache-control', value: 'public, max-age=31536000, immutable' }] },
      ],
    },
    null,
    2,
  ) + '\n',
)
const BACKEND = 'adjeltron-backend.onrender.com'
const api = fs.readdirSync(path.join(DIST, 'assets')).some((f) => f.endsWith('.js') && fs.readFileSync(path.join(DIST, 'assets', f), 'utf8').includes(BACKEND))
console.log(`site pronto para a Vercel em ${path.relative(process.cwd(), OUT) || '.'}${api ? ` (backend: ${BACKEND})` : ' — ATENÇÃO: build sem VITE_API_URL do backend'}`)

// miniaturas das peças por gerar (peças novas ou alteradas): continuam a funcionar, mas cada visitante
// tem de as desenhar no browser — corra scripts/part-thumbs.mjs antes do build
const { PER_TYPE } = await thumbVersions()
const man = readManifest()
const stale = Object.keys(PER_TYPE).filter((t) => man[t]?.[0] !== PER_TYPE[t])
if (stale.length) console.log(`ATENÇÃO: ${stale.length} miniaturas de peças desatualizadas (${stale.slice(0, 8).join(', ')}${stale.length > 8 ? '…' : ''}) — corra node scripts/part-thumbs.mjs (com o bun run dev a correr) e volte a fazer o build`)
