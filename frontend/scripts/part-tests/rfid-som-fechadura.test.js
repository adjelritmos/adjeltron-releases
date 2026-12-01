// Kit RFID RC522 (biblioteca MFRC522), altifalante de 8 Ω e fechadura elétrica de 12 V.
import { bench, part, wire, test, ok, near } from '../part-bench.js'

const RC522 = (vcc = 'uno.3V3') => [wire('uno.D10', 'rc.SDA'), wire('uno.D13', 'rc.SCK'), wire('uno.D11', 'rc.MOSI'), wire('uno.D12', 'rc.MISO'), wire('uno.D9', 'rc.RST'), wire('uno.GND.1', 'rc.GND'), wire(vcc, 'rc.3.3V')]
const READ = `#include <SPI.h>
#include <MFRC522.h>
MFRC522 rfid(10, 9);
MFRC522::MIFARE_Key key;
void setup() { Serial.begin(9600); SPI.begin(); rfid.PCD_Init(); for (byte i = 0; i < 6; i++) key.keyByte[i] = 0xFF; }
void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  for (byte i = 0; i < rfid.uid.size; i++) { Serial.print(rfid.uid.uidByte[i] < 0x10 ? "0" : ""); Serial.print(rfid.uid.uidByte[i], HEX); }
  Serial.println();
  byte d[16] = {'A','D','J','E','L',0,0,0,0,0,0,0,0,0,0,0};
  byte b[18]; byte n = 18;
  if (rfid.PCD_Authenticate(MFRC522::PICC_CMD_MF_AUTH_KEY_A, 5, &key, &(rfid.uid)) == MFRC522::STATUS_OK && rfid.MIFARE_Write(5, d, 16) == MFRC522::STATUS_OK && rfid.MIFARE_Read(5, b, &n) == MFRC522::STATUS_OK) {
    for (byte i = 0; i < 5; i++) Serial.print((char)b[i]);
    Serial.println();
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}`

test('RC522: lê o UID do cartão encostado e grava/lê um bloco; o porta-chaves tem outro UID', async () => {
  const b = await bench({ parts: [part('uno', 'arduino'), part('rc', 'mfrc522'), part('card', 'rfidCard', {}, { pos: [60, 0, 0] }), part('tag', 'rfidTag', {}, { pos: [80, 0, 0] })], wires: RC522(), code: READ })
  b.advance(0.5)
  ok(!b.serial.trim(), `sem cartão perto não lê nada (${b.serial.trim()})`)
  b.inputs.card = { on: true }
  b.advance(0.5)
  ok(/E2917D4A\s+ADJEL/.test(b.serial), `cartão: UID e o bloco gravado (${b.serial.trim()})`)
  // com PICC_HaltA() o cartão parado em cima do leitor só se lê uma vez
  b.advance(0.5)
  ok((b.serial.match(/E2917D4A/g) || []).length === 1, 'o mesmo cartão parado só é lido uma vez (HALT)')
  b.inputs.card = { on: false }
  b.inputs.tag = { on: true }
  b.advance(0.5)
  ok(/A35F1C0B/.test(b.serial), `porta-chaves: outro UID (${b.serial.trim()})`)
})

test('RC522: cartão arrastado para cima da antena (posição no mundo) e o UID escolhido no painel', async () => {
  const b = await bench({ parts: [part('uno', 'arduino'), part('rc', 'mfrc522', {}, { pos: [30, 0, 0] }), part('card', 'rfidCard', { uid: '01 02 03 04' }, { pos: [30.75, 1.2, 0] })], wires: RC522(), code: READ })
  b.advance(0.5)
  ok(/01020304/.test(b.serial), `cartão a ~1 cm da antena é lido (${b.serial.trim()})`)
})

test('RC522: 5 V no pino 3.3V é erro (e queima); sem alimentação avisa', async () => {
  const b = await bench({ parts: [part('uno', 'arduino'), part('rc', 'mfrc522')], wires: RC522('uno.5V') })
  ok(b.diagnose().issues.some((i) => i.level === 'error' && /3,3 V/.test(i.msg)), 'erro no diagnóstico')
  b.advance(4)
  ok(b.engine.circuit.st.rc.damaged, 'o RC522 queima')
})

test('Altifalante: tone() com 100 Ω e com transístor (mais alto); direto no pino avisa', async () => {
  const tone = 'void setup(){ tone(8, 440); } void loop(){}'
  const a = await bench({ parts: [part('uno', 'arduino'), part('r', 'resistor', { ohms: 100 }), part('sp', 'speaker')], wires: [wire('uno.D8', 'r.1'), wire('r.2', 'sp.+'), wire('sp.-', 'uno.GND.1')], code: tone })
  a.advance(0.2)
  ok(a.live.sp.freq === 440, `440 Hz (${a.live.sp.freq})`)
  const t = await bench({ parts: [part('uno', 'arduino'), part('rb', 'resistor', { ohms: 1000 }), part('q', 'bc547'), part('sp', 'speaker')], wires: [wire('uno.D8', 'rb.1'), wire('rb.2', 'q.B'), wire('q.E', 'uno.GND.1'), wire('uno.5V', 'sp.+'), wire('sp.-', 'q.C')], code: tone })
  t.advance(0.2)
  ok(t.live.sp.freq === 440 && t.live.sp.vol > a.live.sp.vol * 3, `transístor: ${t.live.sp.vol} contra ${a.live.sp.vol}`)
  const d = await bench({ parts: [part('uno', 'arduino'), part('sp', 'speaker')], wires: [wire('uno.D8', 'sp.+'), wire('sp.-', 'uno.GND.1')], code: tone })
  ok(d.diagnose().issues.some((i) => /150 mA/.test(i.msg)), 'aviso de ligação direta ao pino')
})

test('Fechadura 12 V: abre com o MOSFET (0,5 A), tranca sem corrente; avisos de díodo e de ligação direta', async () => {
  const parts = [part('uno', 'arduino'), part('ps', 'benchPsu', { volts: 12, ilim: 2, out: 1 }), part('L', 'fechaduraEletrica'), part('M', 'irfz44n'), part('D', 'diode')]
  const wires = [wire('ps.+', 'L.+'), wire('L.-', 'M.D'), wire('M.S', 'uno.GND.1'), wire('ps.-', 'uno.GND.1'), wire('uno.D7', 'M.G'), wire('D.K', 'L.+'), wire('D.A', 'L.-')]
  const b = await bench({ parts, wires, code: 'void setup(){ pinMode(7, OUTPUT); digitalWrite(7, HIGH); delay(1000); digitalWrite(7, LOW); } void loop(){}' })
  b.advance(0.5)
  ok(b.live.L.open && b.live.L.x === 1, 'aberta com o pino HIGH')
  near(b.live.L.i, 0.5, 0.05, 'corrente da bobina')
  b.advance(1)
  ok(!b.live.L.open && b.live.L.x === 0, 'trancada com o pino LOW')
  ok(!b.diagnose().issues.some((i) => /díodo/.test(i.msg)), 'com o 1N4007: sem aviso')
  const s = await bench({ parts: [part('uno', 'arduino'), part('L', 'fechaduraEletrica')], wires: [wire('uno.D7', 'L.+'), wire('L.-', 'uno.GND.1')] })
  ok(s.diagnose().issues.some((i) => i.level === 'error' && /0,5 A/.test(i.msg)), 'erro de ligação direta ao pino')
})
