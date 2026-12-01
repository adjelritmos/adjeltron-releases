// Jogos: Pong (OLED), Dino (LCD 16×2), Robô no labirinto e Aventura nas plataformas (TFT ILI9341 + joystick).
import { H } from '../examples.js'

const { part, plug, mesa, assentar, fios, alimentar, railAt, arduino, breadboard, RED, BLK, COR } = H
const at = (t0, t1, fn) => ({ t0, t1, fn })

// ---------------- Pong com joystick ----------------
const CODE_PONG = `// ==========================================
//  Pong com joystick e OLED 128x64
//  - mexa o joystick (para cima/baixo) para mover a sua raquete (esquerda)
//  - o Arduino joga com a raquete da direita
//  - quem chegar a 5 pontos ganha; carregue no joystick (SW) para jogar outra vez
//  - buzzer passivo no pino 8 faz os sons
// ==========================================
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

const int PIN_Y = A1;     // eixo vertical do joystick
const int PIN_SW = 2;     // botão do joystick
const int BUZ = 8;        // buzzer passivo
const int RAQ = 14;       // altura das raquetes (px)
const int VITORIA = 5;

float bx, by, vx, vy;     // bola: posição e velocidade
int jog = 25, cpu = 25;   // topo das raquetes
int pJog = 0, pCpu = 0;   // pontos

void servir(int dir) {
  bx = 64;
  by = 32;
  vx = 1.8 * dir;
  vy = random(-12, 13) / 10.0;
}

void desenhar() {
  display.clearDisplay();
  for (int y = 0; y < 64; y += 6) display.drawFastVLine(63, y, 3, SSD1306_WHITE); // rede
  display.fillRect(2, jog, 3, RAQ, SSD1306_WHITE);
  display.fillRect(123, cpu, 3, RAQ, SSD1306_WHITE);
  display.fillRect((int)bx - 1, (int)by - 1, 3, 3, SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(48, 1);
  display.print(pJog);
  display.setCursor(74, 1);
  display.print(pCpu);
  display.display();
}

void fimDeJogo() {
  display.clearDisplay();
  display.setTextSize(2);
  display.setCursor(10, 12);
  display.print(pJog >= VITORIA ? "GANHASTE" : "PERDESTE");
  display.setTextSize(1);
  display.setCursor(40, 36);
  display.print(pJog);
  display.print(" - ");
  display.print(pCpu);
  display.setCursor(10, 52);
  display.print("SW = jogar de novo");
  display.display();
  Serial.println(pJog >= VITORIA ? "Fim: ganhaste!" : "Fim: o Arduino ganhou");
  if (pJog >= VITORIA) { tone(BUZ, 1047, 120); delay(150); tone(BUZ, 1319, 120); delay(150); tone(BUZ, 1568, 250); }
  else { tone(BUZ, 392, 200); delay(250); tone(BUZ, 262, 400); }
  while (digitalRead(PIN_SW) == HIGH) delay(20);
  pJog = 0;
  pCpu = 0;
  servir(1);
}

void setup() {
  Serial.begin(9600);
  pinMode(PIN_SW, INPUT_PULLUP);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("OLED nao encontrado!");
    while (true) delay(10);
  }
  randomSeed(analogRead(A3));
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(3);
  display.setCursor(22, 14);
  display.print("PONG");
  display.display();
  Serial.println("Pong! Mexa o joystick para cima e para baixo.");
  tone(BUZ, 880, 150);
  delay(1000);
  servir(1);
}

void loop() {
  // raquete do jogador: joystick 0..1023 -> 0..(64 - RAQ)
  jog = map(analogRead(PIN_Y), 0, 1023, 0, 64 - RAQ);

  // raquete do Arduino: segue a bola, mas devagar (pode falhar)
  int alvo = (int)by - RAQ / 2;
  if (vx > 0) {
    if (cpu < alvo - 1) cpu += 2;
    else if (cpu > alvo + 1) cpu -= 2;
  }
  cpu = constrain(cpu, 0, 64 - RAQ);

  bx += vx;
  by += vy;

  // paredes de cima e de baixo
  if (by <= 1 || by >= 62) {
    vy = -vy;
    by = constrain(by, 1, 62);
    tone(BUZ, 700, 15);
  }
  // raquete do jogador
  if (vx < 0 && bx <= 6 && bx >= 2 && by >= jog - 1 && by <= jog + RAQ + 1) {
    vx = -vx * 1.06;
    vy += (by - (jog + RAQ / 2)) / 5.0;
    tone(BUZ, 1500, 20);
  }
  // raquete do Arduino
  if (vx > 0 && bx >= 121 && bx <= 125 && by >= cpu - 1 && by <= cpu + RAQ + 1) {
    vx = -vx * 1.04;
    vy += (by - (cpu + RAQ / 2)) / 6.0;
    tone(BUZ, 1200, 20);
  }
  vx = constrain(vx, -4.5, 4.5);
  vy = constrain(vy, -2.5, 2.5);

  // pontos
  if (bx < 0) {
    pCpu++;
    Serial.print("Ponto do Arduino  ");
    Serial.print(pJog); Serial.print(" - "); Serial.println(pCpu);
    tone(BUZ, 300, 150);
    servir(1);
    delay(400);
  } else if (bx > 127) {
    pJog++;
    Serial.print("Ponto teu!  ");
    Serial.print(pJog); Serial.print(" - "); Serial.println(pCpu);
    tone(BUZ, 1800, 150);
    servir(-1);
    delay(400);
  }
  if (pJog >= VITORIA || pCpu >= VITORIA) fimDeJogo();

  desenhar();
  delay(20);
}
`

function buildPong() {
  const bb = breadboard()
  const parts = assentar([
    arduino(),
    breadboard(),
    mesa(part('oled', 'ssd1306'), 340, 230),
    mesa(part('joy', 'joystick'), 80, 250, 180),
    // buzzer passivo encaixado na breadboard (como no Dino): + em 20g, − em 23g
    plug(part('buz', 'buzzerPassive'), bb, '+', '20g'),
  ])
  const W = fios(parts)
  const wires = [
    ...alimentar(W),
    // OLED (I2C)
    W('uno', '5V', 'oled', 'VCC', RED, { y: 166 }),
    W('uno', 'GND.3', 'oled', 'GND', BLK, { y: 158 }),
    W('uno', 'A4', 'oled', 'SDA', COR.azul, { y: 150 }),
    W('uno', 'A5', 'oled', 'SCL', COR.verde, { y: 172 }),
    // joystick (potenciómetros de 10 kΩ): 5V do Arduino
    W('uno', 'A1', 'joy', 'VRy', COR.verde, { y: 135, x: 165 }),
    W('uno', 'A0', 'joy', 'VRx', COR.azul, { y: 128, x: 172 }),
    W('uno', 'D2', 'joy', 'SW', COR.roxo, { y: -130, x: 190 }),
    W('uno', '5V', 'joy', '+5V', RED, { y: 142, x: 180 }),
    W('uno', 'GND.2', 'joy', 'GND', BLK, { y: 120, x: 198 }),
    // buzzer passivo: + no D8, − ao trilho de baixo
    W('uno', 'D8', 'bb', '20j', COR.laranja, { y: -145 }),
    W('bb', '23j', 'bb', railAt('bn', 23), BLK),
  ]
  return { parts, wires }
}

// ---------------- Dino salta-cactos (LCD 16×2) ----------------
const CODE_DINO = `// ==========================================
//  Dino salta-cactos no LCD 16x2 (I2C)
//  - carregue no botao (pino 2) para o dinossauro saltar
//  - obstaculos: cacto pequeno, cacto grande, dois cactos
//    seguidos e (a partir dos 5 pontos) pterodactilos no ar:
//    NAO salte quando vem um pterodactilo!
//  - cada obstaculo ultrapassado vale 1 ponto; o jogo acelera
//  - buzzer passivo no pino 8
// ==========================================
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

const int BOTAO = 2;
const int BUZ = 8;
const int COL_DINO = 1;
const int SALTO = 4;            // passos no ar

// carateres personalizados (5x8 pontos)
const uint8_t DINO_A = 0, DINO_B = 1, DINO_AR = 2, CACTO_P = 3, CACTO_G = 4, AVE_A = 5, AVE_B = 6, CHAO = 7;
byte gDinoA[8]  = { 0x07, 0x05, 0x07, 0x16, 0x1F, 0x1E, 0x0E, 0x04 };
byte gDinoB[8]  = { 0x07, 0x05, 0x07, 0x16, 0x1F, 0x1E, 0x0E, 0x02 };
byte gDinoAr[8] = { 0x07, 0x05, 0x07, 0x16, 0x1F, 0x1E, 0x0A, 0x00 };
byte gCactoP[8] = { 0x00, 0x00, 0x04, 0x05, 0x15, 0x16, 0x0C, 0x04 };
byte gCactoG[8] = { 0x04, 0x05, 0x15, 0x15, 0x16, 0x0C, 0x04, 0x04 };
byte gAveA[8]   = { 0x00, 0x04, 0x0C, 0x1F, 0x07, 0x00, 0x00, 0x00 };
byte gAveB[8]   = { 0x00, 0x00, 0x00, 0x1F, 0x0F, 0x04, 0x04, 0x00 };
byte gChao[8]   = { 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1F, 0x05 };

int chao[16];      // 0 = livre, 1 = cacto pequeno, 2 = cacto grande
bool ceu[16];      // pterodactilo nesta coluna
int salto = 0;     // > 0: dinossauro no ar
int pontos = 0, recorde = 0;
int espera = 0;    // colunas ate ao proximo obstaculo
bool duplo = false;
int velocidade = 280;
long passo = 0;
bool pedido = false;

void novoJogo() {
  for (int i = 0; i < 16; i++) { chao[i] = 0; ceu[i] = false; }
  salto = 0;
  pontos = 0;
  espera = 5;
  duplo = false;
  velocidade = 280;
  pedido = false;
  lcd.clear();
}

// espera 'ms' e, entretanto, regista se o botao foi carregado
void esperar(int ms) {
  for (int t = 0; t < ms; t += 10) {
    if (digitalRead(BOTAO) == LOW) pedido = true;
    delay(10);
  }
}

void desenhar() {
  lcd.setCursor(0, 0);
  for (int i = 0; i < 16; i++) {
    if (i == COL_DINO && salto > 0) lcd.write(DINO_AR);
    else if (ceu[i]) lcd.write(passo % 2 == 0 ? AVE_A : AVE_B);
    else if (i == 13) lcd.print((pontos / 100) % 10);
    else if (i == 14) lcd.print((pontos / 10) % 10);
    else if (i == 15) lcd.print(pontos % 10);
    else lcd.print(' ');
  }
  lcd.setCursor(0, 1);
  for (int i = 0; i < 16; i++) {
    if (i == COL_DINO && salto == 0) lcd.write(passo % 2 == 0 ? DINO_A : DINO_B);
    else if (chao[i] == 1) lcd.write(CACTO_P);
    else if (chao[i] == 2) lcd.write(CACTO_G);
    else lcd.write(CHAO);
  }
}

void fimDeJogo() {
  if (pontos > recorde) recorde = pontos;
  Serial.print("Bateu! Pontos: ");
  Serial.println(pontos);
  tone(BUZ, 220, 250);
  delay(300);
  tone(BUZ, 147, 450);
  delay(700);
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("FIM!  Pontos:");
  lcd.print(pontos);
  lcd.setCursor(0, 1);
  lcd.print("Recorde: ");
  lcd.print(recorde);
  while (digitalRead(BOTAO) == LOW) delay(20);   // larga o botao
  while (digitalRead(BOTAO) == HIGH) delay(20);  // e carrega outra vez
  novoJogo();
}

// novo obstaculo na ponta direita
void criarObstaculo() {
  chao[15] = 0;
  ceu[15] = false;
  if (duplo) {                 // segundo cacto do par
    chao[15] = 1;
    duplo = false;
    espera = 5 + random(0, 3);
    return;
  }
  if (espera > 0) { espera--; return; }
  int r = random(0, 10);
  if (r < 4) chao[15] = 1;
  else if (r < 7) chao[15] = 2;
  else if (r < 8) { chao[15] = 1; duplo = true; }
  else if (pontos >= 5) ceu[15] = true;
  else return;
  espera = 4 + random(0, 4);
}

void setup() {
  Serial.begin(9600);
  pinMode(BOTAO, INPUT_PULLUP);
  lcd.init();
  lcd.backlight();
  lcd.createChar(DINO_A, gDinoA);
  lcd.createChar(DINO_B, gDinoB);
  lcd.createChar(DINO_AR, gDinoAr);
  lcd.createChar(CACTO_P, gCactoP);
  lcd.createChar(CACTO_G, gCactoG);
  lcd.createChar(AVE_A, gAveA);
  lcd.createChar(AVE_B, gAveB);
  lcd.createChar(CHAO, gChao);
  randomSeed(analogRead(A0));
  lcd.setCursor(2, 0);
  lcd.print("DINO SALTA!");
  lcd.setCursor(0, 1);
  lcd.write(DINO_A);
  lcd.print(" botao=saltar ");
  lcd.write(CACTO_G);
  Serial.println("Dino: carregue no botao para saltar os cactos.");
  delay(1500);
  novoJogo();
}

void loop() {
  passo++;
  // salto: so a partir do chao
  if (pedido && salto == 0) {
    salto = SALTO;
    tone(BUZ, 1200, 40);
    Serial.println("Salto!");
  }
  pedido = false;

  // o mundo anda uma coluna para a esquerda
  if (chao[0] > 0 || ceu[0]) {
    pontos++;
    tone(BUZ, 1800, 15);
    if (velocidade > 110) velocidade -= 7;
  }
  for (int i = 0; i < 15; i++) {
    chao[i] = chao[i + 1];
    ceu[i] = ceu[i + 1];
  }
  criarObstaculo();

  // bateu num cacto (no chao) ou num pterodactilo (no ar)?
  if ((chao[COL_DINO] > 0 && salto == 0) || (ceu[COL_DINO] && salto > 0)) {
    desenhar();
    fimDeJogo();
    return;
  }

  desenhar();
  if (salto > 0) salto--;
  esperar(velocidade);
}
`

function buildDino() {
  const bb = breadboard()
  const parts = assentar([
    arduino(),
    breadboard(),
    plug(part('btn', 'button'), bb, '1.l', '8e'),
    plug(part('buz', 'buzzerPassive'), bb, '+', '20g'),
    mesa(part('lcd', 'lcd1602'), 380, 40),
  ])
  const W = fios(parts)
  const wires = [
    ...alimentar(W),
    // botão: D2 de um lado, GND do outro (INPUT_PULLUP)
    W('uno', 'D2', 'bb', '10j', COR.rosa, { y: -135 }),
    W('bb', '10a', 'bb', railAt('tn', 10), BLK),
    // buzzer passivo: + no D8, − ao trilho de baixo
    W('uno', 'D8', 'bb', '20j', COR.laranja, { y: -145 }),
    W('bb', '23j', 'bb', railAt('bn', 23), BLK),
    // LCD I2C
    W('uno', '5V', 'lcd', 'VCC', RED, { y: 150, x: 175 }),
    W('uno', 'GND.2', 'lcd', 'GND', BLK, { y: 142, x: 168 }),
    W('uno', 'A4', 'lcd', 'SDA', COR.azul, { y: 128, x: 182 }),
    W('uno', 'A5', 'lcd', 'SCL', COR.verde, { y: 120, x: 189 }),
  ]
  return { parts, wires }
}

// ---------------- Jogos no TFT ILI9341 (labirinto e plataformas) ----------------
const CODE_LABIRINTO = `// ==========================================
//  Robô no labirinto (TFT ILI9341 + 4 botões)
//  - guie o robô com os botões e apanhe todas as células
//    de energia (pontos verdes)
//  - três drones patrulham o labirinto: cada um tem a sua
//    forma de caçar (um persegue, outro tenta cortar o
//    caminho à frente, o terceiro patrulha os cantos)
//  - as baterias laranja deixam os drones sem energia uns
//    segundos: nessa altura pode apanhá-los (+200)
//  - 3 vidas; qualquer botão recomeça no fim
//  TFT SPI: SCK D13, MOSI D11, CS D12, D/C D10, RST → 5V
//  Botões (ao GND, INPUT_PULLUP): esquerda D2, cima D3, baixo D4,
//  direita D5. Buzzer passivo: D8
// ==========================================
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

const int TFT_CS = 12;
const int TFT_DC = 10;
Adafruit_ILI9341 tft = Adafruit_ILI9341(TFT_CS, TFT_DC);

const int B_ESQ = 2, B_CIMA = 3, B_BAIXO = 4, B_DIR = 5, BUZ = 8;
const int T = 16;            // lado de cada casa (px)
const int COLS = 20, ROWS = 14;
const int TOPO = 16;         // linha de cima: pontos e vidas

// # parede  . célula de energia  o bateria  - porta da base (só os drones)
// espaço = base dos drones  R = partida do robô
const char MAPA[ROWS][COLS + 1] PROGMEM = {
  "####################",
  "#o.......##.......o#",
  "#.##.###.##.###.##.#",
  "#..................#",
  "#.##.#.######.#.##.#",
  "#....#...##...#....#",
  "####.###....###.####",
  "#......##--##......#",
  "#.####.#    #.####.#",
  "#......######......#",
  "#.###.....R......###",
  "#o..#.##.##.##.#..o#",
  "##.................#",
  "####################",
};

const uint16_t COR_PAREDE = 0x0451;   // verde-azulado escuro
const uint16_t COR_BORDA = 0x07FA;    // ciano
const uint16_t COR_CELULA = 0x87E0;   // verde-lima
const uint16_t COR_BATERIA = 0xFC60;  // laranja
const uint16_t COR_ROBO = 0xDEFB;     // cinzento-claro
const uint16_t COR_VISOR = 0x24BE;    // azul
const uint16_t COR_FRACO = 0x6B4D;    // drone sem energia
const uint16_t CORES_DRONE[3] = { 0xF800, 0xF81F, 0xFFE0 };

// estado das células: um bit por casa (20 casas → 3 bytes por linha)
byte celulas[ROWS][3];
int restam = 0;

int rx, ry, rdir = 0, rquer = 0;           // robô: casa, direção atual e pedida
int dx[3], dy[3], ddir[3];                  // drones
int pdx[3], pdy[3], prx, pry;               // casas do passo anterior (para os cruzamentos)
bool dentro[3];                             // ainda na base?
unsigned long soltoEm[3];
const int DX[4] = { 1, 0, -1, 0 };          // 0 direita, 1 baixo, 2 esquerda, 3 cima
const int DY[4] = { 0, 1, 0, -1 };

int pontos = 0, vidas = 3, nivel = 1;
unsigned long semEnergiaAte = 0;
unsigned long tRobo = 0, tDrones = 0;

char casa(int r, int c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return '#';
  return pgm_read_byte(&MAPA[r][c]);
}
bool temCelula(int r, int c) { return celulas[r][c / 8] & (1 << (c % 8)); }
void tiraCelula(int r, int c) { celulas[r][c / 8] &= ~(1 << (c % 8)); }
bool roboPassa(int r, int c) { char k = casa(r, c); return k != '#' && k != '-' && k != ' '; }
bool dronePassa(int r, int c) { return casa(r, c) != '#'; }

void desenhaCasa(int r, int c) {
  int x = c * T, y = TOPO + r * T;
  char k = casa(r, c);
  if (k == '#') {
    tft.fillRect(x, y, T, T, COR_PAREDE);
    // borda clara só do lado dos corredores (as paredes parecem blocos com aresta)
    if (casa(r - 1, c) != '#') tft.drawFastHLine(x, y, T, COR_BORDA);
    if (casa(r + 1, c) != '#') tft.drawFastHLine(x, y + T - 1, T, COR_BORDA);
    if (casa(r, c - 1) != '#') tft.drawFastVLine(x, y, T, COR_BORDA);
    if (casa(r, c + 1) != '#') tft.drawFastVLine(x + T - 1, y, T, COR_BORDA);
    return;
  }
  tft.fillRect(x, y, T, T, ILI9341_BLACK);
  if (k == '-') { tft.drawFastHLine(x, y + T / 2, T, COR_BORDA); return; }
  if (!temCelula(r, c)) return;
  if (k == 'o') {
    // bateria: corpo e terminal
    tft.fillRect(x + 4, y + 5, 8, 7, COR_BATERIA);
    tft.fillRect(x + 6, y + 3, 4, 2, COR_BATERIA);
  } else {
    tft.fillRect(x + 6, y + 6, 4, 4, COR_CELULA);
  }
}

void desenhaRobo() {
  int x = rx * T, y = TOPO + ry * T;
  tft.fillRect(x + 2, y + 4, 12, 10, COR_ROBO);       // corpo
  tft.fillRect(x + 4, y + 6, 8, 3, COR_VISOR);        // viseira
  tft.drawFastVLine(x + 8, y + 1, 3, COR_ROBO);       // antena
  tft.fillRect(x + 7, y, 3, 2, COR_BATERIA);
  // rodas viradas para onde anda
  tft.fillRect(x + 3 + DX[rdir] * 2, y + 13, 3, 2, ILI9341_DARKGREY);
  tft.fillRect(x + 10 + DX[rdir] * 2, y + 13, 3, 2, ILI9341_DARKGREY);
}

void desenhaDrone(int i) {
  int x = dx[i] * T, y = TOPO + dy[i] * T;
  bool fraco = millis() < semEnergiaAte && !dentro[i];
  // a piscar no último segundo sem energia
  uint16_t cor = fraco ? ((semEnergiaAte - millis() < 1000 && (millis() / 150) % 2) ? ILI9341_WHITE : COR_FRACO) : CORES_DRONE[i];
  tft.fillTriangle(x + 8, y + 2, x + 14, y + 8, x + 2, y + 8, cor);   // losango
  tft.fillTriangle(x + 8, y + 14, x + 14, y + 8, x + 2, y + 8, cor);
  tft.fillCircle(x + 3, y + 3, 2, ILI9341_LIGHTGREY);                  // hélices
  tft.fillCircle(x + 13, y + 3, 2, ILI9341_LIGHTGREY);
  tft.fillRect(x + 6, y + 7, 4, 2, fraco ? ILI9341_BLACK : ILI9341_WHITE);  // sensor
}

void placar() {
  tft.fillRect(0, 0, 320, TOPO, ILI9341_BLACK);
  tft.setTextSize(1);
  tft.setTextColor(ILI9341_WHITE);
  tft.setCursor(4, 4);
  tft.print("PONTOS ");
  tft.print(pontos);
  tft.setCursor(130, 4);
  tft.print("NIVEL ");
  tft.print(nivel);
  for (int i = 0; i < vidas; i++) tft.fillRect(260 + i * 18, 4, 12, 9, COR_ROBO);
}

void posicoesIniciais() {
  for (int r = 0; r < ROWS; r++)
    for (int c = 0; c < COLS; c++)
      if (casa(r, c) == 'R') { rx = c; ry = r; }
  rdir = 2;
  rquer = 2;
  for (int i = 0; i < 3; i++) {
    dy[i] = 8;
    ddir[i] = 3;
    dentro[i] = true;
    soltoEm[i] = millis() + 1500UL * i + 800;
  }
  dx[0] = 9; dx[1] = 10; dx[2] = 8;      // três lugares na base
}

void novoNivel() {
  restam = 0;
  for (int r = 0; r < ROWS; r++) {
    celulas[r][0] = celulas[r][1] = celulas[r][2] = 0;
    for (int c = 0; c < COLS; c++) {
      char k = casa(r, c);
      if (k == '.' || k == 'o') {
        celulas[r][c / 8] |= (1 << (c % 8));
        restam++;
      }
    }
  }
  tft.fillScreen(ILI9341_BLACK);
  for (int r = 0; r < ROWS; r++)
    for (int c = 0; c < COLS; c++) desenhaCasa(r, c);
  posicoesIniciais();
  placar();
  desenhaRobo();
  for (int i = 0; i < 3; i++) desenhaDrone(i);
  Serial.print("Nivel ");
  Serial.print(nivel);
  Serial.print(": ");
  Serial.print(restam);
  Serial.println(" celulas para apanhar");
}

int distancia2(int ax, int ay, int bx, int by) { return (ax - bx) * (ax - bx) + (ay - by) * (ay - by); }

// passo de um drone: em cada cruzamento escolhe (sem voltar para trás) a direção que o deixa
// mais perto do seu alvo; sem energia escolhe ao acaso
void moveDrone(int i) {
  if (dentro[i]) {
    if (millis() < soltoEm[i]) return;
    // sai da base pela porta: vai para a coluna da porta e sobe
    int alvoX = 9;
    if (dx[i] < alvoX) dx[i]++;
    else if (dx[i] > alvoX + 1) dx[i]--;
    else if (dy[i] > 6) dy[i]--;
    else { dentro[i] = false; ddir[i] = i == 1 ? 0 : 2; }
    return;
  }
  int tx, ty;
  bool fraco = millis() < semEnergiaAte;
  if (i == 0) { tx = rx; ty = ry; }                                           // persegue
  else if (i == 1) { tx = rx + DX[rdir] * 4; ty = ry + DY[rdir] * 4; }        // corta à frente
  else { if (distancia2(dx[i], dy[i], rx, ry) > 36) { tx = rx; ty = ry; } else { tx = 1; ty = 12; } } // patrulha
  int melhor = -1, melhorD = 32767;
  int opcoes[4], n = 0;
  for (int d = 0; d < 4; d++) {
    if (d == (ddir[i] + 2) % 4) continue;                     // não volta para trás
    int nx = dx[i] + DX[d], ny = dy[i] + DY[d];
    if (!dronePassa(ny, nx) || casa(ny, nx) == '-' || casa(ny, nx) == ' ') continue;
    opcoes[n++] = d;
    int dd = distancia2(nx, ny, tx, ty);
    if (dd < melhorD) { melhorD = dd; melhor = d; }
  }
  if (n == 0) { ddir[i] = (ddir[i] + 2) % 4; return; }        // beco: dá meia-volta
  int d = fraco ? opcoes[random(n)] : melhor;
  ddir[i] = d;
  dx[i] += DX[d];
  dy[i] += DY[d];
}

void perdeVida() {
  vidas--;
  Serial.print("Apanhado por um drone! Vidas: ");
  Serial.println(vidas);
  for (int f = 900; f > 200; f -= 100) { tone(BUZ, f, 60); delay(70); }
  if (vidas <= 0) {
    tft.fillRect(60, 100, 200, 50, ILI9341_BLACK);
    tft.drawRect(60, 100, 200, 50, COR_BORDA);
    tft.setTextSize(2);
    tft.setTextColor(ILI9341_RED);
    tft.setCursor(92, 108);
    tft.print("FIM DO JOGO");
    tft.setTextSize(1);
    tft.setTextColor(ILI9341_WHITE);
    tft.setCursor(80, 132);
    tft.print("botao = jogar outra vez");
    Serial.print("Fim do jogo: ");
    Serial.print(pontos);
    Serial.println(" pontos");
    while (lerDirecao() < 0) delay(20);
    while (lerDirecao() >= 0) delay(20);
    pontos = 0;
    vidas = 3;
    nivel = 1;
    novoNivel();
    return;
  }
  // volta tudo à partida (as células apanhadas ficam apanhadas)
  int ox = rx, oy = ry;
  desenhaCasa(oy, ox);
  for (int i = 0; i < 3; i++) desenhaCasa(dy[i], dx[i]);
  posicoesIniciais();
  placar();
  desenhaRobo();
  for (int i = 0; i < 3; i++) desenhaDrone(i);
  delay(600);
}

void verificaChoques() {
  for (int i = 0; i < 3; i++) {
    if (dentro[i]) continue;
    // na mesma casa, ou trocaram de casa um com o outro neste passo
    bool mesma = dx[i] == rx && dy[i] == ry;
    bool trocaram = dx[i] == prx && dy[i] == pry && pdx[i] == rx && pdy[i] == ry;
    if (!mesma && !trocaram) continue;
    if (millis() < semEnergiaAte) {
      // drone sem energia apanhado: volta para a base
      pontos += 200;
      Serial.println("Drone desativado! +200");
      tone(BUZ, 1568, 80);
      dx[i] = 9 + i % 2;
      dy[i] = 8;
      dentro[i] = true;
      soltoEm[i] = millis() + 2500;
      placar();
    } else {
      perdeVida();
      return;
    }
  }
}

int lerDirecao() {
  // premido = LOW (o botão liga o pino ao GND)
  if (digitalRead(B_DIR) == LOW) return 0;
  if (digitalRead(B_BAIXO) == LOW) return 1;
  if (digitalRead(B_ESQ) == LOW) return 2;
  if (digitalRead(B_CIMA) == LOW) return 3;
  return -1;
}

void setup() {
  Serial.begin(115200);
  pinMode(B_ESQ, INPUT_PULLUP);
  pinMode(B_CIMA, INPUT_PULLUP);
  pinMode(B_BAIXO, INPUT_PULLUP);
  pinMode(B_DIR, INPUT_PULLUP);
  randomSeed(analogRead(A3));
  tft.begin();
  tft.setRotation(1);                  // deitado: 320 × 240
  tft.fillScreen(ILI9341_BLACK);
  tft.setTextSize(3);
  tft.setTextColor(COR_BORDA);
  tft.setCursor(70, 80);
  tft.print("LABIRINTO");
  tft.setTextSize(1);
  tft.setTextColor(ILI9341_WHITE);
  tft.setCursor(70, 120);
  tft.print("apanhe as celulas, fuja dos drones");
  Serial.println("Robo no labirinto! Use os botoes.");
  tone(BUZ, 523, 100); delay(120); tone(BUZ, 784, 160);
  delay(900);
  novoNivel();
}

void loop() {
  unsigned long t = millis();
  int pedido = lerDirecao();
  if (pedido >= 0) rquer = pedido;

  // robô: um passo a cada 130 ms (vira quando a direção pedida estiver livre)
  if (t - tRobo >= 130) {
    tRobo = t;
    int ox = rx, oy = ry;
    prx = rx; pry = ry;
    for (int i = 0; i < 3; i++) { pdx[i] = dx[i]; pdy[i] = dy[i]; }
    if (roboPassa(ry + DY[rquer], rx + DX[rquer])) rdir = rquer;
    if (roboPassa(ry + DY[rdir], rx + DX[rdir])) {
      rx += DX[rdir];
      ry += DY[rdir];
    }
    if (temCelula(ry, rx)) {
      bool bateria = casa(ry, rx) == 'o';
      tiraCelula(ry, rx);
      restam--;
      pontos += bateria ? 50 : 10;
      if (bateria) {
        semEnergiaAte = t + 6000;
        Serial.println("Bateria! Os drones ficaram sem energia");
        tone(BUZ, 330, 60);
      } else tone(BUZ, 1200, 8);
      placar();
    }
    if (ox != rx || oy != ry) desenhaCasa(oy, ox);
    desenhaRobo();
    verificaChoques();
  }

  // drones: um pouco mais lentos sem energia; mais rápidos em cada nível
  unsigned long passo = (t < semEnergiaAte ? 260 : 175) - min(nivel - 1, 5) * 10;
  if (t - tDrones >= passo) {
    tDrones = t;
    prx = rx; pry = ry;
    for (int i = 0; i < 3; i++) {
      int ox = dx[i], oy = dy[i];
      pdx[i] = ox; pdy[i] = oy;
      moveDrone(i);
      if (ox != dx[i] || oy != dy[i]) desenhaCasa(oy, ox);
      desenhaDrone(i);
    }
    desenhaRobo();
    verificaChoques();
  }

  if (restam <= 0) {
    Serial.print("Nivel ");
    Serial.print(nivel);
    Serial.println(" completo!");
    for (int f = 600; f < 1500; f += 150) { tone(BUZ, f, 50); delay(60); }
    nivel++;
    delay(500);
    novoNivel();
  }
  delay(10);
}
`

const CODE_PLATAFORMAS = `// ==========================================
//  Aventura nas plataformas (TFT ILI9341 + 3 botões)
//  - a exploradora Lia corre (botões esquerda / direita) e salta
//    (botão saltar)
//  - apanhe as engrenagens (+10) e salte em cima dos robôs
//    rolantes para os desligar (+100)
//  - os picos e os buracos tiram uma vida
//  - 4 ecrãs: saia pela direita para passar ao seguinte;
//    a bandeira no último ecrã termina a aventura
//  TFT SPI: SCK D13, MOSI D11, CS D12, D/C D10, RST → 5V
//  Botões (ao GND, INPUT_PULLUP): esquerda D2, direita D3, saltar D4.
//  Buzzer passivo: D8
// ==========================================
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

const int TFT_CS = 12;
const int TFT_DC = 10;
Adafruit_ILI9341 tft = Adafruit_ILI9341(TFT_CS, TFT_DC);

const int B_ESQ = 2, B_DIR = 3, B_SALTO = 4, BUZ = 8;
const int T = 16, COLS = 20, ROWS = 14, TOPO = 16, ECRAS = 4;
const int LW = 10, LH = 14;          // tamanho da Lia (px)

// . ar  # chão  = plataforma de metal  ^ picos  g engrenagem
// E robô rolante  P partida  F bandeira  I mastro
const char MAPA[ECRAS][ROWS][COLS + 1] PROGMEM = {
  {
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "...........g........",
    "..........===.......",
    "......g.........g...",
    ".....===.......===..",
    "....................",
    ".P........E.........",
    "####################",
  },
  {
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "........g.....g.....",
    ".......===...===....",
    "....................",
    ".....E.......^^..E..",
    "########..##########",
  },
  {
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    ".............g......",
    "............===.....",
    "........##..........",
    "......####..........",
    "....######..........",
    "..g.######......E...",
    "##########..########",
  },
  {
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "....................",
    "..........g.........",
    ".....g...===.....F..",
    "....===..........I..",
    "..E.....^^.......I..",
    "####################",
  },
};

const uint16_t CEU = 0x3B3F;         // azul do céu
const uint16_t TERRA = 0x9A60;       // castanho
const uint16_t RELVA = 0x2DE4;       // verde
const uint16_t METAL = 0x8C71;
const uint16_t OURO = 0xFE60;
const uint16_t FATO = 0x05B6;        // fato verde-água da Lia
const uint16_t PELE = 0xF5EF;
const uint16_t CAPACETE = 0xFB20;    // laranja

int ecra = 0;
float lx, ly, vy = 0;                // posição (px, canto de cima) e velocidade vertical
bool noChao = false, olhaDireita = true;
int ox, oy;                          // onde a Lia foi desenhada da última vez
unsigned int apanhadas[ECRAS];       // engrenagens apanhadas (um bit por engrenagem do ecrã)
int pontos = 0, vidas = 3;

const int MAXR = 4;                  // robôs rolantes no ecrã
int rn = 0;
int rxp[MAXR], ryp[MAXR], rdir[MAXR], rox[MAXR];
bool rvivo[MAXR];
unsigned long tQuadro = 0;
bool saltoAntes = false;
unsigned long protegidaAte = 0;      // acabou de entrar no ecrã: os robôs ainda não a magoam

char casa(int r, int c) {
  if (c < 0 || c >= COLS) return '.';
  if (r < 0) return '.';
  if (r >= ROWS) return '.';
  return pgm_read_byte(&MAPA[ecra][r][c]);
}
bool solido(char k) { return k == '#' || k == '='; }
bool solidoEm(int px, int py) {
  if (py < 0) return false;
  return solido(casa(py / T, px / T));
}

// índice da engrenagem (ordem de leitura) para saber se já foi apanhada
int indiceEngrenagem(int r, int c) {
  int n = 0;
  for (int i = 0; i < r * COLS + c; i++)
    if (casa(i / COLS, i % COLS) == 'g') n++;
  return n;
}
bool apanhada(int r, int c) { return apanhadas[ecra] & (1u << indiceEngrenagem(r, c)); }

void desenhaCasa(int r, int c) {
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
  int x = c * T, y = TOPO + r * T;
  char k = casa(r, c);
  if (k == '#') {
    tft.fillRect(x, y, T, T, TERRA);
    if (!solido(casa(r - 1, c))) tft.fillRect(x, y, T, 4, RELVA);
    tft.drawPixel(x + 4, y + 9, 0x6180);
    tft.drawPixel(x + 11, y + 12, 0x6180);
    return;
  }
  tft.fillRect(x, y, T, T, CEU);
  if (k == '=') {
    tft.fillRect(x, y, T, 7, METAL);
    tft.drawFastHLine(x, y, T, ILI9341_LIGHTGREY);
    tft.drawPixel(x + 3, y + 3, ILI9341_DARKGREY);
    tft.drawPixel(x + 12, y + 3, ILI9341_DARKGREY);
  } else if (k == '^') {
    for (int i = 0; i < 4; i++) tft.fillTriangle(x + i * 4, y + T - 1, x + i * 4 + 3, y + T - 1, x + i * 4 + 1, y + 7, ILI9341_LIGHTGREY);
  } else if (k == 'g' && !apanhada(r, c)) {
    tft.fillCircle(x + 8, y + 8, 5, OURO);
    tft.fillRect(x + 7, y + 1, 3, 14, OURO);
    tft.fillRect(x + 1, y + 7, 14, 3, OURO);
    tft.fillCircle(x + 8, y + 8, 2, CEU);
  } else if (k == 'I') {
    tft.fillRect(x + 7, y, 2, T, ILI9341_WHITE);
  } else if (k == 'F') {
    tft.fillRect(x + 7, y + 2, 2, T - 2, ILI9341_WHITE);
    tft.fillTriangle(x + 9, y + 2, x + 9, y + 10, x + 16, y + 6, ILI9341_RED);
    tft.fillCircle(x + 8, y + 2, 2, OURO);
  }
}

// volta a pintar o fundo por baixo de um retângulo (as casas que ele tocava)
void repoe(int x, int y, int w, int h) {
  int c0 = x / T, c1 = (x + w - 1) / T;
  int r0 = (y - TOPO) / T, r1 = (y + h - 1 - TOPO) / T;
  for (int r = r0; r <= r1; r++)
    for (int c = c0; c <= c1; c++) desenhaCasa(r, c);
}

void desenhaLia(int x, int y) {
  int sy = y + TOPO;
  tft.fillRect(x + 1, sy, 8, 3, CAPACETE);                   // capacete
  tft.fillRect(x + 2, sy + 3, 6, 4, PELE);                   // cara
  tft.drawPixel(olhaDireita ? x + 6 : x + 3, sy + 4, ILI9341_BLACK);
  tft.fillRect(x + 1, sy + 7, 8, 4, FATO);                   // fato
  tft.fillRect(olhaDireita ? x : x + 8, sy + 7, 2, 3, CAPACETE);   // mochila
  tft.fillRect(x + 2, sy + 11, 2, 3, ILI9341_BLACK);         // botas
  tft.fillRect(x + 6, sy + 11, 2, 3, ILI9341_BLACK);
}

void desenhaRobo(int i) {
  int x = rxp[i], y = ryp[i] + TOPO;
  tft.fillCircle(x + 7, y + 9, 6, ILI9341_DARKGREY);
  tft.fillRect(x + 3, y + 3, 9, 5, METAL);
  tft.fillRect(rdir[i] > 0 ? x + 9 : x + 3, y + 4, 3, 2, ILI9341_RED);   // olho
}

void placar() {
  tft.fillRect(0, 0, 320, TOPO, ILI9341_BLACK);
  tft.setTextSize(1);
  tft.setTextColor(ILI9341_WHITE);
  tft.setCursor(4, 4);
  tft.print("PONTOS ");
  tft.print(pontos);
  tft.setCursor(130, 4);
  tft.print("ECRA ");
  tft.print(ecra + 1);
  tft.print("/4");
  for (int i = 0; i < vidas; i++) tft.fillRect(260 + i * 16, 4, 8, 9, CAPACETE);
}

void entraEcra(int n, bool pelaEsquerda) {
  ecra = n;
  tft.fillScreen(CEU);
  for (int r = 0; r < ROWS; r++)
    for (int c = 0; c < COLS; c++) desenhaCasa(r, c);
  rn = 0;
  for (int r = 0; r < ROWS; r++)
    for (int c = 0; c < COLS; c++) {
      char k = casa(r, c);
      if (k == 'P' && pelaEsquerda) { lx = c * T + 3; ly = r * T + 2; }
      if (k == 'E' && rn < MAXR) {
        rxp[rn] = c * T; ryp[rn] = r * T; rdir[rn] = 1; rvivo[rn] = true; rox[rn] = rxp[rn];
        desenhaRobo(rn);
        rn++;
      }
    }
  if (pelaEsquerda && n > 0) { lx = 2; ly = 11 * T; }
  if (!pelaEsquerda) lx = COLS * T - LW - 2;
  placar();
  protegidaAte = millis() + 1500;
  ox = (int)lx; oy = (int)ly;
  desenhaLia(ox, oy);
  Serial.print("Ecra ");
  Serial.println(ecra + 1);
}

void perdeVida(const char* porque) {
  vidas--;
  Serial.print(porque);
  Serial.print(" Vidas: ");
  Serial.println(vidas);
  for (int f = 700; f > 150; f -= 110) { tone(BUZ, f, 50); delay(60); }
  vy = 0;
  if (vidas <= 0) {
    tft.fillRect(60, 100, 200, 50, ILI9341_BLACK);
    tft.setTextSize(2);
    tft.setTextColor(ILI9341_RED);
    tft.setCursor(92, 108);
    tft.print("FIM DO JOGO");
    tft.setTextSize(1);
    tft.setTextColor(ILI9341_WHITE);
    tft.setCursor(80, 132);
    tft.print("saltar = jogar outra vez");
    Serial.print("Fim do jogo: ");
    Serial.print(pontos);
    Serial.println(" pontos");
    while (digitalRead(B_SALTO) == HIGH) delay(20);
    while (digitalRead(B_SALTO) == LOW) delay(20);
    vidas = 3;
    pontos = 0;
    for (int i = 0; i < ECRAS; i++) apanhadas[i] = 0;
    entraEcra(0, true);
    return;
  }
  // recomeça no início do ecrã
  entraEcra(ecra, true);
}

void venceu() {
  pontos += 500;
  Serial.print("Bandeira! Aventura completa com ");
  Serial.print(pontos);
  Serial.println(" pontos");
  int notas[] = { 523, 659, 784, 1047 };
  for (int i = 0; i < 4; i++) { tone(BUZ, notas[i], 120); delay(140); }
  tft.fillRect(50, 90, 220, 60, ILI9341_BLACK);
  tft.setTextSize(2);
  tft.setTextColor(OURO);
  tft.setCursor(70, 100);
  tft.print("CONSEGUIU!");
  tft.setTextSize(1);
  tft.setTextColor(ILI9341_WHITE);
  tft.setCursor(70, 126);
  tft.print("saltar = nova aventura");
  while (digitalRead(B_SALTO) == HIGH) delay(20);
  while (digitalRead(B_SALTO) == LOW) delay(20);
  pontos = 0;
  vidas = 3;
  for (int i = 0; i < ECRAS; i++) apanhadas[i] = 0;
  entraEcra(0, true);
}

// o que a Lia está a tocar: engrenagens, picos, bandeira
void tocaCasas() {
  int c0 = (int)lx / T, c1 = ((int)lx + LW - 1) / T;
  int r0 = (int)ly / T, r1 = ((int)ly + LH - 1) / T;
  for (int r = r0; r <= r1; r++)
    for (int c = c0; c <= c1; c++) {
      char k = casa(r, c);
      if (k == 'g' && !apanhada(r, c)) {
        apanhadas[ecra] |= (1u << indiceEngrenagem(r, c));
        pontos += 10;
        tone(BUZ, 1760, 30);
        Serial.println("Engrenagem +10");
        desenhaCasa(r, c);
        placar();
      } else if (k == '^' && (int)ly + LH - 1 >= r * T + 8) {
        perdeVida("Picos!");
        return;
      } else if (k == 'F' || k == 'I') {
        venceu();
        return;
      }
    }
}

void moveRobos() {
  for (int i = 0; i < rn; i++) {
    if (!rvivo[i]) continue;
    int nx = rxp[i] + rdir[i];
    int frente = rdir[i] > 0 ? nx + T - 1 : nx;
    int pe = ryp[i] + T;
    // vira nas paredes, nos picos e na beira das plataformas
    if (nx < 0 || nx > COLS * T - T || solidoEm(frente, ryp[i] + 4) || !solidoEm(frente, pe) || casa(ryp[i] / T, frente / T) == '^') rdir[i] = -rdir[i];
    else rxp[i] = nx;
    if (rxp[i] != rox[i]) {
      repoe(rox[i], ryp[i] + TOPO, T, T);
      rox[i] = rxp[i];
      desenhaRobo(i);
    }
    // choque com a Lia: por cima desliga o robô, de lado tira uma vida
    if (lx + LW > rxp[i] + 2 && lx < rxp[i] + T - 2 && ly + LH > ryp[i] + 3 && ly < ryp[i] + T) {
      if (vy > 0 && ly + LH < ryp[i] + 10) {
        rvivo[i] = false;
        repoe(rxp[i], ryp[i] + TOPO, T, T);
        vy = -4.5;
        pontos += 100;
        tone(BUZ, 988, 60);
        Serial.println("Robo desligado! +100");
        placar();
      } else if (millis() > protegidaAte) {
        perdeVida("Choque com um robo!");
        return;
      }
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(B_ESQ, INPUT_PULLUP);
  pinMode(B_DIR, INPUT_PULLUP);
  pinMode(B_SALTO, INPUT_PULLUP);
  tft.begin();
  tft.setRotation(1);
  tft.fillScreen(CEU);
  tft.setTextSize(3);
  tft.setTextColor(ILI9341_WHITE);
  tft.setCursor(50, 80);
  tft.print("PLATAFORMAS");
  tft.setTextSize(1);
  tft.setCursor(60, 120);
  tft.print("corra, salte e chegue a bandeira");
  Serial.println("Aventura nas plataformas! Botoes: esquerda, direita, saltar");
  tone(BUZ, 659, 100); delay(120); tone(BUZ, 988, 160);
  delay(900);
  entraEcra(0, true);
}

void loop() {
  unsigned long t = millis();
  if (t - tQuadro < 33) return;      // ~30 quadros por segundo
  tQuadro = t;

  // premido = LOW (o botão liga o pino ao GND)
  bool esq = digitalRead(B_ESQ) == LOW, dir = digitalRead(B_DIR) == LOW;
  bool salto = digitalRead(B_SALTO) == LOW;

  // correr: um passo de 2 px de cada vez, a parar nas paredes
  int passo = dir && !esq ? 2 : (esq && !dir ? -2 : 0);
  if (passo != 0) olhaDireita = passo > 0;
  for (int k = 0; k < 2 && passo != 0; k++) {
    float nx = lx + passo / 2;
    int borda = passo > 0 ? (int)nx + LW - 1 : (int)nx;
    if (solidoEm(borda, (int)ly) || solidoEm(borda, (int)ly + LH - 1) || solidoEm(borda, (int)ly + LH / 2)) break;
    lx = nx;
  }

  // saltar (só a partir do chão e uma vez por toque) e cair com a gravidade
  if (salto && !saltoAntes && noChao) { vy = -7; tone(BUZ, 880, 25); }
  saltoAntes = salto;
  vy += 0.6;
  if (vy > 8) vy = 8;
  float ny = ly + vy;
  noChao = false;
  if (vy > 0) {
    int pe = (int)ny + LH - 1;
    if (solidoEm((int)lx + 1, pe) || solidoEm((int)lx + LW - 2, pe)) {
      ny = (pe / T) * T - LH;        // pousa em cima da casa
      vy = 0;
      noChao = true;
    }
  } else if (vy < 0) {
    int cabeca = (int)ny;
    if (solidoEm((int)lx + 1, cabeca) || solidoEm((int)lx + LW - 2, cabeca)) {
      ny = (cabeca / T + 1) * T;     // bate com a cabeça
      vy = 0;
    }
  }
  ly = ny;

  // buraco: caiu para fora do ecrã
  if (ly > ROWS * T) { perdeVida("Caiu num buraco!"); return; }
  // bordas: passa ao ecrã seguinte / anterior
  if (lx > COLS * T - LW) {
    if (ecra < ECRAS - 1) { entraEcra(ecra + 1, true); return; }
    lx = COLS * T - LW;
  }
  if (lx < 0) {
    if (ecra > 0) { entraEcra(ecra - 1, false); return; }
    lx = 0;
  }

  // desenha só o que mudou
  int x = (int)lx, y = (int)ly;
  if (x != ox || y != oy) {
    repoe(ox, oy + TOPO, LW, LH);
    ox = x; oy = y;
    desenhaLia(x, y);
  }
  tocaCasas();
  moveRobos();
}
`

// Arduino + TFT ILI9341 (ligado como no exemplo do TFT) por cima; por baixo uma breadboard com
// os botões de pressão (um lado ao pino, o outro ao GND: INPUT_PULLUP) e o buzzer passivo.
// botoes: [id, pino, cor da tampa] da esquerda para a direita
function buildTftJogo(botoes) {
  const bb = mesa(part('bb', 'breadboard'), 40, 300)
  const colBotao = (i) => 4 + i * 5 // perna 1.l em <col>e: sinal na coluna col+2 (lado a–e), GND do lado f–j
  const parts = assentar([
    arduino(),
    mesa(part('tft', 'ili9341'), 150, -370),
    bb,
    ...botoes.map(([id, , cor], i) => plug(part(id, 'button', { config: { color: cor } }), bb, '1.l', `${colBotao(i)}e`)),
    plug(part('buz', 'buzzerPassive'), bb, '+', '25d'),
  ])
  const W = fios(parts)
  const up = (pin, tpin, y, c) => {
    const [ax] = W.at('uno', pin)
    const [bx] = W.at('tft', tpin)
    return W('uno', pin, 'tft', tpin, c, [[ax, y], [bx, y]])
  }
  const [x5] = W.at('uno', '5V')
  const [xg] = W.at('uno', 'GND.2')
  const [xv, yv] = W.at('tft', 'VCC')
  const [xl] = W.at('tft', 'LED')
  const [xr] = W.at('tft', 'RST')
  const [xt, yt] = W.at('bb', railAt('tn', 2))
  // pinos digitais → breadboard: sobem, contornam o Arduino pela direita e descem até à linha a
  // (o pino mais à direita vai por dentro e para a coluna mais à esquerda: os fios não se cruzam)
  const desce = (pin, hole, k, c) => {
    const [ax] = W.at('uno', pin)
    const [hx] = W.at('bb', hole)
    return W('uno', pin, 'bb', hole, c, [[ax, -106 - 6 * k], [175 + 8 * k, -106 - 6 * k], [175 + 8 * k, 155 + 8 * k], [hx, 155 + 8 * k]])
  }
  const wires = [
    up('GND.1', 'GND', -180, BLK),
    up('D13', 'SCK', -168, COR.verde),
    up('D12', 'CS', -156, COR.laranja),
    up('D11', 'MOSI', -144, COR.amarelo),
    up('D10', 'DC', -132, COR.roxo),
    W('uno', '5V', 'tft', 'VCC', RED, [[x5, 135], [-180, 135], [-180, -192], [xv, -192]]),
    W('tft', 'VCC', 'tft', 'LED', RED, [[xv, yv + 3], [xl, yv + 3]]),
    W('tft', 'VCC', 'tft', 'RST', RED, [[xv, yv + 1.5], [xr, yv + 1.5]]),
    // GND ao trilho − de cima (pela esquerda, por baixo do fio do 5V) e ponte para o − de baixo
    W('uno', 'GND.2', 'bb', railAt('tn', 2), BLK, [[xg, 145], [xt, 145], [xt, yt]]),
    W('bb', railAt('tn', 1), 'bb', railAt('bn', 1), BLK),
    // botões: sinal (linha a) ao pino; o outro lado (linha j) ao trilho − de baixo
    ...botoes.flatMap(([, pino], i) => {
      const c = colBotao(i) + 2
      return [desce(pino, `${c}a`, i, [COR.azul, COR.verde, COR.amarelo, COR.roxo][i]), W('bb', `${c}j`, 'bb', railAt('bn', c), BLK)]
    }),
    // buzzer passivo: + (25d) ao D8, − (28d) ao trilho − de cima
    desce('D8', '25a', botoes.length, COR.laranja),
    W('bb', '28a', 'bb', railAt('tn', 28), BLK),
  ]
  return { parts, wires }
}

const tftQuadros = (S) => new Set(S.samples.map((s) => s.live.tft?.ver)).size

export const PRESETS = {
  pong: {
    name: 'Jogo Pong com joystick (OLED)',
    cat: 'Jogos',
    track: 'mesa',
    build: buildPong,
    code: CODE_PONG,
    scenario: {
      inputs: [at(1.0, 2.5, (I) => (I.joy = { ...I.joy, y: 0.05 })), at(2.5, 4.0, (I) => (I.joy = { ...I.joy, y: 0.95 }))],
      check: (S) => {
        const fb = S.samples.map((s) => s.live.oled?.fb).filter(Boolean)
        const n = new Set(fb).size
        return n > 4 && S.serial.includes('Pong!') ? `OLED com ${n} imagens diferentes (bola a mexer); série: ${S.serial.split('\n')[0]}` : null
      },
    },
  },
  dinoLcd: {
    name: 'Jogo Dino salta-cactos (LCD 16×2)',
    cat: 'Jogos',
    track: 'mesa',
    build: buildDino,
    code: CODE_DINO,
    scenario: {
      inputs: [at(2.0, 2.2, (I) => (I.btn = { pressed: true })), at(3.2, 3.4, (I) => (I.btn = { pressed: true })), at(4.2, 4.4, (I) => (I.btn = { pressed: true }))],
      // emulação real: a LiquidCrystal_I2C verdadeira espera 1 s no init() → o jogo começa mais tarde
      inputsAvr: [at(4.6, 4.8, (I) => (I.btn = { pressed: true })), at(5.8, 6.0, (I) => (I.btn = { pressed: true })), at(7.0, 7.2, (I) => (I.btn = { pressed: true }))],
      avrSamples: 16,
      release: (I) => (I.btn = { pressed: false }),
      check: (S) => {
        const l = S.samples.map((s) => s.live.lcd?.lines?.join('|') || '')
        const n = new Set(l.filter((x) => x.includes('\u0007'))).size
        return n > 3 && S.serial.includes('Salto!') ? `LCD com ${n} quadros do jogo; o botão faz saltar` : null
      },
    },
  },
  labirintoTft: {
    name: 'Jogo Robô no labirinto (TFT + botões)',
    cat: 'Jogos',
    track: 'mesa',
    build: () => buildTftJogo([['bEsq', 'D2', '#1e88e5'], ['bCima', 'D3', '#43a047'], ['bBaixo', 'D4', '#fdd835'], ['bDir', 'D5', '#e53935']]),
    code: CODE_LABIRINTO,
    scenario: {
      // o robô parte para a esquerda; depois os botões mandam-no para cima e para a direita
      inputs: [at(3.0, 3.3, (I) => (I.bCima = { pressed: true })), at(4.5, 4.8, (I) => (I.bDir = { pressed: true }))],
      release: (I) => ['bEsq', 'bCima', 'bBaixo', 'bDir'].forEach((k) => (I[k] = { pressed: false })),
      check: (S) => {
        const n = tftQuadros(S)
        const m = S.serial.match(/: (\d+) celulas/)
        return n > 6 && m && S.serial.includes('Robo no labirinto') ? `TFT com ${n} imagens; ${m[1]} células no nível 1` : null
      },
    },
  },
  plataformasTft: {
    name: 'Jogo Aventura nas plataformas (TFT + botões)',
    cat: 'Jogos',
    track: 'mesa',
    build: () => buildTftJogo([['bEsq', 'D2', '#1e88e5'], ['bDir', 'D3', '#e53935'], ['bSalto', 'D4', '#43a047']]),
    code: CODE_PLATAFORMAS,
    scenario: {
      // corre para a direita e salta a meio
      inputs: [at(2.5, 7, (I) => (I.bDir = { pressed: true })), at(3.6, 3.8, (I) => (I.bSalto = { pressed: true })), at(3.8, 4.0, (I) => (I.bSalto = { pressed: false }))],
      release: (I) => ['bEsq', 'bDir', 'bSalto'].forEach((k) => (I[k] = { pressed: false })),
      check: (S) => {
        const n = tftQuadros(S)
        return n > 6 && S.serial.includes('Ecra 1') ? `TFT com ${n} imagens; série: ${S.serial.split('\n').slice(0, 2).join(' / ')}` : null
      },
    },
  },
}
