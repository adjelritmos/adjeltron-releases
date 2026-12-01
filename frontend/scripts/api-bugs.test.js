// Regressão dos bugs da API Arduino / Serial / temporização / pinos (bug board de novembro 2026).
// Correr (em frontend/): bun scripts/api-bugs.test.js
import { bench, part, wire, test, ok, near, run } from './part-bench.js'

const sk = (body, extra = '') => `${extra}\nvoid setup(){ Serial.begin(115200);\n${body}\n}\nvoid loop(){}`
const lines = (b) => b.serial.replace(/^\s*\n/, '').trimEnd().split(/\r?\n/)
const uno = (body, opts = {}) => bench({ parts: [part('uno', 'arduino'), ...(opts.parts || [])], wires: opts.wires || [], code: sk(body, opts.extra) })
const esp = (body, opts = {}) => bench({ parts: [part('mcu', 'esp32'), ...(opts.parts || [])], wires: opts.wires || [], code: sk(body, opts.extra) })
const pico = (body) => bench({ parts: [part('mcu', 'pico')], wires: [], code: sk(body) })
const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`)

test('#12 bitSet/bitClear/bitWrite/bitToggle/bit/highByte/lowByte/word/makeWord', async () => {
  const b = (await uno(`byte v = 0; bitSet(v, 1); Serial.println(v);
    bitSet(v, 3); bitClear(v, 1); Serial.println(v); bitWrite(v, 0, 1); Serial.println(v); bitToggle(v, 3); Serial.println(v);
    Serial.println(bit(4)); Serial.println(highByte(0x1234)); Serial.println(lowByte(0x1234)); Serial.println(word(0x12, 0x34)); Serial.println(makeWord(1, 2));
    unsigned long m = 0; bitSet(m, 31); Serial.println(m); Serial.println(bitRead(m, 31));
    int a[2] = {0, 0}; bitSet(a[1], 2); Serial.println(a[1]); Serial.println("bitSet(x, 1)");`)).advance(0.3)
  eq(lines(b), ['2', '8', '9', '1', '16', '18', '52', '4660', '258', '2147483648', '1', '4', 'bitSet(x, 1)'], 'macros de bits')
})

test('#12 bitSet num registo PORTB acende o D13', async () => {
  const b = (await uno('pinMode(13, OUTPUT); bitSet(PORTB, 5); Serial.println(digitalRead(13)); bitClear(PORTB, 5); Serial.println(digitalRead(13));')).advance(0.2)
  eq(lines(b), ['1', '0'], 'PORTB')
})

test('#10 HEX/BIN/OCT de negativos (AVR 16 bits, ESP32 32 bits)', async () => {
  const b = (await uno('Serial.println(-1, HEX); Serial.println(-2, BIN); Serial.println(-100000, HEX); Serial.println(8, OCT);')).advance(0.2)
  eq(lines(b), ['FFFF', '1111111111111110', 'FFFE7960', '10'], 'Uno')
  const e = (await esp('Serial.println(-1, HEX);')).advance(0.2)
  eq(lines(e), ['FFFFFFFF'], 'ESP32')
})

test('#30 println(float, 10) com 10 casas (AVR em float de 32 bits)', async () => {
  const b = (await uno('Serial.println(1.0/3, 10); Serial.println(2.675, 2); Serial.println(1.5);')).advance(0.2)
  eq(lines(b), ['0.3333333492', '2.68', '1.50'], 'Uno')
  const e = (await esp('Serial.println(1.0/3, 10);')).advance(0.2)
  eq(lines(e), ['0.3333333333'], 'ESP32 (double)')
})

test('#46 String("").toFloat() imprime 0.00', async () => {
  const b = (await uno('Serial.println(String("").toFloat());')).advance(0.2)
  eq(lines(b), ['0.00'], 'toFloat')
})

test('#17 sprintf("%5.2f"): ESP32/Pico formata, AVR dá "?" com aviso', async () => {
  const code = 'char s[24]; sprintf(s, "%5.2f|%d|%5lu", 3.14159, 42, 7UL); Serial.println(s);'
  eq(lines((await esp(code)).advance(0.2)), [' 3.14|42|    7'], 'ESP32')
  eq(lines((await pico(code)).advance(0.2)), [' 3.14|42|    7'], 'Pico')
  const u = (await uno(code)).advance(0.2)
  eq(lines(u), ['    ?|42|    7'], 'Uno')
  ok(u.warnings.some((w) => /dtostrf/.test(w)), 'aviso do %f no AVR')
})

test('#31 random(10, 5) = 10; random(0) = 0; map com intervalo nulo avisa', async () => {
  const b = (await uno('Serial.println(random(10, 5)); Serial.println(random(0)); Serial.println(map(5, 0, 0, 0, 10)); Serial.println(map(3, 0, 10, 10, 0));')).advance(0.2)
  eq(lines(b), ['10', '0', '-1', '7'], 'random/map')
  ok(b.warnings.some((w) => /map\(/.test(w)), 'aviso do map')
})

test('#44 delay(-1) não volta logo (unsigned long) e avisa', async () => {
  const b = (await uno('Serial.println("a"); delay(-1); Serial.println("b");')).advance(0.5)
  eq(lines(b), ['a'], 'parado no delay')
  ok(b.warnings.some((w) => /delay\(-1\)/.test(w)), 'aviso')
})

test('#23 analogReference(INTERNAL) usa 1,1 V', async () => {
  // 0,55 V no A0: divisor 8,1 kΩ / 1 kΩ dos 5 V
  const b = (await uno('analogReference(INTERNAL); delay(5); Serial.println(analogRead(A0)); analogReference(DEFAULT); Serial.println(analogRead(A0));', {
    parts: [part('r1', 'resistor', { ohms: 8100 }), part('r2', 'resistor', { ohms: 1000 })],
    wires: [wire('uno.5V', 'r1.1'), wire('r1.2', 'uno.A0'), wire('uno.A0', 'r2.1'), wire('r2.2', 'uno.GND.1')],
  })).advance(0.2)
  const [a, d] = lines(b).map(Number)
  near(a, 512, 20, 'INTERNAL')
  near(d, 113, 6, 'DEFAULT')
})

test('#26 Serial.setTimeout/availableForWrite, APIs do ESP32 e da Pico', async () => {
  const b = (await uno('Serial.setTimeout(200); Serial.println(Serial.getTimeout()); Serial.println(Serial.availableForWrite() > 0);')).advance(0.2)
  eq(lines(b), ['200', '1'], 'Serial')
  const e = (await esp('float t = temperatureRead(); Serial.println(t > 20 && t < 90); analogSetAttenuation(ADC_11db); Serial.println(esp_random() >= 0);')).advance(0.2)
  eq(lines(e), ['1', '1'], 'ESP32')
  const p = (await pico('float t = rp2040.getCPUTemperature(); Serial.println(t > 10 && t < 60);')).advance(0.2)
  eq(lines(p), ['1'], 'Pico')
})

test('#42 analogWrite fora de 0–255 no AVR: só os 8 bits de baixo', async () => {
  const b = await uno('analogWrite(5, 300);')
  b.advance(0.05)
  const p = b.engine.pins?.[5] ?? null
  if (p) near(p.duty, 44 / 255, 0.01, 'duty 300 → 44')
  const c = await uno('analogWrite(5, -1);')
  c.advance(0.05)
  const q = c.engine.pins?.[5] ?? null
  if (q) ok(q.out === 1 && !q.pwm, '-1 → 255 (sempre HIGH)')
  ok(b.warnings.some((w) => /8 bits/.test(w)), 'aviso')
})

test('#22 pulseIn e digitalRead veem PWM e tone() noutro pino', async () => {
  const b = (await uno(`pinMode(2, INPUT); pinMode(7, INPUT); analogWrite(3, 64);
    Serial.println(pulseIn(2, HIGH)); int h = 0; for (int i = 0; i < 1000; i++) { if (digitalRead(2)) h++; delayMicroseconds(37); } Serial.println(h);
    tone(8, 1000); Serial.println(pulseIn(7, HIGH)); Serial.println(pulseIn(7, LOW));`, { wires: [wire('uno.D3', 'uno.D2'), wire('uno.D8', 'uno.D7')] })).advance(0.5)
  const [hi, h, t1, t0] = lines(b).map(Number)
  near(hi, 512, 15, 'PWM HIGH')
  near(h, 250, 40, 'amostras HIGH')
  near(t1, 500, 5, 'tone HIGH')
  near(t0, 500, 5, 'tone LOW')
})

test('#28 Serial RX chega ao ritmo do baud', async () => {
  const b = await bench({ parts: [part('uno', 'arduino')], wires: [], code: 'void setup(){ Serial.begin(9600); }\nvoid loop(){ if (Serial.available() > 0) { Serial.println(Serial.available()); String s = Serial.readStringUntil(\'\\n\'); Serial.println(s); } }' })
  b.advance(0.05)
  b.engine.serialInput('-12 3.5x hello\n')
  b.advance(0.2)
  eq(lines(b), ['1', '-12 3.5x hello'], 'um byte de cada vez')
})

test('#29 EEPROM fora do limite dá a volta no AVR', async () => {
  const b = (await uno('EEPROM.write(2000, 5); Serial.println(EEPROM.read(2000)); Serial.println(EEPROM.read(976));', { extra: '#include <EEPROM.h>' })).advance(0.2)
  eq(lines(b), ['5', '5'], 'wrap')
})

test('#32 delay() dentro de uma ISR avisa', async () => {
  const b = (await uno('pinMode(2, INPUT_PULLUP); pinMode(3, OUTPUT); attachInterrupt(digitalPinToInterrupt(2), isr, FALLING); digitalWrite(3, HIGH); delay(5); digitalWrite(3, LOW); delay(5);', {
    extra: 'volatile int n = 0;\nvoid isr(){ delay(100); n++; }',
    wires: [wire('uno.D3', 'uno.D2')],
  })).advance(0.3)
  ok(b.warnings.some((w) => /ISR/.test(w)), 'aviso')
})

test('#27 GPIO34 do ESP32: digitalWrite não tem efeito nem pull-up', async () => {
  const b = (await esp('pinMode(34, OUTPUT); digitalWrite(34, HIGH); Serial.println("ok");')).advance(0.2)
  ok(!b.warnings.some((w) => /pull-up interno \(fraco\)|internal pull-up/.test(w)), 'sem o aviso contraditório do pull-up')
  ok(b.warnings.some((w) => /só de entrada|input-only/.test(w)), 'aviso de só entrada')
  ok(b.engine.pins?.[34] == null || b.engine.pins[34].mode === 'INPUT', 'modo INPUT')
})

test('#21 Uno sem A6/A7 (o Nano tem)', async () => {
  const { boardProfile } = await import('../../shared/components.js')
  ok(!boardProfile('arduino').pins.includes('A6') && !boardProfile('arduino').pins.includes('A7'), 'Uno sem A6/A7')
  ok(boardProfile('nano').pins.includes('A6'), 'Nano com A6')
  const b = (await uno('Serial.println(analogRead(A6) >= 0);')).advance(0.2)
  ok(b.warnings.some((w) => /A6/.test(w)), 'aviso no analogRead(A6) do Uno')
})

test('#9 pinMode(INPUT) depois de OUTPUT HIGH desliga o pull-up (como o pinMode do core)', async () => {
  const b = (await uno('pinMode(5, OUTPUT); digitalWrite(5, HIGH); pinMode(5, INPUT); Serial.println("x"); DDRD &= ~(1 << 4); pinMode(4, OUTPUT); digitalWrite(4, HIGH); DDRD &= ~(1 << 4); Serial.println(digitalRead(4));')).advance(0.2)
  eq(lines(b), ['x', '1'], 'pull-up mantido só ao mudar o DDR diretamente')
})

const bad = await run()
process.exit(bad ? 1 : 0)
