// Ensaios dos sensores de inércia, posição e tempo contra o mundo 3D (orientação e posição reais
// da peça, não só os controlos do painel) e contra as bibliotecas habituais (RTClib: aritmética de
// datas, alarmes do DS3231, CH e RAM do DS1307).
import { bench, part, wire, test, near, ok } from '../part-bench.js'

const UNO = () => part('uno', 'arduino')
const i2cW = (id, vcc = 'VCC', sup = '5V') => [wire(`uno.${sup}`, `${id}.${vcc}`), wire('uno.GND.1', `${id}.GND`), wire('uno.A4', `${id}.SDA`), wire('uno.A5', `${id}.SCL`)]
const nums = (b, key) => {
  const m = [...b.serial.matchAll(new RegExp(`\\b${key}=([^\\r\\n]*)`, 'g'))].pop()
  ok(m, `o sketch não imprimiu "${key}=": "${b.serial.slice(-300)}" avisos: ${b.warnings.slice(0, 3).join(' | ')}`)
  return m[1].split(',').map(Number)
}
const same = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg}: esperado ${JSON.stringify(want)}, obtido ${JSON.stringify(got)}`)

const MPU = `#include <Wire.h>
int16_t rd16() { int16_t h = Wire.read(); return (h << 8) | Wire.read(); }
void setup(){ Serial.begin(115200); Wire.begin();
  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();
  Wire.beginTransmission(0x68); Wire.write(0x1B); Wire.write(0x18); Wire.endTransmission(); }
void loop(){
  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 14);
  int16_t ax = rd16(), ay = rd16(), az = rd16(), t = rd16(), gx = rd16(), gy = rd16(), gz = rd16();
  Serial.print("a="); Serial.print(ax); Serial.print(","); Serial.print(ay); Serial.print(","); Serial.println(az);
  Serial.print("g="); Serial.print(gx / 16.4); Serial.print(","); Serial.print(gy / 16.4); Serial.print(","); Serial.println(gz / 16.4);
  delay(50); }`

test('MPU6050 montado de lado (sem física do browser): a gravidade sai no eixo Y do chip, não no Z', async () => {
  const b = await bench({ parts: [UNO(), part('u', 'mpu6050', {}, { rot: [90, 0, 0] })], wires: i2cW('u'), code: MPU })
  b.advance(0.5)
  const [ax, ay, az] = nums(b, 'a')
  near(Math.abs(ay), 16384, 400, '|Y| = 1 g de lado')
  near(az, 0, 400, 'Z de lado')
  near(ax, 0, 400, 'X de lado')
  const b2 = await bench({ parts: [UNO(), part('u', 'mpu6050', {}, { rot: [180, 0, 0] })], wires: i2cW('u'), code: MPU })
  b2.advance(0.5)
  near(nums(b2, 'a')[2], -16384, 400, 'de pernas para o ar: Z = −1 g')
})

test('MPU6050 no braço de um servo: o giroscópio mede a rotação da junta (eixo Z do chip)', async () => {
  const SERVO = MPU.replace('#include <Wire.h>', '#include <Wire.h>\n#include <Servo.h>\nServo s;').replace('Wire.begin();', 'Wire.begin(); s.attach(9); s.write(0); delay(1500); s.write(180);')
  const b = await bench({
    parts: [UNO(), part('srv', 'servo'), part('u', 'mpu6050', {}, { parent: { id: 'srv', mount: 'horn' } })],
    wires: [...i2cW('u'), wire('uno.5V', 'srv.VCC'), wire('uno.GND.2', 'srv.GND'), wire('uno.D9', 'srv.SIG')],
    code: SERVO,
  })
  b.advance(1.62)
  const gz = nums(b, 'g')[2]
  ok(Math.abs(gz) > 150, `a rodar o servo o giroscópio devia medir centenas de °/s em Z: ${gz}`)
  b.advance(1)
  near(nums(b, 'g')[2], 0, 5, 'parado: só o desvio')
})

test('ADXL345 inclinado 90° (sem física): 1 g segundo Y do chip', async () => {
  const code = `#include <Wire.h>
#include <Adafruit_ADXL345_U.h>
Adafruit_ADXL345_Unified a = Adafruit_ADXL345_Unified(1);
void setup(){ Serial.begin(115200); a.begin(); }
void loop(){ sensors_event_t e; a.getEvent(&e); Serial.print("a="); Serial.print(e.acceleration.x); Serial.print(","); Serial.print(e.acceleration.y); Serial.print(","); Serial.println(e.acceleration.z); delay(50); }`
  const b = await bench({ parts: [UNO(), part('u', 'adxl345', {}, { rot: [90, 0, 0] })], wires: i2cW('u'), code })
  b.advance(0.5)
  const [x, y, z] = nums(b, 'a')
  near(Math.abs(y), 9.8, 0.5, '|Y|')
  near(z, 0, 0.5, 'Z')
  near(x, 0, 0.5, 'X')
})

const HMC = `#include <Wire.h>
#include <Adafruit_HMC5883_U.h>
Adafruit_HMC5883_Unified mag = Adafruit_HMC5883_Unified(12345);
void setup(){ Serial.begin(115200); mag.begin(); }
void loop(){ sensors_event_t e; mag.getEvent(&e); float h = atan2(e.magnetic.y, e.magnetic.x) * 180 / PI; if (h < 0) h += 360; Serial.print("h="); Serial.println(h); delay(100); }`

test('HMC5883L: o rumo segue a orientação real da peça (norte = +x do mundo, rumo cresce para leste)', async () => {
  for (const [yaw, want] of [[0, 0], [90, 270], [-90, 90], [180, 180]]) {
    const b = await bench({ parts: [UNO(), part('u', 'hmc5883l', {}, { rot: [0, yaw, 0] })], wires: i2cW('u'), code: HMC, inputs: { u: { value: 0 } } })
    b.advance(0.5)
    const h = nums(b, 'h')[0]
    const d = ((h - want + 540) % 360) - 180
    near(d, 0, 4, `peça rodada ${yaw}° → rumo ${want}°`)
  }
  // o controlo "Rumo" soma-se (rodar a peça à mão)
  const b = await bench({ parts: [UNO(), part('u', 'hmc5883l', {}, { rot: [0, -90, 0] })], wires: i2cW('u'), code: HMC, inputs: { u: { value: 30 } } })
  b.advance(0.5)
  near(nums(b, 'h')[0], 120, 4, '90° (peça) + 30° (controlo)')
})

test('QMC5883L (QMC5883LCompass): azimute com a peça rodada', async () => {
  const code = `#include <QMC5883LCompass.h>
QMC5883LCompass c;
void setup(){ Serial.begin(115200); c.init(); }
void loop(){ c.read(); Serial.print("h="); Serial.println(c.getAzimuth()); delay(100); }`
  const b = await bench({ parts: [UNO(), part('u', 'qmc5883l', {}, { rot: [0, -90, 0] })], wires: i2cW('u'), code, inputs: { u: { value: 0 } } })
  b.advance(0.5)
  const h = nums(b, 'h')[0]
  near(((h - 90 + 540) % 360) - 180, 0, 4, 'X a apontar para leste')
})

test('Tilt SW-520D: abre quando a peça está mesmo inclinada no 3D (> 45°), fecha direito', async () => {
  const code = `void setup(){ Serial.begin(115200); pinMode(2, INPUT_PULLUP); }
void loop(){ Serial.print("t="); Serial.println(digitalRead(2)); delay(20); }`
  const run = async (rot) => {
    const b = await bench({ parts: [UNO(), part('t', 'tilt', {}, { rot })], wires: [wire('uno.D2', 't.1'), wire('uno.GND.1', 't.2')], code })
    b.advance(0.3)
    return nums(b, 't')[0]
  }
  same(await run([0, 0, 0]), [0][0], 'direito: fechado (LOW)')
  same(await run([30, 0, 0]), [0][0], 'a 30°: ainda fechado')
  same(await run([70, 0, 0]), [1][0], 'a 70°: aberto (HIGH)')
  same(await run([180, 0, 0]), [1][0], 'de pernas para o ar: aberto')
})

test('GPS NEO-6M: a posição anda com a peça no mundo (100 m para norte → +0,0009° de latitude)', async () => {
  const code = `#include <SoftwareSerial.h>
#include <TinyGPS++.h>
SoftwareSerial ss(4, 3);
TinyGPSPlus gps;
void setup(){ Serial.begin(115200); ss.begin(9600); }
void loop(){ while (ss.available()) gps.encode(ss.read());
  if (gps.location.isUpdated()) { Serial.print("p="); Serial.print(gps.location.lat(), 6); Serial.print(","); Serial.print(gps.location.lng(), 6); Serial.print(","); Serial.println(gps.speed.kmph()); } }`
  const b = await bench({
    parts: [UNO(), part('g', 'gpsNeo6m', { fixTime: 0, escala: 100 })],
    wires: [wire('uno.5V', 'g.VCC'), wire('uno.GND.1', 'g.GND'), wire('uno.D4', 'g.TX')],
    code,
  })
  b.advance(2.6)
  const [lat0, lon0] = nums(b, 'p')
  // a peça (montagem livre) deslocada 100 cm para +x (norte) pela física: × escala 100 = 100 m
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1]
  b.engine.setWorld({ bodies: { g: m } })
  b.advance(2.2)
  const [lat1, lon1] = nums(b, 'p')
  near((lat1 - lat0) * 1e6, (100 / 111320) * 1e6, 40, 'Δlat (µ°)')
  near((lon1 - lon0) * 1e6, 0, 40, 'Δlon (µ°)')
})

const RTC = (type) => `#include <Wire.h>
#include <RTClib.h>
${type} rtc;
void setup(){ Serial.begin(115200); rtc.begin();
  rtc.adjust(DateTime(2024, 2, 28, 23, 59, 50));
  DateTime a = rtc.now();
  DateTime b = a + TimeSpan(1, 0, 0, 20);
  TimeSpan d = b - a;
  Serial.print("ts="); Serial.println(b.timestamp());
  Serial.print("n="); Serial.print(d.totalseconds()); Serial.print(","); Serial.print(a < b); Serial.print(","); Serial.println(a.dayOfTheWeek());
  Serial.print("hm="); Serial.println(rtc.now().timestamp(DateTime::TIMESTAMP_TIME));
}
void loop(){}`

test('RTClib: DateTime + TimeSpan, DateTime − DateTime, comparação e timestamp (ano bissexto)', async () => {
  const b = await bench({ parts: [UNO(), part('r', 'ds3231')], wires: i2cW('r'), code: RTC('RTC_DS3231') })
  b.advance(0.5)
  ok(b.serial.includes('ts=2024-03-01T00:00:10'), `28/02/2024 23:59:50 + 1 dia 20 s = 01/03 00:00:10: "${b.serial}"`)
  same(nums(b, 'n'), [86420, 1, 3], 'segundos da diferença, a < b, quarta-feira')
})

test('DS3231 (RTClib): alarme 1 por segundos dispara, fica até clearAlarm(); modos diferentes do alarme 2', async () => {
  const code = `#include <Wire.h>
#include <RTClib.h>
RTC_DS3231 rtc;
void setup(){ Serial.begin(115200); rtc.begin(); rtc.adjust(DateTime(2024, 5, 1, 7, 0, 0));
  rtc.setAlarm1(DateTime(2024, 5, 1, 7, 0, 3), DS3231_A1_Second);
  rtc.setAlarm2(DateTime(2024, 5, 1, 7, 1, 0), DS3231_A2_Minute); }
void loop(){ Serial.print("al="); Serial.print(rtc.alarmFired(1)); Serial.print(","); Serial.println(rtc.alarmFired(2)); delay(500); }`
  const b = await bench({ parts: [UNO(), part('r', 'ds3231')], wires: i2cW('r'), code })
  b.advance(1.5)
  same(nums(b, 'al'), [0, 0], 'antes das 7:00:03')
  b.advance(2.5)
  same(nums(b, 'al'), [1, 0], 'depois das 7:00:03 (A1F fica a 1)')
  b.advance(57.5)
  same(nums(b, 'al'), [1, 1], 'às 7:01:00 o alarme 2 também')
})

test('DS1307 (RTClib + Wire): bit CH pára o relógio (isrunning = 0); RAM com pilha por readnvram/writenvram', async () => {
  const code = `#include <Wire.h>
#include <RTClib.h>
RTC_DS1307 rtc;
void setup(){ Serial.begin(115200); rtc.begin(); rtc.adjust(DateTime(2024, 1, 1, 12, 0, 0));
  rtc.writenvram(5, 0xAB);
  Wire.beginTransmission(0x68); Wire.write(0); Wire.write(0x80); Wire.endTransmission(); // CH = 1
  delay(3000);
  Serial.print("r="); Serial.print(rtc.isrunning()); Serial.print(","); Serial.print(rtc.now().second()); Serial.print(","); Serial.println(rtc.readnvram(5));
  rtc.adjust(DateTime(2024, 1, 1, 12, 0, 0));
  delay(2000);
  Serial.print("s="); Serial.print(rtc.isrunning()); Serial.print(","); Serial.println(rtc.now().second()); }
void loop(){}`
  const b = await bench({ parts: [UNO(), part('r', 'ds1307')], wires: i2cW('r', '5V'), code })
  b.advance(5.5)
  same(nums(b, 'r'), [0, 0, 171], 'parado: isrunning 0, segundos não andam, RAM guardada')
  const [run, sec] = nums(b, 's')
  same(run, 1, 'adjust() volta a pôr o relógio a andar')
  near(sec, 2, 1, 'segundos a andar outra vez')
})
