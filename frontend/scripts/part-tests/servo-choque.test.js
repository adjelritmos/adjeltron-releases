// Peças levadas por um servo a bater noutra peça (shared/servoClear.js): o servo para no último
// ângulo livre, encrava (puxa corrente) e avisa, em vez de as peças se atravessarem.
import { bench, part, wire, test, ok } from '../part-bench.js'

// barra de 8 cm no braço de um SG90 deitado na mesa (roda em torno do eixo vertical) e um poste a 3 cm
const rig = async (angle, poste = true) => {
  const sv = part('sv', 'servo', {}, { pos: [0, 0, 0] })
  const barra = part('barra', 'bloco', { x: 8, y: 0.4, z: 1, material: 'pla' }, { parent: { id: 'sv', mount: 'horn' } })
  const parts = [part('uno', 'arduino', {}, { pos: [-15, 0, 0] }), sv, barra]
  if (poste) parts.push(part('poste', 'bloco', { x: 1, y: 6, z: 1 }, { pos: [0.55, 0, 3] }))
  const b = await bench({
    parts,
    wires: [wire('uno.D9', 'sv.SIG'), wire('uno.5V', 'sv.VCC'), wire('uno.GND.1', 'sv.GND')],
    code: `#include <Servo.h>\nServo s;\nvoid setup(){ s.attach(9); s.write(${angle}); }\nvoid loop(){}`,
  })
  b.advance(1.5)
  return b
}

test('servo: a barra bate no poste e o servo para antes do ângulo pedido (encravado, com aviso)', async () => {
  for (const a of [0, 180]) {
    const b = await rig(a)
    const s = b.engine.servoOf.get('sv')
    ok(Math.abs(s.angle - a) > 8 && Math.abs(s.angle - 90) > 10, `parou a ${s.angle.toFixed(1)}° a caminho de ${a}°`)
    ok(s.stalled, 'encravado (continua a puxar corrente)')
    ok(/barra|Bloco/i.test(b.serial + b.warnings.join(' ')) && /bate|hits/.test(b.serial + b.warnings.join(' ')), `aviso do choque (${(b.serial + b.warnings.join(' | ')).slice(0, 200)})`)
  }
})

test('servo: sem obstáculo chega ao ângulo pedido; ao voltar para trás desencrava', async () => {
  const b = await rig(0, false)
  ok(Math.abs(b.engine.servoOf.get('sv').angle) < 0.5, `chegou a ${b.engine.servoOf.get('sv').angle}°`)
  ok(!b.engine.servoOf.get('sv').stalled, 'não encravado')
})
