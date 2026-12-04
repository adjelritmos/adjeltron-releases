// OV7670 no ESP32: com os fios certos dá imagem; com fios errados falha como no real.
import { bench, part, wire, test, ok } from '../part-bench.js'

const MAP = { SIOD: 21, SIOC: 22, VSYNC: 34, HREF: 35, XCLK: 32, PCLK: 33, D0: 25, D1: 26, D2: 27, D3: 14, D4: 13, D5: 18, D6: 19, D7: 23 }
const FIELD = { SIOD: 'sccb_sda', SIOC: 'sccb_scl' }
const code = (fmt = 'PIXFORMAT_GRAYSCALE', setPins = true) => `#include "esp_camera.h"
void setup() {
  Serial.begin(115200);
  camera_config_t config;
  ${setPins ? Object.entries(MAP).map(([p, n]) => `config.pin_${FIELD[p] || p.toLowerCase()} = ${n};`).join('\n  ') : ''}
  config.pin_pwdn = -1; config.pin_reset = -1;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = ${fmt};
  config.frame_size = FRAMESIZE_QQVGA;
  config.fb_count = 1;
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) { Serial.printf("ERRO 0x%x\\n", err); return; }
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) { Serial.println("NULL"); return; }
  Serial.printf("IMG %d %d\\n", (int)fb->len, (int)fb->buf[0]);
  esp_camera_fb_return(fb);
}
void loop() { delay(10); }`
const run1 = async (o = {}) => {
  const map = { ...MAP, ...o.map }
  const wires = Object.entries(map).filter(([, n]) => n != null).map(([p, n]) => wire(`cam.${p}`, `esp.GPIO${n}`))
  wires.push(wire('cam.3V3', `esp.${o.vcc || '3V3'}`), wire('cam.GND', 'esp.GND.1'))
  if (!o.noReset) wires.push(wire('cam.RESET', 'esp.3V3'))
  wires.push(wire('cam.PWDN', o.pwdn || 'esp.GND.2'))
  const b = await bench({ parts: [part('esp', 'esp32', { usb: true }), part('cam', 'ov7670')], wires, code: o.code || code() })
  b.advance(1)
  return b
}

test('ov7670: com os 18 fios certos dá uma imagem de 160×120', async () => {
  const b = await run1()
  ok(/IMG 19200 (1[0-9]{2}|2[0-9]{2})/.test(b.serial), b.serial + b.warnings.join())
})
test('ov7670: SIOD solto, XCLK trocado, PWDN a HIGH ou RESET solto → câmara não encontrada', async () => {
  for (const o of [{ map: { SIOD: null } }, { map: { XCLK: 33, PCLK: 32 } }, { pwdn: 'esp.3V3' }, { noReset: true }]) {
    const b = await run1(o)
    ok(/ERRO 0x20001/.test(b.serial), JSON.stringify(o) + b.serial)
  }
})
test('ov7670: sem os pinos no programa → câmara não encontrada', async () => {
  ok(/ERRO 0x20001/.test((await run1({ code: code('PIXFORMAT_GRAYSCALE', false) })).serial), 'erro')
})
test('ov7670: VSYNC solto → sem imagem (NULL)', async () => {
  const b = await run1({ map: { VSYNC: null } })
  ok(/NULL/.test(b.serial), b.serial)
})
test('ov7670: D7 solto → o bit mais alto fica a 0 (imagem estragada)', async () => {
  const v = +(await run1({ map: { D7: null } })).serial.match(/IMG 19200 (\d+)/)?.[1]
  ok(v < 128, `valor ${v}`)
})
test('ov7670: JPEG não é suportado; a 5 V estraga-se', async () => {
  ok(/ERRO 0x20003/.test((await run1({ code: code('PIXFORMAT_JPEG') })).serial), 'jpeg')
  const b = await run1({ vcc: 'VIN' })
  ok(/ERRO 0x20001/.test(b.serial) && !b.live.cam.powered, b.serial)
})
