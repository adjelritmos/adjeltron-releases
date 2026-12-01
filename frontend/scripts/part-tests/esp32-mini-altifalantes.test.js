// Placas ESP32 pequenas (C3 SuperMini, D1 Mini ESP32, XIAO ESP32C3/S3) e os altifalantes novos.
import { bench, part, wire, test, ok, DEFS } from '../part-bench.js'
import { boardProfile } from '../../../shared/components.js'
import { fqbnOf } from '../../../shared/fqbn.js'

const BLINK = (pin) => `void setup(){ Serial.begin(115200); pinMode(${pin}, OUTPUT); } void loop(){ digitalWrite(${pin}, HIGH); delay(100); digitalWrite(${pin}, LOW); delay(100); }`
const pinOf = (type, id) => DEFS[type].pins.find((p) => p.id === id)

test('Pinos das placas pequenas: ordem e GPIO como na serigrafia real', () => {
  const ids = (type, z) => DEFS[type].pins.filter((p) => Math.sign(p.pos[2]) === z).sort((a, b) => a.pos[0] - b.pos[0]).map((p) => p.id)
  ok(ids('esp32c3Mini', -1).join() === '5V,GND.1,3V3,GPIO4,GPIO3,GPIO2,GPIO1,GPIO0', `C3 SuperMini, fila do 5V: ${ids('esp32c3Mini', -1)}`)
  ok(ids('esp32c3Mini', 1).join() === 'GPIO5,GPIO6,GPIO7,GPIO8,GPIO9,GPIO10,GPIO20,GPIO21', `C3 SuperMini, outra fila: ${ids('esp32c3Mini', 1)}`)
  ok(ids('xiaoEsp32c3', 1).join() === 'GPIO2,GPIO3,GPIO4,GPIO5,GPIO6,GPIO7,GPIO21', `XIAO C3 D0–D6: ${ids('xiaoEsp32c3', 1)}`)
  ok(ids('xiaoEsp32c3', -1).join() === '5V,GND.1,3V3,GPIO10,GPIO9,GPIO8,GPIO20', `XIAO C3 5V…D7: ${ids('xiaoEsp32c3', -1)}`)
  ok(ids('xiaoEsp32s3', 1).join() === 'GPIO1,GPIO2,GPIO3,GPIO4,GPIO5,GPIO6,GPIO43', `XIAO S3 D0–D6: ${ids('xiaoEsp32s3', 1)}`)
  ok(ids('xiaoEsp32s3', -1).join() === '5V,GND.1,3V3,GPIO9,GPIO8,GPIO7,GPIO44', `XIAO S3 5V…D7: ${ids('xiaoEsp32s3', -1)}`)
  ok(DEFS.esp32D1Mini.pins.length === 40, 'D1 Mini ESP32: 40 pinos')
  ok(Math.abs(Math.abs(pinOf('esp32D1Mini', 'GPIO22').pos[2]) - 1.143) < 1e-6, 'D1 Mini: D1 (IO22) na coluna de dentro (0,9")')
  for (const t of ['esp32c3Mini', 'esp32D1Mini', 'xiaoEsp32c3', 'xiaoEsp32s3']) {
    ok(boardProfile(t).id === 'esp32', `${t}: família ESP32`)
    for (const p of DEFS[t].pins) if (/^GPIO/.test(p.id)) ok(boardProfile(t).pins.includes(p.id), `${t}: ${p.id} existe no perfil`)
  }
  ok(fqbnOf('esp32c3Mini') === 'esp32:esp32:nologo_esp32c3_super_mini' && fqbnOf('xiaoEsp32c3') === 'esp32:esp32:XIAO_ESP32C3' && fqbnOf('xiaoEsp32s3') === 'esp32:esp32:XIAO_ESP32S3' && fqbnOf('esp32D1Mini') === 'esp32:esp32:d1_mini32', 'FQBN da compilação real')
})

test('C3 SuperMini: LED_BUILTIN = 8, pisca; analogRead só em GPIO0–4; sem DAC', async () => {
  const b = await bench({ parts: [part('c3', 'esp32c3Mini')], wires: [], code: 'void setup(){ Serial.begin(115200); Serial.println(LED_BUILTIN); pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, LOW); analogRead(6); dacWrite(5, 100); } void loop(){}' })
  b.advance(0.3)
  ok(/\b8\b/.test(b.serial), `LED_BUILTIN (${b.serial.trim()})`)
  ok(b.engine.pins[8].mode === 'OUTPUT' && b.engine.pins[8].out === 0, 'GPIO8 a LOW (o LED azul acende a LOW)')
  ok(b.warnings.some((w) => /GPIO0–4/.test(w)), `aviso do ADC (${b.warnings.join(' | ')})`)
  ok(b.warnings.some((w) => /não tem DAC/.test(w)), 'aviso: o C3 não tem DAC')
  b.inputs.c3 = { ...(b.inputs.c3 || {}), reset: true }
  b.engine.invalidate()
  b.advance(0.1)
  b.inputs.c3 = { ...b.inputs.c3, reset: false }
  b.engine.invalidate()
  b.advance(0.2)
  ok(/ESP-ROM:esp32c3[\s\S]*SPI_FAST_FLASH_BOOT/.test(b.serial), `mensagem da ROM do ESP32-C3 ao sair do RESET (${b.serial.trim().slice(0, 120)})`)
})

test('Placas pequenas: um LED com resistência no pino acende e apaga (pisca)', async () => {
  for (const [t, pinId, n] of [['esp32c3Mini', 'GPIO3', 3], ['esp32D1Mini', 'GPIO21', 21], ['xiaoEsp32c3', 'GPIO2', 2], ['xiaoEsp32s3', 'GPIO1', 1]]) {
    const b = await bench({ parts: [part('b', t), part('r', 'resistor', { ohms: 220 }), part('l', 'led')], wires: [wire(`b.${pinId}`, 'r.1'), wire('r.2', 'l.A'), wire('l.K', 'b.GND.1')], code: BLINK(n) })
    let on = 0
    let off = 0
    for (let i = 0; i < 12; i++) {
      b.advance(0.05)
      if (b.led('l') > 0.3) on++
      else off++
    }
    ok(on >= 3 && off >= 3, `${t}: LED no ${pinId} pisca (aceso ${on}, apagado ${off})`)
    ok(Math.abs(b.v(`b.3V3`, 'b.GND.1') - 3.3) < 0.15, `${t}: 3V3 a ${b.v('b.3V3', 'b.GND.1').toFixed(2)} V pela USB`)
  }
})

test('XIAO ESP32S3: LED_BUILTIN = 21; D0–D10 e A0 existem; BOOT (GPIO0) seguro ao sair do reset → gravação', async () => {
  const b = await bench({ parts: [part('x', 'xiaoEsp32s3')], wires: [], code: 'void setup(){ Serial.begin(115200); Serial.print(LED_BUILTIN); Serial.print(" "); Serial.print(D6); Serial.print(" "); Serial.println(A0); } void loop(){ Serial.println("loop"); delay(100); }' })
  b.advance(0.3)
  ok(/21 43 1/.test(b.serial), `constantes (${b.serial.trim().slice(0, 80)})`)
  b.inputs.x = { ...(b.inputs.x || {}), reset: true, bootHold: true }
  b.engine.invalidate()
  b.advance(0.1)
  b.inputs.x = { ...b.inputs.x, reset: false }
  b.engine.invalidate()
  b.advance(0.4)
  const k = b.serial.lastIndexOf('waiting for download')
  ok(k > 0 && !/loop/.test(b.serial.slice(k)), 'modo de gravação: o programa não corre')
})

test('Altifalantes novos: tone() com transístor soa a 440 Hz em todos; módulo direto no pino', async () => {
  const tone = 'void setup(){ tone(8, 440); } void loop(){}'
  for (const t of ['speaker28', 'speaker50', 'speaker57', 'speaker2030', 'speaker4028', 'speaker3w']) {
    const b = await bench({ parts: [part('uno', 'arduino'), part('rb', 'resistor', { ohms: 1000 }), part('q', 'bc547'), part('sp', t)], wires: [wire('uno.D8', 'rb.1'), wire('rb.2', 'q.B'), wire('q.E', 'uno.GND.1'), wire('uno.5V', 'sp.+'), wire('sp.-', 'q.C')], code: tone })
    b.advance(0.2)
    ok(b.live.sp.freq === 440 && b.live.sp.vol > 0.3, `${t}: ${b.live.sp.freq} Hz, volume ${b.live.sp.vol}`)
    const d = await bench({ parts: [part('uno', 'arduino'), part('sp', t)], wires: [wire('uno.D8', 'sp.+'), wire('sp.-', 'uno.GND.1')], code: tone })
    ok(d.diagnose().issues.some((i) => /150 mA/.test(i.msg)), `${t}: aviso de ligação direta ao pino`)
  }
  const m = await bench({ parts: [part('uno', 'arduino'), part('sm', 'speakerModule')], wires: [wire('uno.D8', 'sm.SIG'), wire('uno.5V', 'sm.VCC'), wire('sm.GND', 'uno.GND.1')], code: tone })
  m.advance(0.2)
  ok(m.live.sm.freq === 440 && m.live.sm.vol > 0.5, `módulo: ${m.live.sm.freq} Hz, volume ${m.live.sm.vol}`)
  ok(!m.diagnose().issues.some((i) => i.parts?.includes('sm') && i.level !== 'info'), 'módulo ligado direto: sem avisos')
  const n = await bench({ parts: [part('uno', 'arduino'), part('sm', 'speakerModule')], wires: [wire('uno.D8', 'sm.SIG'), wire('sm.GND', 'uno.GND.1')], code: tone })
  n.advance(0.2)
  ok(!n.live.sm.freq && n.diagnose().issues.some((i) => i.parts?.includes('sm') && /VCC/.test(i.msg)), 'sem VCC: calado e com aviso')
})
