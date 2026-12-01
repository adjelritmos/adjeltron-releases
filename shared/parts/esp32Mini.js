// Placas ESP32 pequenas (todas com a USB à esquerda, −x, e vistas de cima; pinos com barras
// soldadas por baixo, como se vendem para a breadboard):
//  - ESP32-C3 SuperMini (Nologo): 22,5 × 18 mm, USB-C, 2 × 8 pinos a 0,6", LED azul no GPIO8
//    (acende a LOW), botões BOOT (GPIO9) e RST, antena cerâmica na ponta oposta à USB
//  - WEMOS D1 Mini ESP32 (MH-ET LIVE MiniKit): 39 × 31 mm, ESP-WROOM-32, micro-USB, 4 colunas de
//    10 pinos (as de dentro no lugar das do D1 mini, para os seus shields), LED azul no GPIO2
//  - Seeed Studio XIAO ESP32C3: 21 × 17,8 mm, 2 × 7 pinos acastelados, blindagem metálica,
//    conector U.FL da antena externa, botões BOOT/RESET (sem LED do utilizador)
//  - Seeed Studio XIAO ESP32S3: mesmo formato, ESP32-S3 com 8 MB de PSRAM, LED laranja no GPIO21
//    (acende a LOW), botões RESET/BOOT ao lado da USB-C, U.FL e o conector B2B por baixo da blindagem
import { PITCH } from '../geometry.js'

const P = PITCH
const WIFI_LIB = { header: 'WiFi.h', usage: '#include <WiFi.h>\nWiFi.begin("RoboLab", "12345678");\nwhile (WiFi.status() != WL_CONNECTED) delay(500);\nSerial.println(WiFi.localIP());' }
const USB_FIELD = (ext) => [{ key: 'usb', label: 'Alimentação', type: 'select', options: [[true, 'USB-C (computador)'], [false, ext]] }]
const KIND = { '5V': 'p5', VIN: 'vin', '3V3': 'p33', EN: 'pass' }
const kindOf = (id) => KIND[id] || (/^GND/.test(id) ? 'gnd' : /^(NC|FLASH)/.test(id) ? 'pass' : 'io')

// fila de pinos ao longo de x (da USB para a outra ponta), na fila z; labels: id → texto
function row(ids, z, labels, x0) {
  return ids.map((id, i) => ({ id, label: labels[id] || id.replace(/\.\d$/, '').replace(/^GPIO/, 'IO'), pos: [x0 + i * P, 0, z], kind: kindOf(id) }))
}

// ---------- ESP32-C3 SuperMini ----------
// vista de cima com a USB em cima: à direita 5V, GND, 3V3, 4, 3, 2, 1, 0; à esquerda 5…10, 20, 21
export const C3MINI = { W: 2.25, D: 1.8, ROW_Z: 0.762, X0: -3.5 * P }
const C3MINI_LABEL = {
  '5V': '5V (USB / entrada 5 V)', 'GND.1': 'GND', '3V3': '3V3',
  GPIO0: 'IO0 (A0)', GPIO1: 'IO1 (A1)', GPIO2: 'IO2 (A2)', GPIO3: 'IO3 (A3)', GPIO4: 'IO4 (A4 · SCK)',
  GPIO5: 'IO5 (MISO)', GPIO6: 'IO6 (MOSI)', GPIO7: 'IO7 (SS)', GPIO8: 'IO8 (SDA · LED azul)', GPIO9: 'IO9 (SCL · BOOT)',
  GPIO10: 'IO10', GPIO20: 'IO20 (RX)', GPIO21: 'IO21 (TX)',
}
const esp32c3Mini = {
  type: 'esp32c3Mini',
  name: 'ESP32-C3 SuperMini',
  short: 'ESP32-C3 Mini',
  cat: 'mcu',
  board: { profile: 'esp32c3mini', fqbn: 'esp32:esp32:nologo_esp32c3_super_mini' },
  description:
    'Placa minúscula (22,5 × 18 mm) com o ESP32-C3 (RISC-V a 160 MHz, Wi‑Fi e Bluetooth LE — sem Bluetooth clássico nem DAC) e USB-C nativa. Lógica de 3,3 V: 5 V num GPIO danifica-o. Use os números GPIO no código: ADC de 12 bits em GPIO0–4 (A0–A4), PWM em qualquer saída, I2C em GPIO8 (SDA) e GPIO9 (SCL), Serial na USB. LED azul no GPIO8, que acende a LOW (LED_BUILTIN = 8). BOOT é o GPIO9 (premido ao ligar entra no modo de gravação).',
  size: [2.25, 0.75, 1.8],
  mass: 2,
  // placa e a USB-C (a antena e os chips ficam abaixo da altura da ficha)
  collider: { size: [2.3, 0.62, 1.8], pos: [-0.025, 0.31, 0] },
  pins: [
    ...row(['5V', 'GND.1', '3V3', 'GPIO4', 'GPIO3', 'GPIO2', 'GPIO1', 'GPIO0'], -C3MINI.ROW_Z, C3MINI_LABEL, C3MINI.X0),
    ...row(['GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21'], C3MINI.ROW_Z, C3MINI_LABEL, C3MINI.X0),
  ],
  config: { usb: true },
  fields: USB_FIELD('Externa (5V ou 3V3)'),
  lib: WIFI_LIB,
  view2d: { view: 'top', x: [-1.2, 1.13], z: [-0.92, 0.92] },
}

// ---------- D1 Mini ESP32 ----------
// 4 colunas de 10 pinos: as de dentro a 0,9" (como o D1 mini) e as de fora 0,1" mais para fora.
// Vista de cima com a USB em cima (fila 0 junto à USB):
//   esquerda fora 6 8 2 0 4 12 32 25 27 GND · esquerda dentro 7 15 5V GND 16 17 21 22 3 1
//   direita dentro 10 13 3V3 5 23 19 18 26 36 RST · direita fora 11 9 NC 14 34 33 35 39 NC GND
export const D1MINI = { W: 3.9, D: 3.1, IN: 1.143, OUT: 1.397, X0: -1.107 }
const D1_LABEL = {
  VIN: '5V (USB / entrada 5 V)', '3V3': '3V3', EN: 'RST (EN, não simulado)', 'NC.1': 'NC', 'NC.2': 'NC',
  'GND.1': 'GND', 'GND.2': 'GND', 'GND.3': 'GND',
  FLASH6: 'IO6 (flash — não usar)', FLASH7: 'IO7 (flash — não usar)', FLASH8: 'IO8 (flash — não usar)',
  FLASH9: 'IO9 (flash — não usar)', FLASH10: 'IO10 (flash — não usar)', FLASH11: 'IO11 (flash — não usar)',
  GPIO2: 'IO2 (LED azul)', GPIO26: 'IO26 (D0 · DAC2)', GPIO22: 'IO22 (D1 · SCL)', GPIO21: 'IO21 (D2 · SDA)', GPIO17: 'IO17 (D3 · TX2)',
  GPIO16: 'IO16 (D4 · RX2)', GPIO18: 'IO18 (D5 · SCK)', GPIO19: 'IO19 (D6 · MISO)', GPIO23: 'IO23 (D7 · MOSI)', GPIO5: 'IO5 (D8 · SS)',
  GPIO3: 'IO3 (RX0)', GPIO1: 'IO1 (TX0)', GPIO25: 'IO25 (DAC1)', GPIO36: 'IO36 (SVP, só entrada)', GPIO39: 'IO39 (SVN, só entrada)',
  GPIO34: 'IO34 (só entrada)', GPIO35: 'IO35 (só entrada)', GPIO0: 'IO0 (BOOT)',
}
const d1pins = () => {
  const col = (ids, z) => row(ids, z, D1_LABEL, D1MINI.X0)
  const out = [
    ...col(['FLASH6', 'FLASH8', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO12', 'GPIO32', 'GPIO25', 'GPIO27', 'GND.1'], D1MINI.OUT),
    ...col(['FLASH7', 'GPIO15', 'VIN', 'GND.2', 'GPIO16', 'GPIO17', 'GPIO21', 'GPIO22', 'GPIO3', 'GPIO1'], D1MINI.IN),
    ...col(['FLASH10', 'GPIO13', '3V3', 'GPIO5', 'GPIO23', 'GPIO19', 'GPIO18', 'GPIO26', 'GPIO36', 'EN'], -D1MINI.IN),
    ...col(['FLASH11', 'FLASH9', 'NC.1', 'GPIO14', 'GPIO34', 'GPIO33', 'GPIO35', 'GPIO39', 'NC.2', 'GND.3'], -D1MINI.OUT),
  ]
  for (const p of out) if (['GPIO34', 'GPIO35', 'GPIO36', 'GPIO39'].includes(p.id)) p.kind = 'in'
  return out
}
const esp32D1Mini = {
  type: 'esp32D1Mini',
  name: 'D1 Mini ESP32 (ESP-WROOM-32)',
  short: 'D1 Mini ESP32',
  cat: 'mcu',
  board: { profile: 'd1mini32', fqbn: 'esp32:esp32:d1_mini32' },
  description:
    'O ESP32 clássico (ESP-WROOM-32, 240 MHz, Wi‑Fi + Bluetooth) no formato do WEMOS D1 mini: as duas colunas de dentro ficam no lugar das do D1 mini (encaixa os seus shields) e as de fora dão mais GPIO. Lógica de 3,3 V — 5 V num GPIO danifica-o. No código use os números GPIO (ou D0–D8 como no D1 mini: D1 = IO22/SCL, D2 = IO21/SDA, D4 = IO16…). LED azul no GPIO2. IO34, 35, 36 e 39 são só entradas; IO6–IO11 estão ligados à memória flash (não os use).',
  size: [3.9, 1.0, 3.1],
  mass: 6,
  collider: { size: [4.0, 0.6, 3.1], pos: [-0.05, 0.3, 0] },
  pins: d1pins(),
  internal: [['GND.1', 'GND.2', 'GND.3']],
  config: { usb: true },
  fields: [{ key: 'usb', label: 'Alimentação', type: 'select', options: [[true, 'USB (computador)'], [false, 'Externa (5V ou 3V3)']] }],
  lib: WIFI_LIB,
  view2d: { view: 'top', x: [-2.05, 1.95], z: [-1.55, 1.55] },
}

// ---------- Seeed XIAO ----------
// vista de cima com a USB em cima: à esquerda D0…D6, à direita 5V, GND, 3V3, D10, D9, D8, D7
export const XIAO = { W: 2.1, D: 1.78, ROW_Z: 0.762, X0: -3 * P }
const xiaoPins = (left, labels) => [
  ...row(['5V', 'GND.1', '3V3', left[10], left[9], left[8], left[7]], -XIAO.ROW_Z, labels, XIAO.X0),
  ...row([left[0], left[1], left[2], left[3], left[4], left[5], left[6]], XIAO.ROW_Z, labels, XIAO.X0),
]
// D0…D10 → GPIO
export const XIAO_C3_D = [2, 3, 4, 5, 6, 7, 21, 20, 8, 9, 10]
export const XIAO_S3_D = [1, 2, 3, 4, 5, 6, 43, 44, 7, 8, 9]
const xiaoLabels = (D, extra) => {
  const out = { '5V': '5V (USB / entrada 5 V)', 'GND.1': 'GND', '3V3': '3V3' }
  D.forEach((g, i) => (out[`GPIO${g}`] = `D${i} · IO${g}${extra[i] ? ` (${extra[i]})` : ''}`))
  return out
}
const C3_EXTRA = ['A0', 'A1', 'A2', 'A3', 'SDA', 'SCL', 'TX', 'RX', 'SCK', 'MISO · BOOT', 'MOSI']
const S3_EXTRA = ['A0', 'A1', 'A2', 'A3', 'A4 · SDA', 'A5 · SCL', 'TX', 'RX', 'A8 · SCK', 'A9 · MISO', 'A10 · MOSI']
const xiaoBase = {
  cat: 'mcu',
  size: [2.1, 0.7, 1.78],
  mass: 2,
  collider: { size: [2.15, 0.62, 1.78], pos: [-0.025, 0.31, 0] },
  config: { usb: true },
  fields: USB_FIELD('Externa (5V ou 3V3)'),
  lib: WIFI_LIB,
  view2d: { view: 'top', x: [-1.15, 1.08], z: [-0.92, 0.92] },
}
const xiaoC3 = {
  ...xiaoBase,
  type: 'xiaoEsp32c3',
  name: 'Seeed Studio XIAO ESP32C3',
  short: 'XIAO ESP32C3',
  board: { profile: 'xiaoc3', fqbn: 'esp32:esp32:XIAO_ESP32C3' },
  description:
    'Placa XIAO (21 × 17,8 mm, pinos acastelados) com o ESP32-C3 (RISC-V a 160 MHz, Wi‑Fi e Bluetooth LE, sem DAC) e antena externa no conector U.FL. Lógica de 3,3 V. No código use D0–D10 ou os números GPIO (D0 = IO2, D4 = IO6/SDA, D5 = IO7/SCL, D6 = IO21/TX, D7 = IO20/RX). ADC de 12 bits em D0–D2 (A0–A2; o D3 está no ADC2, pouco fiável). Não tem LED do utilizador (o vermelho é o da carga da bateria): ligue um LED a um pino. BOOT é o GPIO9 (D9).',
  pins: xiaoPins(XIAO_C3_D.map((g) => `GPIO${g}`), xiaoLabels(XIAO_C3_D, C3_EXTRA)),
}
const xiaoS3 = {
  ...xiaoBase,
  type: 'xiaoEsp32s3',
  name: 'Seeed Studio XIAO ESP32S3',
  short: 'XIAO ESP32S3',
  board: { profile: 'xiaos3', fqbn: 'esp32:esp32:XIAO_ESP32S3' },
  description:
    'Placa XIAO (21 × 17,8 mm, pinos acastelados) com o ESP32-S3 (2 núcleos a 240 MHz, Wi‑Fi e Bluetooth LE, 8 MB de PSRAM, USB nativa, sem DAC) e antena externa no conector U.FL. Lógica de 3,3 V. No código use D0–D10 ou os números GPIO (D0 = IO1, D4 = IO5/SDA, D5 = IO6/SCL, D6 = IO43/TX, D7 = IO44/RX). ADC de 12 bits em D0–D5 e D8–D10. LED laranja do utilizador no GPIO21, que acende a LOW (LED_BUILTIN = 21). BOOT é o GPIO0.',
  pins: xiaoPins(XIAO_S3_D.map((g) => `GPIO${g}`), xiaoLabels(XIAO_S3_D, S3_EXTRA)),
}

export default [esp32c3Mini, esp32D1Mini, xiaoC3, xiaoS3]
