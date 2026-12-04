// Seguidor de linha leve no chassi-PCB em T (shared/parts/chassisPcbLinha.js), montado como nos
// kits: 2 micro motores N20 em cima ao longo da beira de trás com as rodas de 43 mm por fora,
// LiPo 2S pequena sobre as janelas, driver TB6612 e Arduino Nano ao longo da haste, a régua de
// 8 sensores IR por baixo da ponta e a roda livre de esfera pequena antes dela. Os N20 são os de
// 1:298 (lentos e com binário). Física livre: o robô é empurrado pelas rodas na pista oval e a
// régua lê a linha com a pose real.
//
// O motor direito está espelhado (veio para +z): os fios dele vão trocados (BO1 → M−) para o
// mesmo comando o fazer andar para a frente.
import { H } from '../examples.js'

const { part, w, RED, BLK, COR } = H

// face de baixo da placa a 1,34 cm do chão (roda de 43 mm, veio do N20 0,81 cm acima dela)
const PLACA_Y = 1.36
// começa na parte de baixo da oval, virado para +x, com a régua (12,2 cm à frente do eixo)
// mesmo por cima da linha (x = 0, z = −55): arranca com o erro a 0
const START = [-12.2, PLACA_Y, -55]
const RODA = { diameter: 4.3, color: '#2f62d9' } // jante azul, como nos kits
const SENS = ['D2', 'D3', 'D4', 'D11', 'D12', 'A0', 'A1', 'A2'] // S1 … S8

function build() {
  const parts = [
    { ...part('pcb', 'chassisPcbLinha', { pos: START, sch: [820, 0] }), label: 'Chassi PCB' },
    { ...part('mE', 'n20Enc', { parent: ['pcb', 'motorL'], sch: [-640, -200], config: { ratio: 298 } }), label: 'Motor esquerdo' },
    part('rE', 'rubberWheel', { parent: ['mE', 'shaft'], config: RODA }),
    { ...part('mD', 'n20Enc', { parent: ['pcb', 'motorR'], sch: [-640, 200], config: { ratio: 298 } }), label: 'Motor direito' },
    part('rD', 'rubberWheel', { parent: ['mD', 'shaft'], config: RODA }),
    part('esf', 'casterBall', { parent: ['pcb', 'rodizio'], config: { size: 'small' } }),
    { ...part('reg', 'lineTracker8', { parent: ['pcb', 'sensores'], sch: [330, 0] }), label: 'Régua de sensores' },
    part('bat', 'lipo2sMini', { parent: ['pcb', 'top'], pos: [2.6, 0, 0], rot: [0, 90, 0], sch: [-330, 300] }),
    part('drv', 'tb6612', { parent: ['pcb', 'top'], pos: [4.9, 0, 0], rot: [0, 90, 0], sch: [-330, 0] }),
    part('nano', 'nano', { parent: ['pcb', 'top'], pos: [8.6, 0, 0], sch: [0, 0], config: { usb: false } }),
  ]
  const wires = [
    // energia: 7,4 V para os motores (VM) e para o VIN do Nano; 5 V do Nano para a lógica
    w('bat', '+', 'drv', 'VM', RED),
    w('bat', '+', 'nano', 'VIN', RED),
    w('bat', '-', 'nano', 'GND.1', BLK),
    w('drv', 'GND.2', 'nano', 'GND.2', BLK),
    w('nano', '5V', 'drv', 'VCC', RED),
    w('nano', '5V', 'drv', 'STBY', RED),
    // motor esquerdo no canal A, direito no B (fios trocados: está espelhado)
    w('nano', 'D5', 'drv', 'PWMA', COR.amarelo),
    w('nano', 'D7', 'drv', 'AIN1', COR.verde),
    w('nano', 'D8', 'drv', 'AIN2', COR.azul),
    w('nano', 'D6', 'drv', 'PWMB', COR.amarelo),
    w('nano', 'D9', 'drv', 'BIN1', COR.verde),
    w('nano', 'D10', 'drv', 'BIN2', COR.azul),
    w('drv', 'AO1', 'mE', 'M+', COR.laranja),
    w('drv', 'AO2', 'mE', 'M-', COR.roxo),
    w('drv', 'BO1', 'mD', 'M-', COR.laranja),
    w('drv', 'BO2', 'mD', 'M+', COR.roxo),
    // régua: S1 (esquerda) … S8 (direita), em cabo plano colorido
    w('nano', '5V', 'reg', 'VCC', RED),
    w('reg', 'GND', 'nano', 'GND.2', BLK),
    ...SENS.map((pin, i) => w('reg', `S${i + 1}`, 'nano', pin, [COR.castanho, COR.rosa, COR.laranja, COR.amarelo, COR.verde, COR.azul, COR.roxo, COR.cinza][i])),
  ]
  return { parts, wires }
}

const CODE = `// ==========================================
// Seguidor de linha no chassi-PCB em T
// Regua de 8 sensores IR (S1 = esquerda ... S8 = direita),
// 2 micro motores N20 com o driver TB6612 e controlo PD.
// ==========================================
const int SENS[8] = {2, 3, 4, 11, 12, A0, A1, A2};   // S1..S8 (HIGH = linha preta)

const int PWMA = 5, AIN1 = 7, AIN2 = 8;   // motor esquerdo
const int PWMB = 6, BIN1 = 9, BIN2 = 10;  // motor direito

const int BASE = 150;      // velocidade em reta (0-255)
const float KP = 40;       // quanto corrige pelo erro
const float KD = 140;      // trava a correcao (evita o zigue-zague)

float erroAnt = 0;

// v de -255 (tras) a 255 (frente)
void motor(int pwm, int in1, int in2, int v) {
  v = constrain(v, -255, 255);
  digitalWrite(in1, v >= 0 ? HIGH : LOW);
  digitalWrite(in2, v >= 0 ? LOW : HIGH);
  analogWrite(pwm, abs(v));
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 8; i++) pinMode(SENS[i], INPUT);
  pinMode(PWMA, OUTPUT); pinMode(AIN1, OUTPUT); pinMode(AIN2, OUTPUT);
  pinMode(PWMB, OUTPUT); pinMode(BIN1, OUTPUT); pinMode(BIN2, OUTPUT);
  Serial.println("Seguidor PCB pronto");
}

void loop() {
  // erro = posicao media da linha: -3.5 (esquerda) ... 0 (meio) ... +3.5 (direita)
  int n = 0;
  float soma = 0;
  for (int i = 0; i < 8; i++) {
    if (digitalRead(SENS[i]) == HIGH) {
      soma += i - 3.5;
      n++;
    }
  }
  float erro;
  if (n > 0) erro = soma / n;
  else erro = (erroAnt > 0) ? 4.5 : -4.5;   // perdeu a linha: vira para onde a viu

  float c = KP * erro + KD * (erro - erroAnt);
  erroAnt = erro;

  // linha a direita (erro > 0): o motor esquerdo acelera e o direito trava
  motor(PWMA, AIN1, AIN2, BASE + c);
  motor(PWMB, BIN1, BIN2, BASE - c);

  static unsigned long t = 0;
  if (millis() - t > 500) {
    t = millis();
    Serial.print("erro: ");
    Serial.println(erro);
  }
  delay(5);
}
`

export const PRESETS = {
  seguidorPcb: {
    name: 'Seguidor de linha leve (chassi-PCB em T, 8 sensores)',
    cat: 'Robótica',
    track: 'oval',
    tidy: true,
    build,
    code: CODE,
    // sem física (bancada de ensaio) o robô fica parado no início, com a linha debaixo dos sensores
    // do meio da régua → erro perto de 0 e os dois motores para a frente (o direito, espelhado, roda ao contrário)
    scenario: {
      check: (S) => {
        const L = S.samples.at(-1)?.live || {}
        const e = L.mE?.rpm ?? 0
        const d = L.mD?.rpm ?? 0
        const erro = +(S.serial.match(/erro: (-?[\d.]+)\s*$/)?.[1] ?? NaN)
        return Math.abs(erro) <= 0.5 && e > 0 && d < 0 ? `erro ${erro} (linha ao meio); rpm esquerdo ${Math.round(e)}, direito ${Math.round(-d)} → os dois para a frente` : null
      },
    },
  },
}
