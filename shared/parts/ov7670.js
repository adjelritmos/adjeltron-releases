// Câmara OV7670 (módulo de 35 × 35 mm com barra de 2 × 9 pinos). Objetiva para +y, pinos em −x.
// As ligações são conferidas por esp_camera.h (frontend/src/engine/sim/libs/esp_camera.js).
import { rowZ } from '../geometry.js'

const ROW_A = ['3V3', 'SIOC', 'VSYNC', 'PCLK', 'D7', 'D5', 'D3', 'D1', 'RESET']
const ROW_B = ['GND', 'SIOD', 'HREF', 'XCLK', 'D6', 'D4', 'D2', 'D0', 'PWDN']
const KIND = { '3V3': 'pwr', GND: 'gnd', SIOC: 'in', SIOD: 'io', XCLK: 'in', RESET: 'in', PWDN: 'in' }
const LABEL = {
  '3V3': '3V3 (alimentação — NÃO 5 V)', SIOC: 'SIOC (SCL, relógio de controlo)', SIOD: 'SIOD (SDA, dados de controlo)', VSYNC: 'VSYNC (início da imagem)',
  HREF: 'HREF (linha válida)', PCLK: 'PCLK (relógio dos píxeis)', XCLK: 'XCLK (relógio vindo da placa)', RESET: 'RESET (ligar a 3V3)', PWDN: 'PWDN (ligar a GND)',
}
const row = (ids, x) => rowZ(ids, x, 0.3, ids.map((id) => KIND[id] || 'out')).map((p) => ({ ...p, label: LABEL[p.id] || p.id }))

export default {
  type: 'ov7670',
  name: 'Câmara OV7670 (18 pinos)',
  short: 'OV7670',
  cat: 'sensor',
  description:
    'Câmara real que se liga por fios a um ESP32 DevKit. Alimentação: 3V3 → 3V3 e GND → GND (5 V estraga-a); RESET → 3V3 e PWDN → GND. Uma ligação que funciona: SIOD → 21, SIOC → 22, VSYNC → 34, HREF → 35, XCLK → 32, PCLK → 33, D0 → 25, D1 → 26, D2 → 27, D3 → 14, D4 → 13, D5 → 18, D6 → 19, D7 → 23. Ponha os mesmos números em camera_config_t (pin_d0…pin_d7, pin_xclk…) e use esp_camera.h. Esta câmara não faz JPEG: use PIXFORMAT_GRAYSCALE ou PIXFORMAT_RGB565, até FRAMESIZE_QVGA. Fio trocado = câmara não encontrada, sem imagem ou imagem estragada. O Arduino Uno tem pouca memória para isto, e o simulador não o suporta com esta câmara.',
  size: [3.5, 1.5, 3.5],
  mass: 12,
  collider: [
    { size: [3.5, 0.16, 3.5], pos: [0, 0.08, 0] },
    { size: [1.3, 1.25, 1.3], pos: [0.45, 0.78, 0] },
  ],
  pins: [...row(ROW_A, -1.5), ...row(ROW_B, -1.246)],
  lib: { header: 'esp_camera.h', usage: '#include "esp_camera.h"\ncamera_config_t config;\nconfig.pin_d0 = 25; // … e os outros pinos\nconfig.pixel_format = PIXFORMAT_GRAYSCALE;\nconfig.frame_size = FRAMESIZE_QQVGA;\nconfig.fb_count = 1;\nesp_camera_init(&config);\ncamera_fb_t *fb = esp_camera_fb_get();\nesp_camera_fb_return(fb);' },
  view2d: { view: 'top', x: [-1.8, 1.8], z: [-1.8, 1.8] },
}
