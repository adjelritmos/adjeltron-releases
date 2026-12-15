// LiPo 1S de bolsa com placa de proteção (PCM): fonte Thévenin (1 célula; capacidade e resistência
// interna pelas medidas, shared/parts/lipoBolsa.js) que descarrega com a corrente. A proteção, como
// nas placas DW01 + MOSFET duplo, abre a saída quando a corrente passa de ~1,5 C durante ~10 ms ou a
// tensão desce abaixo de 2,9 V; volta a ligar quando a carga é retirada (corrente ~0) e a célula
// está acima de 3,0 V.
import { lipoCellVoltage } from '../../../../../shared/parts/lipo3s.js'
import { bolsaElec } from '../../../../../shared/parts/lipoBolsa.js'
import * as i18n from '../../../../../shared/i18n.js'

const OPEN = 1e6 // Ω: saída aberta pela proteção
const TRIP_S = 0.01 // s acima do limite até cortar

const chargeOf = (cfg, s, P) => (cfg.charge ?? 100) - ((s.usedAh || 0) / (P.mAh / 1000)) * 100
const ocvOf = (cfg, s, P) => lipoCellVoltage(chargeOf(cfg, s, P))

export default {
  type: 'lipoBolsa',
  stamp({ cfg, s, src }) {
    const P = bolsaElec(cfg)
    src('+', '-', ocvOf(cfg, s, P), s.cut ? OPEN : P.rint, { kind: 'lipo' })
  },
  step({ cfg, s, vd, dt, live, log }) {
    const P = bolsaElec(cfg)
    const v = vd('+', '-')
    const ocv = ocvOf(cfg, s, P)
    const i = (ocv - v) / (s.cut ? OPEN : P.rint)
    s.i = i
    s.usedAh = (s.usedAh || 0) + (Math.max(0, i) * dt) / 3600
    if (s.cut) {
      // proteção aberta: rearma sem carga (a tensão aos terminais volta à da célula)
      if (Math.abs(ocv - v) < 0.05 && ocv > 3.0 && s.cut !== 'empty') s.cut = null
      if (s.cut === 'empty' && ocv > 3.0) s.cut = null
      return
    }
    s.over = i > P.iMax ? (s.over || 0) + dt : 0
    if (s.over > TRIP_S) {
      s.cut = 'current'
      log(i18n.m(`⚠ LiPo ${P.mAh} mAh: ${i.toFixed(1)} A é mais do que a placa de proteção aguenta (~${P.iMax.toFixed(1)} A) — desligou a saída. Retire a carga para voltar a ligar.`, `⚠ ${P.mAh} mAh LiPo: ${i.toFixed(1)} A is more than the protection board handles (~${P.iMax.toFixed(1)} A) — it switched the output off. Remove the load to switch it back on.`), 'warn')
    } else if (v < P.vCut && v > 0.5) {
      s.cut = 'empty'
      log(i18n.m(`⚠ LiPo ${P.mAh} mAh a ${v.toFixed(2)} V: a placa de proteção desligou a saída (abaixo de ${P.vCut} V a célula estraga-se). Carregue-a.`, `⚠ ${P.mAh} mAh LiPo at ${v.toFixed(2)} V: the protection board switched the output off (below ${P.vCut} V the cell gets damaged). Charge it.`), 'warn')
    }
  },
  output({ cfg, s, vd, live }) {
    const P = bolsaElec(cfg)
    const v = vd('+', '-')
    live.v = Math.round(v * 100) / 100
    live.i = Math.round((s.i || 0) * 100) / 100
    live.cell = live.v
    live.charge = Math.max(0, Math.round(chargeOf(cfg, s, P) * 10) / 10)
    live.cut = s.cut || null
  },
  diagnose({ part, cfg, isC, vd, name, issues }) {
    const P = bolsaElec(cfg)
    const i = (ocvOf(cfg, {}, P) - vd('+', '-')) / P.rint
    if (i > P.iMax * 3)
      issues.push({
        level: 'warn',
        msg: i18n.m(`${name}: a carga pede ~${i.toFixed(1)} A, muito acima dos ~${P.iMax.toFixed(1)} A da placa de proteção — ela vai desligar a saída. Verifique se há um curto-circuito entre + e −.`, `${name}: the load draws ~${i.toFixed(1)} A, far above the protection board's ~${P.iMax.toFixed(1)} A — it will switch the output off. Check for a short between + and −.`),
        parts: [part.id],
      })
    if (!isC('+') || !isC('-'))
      issues.push({
        level: 'info',
        msg: i18n.m(`${name}: ligue a ficha JST (+ vermelho, − preto) ao circuito (motor de 3 V, elevador de 5 V, TP4056…).`, `${name}: connect the JST plug (+ red, − black) to the circuit (3 V motor, 5 V boost, TP4056…).`),
        parts: [part.id],
      })
    if ((cfg.charge ?? 100) < 15)
      issues.push({
        level: 'warn',
        msg: i18n.m(`${name} quase vazia (${cfg.charge} %): carregue-a (4,2 V) antes de a usar.`, `${name} almost empty (${cfg.charge} %): charge it (4.2 V) before using it.`),
        parts: [part.id],
      })
  },
}
