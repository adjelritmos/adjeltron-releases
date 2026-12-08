// Ensaios dos sensores de ambiente (temperatura, humidade, pressão, pulso) ligados ao mundo da
// simulação: aquecedores e ar condicionado aquecem/arrefecem o ar à volta dos sensores (parts/_ambient.js),
// humidade e temperatura do BMP280 ajustáveis durante a simulação, biblioteca PulseSensorPlayground.
import { bench, part, wire, test, near, ok } from '../part-bench.js'

const G = 'uno.GND.1'
const uno = (extra) => part('uno', 'arduino', {}, extra)
const nums = (b) => b.serial.trim().split(/\s+/).filter(Boolean).map(Number)
const last = (b) => nums(b).at(-1)
const DHT_CODE = (type) => `#include <DHT.h>
DHT dht(2, ${type});
void setup(){ Serial.begin(9600); dht.begin(); }
void loop(){ delay(2100); Serial.println(dht.readTemperature()); }`
// aquecedor de 5 V alimentado pelo 5V da placa (bornes 1 e 2), a `x` cm do sensor
const heaterAt = (x) => [part('aq', 'aquecedor', { tipo: '5' }, { pos: [x, 0, 0] })]
const heaterWires = [wire('uno.5V', 'aq.1'), wire('aq.2', G)]
const dhtWires = [wire('uno.5V', 'dht.VCC'), wire(G, 'dht.GND'), wire('uno.D2', 'dht.DATA')]

test('Aquecedor perto do DHT22: a temperatura medida sobe devagar (inércia do ar) e cai com a distância', async () => {
  const mk = (x) =>
    bench({
      parts: [uno({ pos: [0, 0, 30] }), part('dht', 'dht22', {}, { pos: [0, 0, 0] }), ...heaterAt(x)],
      wires: [...dhtWires, ...heaterWires],
      code: DHT_CODE('DHT22'),
    })
  const perto = await mk(8)
  perto.inputs.dht = { ...perto.inputs.dht, value: 18 }
  perto.advance(5)
  const t5 = last(perto)
  ok(t5 > 18.5 && t5 < 24, `5 s depois de ligar o aquecedor a 8 cm: já aqueceu mas ainda não tudo (lido ${t5})`)
  perto.advance(60)
  const t65 = last(perto)
  ok(t65 > 26, `ao fim de 1 min junto ao aquecedor: bem acima dos 18 °C da sala (lido ${t65})`)
  const longe = await mk(150)
  longe.inputs.dht = { ...longe.inputs.dht, value: 18 }
  longe.advance(65)
  ok(last(longe) < 19, `a 1,5 m o aquecedor quase não se sente (lido ${last(longe)})`)
})

test('Ar condicionado ligado arrefece o DS18B20 que está perto (até à temperatura programada)', async () => {
  const b = await bench({
    parts: [uno({ pos: [0, 0, 30] }), part('ds', 'ds18b20', {}, { pos: [0, 0, 0] }), part('r', 'resistor', { ohms: 4700 }), part('ac', 'arCondicionado', { tipo: '5', sala: 28, alvo: 22 }, { pos: [10, 0, 0] })],
    wires: [wire('uno.5V', 'ds.VDD'), wire(G, 'ds.GND'), wire('uno.D2', 'ds.DQ'), wire('uno.5V', 'r.1'), wire('r.2', 'ds.DQ'), wire('uno.5V', 'ac.1'), wire('ac.2', G)],
    code: `#include <OneWire.h>
#include <DallasTemperature.h>
OneWire ow(2); DallasTemperature s(&ow);
void setup(){ Serial.begin(9600); s.begin(); }
void loop(){ s.requestTemperatures(); Serial.println(s.getTempCByIndex(0)); delay(500); }`,
  })
  b.inputs.ds = { ...b.inputs.ds, value: 28 }
  b.advance(30)
  const t = last(b)
  ok(t < 26.5 && t > 21, `com o AC a 10 cm (sala 28 °C, programado 22 °C) o DS18B20 desce (lido ${t})`)
})

test('LM35 e NTC também sentem o aquecedor (mesma temperatura do ar)', async () => {
  const b = await bench({
    parts: [uno({ pos: [0, 0, 30] }), part('lm', 'lm35', {}, { pos: [0, 0, 0] }), ...heaterAt(6)],
    wires: [wire('uno.5V', 'lm.VS'), wire(G, 'lm.GND'), wire('uno.A0', 'lm.VOUT'), ...heaterWires],
    code: 'void setup(){ Serial.begin(9600); } void loop(){ Serial.println(analogRead(A0) * 500.0 / 1023); delay(500); }',
  })
  b.inputs.lm = { value: 20 }
  b.advance(1)
  near(last(b), 20, 0.8, 'LM35 a 20 °C logo ao ligar')
  b.advance(60)
  ok(last(b) > 28, `LM35 ao fim de 1 min a 6 cm do aquecedor (lido ${last(b)})`)
})

test('DHT22: a humidade muda durante a simulação (controlo "Humidade")', async () => {
  const b = await bench({
    parts: [uno(), part('dht', 'dht22')],
    wires: dhtWires,
    code: `#include <DHT.h>
DHT dht(2, DHT22);
void setup(){ Serial.begin(9600); dht.begin(); }
void loop(){ delay(2100); Serial.println(dht.readHumidity()); }`,
  })
  b.advance(2.5)
  near(last(b), 50, 0.2, 'humidade por omissão (50 %)')
  b.inputs.dht = { ...b.inputs.dht, humidity: 83.5 }
  b.advance(2.5)
  near(last(b), 83.5, 0.2, 'humidade nova')
})

test('BMP280: a temperatura muda durante a simulação (controlo "Temperatura") e o aquecedor perto aquece-o', async () => {
  const mk = (extra = []) =>
    bench({
      parts: [uno({ pos: [0, 0, 30] }), part('bmp', 'bmp280', {}, { pos: [0, 0, 0] }), ...extra],
      wires: [wire('uno.5V', 'bmp.VCC'), wire(G, 'bmp.GND'), wire('uno.A4', 'bmp.SDA'), wire('uno.A5', 'bmp.SCL'), ...(extra.length ? heaterWires : [])],
      code: `#include <Adafruit_BMP280.h>
Adafruit_BMP280 bmp;
void setup(){ Serial.begin(9600); bmp.begin(0x76); }
void loop(){ Serial.println(bmp.readTemperature()); delay(500); }`,
    })
  const b = await mk()
  b.advance(1)
  near(last(b), 21, 0.1, 'temperatura da peça (21 °C)')
  b.inputs.bmp = { ...b.inputs.bmp, temp: 35.2 }
  b.advance(1)
  near(last(b), 35.2, 0.1, 'temperatura do controlo')
  const h = await mk(heaterAt(5))
  h.advance(60)
  ok(last(h) > 28, `BMP280 a 5 cm do aquecedor ligado, 1 min (lido ${last(h)})`)
})

test('PulseSensorPlayground: BPM do sensor de pulso, sawStartOfBeat uma vez por batimento, sem dedo = sem batimentos', async () => {
  const b = await bench({
    parts: [uno(), part('hb', 'heartbeat')],
    wires: [wire('uno.5V', 'hb.VCC'), wire(G, 'hb.GND'), wire('uno.A0', 'hb.OUT')],
    code: `#include <PulseSensorPlayground.h>
PulseSensorPlayground pulso;
int beats = 0;
void setup(){ Serial.begin(9600); pulso.analogInput(A0); pulso.setThreshold(550); if (!pulso.begin()) Serial.println("falhou"); }
void loop(){
  if (pulso.sawStartOfBeat()) { beats++; Serial.println(pulso.getBeatsPerMinute()); }
  delay(20);
}`,
  })
  b.inputs.hb = { value: 90 }
  b.advance(10)
  const bpm = nums(b).filter((x) => x > 0)
  ok(bpm.length >= 12 && bpm.length <= 16, `~15 batimentos em 10 s a 90 BPM (contados ${bpm.length})`)
  near(bpm.at(-1), 90, 6, 'getBeatsPerMinute ≈ 90')
  const n = bpm.length
  b.inputs.hb = { value: 0 }
  b.advance(5)
  ok(nums(b).filter((x) => x > 0).length - n <= 1, 'sem dedo não há batimentos novos')
  const hi = await bench({
    parts: [uno(), part('hb', 'heartbeat')],
    wires: [wire('uno.5V', 'hb.VCC'), wire(G, 'hb.GND'), wire('uno.A0', 'hb.OUT')],
    code: `#include <PulseSensorPlayground.h>
PulseSensorPlayground pulso;
void setup(){ Serial.begin(9600); pulso.analogInput(A0); pulso.setThreshold(900); pulso.begin(); }
void loop(){ if (pulso.sawStartOfBeat()) Serial.println(pulso.getBeatsPerMinute()); delay(20); }`,
  })
  hi.inputs.hb = { value: 80 }
  hi.advance(6)
  ok(!nums(hi).length, 'limiar acima do pico do sinal (900): nenhum batimento')
})

test('KY-038: um buzzer a apitar ao lado faz disparar DO; longe ou calado não', async () => {
  const mk = (x, on) =>
    bench({
      parts: [uno({ pos: [0, 0, 30] }), part('mic', 'soundSensor', {}, { pos: [0, 0, 0] }), part('bz', 'buzzer', {}, { pos: [x, 0, 0] })],
      wires: [wire('uno.5V', 'mic.VCC'), wire(G, 'mic.GND'), wire('uno.D2', 'mic.DO'), wire('uno.D8', 'bz.+'), wire(G, 'bz.-')],
      code: `int altos = 0, n = 0;
void setup(){ Serial.begin(9600); pinMode(8, OUTPUT); digitalWrite(8, ${on ? 'HIGH' : 'LOW'}); }
void loop(){ n++; if (digitalRead(2)) altos++; if (n == 500) { Serial.println(altos); } delay(1); }`,
    })
  const perto = await mk(5, true)
  perto.advance(1)
  ok(last(perto) > 30, `buzzer ligado a 5 cm: DO dispara várias vezes em 500 leituras (${last(perto)})`)
  const calado = await mk(5, false)
  calado.advance(1)
  ok(last(calado) < 5, `buzzer desligado: DO quase sempre LOW (${last(calado)})`)
  const longe = await mk(300, true)
  longe.advance(1)
  ok(last(longe) < 5, `buzzer a 3 m: não chega para o limiar (${last(longe)})`)
})

test('DHT_U.h (DHT_Unified): getEvent / getSensor como no exemplo da Adafruit; floats impressos com 2 casas', async () => {
  const b = await bench({
    parts: [uno(), part('dht', 'dht22')],
    wires: dhtWires,
    code: `#include <Adafruit_Sensor.h>
#include <DHT.h>
#include <DHT_U.h>
DHT_Unified dht(2, DHT22);
void setup(){ Serial.begin(9600); dht.begin(); sensor_t s; dht.temperature().getSensor(&s); Serial.println(s.min_delay / 1000); Serial.println(s.name); }
void loop(){ delay(2100); sensors_event_t e; dht.temperature().getEvent(&e); Serial.println(e.temperature); dht.humidity().getEvent(&e); Serial.println(e.relative_humidity); }`,
  })
  b.advance(2.5)
  const L = b.serial.trim().split(/\s+/)
  ok(L[0] === '2000' && L[1] === 'DHT22', `getSensor: min_delay 2000 ms e nome DHT22 (${L.slice(0, 2)})`)
  ok(L[2] === '22.00' && L[3] === '50.00', `getEvent: "22.00" e "50.00" como no Arduino (${L.slice(2, 4)})`)
})

test('lcd.print(float) e Serial.print(dht.readTemperature()) mostram 2 casas mesmo com valor inteiro', async () => {
  const b = await bench({
    parts: [uno(), part('dht', 'dht22'), part('lcd', 'lcd1602')],
    wires: [...dhtWires, wire('uno.5V', 'lcd.VCC'), wire('uno.GND.2', 'lcd.GND'), wire('uno.A4', 'lcd.SDA'), wire('uno.A5', 'lcd.SCL')],
    code: `#include <LiquidCrystal_I2C.h>
#include <DHT.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
DHT dht(2, DHT22);
void setup(){ Serial.begin(9600); lcd.init(); dht.begin(); delay(2100); float t = dht.readTemperature(); lcd.print(t); Serial.println(dht.readTemperature()); }
void loop(){}`,
  })
  b.advance(3)
  ok(b.live.lcd.dd[0].trim() === '22.00', `LCD: "${b.live.lcd.dd[0].trim()}"`)
  ok(b.serial.trim() === '22.00', `Serial: "${b.serial.trim()}"`)
})

test('DS18B20: setResolution(endereço, bits) só muda esse sensor (dois no mesmo barramento)', async () => {
  const b = await bench({
    parts: [uno(), part('a', 'ds18b20'), part('b2', 'ds18b20'), part('r', 'resistor', { ohms: 4700 })],
    wires: [wire('uno.5V', 'a.VDD'), wire(G, 'a.GND'), wire('uno.D2', 'a.DQ'), wire('uno.5V', 'b2.VDD'), wire(G, 'b2.GND'), wire('uno.D2', 'b2.DQ'), wire('uno.5V', 'r.1'), wire('r.2', 'a.DQ')],
    code: `#include <OneWire.h>
#include <DallasTemperature.h>
OneWire ow(2); DallasTemperature s(&ow); DeviceAddress x, y;
void setup(){ Serial.begin(9600); s.begin(); s.getAddress(x, 0); s.getAddress(y, 1); s.setResolution(x, 9);
  Serial.println(s.getResolution(x)); Serial.println(s.getResolution(y));
  s.requestTemperatures(); Serial.println(s.getTempC(x), 4); Serial.println(s.getTempC(y), 4); }
void loop(){}`,
  })
  b.inputs.a = { value: 23.3 }
  b.inputs.b2 = { value: 23.3 }
  b.advance(2)
  const v = nums(b)
  ok(v[0] === 9 && v[1] === 12, `resoluções 9 e 12 bits (${v.slice(0, 2)})`)
  near(v[2], 23.5, 0.001, 'a 9 bits: passos de 0,5 °C')
  near(v[3], 23.3125, 0.001, 'a 12 bits: passos de 0,0625 °C')
})

test('DHTesp (ESP32): setup(pino, DHTesp::DHT22), getTempAndHumidity(), estado e NaN sem sensor', async () => {
  const code = (pin) => `#include "DHTesp.h"
DHTesp dht;
void setup(){ Serial.begin(115200); dht.setup(${pin}, DHTesp::DHT22); }
void loop(){ TempAndHumidity d = dht.getTempAndHumidity();
  Serial.print(d.temperature); Serial.print(" "); Serial.print(d.humidity); Serial.print(" ");
  Serial.print(dht.getStatusString()); Serial.print(" "); Serial.println(dht.getTemperature()); delay(2100); }`
  const wires = [wire('e.3V3', 'dht.VCC'), wire('e.GND.1', 'dht.GND'), wire('e.GPIO4', 'dht.DATA')]
  const b = await bench({ parts: [part('e', 'esp32'), part('dht', 'dht22')], wires, code: code(4) })
  b.inputs.dht = { value: 27.5, humidity: 61 }
  b.advance(5)
  ok(/27\.50 61\.00 OK 27\.50/.test(b.serial), `lê 27,5 °C e 61 % como float (${b.serial.trim().split('\n').at(-1)})`)
  const sem = await bench({ parts: [part('e', 'esp32'), part('dht', 'dht22')], wires, code: code(5) })
  sem.advance(3)
  ok(/nan nan TIMEOUT nan/.test(sem.serial), `sem sensor no pino: NaN e TIMEOUT (${sem.serial.trim().split('\n').at(-1)})`)
})
