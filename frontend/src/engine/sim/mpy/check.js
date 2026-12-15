// "Verificar" um programa MicroPython: quem diz se o código está certo é o próprio MicroPython da
// placa. O firmware arranca sem peças, compila (sem executar) os ficheiros do projeto e a resposta
// lê-se na consola (modo de verificação de micropython/port/modules/common/_boot.py).
import { mpyBoard } from './boards.js'
import { createVm, loadFirmware } from './vm.js'
import { boardProfile } from '../../../../../shared/components.js'
import * as i18n from '../../../../../shared/i18n.js'

export const FIRMWARE = 'MicroPython v1.29.0'
const END = '<<adj-fim>>'
const MAX_US = 30e6

const cache = new Map()
export async function checkPython(files, board) {
  const t0 = performance.now()
  const prof = boardProfile(board || 'esp32')
  const cfg = mpyBoard(prof) || mpyBoard(boardProfile('esp32'))
  const key = JSON.stringify([cfg.family, files])
  if (cache.has(key)) return { ...cache.get(key), cached: true }

  const module = await loadFirmware(cfg.family)
  const enc = new TextEncoder()
  const dec = new TextDecoder()
  const flash = new Uint8Array(1024 * 1024).fill(0xff)
  let out = ''
  const calls = {
    files: () => Object.entries(files).map(([n, t]) => [n, enc.encode(t)]),
    board: () => [],
    check: () => (vm.booted(0), Object.keys(files)),
    halt: () => void vm.halt(),
  }
  const nothing = () => 0
  const vm = createVm(module, { ...cfg, flashBlocks: 256 }, {
    out: (b) => (out += dec.decode(b, { stream: true })),
    getc: () => -1,
    epoch: () => 0,
    adc: nothing, i2c: () => -5, spi: nothing, uart_read: nothing, uart_write: nothing, bitstream: nothing, sock_read: nothing, sock_write: nothing,
    flash(op, off, len, buf) {
      if (op === 0) buf.set(flash.subarray(off, off + len))
      else if (op === 1) for (let i = 0; i < len; i++) flash[off + i] &= buf[i]
      else flash.fill(0xff, off, off + len)
    },
    call: (op, args) => calls[op]?.(...args) ?? null,
  })
  vm.start(0, 1)
  for (let us = 0; us < MAX_US && !out.includes(END) && !vm.trap; us += 10_000) vm.run(us + 10_000, () => false)

  const diagnostics = []
  for (const block of out.split('<<adj-erro>>').slice(1)) {
    const at = [...block.matchAll(/File "([^"]+)", line (\d+)/g)].at(-1)
    const what = block.match(/^(\w+Error: .*?)\r?$/m)?.[1] || 'SyntaxError'
    const own = at?.[1] === 'main.py'
    diagnostics.push({ line: own ? +at[2] : 0, col: own ? 1 : 0, severity: 'error', message: own || !at ? what : `${at[1]}:${at[2]}: ${what}` })
  }
  if (!out.includes(END)) diagnostics.push({ line: 0, col: 0, severity: 'warning', message: i18n.m('A verificação demorou demasiado e foi interrompida.', 'The check took too long and was stopped.') })
  const result = { ok: !diagnostics.some((d) => d.severity === 'error'), js: null, diagnostics, compiler: FIRMWARE, board: cfg.chip || prof.mcu, ms: Math.round(performance.now() - t0) }
  if (cache.size > 50) cache.clear()
  cache.set(key, result)
  return result
}
