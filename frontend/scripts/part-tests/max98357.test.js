// Amplificador I2S MAX98357A (sim/parts/max98357.js) com o envio do ESP_I2S.h (libs/ESP_I2S.js):
// as amostras escritas no I2S chegam ao altifalante do borne em clips; SD escolhe o canal ou
// desliga, GAIN muda o nível; o write() bloqueia ao ritmo da taxa de amostragem (buffer de DMA).
import { bench, part, wire, test, ok, near } from '../part-bench.js'

const G = 'esp.GND.1'
const rig = ({ code, extra = [], wires = [], bclk = 'esp.GPIO26', lrc = 'esp.GPIO25', parts = [] }) =>
  bench({
    parts: [part('esp', 'esp32', { usb: true }), part('a', 'max98357'), part('sp', 'speaker3w'), ...parts],
    wires: [wire(bclk, 'a.BCLK'), wire(lrc, 'a.LRC'), wire('esp.GPIO22', 'a.DIN'), wire('esp.VIN', 'a.VIN'), wire('a.GND', G), wire('a.SPK+', 'sp.+'), wire('a.SPK-', 'sp.-'), ...wires],
    code,
  })

// seno de 440 Hz a 16 kHz, 16 bits; mono ou estéreo (esquerdo com som, direito em silêncio)
const SINE = (stereo = false, amp = 12000) => `#include <ESP_I2S.h>
I2SClass i2s;
const int RATE = 16000;
int16_t buf[${stereo ? 512 : 256}];
long frames = 0;
void setup() {
  Serial.begin(115200);
  i2s.setPins(26, 25, 22);
  if (!i2s.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT, ${stereo ? 'I2S_SLOT_MODE_STEREO' : 'I2S_SLOT_MODE_MONO'})) Serial.println("falhou");
}
void loop() {
  for (int i = 0; i < 256; i++) {
    int16_t v = (int16_t)(${amp} * sin(2 * PI * 440.0 * (frames + i) / RATE));
    ${stereo ? 'buf[2 * i] = v; buf[2 * i + 1] = 0;' : 'buf[i] = v;'}
  }
  frames += 256;
  i2s.write((uint8_t *)buf, sizeof(buf));
  if (frames % 16000 < 256) Serial.println(frames);
}`

test('ESP32 → MAX98357A → altifalante: o seno escrito no I2S toca; write() ao ritmo de 16 kHz', async () => {
  const b = await rig({ code: SINE() })
  b.advance(1.5)
  const pcm = b.live.sp.pcm
  ok(pcm?.length >= 1 && pcm[0].rate === 16000, `altifalante com clips a 16 kHz (${pcm?.length}, ${pcm?.[0]?.rate} Hz)`)
  ok(!pcm[0].L, 'só o canal tocado vai para o browser (sem L/R no clip)')
  // 440 Hz num clip: passagens por zero ≈ 2 × 440 × duração
  const d = pcm[0].data
  let zc = 0
  for (let i = 1; i < d.length; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) zc++
  near(zc / 2 / (d.length / 16000), 440, 30, 'frequência do clip')
  ok(b.live.a.sel === 'M' && b.live.a.gain === 9, `SD solto = (L+R)/2, GAIN solto = 9 dB (${b.live.a.sel}, ${b.live.a.gain})`)
  ok(b.live.a.out > 0.5, `saída ${b.live.a.out} V eficazes`)
  ok(b.live.sp.vol > 0.1, `volume ${b.live.sp.vol}`)
  // o programa fica ao ritmo do áudio: ~16000 tramas por segundo (+ o buffer de DMA)
  const n = b.serial.trim().split(/\s+/).map(Number).filter(Boolean)
  ok(n.length >= 1 && n.length <= 2, `contagem a cada segundo de áudio: ${n.join(', ')}`)
})

test('MAX98357A: SD ao GND desliga; GAIN ao GND (12 dB) dá mais saída que solto (9 dB)', async () => {
  const off = await rig({ code: SINE(), wires: [wire('a.SD', G)] })
  off.advance(1)
  ok(!off.live.a.out && off.live.a.sel === 'off', `desligado (${off.live.a.sel}, ${off.live.a.out} V)`)
  ok(!(off.live.sp.vol > 0.02), `altifalante calado (${off.live.sp.vol})`)
  const a = await rig({ code: SINE(true, 6000) })
  const g = await rig({ code: SINE(true, 6000), wires: [wire('a.GAIN', G)] })
  a.advance(1)
  g.advance(1)
  ok(g.live.a.gain === 12, `GAIN ao GND = ${g.live.a.gain} dB`)
  near(g.live.a.out / a.live.a.out, 10 ** (3 / 20), 0.15, `+3 dB (${a.live.a.out} → ${g.live.a.out} V)`)
})

test('MAX98357A estéreo: SD ao Vin toca só o esquerdo; 680 kΩ ao Vin (~1 V) escolhe o direito, que está em silêncio', async () => {
  const L = await rig({ code: SINE(true), wires: [wire('a.SD', 'esp.VIN')] })
  L.advance(1)
  ok(L.live.a.sel === 'L' && L.live.a.out > 0.5, `canal esquerdo (${L.live.a.sel}, ${L.live.a.out} V)`)
  ok(L.live.sp.pcm?.[0]?.data.some((v) => Math.abs(v) > 40), 'o altifalante recebe o seno do esquerdo')
  // ~1 V no SD: 680 kΩ do SD ao Vin (em paralelo com o 1 MΩ da placa, contra os 100 kΩ do chip) → direito
  const R = await rig({ code: SINE(true), parts: [part('r', 'resistor', { ohms: 680000 })], wires: [wire('a.SD', 'r.1'), wire('r.2', 'esp.VIN')] })
  R.advance(1)
  ok(R.live.a.sel === 'R', `SD a ${R.v('a.SD', 'a.GND').toFixed(2)} V → ${R.live.a.sel}`)
  ok(!(R.live.a.out > 0.05), `direito em silêncio → sem saída (${R.live.a.out} V)`)
})

test('MAX98357A: BCLK e LRC trocados avisam e não tocam', async () => {
  const b = await rig({ code: SINE(), bclk: 'esp.GPIO25', lrc: 'esp.GPIO26' })
  b.advance(1)
  ok(b.warnings.some((w) => /BCLK e LRC trocados/.test(w)), `aviso dos relógios trocados (${b.warnings.join(' | ')})`)
  ok(!b.live.a.out, `sem saída (${b.live.a.out})`)
})

test('I2S.playWAV: lê o cabeçalho (8 kHz, 16 bits, mono) e toca os dados no altifalante', async () => {
  const rate = 8000
  const n = 4000 // 0,5 s
  const bytes = []
  const s = (str) => [...str].forEach((c) => bytes.push(c.charCodeAt(0)))
  const u32 = (v) => bytes.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255)
  const u16 = (v) => bytes.push(v & 255, (v >> 8) & 255)
  s('RIFF'), u32(36 + n * 2), s('WAVE'), s('fmt '), u32(16), u16(1), u16(1), u32(rate), u32(rate * 2), u16(2), u16(16), s('data'), u32(n * 2)
  for (let i = 0; i < n; i++) u16(Math.round(10000 * Math.sin((2 * Math.PI * 500 * i) / rate)) & 0xffff)
  const b = await rig({
    code: `#include <ESP_I2S.h>
I2SClass i2s;
const uint8_t wav[] = {${bytes.join(',')}};
void setup() { Serial.begin(115200); i2s.setPins(26, 25, 22); i2s.begin(I2S_MODE_STD, 8000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO);
  unsigned long t = millis(); i2s.playWAV((uint8_t *)wav, sizeof(wav)); Serial.println(millis() - t); }
void loop() {}`,
  })
  b.advance(0.3)
  const pcm = b.live.sp.pcm
  ok(pcm?.length >= 1 && pcm[0].rate === 8000, `clips a 8 kHz (${pcm?.length}, ${pcm?.[0]?.rate})`)
  ok(b.live.a.out > 0.3, `a tocar (${b.live.a.out} V)`)
  b.advance(1)
  const ms = Number(b.serial.trim().split(/\s+/).pop())
  near(ms, 470, 40, 'playWAV() bloqueia até restar só o buffer de DMA (500 − 30 ms)')
})
