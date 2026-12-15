// Arranque de um projeto em MicroPython: verifica a sintaxe, escolhe o motor e devolve o mesmo
// formato que plan-engine.js (usado por session.js). Há dois motores, ambos com o MicroPython
// verdadeiro:
//   - em todas as placas ESP32 e RP2040/RP2350: compilado para WebAssembly (runner.js), com Wi-Fi,
//     _thread, câmara, NVS…;
//   - na Pico e na Pico W: o firmware oficial, instrução a instrução, no RP2040 emulado
//     (rp2040/runner.js). É o que se usa por omissão, menos quando o programa precisa do que esse
//     chip emulado não tem (Wi-Fi, segundo núcleo, módulos mais recentes).
import { boardProfile, DEFS } from '../../../../../shared/components.js'
import { RP2040_BOARDS, mpyBoard, supportsMicroPython } from './boards.js'
import { checkPython, FIRMWARE } from './check.js'
import { loadFirmware } from './vm.js'
import { buildFlash, pythonLibs, FIRMWARE as RP2040_FIRMWARE } from '../rp2040/image.js'
import * as i18n from '../../../../../shared/i18n.js'

const fail = (message) => ({ engine: 'micropython', notes: [], failed: true, compile: { ok: false, js: null, diagnostics: [{ line: 0, col: 0, severity: 'error', message }], compiler: FIRMWARE } })

export function boardError(board) {
  if (!board || supportsMicroPython(board)) return null
  const name = DEFS[board]?.name || board
  return i18n.m(`MicroPython: não há firmware oficial para a placa ${name} (memória insuficiente). Use uma placa ESP32 (DevKit, ESP32-CAM, C3, S3…) ou Raspberry Pi Pico, ou mude o programa para C/C++.`, `MicroPython: there is no official firmware for the ${name} board (not enough memory). Use an ESP32 board (DevKit, ESP32-CAM, C3, S3…) or a Raspberry Pi Pico, or switch the program to C/C++.`)
}

export async function verifyPython(code, { board, libs = [] } = {}) {
  const wrong = boardError(board)
  return wrong ? fail(wrong).compile : checkPython({ ...pythonLibs(libs), 'main.py': code }, board)
}

// o que o firmware oficial v1.20 no RP2040 emulado não tem
const NEEDS_WASM = /^[^\S\n]*(?:import|from)\s+(?:[\w.]+\s*,\s*)*(network|socket|usocket|ssl|ussl|tls|requests|urequests|umqtt|ntptime|_thread|asyncio|mip|microdot|vfs)\b/m

export async function planMicroPython({ code, board, libs = [], mode = 'auto' }) {
  const wrong = boardError(board)
  if (wrong) return fail(wrong)
  const prof = boardProfile(board || 'esp32')
  const files = { ...pythonLibs(libs), 'main.py': code }
  try {
    const compile = await checkPython(files, board)
    if (!compile.ok) return { engine: 'micropython', compile, notes: [], failed: true }
    const needs = Object.values(files).some((t) => NEEDS_WASM.test(t))
    const chip = RP2040_BOARDS.has(prof.id)
    if (chip && mode !== 'fast' && (mode === 'real' || !needs)) {
      const notes = [{ text: i18n.m(`ℹ Motor: ${RP2040_FIRMWARE} verdadeiro (firmware oficial) no RP2040 emulado instrução a instrução.`, `ℹ Engine: real ${RP2040_FIRMWARE} (official firmware) on the RP2040, emulated instruction by instruction.`), level: 'info' }]
      if (needs) notes.push({ text: i18n.m('⚠ O chip emulado só tem o primeiro núcleo e não tem Wi-Fi: este programa pode falhar. Escolha o motor "Automático" ou "Rápido".', '⚠ The emulated chip only has the first core and no Wi-Fi: this program may fail. Choose the "Automatic" or "Fast" engine.'), level: 'warn' })
      return { engine: 'micropython', compile: { ...compile, compiler: RP2040_FIRMWARE, board: 'RP2040' }, firmware: { kind: 'rp2040', flash: await buildFlash(files) }, notes }
    }
    const cfg = mpyBoard(prof)
    const module = await loadFirmware(cfg.family)
    const notes = [{ text: i18n.m(`ℹ Motor: ${FIRMWARE} verdadeiro (compilado para WebAssembly) com os pinos, barramentos${prof.wifi ? ', Wi-Fi' : ''} e tempos ${cfg.esp ? `do ${prof.chip || 'ESP32'}` : `do ${prof.mcu}`}.`, `ℹ Engine: real ${FIRMWARE} (compiled to WebAssembly) with the pins, buses${prof.wifi ? ', Wi-Fi' : ''} and timing of the ${cfg.esp ? prof.chip || 'ESP32' : prof.mcu}.`), level: 'info' }]
    return { engine: 'micropython', compile, firmware: { kind: 'mpy', module, files: Object.entries(files) }, notes }
  } catch (e) {
    return fail(i18n.m(`Não foi possível carregar o firmware do MicroPython: ${e.message}`, `Could not load the MicroPython firmware: ${e.message}`))
  }
}
