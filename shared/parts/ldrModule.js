// Módulo sensor de luz (LDR GL5528 + comparador LM393), nas duas versões vendidas:
//   ldrModule  4 pinos VCC, GND, DO, AO
//   ldrModule3 3 pinos VCC, GND, DO (só a saída digital do comparador)
// Como o real: placa de 3,2 × 1,4 cm, barra de pinos em ângulo reto a sair pela ponta (−x) e o
// LDR deitado na outra ponta, com a face virada para fora (+x). A barra pode ser virada no painel
// (para cima, para baixo — encaixa na breadboard — ou para a frente): shared/pinOrient.js.
import { analogModuleDef } from './_analogModule.js'

// barra em ângulo reto: raiz em x = −1,4 (placa de 0 a 0,16), pino a 0,375 cm para fora
const ROOT_X = -1.4

const DESC_AO =
  'Placa com uma fotorresistência (LDR GL5528) num divisor com 10 kΩ, um comparador LM393 e um trimpot. VCC → 3V3 ou 5V, GND → GND, AO → entrada analógica, DO → pino digital. AO SOBE com o escuro (o LDR está do lado do GND): com luz de sala lê pouco (~350 de 4095 no ESP32), às escuras quase o máximo. DO: LOW com luz acima do limiar do trimpot (acende o LED "DO"), HIGH no escuro. Já traz o divisor: não precisa de resistência. No ESP32 use AO num pino do ADC1 (GPIO32–39): o ADC2 não funciona com o Wi‑Fi ligado. Na simulação: a luz ambiente ajusta-se no painel "Controlos" e soma-se a dos LEDs e lâmpadas acesos perto.'
const DESC_DO =
  'Versão de 3 pinos do módulo de luz: LDR (GL5528) com 10 kΩ, comparador LM393 e trimpot, só com a saída digital. VCC → 3V3 ou 5V, GND → GND, DO → pino digital (digitalRead). DO: LOW com luz acima do limiar do trimpot (acende o LED "DO"), HIGH no escuro — rode o trimpot para escolher a partir de que luz muda. Não dá o valor da luz: para isso use a versão de 4 pinos (AO). Na simulação: a luz ambiente ajusta-se no painel "Controlos" e soma-se a dos LEDs e lâmpadas acesos perto.'

export function ldrModuleDef({ type, name, short, description, order }) {
  const def = analogModuleDef({
    type,
    name,
    short,
    description,
    order,
    pinX: ROOT_X,
    size: [4.2, 0.6, 1.4],
    collider: { size: [4.2, 0.6, 1.4], pos: [-0.05, 0.3, 0] },
    view2d: { view: 'top', x: [-2.25, 2.05], z: [-0.75, 0.75] },
    interactive: { kind: 'slider', label: 'Luz', unit: 'lux', min: 0, max: 10000, step: 1, default: 300 },
    threshold: 0.5,
  })
  def.pins = def.pins.map((p) => ({ ...p, pos: [ROOT_X - 0.375, 0.285, p.pos[2]], dir: [-1, 0, 0] }))
  return def
}

export const ldrModule3 = ldrModuleDef({ type: 'ldrModule3', name: 'Módulo sensor de luz LDR (3 pinos, só DO)', short: 'LDR mód. 3p', description: DESC_DO, order: ['VCC', 'GND', 'DO'] })

export default ldrModuleDef({ type: 'ldrModule', name: 'Módulo sensor de luz LDR', short: 'LDR mód.', description: DESC_AO, order: ['VCC', 'GND', 'DO', 'AO'] })
