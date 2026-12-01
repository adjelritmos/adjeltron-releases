// Ensaios de regressão dos bugs elétricos / diagnóstico do bug board (4, 5, 6, 11, 16, 18, 19).
// uso (em frontend/): bun scripts/electrical-bugs.test.js
const R = decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/\/$/, '')
const { compileFast } = await import(R + '/frontend/src/engine/compile-fast.js')
const { createEngine } = await import(R + '/frontend/src/engine/sim/engine.js')
const { diagnose } = await import(R + '/frontend/src/engine/sim/electrical.js')
const { getTrackModel } = await import(R + '/frontend/src/engine/sim/track.js')

// placa "mcu" + peças afastadas (as rodas dos motores não se tocam) + fios [peça, pino, peça, pino]
function build(board, C, usb = true) {
  const parts = [{ id: 'mcu', type: board, pos: [0, 0, 0], config: { usb } }, ...C.parts.map((p, i) => ({ pos: [20 + i * 25, 0, 0], ...p }))]
  const wires = C.wires.map(([a, ap, b, bp], i) => ({ id: `w${i}`, a: { part: a, pin: ap }, b: { part: b, pin: bp }, color: '#888', pts: [] }))
  return { parts, wires }
}
function run(board, code, C, { secs = 0.5, usb = true } = {}) {
  const r = compileFast(code, { board })
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join('; '))
  const { parts, wires } = build(board, C, usb)
  let serial = ''
  const e = createEngine({ parts, wires, code, compiled: r.js, track: getTrackModel('mesa'), inputs: {}, onSerial: (t, lv) => (serial += (lv ? `[${lv}] ` : '') + t) })
  for (let ms = 0; ms < secs * 1000; ms += 10) e.advance(0.01, 1e9)
  return { e, serial }
}
const diag = (board, C, usb = true) => {
  const { parts, wires } = build(board, C, usb)
  return diagnose(parts, wires).issues
}

let fails = 0
const check = (name, ok, extra = '') => {
  console.log(`  ${ok ? '✔' : '✘'} ${name}${extra ? ` (${extra})` : ''}`)
  if (!ok) fails++
}

// 4) L298N: entradas lógicas — 3,3 V do ESP32 dá a mesma tensão no motor que os 5 V do Uno
{
  const C = (p) => ({
    parts: [{ id: 'bat', type: 'battery', config: { charge: 100 } }, { id: 'drv', type: 'l298n', config: { enaJumper: true } }, { id: 'm', type: 'motor' }],
    wires: [['bat', '+', 'drv', '12V'], ['bat', '-', 'drv', 'GND'], ['drv', 'GND', 'mcu', 'GND.1'], ['mcu', p[0], 'drv', 'IN1'], ['mcu', p[1], 'drv', 'IN2'], ['drv', 'OUT1', 'm', 'M+'], ['drv', 'OUT2', 'm', 'M-']],
  })
  const code = (a, b) => `void setup(){ pinMode(${a},OUTPUT); pinMode(${b},OUTPUT); digitalWrite(${a},HIGH); digitalWrite(${b},LOW); } void loop(){}`
  const uno = run('arduino', code(7, 8), C(['D7', 'D8'])).e.motors[0].volts
  const esp = run('esp32', code(26, 27), C(['GPIO26', 'GPIO27'])).e.motors[0].volts
  check('L298N: ESP32 (3,3 V) e Uno (5 V) dão a mesma tensão no motor', Math.abs(uno - esp) < 0.05 && uno > 4, `Uno ${uno.toFixed(2)} V, ESP32 ${esp.toFixed(2)} V`)
}

// 5) LED sem resistência num pino PWM queima como em contínuo
{
  const C = { parts: [{ id: 'L', type: 'led', config: { color: 'red' } }], wires: [['mcu', 'D9', 'L', 'A'], ['L', 'K', 'mcu', 'GND.1']] }
  const { e, serial } = run('arduino', 'void setup(){ analogWrite(9, 128); } void loop(){}', C, { secs: 1 })
  check('LED em PWM sem resistência queima', e.leds[0].burned)
  check('aviso de sobrecorrente no pino PWM', /D9 .*mA/.test(serial))
  const C2 = { parts: [{ id: 'L', type: 'led', config: { color: 'red' } }, { id: 'r', type: 'resistor', config: { ohms: 220 } }], wires: [['mcu', 'D9', 'r', '1'], ['r', '2', 'L', 'A'], ['L', 'K', 'mcu', 'GND.1']] }
  check('LED em PWM com 220 Ω não queima', !run('arduino', 'void setup(){ analogWrite(9, 128); } void loop(){}', C2, { secs: 1 }).e.leds[0].burned)
}

// 6) aviso "sem resistência em série" não desaparece com uma pull-down noutro pino
{
  const led = /sem resistência em série|no series resistor/
  const C = { parts: [{ id: 'L', type: 'led', config: { color: 'red' } }, { id: 'r', type: 'resistor', config: { ohms: 10000 } }], wires: [['mcu', 'D13', 'L', 'A'], ['L', 'K', 'mcu', 'GND.1'], ['mcu', 'D2', 'r', '1'], ['r', '2', 'mcu', 'GND.1']] }
  check('LED sem resistência + pull-down noutro pino: aviso mantém-se', diag('arduino', C).some((i) => led.test(i.msg)))
  const C2 = { parts: [{ id: 'L', type: 'led', config: { color: 'red' } }, { id: 'r', type: 'resistor', config: { ohms: 220 } }], wires: [['mcu', 'D13', 'L', 'A'], ['L', 'K', 'r', '1'], ['r', '2', 'mcu', 'GND.1']] }
  check('LED com resistência em série: sem aviso', !diag('arduino', C2).some((i) => led.test(i.msg)))
}

// 16 / 18) VIN: pinos soltos não "queimam"; acima de 20 V é erro e o regulador queima
{
  const pack = (n, charge) => ({
    parts: Array.from({ length: n }, (_, i) => ({ id: `b${i}`, type: 'battery', config: { charge } })),
    wires: [['b0', '+', 'mcu', 'VIN'], ...Array.from({ length: n - 1 }, (_, i) => [`b${i}`, '-', `b${i + 1}`, '+']), [`b${n - 1}`, '-', 'mcu', 'GND.1']],
  })
  const i2 = diag('arduino', pack(1, 90), false)
  check('bateria no VIN sem nada nos pinos: nenhum pino "queimado"', !i2.some((i) => /queimado|burned out/.test(i.msg)))
  const i3 = diag('arduino', pack(3, 100), false)
  check('25 V no VIN: erro do regulador (20 V)', i3.some((i) => i.level === 'error' && /20 V/.test(i.msg)))
  check('25 V no VIN: nenhum pino "queimado"', !i3.some((i) => /queimado|burned out/.test(i.msg)))
  const hi = run('arduino', 'void setup(){} void loop(){}', pack(3, 100), { usb: false })
  check('25 V no VIN: a placa não arranca', !hi.e.circuit.st.mcu.powered)
  // 19) bateria a 0 % (6,4 V): o regulador ainda dá ~4,9 V
  const lo = run('arduino', 'void setup(){ Serial.begin(9600); Serial.println("vivo"); } void loop(){}', pack(1, 0), { usb: false })
  const v5 = lo.e.circuit.vdiff('mcu', '5V', 'GND.1')
  check('bateria a 0 % no VIN: placa ligada com ~4,7–5 V', lo.e.circuit.st.mcu.powered && v5 > 4.6 && /vivo/.test(lo.serial), `${v5.toFixed(2)} V`)
}

// 11) ESP32 analogReadMilliVolts devolve a tensão verdadeira do pino
{
  const C = { parts: [{ id: 'r1', type: 'resistor', config: { ohms: 10000 } }, { id: 'r2', type: 'resistor', config: { ohms: 10000 } }], wires: [['mcu', '3V3', 'r1', '1'], ['r1', '2', 'mcu', 'GPIO34'], ['mcu', 'GPIO34', 'r2', '1'], ['r2', '2', 'mcu', 'GND.1']] }
  const { e, serial } = run('esp32', 'void setup(){ Serial.begin(115200); Serial.println(analogReadMilliVolts(34)); } void loop(){}', C)
  const mv = parseInt(serial.trim().split('\n').pop(), 10)
  const real = e.circuit.vdiff('mcu', 'GPIO34', 'GND.1') * 1000
  check('analogReadMilliVolts ≈ tensão do pino', Math.abs(mv - real) < 25, `${mv} mV, pino ${real.toFixed(0)} mV`)
}

// díodos de proteção dos GPIO: tensão de fora acima do VCC / abaixo do GND
{
  const psu = (volts) => ({ id: 'ps', type: 'benchPsu', config: { volts, ilim: 1, out: 1 } })
  const rd = 'void setup(){ Serial.begin(9600); pinMode(2, INPUT); } void loop(){ Serial.println(digitalRead(2)); delay(100); }'
  // 9 V por 1 kΩ: o pino fica preso a ~5,5 V, ~3,5 mA nos díodos → aviso, o pino continua bom
  const viaR = { parts: [psu(9), { id: 'r', type: 'resistor', config: { ohms: 1000 } }], wires: [['ps', '+', 'r', '1'], ['r', '2', 'mcu', 'D2'], ['ps', '-', 'mcu', 'GND.1']] }
  const a = run('arduino', rd, viaR, { secs: 1 })
  const va = a.e.circuit.vdiff('mcu', 'D2', 'GND.1')
  check('9 V por 1 kΩ num pino do Uno: preso a ~5,5 V pelos díodos de proteção', va > 5.3 && va < 5.8, `${va.toFixed(2)} V`)
  check('9 V por 1 kΩ: aviso (não queima)', /díodos de proteção.*3\.\d mA/.test(a.serial) && !/queimado/.test(a.serial))
  const da = diag('arduino', viaR)
  check('9 V por 1 kΩ: o diagnóstico avisa "acima de 5 V" (não "queimado")', da.some((i) => i.level === 'warn' && /acima de 5 V/.test(i.msg)) && !da.some((i) => /queimado/.test(i.msg)))
  // 9 V direto: centenas de mA → o pino queima e passa a ler ruído
  const direto = { parts: [psu(9)], wires: [['ps', '+', 'mcu', 'D2'], ['ps', '-', 'mcu', 'GND.1']] }
  const b = run('arduino', rd, direto, { secs: 2 })
  check('9 V direto num pino do Uno: o pino queima durante a simulação', /Pino D2 queimado/.test(b.serial))
  check('9 V direto: erro no diagnóstico', diag('arduino', direto).some((i) => i.level === 'error' && /D2.*queimado/.test(i.msg)))
  // tensão negativa (fonte ao contrário) também se deteta
  const neg = { parts: [psu(5)], wires: [['ps', '-', 'mcu', 'A0'], ['ps', '+', 'mcu', 'GND.1']] }
  check('−5 V no A0: erro "tensão negativa" no diagnóstico', diag('arduino', neg).some((i) => i.level === 'error' && /negativa/.test(i.msg)))
  // ESP32: 5 V por 1 kΩ num GPIO → aviso (não tolera 5 V), preso a ~3,8 V
  const esp = { parts: [{ id: 'r', type: 'resistor', config: { ohms: 1000 } }], wires: [['mcu', 'VIN', 'r', '1'], ['r', '2', 'mcu', 'GPIO4']] }
  const c = run('esp32', 'void setup(){ pinMode(4, INPUT); } void loop(){}', esp, { secs: 0.5 })
  const vc = c.e.circuit.vdiff('mcu', 'GPIO4', 'GND.1')
  check('ESP32: 5 V por 1 kΩ num GPIO fica a ~3,8 V e avisa', vc > 3.6 && vc < 4 && /GPIO4.*díodos de proteção/.test(c.serial), `${vc.toFixed(2)} V`)
}

console.log(fails ? `\n${fails} ENSAIO(S) FALHARAM` : '\nTODOS OS ENSAIOS OK')
process.exit(fails ? 1 : 0)
