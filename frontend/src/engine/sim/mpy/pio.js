// PIO do RP2040/RP2350 (módulo rp2: StateMachine, asm_pio): interpretador das 9 instruções, com os
// relógios divididos e os atrasos certos. As máquinas correm em atraso até ao instante pedido e os
// flancos saem com a hora exata, por isso os modelos das peças (NeoPixel, servo, UART…) veem-nos bem.
const MAX_STEPS = 40000 // instruções por máquina e por ms (acima disto a máquina atrasa-se)
const mask = (n) => (n >= 32 ? 0xffffffff : 2 ** n - 1) >>> 0
const reverse = (v) => {
  let r = 0
  for (let i = 0; i < 32; i++) r = (r << 1) | ((v >>> i) & 1)
  return r >>> 0
}

// io: { hz, now(), level(gpio), set(gpio, v, us), dir(gpio, saída, us), irq(posição, flags), at(us, fn) }
export function createPio(io) {
  let sms = []
  let irqs = [0, 0] // 8 flags por bloco
  let waiting = [] // put()/get() à espera de espaço ou dados

  const create = (id) => ({
    id, blk: id >> 2, on: false, pc: 0, x: 0, y: 0, isr: 0, isrN: 0, osr: 0, osrN: 32, tx: [], rx: [], t: 0, delay: 0, prog: [], cfg: null, exec: null, stall: false,
  })
  const sm = (id) => (sms[id] ||= create(id))

  const pinsOut = (m, base, n, v, t) => {
    for (let i = 0; i < n; i++) io.set((base + i) & 31, (v >>> i) & 1, t)
  }
  const dirsOut = (m, base, n, v, t) => {
    for (let i = 0; i < n; i++) io.dir((base + i) & 31, !!((v >>> i) & 1), t)
  }
  const pinsIn = (base) => {
    let v = 0
    for (let i = 0; i < 32; i++) {
      const g = (base + i) & 31
      if (g < 30 && io.level(g)) v |= 1 << i
    }
    return v >>> 0
  }
  function push(m) {
    if (m.rx.length >= m.cfg.rxDepth) return false
    m.rx.push(m.isr >>> 0)
    m.isr = 0
    m.isrN = 0
    return true
  }
  function pull(m) {
    if (!m.tx.length) return false
    m.osr = m.tx.shift()
    m.osrN = 0
    return true
  }
  function setIrq(m, n, v) {
    const bit = 1 << n
    const old = irqs[m.blk]
    irqs[m.blk] = v ? old | bit : old & ~bit
    if (v && !(old & bit) && n < 4) {
      io.irq(m.blk * 4 + n, 1) // StateMachine.irq()
      io.irq(8 + m.blk, 0x100 << n) // PIO.irq()
    }
  }
  const irqIndex = (m, idx) => (idx & 0x10 ? (idx & 4) | ((idx + (m.id & 3)) & 3) : idx & 7)

  // uma instrução; devolve false se ficou parada (stall)
  function step(m, op, t) {
    const c = m.cfg
    const arg = (op >> 8) & 31
    const ssBits = c.side.length + (c.sideOpt ? 1 : 0)
    const delayBits = 5 - ssBits
    const delay = arg & mask(delayBits)
    if (ssBits) {
      const ss = arg >> delayBits
      if (!c.sideOpt || ss >> (ssBits - 1)) {
        const v = ss & mask(c.side.length)
        if (c.sideDir) dirsOut(m, c.sideBase, c.side.length, v, t)
        else pinsOut(m, c.sideBase, c.side.length, v, t)
      }
    }
    const a = (op >> 5) & 7
    const n = op & 31
    let jump = null
    switch (op >> 13) {
      case 0: { // jmp
        const y = [true, m.x === 0, m.x !== 0, m.y === 0, m.y !== 0, m.x !== m.y, io.level(c.jmpPin) === 1, m.osrN < c.pullThresh][a]
        if (a === 2) m.x = (m.x - 1) >>> 0
        if (a === 4) m.y = (m.y - 1) >>> 0
        if (y) jump = n
        break
      }
      case 1: { // wait
        const pol = a >> 2
        const src = a & 3
        if (src === 2) {
          const i = irqIndex(m, n)
          if (((irqs[m.blk] >> i) & 1) !== pol) return false
          if (pol) irqs[m.blk] &= ~(1 << i)
        } else {
          const g = src === 0 ? n : src === 1 ? (c.inBase + n) & 31 : (c.jmpPin + (n & 3)) & 31
          if (io.level(g) !== pol) return false
        }
        break
      }
      case 2: { // in
        const k = n || 32
        if (c.autopush && m.isrN >= c.pushThresh && !push(m)) return false
        const v = ([() => pinsIn(c.inBase), () => m.x, () => m.y, () => 0, () => 0, () => 0, () => m.isr, () => m.osr][a]() & mask(k)) >>> 0
        m.isr = (c.inRight ? (k === 32 ? v : (m.isr >>> k) | (v << (32 - k))) : k === 32 ? v : (m.isr << k) | v) >>> 0
        m.isrN = Math.min(32, m.isrN + k)
        if (c.autopush && m.isrN >= c.pushThresh) push(m)
        break
      }
      case 3: { // out
        const k = n || 32
        if (c.autopull && m.osrN >= c.pullThresh && !pull(m)) return false
        const v = (c.outRight ? m.osr & mask(k) : k === 32 ? m.osr : m.osr >>> (32 - k)) >>> 0
        m.osr = (k === 32 ? 0 : c.outRight ? m.osr >>> k : m.osr << k) >>> 0
        m.osrN = Math.min(32, m.osrN + k)
        if (a === 0) pinsOut(m, c.outBase, c.outN, v, t)
        else if (a === 1) m.x = v
        else if (a === 2) m.y = v
        else if (a === 4) dirsOut(m, c.outBase, c.outN, v, t)
        else if (a === 5) jump = v & 31
        else if (a === 6) (m.isr = v), (m.isrN = k)
        else if (a === 7) m.exec = v & 0xffff
        if (c.autopull && m.osrN >= c.pullThresh) pull(m)
        break
      }
      case 4: // push / pull
        if (op & 0x80) {
          if (c.autopull && m.osrN < c.pullThresh) break
          if (op & 0x40 && m.osrN < c.pullThresh) break // ifempty
          if (!pull(m)) {
            if (op & 0x20) return false
            m.osr = m.x
            m.osrN = 0
          }
        } else {
          if (op & 0x40 && m.isrN < c.pushThresh) break // iffull
          if (!push(m)) {
            if (op & 0x20) return false
            m.isr = 0
            m.isrN = 0
          }
        }
        break
      case 5: { // mov
        const src = n & 7
        let v = [() => pinsIn(c.inBase), () => m.x, () => m.y, () => 0, () => 0, () => (m.tx.length ? 0 : 0xffffffff), () => m.isr, () => m.osr][src]()
        const how = (n >> 3) & 3
        if (how === 1) v = ~v >>> 0
        else if (how === 2) v = reverse(v)
        if (a === 0) pinsOut(m, c.outBase, c.outN, v, t)
        else if (a === 1) m.x = v >>> 0
        else if (a === 2) m.y = v >>> 0
        else if (a === 4) m.exec = v & 0xffff
        else if (a === 5) jump = v & 31
        else if (a === 6) (m.isr = v >>> 0), (m.isrN = 0)
        else if (a === 7) (m.osr = v >>> 0), (m.osrN = 0)
        break
      }
      case 6: { // irq
        const i = irqIndex(m, n)
        if (a & 2) setIrq(m, i, 0)
        else if (m.irqWait) {
          if ((irqs[m.blk] >> i) & 1) return false
          m.irqWait = false
        } else {
          setIrq(m, i, 1)
          if (a & 1) {
            m.irqWait = true
            return false
          }
        }
        break
      }
      case 7: // set
        if (a === 0) pinsOut(m, c.setBase, c.setN, n, t)
        else if (a === 1) m.x = n
        else if (a === 2) m.y = n
        else if (a === 4) dirsOut(m, c.setBase, c.setN, n, t)
        break
    }
    m.delay = delay
    if (jump != null) m.pc = jump
    else if (m.running) m.pc = m.pc === c.wrap ? c.wrapTarget : (m.pc + 1) & 31
    return true
  }

  function settle() {
    if (!waiting.length) return
    waiting = waiting.filter((w) => !w())
  }
  // espera síncrona (no relógio da simulação): a máquina é observada de 20 em 20 µs
  let polling = false
  const poll = () => {
    polling = false
    pio.run(io.now())
    if (waiting.length) watch()
  }
  const watch = () => {
    if (polling) return
    polling = true
    io.at(io.now() + 20, poll)
  }
  const until = (test) => ({
    then(ok) {
      waiting.push(() => {
        const r = test()
        if (!r) return false
        ok(r.value)
        return true
      })
      watch()
    },
  })

  const pio = {
    get active() {
      return sms.some((m) => m?.on)
    },
    reset() {
      sms = []
      irqs = [0, 0]
      waiting = []
      polling = false
    },
    // corre todas as máquinas ligadas até ao instante us
    run(us) {
      const on = sms.filter((m) => m?.on)
      if (!on.length) return
      let budget = MAX_STEPS * on.length
      for (;;) {
        // a que está mais atrasada corre primeiro (elas podem falar entre si pelos irq)
        let m = null
        for (const c of on) if (c.t < us && (!m || c.t < m.t)) m = c
        if (!m || budget-- <= 0) break
        const op = m.exec ?? m.cfg.prog[m.pc] ?? 0
        m.running = m.exec == null
        const was = m.exec
        m.exec = null
        if (step(m, op, m.t)) {
          m.t += (1 + m.delay) * m.cfg.cycle
          m.idle = 0
        } else {
          if (was != null) m.exec = was
          m.t += m.cfg.cycle
          // parada à espera: se nenhuma outra pode avançar, salta para o fim
          if (++m.idle > 64 && on.every((c) => c === m || c.idle > 64)) {
            for (const c of on) if (c.idle > 64 && c.t < us) c.t = us
          }
        }
        if (waiting.length) settle()
      }
      if (budget <= 0) for (const m of on) if (m.t < us) m.t = us
      settle()
    },
    // prog: [instruções, execctrl, shiftctrl, out_init, set_init, sideset_init]
    init(id, prog, execctrl, shiftctrl, outInit, setInit, sideInit, freq, inBase, outBase, setBase, sideBase, jmpPin) {
      const m = (sms[id] = create(id))
      const bit = (v, n) => Math.floor(v / 2 ** n) % 2 === 1
      const field = (v, n, w) => Math.floor(v / 2 ** n) % 2 ** w
      const joinTx = bit(shiftctrl, 30)
      const joinRx = bit(shiftctrl, 31)
      const f = freq > 0 ? freq : io.hz
      m.cfg = {
        prog,
        wrapTarget: field(execctrl, 7, 5), wrap: field(execctrl, 12, 5),
        sideOpt: bit(execctrl, 30), sideDir: bit(execctrl, 29),
        autopush: bit(shiftctrl, 16), autopull: bit(shiftctrl, 17), inRight: bit(shiftctrl, 18), outRight: bit(shiftctrl, 19),
        pushThresh: field(shiftctrl, 20, 5) || 32, pullThresh: field(shiftctrl, 25, 5) || 32,
        txDepth: joinTx ? 8 : joinRx ? 0 : 4, rxDepth: joinRx ? 8 : joinTx ? 0 : 4,
        cycle: 1e6 / f,
        inBase: Math.max(0, inBase), outBase: Math.max(0, outBase), setBase: Math.max(0, setBase), sideBase: Math.max(0, sideBase), jmpPin: Math.max(0, jmpPin),
        outN: outInit.length || (outBase >= 0 ? 1 : 0), setN: setInit.length || (setBase >= 0 ? 1 : 0), side: sideInit,
      }
      // estado inicial dos pinos: IN_LOW 0, IN_HIGH 1, OUT_LOW 2, OUT_HIGH 3
      const t = io.now()
      for (const [base, list] of [[outBase, outInit], [setBase, setInit], [sideBase, sideInit]])
        if (base >= 0)
          list.forEach((v, i) => {
            io.set((base + i) & 31, v & 1, t)
            io.dir((base + i) & 31, v >= 2, t)
          })
    },
    active_(id, on) {
      const m = sm(id)
      if (on == null) return m.on
      if (on && !m.on) m.t = io.now()
      m.on = !!on && !!m.cfg
      return m.on
    },
    restart(id) {
      const m = sm(id)
      Object.assign(m, { x: 0, y: 0, isr: 0, isrN: 0, osr: 0, osrN: 32, pc: 0, delay: 0, exec: null, irqWait: false, t: io.now() })
    },
    exec(id, op) {
      const m = sm(id)
      if (!m.cfg) return
      this.run(io.now())
      m.running = false
      if (!step(m, op, io.now())) m.exec = op
    },
    // devolvem um objeto com then() quando a FIFO está cheia/vazia e o programa tem de esperar
    put(id, words) {
      const m = sm(id)
      this.run(io.now())
      const left = [...words]
      const go = () => {
        while (left.length && m.tx.length < (m.cfg?.txDepth ?? 4)) m.tx.push(left.shift() >>> 0)
        return !left.length
      }
      if (go()) return null
      return until(() => go() && { value: null })
    },
    get(id) {
      const m = sm(id)
      this.run(io.now())
      if (m.rx.length) return m.rx.shift()
      return until(() => m.rx.length > 0 && { value: m.rx.shift() })
    },
    rx: (id) => sm(id).rx.length,
    tx: (id) => sm(id).tx.length,
  }
  return pio
}
