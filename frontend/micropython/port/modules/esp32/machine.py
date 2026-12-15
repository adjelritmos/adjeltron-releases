# Classes do machine do ESP32 que não precisam de C: RTC, DAC, TouchPad, I2S e SDCard.
import sys

_path = sys.path
sys.path = ()
try:
    from machine import *
finally:
    sys.path = _path
    del _path, sys
import _adj
import io

_wake = 0


def wake_reason():
    return _adj.call("wake_reason")


class RTC:
    def __init__(self, id=0):
        pass

    def datetime(self, dt=None):
        import time

        if dt is None:
            t = time.gmtime()
            return (t[0], t[1], t[2], t[6], t[3], t[4], t[5], time.time_ns() // 1000 % 1000000)
        self._set(dt[0], dt[1], dt[2], dt[4], dt[5], dt[6])

    def _set(self, *t):
        import time

        _adj.call("set_time", time.mktime(tuple(t) + (0, 0)) + 946684800)

    def init(self, dt):
        self.datetime(dt)

    def memory(self, data=None):
        if data is None:
            return _adj.call("rtc_mem")
        if len(data) > 2048:
            raise ValueError("buffer too long")
        _adj.call("rtc_mem", bytes(data))


class DAC:
    def __init__(self, pin, value=None):
        self._n = _adj.gpio(pin)
        if not _adj.call("dac", self._n, value or 0):
            raise ValueError("invalid pin")

    def write(self, value):
        if not 0 <= value <= 255:
            raise ValueError("value must be between 0 and 255")
        _adj.call("dac", self._n, value)
        _adj.spend(5)

    def __repr__(self):
        return "DAC(Pin(%d))" % self._n


class TouchPad:
    def __init__(self, pin):
        self._n = _adj.gpio(pin)
        if _adj.call("touch", self._n) is None:
            raise ValueError("invalid pin for touchpad")

    def config(self, value):
        pass

    def read(self):
        _adj.spend(500)
        return _adj.call("touch", self._n)


class I2S(io.IOBase):
    RX = 1
    TX = 2
    STEREO = 0
    MONO = 1

    def __init__(self, id, *, sck, ws, sd, mode, bits, format, rate, ibuf, mck=None):
        self._n = (_adj.gpio(sck), _adj.gpio(ws), _adj.gpio(sd))
        self._cfg = (mode, bits, format, rate)
        self._id = _adj.call("i2s", "open", *self._n, mode, bits, format, rate)
        self._cb = None

    def init(self, **kw):
        pass

    def irq(self, cb):
        self._cb = cb

    def _t(self, n):
        mode, bits, fmt, rate = self._cfg
        return n * 8000000 // (bits * (1 if fmt else 2) * rate)

    def write(self, buf):
        import time

        n = len(buf)
        _adj.call("i2s", "write", self._id, buf)
        if self._cb:
            from micropython import schedule

            Timer(-1).init(mode=Timer.ONE_SHOT, period=max(1, self._t(n) // 1000), callback=lambda t: self._cb(self))
        else:
            time.sleep_us(self._t(n))
        return n

    def readinto(self, buf):
        import time

        d = _adj.call("i2s", "read", self._id, len(buf))
        memoryview(buf)[: len(d)] = d
        if not self._cb:
            time.sleep_us(self._t(len(d)))
        return len(d)

    def ioctl(self, req, arg):
        return arg if req == 3 else 0

    def deinit(self):
        _adj.call("i2s", "close", self._id)

    @staticmethod
    def shift(*, buf, bits, shift):
        from array import array

        m = memoryview(buf)
        if bits == 16:
            import struct

            for i in range(0, len(m), 2):
                v = struct.unpack_from("<h", m, i)[0]
                v = v << shift if shift > 0 else v >> -shift
                struct.pack_into("<h", m, i, max(-32768, min(32767, v)))


class SDCard:
    # cartão microSD: no simulador a peça está ligada por SPI (slot=2 ou 3) ou é a da ESP32-CAM (slot=1)
    def __init__(self, slot=1, width=1, cd=None, wp=None, sck=None, miso=None, mosi=None, cs=None, cmd=None, data=None, freq=20000000):
        self._cs = -1 if cs is None else _adj.gpio(cs)
        self._n = _adj.call("sd", "open", slot, self._cs)
        if not self._n:
            raise OSError(16)

    def info(self):
        return (self._n * 512, 512)

    def readblocks(self, n, buf, off=0):
        memoryview(buf)[:] = _adj.call("sd", "read", self._cs, n * 512 + off, len(buf))
        _adj.spend(300 + len(buf) // 4)

    def writeblocks(self, n, buf, off=0):
        _adj.call("sd", "write", self._cs, n * 512 + off, buf)
        _adj.spend(1000 + len(buf) // 3)

    def ioctl(self, op, arg):
        if op == 4:
            return self._n
        if op == 5:
            return 512
        return 0

    def deinit(self):
        pass
