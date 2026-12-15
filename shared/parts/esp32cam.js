// ESP32-CAM (AI-Thinker): placa preta de 27 × 40,5 mm com o módulo ESP32-S por baixo e, por cima,
// a ranhura microSD com a câmara OV2640 pousada em cima (fita laranja), o conector da fita, o LED
// de flash (GPIO4) e 2 × 8 pinos. Duas peças: a placa sozinha (programador USB-série ou 5 V nos
// pinos; cabe na breadboard) e encaixada na base ESP32-CAM-MB (micro-USB, botões IO0 e RST).
// Referencial: cartão SD e pinos 5V/3V3 em −x, flash e antena em +x, câmara a olhar para +y.
import { PITCH } from '../geometry.js'

export const ESPCAM = { W: 4.05, D: 2.7, ROW_Z: 1.143, X0: -1.77, T: 0.12, BARE: 0.35, MB: 1.36 }
const LEFT = ['5V', 'GND.1', 'GPIO12', 'GPIO13', 'GPIO15', 'GPIO14', 'GPIO2', 'GPIO4']
const RIGHT = ['3V3', 'GPIO16', 'GPIO0', 'GND.2', 'VCC', 'GPIO3', 'GPIO1', 'GND.3']
const LABEL = {
  '5V': '5V (entrada 5 V)', 'GND.1': 'GND', 'GND.2': 'GND', 'GND.3': 'GND', '3V3': '3V3', VCC: 'VCC (saída 3,3 V)',
  GPIO12: 'IO12 (SD D2)', GPIO13: 'IO13 (SD D3)', GPIO15: 'IO15 (SD CMD)', GPIO14: 'IO14 (SD CLK)', GPIO2: 'IO2 (SD D0)', GPIO4: 'IO4 (LED de flash · SD D1)',
  GPIO16: 'IO16 (PSRAM — não usar com a câmara)', GPIO0: 'IO0 (BOOT · XCLK da câmara)', GPIO3: 'U0R (IO3, RX)', GPIO1: 'U0T (IO1, TX)',
}
const KIND = { '5V': 'p5', '3V3': 'p33', VCC: 'pass' }
const pins = (y, extra) =>
  [[LEFT, ESPCAM.ROW_Z], [RIGHT, -ESPCAM.ROW_Z]].flatMap(([ids, z]) =>
    ids.map((id, i) => ({ id, label: LABEL[id], pos: [ESPCAM.X0 + i * PITCH, y, z], kind: KIND[id] || (id.startsWith('GND') ? 'gnd' : 'io'), ...extra })),
  )

const LIB = {
  header: 'esp_camera.h',
  usage:
    '#include "esp_camera.h"\n#include <WiFi.h>\n#include <WebServer.h>\ncamera_config_t config;\nconfig.pin_d0 = 5; config.pin_d1 = 18; config.pin_d2 = 19; config.pin_d3 = 21;\nconfig.pin_d4 = 36; config.pin_d5 = 39; config.pin_d6 = 34; config.pin_d7 = 35;\nconfig.pin_xclk = 0; config.pin_pclk = 22; config.pin_vsync = 25; config.pin_href = 23;\nconfig.pin_sccb_sda = 26; config.pin_sccb_scl = 27; config.pin_pwdn = 32; config.pin_reset = -1;\nconfig.pixel_format = PIXFORMAT_JPEG;\nconfig.frame_size = FRAMESIZE_VGA;\nesp_camera_init(&config);\ncamera_fb_t *fb = esp_camera_fb_get();\nserver.send_P(200, "image/jpeg", (const char *)fb->buf, fb->len);\nesp_camera_fb_return(fb);',
}
const ABOUT =
  'ESP32 clássico (240 MHz, Wi‑Fi + Bluetooth, 4 MB de PSRAM) com a câmara OV2640 (até 1600 × 1200, em JPEG) e ranhura microSD. Lógica de 3,3 V: 5 V num GPIO danifica-o. A câmara usa-se com esp_camera.h e os pinos do modelo AI-Thinker (em MicroPython: import camera); o cartão com SD_MMC.h. LED branco de flash no GPIO4; LED vermelho no GPIO33 (acende a LOW). Poucos pinos livres: com o cartão SD em uso, IO2, IO4 e IO12–IO15 ficam ocupados; GPIO0 é o relógio da câmara.'

const base = {
  cat: 'mcu',
  board: { profile: 'esp32cam', fqbn: 'esp32:esp32:esp32cam', camera: 'AI_THINKER', sdSlot: true },
  internal: [['GND.1', 'GND.2', 'GND.3'], ['3V3', 'VCC']],
  lib: LIB,
}
export const esp32cam = {
  ...base,
  type: 'esp32cam',
  name: 'ESP32-CAM (AI-Thinker, OV2640)',
  short: 'ESP32-CAM',
  description: `${ABOUT} Não tem USB: liga-se ao computador por um programador USB-série (FTDI) ou à base ESP32-CAM-MB; num projeto alimenta-se com 5 V no pino 5V.`,
  size: [4.2, 1.35, 2.7],
  mass: 10,
  collider: [
    { size: [4.15, 0.65, 2.7], pos: [-0.05, 0.325, 0] },
    { size: [0.9, 0.6, 0.9], pos: [-0.95, 0.95, 0] },
  ],
  pins: pins(0),
  config: { usb: true },
  fields: [{ key: 'usb', label: 'Alimentação', type: 'select', options: [[true, 'Programador USB-série (5 V)'], [false, 'Externa (pino 5V)']] }],
  view2d: { view: 'top', x: [-2.2, 2.05], z: [-1.37, 1.37] },
}
export const esp32camMB = {
  ...base,
  type: 'esp32camMB',
  name: 'ESP32-CAM com base USB (ESP32-CAM-MB)',
  short: 'ESP32-CAM-MB',
  description: `A ESP32-CAM encaixada na base de programação ESP32-CAM-MB (CH340, micro-USB, botões IO0 e RST): liga-se ao computador só com um cabo USB. ${ABOUT}`,
  size: [4.5, 2.35, 2.8],
  mass: 20,
  collider: [
    { size: [4.15, 1.62, 2.75], pos: [-0.05, 0.81, 0] },
    { size: [0.9, 0.65, 0.9], pos: [-0.95, 1.94, 0] },
  ],
  // os pinos estão enfiados na base: um fio só se pode soldar às pontas, por cima da placa
  pins: pins(ESPCAM.MB + ESPCAM.T, { conn: 'solder', dir: [0, 1, 0] }),
  config: { usb: true },
  fields: [{ key: 'usb', label: 'Alimentação', type: 'select', options: [[true, 'USB (computador)'], [false, 'Externa (pino 5V)']] }],
  view2d: { view: 'top', x: [-2.45, 2.05], z: [-1.4, 1.4] },
}
export default [esp32cam, esp32camMB]
