// ESP32-CAM: câmara da placa (JPEG e tons de cinzento), pinos errados, cartão SD_MMC, flash e a
// página com fotografia e vídeo (WebServer.h e WiFiServer), em C++.
import { bench, part, wire, test, ok } from '../part-bench.js'
import { DEFS } from '../../../shared/components.js'
import { handleGateway } from '../../src/engine/sim/gateway.js'

const PINS = `  config.pin_d0 = 5; config.pin_d1 = 18; config.pin_d2 = 19; config.pin_d3 = 21;
  config.pin_d4 = 36; config.pin_d5 = 39; config.pin_d6 = 34; config.pin_d7 = 35;
  config.pin_xclk = 0; config.pin_pclk = 22; config.pin_vsync = 25; config.pin_href = 23;
  config.pin_sccb_sda = 26; config.pin_sccb_scl = 27; config.pin_pwdn = 32; config.pin_reset = -1;`
const init = (fmt, size, pins = PINS) => `bool camara() {
  camera_config_t config;
${pins}
  config.ledc_channel = LEDC_CHANNEL_0; config.ledc_timer = LEDC_TIMER_0;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = ${fmt};
  config.frame_size = ${size};
  config.jpeg_quality = 12; config.fb_count = 1;
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) { Serial.printf("ERRO 0x%x\\n", err); return false; }
  return true;
}
`
const run = async (code, type = 'esp32cam', extra = {}) => {
  const b = await bench({ parts: [part('esp', type, { usb: true, ...extra })], wires: [], code })
  b.advance(1)
  return b
}
const shot = (fmt, size, pins) => `#include "esp_camera.h"
${init(fmt, size, pins)}
void setup() {
  Serial.begin(115200);
  if (!camara()) return;
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) { Serial.println("NULL"); return; }
  Serial.printf("IMG %d %d %d %02x%02x\\n", (int)fb->width, (int)fb->height, (int)fb->len, fb->buf[0], fb->buf[1]);
  esp_camera_fb_return(fb);
}
void loop() { delay(10); }`

test('esp32cam: 2 × 8 pinos, os dois lados a 0,9"', async () => {
  for (const t of ['esp32cam', 'esp32camMB']) {
    ok(DEFS[t].pins.length === 16, `${t}: ${DEFS[t].pins.length} pinos`)
    const z = DEFS[t].pins.map((p) => p.pos[2])
    ok(Math.abs(Math.max(...z) - Math.min(...z) - 2.286) < 1e-6, `${t}: distância`)
  }
})
test('esp32cam: JPEG verdadeiro em VGA e UXGA, e tons de cinzento', async () => {
  for (const [size, w, h] of [['FRAMESIZE_VGA', 640, 480], ['FRAMESIZE_UXGA', 1600, 1200]]) {
    const b = await run(shot('PIXFORMAT_JPEG', size))
    ok(new RegExp(`IMG ${w} ${h} \\d{4,} ffd8`).test(b.serial), b.serial + b.warnings.join())
  }
  const g = await run(shot('PIXFORMAT_GRAYSCALE', 'FRAMESIZE_QQVGA'), 'esp32camMB')
  ok(/IMG 160 120 19200/.test(g.serial), g.serial)
})
test('esp32cam: com os pinos de outro modelo a câmara não responde', async () => {
  const b = await run(shot('PIXFORMAT_JPEG', 'FRAMESIZE_VGA', PINS.replace('pin_d0 = 5', 'pin_d0 = 4')))
  ok(/ERRO 0x20001/.test(b.serial) && /AI_THINKER/.test(b.warnings.join()), b.serial)
})
test('esp32cam: cartão SD da placa com SD_MMC (guardar e ler uma fotografia)', async () => {
  const b = await run(`#include "esp_camera.h"
#include "FS.h"
#include "SD_MMC.h"
${init('PIXFORMAT_JPEG', 'FRAMESIZE_SVGA')}
void setup() {
  Serial.begin(115200);
  if (!camara()) return;
  if (!SD_MMC.begin("/sdcard", true)) { Serial.println("SEM SD"); return; }
  if (SD_MMC.cardType() == CARD_NONE) { Serial.println("SEM CARTAO"); return; }
  camera_fb_t *fb = esp_camera_fb_get();
  String nome = "/foto" + String(1) + ".jpg";
  File f = SD_MMC.open(nome.c_str(), FILE_WRITE);
  if (!f) { Serial.println("SEM FICHEIRO"); return; }
  size_t n = f.write(fb->buf, fb->len);
  f.close();
  Serial.printf("escreveu %s %d\\n", n == fb->len ? "ok" : "mal", (int)n);
  esp_camera_fb_return(fb);
  File g = SD_MMC.open(nome, FILE_READ);
  Serial.printf("leu %d %02x\\n", (int)g.size() == (int)n, g.read());
  g.close();
  File a = SD_MMC.open("/log.txt", FILE_APPEND); a.println("um"); a.close();
  a = SD_MMC.open("/log.txt", FILE_APPEND); a.println("dois"); a.close();
  a = SD_MMC.open("/log.txt"); Serial.print(a.readString()); a.close();
  File raiz = SD_MMC.open("/");
  File x = raiz.openNextFile();
  while (x) { Serial.printf("[%s %d]", x.name(), (int)x.size()); x = raiz.openNextFile(); }
}
void loop() { delay(10); }`)
  ok(/escreveu ok/.test(b.serial) && /leu 1 ff/.test(b.serial) && /um\r?\ndois/.test(b.serial) && /\[foto1\.jpg \d+\]\[log\.txt 10\]/.test(b.serial), b.serial + b.warnings.join())
})
test('esp32cam: 5 V no pino alimenta a placa; o flash é o GPIO4', async () => {
  const code = 'void setup(){ pinMode(4, OUTPUT); digitalWrite(4, HIGH); pinMode(33, OUTPUT); digitalWrite(33, LOW); }\nvoid loop(){ delay(10); }'
  const b = await bench({ parts: [part('esp', 'esp32cam', { usb: false }), part('psu', 'benchPsu', { volts: 5, ilim: 3 })], wires: [wire('esp.5V', 'psu.+'), wire('esp.GND.1', 'psu.-')], code }).catch((e) => e)
  if (b instanceof Error) throw b
  b.advance(1)
  ok(b.engine.arduinoRunning(), 'não arrancou')
  const c = await run(code, 'esp32cam', { usb: false })
  ok(!c.engine.arduinoRunning(), 'arrancou sem alimentação')
})

// pede uma página ao programa, fazendo avançar a simulação até haver resposta
const get = async (b, path) => {
  let res = null
  const p = handleGateway(new Request(`http://x/api/gw/local${path}`), new URL(`http://x/api/gw/local${path}`)).then((r) => (res = r))
  for (let i = 0; i < 200 && !res; i++) {
    b.advance(0.05)
    await new Promise((r) => setTimeout(r, 1))
  }
  await p
  return res
}
const WIFI = `  WiFi.softAP("ESP32-CAM", "12345678");\n`
test('esp32cam: página com fotografia e vídeo (WebServer.h)', async () => {
  const b = await run(`#include "esp_camera.h"
#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
${init('PIXFORMAT_JPEG', 'FRAMESIZE_QVGA')}
void foto() {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) { server.send(503, "text/plain", "sem imagem"); return; }
  server.send_P(200, "image/jpeg", (const char *)fb->buf, fb->len);
  esp_camera_fb_return(fb);
}
void foto2() {
  camera_fb_t *fb = esp_camera_fb_get();
  server.setContentLength(fb->len);
  server.send(200, "image/jpeg", "");
  WiFiClient client = server.client();
  client.write(fb->buf, fb->len);
  esp_camera_fb_return(fb);
}
void video() {
  WiFiClient client = server.client();
  client.print("HTTP/1.1 200 OK\\r\\nContent-Type: multipart/x-mixed-replace; boundary=frame\\r\\n\\r\\n");
  while (client.connected()) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) break;
    client.printf("--frame\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: %u\\r\\n\\r\\n", fb->len);
    client.write(fb->buf, fb->len);
    client.print("\\r\\n");
    esp_camera_fb_return(fb);
    delay(100);
  }
  Serial.println("fim do video");
}
void setup() {
  Serial.begin(115200);
  camara();
${WIFI}  server.on("/", []() { server.send(200, "text/html", "<img src=\\"/video\\">"); });
  server.on("/foto", foto);
  server.on("/foto2", foto2);
  server.on("/video", HTTP_GET, video);
  server.begin();
}
void loop() { server.handleClient(); delay(2); }`)
  ok((await (await get(b, '/')).text()).includes('/api/gw/local/video'), 'página ' + b.serial + b.warnings.join())
  for (const p of ['/foto', '/foto2']) {
    const r = await get(b, p)
    const d = new Uint8Array(await r.arrayBuffer())
    ok(r.headers.get('content-type') === 'image/jpeg' && d[0] === 0xff && d[1] === 0xd8 && d.at(-1) === 0xd9 && d.length > 1000, `${p}: ${d.length} ${d.slice(0, 3)}`)
  }
  const v = await get(b, '/video')
  ok(/multipart/.test(v.headers.get('content-type')), 'vídeo: ' + v.headers.get('content-type'))
  const rd = v.body.getReader()
  let n = 0
  let text = ''
  for (let i = 0; i < 400 && n < 3; i++) {
    b.advance(0.05)
    const r = await Promise.race([rd.read(), new Promise((k) => setTimeout(() => k(null), 5))])
    if (r?.value) text += Buffer.from(r.value).toString('latin1')
    n = text.split('--frame').length - 1
  }
  ok(n >= 3, `imagens no vídeo: ${n}`)
  await rd.cancel()
  b.advance(1)
  ok(/fim do video/.test(b.serial), 'fechar a página acaba o vídeo: ' + b.serial)
})
test('esp32cam: servidor do ESP-IDF (esp_http_server.h), com o vídeo noutro porto', async () => {
  const b = await run(`#include "esp_camera.h"
#include <WiFi.h>
#include "esp_http_server.h"
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"
#define LIMITE "imagem"
static const char* TIPO = "multipart/x-mixed-replace;boundary=" LIMITE;
static const char* PARTE = "\\r\\n--" LIMITE "\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: %u\\r\\n\\r\\n";
httpd_handle_t paginas = NULL;
httpd_handle_t video = NULL;
${init('PIXFORMAT_JPEG', 'FRAMESIZE_VGA')}
static esp_err_t pagina(httpd_req_t *req) {
  httpd_resp_set_type(req, "text/html");
  return httpd_resp_sendstr(req, "<script>v.src = document.location.origin + ':81/video'</script>");
}
static esp_err_t comando(httpd_req_t *req) {
  char *buf;
  char valor[32] = {0,};
  size_t n = httpd_req_get_url_query_len(req) + 1;
  if (n <= 1) { httpd_resp_send_404(req); return ESP_FAIL; }
  buf = (char *)malloc(n);
  if (httpd_req_get_url_query_str(req, buf, n) == ESP_OK && httpd_query_key_value(buf, "luz", valor, sizeof(valor)) == ESP_OK) {
    digitalWrite(4, atoi(valor) ? HIGH : LOW);
    Serial.printf("luz=%s\\n", valor);
  }
  free(buf);
  httpd_resp_set_hdr(req, "X-Placa", "cam");
  return httpd_resp_send(req, NULL, 0);
}
static esp_err_t transmitir(httpd_req_t *req) {
  esp_err_t res = httpd_resp_set_type(req, TIPO);
  char parte[96];
  while (res == ESP_OK) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) return ESP_FAIL;
    size_t k = snprintf(parte, sizeof(parte), PARTE, fb->len);
    res = httpd_resp_send_chunk(req, parte, k);
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);
  }
  Serial.println("fim do video");
  return res;
}
void servidores() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  httpd_uri_t u1 = { .uri = "/", .method = HTTP_GET, .handler = pagina, .user_ctx = NULL };
  httpd_uri_t u2 = {
    .uri = "/comando",
    .method = HTTP_GET,
    .handler = comando,
    .user_ctx = NULL
  };
  httpd_uri_t u3 = { .uri = "/video", .method = HTTP_GET, .handler = transmitir, .user_ctx = NULL };
  if (httpd_start(&paginas, &config) == ESP_OK) {
    httpd_register_uri_handler(paginas, &u1);
    httpd_register_uri_handler(paginas, &u2);
  }
  config.server_port += 1;
  config.ctrl_port += 1;
  if (httpd_start(&video, &config) == ESP_OK) httpd_register_uri_handler(video, &u3);
}
void setup() {
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);
  Serial.begin(115200);
  pinMode(4, OUTPUT);
  camara();
${WIFI}  servidores();
}
void loop() { delay(1000); }`)
  const p = await (await get(b, '/')).text()
  ok(p.includes('(location.origin+"/api/gw/local")'), 'página: ' + p.slice(-200) + b.serial + b.warnings.join())
  const c = await get(b, '/comando?luz=1')
  ok(c.status === 200 && c.headers.get('x-placa') === 'cam' && /luz=1/.test(b.serial) && b.engine.pins[4].out === 1, `comando: ${c.status} ${b.serial}`)
  ok((await get(b, '/nada')).status === 404, '404')
  const v = await get(b, ':81/video')
  ok(/multipart/.test(v.headers.get('content-type')), `vídeo: ${v.status}`)
  // com o vídeo a correr, o outro servidor continua a responder
  ok((await get(b, '/comando?luz=0')).status === 200 && b.engine.pins[4].out === 0, 'comando durante o vídeo')
  await v.body.cancel()
  b.advance(1)
  ok(/fim do video/.test(b.serial), b.serial)
})
