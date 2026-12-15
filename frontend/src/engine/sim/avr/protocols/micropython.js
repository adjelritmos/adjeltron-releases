// Modelos ao nível do byte para os programas em MicroPython (mpy/runner.js e rp2040/runner.js).
// Em C++ estas peças são servidas pelas bibliotecas (libs/Adafruit_SH110X.js, GxEPD2.js, SD.js…);
// em MicroPython os controladores são ficheiros Python que falam com o chip por I2C ou SPI, e quem
// responde é o chip. O estado escrito (s, live) é o mesmo. Contrato em ./index.js, mais:
//   spi.byte(valor, bus)   bus = { sck, mosi, miso }: pinos da placa usados na transferência
//   spi.peek()             byte que sai em MISO na próxima transferência (para SoftSPI)
//   spi.out() / spi.clock(bit)   chips que respondem a meio do byte (SoftSPI, bit a bit)
//   i2c.state              estado simples do chip (o i2c-bus lê em blocos e repõe-no)
import { EPAPER, faceDims } from '../../../../../../shared/parts/epaper.js'
import { b64, packBits } from '../../libs/_gfxG.js'
import { tcsCounts } from '../../libs/Adafruit_TCS34725.js'
import { vlMeasure } from '../../libs/_vl53.js'
import { cardOf } from '../../mpy/sdcard.js'
import { colorField, field, noise, seenColor } from '../../parts/_groupG.js'
import { mcpClock, mcpNext, mcpStart } from '../../parts/mcp3008.js'
import { oled } from './displays.js'

// ---------- ecrãs ----------
// SH1106: como o SSD1306, mas só com endereçamento por página e 132 colunas (o vidro usa 2–129)
export const sh1106 = (ctx) => oled(ctx, { cols: 132, shift: 2, pageOnly: true })
export const ssd1306spi = (ctx) => oled(ctx, { spi: true })

// PCD8544 (Nokia 5110)
export function pcd8544(ctx) {
  const ram = new Uint8Array(504)
  let x = 0
  let y = 0
  let vertical = false
  let ext = false
  let down = true
  let mode = 0 // 0 apagado · 1 tudo aceso · 4 normal · 5 invertido
  let vop = 0
  let dirty = true
  const reset = () => {
    x = y = mode = vop = 0
    vertical = ext = false
    down = dirty = true
  }
  ctx.watch('RST', (lv) => lv === 0 && reset())
  const command = (b) => {
    if ((b & 0xf8) === 0x20) {
      down = !!(b & 4)
      vertical = !!(b & 2)
      ext = !!(b & 1)
    } else if (ext) {
      if (b & 0x80) vop = b & 0x7f
    } else if (b & 0x80) x = Math.min(83, b & 0x7f)
    else if (b & 0x40) y = Math.min(5, b & 7)
    else if (b & 0x08) mode = b & 5
    dirty = true
  }
  const data = (b) => {
    ram[y * 84 + x] = b
    dirty = true
    if (vertical) {
      if (++y > 5) (y = 0), (x = (x + 1) % 84)
    } else if (++x > 83) (x = 0), (y = (y + 1) % 6)
  }
  return {
    spi: { cs: 'CE', byte: (b) => ((ctx.level('DC') ? data : command)(b), null) },
    step() {
      if (!ctx.powered() || !dirty || !ctx.s) return
      dirty = false
      const on = !down && mode !== 0
      const px = new Uint8Array(84 * 48)
      for (let r = 0; r < 48; r++) for (let c = 0; c < 84; c++) px[r * 84 + c] = mode === 1 ? 1 : (ram[(r >> 3) * 84 + c] >> (r & 7)) & 1
      const { bytes, lit } = packBits(px, 84, 48)
      const L = ctx.live
      ctx.s.lcdOn = on
      Object.assign(L, { on, inv: mode === 5, contrast: vop, fb: b64(bytes), lit, ver: (L.ver || 0) + 1 })
    },
  }
}

// Papel eletrónico: SSD1680/1681/1683 (1,54" a 4,2"), UC8179 (7,5") e UC8159 (5,65", 7 cores)
const ACEP = [1, 0, 3, 4, 2, 5, 6, 0] // cores do UC8159 → paleta de parts/epaper.js
export function epaper(ctx) {
  const g = EPAPER[ctx.part.type]
  const kind = ctx.cfg.color || g.colors[0]
  const uc = !!g.busyLow
  const acep = kind === '7c'
  const bpr = acep ? g.nw / 2 : Math.ceil(g.nw / 8)
  const rows = g.nh
  const A = new Uint8Array(bpr * rows).fill(uc ? 0 : 0xff) // SSD: preto/branco (0x24) · UC: DTM1 (0x10)
  const B = new Uint8Array(bpr * rows) // SSD: vermelho ou imagem anterior (0x26) · UC: DTM2 (0x13)
  let cmd = 0
  let n = 0 // bytes já recebidos do comando
  let r // registos do controlador
  const reset = () => {
    r = { entry: 3, x0: 0, x1: bpr - 1, y0: 0, y1: rows - 1, x: 0, y: 0, flip: false, upd: 0xf7, kw: kind === 'bw', cdi: uc ? 1 : 0, win: null, partial: false, a: [] }
    cmd = 0
  }
  reset()
  ctx.watch('RST', (lv) => {
    if (lv !== 0) return
    reset()
    if (ctx.s) ctx.s.sleep = false
  })

  const refresh = (full) => {
    const s = ctx.s
    if (!s || s.ref) return
    const [fw, fh] = faceDims(g)
    if (!s.img || s.img.length !== fw * fh) s.img = new Uint8Array(fw * fh)
    const bit = (m, x, y) => (m[y * bpr + (x >> 3)] >> (7 - (x & 7))) & 1
    const white = uc ? r.cdi & 1 : 1 // polaridade dos dados
    const pixel = (x, y) => {
      if (acep) return ACEP[(A[y * bpr + (x >> 1)] >> (x & 1 ? 0 : 4)) & 7]
      const yy = r.flip ? rows - 1 - y : y
      if (kind === 'bwr' && !(uc && r.kw) && bit(B, x, yy) === (uc && r.cdi & 2 ? 0 : 1)) return 2
      return bit(uc && r.kw ? B : A, x, yy) === white ? 0 : 1
    }
    const w = r.partial && r.win ? r.win : { x0: 0, x1: g.nw - 1, y0: 0, y1: rows - 1 }
    for (let y = w.y0; y <= Math.min(w.y1, rows - 1); y++)
      for (let x = w.x0; x <= Math.min(w.x1, g.nw - 1); x++) s.img[g.portrait ? (g.nw - 1 - x) * fw + y : y * fw + x] = pixel(x, y)
    full ||= !g.part[kind]
    s.ver = (s.ver || 0) + 1
    s.ref = { t0: ctx.now(), dur: 1000 * (ctx.cfg.speed === 'fast' ? 50 : full ? g.full[kind] : g.part[kind]), full }
    ctx.touch()
  }

  // ---- SSD168x ----
  const ssdData = (b) => {
    if (cmd === 0x24 || cmd === 0x26) {
      if (r.x < bpr && r.y < rows) (cmd === 0x24 ? A : B)[r.y * bpr + r.x] = b
      // contador: X primeiro (bit 2 a 0) ou Y primeiro, para cima ou para baixo
      const dx = r.entry & 1 ? 1 : -1
      const dy = r.entry & 2 ? 1 : -1
      const stepX = () => (r.x === r.x1 ? ((r.x = r.x0), true) : ((r.x = (r.x + dx) & 63), false))
      const stepY = () => (r.y === r.y1 ? ((r.y = r.y0), true) : ((r.y = (r.y + dy) & 1023), false))
      if (r.entry & 4) stepY() && stepX()
      else stepX() && stepY()
      return
    }
    const a = r.a
    a[n] = b
    if (cmd === 0x11) r.entry = b & 7
    else if (cmd === 0x01 && n === 2) r.flip = !!(b & 1)
    else if (cmd === 0x44) r[n ? 'x1' : 'x0'] = b & 63
    else if (cmd === 0x45 && n === 1) r.y0 = a[0] | ((b & 3) << 8)
    else if (cmd === 0x45 && n === 3) r.y1 = a[2] | ((b & 3) << 8)
    else if (cmd === 0x4e) r.x = b & 63
    else if (cmd === 0x4f && n < 2) r.y = a[0] | ((a[1] & 3) << 8)
    else if (cmd === 0x22) r.upd = b
    else if (cmd === 0x10 && b & 3 && ctx.s) ctx.s.sleep = true
    n++
  }
  const ssdCommand = (b) => {
    if (b === 0x12) reset()
    else if (b === 0x20 && r.upd & 4) refresh(!(r.upd & 8))
    cmd = b
    n = 0
    r.a = []
  }

  // ---- UC81xx ----
  const ucData = (b) => {
    if (cmd === 0x10 || cmd === 0x13) {
      const w = r.partial && r.win && !acep ? r.win : null
      const x0 = w ? w.x0 >> 3 : 0
      const width = w ? (w.x1 >> 3) - x0 + 1 : bpr
      const at = ((w ? w.y0 : 0) + Math.floor(n / width)) * bpr + x0 + (n % width)
      n++
      const m = cmd === 0x10 ? A : B
      if (at < m.length) m[at] = b
      return
    }
    const a = r.a
    a[n++] = b
    if (cmd === 0x00 && n === 1 && !acep) r.kw = !!(b & 0x10)
    else if (cmd === 0x50 && n === 1 && !acep) r.cdi = b & 3
    else if (cmd === 0x90 && n === 8) r.win = { x0: ((a[0] << 8) | a[1]) & ~7, x1: ((a[2] << 8) | a[3]) | 7, y0: (a[4] << 8) | a[5], y1: (a[6] << 8) | a[7] }
    else if (cmd === 0x07 && b === 0xa5 && ctx.s) ctx.s.sleep = true
  }
  const ucCommand = (b) => {
    cmd = b
    n = 0
    r.a = []
    if (b === 0x91) r.partial = true
    else if (b === 0x92) r.partial = false
    else if (b === 0x12) refresh(!r.partial)
  }
  return {
    spi: {
      byte(b) {
        if (!ctx.s?.sleep) (ctx.level('DC') ? (uc ? ucData : ssdData) : uc ? ucCommand : ssdCommand)(b)
        return null
      },
    },
  }
}

// ---------- cartão microSD por SPI (o modo do sdcard.py da micropython-lib) ----------
const csd = (sectors) => {
  const c = sectors / 1024 - 1
  return [0x40, 0x0e, 0, 0x32, 0x5b, 0x59, 0, (c >> 16) & 63, (c >> 8) & 255, c & 255, 0x7f, 0x80, 0x0a, 0x40, 0, 1]
}
export function microSD(ctx) {
  let q = [] // bytes à espera de sair em MISO
  let frame = []
  let idle = true
  let app = false
  let multi = -1 // setor seguinte de uma leitura contínua (CMD18)
  let wr = null // escrita: { at, multi, buf (null = à espera do sinal de início) }
  const card = () => cardOf(ctx.s)
  ctx.watch('CS', (lv) => lv !== 0 && ((frame = []), (q = [])))
  const block = (bytes) => [0xff, 0xfe, ...bytes, 0xff, 0xff]
  const busy = () => {
    ctx.s.busyUntil = ctx.now() + 150_000
    ctx.s.mounted = true
  }
  const exec = () => {
    const c = frame[0] & 63
    const arg = ((frame[1] << 24) | (frame[2] << 16) | (frame[3] << 8) | frame[4]) >>> 0
    const r1 = idle ? 1 : 0
    const acmd = app
    app = false
    frame = []
    const say = (...b) => (q = [0xff, ...b])
    if (c === 0) (idle = true), (multi = -1), (wr = null), say(1)
    else if (c === 8) say(r1, 0, 0, 1, arg & 255)
    else if (c === 55) (app = true), say(r1)
    else if ((c === 41 && acmd) || c === 1) (idle = false), busy(), say(0)
    else if (c === 58) say(r1, idle ? 0 : 0xc0, 0xff, 0x80, 0)
    else if (c === 9) say(0, ...block(csd(card().sectors)))
    else if (c === 10) say(0, ...block([3, 0x41, 0x44, 0x41, 0x44, 0x4a, 0x53, 0x44, 0x10, 0, 0, 0, 1, 1, 0x90, 1]))
    else if (c === 12) (multi = -1), say(0xff, 0)
    else if (c === 13) say(0, 0)
    else if (c === 16 || c === 59 || (acmd && c === 23)) say(r1)
    else if (idle || ((c === 17 || c === 18 || c === 24 || c === 25) && arg >= card().sectors)) say(idle ? 5 : 0x40)
    else if (c === 17 || c === 18) {
      busy()
      say(0, ...block(card().read(arg * 512, 512)))
      if (c === 18) multi = arg + 1
    } else if (c === 24 || c === 25) (wr = { at: arg, multi: c === 25, buf: null }), say(0)
    else say(r1 | 4)
  }
  const input = (b) => {
    if (wr && !q.length) {
      if (!wr.buf) {
        if (b === 0xfe || (wr.multi && b === 0xfc)) wr.buf = []
        else if (b === 0xfd) (wr = null), (q = [0xff, 0, 0])
        else if ((b & 0xc0) === 0x40) wr = null // outro comando: desiste da escrita
        if (wr || b === 0xfd) return
      } else {
        wr.buf.push(b)
        if (wr.buf.length < 514) return
        busy()
        card().write(wr.at++ * 512, Uint8Array.from(wr.buf.slice(0, 512)))
        q = [0xe5, 0, 0] // aceite, e ocupado enquanto grava
        wr = wr.multi ? { ...wr, buf: null } : null
        return
      }
    }
    if (frame.length || (b & 0xc0) === 0x40) {
      if (!frame.length) q = []
      frame.push(b)
      if (frame.length === 6) exec()
    } else if (multi >= 0 && !q.length) q = block(card().read(multi++ * 512, 512))
  }
  return {
    reset() {
      q = []
      frame = []
      wr = null
      multi = -1
    },
    spi: {
      peek: () => q[0] ?? 0xff,
      byte(b) {
        const out = q.length ? q.shift() : 0xff
        input(b)
        return out
      },
    },
    step: () => void (ctx.powered() || ((idle = true), (wr = null), (multi = -1))),
  }
}

// ---------- MCP3008 ----------
export function mcp3008(ctx) {
  let st = mcpStart()
  ctx.watch('CS', () => (st = mcpStart()))
  const c = { vd: ctx.env.vd ? (a, b) => ctx.env.vd(ctx.part.id, a, b) : () => 0, get s() { return ctx.s } }
  const bit = (v) => {
    const o = mcpNext(st)
    mcpClock(c, st, v)
    return o
  }
  return {
    spi: {
      byte(b) {
        let out = 0
        for (let k = 7; k >= 0; k--) out = (out << 1) | bit((b >> k) & 1)
        return out
      },
      out: () => mcpNext(st),
      clock: (v) => mcpClock(c, st, v),
    },
  }
}

// ---------- sensores I2C ----------
export function tcs34725(ctx) {
  const regs = new Uint8Array(32)
  const reset = () => {
    regs.fill(0)
    regs[1] = 0xff
    regs[0x12] = 0x44
  }
  reset()
  const state = { at: 0 }
  let since = 0
  let was = false
  const sample = () => {
    if ((regs[0] & 3) !== 3) return
    const ms = (256 - regs[1]) * 2.4
    if (ctx.now() - since < ms * 1000) return
    regs[0x13] |= 1
    const [r, g, b, c] = tcsCounts(ctx.env, ctx.part, regs[1], regs[0x0f] & 3)
    ;[c, r, g, b].forEach((v, i) => {
      regs[0x14 + 2 * i] = v & 255
      regs[0x15 + 2 * i] = v >> 8
    })
  }
  return {
    step() {
      const on = ctx.powered()
      if (was && !on) reset()
      was = on
    },
    i2c: {
      state,
      addr: () => 0x29,
      write(bytes) {
        const [c, ...data] = bytes
        if (!(c & 0x80) || (c & 0x60) === 0x60) return // função especial: limpar a interrupção
        state.at = c & 31
        data.forEach((v, i) => {
          const r = (state.at + i) & 31
          if (r === 0 && v & 2 && !(regs[0] & 2)) (since = ctx.now()), (regs[0x13] &= ~1)
          if (r === 1) (since = ctx.now()), (regs[0x13] &= ~1)
          if (r < 0x12) regs[r] = v
        })
      },
      read(n) {
        sample()
        return Array.from({ length: n }, () => {
          const v = regs[state.at & 31]
          state.at++ // (mesmo sem o bit de incremento: é assim que a Adafruit lê os valores de 16 bits)
          return v
        })
      },
    },
  }
}

export function apds9960(ctx) {
  const regs = new Uint8Array(256)
  const reset = () => {
    regs.fill(0)
    regs[0x81] = 0xff
    regs[0x92] = 0xab
  }
  reset()
  // a fila de gestos só cresce; o programa lê a partir de state.head
  const state = { at: 0, head: 0 }
  let fifo = []
  let last = 0
  let since = 0
  let was = false
  const { env, part } = ctx
  const level = () => fifo.length / 4 - Math.floor(state.head / 4)
  // a mão a passar: o fotodíodo do lado de onde vem vê-a primeiro, o do lado oposto no fim
  const PASS = { 1: [0, 1], 2: [1, 0], 3: [2, 3], 4: [3, 2] } // cima, baixo, esquerda, direita (U, D, L, R)
  const gesture = () => {
    const g = Math.max(0, Math.min(4, Math.round(field(ctx.input(), ctx.cfg, 'gesture') || 0)))
    if (g === last) return
    last = g
    if (!g || (regs[0x80] & 0x41) !== 0x41) return
    fifo = fifo.slice(Math.floor(state.head / 4) * 4)
    state.head %= 4
    for (let i = 0; i < 12; i++) {
      const s = [75, 75, 75, 75]
      const f = i / 11
      s[PASS[g][0]] = Math.round(140 - 100 * f)
      s[PASS[g][1]] = Math.round(40 + 100 * f)
      fifo.push(...s)
    }
  }
  const sample = () => {
    const en = regs[0x80]
    const ms = (256 - regs[0x81]) * 2.78
    const put = (r, v) => {
      regs[r] = v & 255
      regs[r + 1] = v >> 8
    }
    regs[0x93] = 0
    if ((en & 5) === 5) {
      const seen = seenColor(env, part)
      const p = seen ? 255 * Math.min(1, (1.5 / Math.max(0.3, seen.d)) ** 2) : field(ctx.input(), ctx.cfg, 'prox')
      regs[0x9c] = Math.max(0, Math.min(255, Math.round(p + noise(1.5))))
      regs[0x93] |= 2
    } else regs[0x9c] = 0
    if ((en & 3) === 3 && ctx.now() - since > ms * 1000) {
      const k = (256 - regs[0x81]) * 2 * [1, 4, 16, 64][regs[0x8f] & 3]
      const v = ['r', 'g', 'b'].map((c) => Math.min(65535, Math.round((colorField(env, part, ctx.input(), ctx.cfg, c) + 4) * k * (1 + noise(0.01)))))
      put(0x94, Math.min(65535, Math.round((v[0] + v[1] + v[2]) * 1.05)))
      v.forEach((x, i) => put(0x96 + 2 * i, x))
      regs[0x93] |= 1
    }
    const lv = level()
    regs[0xae] = Math.min(32, lv)
    regs[0xaf] = lv > 0 ? 1 : 0
    if (lv) regs[0x93] |= 4
  }
  return {
    step() {
      const on = ctx.powered()
      if (was && !on) reset(), (fifo = []), (state.head = 0)
      was = on
      if (on) gesture()
      ctx.drive('INT', on && regs[0xab] & 2 && level() >= 4 ? 0 : null)
    },
    i2c: {
      state,
      addr: () => 0x39,
      write(bytes) {
        state.at = bytes[0]
        for (let i = 1; i < bytes.length; i++) {
          const r = (bytes[0] + i - 1) & 255
          if ((r === 0x80 && bytes[i] & 2 && !(regs[r] & 2)) || r === 0x81) since = ctx.now()
          if (r === 0xab && bytes[i] & 4) (fifo = []), (state.head = 0)
          if (r !== 0x92) regs[r] = bytes[i]
        }
      },
      read(n) {
        sample()
        return Array.from({ length: n }, () => {
          if (state.at >= 0xfc) return fifo[state.head] != null ? fifo[state.head++] : 0
          return regs[state.at++ & 255]
        })
      },
    },
  }
}

// VL53L0X: os registos que os controladores (portes da biblioteca da Pololu e da API da ST) usam
export function vl53l0x(ctx) {
  let pages
  let addr
  let shot // medição em curso: { t0, period (0 = única) }
  const state = { at: 0 }
  const reset = () => {
    pages = new Map()
    const p0 = page(0)
    Object.entries({ 0x01: 0xff, 0x44: 0, 0x45: 0x20, 0x46: 0x26, 0x50: 6, 0x51: 0, 0x52: 0x96, 0x70: 4, 0x71: 1, 0x72: 0xfe, 0x91: 0x3c, 0xb0: 0xff, 0xb1: 0xff, 0xb2: 0xff, 0xb3: 0xff, 0xb4: 0xff, 0xc0: 0xee, 0xc1: 0xaa, 0xc2: 0x10 }).forEach(([r, v]) => (p0[r] = v))
    addr = 0x29
    shot = null
    state.page = 0
  }
  const page = (k) => {
    if (!pages.has(k)) pages.set(k, new Uint8Array(256))
    return pages.get(k)
  }
  reset()
  let was = true
  const TIME = 33_000
  const update = () => {
    const p0 = page(0)
    if (!shot || p0[0x13] & 7 || ctx.now() < shot.t0 + shot.need) return
    const { mm, status } = shot.cal ? { mm: 0, status: 0 } : vlMeasure(ctx.env, ctx.part)
    p0[0x13] = 4 // medição pronta
    p0[0x14] = (status === 0 ? 11 : status === 2 ? 4 : 9) << 3
    p0.set([0, 12, 0, 0, 0, 0, status ? 0 : 8, 0, 0, 4, mm >> 8, mm & 255], 0x14)
    p0[0x14] = (status === 0 ? 11 : status === 2 ? 4 : 9) << 3
    shot = shot.period ? { ...shot, t0: ctx.now(), need: Math.max(TIME, shot.period) } : null
  }
  return {
    step() {
      const on = ctx.powered()
      if (was && !on) reset() // sem alimentação ou XSHUT a LOW: volta ao endereço 0x29
      was = on
    },
    i2c: {
      state,
      addr: () => addr,
      write(bytes) {
        state.at = bytes[0]
        for (let i = 1; i < bytes.length; i++) {
          const r = (bytes[0] + i - 1) & 255
          const v = bytes[i]
          if (r === 0xff) {
            state.page = v
            continue
          }
          const p = page(state.page)
          if (state.page === 0) {
            if (r === 0x8a) addr = v & 0x7f
            else if (r === 0x0b && v & 1) {
              p[0x13] = 0
              continue
            } else if (r === 0x00) {
              // 1: uma medição (0x40: calibração) · 2: seguidas · 4: com intervalo (0x04–0x07, ms)
              const ms = ((p[4] << 24) | (p[5] << 16) | (p[6] << 8) | p[7]) >>> 0
              if (v & 7) shot = { t0: ctx.now(), need: v & 0x40 ? 1000 : TIME, cal: !!(v & 0x40) || !(p[1] & 0xe8), period: v & 2 ? TIME : v & 4 ? Math.max(TIME, ms * 1000) : 0 }
              else shot = null
              p[0] = v & ~1 // o bit de arranque apaga-se sozinho
              continue
            }
          }
          if (r < 0xc0 || state.page) p[r] = v
        }
      },
      read(n) {
        update()
        return Array.from({ length: n }, () => {
          const r = state.at++ & 255
          if (r === 0xff) return state.page
          if (r === 0x83) return 1 // memória interna pronta
          if (r === 0x92) return 0x8c // 12 SPAD de abertura
          if (state.page === 1 && r === 0x91) return 0x3c
          return page(r >= 0xb0 && r <= 0xc2 && !page(state.page)[r] ? 0 : state.page)[r]
        })
      },
    },
  }
}

export const PY_MODELS = { sh1106, ssd1306spi, pcd8544, ...Object.fromEntries(Object.keys(EPAPER).map((t) => [t, epaper])), microSD, mcp3008, tcs34725, apds9960, vl53l0x }
