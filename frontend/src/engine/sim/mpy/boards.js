// Placas em que o MicroPython corre e o que o firmware de cada uma tem: pinos, ADC, barramentos,
// tamanho da memória, velocidade e nomes dos pinos (os das portas oficiais do MicroPython).
// Não importa o emulador: a interface também usa isto.
import { boardProfile, DEFS } from '../../../../../shared/components.js'

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const MB = 1024 * 1024

// GPIO do RP2040 em cada pino do Arduino Nano RP2040 Connect (D0–D13, A0–A5)
const NANO_GPIO = [1, 0, 25, 15, 16, 17, 18, 19, 20, 21, 5, 7, 4, 6, 26, 27, 28, 29, 12, 13]

// µs por volta de ciclo do interpretador; heap (bytes) e flash de ficheiros como no firmware oficial
const ESP = { family: 'esp32', spi: [1, 2], led: -1, flash: 2 * MB }
const CHIPS = {
  esp32: { ...ESP, chip: 'ESP32', machine: 'Generic ESP32 module with ESP32', tick: 1.2, hz: 160e6, heap: 4 * MB, uarts: 3, i2cs: 2, i2cPins: [18, 19, 25, 26], spiPins: [0, 0, 0, 14, 13, 12, 18, 23, 19] },
  esp32c3: { ...ESP, chip: 'ESP32-C3', machine: 'ESP32C3 module with ESP32C3', tick: 1.9, hz: 160e6, heap: 1 * MB, uarts: 2, i2cs: 1, spi: [1, 1], i2cPins: [9, 8, 9, 8], spiPins: [0, 0, 0, 6, 7, 2, 0, 0, 0] },
  esp32s3: { ...ESP, chip: 'ESP32-S3', machine: 'Generic ESP32S3 module with Octal-SPIRAM with ESP32S3', tick: 1, hz: 160e6, heap: 8 * MB, uarts: 3, i2cs: 2, i2cPins: [9, 8, 9, 8], spiPins: [0, 0, 0, 12, 11, 13, 36, 35, 37] },
}
const RP = { family: 'rp2', hz: 125e6, tick: 2.4, heap: 1 * MB, uarts: 2, i2cs: 2, spi: [0, 1], i2cPins: [5, 4, 7, 6], spiPins: [18, 19, 16, 10, 11, 8, 0, 0, 0], led: 25, adc: [26, 27, 28, 29] }
// (na Pico W o LED está no chip Wi-Fi: no firmware é o pino 63 e na placa o 64)
export const WL_LED = 63
const BOARDS = {
  pico: { ...RP, machine: 'Raspberry Pi Pico with RP2040', flash: 1408 * 1024 },
  picow: { ...RP, machine: 'Raspberry Pi Pico W with RP2040', flash: 848 * 1024, led: WL_LED },
  pico2: { ...RP, machine: 'Raspberry Pi Pico2 with RP2350', flash: 3 * MB, tick: 1.6, hz: 150e6, heap: 2 * MB },
  pico2w: { ...RP, machine: 'Raspberry Pi Pico 2 W with RP2350', flash: 2560 * 1024, tick: 1.6, hz: 150e6, heap: 2 * MB, led: WL_LED },
  nanorp2040: { ...RP, machine: 'Arduino Nano RP2040 Connect with RP2040', flash: 8 * MB, led: 6, i2cPins: [13, 12, 15, 14], spiPins: [6, 7, 4, 10, 11, 8, 0, 0, 0] },
}

const baseOf = (prof) => (prof.id === 'esp32' ? CHIPS[prof.variant || 'esp32'] : BOARDS[prof.id]) || null
export const supportsMicroPython = (board) => !!DEFS[board] && !!baseOf(boardProfile(board))
// as únicas em que o firmware oficial da Pico corre no RP2040 emulado instrução a instrução
export const RP2040_BOARDS = new Set(['pico', 'picow'])

// → configuração para vm.js e runner.js, ou null se a placa não tem MicroPython
export function mpyBoard(prof) {
  const base = baseOf(prof)
  if (!base) return null
  const nano = prof.id === 'nanorp2040'
  // GPIO do chip ↔ número do pino no perfil da placa
  const toPin = (g) => (g === WL_LED ? prof.led ?? null : nano ? (NANO_GPIO.indexOf(g) + 1 || 0) - 1 : g)
  const toGpio = (n) => (nano ? NANO_GPIO[n] ?? null : n === prof.led && n > 60 ? WL_LED : n)
  const esp = base.family === 'esp32'
  const pins = esp ? prof.pins.flatMap((p, n) => (p ? [n] : [])) : range(0, 29)
  if (base.led === WL_LED) pins.push(WL_LED)
  const names = []
  if (esp) {
    const C = prof.consts || {}
    for (const [k, v] of Object.entries(C)) if (/^(D\d+|A\d+|TX|RX|SDA|SCL|SCK|MOSI|MISO)$/.test(k) && prof.variant) names.push([k, v])
    if (C.LED_BUILTIN != null && (prof.variant || prof.ledName)) names.push(['LED', C.LED_BUILTIN])
  } else {
    for (const n of range(0, 28)) names.push([`GP${n}`, n])
    names.push(['LED', base.led])
    if (nano) NANO_GPIO.forEach((g, n) => names.push([n < 14 ? `D${n}` : `A${n - 14}`, g]))
  }
  return {
    ...base,
    ...(prof.mpy || {}),
    pins,
    inputOnly: (prof.inputOnly || []).map(toGpio).filter((g) => g != null),
    adc: esp ? prof.analog.map(toGpio) : base.adc,
    touch: esp ? { esp32: [0, 2, 4, 12, 13, 14, 15, 27, 32, 33], esp32s3: range(1, 14) }[prof.variant || 'esp32'] || [] : [],
    flashBlocks: (prof.mpy?.flash || base.flash) / 4096,
    names,
    toPin: (g) => {
      const n = toPin(g)
      return n != null && n >= 0 && prof.pins[n] ? n : null
    },
    toGpio,
    esp,
  }
}

// como se escreve o LED da placa em Pin(…): "LED" quando o firmware tem esse nome, senão o GPIO
export function ledPin(board) {
  const prof = boardProfile(board)
  const cfg = mpyBoard(prof)
  return !cfg || cfg.names.some(([n]) => n === 'LED') ? '"LED"' : String(prof.consts?.LED_BUILTIN ?? 2)
}
