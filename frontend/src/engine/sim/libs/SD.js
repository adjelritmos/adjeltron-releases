// SD (Arduino): cartão microSD por SPI, e SD_MMC (ESP32-CAM: a ranhura da própria placa). Sistema
// de ficheiros virtual no estado da peça (s.fs: Map caminho → texto), que se mantém enquanto a
// simulação corre.
// Como no real: o que se escreve fica num buffer de 512 bytes e só vai para o cartão
// com flush() ou close() — sem close() os dados perdem-se. No AVR os nomes são no formato 8.3; no
// ESP32 (FatFs) são longos, FILE_WRITE apaga o que lá estava e FILE_APPEND acrescenta.
import { DEFS } from '../../../../../shared/components.js'
import { hwSpi } from './Adafruit_ILI9341.js'
import * as i18n from '../../../../../shared/i18n.js'

const FILE_READ = 0x01
const FILE_WRITE = 0x13 // O_READ | O_WRITE | O_CREAT | O_APPEND
const FILE_APPEND = 0x33
const up83 = (p) => '/' + String(p).replace(/^\/+/, '').replace(/\/+$/, '').toUpperCase()
const valid83 = (p) => up83(p).split('/').slice(1).every((n) => /^[^.]{1,8}(\.[^.]{0,3})?$/.test(n))

const latin = (v, n) => {
  const b = Uint8Array.from(v.slice(0, n))
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return s
}

// estado partilhado (por simulação) entre o objeto SD e a classe File
const PER_ENV = new WeakMap()
function make(env) {
  if (PER_ENV.has(env)) return PER_ENV.get(env)
  {
    const esp = env.board?.id === 'esp32'
    // caminho tal como fica no cartão: em maiúsculas no AVR; no ESP32 como se escreveu (a procura
    // não distingue maiúsculas, como no FAT)
    const norm = (p, s) => {
      if (!esp) return up83(p)
      const n = '/' + String(p).replace(/^\/+/, '').replace(/\/+$/, '')
      if (!s?.fs || s.fs.has(n)) return n
      const u = n.toUpperCase()
      return [...s.fs.keys()].find((k) => k.toUpperCase() === u) ?? n
    }
    const busy = (s, us) => {
      s.busyUntil = Math.max(s.busyUntil ?? 0, env.rt.t) + us + 60000
    }

    class File {
      constructor(path = '', mode = FILE_READ, isDir = false, vol = null) {
        Object.assign(this, { _path: path, _vol: vol, mode, isDir, pos: 0, buf: '', open: !!path, dirIdx: 0 })
      }
      path() {
        return this._path
      }
      _data() {
        return this._vol?.st()?.fs?.get(this._path) ?? ''
      }
      name() {
        return this._path.split('/').pop() || '/'
      }
      isDirectory() {
        return this.isDir
      }
      size() {
        return this._data().length + this.buf.length
      }
      available() {
        env.rt.t += 4
        return this.open && !this.isDir ? Math.max(0, this._data().length - this.pos) : 0
      }
      read(buf, n) {
        if (!this.open || this.isDir) return -1
        const d = this._data()
        env.rt.t += 10
        if (buf !== undefined && n !== undefined) {
          let k = 0
          for (; k < n && this.pos < d.length; k++) buf[k] = d.charCodeAt(this.pos++)
          return k
        }
        return this.pos < d.length ? d.charCodeAt(this.pos++) : -1
      }
      peek() {
        const d = this._data()
        return this.pos < d.length ? d.charCodeAt(this.pos) : -1
      }
      position() {
        return this.pos
      }
      seek(p) {
        this.pos = Math.max(0, Math.min(this._data().length, p | 0))
        return true
      }
      readStringUntil(c) {
        const d = this._data()
        const ch = typeof c === 'number' ? String.fromCharCode(c) : String(c)
        const k = d.indexOf(ch, this.pos)
        const out = d.slice(this.pos, k < 0 ? d.length : k)
        this.pos = k < 0 ? d.length : k + 1
        env.rt.t += 20 + out.length * 4
        return out
      }
      readString() {
        const d = this._data()
        const out = d.slice(this.pos)
        this.pos = d.length
        return out
      }
      write(v, n) {
        if (!this.open || !(this.mode & 0x02)) {
          env.warnOnce('sdro', i18n.m('SD: a escrever num ficheiro aberto só para leitura — use SD.open(nome, FILE_WRITE).', 'SD: writing to a file opened read-only — use SD.open(name, FILE_WRITE).'))
          return 0
        }
        let t
        if (typeof v === 'number') t = String.fromCharCode(v & 0xff)
        else if (Array.isArray(v) || ArrayBuffer.isView(v)) t = latin(v, n ?? v.length)
        else t = String(v)
        this.buf += t
        env.rt.t += (this._vol.rate ?? 6) * t.length
        if (this.buf.length >= 512) this.flush()
        return t.length
      }
      print(v, base, real) {
        return this.write(env.fmt(v, base, real))
      }
      println(v = '', base, real) {
        return this.write(env.fmt(v, base, real) + '\r\n')
      }
      flush() {
        const s = this._vol?.st()
        if (!this.buf) return
        if (!s) {
          env.warnOnce('sdlost', i18n.m('SD: o cartão deixou de responder (sem alimentação?) — dados perdidos.', 'SD: the card stopped responding (no power?) — data lost.'))
          this.buf = ''
          return
        }
        s.fs.set(this._path, (s.fs.get(this._path) ?? '') + this.buf)
        this.buf = ''
        env.rt.t += 3000 // escrita de um bloco de 512 bytes
        busy(s, 3000)
      }
      close() {
        this.flush()
        this.open = false
        env.rt.t += 2000
      }
      openNextFile() {
        const s = this._vol?.st()
        if (!s || !this.isDir) return null
        const base = this._path === '/' ? '/' : this._path + '/'
        const kids = [...s.fs.keys()].filter((k) => k.startsWith(base) && !k.slice(base.length).includes('/'))
        const k = kids[this.dirIdx++]
        if (!k) return null
        return new File(k, FILE_READ, s.fs.get(k) == null, this._vol)
      }
      rewindDirectory() {
        this.dirIdx = 0
      }
    }

    // um cartão: `find()` procura-o no begin() e diz porque não responde
    const volume = (cls, find, rate) => {
      let part = null
      const st = () => (part && (part === env.boardPart || env.powered(part.id)) ? env.state(part.id) : null)
      const vol = { st, rate }
      return {
        begin(a, b) {
          env.rt.t += 60000
          part = null
          const p = find(a, b)
          if (!p) return false
          part = p
          const s = env.state(p.id)
          if (!s.fs) s.fs = new Map()
          s.mounted = true
          return true
        },
        end() {
          part = null
        },
        exists(path) {
          const s = st()
          env.rt.t += 2000
          return !!s && (s.fs.has(norm(path, s)) || norm(path, s) === '/')
        },
        mkdir(path) {
          const s = st()
          if (!s) return false
          s.fs.set(norm(path, s), null)
          return true
        },
        rmdir(path) {
          const s = st()
          return !!s && s.fs.delete(norm(path, s))
        },
        remove(path) {
          const s = st()
          env.rt.t += 3000
          return !!s && s.fs.delete(norm(path, s))
        },
        rename(from, to) {
          const s = st()
          const a = norm(from, s)
          if (!s?.fs.has(a)) return false
          s.fs.set(norm(to, s), s.fs.get(a))
          return s.fs.delete(a)
        },
        open(path, how = FILE_READ) {
          const s = st()
          env.rt.t += 5000
          if (!s) {
            env.warnOnce('sdnobegin', part ? i18n.m('SD: o cartão deixou de responder (sem alimentação?).', 'SD: the card stopped responding (no power?).') : i18n.m(`${cls}.open() antes de ${cls}.begin() (ou begin() falhou).`, `${cls}.open() before ${cls}.begin() (or begin() failed).`))
            return null
          }
          // no ESP32 o modo também pode ser "r", "w" ou "a"
          const mode = typeof how === 'string' ? ({ w: FILE_WRITE, a: FILE_APPEND }[how[0]] ?? FILE_READ) : how
          const p = norm(path, s)
          if (p === '/' || s.fs.get(p) === null) return new File(p, FILE_READ, true, vol)
          if (!esp && !valid83(p)) {
            env.warnOnce('sd83', i18n.m(`SD: "${path}" não é um nome 8.3 (até 8 letras + extensão de 3, ex.: DADOS.TXT). open() falhou.`, `SD: "${path}" is not an 8.3 name (up to 8 letters + a 3-letter extension, e.g. DATA.TXT). open() failed.`))
            return null
          }
          if (esp && !String(path).startsWith('/')) {
            env.warnOnce('sdslash', i18n.m(`${cls}: no ESP32 o caminho começa por "/" (ex.: "/${path}"). open() falhou.`, `${cls}: on the ESP32 the path starts with "/" (e.g. "/${path}"). open() failed.`))
            return null
          }
          if (!(mode & 0x02)) return s.fs.has(p) ? new File(p, mode, false, vol) : null
          const dir = p.slice(0, p.lastIndexOf('/'))
          if (esp && dir && s.fs.get(dir) !== null) {
            env.warnOnce('sddir', i18n.m(`${cls}: a pasta "${dir}" não existe — crie-a com ${cls}.mkdir("${dir}"). open() falhou.`, `${cls}: folder "${dir}" does not exist — create it with ${cls}.mkdir("${dir}"). open() failed.`))
            return null
          }
          if (!s.fs.has(p) || (esp && mode !== FILE_APPEND)) s.fs.set(p, '')
          const f = new File(p, mode, false, vol)
          f.pos = s.fs.get(p).length
          busy(s, 2000)
          return f
        },
        // informação do cartão (ESP32): um cartão SDHC de 4 GB
        cardType: () => (st() ? 3 : 0),
        cardSize: () => (st() ? 3965190144 : 0),
        totalBytes: () => (st() ? 3957325824 : 0),
        usedBytes: () => [...(st()?.fs.values() ?? [])].reduce((a, v) => a + Math.ceil((v?.length ?? 1) / 32768) * 32768, 0),
      }
    }
    const slot = DEFS[env.boardPart?.type]?.board?.sdSlot ? env.boardPart : null

    const SD = volume('SD', (cs = env.board?.consts?.SS ?? (esp ? 5 : 10)) => {
      const p = env.partsOnPin(cs, 'microSD')[0]
      // ESP32-CAM: a ranhura também se usa por SPI (CS 13, SCK 14, MISO 2, MOSI 15)
      if (!p && slot && cs === 13) return slot
      if (!p) {
        env.warnOnce('sdcs', i18n.m(`SD.begin(${cs}): nenhum módulo microSD com CS no pino ${cs}. begin() devolveu false.${slot ? ' Para a ranhura da ESP32-CAM use SD_MMC.begin().' : ''}`, `SD.begin(${cs}): no microSD module with CS on pin ${cs}. begin() returned false.${slot ? ' For the ESP32-CAM slot use SD_MMC.begin().' : ''}`))
        return null
      }
      if (!env.powered(p.id)) {
        env.warnOnce('sdpwr', i18n.m('SD: o módulo microSD não tem alimentação (VCC → 5V, GND → GND). begin() devolveu false.', 'SD: the microSD module has no power (VCC → 5V, GND → GND). begin() returned false.'))
        return null
      }
      const spi = hwSpi(env)
      const has = (pin, n) => env.pinsOf(p.id, pin).includes(n)
      if (!has('MOSI', spi.mosi) || !has('MISO', spi.miso) || !has('SCK', spi.sck)) {
        env.warnOnce('sdspi', i18n.m(`SD: o cartão não responde — MOSI → ${spi.mosi}, MISO → ${spi.miso}, SCK → ${spi.sck} (SPI por hardware). begin() devolveu false.`, `SD: the card does not respond — MOSI → ${spi.mosi}, MISO → ${spi.miso}, SCK → ${spi.sck} (hardware SPI). begin() returned false.`))
        return null
      }
      return p
    })
    const SD_MMC = volume('SD_MMC', () => {
      if (slot) return slot
      env.warnOnce('sdmmc', i18n.m('SD_MMC: esta placa não tem ranhura microSD — use a ESP32-CAM, ou SD.h com um módulo microSD. begin() devolveu false.', 'SD_MMC: this board has no microSD slot — use the ESP32-CAM, or SD.h with a microSD module. begin() returned false.'))
      return null
    }, 0.5)
    SD_MMC.setPins = () => true
    const out = { SD, SD_MMC, File }
    PER_ENV.set(env, out)
    return out
  }
}

const CARD = { CARD_NONE: 0, CARD_MMC: 1, CARD_SD: 2, CARD_SDHC: 3, CARD_UNKNOWN: 4 }
export default {
  header: 'SD.h',
  globals: { FILE_READ, FILE_WRITE, FILE_APPEND, O_READ: 0x01, O_WRITE: 0x02, O_CREAT: 0x10, O_APPEND: 0x04, ...CARD },
  env: (env) => ({ SD: make(env).SD }),
  classes: { File: (env) => make(env).File },
}
export const sdMmcLib = { header: 'SD_MMC.h', env: (env) => ({ SD_MMC: make(env).SD_MMC }) }
