// Talkie.h (libs/Talkie.js): a voz LPC sai no pino da biblioteca (GPIO25/DAC no ESP32, pino 3 no
// Uno) e o altifalante ligado a ele — direto, por resistência ou por um amplificador — recebe os
// clips (live.pcm) que o browser toca. say() bloqueia durante a palavra; sayQ() põe na fila.
import { bench, part, wire, test, ok } from '../part-bench.js'

// palavra sintética (não é do vocabulário da biblioteca): N tramas sonoras + trama de fim.
// Os bits vão do menos significativo para o mais significativo de cada byte (como nas ROM da TI).
function word(frames = 20) {
  const bits = []
  const put = (v, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1)
  }
  for (let f = 0; f < frames; f++) {
    put(10, 4) // energia
    put(0, 1) // sem repetição
    put(30, 6) // tom
    for (const [v, n] of [[20, 5], [10, 5], [8, 4], [8, 4], [8, 4], [8, 4], [8, 4], [4, 3], [4, 3], [4, 3]]) put(v, n)
  }
  put(15, 4) // trama de fim
  const bytes = []
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0
    for (let j = 0; j < 8; j++) b |= (bits[i + j] || 0) << j
    bytes.push(b)
  }
  return `const uint8_t palavra[] PROGMEM = {${bytes.join(',')}};`
}
const W = word(20) // 20 tramas de 25 ms + 1 de fim ≈ 525 ms
const CODE = (body) => `#include <Talkie.h>\n${W}\nTalkie voice;\nvoid setup(){ Serial.begin(115200); ${body} }\nvoid loop(){}`

test('Talkie no ESP32: GPIO25 → PAM8302 → altifalante recebe a voz; say() bloqueia ~0,5 s', async () => {
  const G = 'esp.GND.1'
  const b = await bench({
    parts: [part('esp', 'esp32', { usb: true }), part('r', 'resistor', { ohms: 10000 }), part('a', 'pam8302'), part('sp', 'speaker3w')],
    wires: [wire('esp.GPIO25', 'r.1'), wire('r.2', 'a.SIGNAL'), wire('esp.VIN', 'a.VIN'), wire('a.GND', G), wire('a.VO+', 'sp.+'), wire('a.VO-', 'sp.-')],
    code: CODE('delay(100); unsigned long t = millis(); voice.say(palavra); Serial.println(millis() - t);'),
  })
  b.advance(0.35)
  const pcm = b.live.sp.pcm
  ok(pcm?.length === 1 && pcm[0].rate === 8000, `altifalante com 1 clip de voz a 8 kHz (${pcm?.length})`)
  ok(pcm?.[0].data.length >= 4000 && pcm[0].data.length <= 4400, `clip com ${pcm?.[0].data.length} amostras (~0,5 s)`)
  ok(pcm?.[0].data.some((v) => Math.abs(v) > 5), 'o clip tem som (não é silêncio)')
  ok(!b.live.sp.freq, `sem tom/zumbido enquanto fala (${b.live.sp.freq} Hz)`)
  ok(b.live.sp.vol > 0.05, `volume ${b.live.sp.vol}`)
  b.advance(1)
  ok(/^5[0-9]{2}\s*$/m.test(b.serial), `say() bloqueou ~525 ms: "${b.serial.trim()}"`)
  ok(!b.live.sp.pcm, 'depois de acabar o altifalante deixa de ter clips')
  ok(b.engine.pinState()[25].mode === 'INPUT', 'o GPIO25 volta a entrada no fim (como terminateHardware)')
})

test('Talkie no Uno: pino 3 → 220 Ω → altifalante; sayQ() enfileira sem bloquear', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), part('r', 'resistor', { ohms: 220 }), part('sp', 'speaker')],
    wires: [wire('uno.D3', 'r.1'), wire('r.2', 'sp.+'), wire('sp.-', 'uno.GND.1')],
    code: CODE('unsigned long t = millis(); voice.sayQ(palavra); voice.sayQ(palavra); Serial.println(millis() - t); Serial.println(voice.isTalking()); voice.wait(); Serial.println(millis() - t);'),
  })
  b.advance(0.2)
  const pcm = b.live.sp.pcm
  ok(pcm?.length === 2 && pcm[1].t0 >= pcm[0].t0 + pcm[0].dur - 1, `2 clips seguidos na fila (${pcm?.map((c) => Math.round(c.t0 / 1000)).join(', ')} ms)`)
  ok(!b.live.sp.freq, `sem o zumbido do PWM de 62,5 kHz (${b.live.sp.freq} Hz)`)
  b.advance(1.3)
  const [q, talking, all] = b.serial.trim().split(/\s+/).map(Number)
  ok(q < 5 && talking === 1, `sayQ() volta logo (${q} ms) e isTalking() = ${talking}`)
  ok(all >= 1000 && all <= 1100, `wait() espera pelas duas palavras: ${all} ms`)
})

test('Talkie: ficheiros Talkie.h/.cpp do utilizador são trocados pela versão do simulador', async () => {
  const lib = { name: 'Talkie', files: { 'Talkie.h': 'class Talkie { public: const uint8_t *volatile WordDataPointer; void say(const uint8_t *a); };', 'Talkie.cpp': 'ISR(TIMER1_COMPB_vect) { OCR2B = 0; }' } }
  const b = await bench({ parts: [part('uno', 'arduino')], wires: [], code: CODE('voice.say(palavra); Serial.println("ok");'), libs: [lib] })
  b.advance(0.8)
  ok(b.serial.trim() === 'ok', `compila e corre com a biblioteca original carregada: "${b.serial.trim()}"`)
})
