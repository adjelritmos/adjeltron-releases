// Construções do ESP-IDF que aparecem nos programas da ESP32-CAM (esp_http_server.h), passadas a
// C++ que os outros passos já conhecem:
//   httpd_handle_t servidor = NULL;                       → inteiro (handle opaco)
//   httpd_uri_t u = { .uri = "/", .handler = pagina };    → httpd_uri_t u; u.uri = "/"; u.handler = pagina;
import { matchClose } from './compiler-extras.js'

const splitTop = (t) => {
  const out = []
  let depth = 0
  let cur = ''
  for (const ch of t) {
    if ('([{'.includes(ch)) depth++
    else if (')]}'.includes(ch)) depth--
    if (ch === ',' && !depth) (out.push(cur), (cur = ''))
    else cur += ch
  }
  return [...out, cur].map((x) => x.trim()).filter(Boolean)
}

export function espTransforms(s, classes) {
  if (/\bhttpd_/.test(s)) s = s.replace(/\bhttpd_handle_t\b/g, 'long').replace(/\bhttpd_err_code_t\b/g, 'int')
  // char texto[32] = {0,};  → char texto[32];  (os vetores de texto já nascem a zeros)
  s = s.replace(/\b(char\s+\w+\s*\[[^\]\n]+\])\s*=\s*\{\s*0?\s*,?\s*\}/g, '$1')
  if (!/=\s*\{\s*\./.test(s)) return s
  const re = new RegExp(`\\b(?:static\\s+)?(?:const\\s+)?(${classes.join('|')})\\s+(\\w+)\\s*=\\s*(?=\\{\\s*\\.)`, 'g')
  let m
  while ((m = re.exec(s))) {
    const open = m.index + m[0].length
    const close = matchClose(s, open)
    if (close < 0) break
    const sets = splitTop(s.slice(open + 1, close)).map((x) => `${m[2]}${x.replace(/\s*=\s*/, ' = ')};`)
    const rep = `${m[1]} ${m[2]}; ${sets.join(' ')}`
    const end = s[close + 1] === ';' ? close + 2 : close + 1
    const lines = '\n'.repeat((s.slice(m.index, end).match(/\n/g) || []).length)
    s = s.slice(0, m.index) + rep + lines + s.slice(end)
    re.lastIndex = m.index + rep.length
  }
  return s
}
