// Ligar, desligar, RESET e modo de gravação das placas, como no real: sem alimentação o programa
// não corre; ao voltar a ter alimentação ou ao largar o RESET/EN recomeça do setup(); com o BOOT
// (ESP32) ou o BOOTSEL (Pico) seguros ao sair do reset / ao ligar, fica no modo de gravação.
import { bench, part, test, ok } from '../part-bench.js'

const CODE = 'int n = 0; void setup(){ Serial.begin(115200); Serial.println("SETUP"); } void loop(){ Serial.print("loop "); Serial.println(n++); delay(100); }'
const set = (b, id, v) => {
  b.inputs[id] = { ...(b.inputs[id] || {}), ...v }
  b.engine.invalidate()
}
const setups = (b) => (b.serial.match(/SETUP/g) || []).length

test('Uno: sem USB não corre; tirar e pôr o cabo recomeça do setup(); RESET recomeça', async () => {
  const off = await bench({ parts: [part('uno', 'arduino', { usb: false })], wires: [], code: CODE })
  off.advance(0.5)
  ok(!/SETUP|loop/.test(off.serial), 'sem alimentação o programa não pode correr')
  const b = await bench({ parts: [part('uno', 'arduino', { usb: true })], wires: [], code: CODE })
  b.advance(0.35)
  set(b, 'uno', { usb: false })
  b.advance(0.3)
  const during = b.serial.length
  b.advance(0.3)
  ok(b.serial.length === during, 'sem o cabo não escreve nada')
  set(b, 'uno', { usb: true })
  b.advance(0.3)
  ok(setups(b) === 2 && /SETUP\s+loop 0/.test(b.serial.slice(during)), 'ao voltar o cabo recomeça do setup() com n = 0')
  set(b, 'uno', { reset: true })
  b.advance(0.1)
  set(b, 'uno', { reset: false })
  b.advance(0.3)
  ok(setups(b) === 3, 'RESET recomeça do início')
})

test('ESP32: EN com o BOOT seguro → modo de gravação (não corre); EN sem BOOT → corre', async () => {
  const b = await bench({ parts: [part('esp', 'esp32', { usb: true })], wires: [], code: CODE })
  b.advance(0.3)
  set(b, 'esp', { reset: true, bootHold: true })
  b.advance(0.1)
  set(b, 'esp', { reset: false })
  b.advance(0.5)
  ok(/waiting for download/.test(b.serial), 'mensagem da ROM do modo de gravação')
  const k = b.serial.lastIndexOf('waiting for download')
  ok(!/loop/.test(b.serial.slice(k)), 'no modo de gravação o programa não corre')
  set(b, 'esp', { bootHold: false, reset: true })
  b.advance(0.1)
  set(b, 'esp', { reset: false })
  b.advance(0.3)
  ok(/SPI_FAST_FLASH_BOOT[\s\S]*SETUP/.test(b.serial.slice(k)), 'EN sem BOOT arranca o programa')
})

test('Pico: ligar com o BOOTSEL seguro → bootloader (não corre); sem o botão → corre', async () => {
  const b = await bench({ parts: [part('pico', 'pico', { usb: true })], wires: [], code: CODE })
  b.advance(0.3)
  set(b, 'pico', { usb: false, bootselHold: true })
  b.advance(0.2)
  const k = b.serial.length
  set(b, 'pico', { usb: true })
  b.advance(0.5)
  ok(b.warnings.some((w) => /RPI-RP2/.test(w)) && !/SETUP|loop/.test(b.serial.slice(k)), 'BOOTSEL ao ligar: bootloader (RPI-RP2), sem programa')
  set(b, 'pico', { usb: false, bootselHold: false })
  b.advance(0.2)
  set(b, 'pico', { usb: true })
  b.advance(0.3)
  ok(/SETUP/.test(b.serial.slice(k)), 'sem o BOOTSEL o programa volta a correr')
})
