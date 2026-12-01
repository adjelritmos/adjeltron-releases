// Exemplos das peças e placas vindas do catálogo do Velxio: LCD 20×4 paralelo, voltímetro e
// amperímetro, EEPROM I2C 24LC256, conversor MCP3008, registo CD4094, ATtiny85 e STM32 Blue Pill.
import { H } from '../examples.js'

const { part, fios, plug, mesa, assentar, ledChain, railAt, alimentar, arduino, breadboard, RED, BLK, COR } = H
const at = (t0, t1, fn) => ({ t0, t1, fn })
// peça pousada na mesa na posição 2D (x, y) — como H.arduino()
const pos = (p, x, y, rot = 0) => ((p.sch = { x, y, rot }), (p.pos = [x / 30, 0, y / 30]), (p.rot = [0, -rot, 0]), p)

// ---------------- LCD 20×4 paralelo ----------------
const CODE_LCD20X4 = `// LCD 20x4 paralelo (HD44780) com a LiquidCrystal
// RS D12, E D11, D4-D7 nos pinos 5, 4, 3, 2. Contraste: V0 ao GND.
#include <LiquidCrystal.h>
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

void setup() {
  lcd.begin(20, 4);
  lcd.setCursor(0, 0); lcd.print("adjeltron  LCD 20x4");
  lcd.setCursor(0, 1); lcd.print("4 linhas, 20 colunas");
}

void loop() {
  lcd.setCursor(0, 2);
  lcd.print("Tempo: ");
  lcd.print(millis() / 1000);
  lcd.print(" s   ");
  lcd.setCursor(0, 3);
  lcd.print(analogRead(A0) > 512 ? "A0 alto " : "A0 baixo");
  delay(200);
}
`
function buildLcd20x4() {
  const parts = [pos(part('uno', 'arduino'), 0, 0), pos(part('lcd', 'lcd2004p'), 420, -60)]
  const W = fios(parts)
  const wires = [
    W('lcd', 'VSS', 'uno', 'GND.1', BLK),
    W('lcd', 'VDD', 'uno', '5V', RED),
    W('lcd', 'V0', 'uno', 'GND.2', BLK),
    W('lcd', 'RW', 'uno', 'GND.2', BLK),
    W('lcd', 'A', 'uno', '5V', RED),
    W('lcd', 'K', 'uno', 'GND.1', BLK),
    W('lcd', 'RS', 'uno', 'D12', COR.amarelo),
    W('lcd', 'E', 'uno', 'D11', COR.laranja),
    W('lcd', 'D4', 'uno', 'D5', COR.verde),
    W('lcd', 'D5', 'uno', 'D4', COR.azul),
    W('lcd', 'D6', 'uno', 'D3', COR.roxo),
    W('lcd', 'D7', 'uno', 'D2', COR.ciano),
  ]
  return { parts, wires }
}

// ---------------- voltímetro e amperímetro ----------------
const CODE_MEDIDORES = `// Medir um LED: o amperímetro fica EM SÉRIE (mede a corrente que passa)
// e o voltímetro EM PARALELO com o LED (mede a tensão nos terminais dele).
// O brilho muda com PWM no pino 9: o voltímetro e o amperímetro mostram o valor médio.
void setup() {
  pinMode(9, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  for (int b = 0; b <= 255; b += 51) {
    analogWrite(9, b);
    Serial.print("PWM ");
    Serial.println(b);
    delay(700);
  }
}
`
function buildMedidores() {
  // resistência e LED na breadboard (LED: ânodo na coluna 12, cátodo na 13; a resistência atravessa o
  // canal na coluna 12); os aparelhos ficam na mesa ao lado, com as pontas de prova nos furos
  const bb = breadboard()
  const parts = assentar([
    arduino(),
    breadboard(),
    ...ledChain(bb, 'led', 12, 'green'),
    pos(part('am', 'amperimetro'), 330, -170),
    pos(part('vm', 'voltimetro'), 330, -420),
  ])
  // (ids de sempre: o LED é 'led' e a resistência 'r')
  for (const p of parts) if (p.id === 'r_led') p.id = 'r'
  const W = fios(parts)
  const wires = [
    ...alimentar(W),
    // amperímetro EM SÉRIE: D9 → + … − → resistência (metade de baixo da coluna 12)
    W('uno', 'D9', 'am', '+', COR.laranja),
    W('am', '-', 'bb', '12j', RED),
    // cátodo ao − de cima
    W('bb', '13a', 'bb', railAt('tn', 13), BLK),
    // voltímetro EM PARALELO com o LED: + no ânodo (coluna 12, em cima), − no cátodo (no − de cima,
    // onde o cátodo está ligado)
    W('vm', '+', 'bb', '12a', RED),
    W('vm', '-', 'bb', railAt('tn', 20), BLK),
  ]
  return { parts, wires }
}

// ---------------- EEPROM I2C ----------------
const CODE_EEPROM = `// EEPROM I2C 24LC256: conta quantas vezes a placa arrancou.
// O contador fica na EEPROM externa (não se perde sem alimentação nem entre simulações).
#include <Wire.h>
#include <I2C_eeprom.h>

I2C_eeprom memoria(0x50, I2C_DEVICESIZE_24LC256);

void setup() {
  Serial.begin(9600);
  Wire.begin();
  memoria.begin();
  if (!memoria.isConnected()) {
    Serial.println("EEPROM nao encontrada!");
    return;
  }
  // 4 bytes no endereço 0 (0xFFFFFFFF = memória nova, ainda por escrever)
  unsigned long n = 0;
  for (int i = 0; i < 4; i++) n |= (unsigned long)memoria.readByte(i) << (8 * i);
  if (n == 0xFFFFFFFF) n = 0;
  n++;
  for (int i = 0; i < 4; i++) memoria.writeByte(i, (n >> (8 * i)) & 0xFF);
  Serial.print("Arranque numero ");
  Serial.println(n);
  // texto guardado a partir do endereço 100
  char msg[] = "Ola da EEPROM";
  memoria.writeBlock(100, (uint8_t*)msg, sizeof(msg));
  char lido[20];
  memoria.readBlock(100, (uint8_t*)lido, sizeof(msg));
  Serial.print("Lido: ");
  Serial.println(lido);
}

void loop() {}
`
function buildEeprom() {
  // 24LC256 (DIP-8) a atravessar o canal: em cima VCC, WP, SCL, SDA (colunas 14–17), em baixo
  // A0, A1, A2, GND — endereço 0x50 com A0–A2 ao GND; WP ao GND (escrita livre)
  const bb = breadboard()
  const C = 14
  const parts = assentar([arduino(), breadboard(), plug(part('ee', 'eeprom24'), bb, 'VCC', `${C}e`)])
  const W = fios(parts)
  const wires = [
    ...alimentar(W, { v5: true, topV5: true }),
    W('bb', `${C}a`, 'bb', railAt('tp', C), RED), // VCC
    W('bb', `${C + 1}a`, 'bb', railAt('tn', C + 1), BLK), // WP
    W('bb', `${C + 2}b`, 'uno', 'A5', COR.verde, { x: 230 }), // SCL
    W('bb', `${C + 3}b`, 'uno', 'A4', COR.azul, { x: 238 }), // SDA
    ...[0, 1, 2, 3].map((k) => W('bb', `${C + k}j`, 'bb', railAt('bn', C + k), BLK)), // A0, A1, A2, GND
  ]
  return { parts, wires }
}

// ---------------- MCP3008 ----------------
const CODE_MCP3008 = `// MCP3008: mais 8 entradas analógicas de 10 bits por SPI.
// Dois potenciómetros nos canais 0 e 1 (rode-os no painel "Controlos").
#include <SPI.h>
#include <Adafruit_MCP3008.h>

Adafruit_MCP3008 adc;

void setup() {
  Serial.begin(9600);
  adc.begin(10); // CS no pino 10 (SPI por hardware: D13, D12, D11)
}

void loop() {
  int a = adc.readADC(0);
  int b = adc.readADC(1);
  Serial.print("CH0 = ");
  Serial.print(a);
  Serial.print("   CH1 = ");
  Serial.print(b);
  Serial.print("   (");
  Serial.print(a * 5.0 / 1024, 2);
  Serial.println(" V)");
  delay(300);
}
`
function buildMcp3008() {
  // MCP3008 (DIP-16) a atravessar o canal nas colunas 4–11: em cima VDD, VREF, AGND, CLK, DOUT, DIN,
  // CS, DGND; em baixo CH0…CH7. Dois potenciómetros com os pinos na fila f (colunas 16–18 e 22–24) e
  // o corpo virado para o canal: as pontas ao + e ao − de baixo e o cursor ao CH0 / CH1
  const bb = breadboard()
  const C = 4
  const parts = assentar([
    arduino(),
    breadboard(),
    plug(part('adc', 'mcp3008'), bb, 'VDD', `${C}e`),
    plug(part('p0', 'pot', { config: { value: 0.3 } }), bb, 'A', '16f'),
    plug(part('p1', 'pot', { config: { value: 0.8 } }), bb, 'A', '22f'),
  ])
  const W = fios(parts)
  const wires = [
    ...alimentar(W, { v5: true, topV5: true }),
    W('bb', `${C}a`, 'bb', railAt('tp', C), RED), // VDD
    W('bb', `${C + 1}a`, 'bb', railAt('tp', C + 1), RED), // VREF
    W('bb', `${C + 2}a`, 'bb', railAt('tn', C + 2), BLK), // AGND
    W('bb', `${C + 7}a`, 'bb', railAt('tn', C + 7), BLK), // DGND
    // SPI: CLK, DOUT, DIN, CS ao Arduino (pela direita da breadboard)
    ...[['D13', 3, COR.amarelo], ['D12', 4, COR.verde], ['D11', 5, COR.azul], ['D10', 6, COR.laranja]].map(([pin, k, cor], i) => W('bb', `${C + k}b`, 'uno', pin, cor, [[W.at('bb', `${C + k}b`)[0], -432 - i * 8], [230 + i * 8, -432 - i * 8], [230 + i * 8, -150 + i * 6], [W.at('uno', pin)[0], -150 + i * 6]])),
    // potenciómetros: A ao −, B ao +, cursor ao canal
    ...[[16, C, 'h'], [22, C + 1, 'i']].flatMap(([col, ch, row]) => [
      W('bb', `${col}j`, 'bb', railAt('bn', col), BLK),
      W('bb', `${col + 2}j`, 'bb', railAt('bp', col + 2), RED),
      W('bb', `${ch}${row}`, 'bb', `${col + 1}${row}`, COR.roxo),
    ]),
  ]
  return { parts, wires }
}

// ---------------- CD4094 ----------------
const CODE_CD4094 = `// CD4094: 8 LEDs com 3 pinos (como o 74HC595, mas o latch é o STROBE).
const int DADOS = 11, RELOGIO = 12, STROBE = 8;

void mostra(byte v) {
  digitalWrite(STROBE, LOW);           // as saídas ficam paradas
  shiftOut(DADOS, RELOGIO, MSBFIRST, v);
  digitalWrite(STROBE, HIGH);          // passam para as saídas
}

void setup() {
  pinMode(DADOS, OUTPUT);
  pinMode(RELOGIO, OUTPUT);
  pinMode(STROBE, OUTPUT);
}

void loop() {
  for (int i = 0; i < 8; i++) {        // luz que corre
    mostra(1 << i);
    delay(150);
  }
}
`
// LED k (Q1…Q8) na breadboard da direita, de 3 em 3 colunas; o CD4094 na da esquerda (colunas 12–19)
const LED4094 = [2, 5, 8, 11, 14, 17, 20, 23]
const C4094 = 12
function buildCd4094() {
  const bb = breadboard()
  const bbC = mesa(part('bbC', 'breadboard'), -320, -310)
  const parts = assentar([
    arduino(),
    breadboard(),
    mesa(part('bbC', 'breadboard'), -320, -310),
    plug(part('sr', 'cd4094'), bbC, 'VDD', `${C4094}e`),
    // saídas CMOS fracas: 470 Ω por LED chega (acende pouco, como no chip real)
    ...LED4094.flatMap((col, k) => ledChain(bb, `led${k + 1}`, col, 'red', 470)),
  ])
  for (const p of parts) if (p.id.startsWith('r_led')) p.id = `r${p.id.slice(5)}`
  const W = fios(parts)
  const x = (b, hole) => W.at(b, hole)[0]
  const y = (b, hole) => W.at(b, hole)[1]
  const c = (k) => C4094 + k // coluna do pino k da fila (0 = esquerda)
  // em cima (fila e): VDD, OE, Q5, Q6, Q7, Q8, QS', QS; em baixo (fila f): STR, DATA, CLK, Q1, Q2, Q3, Q4, VSS
  const wires = [
    // alimentação: 5V e GND.2 por fora à esquerda até aos trilhos de baixo da breadboard do chip
    W('uno', '5V', 'bbC', 'bp.3', RED, [[x('uno', '5V'), 135], [-530, 135], [-530, y('bbC', 'bp.3')], [x('bbC', 'bp.1') - 4, y('bbC', 'bp.3')]]),
    W('uno', 'GND.2', 'bbC', 'bn.3', BLK, [[x('uno', 'GND.2'), 145], [-538, 145], [-538, y('bbC', 'bn.3')]]),
    // pontes: trilhos de baixo → de cima e − de cima → − de cima da breadboard dos LEDs
    W('bbC', 'bp.25', 'bbC', 'tp.25', RED, [[x('bbC', '30j') + 20, y('bbC', 'bp.25')], [x('bbC', '30j') + 20, y('bbC', 'tp.25')]]),
    W('bbC', 'bn.24', 'bbC', 'tn.24', BLK, [[x('bbC', '30j') + 28, y('bbC', 'bn.24')], [x('bbC', '30j') + 28, y('bbC', 'tn.24')]]),
    W('bbC', 'tn.25', 'bb', 'tn.1', BLK),
    // VDD e OE ao +, VSS ao − de baixo
    W('bbC', `${c(0)}a`, 'bbC', railAt('tp', c(0)), RED),
    W('bbC', `${c(1)}a`, 'bbC', railAt('tp', c(1)), RED),
    W('bbC', `${c(7)}j`, 'bbC', railAt('bn', c(7)), BLK),
    // STROBE (D8), DATA (D11), CLOCK (D12): da fila de baixo para o Arduino
    W('bbC', `${c(0)}j`, 'uno', 'D8', COR.verde, [[x('bbC', `${c(0)}j`), -150], [x('uno', 'D8'), -150]]),
    W('bbC', `${c(1)}j`, 'uno', 'D11', COR.azul, [[x('bbC', `${c(1)}j`), -142], [x('uno', 'D11'), -142]]),
    W('bbC', `${c(2)}j`, 'uno', 'D12', COR.amarelo, [[x('bbC', `${c(2)}j`), -134], [x('uno', 'D12'), -134]]),
  ]
  // Q1–Q4 (fila de baixo): canais por baixo das breadboards até à metade de baixo de cada LED
  for (let k = 1; k <= 4; k++) {
    const yc = -196 + (4 - k) * 6
    wires.push(W('bbC', `${c(2 + k)}j`, 'bb', `${LED4094[k - 1]}j`, COR.laranja, [[x('bbC', `${c(2 + k)}j`), yc], [x('bb', `${LED4094[k - 1]}j`), yc]]))
  }
  // Q5–Q8 (fila de cima): por cima das breadboards e pela direita até à metade de baixo do LED
  for (let k = 5; k <= 8; k++) {
    const yt = -425 - (k - 5) * 6
    const xr = x('bb', '30j') + 24 + (k - 5) * 6
    const yb = -176 + (k - 5) * 5
    wires.push(W('bbC', `${c(k - 3)}a`, 'bb', `${LED4094[k - 1]}j`, COR.laranja, [[x('bbC', `${c(k - 3)}a`), yt], [xr, yt], [xr, yb], [x('bb', `${LED4094[k - 1]}j`), yb]]))
  }
  // cátodos dos LEDs ao − de cima
  for (const col of LED4094) wires.push(W('bb', `${col + 1}a`, 'bb', railAt('tn', col + 1), BLK))
  return { parts, wires }
}

// ---------------- ATtiny85 a pilha ----------------
const CODE_ATTINY = `// ATtiny85 sozinho, alimentado por uma pilha-botão CR2032 (3 V):
// sem placa nem regulador — as saídas ficam à tensão da pilha.
// LED no PB1 (pino 6) com 100 ohm; o LED pisca cada vez mais depressa.
void setup() {
  pinMode(PB1, OUTPUT);
}

void loop() {
  for (int t = 400; t >= 50; t -= 50) {
    digitalWrite(PB1, HIGH);
    delay(t);
    digitalWrite(PB1, LOW);
    delay(t);
  }
}
`
function buildAttiny() {
  // tudo na breadboard: ATtiny85 a atravessar o canal (colunas 4–7: em cima VCC, PB2, PB1, PB0; em
  // baixo PB5, PB3, PB4, GND), a resistência deitada na fila b do PB1 (coluna 6) ao LED (coluna 10–11)
  // e o suporte da CR2032 em cima
  const bb = mesa(part('bb', 'breadboard'), 0, 0)
  const parts = assentar([
    mesa(part('bb', 'breadboard'), 0, 0),
    plug(part('tiny', 'attiny85'), bb, 'VCC', '4e'),
    plug(part('r', 'resistor', { config: { ohms: 100 } }), bb, '1', '6b'),
    plug(part('led', 'led', { config: { color: 'yellow' } }), bb, 'A', '10d'),
    plug(part('pilha', 'cr2032'), bb, '+', '18b'),
  ])
  const W = fios(parts)
  const wires = [
    // pilha: + e − aos trilhos de cima; − de cima ↔ − de baixo
    W('bb', '18a', 'bb', railAt('tp', 18), RED),
    W('bb', '26a', 'bb', railAt('tn', 26), BLK),
    W('bb', 'tn.25', 'bb', 'bn.25', BLK),
    // ATtiny: VCC ao +, GND ao − de baixo
    W('bb', '4a', 'bb', railAt('tp', 4), RED),
    W('bb', '7j', 'bb', railAt('bn', 7), BLK),
    // PB1 → resistência → LED (ânodo na coluna 10) → cátodo (coluna 11) ao − de cima
    W('bb', '11a', 'bb', railAt('tn', 11), BLK),
  ]
  return { parts, wires }
}

// ---------------- STM32 Blue Pill ----------------
const CODE_BLUEPILL = `// STM32 Blue Pill (core STM32duino): os pinos usam-se pelo nome.
// O LED da placa (PC13) acende a LOW; um LED externo no PB12 (com 100 ohm: a 3,3 V
// um LED azul quase não acende) e um botão no PA0.
void setup() {
  Serial.begin(115200);
  pinMode(PC13, OUTPUT);
  pinMode(PB12, OUTPUT);
  pinMode(PA0, INPUT_PULLUP);
  Serial.println("Blue Pill a 72 MHz");
}

void loop() {
  bool carregado = digitalRead(PA0) == LOW;
  digitalWrite(PB12, carregado ? HIGH : LOW);
  digitalWrite(PC13, LOW);   // acende
  delay(carregado ? 80 : 400);
  digitalWrite(PC13, HIGH);  // apaga
  delay(carregado ? 80 : 400);
  if (carregado) Serial.println("botao carregado: pisca depressa");
}
`
function buildBluePill() {
  // Blue Pill encaixada na breadboard (filas c e g: os pinos estão a 0,6", o canal fica por baixo,
  // como no real), colunas 2–21; LED com a resistência na coluna 25 e o botão nas colunas 28–30
  const bb = mesa(part('bb', 'breadboard'), 0, 0)
  const parts = assentar([
    mesa(part('bb', 'breadboard'), 0, 0),
    plug(part('bp', 'bluepill'), bb, 'PB12', '2c'),
    ...ledChain(bb, 'led', 25, 'red', 100),
    plug(part('btn', 'button'), bb, '1.l', '28e'),
  ])
  for (const p of parts) if (p.id === 'r_led') p.id = 'r'
  const W = fios(parts)
  const wires = [
    // GND: G.1 (coluna 20, em cima) ao − de cima, G.2 (coluna 2, em baixo) ao − de baixo
    W('bb', '20a', 'bb', railAt('tn', 20), BLK),
    W('bb', '2j', 'bb', railAt('bn', 2), BLK),
    // PB12 (coluna 2, em cima) → resistência (metade de baixo da coluna 25) → LED → − de cima
    W('bb', '2a', 'bb', '25j', COR.laranja, [[W.at('bb', '2a')[0], -70], [W.at('bb', '30j')[0] + 14, -70], [W.at('bb', '30j')[0] + 14, 72], [W.at('bb', '25j')[0], 72]]),
    W('bb', '26a', 'bb', railAt('tn', 26), BLK),
    // botão: 1 (em cima) ao PA0 (coluna 17, em baixo), 2 (em baixo) ao − de baixo
    W('bb', '28a', 'bb', '17j', COR.verde, [[W.at('bb', '28a')[0], -66], [W.at('bb', '30j')[0] + 20, -66], [W.at('bb', '30j')[0] + 20, 78], [W.at('bb', '17j')[0], 78]]),
    W('bb', '28j', 'bb', railAt('bn', 28), BLK),
  ]
  return { parts, wires }
}

export const PRESETS = {
  lcd20x4Paralelo: {
    name: 'LCD 20×4 paralelo (LiquidCrystal)',
    cat: 'Displays',
    track: 'mesa',
    build: buildLcd20x4,
    code: CODE_LCD20X4,
    scenario: { check: (S) => (S.samples.some((x) => (x.live.lcd?.lines || []).join('|').includes('4 linhas, 20 colunas') && /Tempo: \d/.test(x.live.lcd.lines[2])) ? 'as 4 linhas do LCD mostram texto (linha 3 com o tempo)' : null) },
  },
  medirLed: {
    name: 'Voltímetro e amperímetro: medir um LED',
    cat: 'Analógico',
    track: 'mesa',
    build: buildMedidores,
    code: CODE_MEDIDORES,
    scenario: {
      check: (S) => {
        const i = Math.max(...S.samples.map((x) => x.live.am?.value ?? 0))
        const v = Math.max(...S.samples.map((x) => x.live.vm?.value ?? 0))
        return i > 0.005 && i < 0.02 && v > 1.5 && v < 2.6 ? `até ${(i * 1000).toFixed(1)} mA no LED, ${v.toFixed(2)} V nos terminais` : null
      },
    },
  },
  eepromI2c: {
    name: 'EEPROM I2C 24LC256 (conta os arranques)',
    cat: 'Básicos',
    track: 'mesa',
    build: buildEeprom,
    code: CODE_EEPROM,
    scenario: { check: (S) => (/Arranque numero \d+/.test(S.serial) && /Lido: Ola da EEPROM/.test(S.serial) ? 'contador e texto gravados e lidos na EEPROM externa' : null) },
  },
  mcp3008Pots: {
    name: 'MCP3008: mais 8 entradas analógicas (SPI)',
    cat: 'Sensores',
    track: 'mesa',
    build: buildMcp3008,
    code: CODE_MCP3008,
    scenario: {
      check: (S) => {
        const m = S.serial.match(/CH0 = (\d+)\s+CH1 = (\d+)/)
        return m && Math.abs(+m[1] - 307) < 30 && Math.abs(+m[2] - 818) < 30 ? `CH0 = ${m[1]} e CH1 = ${m[2]} (potenciómetros a 30 % e 80 %)` : null
      },
    },
  },
  cd4094Leds: {
    name: 'Registo CD4094: 8 LEDs com 3 pinos',
    cat: 'Lógica',
    track: 'mesa',
    build: buildCd4094,
    code: CODE_CD4094,
    scenario: { check: (S) => (S.ledMax('led1') > 0.05 && S.ledMax('led8') > 0.05 ? 'a luz corre pelos 8 LEDs' : null) },
  },
  attinyPilha: {
    name: 'ATtiny85 a pilha CR2032 (pisca um LED)',
    cat: 'Placas',
    track: 'mesa',
    build: buildAttiny,
    code: CODE_ATTINY,
    scenario: { check: (S) => (S.ledMax('led') > 0.1 ? 'o ATtiny85 arranca com os 3 V da pilha e pisca o LED' : null) },
  },
  bluePillLed: {
    name: 'STM32 Blue Pill: LED PC13, LED externo e botão',
    cat: 'Placas',
    track: 'mesa',
    build: buildBluePill,
    code: CODE_BLUEPILL,
    scenario: {
      inputs: [at(1.5, 2.6, (I) => (I.btn = { pressed: true }))],
      check: (S) => (S.ledMax('led') > 0.2 && /Blue Pill a 72 MHz/.test(S.serial) && /pisca depressa/.test(S.serial) ? 'o botão no PA0 acende o LED do PB12' : null),
    },
  },
}
