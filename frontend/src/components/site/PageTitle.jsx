// Título do separador do browser por página, no idioma da interface (antes era sempre
// "adjeltron — Desenho e simulação de Circuitos").
import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useT } from '../../i18n/index.js'

const TITLES = {
  '/': { pt: 'Desenho e simulação de circuitos', en: 'Circuit design and simulation' },
  '/funcionalidades': { pt: 'Funcionalidades', en: 'Features' },
  '/componentes': { pt: 'Componentes', en: 'Components' },
  '/exemplos': { pt: 'Exemplos', en: 'Examples' },
  '/sobre': { pt: 'Sobre', en: 'About' },
  '/descarregar': { pt: 'Descarregar', en: 'Download' },
  '/licencas': { pt: 'Licenças', en: 'Licenses' },
  '/app': { pt: 'Bancada', en: 'Workbench' },
}
const NOT_FOUND = { pt: 'Página não encontrada', en: 'Page not found' }

export function PageTitle() {
  const t = useT()
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '') || '/'
  const name = t(TITLES[path] || NOT_FOUND)
  useEffect(() => {
    document.title = `${name} · adjeltron`
    // (o atributo lang também segue a interface, para leitores de ecrã e tradutores automáticos)
    document.documentElement.lang = t({ pt: 'pt', en: 'en' })
  }, [name, t])
  return null
}
