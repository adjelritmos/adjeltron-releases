// Microfones (os KY-037/038 com comparador estão em soundSensor.js / bigSoundSensor.js):
//  - electretMic: cápsula de eletreto solta (CMA-4544PF-W), 2 terminais
//  - max4466: eletreto + amplificador de ganho fixo (trimpot, 25–125 ×)
//  - max9814: eletreto + amplificador com controlo automático de ganho (AGC)
//  - soundSensorFC04: eletreto + comparador, só saída digital (LOW com som)
//  - inmp441: microfone digital MEMS com I2S
// Comportamento: frontend/src/engine/sim/parts/microfones.js
import { rowZ } from '../geometry.js'

const LEVEL = { kind: 'slider', label: 'Nível sonoro', unit: 'dB', min: 30, max: 120, step: 1, default: 40 }
const top = (x, z) => ({ view: 'top', x: [-x, x], z: [-z, z] })

const electretMic = {
  type: 'electretMic',
  name: 'Microfone de eletreto (cápsula)',
  short: 'Microfone',
  cat: 'sensor',
  description:
    'Cápsula de microfone de 9,7 mm (tipo CMA-4544PF-W), o componente que está dentro dos módulos de som. Não dá tensão sozinha: lá dentro um transístor puxa ~0,25 mA, que o som faz variar um bocadinho. Ligação: + a uma resistência de 2,2 kΩ que vai ao 5V, e − (o terminal ligado à caixa de metal) ao GND. No + ficam ~4,45 V com o som por cima: só ~6 mV com um som forte (94 dB = 1 pascal). É pouco para o analogRead() (1 passo = 4,9 mV): tire a parte fixa com um condensador e amplifique (LM358, MAX4466) antes de ler.',
  size: [1.0, 0.95, 1.0],
  mass: 0.8,
  collider: { radius: 0.485, height: 0.67, pos: [0, 0.6, 0] },
  pins: [
    { id: '+', label: '+ (saída, com resistência ao VCC)', pos: [0, 0.05, -0.127], kind: 'pass' },
    { id: '-', label: '− (caixa, GND)', pos: [0, 0.05, 0.127], kind: 'pass' },
  ],
  interactive: LEVEL,
  view2d: top(0.6, 0.6),
}

const max4466 = {
  type: 'max4466',
  name: 'Microfone MAX4466 (amplificador com ganho ajustável)',
  short: 'MAX4466',
  cat: 'sensor',
  description:
    'Microfone de eletreto com amplificador de baixo ruído. VCC a 2,4–5 V (de preferência 3,3 V, que tem menos ruído), GND ao GND, OUT a uma entrada analógica. Em silêncio OUT fica a metade do VCC; o som faz a tensão subir e descer à volta desse valor. Ganho de 25 a 125 vezes no trimpot da parte de trás. Para medir o volume leia muitas amostras durante ~50 ms e faça máximo − mínimo. Com sons muito fortes a onda corta nos 0 V e no VCC.',
  size: [2.2, 1.1, 1.4],
  mass: 2.2,
  collider: { size: [2.2, 0.75, 1.4], pos: [0, 0.38, 0] },
  pins: rowZ(['OUT', 'GND', 'VCC'], -0.9, 0.3, ['out', 'gnd', 'pwr']),
  config: { gain: 100 },
  fields: [{ key: 'gain', label: 'Ganho (trimpot)', type: 'range', min: 25, max: 125, step: 5, unit: '×' }],
  interactive: LEVEL,
  view2d: top(1.2, 0.8),
}

const max9814 = {
  type: 'max9814',
  name: 'Microfone MAX9814 (ganho automático)',
  short: 'MAX9814',
  cat: 'sensor',
  description:
    'Microfone de eletreto com ganho automático (AGC): amplifica muito os sons fracos e baixa o ganho nos fortes, por isso uma voz longe e uma perto saem quase iguais — bom para detetar sons, mau para medir o volume. VDD 2,7–5,5 V, GND ao GND, OUT a uma entrada analógica: a onda anda à volta de 1,25 V (não de metade do VDD) com 2 V de ponta a ponta no máximo. GAIN escolhe o ganho máximo: no ar 60 dB (1000 ×), ao GND 50 dB, ao VDD 40 dB. AR muda a rapidez do AGC e pode ficar no ar.',
  size: [2.6, 1.1, 1.5],
  mass: 2.6,
  collider: { size: [2.6, 0.75, 1.5], pos: [0, 0.38, 0] },
  pins: rowZ(['AR', 'OUT', 'GAIN', 'VDD', 'GND'], -1.1, 0.3, ['in', 'out', 'in', 'pwr', 'gnd']),
  interactive: LEVEL,
  view2d: top(1.4, 0.85),
}

const soundSensorFC04 = {
  type: 'soundSensorFC04',
  name: 'Sensor de som FC-04 (só digital)',
  short: 'FC-04',
  cat: 'sensor',
  description:
    'Módulo de 3 pinos com microfone e comparador LM393: OUT está a HIGH em silêncio e vai a LOW (com o LED verde aceso) enquanto o som passa o limiar do trimpot — ao contrário do KY-038. VCC 3,3–5 V, GND ao GND, OUT a um pino digital. Serve para palmas e interruptores de som; não mede o volume. Os impulsos são curtos (a onda sobe e desce): leia muito depressa ou use uma interrupção em FALLING.',
  size: [3.2, 1.1, 1.5],
  mass: 3,
  collider: { size: [3.2, 0.8, 1.5], pos: [0, 0.4, 0] },
  pins: rowZ(['OUT', 'GND', 'VCC'], -1.4, 0.3, ['out', 'gnd', 'pwr']),
  config: { db: 70 },
  fields: [{ key: 'db', label: 'Limiar (trimpot)', type: 'range', min: 50, max: 100, step: 1, unit: 'dB' }],
  interactive: LEVEL,
  view2d: top(1.75, 0.85),
}

const inmp441 = {
  type: 'inmp441',
  name: 'Microfone digital INMP441 (I2S)',
  short: 'INMP441',
  cat: 'sensor',
  description:
    'Microfone MEMS com saída digital I2S, para o ESP32 gravar som a sério. VDD a 3,3 V (NUNCA 5 V), GND ao GND, SCK (relógio), WS (canal) e SD (dados) a três GPIO; L/R ao GND = canal esquerdo, ao VDD = direito (não o deixe no ar). No programa use a biblioteca ESP_I2S.h: I2S.setPins(SCK, WS, -1, SD); I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO); int32_t s = I2S.read() >> 8 dá a amostra de 24 bits. Um som de 94 dB dá −26 dBFS (5 % do máximo); satura aos 120 dB.',
  size: [1.5, 0.9, 1.5],
  mass: 1,
  collider: { size: [1.4, 0.45, 1.4], pos: [0, 0.23, 0] },
  pins: [...rowZ(['L/R', 'WS', 'SCK'], -0.508, 0.3, ['in', 'in', 'in']), ...rowZ(['GND', 'VDD', 'SD'], 0.508, 0.3, ['gnd', 'pwr', 'out'])],
  interactive: LEVEL,
  view2d: top(0.95, 0.85),
}

export default [electretMic, max4466, max9814, soundSensorFC04, inmp441]
