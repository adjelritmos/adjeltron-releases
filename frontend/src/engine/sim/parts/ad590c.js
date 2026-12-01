// AD590 de 3 pernas: o mesmo sensor (parts/ad590.js); a perna da caixa só toca na lata.
import ad590 from './ad590.js'

export default {
  ...ad590,
  type: 'ad590c',
  stamp(ctx) {
    ad590.stamp(ctx)
    // a lata está isolada do sensor (só uma fuga desprezável, para a perna não ficar a flutuar)
    ctx.cond('CASE', '-', 1e-12)
  },
}
