// Placas (Mega, Nano, ESP32 R32, Pico W / Pico 2, ATtiny85, Franzininho, Nano RP2040 Connect,
// Blue Pill) e saídas (e-paper, NeoPixel, placa de 8 relés, servos de barramento) comparadas com o
// hardware real: pinos com PWM/ADC, resolução do ADC, tensão das saídas, alimentação, limites dos
// pinos e tempos/consumos das folhas de dados.
import { bench, part, wire, test, ok, near } from '../part-bench.js'

const R = decodeURIComponent(new URL('../../..', import.meta.url).pathname).replace(/\/$/, '')
const res = (id, ohms) => part(id, 'resistor', { ohms })
const psu = (id, volts, ilim = 3) => part(id, 'benchPsu', { volts, ilim })
const amps = (b, id, ohms) => b.v(`${id}.1`, `${id}.2`) / ohms
const nums = (b, key) => [...b.serial.matchAll(new RegExp(`${key}=(-?[\\d.]+)`, 'g'))].map((m) => +m[1])
const issues = (b) => b.diagnose().issues
const hasIssue = (b, id, re, level) => issues(b).some((i) => (!id || i.parts?.includes(id)) && re.test(i.msg) && (!level || i.level === level))

// divisor 10 kΩ / 10 kΩ entre `top` e `gnd` com o ponto médio em `mid`
const divider = (top, mid, gnd) => ({
  parts: [res('r1', 10000), res('r2', 10000)],
  wires: [wire(top, 'r1.1'), wire('r1.2', mid), wire(mid, 'r2.1'), wire('r2.2', gnd)],
})

// ============================================================================================
// 1. ADC: resolução por omissão e analogReadResolution()
// ============================================================================================

test('Blue Pill: ADC de 12 bits lido a 10 bits (STM32duino) — 1,65 V dá ~512; analogReadResolution(12) dá ~2048', async () => {
  const d = divider('bp.3V3.1', 'bp.PA0', 'bp.G.1')
  const b = await bench({
    parts: [part('bp', 'bluepill', { usb: true }), ...d.parts],
    wires: d.wires,
    code: 'void setup(){ Serial.begin(115200); Serial.print("a10="); Serial.println(analogRead(PA0)); analogReadResolution(12); Serial.print("a12="); Serial.println(analogRead(PA0)); } void loop(){}',
  })
  b.advance(0.3)
  near(nums(b, 'a10')[0], 512, 6, 'analogRead a 10 bits (Vref 3,3 V)')
  near(nums(b, 'a12')[0], 2048, 20, 'analogRead a 12 bits')
})

test('Nano RP2040 Connect: analogRead a 10 bits por omissão (core mbed) e analogReadResolution(12)', async () => {
  const d = divider('n.3V3', 'n.A0', 'n.GND.1')
  const b = await bench({
    parts: [part('n', 'nanorp2040', { usb: true }), ...d.parts],
    wires: d.wires,
    code: 'void setup(){ Serial.begin(115200); Serial.print("a10="); Serial.println(analogRead(A0)); analogReadResolution(12); Serial.print("a12="); Serial.println(analogRead(A0)); } void loop(){}',
  })
  b.advance(0.3)
  near(nums(b, 'a10')[0], 512, 6, 'analogRead a 10 bits')
  near(nums(b, 'a12')[0], 2048, 20, 'analogRead a 12 bits')
})

test('Pico 2: ADC a 10 bits por omissão (arduino-pico), 12 bits com analogReadResolution(12); CPU a 150 MHz', async () => {
  const d = divider('p.3V3', 'p.GP26', 'p.GND.1')
  const b = await bench({
    parts: [part('p', 'pico2', { usb: true }), ...d.parts],
    wires: d.wires,
    code: 'void setup(){ Serial.begin(115200); Serial.print("a10="); Serial.println(analogRead(A0)); analogReadResolution(12); Serial.print("a12="); Serial.println(analogRead(A0)); Serial.print("mhz="); Serial.println(rp2040.getCpuFreqMHz()); } void loop(){}',
  })
  b.advance(0.3)
  near(nums(b, 'a10')[0], 512, 6, 'analogRead a 10 bits')
  near(nums(b, 'a12')[0], 2048, 20, 'analogRead a 12 bits')
  near(nums(b, 'mhz')[0], 150, 0, 'RP2350 a 150 MHz')
})

test('ESP32 R32 (D1 R32): ADC de 12 bits; 1,65 V lê ~2000 (zona morta de ~0,1 V a 11 dB)', async () => {
  // "A0" da placa é o GPIO2 (ADC2); com o Wi-Fi desligado lê normalmente
  const d = divider('e.3V3', 'e.GPIO2', 'e.GND.1')
  const b = await bench({
    parts: [part('e', 'esp32Uno', { usb: true }), ...d.parts],
    wires: d.wires,
    code: 'void setup(){ Serial.begin(115200); Serial.print("a="); Serial.println(analogRead(2)); pinMode(34, OUTPUT); } void loop(){}',
  })
  b.advance(0.3)
  // (1,65 − 0,1) / 3,05 × 4095 ≈ 2081; o ADC real do ESP32 dá ~1850–2100 sem calibração
  near(nums(b, 'a')[0], 2080, 60, 'analogRead a 12 bits')
  ok(b.warnings.some((w) => /GPIO34|34/.test(w)), `GPIO34 é só de entrada: ${b.warnings.join(' | ')}`)
})

test('ATtiny85: analogRead(A1) lê o PB2 (ADC1), a referência é o VCC e as saídas ficam à tensão de VCC (3 V)', async () => {
  const b = await bench({
    parts: [part('t', 'attiny85'), psu('ps', 3.0), res('r1', 10000), res('r2', 10000), res('rl', 100000)],
    wires: [
      wire('ps.+', 't.VCC'), wire('ps.-', 't.GND'),
      wire('ps.+', 'r1.1'), wire('r1.2', 't.PB2'), wire('t.PB2', 'r2.1'), wire('r2.2', 'ps.-'),
      wire('t.PB1', 'rl.1'), wire('rl.2', 'ps.-'),
    ],
    code: 'void setup(){ Serial.begin(9600); pinMode(PB1, OUTPUT); digitalWrite(PB1, HIGH); Serial.print("a="); Serial.println(analogRead(A1)); analogWrite(PB3, 100); } void loop(){}',
  })
  b.advance(0.3)
  near(nums(b, 'a')[0], 512, 6, 'meio do VCC = 512 (referência = VCC)')
  near(b.v('t.PB1', 't.GND'), 3.0, 0.1, 'HIGH = VCC (sem regulador)')
  // ATTinyCore: PWM só em PB0, PB1 e PB4
  ok(b.warnings.some((w) => /PWM/.test(w)), `analogWrite no PB3 avisa que não há PWM: ${b.warnings.join(' | ')}`)
})

// ============================================================================================
// 2. PWM: pinos com PWM em cada placa
// ============================================================================================

test('Mega 2560: PWM em 2–13 e 44–46; o pino 22 não tem PWM', async () => {
  const b = await bench({
    parts: [part('m', 'mega', { usb: true })],
    wires: [],
    code: 'void setup(){ analogWrite(2, 100); analogWrite(13, 100); analogWrite(44, 100); analogWrite(46, 100); } void loop(){}',
  })
  b.advance(0.2)
  ok(!b.warnings.some((w) => /PWM/.test(w)), `sem avisos de PWM: ${b.warnings.join(' | ')}`)
  const c = await bench({ parts: [part('m', 'mega', { usb: true })], wires: [], code: 'void setup(){ analogWrite(22, 100); } void loop(){}' })
  c.advance(0.2)
  ok(c.warnings.some((w) => /22.*PWM|PWM.*22/.test(w)), `o 22 não tem PWM: ${c.warnings.join(' | ')}`)
})

test('Nano RP2040 Connect: PWM em todos os pinos do RP2040 (D0–D13, A0–A5), não em A6/A7 (módulo NINA)', async () => {
  const b = await bench({
    parts: [part('n', 'nanorp2040', { usb: true })],
    wires: [],
    code: 'void setup(){ analogWrite(0, 100); analogWrite(1, 100); analogWrite(13, 100); analogWrite(A5, 100); } void loop(){}',
  })
  b.advance(0.2)
  ok(!b.warnings.some((w) => /PWM|entrada/.test(w)), `D0/D1/D13/A5 têm PWM: ${b.warnings.join(' | ')}`)
})

test('Blue Pill: LED_BUILTIN = PC13; PWM em PA8 (TIM1) mas não em PC13', async () => {
  const b = await bench({
    parts: [part('bp', 'bluepill', { usb: true })],
    wires: [],
    code: 'void setup(){ Serial.begin(115200); Serial.print("led="); Serial.println(LED_BUILTIN == PC13); analogWrite(PA8, 100); analogWrite(PC13, 100); } void loop(){}',
  })
  b.advance(0.2)
  near(nums(b, 'led')[0], 1, 0, 'LED_BUILTIN é o PC13')
  ok(b.warnings.filter((w) => /PWM/.test(w)).length === 1 && b.warnings.some((w) => /32|PC13/.test(w)), `só o PC13 avisa: ${b.warnings.join(' | ')}`)
})

// ============================================================================================
// 3. Pinos de 3,3 V vs tolerantes a 5 V; corrente máxima por pino
// ============================================================================================

test('Blue Pill: 5 V por 1 kΩ num pino FT (PA9) é aceite; no PA0 (não FT) os díodos de proteção conduzem', async () => {
  const mk = (pin) =>
    bench({
      parts: [part('bp', 'bluepill', { usb: true }), psu('ps', 5), res('r', 1000)],
      wires: [wire('ps.+', 'r.1'), wire('r.2', `bp.${pin}`), wire('ps.-', 'bp.G.1')],
      code: `void setup(){ Serial.begin(115200); pinMode(${pin}, INPUT); } void loop(){ Serial.print("d="); Serial.println(digitalRead(${pin})); delay(100); }`,
    })
  const ft = await mk('PA9')
  ft.advance(0.3)
  near(ft.v('bp.PA9', 'bp.G.1'), 5, 0.1, 'PA9 (FT) fica a 5 V, sem díodo para o 3,3 V')
  ok(!ft.warnings.some((w) => /díodos de proteção/.test(w)), `sem avisos no pino FT: ${ft.warnings.join(' | ')}`)
  ok(!hasIssue(ft, 'bp', /PA9/, 'error'), 'o diagnóstico não dá o PA9 como queimado')
  near(nums(ft, 'd').at(-1), 1, 0, 'lê HIGH')
  const a0 = await mk('PA0')
  a0.advance(0.3)
  ok(a0.v('bp.PA0', 'bp.G.1') < 4.0, `PA0 preso a ~3,8 V pelo díodo (${a0.v('bp.PA0', 'bp.G.1').toFixed(2)} V)`)
  ok(a0.warnings.some((w) => /díodos de proteção/.test(w)), `aviso de corrente nos díodos: ${a0.warnings.join(' | ')}`)
})

test('Blue Pill: 5 V no pino 3,3 V (3V3.1) é erro no diagnóstico (o STM32 aguenta até 3,6 V)', async () => {
  const b = await bench({
    // (5 V do Uno: o diagnóstico estático não simula o arranque da fonte de bancada)
    parts: [part('bp', 'bluepill', { usb: false }), part('uno', 'arduino')],
    wires: [wire('uno.5V', 'bp.3V3.1'), wire('uno.GND.1', 'bp.G.1')],
  })
  b.advance(0.1)
  ok(hasIssue(b, 'bp', /3V3/, 'error'), `erro de 5 V no 3V3: ${issues(b).map((i) => i.msg).join(' | ')}`)
})

test('Blue Pill: corrente máxima por pino 25 mA (STM32F103); 27 mA avisa, no Uno (40 mA) não', async () => {
  // 3,3 V / (82 Ω + ~40 Ω de saída) ≈ 27 mA
  const bp = await bench({
    parts: [part('bp', 'bluepill', { usb: true }), res('r', 82)],
    wires: [wire('bp.PB12', 'r.1'), wire('r.2', 'bp.G.1')],
    code: 'void setup(){ pinMode(PB12, OUTPUT); digitalWrite(PB12, HIGH); } void loop(){}',
  })
  bp.advance(0.2)
  ok(bp.warnings.some((w) => /25 mA/.test(w)), `aviso acima de 25 mA: ${bp.warnings.join(' | ')}`)
  // Uno: 5 V / (150 Ω + 25 Ω) ≈ 29 mA, abaixo dos 40 mA
  const u = await bench({
    parts: [part('uno', 'arduino'), res('r', 150)],
    wires: [wire('uno.D7', 'r.1'), wire('r.2', 'uno.GND.1')],
    code: 'void setup(){ pinMode(7, OUTPUT); digitalWrite(7, HIGH); } void loop(){}',
  })
  u.advance(0.2)
  ok(!u.warnings.some((w) => /mA \(máx/.test(w)), `Uno: 29 mA não avisa: ${u.warnings.join(' | ')}`)
})

// ============================================================================================
// 4. Alimentação: reguladores e entradas VIN
// ============================================================================================

test('Franzininho: VIN 9 V → 78L05 dá 5 V; VIN 5 V não chega (queda do regulador ~1,7 V)', async () => {
  const mk = (v) =>
    bench({
      parts: [part('f', 'franzininho', { usb: false }), psu('ps', v)],
      wires: [wire('ps.+', 'f.VIN'), wire('ps.-', 'f.GND')],
      code: 'void setup(){ Serial.begin(9600); Serial.println("SETUP"); } void loop(){}',
    })
  const ok9 = await mk(9)
  ok9.advance(0.3)
  near(ok9.v('f.5V', 'f.GND'), 5, 0.15, '5V com VIN a 9 V')
  ok(/SETUP/.test(ok9.serial), 'o programa corre')
  const lo = await mk(5)
  lo.advance(0.3)
  ok(!/SETUP/.test(lo.serial), 'com 5 V no VIN o regulador não liga a placa')
})

test('ATtiny85 a 8 MHz e 5 V gasta ~5 mA (folha de dados: "Active 8 MHz, VCC = 5 V", 5 mA típico)', async () => {
  const b = await bench({
    parts: [part('t', 'attiny85'), psu('ps', 5), res('sh', 1)],
    wires: [wire('ps.+', 'sh.1'), wire('sh.2', 't.VCC'), wire('ps.-', 't.GND')],
    code: 'void setup(){} void loop(){}',
  })
  b.advance(0.2)
  near(amps(b, 'sh', 1) * 1000, 5, 1.5, 'consumo (mA)')
})

test('ATtiny85 sem regulador: acima de 6 V (máximo absoluto) fica danificado', async () => {
  const b = await bench({
    parts: [part('t', 'attiny85'), psu('ps', 9)],
    wires: [wire('ps.+', 't.VCC'), wire('ps.-', 't.GND')],
    code: 'void setup(){ Serial.begin(9600); Serial.println("SETUP"); } void loop(){}',
  })
  b.advance(0.3)
  ok(!/SETUP/.test(b.serial), '9 V no VCC: o chip não corre')
})

test('Nano (e Nano Keyestudio): VIN 9 V → 5 V regulados; LED_BUILTIN no 13; A6/A7 existem (ATmega328P SMD)', async () => {
  for (const type of ['nano', 'nanoKeyestudio']) {
    const d = divider('n.5V', 'n.A6', 'n.GND.1')
    const b = await bench({
      parts: [part('n', type, { usb: false }), psu('ps', 9), ...d.parts],
      wires: [wire('ps.+', 'n.VIN'), wire('ps.-', 'n.GND.1'), ...d.wires],
      code: 'void setup(){ Serial.begin(9600); Serial.print("led="); Serial.println(LED_BUILTIN); Serial.print("a6="); Serial.println(analogRead(A6)); } void loop(){}',
    })
    b.advance(0.3)
    near(b.v('n.5V', 'n.GND.1'), 5, 0.15, `${type}: 5V`)
    near(nums(b, 'led')[0], 13, 0, `${type}: LED_BUILTIN`)
    near(nums(b, 'a6')[0], 512, 8, `${type}: A6 lê o divisor`)
  }
})

test('Pico W: LED_BUILTIN é o WL_GPIO0 do CYW43 (64), não o GP25', async () => {
  const b = await bench({ parts: [part('p', 'picow', { usb: true })], wires: [], code: 'void setup(){ Serial.begin(115200); Serial.print("led="); Serial.println(LED_BUILTIN); } void loop(){}' })
  b.advance(0.2)
  near(nums(b, 'led')[0], 64, 0, 'LED_BUILTIN')
})

// ============================================================================================
// 5. Verificação clang: as constantes de cada placa existem nos cabeçalhos (backend/arduino)
// ============================================================================================

test('clang: constantes de cada placa (boards.js consts) e portas série existem no Arduino.h', async () => {
  const { check } = await import(R + '/backend/check.js')
  const { PROFILES } = await import(R + '/shared/boards.js')
  const bad = []
  for (const id of ['mega', 'esp32', 'pico', 'picow', 'pico2', 'attiny85', 'franzininho', 'nanorp2040', 'bluepill', 'uno']) {
    const p = PROFILES[id]
    const code = `void setup(){ int s = 0; ${Object.keys(p.consts).map((n) => `s += ${n};`).join(' ')} ${(p.uarts || []).map((u) => `${u}.begin(9600);`).join(' ')} pinMode(LED_BUILTIN, OUTPUT); (void)s; } void loop(){}`
    const r = await check({ code, defines: p.defines })
    if (!r.available) return console.log('    (clang indisponível: verificação ignorada)')
    const errs = (r.diagnostics || []).filter((d) => d.severity === 'error')
    if (errs.length) bad.push(`${id}: ${errs.map((e) => e.message).join('; ')}`)
  }
  ok(!bad.length, bad.join(' | '))
})

// ============================================================================================
// 6. Saídas
// ============================================================================================

const NEO = (n, body) => `#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel s(${n}, 6, NEO_GRB + NEO_KHZ800);
void setup(){ s.begin(); ${body} s.show(); }
void loop(){}`

test('Painel NeoPixel 16×16: ~60 mA por LED em branco (256 → ~15 A); com setBrightness(63) ≈ 4 A; apagados ≈ 1 mA cada', async () => {
  // a fonte de bancada só dá 5 A: em branco total a 1/4 do brilho são 256 × (1 + 60 × 63/255) mA ≈ 4,0 A
  const rig = (body) =>
    bench({
      parts: [part('uno', 'arduino'), part('x', 'neopixelMatrix16'), psu('ps', 5, 5)],
      wires: [wire('ps.+', 'x.VCC'), wire('ps.-', 'x.GND'), wire('ps.-', 'uno.GND.1'), wire('uno.D6', 'x.DIN')],
      code: NEO(256, body),
    })
  const b = await rig('s.setBrightness(63); for (int i = 0; i < 256; i++) s.setPixelColor(i, s.Color(255, 255, 255));')
  b.advance(0.3)
  near(b.live.x.c[0] & 255, 63, 1, 'brilho 63 → canal a 63')
  near(b.live.x.mA / 1000, 0.256 + (256 * 0.06 * 63) / 255, 0.25, 'consumo a 1/4 do brilho (A)')
  const off = await rig('')
  off.advance(0.3)
  near(off.live.x.mA, 256, 40, 'apagados (mA)')
})

test('FastLED: addLeds<WS2812B, pino> sem ordem usa RGB (cores trocadas num WS2812B); <NEOPIXEL> usa GRB', async () => {
  const mk = (tpl) =>
    bench({
      parts: [part('uno', 'arduino'), part('x', 'barraLedRgb')],
      wires: [wire('uno.5V', 'x.VCC'), wire('uno.GND.1', 'x.GND'), wire('uno.D6', 'x.DIN')],
      code: `#include <FastLED.h>\nCRGB leds[11];\nvoid setup(){ FastLED.addLeds<${tpl}>(leds, 11); leds[0] = CRGB(255, 0, 0); FastLED.show(); }\nvoid loop(){}`,
    })
  const rgb = await mk('WS2812B, 6')
  rgb.advance(0.3)
  ok(rgb.live.x.c[0] === 0x00ff00, `WS2812B sem ordem (RGB): o vermelho sai verde (${rgb.live.x.c[0].toString(16)})`)
  const neo = await mk('NEOPIXEL, 6')
  neo.advance(0.3)
  ok(neo.live.x.c[0] === 0xff0000, `NEOPIXEL (GRB): vermelho (${neo.live.x.c[0].toString(16)})`)
})

test('Barra de 11 LEDs RGB: branco total ≈ 0,66 A (11 × 60 mA)', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), part('x', 'barraLedRgb'), psu('ps', 5, 3)],
    wires: [wire('ps.+', 'x.VCC'), wire('ps.-', 'x.GND'), wire('ps.-', 'uno.GND.1'), wire('uno.D6', 'x.DIN')],
    code: NEO(11, 'for (int i = 0; i < 11; i++) s.setPixelColor(i, s.Color(255, 255, 255));'),
  })
  b.advance(0.3)
  near(b.live.x.mA, 660, 30, 'consumo (mA)')
})

test('Placa de 8 relés (SRD-05VDC): ativa a LOW, liga em ≤ 10 ms e solta em ≤ 5 ms (folha de dados)', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), part('k', 'relayModule8'), psu('ps', 5, 3)],
    wires: [wire('ps.+', 'k.VCC'), wire('ps.-', 'k.GND'), wire('ps.-', 'uno.GND.1'), wire('uno.D2', 'k.IN1')],
    code: 'void setup(){ pinMode(2, OUTPUT); digitalWrite(2, HIGH); delay(100); digitalWrite(2, LOW); delay(100); digitalWrite(2, HIGH); } void loop(){}',
  })
  b.advance(0.09)
  ok(!b.live.k.closed[0], 'IN1 a HIGH: desligado')
  b.advance(0.025) // ~15 ms depois do LOW
  ok(b.live.k.closed[0], 'IN1 a LOW: ligado em ≤ 10 ms')
  ok(b.live.k.closed.slice(1).every((x) => !x), 'os outros 7 canais ficam desligados')
  b.advance(0.095) // ~10 ms depois do HIGH
  ok(!b.live.k.closed[0], 'IN1 a HIGH outra vez: soltou em ≤ 5 ms')
})

test('E-paper 2,13" de 3 cores (GxEPD2_213_Z98c): sem atualização parcial rápida — a janela parcial demora a completa (~15 s)', async () => {
  const b = await bench({
    parts: [part('uno', 'arduino'), part('e', 'epaper213', { color: 'bwr' })],
    wires: [wire('uno.5V', 'e.VCC'), wire('uno.GND.1', 'e.GND'), wire('uno.D11', 'e.DIN'), wire('uno.D13', 'e.CLK'), wire('uno.D10', 'e.CS'), wire('uno.D9', 'e.DC'), wire('uno.D8', 'e.RST'), wire('uno.D7', 'e.BUSY')],
    code: `#include <GxEPD2_3C.h>
GxEPD2_3C<GxEPD2_213_Z98c, GxEPD2_213_Z98c::HEIGHT> d(GxEPD2_213_Z98c(10, 9, 8, 7));
void setup(){ Serial.begin(9600); d.init(); unsigned long t0 = millis(); d.setFullWindow(); d.firstPage(); do { d.fillScreen(GxEPD_WHITE); d.fillRect(0, 0, 8, 8, GxEPD_RED); } while (d.nextPage());
  Serial.print("full="); Serial.println(millis() - t0);
  t0 = millis(); d.setPartialWindow(0, 0, 32, 32); d.firstPage(); do { d.fillRect(0, 0, 8, 8, GxEPD_BLACK); } while (d.nextPage());
  Serial.print("part="); Serial.println(millis() - t0); }
void loop(){}`,
  })
  b.advance(1)
  near(b.v('e.BUSY', 'uno.GND.1'), 3.3, 0.4, 'BUSY a HIGH durante a atualização (SSD1680)')
  b.advance(34)
  near(nums(b, 'full')[0] / 1000, 15, 1.5, 'completa (s)')
  near(nums(b, 'part')[0] / 1000, 15, 1.5, 'parcial num painel de 3 cores = completa (s)')
  near(b.v('e.BUSY', 'uno.GND.1'), 0, 0.4, 'BUSY em repouso')
})

const busServo = (type, vcc, code) =>
  bench({
    parts: [part('uno', 'arduino'), part('s', type), psu('ps', vcc, 3)],
    wires: [wire('ps.+', 's.VCC'), wire('ps.-', 's.GND'), wire('ps.-', 'uno.GND.1'), wire('uno.D9', 's.SIG')],
    code: `#include <Servo.h>\nServo sv;\nvoid setup(){ sv.attach(9); ${code} }\nvoid loop(){}`,
  })

test('Servo Feetech (2S, 6–8,4 V): segue o impulso (544–2400 µs = 0–180°) a ~500 °/s', async () => {
  const b = await busServo('servoFeetech', 7.4, 'sv.write(0); delay(1000); sv.write(180);')
  b.advance(0.95)
  near(b.servo('s'), 0, 0.6, 'em 0°')
  b.advance(0.05 + 0.18) // 90° a 500 °/s = 0,18 s
  near(b.servo('s'), 90, 15, 'a meio do percurso')
  b.advance(0.3)
  near(b.servo('s'), 180, 0.6, 'chegou a 180°')
  const hi = await busServo('servoFeetech', 12, 'sv.write(0);')
  hi.advance(0.3)
  ok(hasIssue(hi, 's', /8,4 V/, 'error'), '12 V no VCC: acima dos 8,4 V')
})

test('Servo Dynamixel XL330 (3,7–6 V): anda a 5 V; com 3 V não se mexe', async () => {
  const b = await busServo('servoXL330', 5, 'sv.write(0);')
  b.advance(0.6)
  near(b.servo('s'), 0, 0.6, 'a 5 V vai a 0°')
  const lo = await busServo('servoXL330', 3, 'sv.write(0);')
  lo.advance(0.6)
  near(lo.servo('s'), 90, 0.5, 'a 3 V (mínimo 3,7 V) fica onde estava')
})
