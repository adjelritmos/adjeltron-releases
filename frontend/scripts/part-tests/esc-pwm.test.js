// ESC comandado por PWM lento (analogWrite / ledcWrite a 50 Hz, sem Servo.h): o ESC lê a largura
// do impulso = duty × período. No Pico (arduino-pico) analogWriteFreq() não desce abaixo de 100 Hz,
// por isso um duty calculado para 20 ms dá metade da largura (1000 µs → 500 µs) e o motor não arranca.
import { bench, part, wire, test, ok, near } from '../part-bench.js'

const rig = (board, sig, gnd, code) =>
  bench({
    parts: [part('mcu', board, { usb: true }), part('bat', 'lipo3s'), part('esc', 'esc'), part('m', 'brushless')],
    wires: [wire('bat.+', 'esc.B+'), wire('bat.-', 'esc.B-'), wire('esc.GND', gnd), wire(sig, 'esc.SIG'), ...['A', 'B', 'C'].map((p) => wire(`esc.${p}`, `m.${p}`))],
    code,
  })
const picoCode = (freq, period) => `
void us(int u){ analogWrite(2, (uint32_t)((float)u / ${period}.0f * 65535.0f)); }
void setup(){ analogWriteFreq(${freq}); analogWriteRange(65535); us(1000); delay(1500); us(1500); }
void loop(){}`

test('Pico 2 W: analogWrite a 400 Hz (período 2500 µs) arma o ESC e acelera', async () => {
  const b = await rig('pico2w', 'mcu.GP2', 'mcu.GND.1', picoCode(400, 2500))
  b.advance(1.2)
  ok(b.live.esc.mode === 'armed', `armado com 1000 µs (${b.live.esc.mode}, ${b.live.esc.us} µs)`)
  b.advance(1.5)
  near(b.live.esc.us, 1500, 5, 'impulso lido pelo ESC')
  ok(b.live.m.rpm > 1000, `motor a rodar (${b.live.m.rpm} rpm)`)
})

test('Pico 2 W: analogWriteFreq(50) fica a 100 Hz → impulsos de metade da largura, o motor não arranca', async () => {
  const b = await rig('pico2w', 'mcu.GP2', 'mcu.GND.1', picoCode(50, 20000))
  b.advance(3)
  near(b.live.esc.us, 750, 5, 'impulso de 1500 µs pedido sai com 750 µs')
  ok(!(b.live.m.rpm > 0), `motor parado (${b.live.m.rpm} rpm)`)
})

test('ESP32: ledcAttach a 50 Hz / 16 bits comanda o ESC', async () => {
  const b = await rig('esp32', 'mcu.GPIO18', 'mcu.GND.1', `
void us(int u){ ledcWrite(18, (uint32_t)(u / 20000.0f * 65535)); }
void setup(){ ledcAttach(18, 50, 16); us(1000); delay(1500); us(1600); }
void loop(){}`)
  b.advance(3)
  ok(b.live.esc.mode === 'armed', `armado (${b.live.esc.mode})`)
  near(b.live.esc.us, 1600, 5, 'impulso lido pelo ESC')
  ok(b.live.m.rpm > 1000, `motor a rodar (${b.live.m.rpm} rpm)`)
})
