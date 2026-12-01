// Ensaios dos sensores de distância, óticos e de presença contra o mundo 3D e as folhas de dados:
// seguidores de linha na pista, FC-51 e JSN-SR04T com objetos à frente, feixes que batem em
// cilindros (rodas) e paredes de altura finita, luz dos LEDs nos LDR/fotodíodos/BH1750.
import { bench, part, wire, test, near, ok } from '../part-bench.js'

const G = 'uno.GND.1'
const uno = () => part('uno', 'arduino')
const pw = (id, vcc = 'VCC', gnd = 'GND', rail = '5V') => [wire(`uno.${rail}`, `${id}.${vcc}`), wire(G, `${id}.${gnd}`)]
const nums = (b) => b.serial.trim().split(/\s+/).filter(Boolean).map(Number)
const last = (b) => nums(b).at(-1)

// ---------------------------------------------------------------- seguidores de linha
test('Seguidor de 3 canais montado no chassi: lê a linha da pista (só o do meio sobre a fita)', async () => {
  // pista oval: em (0, 55) a linha corre segundo x; os canais (z −1,5 / 0 / +1,5) atravessam-na
  const b = await bench({
    track: 'oval',
    parts: [uno(), part('ch', 'chassis', {}, { pos: [0, 0, 55] }), part('lt', 'lineTracker3', {}, { parent: { id: 'ch', mount: 'bottom' }, pos: [2, 0, 0] })],
    wires: [...pw('lt'), wire('uno.D2', 'lt.L'), wire('uno.D3', 'lt.C'), wire('uno.D4', 'lt.R')],
    code: 'void setup(){Serial.begin(9600);} void loop(){Serial.print(digitalRead(2));Serial.print(digitalRead(3));Serial.println(digitalRead(4));delay(100);}',
  })
  b.advance(0.35)
  const l = b.serial.trim().split(/\s+/).at(-1)
  ok(l === '010', `esperava 010 (só o do meio na fita), deu ${l}`)
  // o slider não manda quando está montado
  b.inputs.lt = { value: 1.5 }
  b.advance(0.3)
  ok(b.serial.trim().split(/\s+/).at(-1) === '010', 'montado, o slider não muda a leitura')
  return `L C R = ${l} sobre a fita`
})

test('Seguidor de 5 canais solto na bancada: o slider continua a pôr a linha', async () => {
  const b = await bench({
    parts: [uno(), part('lt', 'lineTracker5')],
    wires: [...pw('lt'), wire('uno.D2', 'lt.OUT1'), wire('uno.D6', 'lt.OUT5')],
    code: 'void setup(){Serial.begin(9600);} void loop(){Serial.print(digitalRead(2));Serial.println(digitalRead(6));delay(100);}',
    inputs: { lt: { value: -2 } },
  })
  b.advance(0.3)
  ok(b.serial.trim().split(/\s+/).at(-1) === '10', 'linha a −2 cm: só OUT1')
})

// ---------------------------------------------------------------- FC-51 e JSN-SR04T no mundo 3D
const fc51 = (extra) =>
  bench({
    parts: [uno(), part('ob', 'irObstacle', { range: 10 }), ...extra],
    wires: [...pw('ob'), wire('uno.D7', 'ob.OUT')],
    code: 'void setup(){Serial.begin(9600);} void loop(){Serial.println(digitalRead(7));delay(50);}',
  })
test('FC-51: um bloco a 6 cm dos LEDs (alcance 10 cm) → OUT LOW; sem nada → HIGH (slider a 40 cm)', async () => {
  const perto = await fc51([part('blk', 'bloco', { x: 2, y: 3, z: 4 }, { pos: [1.65 + 6 + 1, 0, 0] })])
  perto.advance(0.2)
  ok(last(perto) === 0, 'bloco a 6 cm: obstáculo')
  near(perto.live.ob.dist, 6, 0.3, 'distância vista')
  const livre = await fc51([part('blk', 'bloco', { x: 2, y: 3, z: 4 }, { pos: [40, 0, 0] })])
  livre.advance(0.2)
  ok(last(livre) === 1, 'bloco a 37 cm (fora do alcance): livre')
  return `perto ${perto.live.ob.dist} cm → 0; longe → 1`
})

test('JSN-SR04T: tampa por cima da sonda a 30 cm → ~28,5 cm; sem nada → slider', async () => {
  const code = 'void setup(){Serial.begin(9600);pinMode(5,OUTPUT);} void loop(){digitalWrite(5,LOW);delayMicroseconds(4);digitalWrite(5,HIGH);delayMicroseconds(10);digitalWrite(5,LOW);long us=pulseIn(6,HIGH,40000);Serial.println(us*0.0343/2);delay(80);}'
  const mk = (extra, inputs = {}) =>
    bench({ parts: [uno(), part('js', 'jsnSr04t'), ...extra], wires: [...pw('js', '5V'), wire('uno.D5', 'js.Trig'), wire('uno.D6', 'js.Echo')], code, inputs })
  const tampa = await mk([part('tp', 'bloco', { x: 20, y: 1, z: 20 }, { pos: [3.75, 30, 0] })])
  tampa.advance(0.5)
  near(last(tampa), 30 - 1.47, 1.2, 'tampa a 30 cm do chão')
  const livre = await mk([], { js: { value: 200 } })
  livre.advance(0.5)
  near(last(livre), 200, 2.5, 'sem nada no feixe: slider')
  return `tampa ${last(tampa).toFixed(1)} cm, slider ${last(livre).toFixed(1)} cm`
})

// ---------------------------------------------------------------- feixe contra um cilindro
test('HC-SR04 contra uma roda deitada (cilindro, não a caixa envolvente)', async () => {
  // roda de r = 3,25 cm com o centro a 20 cm, deslocada 3 cm para o lado: o canto da caixa
  // envolvente ficaria a ~16,8 cm; a superfície curva fica mais longe
  const code = 'void setup(){Serial.begin(9600);pinMode(9,OUTPUT);} void loop(){digitalWrite(9,LOW);delayMicroseconds(2);digitalWrite(9,HIGH);delayMicroseconds(10);digitalWrite(9,LOW);Serial.println(pulseIn(10,HIGH)*0.0343/2);delay(60);}'
  const b = await bench({
    parts: [uno(), part('us', 'hcsr04'), part('rd', 'rubberWheel', { diameter: 6.5 }, { pos: [20, 0, 3.0] })],
    wires: [...pw('us'), wire('uno.D9', 'us.Trig'), wire('uno.D10', 'us.Echo')],
    code,
  })
  b.advance(0.4)
  const d = last(b)
  // distância do sonar (x = 0,8) ao ponto mais perto da circunferência: hypot(19,2; 3) − 3,25 ≈ 16,2
  ok(d > 15.6 && d < 17.2, `distância à roda ${d.toFixed(2)} cm`)
  return `${d.toFixed(2)} cm`
})

// ---------------------------------------------------------------- luz dos LEDs nos sensores
const luxBench = (sensor, extra, inputs) =>
  bench({
    parts: [uno(), ...sensor.parts, part('led', 'led', { color: 'white' }, { pos: [0, 0, 0], rot: [0, 0, 0], ...extra }), part('r', 'resistor', { ohms: 150 })],
    wires: [...sensor.wires, wire('uno.D13', 'r.1'), wire('r.2', 'led.A'), wire('led.K', G)],
    code: `void setup(){Serial.begin(9600);pinMode(13,OUTPUT);} void loop(){digitalWrite(13,(millis()/400)%2);delay(100);${sensor.read}}`,
    inputs,
  })
test('LDR: um LED aceso a 2 cm por cima ilumina-o (a tensão do divisor sobe); apagado volta', async () => {
  const sensor = {
    parts: [part('ldr', 'ldr', {}, { pos: [0, 0, 0] }), part('rd', 'resistor', { ohms: 10000 })],
    wires: [wire('uno.5V', 'ldr.1'), wire('ldr.2', 'uno.A0'), wire('uno.A0', 'rd.1'), wire('rd.2', G)],
    read: 'Serial.println(analogRead(A0));',
  }
  // LED virado para baixo (rodado 180° em x) a 2,5 cm por cima do LDR
  const b = await luxBench(sensor, { pos: [0, 3.2, 0], rot: [180, 0, 0] }, { ldr: { value: 20 } })
  const read = () => {
    b.advance(0.4)
    return b.live.ldr.lux
  }
  const off = read() // 0–400 ms: LED apagado
  const on = read() // 400–800 ms: aceso
  ok(on > off * 5, `com o LED: ${on} lx (apagado ${off} lx)`)
  ok(off < 40, `apagado só a luz ambiente: ${off} lx`)
  return `apagado ${off} lx, aceso ${on} lx`
})

test('BH1750: luz de um LED por cima soma-se à ambiente; tapado por uma placa não chega', async () => {
  const mk = (extra) =>
    bench({
      parts: [uno(), part('bh', 'bh1750'), part('led', 'led', { color: 'white' }, { pos: [0, 3.0, 0], rot: [180, 0, 0] }), part('r', 'resistor', { ohms: 150 }), ...extra],
      wires: [...pw('bh'), wire('uno.A4', 'bh.SDA'), wire('uno.A5', 'bh.SCL'), wire('uno.5V', 'r.1'), wire('r.2', 'led.A'), wire('led.K', G)],
      code: '#include <BH1750.h>\nBH1750 m; void setup(){Serial.begin(9600);Wire.begin();m.begin();} void loop(){Serial.println(m.readLightLevel());delay(200);}',
      inputs: { bh: { value: 50 } },
    })
  const livre = await mk([])
  livre.advance(0.8)
  const tapado = await mk([part('tp', 'bloco', { x: 3, y: 0.3, z: 3 }, { pos: [0, 1.5, 0] })])
  tapado.advance(0.8)
  ok(last(livre) > 200, `LED a ~2,5 cm: ${last(livre)} lx`)
  near(last(tapado), 50, 5, 'tapado: só a ambiente')
  return `livre ${last(livre)} lx, tapado ${last(tapado)} lx`
})

// ---------------------------------------------------------------- IR: emissor e recetor
test('IRremote: IrSender.sendNEC(0x10, 0x45) num LED IR chega ao recetor (endereço e comando)', async () => {
  const b = await bench({
    parts: [uno(), part('rx', 'irReceiver'), part('led', 'led'), part('r', 'resistor', { ohms: 100 })],
    wires: [...pw('rx'), wire('uno.D2', 'rx.DAT'), wire('uno.D3', 'r.1'), wire('r.2', 'led.A'), wire('led.K', G)],
    code: `#include <IRremote.hpp>
void setup(){ Serial.begin(9600); IrReceiver.begin(2); IrSender.begin(3); }
void loop(){ IrSender.sendNEC(0x10, 0x45, 0); delay(5);
  if (IrReceiver.decode()) { Serial.print(IrReceiver.decodedIRData.address); Serial.print(" "); Serial.println(IrReceiver.decodedIRData.command); IrReceiver.resume(); }
  delay(200); }`,
  })
  b.advance(0.6)
  const n = nums(b)
  ok(n[0] === 16 && n[1] === 0x45, `recebeu ${n.slice(0, 2).join(' ')}`)
  return `endereço ${n[0]}, comando 0x${n[1].toString(16)}`
})

// ---------------------------------------------------------------- cor do objeto à frente
test('TCS34725: um cubo azul por cima da janela é lido como azul (sem cubo: o slider vermelho)', async () => {
  const code = `#include <Adafruit_TCS34725.h>
Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_50MS, TCS34725_GAIN_4X);
void setup(){ Serial.begin(9600); tcs.begin(); }
void loop(){ uint16_t r,g,b,c; tcs.getRawData(&r,&g,&b,&c); Serial.print(r); Serial.print(" "); Serial.print(g); Serial.print(" "); Serial.println(b); delay(100); }`
  const mk = (extra) =>
    bench({ parts: [uno(), part('t', 'tcs34725'), ...extra], wires: [...pw('t', 'VIN'), wire('uno.A4', 't.SDA'), wire('uno.A5', 't.SCL')], code, inputs: { t: { r: 230, g: 20, b: 20 } } })
  const azul = await mk([part('c', 'cube', { color: '#1040e0' }, { pos: [0, 1.5, 0] })])
  azul.advance(0.4)
  const [r, g, b] = nums(azul).slice(-3)
  ok(b > r * 3 && b > g, `cubo azul: R ${r} G ${g} B ${b}`)
  const sem = await mk([])
  sem.advance(0.4)
  const [r2, , b2] = nums(sem).slice(-3)
  ok(r2 > b2 * 3, `sem cubo (slider vermelho): R ${r2} B ${b2}`)
  return `azul ${r}/${g}/${b}, slider ${r2}/${b2}`
})

test('APDS-9960: a proximidade sobe quando uma mão (bloco) se aproxima da janela', async () => {
  const code = `#include <Adafruit_APDS9960.h>
Adafruit_APDS9960 a; void setup(){ Serial.begin(9600); a.begin(); a.enableProximity(true); } void loop(){ Serial.println(a.readProximity()); delay(50); }`
  const mk = (y) => bench({ parts: [uno(), part('a', 'apds9960'), part('m', 'bloco', { x: 4, y: 1, z: 4 }, { pos: [0, y, 0] })], wires: [...pw('a', 'VCC', 'GND', '3V3'), wire('uno.A4', 'a.SDA'), wire('uno.A5', 'a.SCL')], code, inputs: { a: { prox: 0 } } })
  const perto = await mk(1.6)
  perto.advance(0.3)
  const longe = await mk(6)
  longe.advance(0.3)
  ok(last(perto) > 200, `a ~1 cm: ${last(perto)}`)
  ok(last(longe) > 5 && last(longe) < 40, `a ~5,5 cm: ${last(longe)}`)
  return `perto ${last(perto)}, longe ${last(longe)}`
})
