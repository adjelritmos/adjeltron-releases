// Balança (célula de carga + HX711): pesa o que se monta no prato e o que a física diz que está
// pousado na barra (setWorld.loads), além do peso virtual do controlo.
import { bench, part, wire, test, near } from '../part-bench.js'

const G = 'uno.GND.1'
const CODE = `#include "HX711.h"
HX711 b;
void setup(){ Serial.begin(9600); b.begin(3, 2); b.set_scale(420.0); b.tare(); }
void loop(){ Serial.println(b.get_units(3), 1); }`
const fios = [wire('uno.5V', 'hx.VCC'), wire(G, 'hx.GND'), wire('uno.D3', 'hx.DT'), wire('uno.D2', 'hx.SCK')]
const ultimo = (b) => +b.serial.trim().split(/\s+/).at(-1)

test('HX711: peça montada no prato é pesada (massa real da peça), tara a descontar', async () => {
  // bloco de aço 2 × 2 × 2 cm (62,8 g) no prato
  const peso = part('peso', 'bloco', { x: 2, y: 2, z: 2, material: 'aco' }, { parent: { id: 'hx', mount: 'prato' } })
  const b = await bench({ parts: [part('uno', 'arduino'), part('hx', 'hx711'), peso], wires: fios, code: CODE })
  b.advance(2)
  // a tara (setup) já conta com o bloco montado: get_units ≈ 0; o total em live inclui-o
  near(b.engine.live.hx.grams, 62.8, 0.5, 'massa total na barra (live.grams)')
  near(ultimo(b), 0, 2, 'depois da tara com o bloco no prato')
})

test('HX711: objeto solto pousado (força de contacto vinda da física) + peso virtual', async () => {
  const b = await bench({ parts: [part('uno', 'arduino'), part('hx', 'hx711')], wires: fios, code: CODE })
  b.advance(1.5)
  near(ultimo(b), 0, 2, 'vazia')
  b.engine.setWorld({ loads: { hx: 250 } })
  b.advance(1.5)
  near(ultimo(b), 250, 3, 'objeto de 250 g pousado (física)')
  b.inputs.hx = { value: 100 }
  b.advance(1.5)
  near(ultimo(b), 350, 3, 'objeto + peso virtual de 100 g')
  b.engine.setWorld({ loads: { hx: 0 } })
  b.advance(1.5)
  near(ultimo(b), 100, 3, 'objeto retirado')
})
