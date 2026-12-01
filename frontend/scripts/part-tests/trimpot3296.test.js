// Trimpot multivoltas 3296: divisor de tensão linear nas 25 voltas e o valor total escolhido.
import { bench, part, wire, test, near } from '../part-bench.js'

test('Trimpot 3296: 25 voltas de ponta a ponta, linear; 10 kΩ e 1 kΩ', async () => {
  for (const ohms of [10000, 1000]) {
    const b = await bench({
      parts: [part('uno', 'arduino'), part('tp', 'trimpot3296', { ohms })],
      wires: [wire('uno.5V', 'tp.B'), wire('tp.A', 'uno.GND.1'), wire('tp.W', 'uno.A0')],
    })
    const vcc = () => b.v('uno.5V', 'uno.GND.1')
    for (const turns of [0, 6.25, 12.5, 25]) {
      b.inputs.tp = { value: turns }
      b.advance(0.05)
      near(b.v('tp.W', 'uno.GND.1') / vcc(), 0.005 + 0.99 * (turns / 25), 0.01, `${ohms} Ω a ${turns} voltas`)
    }
  }
})
