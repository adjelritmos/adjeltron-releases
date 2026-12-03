// Temperatura do ambiente à volta dos sensores: o controlo de cada sensor de temperatura dá a
// temperatura da sala; os aquecedores e o ar condicionado aquecem/arrefecem o ar à volta deles e
// os sensores perto medem essa diferença (ΔT em inputs[id].heat, que as bibliotecas e as peças
// somam ao valor do controlo — ver tempOf). Assim um termóstato (DHT + relé + aquecedor) fecha o
// ciclo como no real: liga o aquecedor, a temperatura sobe, desliga.
//   aquecedor: ΔT no próprio sítio → até HEAT_MAX × potência relativa (live.g), τ = 20 s
//   ar condicionado: a sua temperatura de sala (live.temp, já com inércia) − cfg.sala
// Os efeitos caem com a distância: f(d) = 1 / (1 + (d / R)²), R = 35 cm (maquete à escala 1:12).
// Som: buzzers a apitar (ativo com tensão, passivo com tone()) dão ~85 dB a 10 cm e caem 6 dB por
// cada vez que a distância duplica; altifalantes: 84 dB a 1 m com 1 W (104 dB a 10 cm), mais
// 10·log10(potência). O nível nos sensores de som soma-se (em energia) ao do controlo.
import { DEFS } from '../../../../../shared/components.js'

export const TEMP_SENSORS = new Set(['dht11', 'dht22', 'ds18b20', 'bmp280', 'lm35', 'ntc'])
export const SOUND_SENSORS = new Set(['soundSensor', 'bigSoundSensor', 'smallSoundSensor', 'soundSensorFC04', 'electretMic', 'max4466', 'max9814', 'inmp441'])
const BUZZ_DB = 85 // dB a 10 cm
const BUZZ_HZ = 2300 // buzzer ativo
const SPK_DB = 104 // dB a 10 cm com 1 W
const HEAT_MAX = 12 // °C junto a um aquecedor à potência nominal, no estado estacionário
const TAU = 20 // s
const R = 35 // cm

// temperatura medida por um sensor: valor do controlo (sala) + ΔT do ambiente
export const tempOf = (input, dflt = 22) => (input?.value ?? dflt) + (input?.heat ?? 0)
// nível de som num sensor (dB): controlo (ruído da sala) + buzzers perto, somados em energia
export const soundOf = (input, dflt = 40) => {
  const a = input?.value ?? dflt
  const b = input?.sound
  return b == null || b < 0 ? a : 10 * Math.log10(10 ** (a / 10) + 10 ** (b / 10))
}

export function createAmbient(parts, { live, inputs, matrices, buzzers = [] }) {
  const heaters = parts.filter((p) => p.type === 'aquecedor')
  const acs = parts.filter((p) => p.type === 'arCondicionado')
  const passives = parts.filter((p) => p.type === 'buzzerPassive')
  const speakers = parts.filter((p) => DEFS[p.type]?.speaker)
  let sensors = parts.filter((p) => TEMP_SENSORS.has(p.type))
  if (!heaters.length && !acs.length) sensors = []
  const mics = buzzers.length || passives.length || speakers.length ? parts.filter((p) => SOUND_SENSORS.has(p.type)) : []
  if (!sensors.length && !mics.length) return null
  const room = new Map(heaters.map((h) => [h.id, 0])) // ΔT do ar junto a cada aquecedor (com inércia)
  const at = (id) => {
    const e = matrices().get(id)?.elements
    return e ? [e[12], e[13], e[14]] : null
  }
  const fall = (a, b) => (a && b ? 1 / (1 + (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / R) ** 2) : 0)
  return {
    // devolve true se algum ΔT mudou o suficiente para o circuito voltar a ser resolvido
    step(dt) {
      for (const h of heaters) {
        const g = Math.max(0, +live[h.id]?.g || 0)
        const v = room.get(h.id)
        room.set(h.id, v + (HEAT_MAX * g - v) * Math.min(1, dt / TAU))
      }
      let changed = false
      for (const p of sensors) {
        const sp = at(p.id)
        let d = 0
        for (const h of heaters) d += room.get(h.id) * fall(sp, at(h.id))
        for (const a of acs) {
          const L = live[a.id]
          if (L?.temp == null) continue
          d += (L.temp - +(a.config?.sala ?? 28)) * fall(sp, at(a.id))
        }
        d = Math.round(d * 100) / 100
        const inp = (inputs[p.id] ||= {})
        if (Math.abs((inp.heat ?? 0) - d) >= 0.01) {
          if (Math.abs((inp.heat ?? 0) - d) > 0.05) changed = true
          inp.heat = d
        }
      }
      // som dos buzzers e altifalantes: o mais perto/forte domina (soma em energia)
      for (const p of mics) {
        const sp = at(p.id)
        let e = 0
        let loud = 0 // a fonte mais forte dá a frequência (inputs[id].soundHz, microfone I2S)
        let hz = 0
        const add = (id, db10, f) => {
          const q = at(id)
          if (!sp || !q) return
          const d = Math.max(2, Math.hypot(sp[0] - q[0], sp[1] - q[1], sp[2] - q[2]))
          const k = 10 ** ((db10 - 20 * Math.log10(d / 10)) / 10)
          e += k
          if (k > loud) (loud = k), (hz = f)
        }
        for (const b of buzzers) if (b.on || b.hit) add(b.part.id, BUZZ_DB, BUZZ_HZ)
        for (const q of passives) if (+live[q.id]?.freq > 0) add(q.id, BUZZ_DB, +live[q.id].freq)
        for (const q of speakers) if (+live[q.id]?.freq > 0 && live[q.id].mw > 0) add(q.id, SPK_DB + 10 * Math.log10(live[q.id].mw / 1000), +live[q.id].freq)
        const db = e > 0 ? Math.round(10 * Math.log10(e) * 10) / 10 : -1
        const inp = (inputs[p.id] ||= {})
        inp.soundHz = hz
        if ((inp.sound ?? -1) !== db) {
          changed = true
          inp.sound = db
        }
      }
      return changed
    },
  }
}
