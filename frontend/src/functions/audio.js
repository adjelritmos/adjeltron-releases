// Som do buzzer ativo (~2,3 kHz) via WebAudio
let ctx = null
let osc = null
let gain = null
export function buzzerSound(on) {
  if (!on && !osc) return
  try {
    audioCtx()
    if (on && !osc) {
      osc = ctx.createOscillator()
      gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = 2300
      gain.gain.value = 0.04
      osc.connect(gain).connect(ctx.destination)
      osc.start()
    } else if (!on && osc) {
      osc.stop()
      osc.disconnect()
      osc = null
    }
  } catch {
    /* áudio indisponível */
  }
}

// ---------- vozes de tom (buzzer passivo e afins) ----------
// toneVoice(id, freq): mantém um oscilador por peça a tocar `freq` Hz (0 = calar).
// Tem de ser chamado com regularidade (a cada frame/fotografia): uma voz que não
// é atualizada há mais de 350 ms cala-se sozinha (simulação parada ou em pausa).
const voices = new Map()
let watchdog = null
// O navegador cria o áudio "suspenso" quando não nasce de um clique/tecla (o som do buzzer
// liga-se a partir das mensagens da simulação): retoma-se aqui e no primeiro gesto do
// utilizador, senão o buzzer ficava mudo.
function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)()
  if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {})
  return ctx
}
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (ctx && ctx.state !== 'suspended') return
    try {
      audioCtx()
    } catch {
      /* áudio indisponível */
    }
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { capture: true, passive: true })
}
function stopVoice(id) {
  const v = voices.get(id)
  if (!v) return
  try {
    v.gain.gain.setTargetAtTime(0, v.ac.currentTime, 0.01)
    v.osc.stop(v.ac.currentTime + 0.05)
  } catch {
    /* já parado */
  }
  voices.delete(id)
}
// opts: { vol: 0–1 (potência relativa), kind: 'speaker' } — o altifalante (cone de papel) soa
// mais cheio e mais alto do que o piezo: onda quadrada filtrada (passa-baixo ~3 kHz)
export function toneVoice(id, freq, opts = {}) {
  const now = performance.now()
  if (!(freq > 0)) return stopVoice(id)
  const spk = opts.kind === 'speaker'
  const level = spk ? 0.02 + 0.1 * Math.min(1, Math.max(0, opts.vol ?? 0.3)) : 0.03
  try {
    let v = voices.get(id)
    if (!v) {
      const ac = audioCtx()
      const osc = ac.createOscillator()
      const g = ac.createGain()
      osc.type = 'square'
      osc.frequency.value = freq
      g.gain.value = level
      if (spk) {
        const lp = ac.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 3200
        osc.connect(lp).connect(g).connect(ac.destination)
      } else osc.connect(g).connect(ac.destination)
      osc.start()
      v = { ac, osc, gain: g }
      voices.set(id, v)
    }
    if (spk && Math.abs(v.gain.gain.value - level) > 0.004) v.gain.gain.setTargetAtTime(level, v.ac.currentTime, 0.02)
    if (Math.abs(v.osc.frequency.value - freq) > 0.5) v.osc.frequency.setTargetAtTime(freq, v.ac.currentTime, 0.005)
    v.last = now
    if (!watchdog) {
      watchdog = setInterval(() => {
        const t = performance.now()
        for (const [k, x] of voices) if (t - x.last > 350) stopVoice(k)
        if (!voices.size) {
          clearInterval(watchdog)
          watchdog = null
        }
      }, 150)
    }
  } catch {
    /* áudio indisponível */
  }
}

// ---------- campainha ding-dong ----------
// chime(freq): uma pancada numa lâmina metálica (fundamental + harmónico, decaimento ~1,2 s)
export function chime(freq) {
  try {
    const ac = audioCtx()
    const t = ac.currentTime
    for (const [f, a] of [[freq, 0.12], [freq * 2.76, 0.03]]) {
      const osc = ac.createOscillator()
      const g = ac.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(a, t + 0.005)
      g.gain.exponentialRampToValueAtTime(0.0005, t + 1.2)
      osc.connect(g).connect(ac.destination)
      osc.start(t)
      osc.stop(t + 1.25)
    }
  } catch {
    /* áudio indisponível */
  }
}

// ---------- voz (clips PCM: libs/Talkie.js) ----------
// pcmVoice(id, clips, { vol }): toca uma vez cada clip novo da lista (por `seq`), logo a seguir
// aos anteriores da mesma peça; um clip que ainda não começou e sai da lista (stop() da Talkie)
// já não toca. Chamar a cada frame (como toneVoice): sem chamadas há 350 ms (simulação parada ou
// em pausa) a voz cala-se.
const pcmVoices = new Map()
let pcmWatch = null
function stopPcm(id) {
  const v = pcmVoices.get(id)
  if (!v) return
  for (const p of v.playing.values()) {
    try {
      p.src.stop()
    } catch {
      /* já parado */
    }
  }
  pcmVoices.delete(id)
}
export function pcmVoice(id, clips, opts = {}) {
  const list = Array.isArray(clips) ? clips : []
  let v = pcmVoices.get(id)
  if (!list.length && !v) return
  try {
    const ac = audioCtx()
    if (!v) pcmVoices.set(id, (v = { playing: new Map(), done: new Set(), tail: 0 }))
    v.last = performance.now()
    const seqs = new Set(list.map((c) => c.seq))
    for (const [seq, p] of v.playing) {
      if (seqs.has(seq) || p.at <= ac.currentTime) continue
      try {
        p.src.stop()
      } catch {
        /* já parado */
      }
      v.playing.delete(seq)
      if (v.tail > p.at) v.tail = p.at
    }
    const gainV = 0.8 + 2 * Math.min(1, Math.max(0, opts.vol ?? 0.3))
    for (const c of list) {
      if (v.done.has(c.seq)) continue
      v.done.add(c.seq)
      // Int8Array (postMessage) ou objeto { 0: …, 1: … } (JSON pela rede)
      const d = c.data && typeof c.data.length === 'number' ? c.data : Object.values(c.data || {})
      if (!d.length) continue
      const buf = ac.createBuffer(1, d.length, Math.max(8000, c.rate || 8000))
      const ch = buf.getChannelData(0)
      for (let i = 0; i < d.length; i++) ch[i] = d[i] / 128
      const src = ac.createBufferSource()
      src.buffer = buf
      // cone de papel: passa-baixo ~3,4 kHz (tira o serrilhado dos 8 kHz); I2S a 16 kHz: até ~7 kHz
      const lp = ac.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = (c.rate || 8000) > 8000 ? Math.min(7000, c.rate * 0.45) : 3400
      const g = ac.createGain()
      g.gain.value = gainV
      src.connect(lp).connect(g).connect(ac.destination)
      const at = Math.max(ac.currentTime + 0.02, v.tail)
      src.start(at)
      v.tail = at + buf.duration
      const seq = c.seq
      v.playing.set(seq, { src, at })
      src.onended = () => v.playing.delete(seq)
    }
    if (v.done.size > 500) v.done = new Set([...v.done].slice(-100))
    if (!pcmWatch) {
      pcmWatch = setInterval(() => {
        const t = performance.now()
        for (const [k, x] of pcmVoices) if (t - x.last > 350) stopPcm(k)
        if (!pcmVoices.size) {
          clearInterval(pcmWatch)
          pcmWatch = null
        }
      }, 150)
    }
  } catch {
    /* áudio indisponível */
  }
}
