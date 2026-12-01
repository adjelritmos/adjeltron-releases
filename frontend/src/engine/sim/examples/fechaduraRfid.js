// Fechadura RFID: leitor RC522 + cartão (autorizado) e porta-chaves (não autorizado), fechadura
// elétrica de 12 V comandada por um módulo de relé (com o díodo de roda livre) e um altifalante
// que dá o bip de "aberto" ou o som de "negado".
import { H } from '../examples.js'

const { part, plug, mesa, assentar, fios, arduino, RED, BLK, COR } = H
const at = (t0, t1, fn) => ({ t0, t1, fn })

const CODE_FECHADURA_RFID = `// ==========================================
//  Fechadura RFID com altifalante
//  - aproxime o cartão branco (autorizado): dois bips e a
//    fechadura abre 3 s
//  - o porta-chaves azul não está na lista: som grave de
//    "negado" e a porta continua trancada
//  RC522 (SPI, 3,3 V): SDA → D10, SCK → D13, MOSI → D11,
//  MISO → D12, RST → D9, 3.3V → 3V3, GND → GND
//  Relé (IN → D7) liga os 12 V da fonte à fechadura; díodo
//  1N4007 em paralelo com a bobina. Altifalante: D8 → 100 Ω.
// ==========================================
#include <SPI.h>
#include <MFRC522.h>

const int SS_PIN = 10;
const int RST_PIN = 9;
const int RELE = 7;
const int ALTIFALANTE = 8;
const unsigned long ABERTA_MS = 3000;   // a fechadura é de serviço intermitente: poucos segundos

MFRC522 rfid(SS_PIN, RST_PIN);

// cartões com acesso (UID de 4 bytes): o cartão branco do kit
const byte AUTORIZADOS[][4] = {
  { 0xE2, 0x91, 0x7D, 0x4A },
};
const int N_AUTORIZADOS = sizeof(AUTORIZADOS) / 4;

bool autorizado(byte *uid) {
  for (int k = 0; k < N_AUTORIZADOS; k++) {
    bool igual = true;
    for (int i = 0; i < 4; i++)
      if (uid[i] != AUTORIZADOS[k][i]) igual = false;
    if (igual) return true;
  }
  return false;
}

void bipOk() {
  tone(ALTIFALANTE, 1319, 120);
  delay(150);
  tone(ALTIFALANTE, 1760, 220);
  delay(250);
}

void somNegado() {
  tone(ALTIFALANTE, 196, 600);
  delay(650);
}

void setup() {
  Serial.begin(9600);
  pinMode(RELE, OUTPUT);
  digitalWrite(RELE, LOW);              // trancada
  SPI.begin();
  rfid.PCD_Init();
  Serial.println("Fechadura RFID pronta: aproxime um cartao");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  Serial.print("Cartao:");
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(rfid.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();

  if (autorizado(rfid.uid.uidByte)) {
    Serial.println("Acesso permitido: a abrir");
    bipOk();
    digitalWrite(RELE, HIGH);           // relé fecha: 12 V na fechadura, o trinco recolhe
    delay(ABERTA_MS);
    digitalWrite(RELE, LOW);
    Serial.println("Trancada outra vez");
  } else {
    Serial.println("Acesso negado");
    somNegado();
  }
  rfid.PICC_HaltA();                    // o mesmo cartão só volta a contar depois de o afastar
  rfid.PCD_StopCrypto1();
}
`

function buildFechaduraRfid() {
  // mini breadboard do lado do Arduino (resistência do altifalante) e outra do lado dos 12 V
  // (díodo de roda livre da fechadura e distribuição da fonte)
  const bb = mesa(part('bbm', 'breadboardMini'), 150, 300)
  const bb12 = mesa(part('bb12', 'breadboardMini'), -560, 160)
  const parts = assentar([
    arduino(),
    mesa(part('rc', 'mfrc522'), 90, -400),
    mesa(part('card', 'rfidCard'), 420, -420),
    mesa(part('tag', 'rfidTag'), 420, -190),
    mesa(part('rel', 'relay'), -330, -60, 180),
    mesa(part('L', 'fechaduraEletrica'), -640, -60, 180),
    mesa(part('chapa', 'chapaFechadura'), -905, -60),
    mesa(part('ps', 'benchPsu', { config: { volts: 12, ilim: 1, out: 1 } }), -560, 400),
    bb,
    bb12,
    // resistência de 100 Ω em série com o altifalante (colunas 4 → 8)
    plug(part('r', 'resistor', { config: { ohms: 100 } }), bb, '1', '4c'),
    mesa(part('sp', 'speaker'), 400, 300),
    // 1N4007 em paralelo com a bobina: cátodo (risco) do lado do + (coluna 5), ânodo na coluna 1
    plug(part('d1', 'diode'), bb12, 'K', '5c'),
  ])
  const W = fios(parts)
  const [x33] = W.at('uno', '3V3')
  const wires = [
    // RC522 por SPI (sobe e entra pela esquerda do módulo)
    W('uno', 'D10', 'rc', 'SDA', COR.amarelo, { y: -150, x: -95 }),
    W('uno', 'D13', 'rc', 'SCK', COR.laranja, { y: -138, x: -88 }),
    W('uno', 'D11', 'rc', 'MOSI', COR.azul, { y: -126, x: -81 }),
    W('uno', 'D12', 'rc', 'MISO', COR.verde, { y: -114, x: -74 }),
    W('uno', 'D9', 'rc', 'RST', COR.roxo, { y: -162, x: -67 }),
    W('uno', 'GND.1', 'rc', 'GND', BLK, { y: -108, x: -102 }),
    W('uno', '3V3', 'rc', '3.3V', RED, [[x33, 120], [-160, 120], [-160, -344]]),
    // relé: VCC e GND do 5V do Arduino, IN no D7
    W('uno', 'D7', 'rel', 'IN', COR.roxo, { y: -175, x: -200 }),
    W('uno', '5V', 'rel', 'VCC', RED, { y: 132, x: -190 }),
    W('uno', 'GND.2', 'rel', 'GND', BLK, { y: 144, x: -180 }),
    // 12 V: + da fonte → COM do relé; NO → + da fechadura (coluna 5); − da fechadura e da fonte (coluna 1)
    W('ps', '+', 'rel', 'COM', RED, { x: -400 }),
    W('rel', 'NO', 'bb12', '5a', RED, { x: -432 }),
    W('bb12', '5e', 'L', '+', RED),
    W('L', '-', 'bb12', '1a', BLK),
    W('bb12', '1e', 'ps', '-', BLK),
    // altifalante: D8 → 100 Ω → + ; − ao GND
    W('uno', 'D8', 'bbm', '4a', COR.laranja, { y: 170 }),
    W('bbm', '8a', 'sp', '+', COR.laranja),
    W('sp', '-', 'uno', 'GND.3', BLK, { y: 190 }),
  ]
  return { parts, wires }
}

export const PRESETS = {
  fechaduraRfid: {
    name: 'Fechadura RFID com altifalante (RC522 + fechadura 12 V)',
    cat: 'Projetos',
    track: 'mesa',
    build: buildFechaduraRfid,
    code: CODE_FECHADURA_RFID,
    scenario: {
      // o porta-chaves (não autorizado) e depois o cartão branco (autorizado) encostados ao leitor
      inputs: [at(0.6, 1.0, (I) => (I.tag = { on: true })), at(1.8, 2.2, (I) => (I.card = { on: true }))],
      release: (I) => ((I.tag = { on: false }), (I.card = { on: false })),
      check: (S) => {
        const aberta = S.samples.some((s) => s.live.L?.open)
        const neg = /Acesso negado/.test(S.serial)
        const ok = /Acesso permitido/.test(S.serial)
        return aberta && neg && ok && S.freqSeen.sp > 0 ? `porta-chaves negado, cartão abriu a fechadura (${Math.round(S.samples.find((s) => s.live.L?.open).live.L.i * 1000)} mA); altifalante até ${S.freqSeen.sp} Hz` : null
      },
    },
  },
}
