// AD590 na lata TO-52 com as três pernas: + e − e a perna da caixa (ligada à lata metálica; ligue-a
// ao GND para blindar ou deixe-a solta — não entra no circuito do sensor).
import { PITCH } from '../geometry.js'
import ad590 from './ad590.js'

export default {
  ...ad590,
  type: 'ad590c',
  name: 'Sensor de temperatura AD590 (TO-52, 3 pernas)',
  short: 'AD590 (3 p.)',
  description: `${ad590.description} Esta versão tem a terceira perna (caixa), ligada à lata metálica: ligue-a ao GND para blindar o sensor do ruído ou deixe-a sem ligação.`,
  pins: [
    { id: '+', label: '+ (V+)', pos: [0, 0, PITCH], kind: 'pwr' },
    { id: '-', label: '− (corrente de saída)', pos: [0, 0, -PITCH], kind: 'io' },
    { id: 'CASE', label: 'caixa (lata)', pos: [0, 0, 0], kind: 'pass' },
  ],
}
