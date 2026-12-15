# Parte do módulo rp2 que no firmware oficial é C: PIO (interpretado pelo simulador), flash e BOOTSEL.
import _adj


class Flash:
    def __init__(self, *, start=None, len=None):
        self._b = _adj.Flash()

    def readblocks(self, *a):
        return self._b.readblocks(*a)

    def writeblocks(self, *a):
        return self._b.writeblocks(*a)

    def ioctl(self, *a):
        return self._b.ioctl(*a)


class PIO:
    IN_LOW = 0
    IN_HIGH = 1
    OUT_LOW = 2
    OUT_HIGH = 3
    SHIFT_LEFT = 0
    SHIFT_RIGHT = 1
    JOIN_NONE = 0
    JOIN_TX = 1
    JOIN_RX = 2
    IRQ_SM0 = 0x100
    IRQ_SM1 = 0x200
    IRQ_SM2 = 0x400
    IRQ_SM3 = 0x800

    def __init__(self, id):
        self._id = id

    def state_machine(self, id, *args, **kw):
        return StateMachine(self._id * 4 + id, *args, **kw)

    def add_program(self, prog):
        pass

    def remove_program(self, prog=None):
        pass

    def irq(self, handler=None, trigger=0xF00, hard=False):
        _adj.on(8 + self._id, None if handler is None else lambda f, _h=handler, _s=self: _h(_s))


def _base(x):
    if x is None:
        return -1
    return _adj.gpio(x[0] if isinstance(x, (tuple, list)) else x)


class StateMachine:
    _all = {}

    def __new__(cls, id, *a, **k):
        if not 0 <= id < 8:
            raise ValueError("invalid StateMachine")
        o = cls._all.get(id)
        if o is None:
            o = cls._all[id] = object.__new__(cls)
            o._id = id
        return o

    def __init__(self, id, program=None, *args, **kw):
        if program is not None:
            self.init(program, *args, **kw)

    def init(self, prog, freq=-1, *, in_base=None, out_base=None, set_base=None, jmp_pin=None, sideset_base=None, in_shiftdir=None,
             out_shiftdir=None, push_thresh=None, pull_thresh=None):
        sh = prog[5]
        if in_shiftdir is not None:
            sh = sh & ~(1 << 18) | in_shiftdir << 18
        if out_shiftdir is not None:
            sh = sh & ~(1 << 19) | out_shiftdir << 19
        if push_thresh is not None:
            sh = sh & ~(31 << 20) | (push_thresh & 31) << 20
        if pull_thresh is not None:
            sh = sh & ~(31 << 25) | (pull_thresh & 31) << 25

        def t(x):
            return [] if x is None else [x] if isinstance(x, int) else list(x)

        _adj.call("pio", "init", self._id, list(prog[0]), prog[4], sh, t(prog[6]), t(prog[7]), t(prog[8]), freq,
                  _base(in_base), _base(out_base), _base(set_base), _base(sideset_base), _base(jmp_pin))

    def active(self, on=None):
        return _adj.call("pio", "active", self._id, on)

    def restart(self):
        _adj.call("pio", "restart", self._id)

    def exec(self, instr):
        if isinstance(instr, str):
            import rp2

            instr = rp2.asm_pio_encode(instr, 0)
        _adj.call("pio", "exec", self._id, instr)

    def get(self, buf=None, shift=0):
        if buf is None:
            return _adj.call("pio", "get", self._id) >> shift
        for i in range(len(buf)):
            buf[i] = _adj.call("pio", "get", self._id) >> shift
        return buf

    def put(self, value, shift=0):
        if isinstance(value, int):
            value = (value,)
        _adj.call("pio", "put", self._id, [(v << shift) & 0xFFFFFFFF for v in value])

    def rx_fifo(self):
        return _adj.call("pio", "rx", self._id)

    def tx_fifo(self):
        return _adj.call("pio", "tx", self._id)

    def irq(self, handler=None, trigger=1, hard=False):
        _adj.on(self._id, None if handler is None else lambda f, _h=handler, _s=self: _h(_s))


def bootsel_button():
    return _adj.call("bootsel")


def country(code=None):
    import network

    return network.country(code) if code else network.country()
