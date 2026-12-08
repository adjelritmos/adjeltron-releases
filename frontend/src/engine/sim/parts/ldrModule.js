// Módulo LDR: VCC — 10 kΩ — AO — LDR — GND. Mais luz → LDR mais baixo → AO desce.
// O LM393 compara AO com o trimpot: abaixo do limiar (luz) DO = LOW e o LED acende.
// Luz e atraso do LDR como na peça "ldr" (ambiente do slider + LEDs/lâmpadas perto).
// A versão de 3 pinos (ldrModule3) é igual, sem o pino AO (o divisor fica só dentro da placa).
import { analogModule } from './_analogModule.js'
import { LDR_MODELS } from '../../../../../shared/parts/ldr.js'

const R_FIXED = 10000
const FACE = [1.96, 0.3, 0] // face sensível do LDR, deitado na ponta da placa (referencial da peça)

function target(lux) {
  const [r10, g] = LDR_MODELS.GL5528
  const rl = lux > 0 ? Math.max(60, r10 * Math.pow(lux / 10, -g)) : Infinity
  return 1 / (1 / rl + 1 / 1e6)
}

export const ldrModuleSim = (type, noAO = false) =>
  analogModule({
    type,
    noAO,
    threshold: 0.5,
    load: 1 / 1000,
    vmin: 3.0,
    aoFrac: ({ s, input }) => {
      const r = s.R ?? target(input.value ?? 300)
      return r / (r + R_FIXED)
    },
    trigger: 'below',
    activeLow: true, // DO = LOW com luz
    step({ s, input, invalidate, env, part }) {
      s.lux = env?.lightAt ? env.lightAt(part.id, FACE, null) : (input.value ?? 300)
      const t = target(s.lux)
      if (s.R == null) s.R = t
      const tau = t < s.R ? 20 : 30
      const ln = Math.log(s.R) + (Math.log(t) - Math.log(s.R)) * (1 - Math.exp(-1 / tau))
      const next = Math.abs(ln - Math.log(t)) < 1e-4 ? t : Math.exp(ln)
      if (Math.abs(next - s.R) / s.R > 0.002) invalidate()
      s.R = next
    },
    output({ live, s, input }) {
      live.lux = Math.round(s.lux ?? input.value ?? 300)
      live.ohms = Math.round(s.R ?? 0)
    },
  })

export default ldrModuleSim('ldrModule')
