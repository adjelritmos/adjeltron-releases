// esp_camera.h (componente esp32-camera da Espressif, o da ESP32-CAM) — subconjunto real da API:
//   camera_config_t config;  config.pixel_format = PIXFORMAT_GRAYSCALE;  config.frame_size = FRAMESIZE_QQVGA;
//   esp_camera_init(&config) → ESP_OK
//   camera_fb_t *fb = esp_camera_fb_get();  fb->buf[i], fb->len, fb->width, fb->height, fb->format
//   esp_camera_fb_return(fb);  esp_camera_deinit();  sensor_t *s = esp_camera_sensor_get(); s->set_vflip(s, 1)…
// Câmaras: a OV2640 da própria placa (ESP32-CAM: def.board.camera), o módulo de câmara (peça
// cameraModule, também OV2640) e a OV7670 ligada por fios. As OV2640 dão JPEG verdadeiro
// (PIXFORMAT_JPEG: fb->buf é um ficheiro .jpg) até UXGA; a OV7670 não faz JPEG e fica por QVGA.
// A imagem é a da câmara da montagem: o browser renderiza a cena 3D a
// partir da objetiva (components/three/CameraFeeds.jsx) e envia-a ao worker (mensagem 'camFrame',
// fica em env.input(id).frame = { w, h, rgb }). Sem vista 3D (verificação sem browser, aba 3D
// nunca aberta) a imagem é sintética: céu claro e chão escuro com o horizonte calculado pela
// inclinação real da câmara — dá para testar o programa, não para "ver" objetos.
// Limitações do tradutor: o frame buffer é um objeto JS (fb->campo vira fb.campo) e fb->buf é um
// Uint8Array — índices (fb->buf[i]) e ponteiros simples (uint8_t *p = fb->buf; p[i]) funcionam;
// aritmética de ponteiros (*(p + i), p++) e memcpy para structs não.
import { DEFS } from '../../../../../shared/components.js'
import { encodeJpeg } from './_jpeg.js'
import * as i18n from '../../../../../shared/i18n.js'

// formatos (pixformat_t) e tamanhos (framesize_t) com os mesmos valores do esp32-camera
const PIX = { PIXFORMAT_RGB565: 0, PIXFORMAT_YUV422: 1, PIXFORMAT_YUV420: 2, PIXFORMAT_GRAYSCALE: 3, PIXFORMAT_JPEG: 4, PIXFORMAT_RGB888: 5, PIXFORMAT_RAW: 6, PIXFORMAT_RGB444: 7, PIXFORMAT_RGB555: 8 }
const SIZES = [
  ['FRAMESIZE_96X96', 96, 96], ['FRAMESIZE_QQVGA', 160, 120], ['FRAMESIZE_QCIF', 176, 144], ['FRAMESIZE_HQVGA', 240, 176],
  ['FRAMESIZE_240X240', 240, 240], ['FRAMESIZE_QVGA', 320, 240], ['FRAMESIZE_CIF', 400, 296], ['FRAMESIZE_HVGA', 480, 320],
  ['FRAMESIZE_VGA', 640, 480], ['FRAMESIZE_SVGA', 800, 600], ['FRAMESIZE_XGA', 1024, 768], ['FRAMESIZE_HD', 1280, 720],
  ['FRAMESIZE_SXGA', 1280, 1024], ['FRAMESIZE_UXGA', 1600, 1200],
]
const QVGA = 5 // o maior da OV7670 no simulador
const FRAMESIZE = {}
SIZES.forEach(([n], i) => (FRAMESIZE[n] = i))
// ligações da câmara na ESP32-CAM (AI-Thinker): as do CAMERA_MODEL_AI_THINKER dos exemplos do ESP32
const AI_THINKER = { D0: 5, D1: 18, D2: 19, D3: 21, D4: 36, D5: 39, D6: 34, D7: 35, VSYNC: 25, HREF: 23, PCLK: 22, XCLK: 0, SIOD: 26, SIOC: 27, PWDN: 32 }
const ESP_OK = 0
const ESP_FAIL = -1
const ESP_ERR_NOT_SUPPORTED = 0x106
const ESP_ERR_INVALID_STATE = 0x103
const ESP_ERR_CAMERA_NOT_DETECTED = 0x20001
const ESP_ERR_CAMERA_NOT_SUPPORTED = 0x20003

// pinos da OV7670 ↔ campos de camera_config_t
const DATA = [0, 1, 2, 3, 4, 5, 6, 7]
const pinOf = (c, sig) => {
  const v = sig === 'SIOD' ? (c.pin_sccb_sda >= 0 ? c.pin_sccb_sda : c.pin_sscb_sda) : sig === 'SIOC' ? (c.pin_sccb_scl >= 0 ? c.pin_sccb_scl : c.pin_sscb_scl) : c[`pin_${sig.toLowerCase()}`]
  return v ?? -1
}

// campos de camera_config_t (com o cameraModule os pinos são ignorados; com a ESP32-CAM e a OV7670
// têm de bater certo com as ligações)
class CameraConfig {
  constructor() {
    Object.assign(this, {
      pin_pwdn: -1, pin_reset: -1, pin_xclk: -1, pin_sccb_sda: -1, pin_sccb_scl: -1, pin_sscb_sda: -1, pin_sscb_scl: -1,
      pin_d7: -1, pin_d6: -1, pin_d5: -1, pin_d4: -1, pin_d3: -1, pin_d2: -1, pin_d1: -1, pin_d0: -1,
      pin_vsync: -1, pin_href: -1, pin_pclk: -1, xclk_freq_hz: 20000000, ledc_timer: 0, ledc_channel: 0,
      pixel_format: PIX.PIXFORMAT_JPEG, frame_size: FRAMESIZE.FRAMESIZE_QVGA, jpeg_quality: 12, fb_count: 1, fb_location: 1, grab_mode: 0, sccb_i2c_port: -1,
    })
  }
}
class CameraFb {}

// imagem RGB (w×h×3) → tamanho pedido (média das caixas, como o redimensionamento do sensor)
function resample(src, sw, sh, w, h) {
  if (sw === w && sh === h) return src
  const out = new Uint8Array(w * h * 3)
  // recorte central quando a proporção difere (96×96, 240×240: o sensor recorta o centro)
  const ar = w / h
  let cw = sw
  let ch = sh
  if (sw / sh > ar) cw = Math.round(sh * ar)
  else ch = Math.round(sw / ar)
  const ox = (sw - cw) >> 1
  const oy = (sh - ch) >> 1
  // maior do que a vista 3D: interpolação bilinear
  if (w > cw) {
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(ch - 1, ((y + 0.5) * ch) / h - 0.5))
      const ya = (fy | 0) + oy
      const yb = Math.min(sh - 1, ya + 1)
      const ty = fy % 1
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(cw - 1, ((x + 0.5) * cw) / w - 0.5))
        const xa = (fx | 0) + ox
        const xb = Math.min(sw - 1, xa + 1)
        const tx = fx % 1
        const o = (y * w + x) * 3
        for (let c = 0; c < 3; c++) {
          const t = src[(ya * sw + xa) * 3 + c] * (1 - tx) + src[(ya * sw + xb) * 3 + c] * tx
          const u = src[(yb * sw + xa) * 3 + c] * (1 - tx) + src[(yb * sw + xb) * 3 + c] * tx
          out[o + c] = t * (1 - ty) + u * ty
        }
      }
    }
    return out
  }
  for (let y = 0; y < h; y++) {
    const y0 = oy + Math.floor((y * ch) / h)
    const y1 = Math.max(y0 + 1, oy + Math.floor(((y + 1) * ch) / h))
    for (let x = 0; x < w; x++) {
      const x0 = ox + Math.floor((x * cw) / w)
      const x1 = Math.max(x0 + 1, ox + Math.floor(((x + 1) * cw) / w))
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const k = (yy * sw + xx) * 3
          r += src[k]
          g += src[k + 1]
          b += src[k + 2]
          n++
        }
      const o = (y * w + x) * 3
      out[o] = r / n
      out[o + 1] = g / n
      out[o + 2] = b / n
    }
  }
  return out
}

// imagem sintética (sem vista 3D): horizonte pela inclinação da objetiva (+y local da peça)
function synthetic(env, camId, w, h) {
  let pitch = 0
  try {
    const d = env.worldDir(camId, [0, 1, 0])
    pitch = Math.asin(Math.max(-1, Math.min(1, d[1])))
  } catch {
    pitch = 0
  }
  const half = (24 * Math.PI) / 180 // meio campo vertical (~48°)
  // linha do horizonte (0 = topo): câmara a olhar para baixo → horizonte sobe na imagem
  const hy = (h / 2) * (1 + Math.tan(pitch) / Math.tan(half))
  const out = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) {
    const sky = y < hy
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3
      // céu mais claro em cima; chão com um degradê suave para o brilho não ser constante
      const v = sky ? 200 - (y / h) * 30 : 70 + ((y - hy) / h) * 40
      out[o] = v
      out[o + 1] = v
      out[o + 2] = sky ? Math.min(255, v + 20) : v
    }
  }
  return out
}

function esp32Camera(env) {
  const S = { on: false, cfg: null, camId: null, w: 160, h: 120, fmt: PIX.PIXFORMAT_GRAYSCALE, out: 0, count: 1, seq: 0, sensor: null, quality: 12, vflip: 0, hmirror: 0, brightness: 0, contrast: 0 }
  const L = () => env.live(S.camId)
  const publish = () => {
    if (!S.camId) return
    // o browser só renderiza para o motor enquanto L().cam estiver ligado (ver CameraFeeds.jsx)
    L().cam = S.on ? { on: true, w: S.w, h: S.h, fmt: S.fmt, seq: S.seq } : { on: false }
  }
  const setSize = (fs) => {
    let size = SIZES[fs]
    if (!size || (S.ov && fs > QVGA)) {
      env.warnOnce(`cam-size${fs}`, S.ov
        ? i18n.m('esp_camera: com a OV7670 o simulador só gera imagens até 320×240 (FRAMESIZE_QVGA). Fica QVGA.', 'esp_camera: with the OV7670 the simulator only produces images up to 320×240 (FRAMESIZE_QVGA). Using QVGA.')
        : i18n.m('esp_camera: a OV2640 vai até 1600×1200 (FRAMESIZE_UXGA). Fica QVGA.', 'esp_camera: the OV2640 goes up to 1600×1200 (FRAMESIZE_UXGA). Using QVGA.'))
      size = SIZES[QVGA]
    }
    ;[, S.w, S.h] = size
  }
  const setFmt = (f) => {
    if (f === PIX.PIXFORMAT_GRAYSCALE || f === PIX.PIXFORMAT_RGB565 || f === PIX.PIXFORMAT_RGB888 || (f === PIX.PIXFORMAT_JPEG && !S.ov)) return (S.fmt = f), true
    env.warnOnce(`cam-fmt${f}`, f === PIX.PIXFORMAT_JPEG
      ? i18n.m('esp_camera: a OV7670 não faz JPEG — use PIXFORMAT_GRAYSCALE ou PIXFORMAT_RGB565.', 'esp_camera: the OV7670 does not do JPEG — use PIXFORMAT_GRAYSCALE or PIXFORMAT_RGB565.')
      : i18n.m('esp_camera: formato não suportado no simulador (YUV/RAW) — use PIXFORMAT_JPEG, PIXFORMAT_GRAYSCALE, PIXFORMAT_RGB565 ou PIXFORMAT_RGB888.', 'esp_camera: pixel format not supported in the simulator (YUV/RAW) — use PIXFORMAT_JPEG, PIXFORMAT_GRAYSCALE, PIXFORMAT_RGB565 or PIXFORMAT_RGB888.'))
    return false
  }
  const sensor = () =>
    (S.sensor ||= {
      id: { PID: S.ov ? 0x76 : 0x26 }, // OV7670 / OV2640
      pixformat: S.fmt,
      set_framesize: (_s, fs) => (setSize(fs), publish(), 0),
      set_pixformat: (_s, f) => (setFmt(f) ? (publish(), 0) : -1),
      set_vflip: (_s, v) => ((S.vflip = v ? 1 : 0), 0),
      set_hmirror: (_s, v) => ((S.hmirror = v ? 1 : 0), 0),
      set_brightness: (_s, v) => ((S.brightness = Math.max(-2, Math.min(2, v | 0))), 0),
      set_contrast: (_s, v) => ((S.contrast = Math.max(-2, Math.min(2, v | 0))), 0),
      set_quality: (_s, q) => ((S.quality = Math.max(0, Math.min(63, q | 0))), 0),
      set_saturation: () => 0, set_whitebal: () => 0, set_awb_gain: () => 0, set_wb_mode: () => 0,
      set_exposure_ctrl: () => 0, set_aec2: () => 0, set_ae_level: () => 0, set_aec_value: () => 0, set_gain_ctrl: () => 0,
      set_agc_gain: () => 0, set_gainceiling: () => 0, set_bpc: () => 0, set_wpc: () => 0, set_raw_gma: () => 0, set_lenc: () => 0,
      set_dcw: () => 0, set_colorbar: () => 0, set_special_effect: () => 0, set_sharpness: () => 0, set_denoise: () => 0,
    })

  // ---- OV7670: os fios da montagem têm de ser os de camera_config_t ----
  const wired = (id, c, sig) => {
    const n = pinOf(c, sig)
    return n >= 0 && env.pinsOf(id, sig).includes(n)
  }
  // devolve o motivo por que a câmara não responde (ou null)
  const ovDead = (id, c) => {
    if (!env.powered(id)) return i18n.m('sem alimentação de 3,3 V (3V3 → 3V3, GND → GND) ou estragada por 5 V', 'no 3.3 V power (3V3 → 3V3, GND → GND) or damaged by 5 V')
    // RESET/PWDN: num pino da placa é o driver que os comanda; senão conta a tensão do fio
    if (!wired(id, c, 'RESET') && env.vd(id, 'RESET', 'GND') < 2) return i18n.m('RESET tem de ir a 3V3', 'RESET must go to 3V3')
    if (!wired(id, c, 'PWDN') && env.vd(id, 'PWDN', 'GND') > 1) return i18n.m('PWDN tem de ir a GND', 'PWDN must go to GND')
    for (const sig of ['XCLK', 'SIOD', 'SIOC']) {
      const n = pinOf(c, sig)
      if (!wired(id, c, sig)) return i18n.m(`o fio ${sig} não está no pino indicado no programa (${n < 0 ? 'nenhum' : `GPIO${n}`})`, `the ${sig} wire is not on the pin set in the program (${n < 0 ? 'none' : `GPIO${n}`})`)
      if (env.board.inputOnly?.includes(n)) return i18n.m(`GPIO${n} só serve de entrada: não pode ser ${sig}`, `GPIO${n} is input only: it cannot be ${sig}`)
    }
    return null
  }
  const warnDead = (why) => env.warnOnce('ov-dead', i18n.m(`OV7670 não responde: ${why}.`, `OV7670 does not respond: ${why}.`), 'error')
  // de que saída Dk da câmara vem cada bit (−1 = fio solto)
  const ovBits = () => DATA.map((i) => {
    const n = pinOf(S.cfg, `D${i}`)
    return n < 0 ? -1 : DATA.findIndex((k) => env.pinsOf(S.camId, `D${k}`).includes(n))
  })
  const scramble = (buf) => {
    const bits = ovBits()
    if (bits.every((k, i) => k === i)) return
    env.warnOnce('ov-data', i18n.m(`OV7670: imagem estragada — confira os fios ${bits.flatMap((k, i) => (k === i ? [] : [`D${i}`])).join(', ')}.`, `OV7670: corrupted image — check wires ${bits.flatMap((k, i) => (k === i ? [] : [`D${i}`])).join(', ')}.`), 'error')
    const lut = Uint8Array.from({ length: 256 }, (_, v) => bits.reduce((a, k, i) => (k >= 0 && (v >> k) & 1 ? a | (1 << i) : a), 0))
    for (let i = 0; i < buf.length; i++) buf[i] = lut[buf[i]]
  }

  const grab = () => {
    const inp = env.input(S.camId)?.frame
    let rgb
    let w = S.w
    let h = S.h
    if (inp?.rgb && inp.w > 0 && inp.h > 0) rgb = resample(inp.rgb, inp.w, inp.h, w, h)
    else {
      if (env.rt.t > 3e6)
        env.warnOnce('cam-synth', i18n.m('ℹ esp_camera: sem imagem da vista 3D (separador Montagem 3D fechado ou simulação sem browser) — a imagem é sintética (céu e chão pela inclinação da câmara).', 'ℹ esp_camera: no image from the 3D view (3D Assembly tab closed or simulation without a browser) — the image is synthetic (sky and floor from the camera tilt).'), 'info')
      rgb = synthetic(env, S.camId, w, h)
    }
    const n = w * h
    const jpeg = S.fmt === PIX.PIXFORMAT_JPEG
    const bpp = S.fmt === PIX.PIXFORMAT_GRAYSCALE ? 1 : S.fmt === PIX.PIXFORMAT_RGB565 ? 2 : 3
    let buf = new Uint8Array(n * bpp)
    const gain = 1 + S.contrast * 0.15
    const off = S.brightness * 20
    const adj = Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, Math.round((v - 128) * gain + 128 + off))))
    for (let y = 0; y < h; y++) {
      const sy = S.vflip ? h - 1 - y : y
      for (let x = 0; x < w; x++) {
        const sx = S.hmirror ? w - 1 - x : x
        const k = (sy * w + sx) * 3
        const r = adj[rgb[k]]
        const g = adj[rgb[k + 1]]
        const b = adj[rgb[k + 2]]
        const i = y * w + x
        if (bpp === 1) buf[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b)
        else if (bpp === 2) {
          // RGB565 com o byte alto primeiro (como o OV2640 envia)
          const v = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3)
          buf[2 * i] = v >> 8
          buf[2 * i + 1] = v & 0xff
        } else if (jpeg) {
          buf[3 * i] = r
          buf[3 * i + 1] = g
          buf[3 * i + 2] = b
        } else {
          // RGB888 do esp32-camera: ordem B, G, R
          buf[3 * i] = b
          buf[3 * i + 1] = g
          buf[3 * i + 2] = r
        }
      }
    }
    if (S.ov) scramble(buf)
    // jpeg_quality 0–63 do sensor (menor = melhor) → escala 1–100 do codificador
    if (jpeg) buf = encodeJpeg(buf, w, h, Math.round(100 - 1.5 * S.quality))
    const fb = new CameraFb()
    Object.assign(fb, { buf, len: buf.length, width: w, height: h, format: S.fmt, timestamp: { tv_sec: Math.floor(env.rt.t / 1e6), tv_usec: Math.floor(env.rt.t % 1e6) } })
    return fb
  }

  return {
    esp_camera_init(cfg) {
      env.rt.t += 300000 // arranque do sensor (SCCB, XCLK, DMA)
      if (env.board?.id !== 'esp32') {
        env.warnOnce('cam-board', i18n.m('esp_camera.h é do ESP32 (ESP32-CAM): escolha a placa ESP32-CAM ou ESP32 DevKit.', 'esp_camera.h is for the ESP32 (ESP32-CAM): choose the ESP32-CAM or ESP32 DevKit board.'), 'error')
        return ESP_ERR_NOT_SUPPORTED
      }
      // ESP32-CAM: a câmara é da própria placa
      const own = DEFS[env.boardPart?.type]?.board?.camera ? env.boardPart : null
      const ov = (env.parts || []).find((p) => p.type === 'ov7670')
      const mod = (env.parts || []).find((p) => p.type === 'cameraModule')
      // com as duas na montagem: a OV7670 se o programa indicar pinos
      const cam = own || (ov && (!mod || (cfg?.pin_xclk ?? -1) >= 0) ? ov : mod)
      if (!cam) {
        env.warnOnce('cam-none', i18n.m('esp_camera_init: não há câmara na montagem — use a placa ESP32-CAM ou acrescente uma "Câmara OV7670" ou um "Módulo de câmara" (o programa recebe ESP_ERR_CAMERA_NOT_DETECTED, como no real sem câmara ligada).', 'esp_camera_init: there is no camera in the assembly — use the ESP32-CAM board or add an "OV7670 camera" or a "Camera module" (the program gets ESP_ERR_CAMERA_NOT_DETECTED, as on real hardware with no camera attached).'), 'error')
        return ESP_ERR_CAMERA_NOT_DETECTED
      }
      if (S.on) return ESP_ERR_INVALID_STATE
      const c = cfg || new CameraConfig()
      if (own) {
        const bad = Object.entries(AI_THINKER).filter(([sig, n]) => pinOf(c, sig) !== n)
        if (bad.length) {
          env.warnOnce('cam-pins', i18n.m(`ESP32-CAM: a câmara não responde — os pinos do programa não são os da placa (CAMERA_MODEL_AI_THINKER): ${bad.map(([k, n]) => `${k} = ${n}`).join(', ')}.`, `ESP32-CAM: the camera does not respond — the pins in the program are not the board's (CAMERA_MODEL_AI_THINKER): ${bad.map(([k, n]) => `${k} = ${n}`).join(', ')}.`), 'error')
          return ESP_ERR_CAMERA_NOT_DETECTED
        }
      }
      if (cam === ov) {
        if (env.board.variant === 'esp32c3') {
          env.warnOnce('ov-c3', i18n.m('O ESP32-C3 não tem entrada para câmaras: use um ESP32 ou ESP32-S3.', 'The ESP32-C3 has no camera input: use an ESP32 or ESP32-S3.'), 'error')
          return ESP_ERR_NOT_SUPPORTED
        }
        const why = ovDead(ov.id, c)
        if (why) {
          warnDead(why)
          return ESP_ERR_CAMERA_NOT_DETECTED
        }
      }
      S.ov = cam === ov
      S.sensor = null
      S.quality = Math.max(0, Math.min(63, c.jpeg_quality ?? 12))
      if (!setFmt(c.pixel_format ?? PIX.PIXFORMAT_JPEG)) return ESP_ERR_CAMERA_NOT_SUPPORTED
      setSize(c.frame_size ?? FRAMESIZE.FRAMESIZE_QVGA)
      S.cfg = c
      S.camId = cam.id
      S.count = Math.max(1, c.fb_count | 0 || 1)
      S.out = 0
      S.on = true
      publish()
      return ESP_OK
    },
    esp_camera_deinit() {
      S.on = false
      publish()
      return ESP_OK
    },
    esp_camera_fb_get() {
      if (!S.on) {
        env.warnOnce('cam-noinit', i18n.m('esp_camera_fb_get() sem esp_camera_init(): devolve NULL.', 'esp_camera_fb_get() without esp_camera_init(): returns NULL.'))
        return null
      }
      if (S.out >= S.count) {
        env.warnOnce('cam-noreturn', i18n.m(`esp_camera_fb_get(): todos os ${S.count} frame buffer(s) estão em uso — falta esp_camera_fb_return(fb) depois de usar a imagem. Devolve NULL (no real fica à espera e dá timeout).`, `esp_camera_fb_get(): all ${S.count} frame buffer(s) are in use — missing esp_camera_fb_return(fb) after using the image. Returns NULL (on real hardware it waits and times out).`))
        env.rt.t += 100000
        return null
      }
      if (S.ov) {
        const why = ovDead(S.camId, S.cfg)
        const sync = ['VSYNC', 'HREF', 'PCLK'].filter((x) => !wired(S.camId, S.cfg, x))
        if (why) warnDead(why)
        else if (sync.length) env.warnOnce('ov-sync', i18n.m(`OV7670: sem imagem — o fio ${sync.join(', ')} não está no pino indicado no programa.`, `OV7670: no image — the ${sync.join(', ')} wire is not on the pin set in the program.`), 'error')
        if (why || sync.length) {
          env.rt.t += 100000
          return null
        }
      }
      // tempo de captura: ~25 fps em QQVGA, ~12 fps em QVGA (conversão incluída); em JPEG o
      // próprio sensor comprime: ~25 fps até SVGA, ~12 fps acima
      env.rt.t += S.fmt === PIX.PIXFORMAT_JPEG ? (S.w > 800 ? 80000 : 40000) : S.w * S.h > 40000 ? 80000 * Math.max(1, (S.w * S.h) / 76800) : 40000
      S.out++
      S.seq++
      publish()
      return grab()
    },
    esp_camera_fb_return(fb) {
      if (fb && !fb.__returned) {
        fb.__returned = true
        S.out = Math.max(0, S.out - 1)
      }
    },
    esp_camera_sensor_get() {
      return S.on ? sensor() : null
    },
    esp_camera_save_to_nvs: () => ESP_OK,
    esp_camera_load_from_nvs: () => ESP_OK,
  }
}

export default {
  header: 'esp_camera.h',
  globals: {
    ...PIX,
    ...FRAMESIZE,
    ESP_OK, ESP_FAIL, ESP_ERR_NOT_SUPPORTED, ESP_ERR_INVALID_STATE, ESP_ERR_CAMERA_NOT_DETECTED, ESP_ERR_CAMERA_NOT_SUPPORTED,
    CAMERA_GRAB_WHEN_EMPTY: 0, CAMERA_GRAB_LATEST: 1, CAMERA_FB_IN_PSRAM: 0, CAMERA_FB_IN_DRAM: 1,
    LEDC_TIMER_0: 0, LEDC_TIMER_1: 1, LEDC_CHANNEL_0: 0, LEDC_CHANNEL_1: 1,
    psramFound: () => true,
  },
  classes: { camera_config_t: () => CameraConfig, camera_fb_t: () => CameraFb, sensor_t: () => Object },
  env: (env) => esp32Camera(env),
}
