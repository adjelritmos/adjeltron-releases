// Linguagens do programa e as bibliotecas do projeto que servem a cada uma (as de C++ e as de
// MicroPython ficam na mesma lista; um projeto pode ter das duas).
export const LANGS = ['cpp', 'fogu', 'micropython']
export const validLang = (l) => (LANGS.includes(l) ? l : 'cpp')

export const isPython = (name) => /\.py$/i.test(name)
export const isPythonLib = (lib) => Object.keys(lib.files || {}).some(isPython)

// bibliotecas a enviar para a compilação do programa atual
export const projectLibs = ({ libs, lang }) => (libs || []).filter((l) => isPythonLib(l) === (lang === 'micropython'))
