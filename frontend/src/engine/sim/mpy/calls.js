// Pedidos dos módulos Python do firmware ao simulador (_adj.call): Wi-Fi, NVS, hora, câmara, I2S,
// DAC, cartão SD, modo de poupança, PIO… O que o C++ também tem usa os mesmos objetos (env.api).
import { DEFS } from '../../../../../shared/components.js'
import { cardOf } from './sdcard.js'
import * as i18n from '../../../../../shared/i18n.js'

const MAC = [0x24, 0xa1, 0x60, 0x7c, 0x3b, 0x10]
const BOOT_US = 60_000 // até o programa começar (o arranque verdadeiro é mais demorado, mas só atrasa)

export function createCalls({ host, vm, cfg, st, apply, board, sms, net, lib, firmware, watchers, files, stopTimers, pinsOff }) {
  const { env, prof, arduino } = host
  const api = env.api
  let rtcMem = new Uint8Array(0)
  let wakeBy = 0 // motivo do último acordar (machine.wake_reason)
  let wake = {} // pinos que acordam a placa
  let sleeping = false
  let wlan = [{ active: false }, { active: false, cfg: { ssid: cfg.esp ? 'ESP_7C3B11' : 'PICO3B10', key: '', channel: 1 } }]
  let i2s = []
  const note = (key, pt, en, level = 'info') => host.warnOnce(key, i18n.m(pt, en), level)

  // ---------- Wi-Fi ----------
  function wifi(iface, op, ...a) {
    const W = api.WiFi
    if (!W) throw new Error(i18n.m('esta placa não tem Wi-Fi', 'this board has no Wi-Fi'))
    const w = wlan[iface]
    const ap = iface === 1
    const up = () => lib(() => W.status()) // 0 parado, 3 ligado, 1 rede não encontrada, 4 palavra-passe errada, 6 a ligar
    const startAp = () => lib(() => W.softAP(w.cfg.ssid, w.cfg.open ? '' : w.cfg.key))
    switch (op) {
      case 'active':
        if (!a.length) return w.active
        w.active = a[0]
        if (ap) {
          if (a[0]) {
            startAp()
            note('apon', `Ponto de acesso "${w.cfg.ssid}" ativo em 192.168.4.1 — os servidores da placa abrem-se com o botão "Abrir página da placa".`, `Access point "${w.cfg.ssid}" active at 192.168.4.1 — open the board's servers with the "Open board page" button.`)
          } else W.softAPdisconnect()
        } else if (!a[0]) W.disconnect(false)
        env.setWifiOn(wlan.some((x) => x.active))
        return null
      case 'connect':
        if (!cfg.esp) w.active = true
        if (a[0] != null) w.ssid = a[0]
        if (a[0] != null || a[1] != null) w.key = a[1] ?? ''
        lib(() => W.begin(w.ssid ?? '', w.key ?? ''))
        return null
      case 'disconnect':
        W.disconnect(false)
        return null
      case 'isconnected':
        return ap ? w.active : up() === 3
      case 'status': {
        if (ap) return w.active ? 2 : 0
        return { 0: 0, 6: 1, 3: 2, 1: 3, 4: 4 }[up()] ?? 0
      }
      case 'rssi':
        return lib(() => W.RSSI())
      case 'stations':
        return w.active ? [Uint8Array.of(0x5a, 0x21, 0x3c, 0x44, 0x10, 0x02)] : []
      case 'scan': {
        const n = lib(() => W.scanNetworks(true)) && W.scanNetworks()
        return Array.from({ length: n }, (_, i) => [new TextEncoder().encode(W.SSID(i)), Uint8Array.from(W.BSSIDstr(i).split(':'), (x) => parseInt(x, 16)), W.channel(i), W.RSSI(i), W.encryptionType(i), false])
      }
      case 'ifconfig': {
        if (ap) return w.static || ['192.168.4.1', '255.255.255.0', '192.168.4.1', '0.0.0.0']
        if (up() !== 3) return ['0.0.0.0', '0.0.0.0', '0.0.0.0', '0.0.0.0']
        return w.static || [W.localIP().toString(), '255.255.255.0', '192.168.4.1', '192.168.4.1']
      }
      case 'static':
        w.static = a[0] ? a.map(String) : null
        if (!ap) W.config(a[0] || 0)
        return null
      case 'get': {
        const k = a[0]
        if (k === 'mac') return Uint8Array.from(MAC, (b, i) => (i === 5 && ap ? b + 1 : b))
        if (k === 'ssid') return ap ? w.cfg.ssid : w.ssid ?? ''
        if (k === 'channel') return ap ? w.cfg.channel : lib(() => W.channel())
        if (k === 'security' || k === 'authmode') return ap ? (w.cfg.open ? 0 : 3) : 3
        if (k === 'txpower') return 20
        if (k === 'pm') return w.pm ?? 1
        if (k === 'reconnects') return -1
        if (ap && k in w.cfg) return w.cfg[k]
        throw new Error(cfg.esp ? 'unknown config param' : 'unknown config param')
      }
      case 'set': {
        const [k, v] = a
        if (k === 'pm') w.pm = v
        if (!ap) return null
        if (k === 'security') w.cfg.open = v === 0
        else w.cfg[k] = v
        if (k === 'key' && v) {
          w.cfg.open = false
          if (w.cfg.key.length < 8) throw new Error(i18n.m('a palavra-passe do ponto de acesso tem de ter pelo menos 8 caracteres', 'the access point password must be at least 8 characters long'))
        }
        if (w.active) startAp()
        return null
      }
    }
    return null
  }

  // ---------- câmara (a mesma de esp_camera.h) ----------
  const PINS = ['pin_d0', 'pin_d1', 'pin_d2', 'pin_d3', 'pin_d4', 'pin_d5', 'pin_d6', 'pin_d7', 'pin_vsync', 'pin_href', 'pin_pclk', 'pin_xclk', 'pin_sccb_sda', 'pin_sccb_scl', 'pin_reset', 'pin_pwdn']
  const AI_THINKER = [5, 18, 19, 21, 36, 39, 34, 35, 25, 23, 22, 0, 26, 27, -1, 32]
  let cam = null
  function camera(op, ...a) {
    if (op === 'init') {
      const [fmt, size, quality, pins] = a
      const c = new api.camera_config_t()
      // sem pinos indicados: os da ESP32-CAM (AI-Thinker), como no firmware com câmara
      ;(pins.every((p) => p < 0) ? AI_THINKER : pins).forEach((p, i) => (c[PINS[i]] = p))
      Object.assign(c, { pixel_format: fmt, frame_size: size, jpeg_quality: quality, fb_count: 1 })
      const t = env.rt.t
      const e = api.esp_camera_init(c)
      env.rt.t = t
      cam = e ? null : c
      return e
    }
    if (op === 'deinit') return api.esp_camera_deinit(), (cam = null)
    if (op === 'capture') {
      if (!cam) return null
      const t = (env.rt.t = vm.now)
      const fb = api.esp_camera_fb_get()
      const ms = Math.round((env.rt.t - t) / 1000)
      env.rt.t = t
      if (!fb) return null
      const out = Uint8Array.from(fb.buf.subarray(0, fb.len))
      api.esp_camera_fb_return(fb)
      return [ms, out]
    }
    const s = api.esp_camera_sensor_get()
    if (op === 'set') {
      s?.[`set_${a[0]}`]?.(s, a[1])
      return null
    }
    if (op === 'sensor') return s?.id.PID === 0x76 ? 'OV7670' : 'OV2640'
    if (op === 'size') {
      const f = api.esp_camera_fb_get()
      api.esp_camera_fb_return(f)
      return f ? [f.width, f.height] : [0, 0]
    }
    return null
  }

  // ---------- I2S ----------
  function sound(op, ...a) {
    if (op === 'open') {
      const [sck, ws, sd, mode, bits, format, rate] = a
      const dev = new api.I2SClass()
      const tx = mode === 2
      dev.setPins(cfg.toPin(sck), cfg.toPin(ws), tx ? cfg.toPin(sd) : -1, tx ? -1 : cfg.toPin(sd))
      lib(() => dev.begin(0, rate, bits, format ? 1 : 2))
      for (const g of [sck, ws, sd]) st[g].busy = true
      i2s.push({ dev, wb: bits / 8, gen: 0 })
      return i2s.length - 1
    }
    const s = i2s[a[0]]
    if (!s) return null
    if (op === 'write') {
      lib(() => a[1].forEach((b) => s.dev._byte(b)))
      // o resto que não chega a um bocado de som toca se não vier mais nada
      const gen = ++s.gen
      vm.at(vm.now + 60_000, () => gen === s.gen && s.dev.tx && ((env.rt.t = vm.now), s.dev._flush()))
      return null
    }
    if (op === 'read') {
      const n = Math.min(a[1], 8192)
      const out = new Uint8Array(n)
      const v = new DataView(out.buffer)
      env.rt.t = vm.now
      for (let i = 0; i + s.wb <= n; i += s.wb) {
        const x = Number(s.dev.read()) || 0
        if (s.wb === 2) v.setInt16(i, x, true)
        else v.setInt32(i, x, true)
      }
      return out
    }
    if (op === 'close') {
      s.dev.end()
      i2s[a[0]] = null
    }
    return null
  }

  // ---------- NVS (esp32.NVS, igual às Preferences) ----------
  function nvs(op, ns, key, type, v) {
    const P = env.nvm.prefs
    if (op === 'commit') return env.nvm.changed(), null
    if (op === 'get') {
      const e = P[ns]?.[key]
      if (!e || e.t !== type) return null
      return type === 'blob' ? Uint8Array.from(e.v) : e.v
    }
    if (op === 'set') {
      if (key.length > 15 || ns.length > 15) throw new Error('ESP_ERR_NVS_KEY_TOO_LONG')
      ;(P[ns] ||= {})[key] = { t: type, v: type === 'blob' ? [...v] : v | 0 }
      env.nvm.changed()
      vm.spend(800)
      return null
    }
    if (!P[ns]?.[key]) return false
    delete P[ns][key]
    env.nvm.changed()
    return true
  }

  const card = (slot, cs) => {
    const find = () => {
      if (cs >= 0) return (host.parts || []).find((p) => p.type === 'microSD' && host.pinsOn(p.id, 'CS').includes(cfg.toPin(cs)))
      // ranhura da própria placa (ESP32-CAM), ou o único módulo que houver
      return DEFS[arduino?.type]?.board?.sdSlot ? arduino : (host.parts || []).find((p) => p.type === 'microSD')
    }
    const p = find()
    if (!p) return null
    const s = host.circuit.st[p.id] || env.state(p.id)
    if (p !== arduino && !s?.powered) return null
    return cardOf(s)
  }

  const ops = {
    // ---------- arranque (modules/common/_boot.py) ----------
    files: () => files().map(([name, data]) => [name, typeof data === 'string' ? new TextEncoder().encode(data) : data]),
    board: () => cfg.names,
    check() {
      vm.booted(firmware.check ? 1000 : BOOT_US)
      return firmware.check || null
    },
    halt: () => void vm.halt(),
    soft_reset() {
      stopTimers()
      net.reset()
      sms.reset()
      pinsOff()
      st.forEach((p) => (p.irq = 0))
      for (const s of i2s) s?.dev.end()
      i2s = []
      return null
    },

    // ---------- hora, RTC e poupança de energia ----------
    set_time: (s) => void board.set_epoch(s * 1e6),
    rtc_mem(data) {
      if (data) rtcMem = data
      return data ? null : rtcMem
    },
    wake_reason: () => wakeBy,
    wake(kind, pins, level) {
      wake[kind] = pins === false || (Array.isArray(pins) ? !pins.length : pins < 0) ? null : { pins: [pins].flat(), level }
      return null
    },
    deepsleep(s) {
      const until = s > 1e6 ? null : s
      note('deepsleep', until == null ? 'machine.deepsleep(): a placa adormeceu e só acorda com um pino configurado (esp32.wake_on_ext0…) ou com o RESET.' : `machine.deepsleep(): a placa dorme ${+until.toFixed(3)} s e depois arranca do princípio.`, until == null ? 'machine.deepsleep(): the board is asleep and only wakes on a configured pin (esp32.wake_on_ext0…) or RESET.' : `machine.deepsleep(): the board sleeps for ${+until.toFixed(3)} s and then starts from the beginning.`)
      stopTimers()
      net.reset()
      pinsOff()
      st.forEach((p) => (p.irq = 0))
      lib(() => api.WiFi?.disconnect(true))
      env.setWifiOn(false)
      sleeping = true
      wakeBy = 4
      return null
    },
    bootsel: () => (env.input(arduino?.id)?.pressed ? 1 : 0),

    // ---------- pinos ----------
    dac(g, v) {
      const n = cfg.toPin(g)
      if (!prof.dac?.includes(n)) return false
      st[g].busy = true
      api.dacWrite(n, v)
      return true
    },
    touch(g) {
      if (!cfg.touch.includes(g)) return null
      return Math.round(lib(() => api.touchRead(cfg.toPin(g))) * (prof.variant ? 300 : 8))
    },
    // sequência de níveis com as durações dadas (esp32.RMT)
    pulses(g, us, levels, idle) {
      const p = st[g]
      let t = vm.now
      const t0 = t
      const fns = watchers(g)
      us.forEach((d, i) => {
        for (const fn of fns) fn(levels[i] ? 1 : 0, t, true)
        t += d
      })
      for (const fn of fns) fn(idle ? 1 : 0, t, true)
      p.out = idle ? 1 : 0
      apply(g, t)
      return t - t0
    },
    pio(op, id, ...a) {
      if (op === 'init') return sms.init(id, ...a), null
      if (op === 'active') return sms.active_(id, a[0])
      if (op === 'restart') return sms.restart(id), null
      if (op === 'exec') return sms.exec(id, a[0]), null
      if (op === 'put') return sms.put(id, a[0])
      if (op === 'get') return sms.get(id)
      if (op === 'rx') return sms.run(vm.now), sms.rx(id)
      return sms.run(vm.now), sms.tx(id)
    },

    // ---------- periféricos com os modelos do C++ ----------
    wlan: wifi,
    camera,
    i2s: sound,
    nvs,
    sd(op, a, b, c) {
      if (op === 'open') return card(a, b)?.sectors ?? 0
      const k = card(0, a)
      if (!k) return null
      if (op === 'read') return k.read(b, c)
      k.write(b, c)
      return null
    },
    ...net.ops,
  }

  return Object.assign(
    (op, args) => {
      const fn = ops[op]
      if (!fn) throw new Error(`_adj.call: ${op}`)
      return fn(...args)
    },
    {
      reset(cause) {
        const deep = sleeping
        sleeping = false
        if (cause === 1) rtcMem = new Uint8Array(0)
        if (!deep) wakeBy = 0
        wake = {}
        for (const s of i2s) s?.dev.end()
        i2s = []
        cam = null
        if (api.esp_camera_deinit) api.esp_camera_deinit()
        if (api.WiFi) {
          env.rt.t = Number.isFinite(vm.now) ? vm.now : 0
          api.WiFi.softAPdisconnect()
          api.WiFi.disconnect(true)
        }
        env.setWifiOn?.(false)
        for (const w of wlan) Object.assign(w, { active: false, ssid: undefined, static: null })
      },
      // a cada ms: pinos que acordam a placa
      step() {
        if (!sleeping) return
        for (const [kind, reason] of [['ext0', 2], ['ext1', 3]]) {
          const w = wake[kind]
          if (!w) continue
          const lv = w.pins.map((g) => board.pin_read(g))
          if (kind === 'ext1' && !w.level ? lv.every((x) => !x) : lv.some((x) => x === (w.level ? 1 : 0))) {
            wakeBy = reason
            board.reset(3)
            return
          }
        }
      },
    },
  )
}
