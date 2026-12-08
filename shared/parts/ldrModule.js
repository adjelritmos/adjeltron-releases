// Módulo sensor de luz (LDR GL5528 + comparador LM393): 4 pinos VCC, GND, DO, AO.
import { analogModuleDef } from './_analogModule.js'

export default analogModuleDef({
  type: 'ldrModule',
  name: 'Módulo sensor de luz LDR',
  short: 'LDR mód.',
  description:
    'Placa com uma fotorresistência (LDR GL5528) num divisor com 10 kΩ, um comparador LM393 e um trimpot. VCC → 3V3 ou 5V, GND → GND, AO → entrada analógica, DO → pino digital. AO SOBE com o escuro (o LDR está do lado do GND): com luz de sala lê pouco (~350 de 4095 no ESP32), às escuras quase o máximo. DO: LOW com luz acima do limiar do trimpot (acende o LED "DO"), HIGH no escuro. Já traz o divisor: não precisa de resistência. No ESP32 use AO num pino do ADC1 (GPIO32–39): o ADC2 não funciona com o Wi‑Fi ligado. Na simulação: a luz ambiente ajusta-se no painel "Controlos" e soma-se a dos LEDs e lâmpadas acesos perto.',
  order: ['VCC', 'GND', 'DO', 'AO'],
  pinX: -1.4,
  size: [3.15, 1.0, 1.4],
  collider: { size: [3.15, 0.95, 1.4], pos: [-0.12, 0.475, 0] },
  view2d: { view: 'top', x: [-1.75, 1.5], z: [-0.75, 0.75] },
  interactive: { kind: 'slider', label: 'Luz', unit: 'lux', min: 0, max: 10000, step: 1, default: 300 },
  threshold: 0.5,
})
