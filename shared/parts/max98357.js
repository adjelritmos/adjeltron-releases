// Amplificador I2S MAX98357A (placa azul de 19,4 × 17,8 mm do tipo Adafruit, 3 W em classe D,
// 2,5–5,5 V). Recebe o áudio já em digital (I2S: BCLK, LRC e DIN) — não precisa de DAC — e liga
// diretamente a um altifalante de 4–8 Ω no borne de cima (+ / −, saídas em ponte).
// Fila de 7 furos a 2,54 mm em baixo: LRC BCLK DIN GAIN SD GND Vin (entra na breadboard com uma
// barra de pinos). Na placa: SD tem 1 MΩ até ao Vin (por omissão toca (L+R)/2), GAIN solto = 9 dB.
//   SD: ao GND = desligado; solto = (L+R)/2; ao Vin = só o canal esquerdo; 680 kΩ ao Vin (~1 V) = direito
//   GAIN: solto 9 dB · ao GND 12 dB · ao Vin 6 dB · 100 kΩ ao GND 15 dB · 100 kΩ ao Vin 3 dB
// Comportamento: frontend/src/engine/sim/parts/max98357.js. O áudio vem do ESP_I2S.h
// (I2S.write / playWAV), que o põe no pino DOUT; `amp` diz aos altifalantes de onde vem o som.

// medidas em cm; +x à direita no editor 2D, +z para baixo
export const MAX357 = {
  W: 1.94,
  D: 1.78,
  T: 0.16,
  row: 0.76, // fila dos pinos (em baixo)
  term: { z: -0.287, pitch: 0.35, h: 0.85, d: 0.7 }, // borne do altifalante (3,5 mm), bocas para cima (−z)
  mount: [
    [-0.72, -0.62],
    [0.72, -0.62],
  ],
  chip: [0.55, -0.12],
}
const PITCH = 0.254
const IDS = [
  ['LRC', 'LRC (relógio de palavra / WS do I2S)', 'in'],
  ['BCLK', 'BCLK (relógio dos bits do I2S)', 'in'],
  ['DIN', 'DIN (dados de áudio I2S — ligue ao DOUT da placa)', 'in'],
  ['GAIN', 'GAIN (ganho: solto 9 dB, GND 12 dB, Vin 6 dB)', 'in'],
  ['SD', 'SD (desligar / canal: GND = desligado, solto = (L+R)/2, Vin = esquerdo)', 'in'],
  ['GND', 'GND', 'gnd'],
  ['VIN', 'Vin (alimentação 2,5–5,5 V)', 'pwr'],
]
const tz = MAX357.term.z
const tp = MAX357.term.pitch / 2
const ty = MAX357.T + MAX357.term.h * 0.33

export default {
  type: 'max98357',
  name: 'Amplificador I2S MAX98357A (3 W, classe D)',
  short: 'MAX98357A',
  cat: 'output',
  // os altifalantes nas saídas vão buscar o som ao pino da placa ligado ao DIN (sim/parts/somFechadura.js)
  amp: { 'SPK+': 'DIN', 'SPK-': 'DIN' },
  i2sAmp: true,
  description:
    'Amplificador mono de 3 W com entrada digital I2S: o ESP32 (ou o Pico) manda as amostras de áudio por 3 fios e o MAX98357A converte e amplifica — não precisa de DAC nem de filtros. Ligações: Vin a 5 V (ou 3,3 V, com menos potência) e GND ao GND; BCLK, LRC (WS) e DIN aos pinos do I2S (no ESP_I2S.h: i2s.setPins(BCLK, LRC, DOUT) — o DIN do amplificador vai ao DOUT da placa). O altifalante de 4–8 Ω vai no borne (+ e −); as saídas são em ponte, nunca ligue − ao GND. SD solto toca a média dos dois canais (L+R)/2, ao Vin só o esquerdo, ao GND desliga. GAIN solto = 9 dB; ao GND 12 dB, ao Vin 6 dB, com 100 kΩ ao GND 15 dB ou ao Vin 3 dB. Para estéreo use duas placas: uma com SD ao Vin (esquerdo) e outra com 680 kΩ do SD ao Vin (direito).',
  size: [MAX357.W, 1.0, MAX357.D],
  mass: 3,
  collider: { size: [MAX357.W, 0.3, MAX357.D], pos: [0, 0.15, 0] },
  plugDown: true, // fila de furos a 2,54 mm: com uma barra de pinos por baixo entra na breadboard (shared/seating.js)
  pins: [
    ...IDS.map(([id, label, kind], i) => ({ id, label, pos: [+((i - 3) * PITCH).toFixed(3), MAX357.T, MAX357.row], kind, conn: 'solder', dir: [0, 1, 0] })),
    // borne de parafuso: fora da grelha de 2,54 mm (não toca nos furos da breadboard por baixo)
    { id: 'SPK-', label: 'Altifalante − (saída em ponte)', pos: [-tp, ty, tz - MAX357.term.d / 2], kind: 'out', conn: 'screw', dir: [0, 0, -1] },
    { id: 'SPK+', label: 'Altifalante + (saída em ponte)', pos: [tp, ty, tz - MAX357.term.d / 2], kind: 'out', conn: 'screw', dir: [0, 0, -1] },
  ],
  view2d: { view: 'top', x: [-MAX357.W / 2 - 0.02, MAX357.W / 2 + 0.02], z: [-MAX357.D / 2 - 0.02, MAX357.D / 2 + 0.02] },
}
