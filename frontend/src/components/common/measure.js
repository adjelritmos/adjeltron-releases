// Medidas e posições (cm/mm): na interface mostram-se sempre em cm, com passo de 0,01 e
// mínimo 0 (os campos que aceitam negativos — deslocamentos, posições — mantêm o seu mínimo).
// Os valores guardados continuam na unidade do catálogo (ex.: mm da correia, do VL53L0X).
export const LEN_STEP = 0.01
export const isLen = (unit) => unit === 'cm' || unit === 'mm'
export const r2 = (v) => Math.round(Number(v) * 100) / 100

// vista em cm de um campo do catálogo { unit, min, max }: k converte o valor guardado em cm
export function lenView(f) {
  const k = f.unit === 'mm' ? 0.1 : 1
  const lo = f.min == null ? 0 : f.min * k
  return {
    unit: 'cm',
    step: LEN_STEP,
    min: lo < 0 ? lo : 0,
    max: f.max == null ? Infinity : f.max * k,
    toUi: (v) => r2((Number(v) || 0) * k),
    fromUi: (v) => Math.round((v / k) * 1000) / 1000,
  }
}
