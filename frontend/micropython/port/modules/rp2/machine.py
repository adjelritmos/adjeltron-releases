# Classes do machine do RP2040/RP2350 que não precisam de C: RTC e I2S.
import sys

_path = sys.path
sys.path = ()
try:
    from machine import *
finally:
    sys.path = _path
    del _path, sys
import _adj


class RTC:
    def __init__(self, id=0):
        pass

    def datetime(self, dt=None):
        import time

        if dt is None:
            t = time.gmtime()
            return (t[0], t[1], t[2], t[6], t[3], t[4], t[5], 0)
        _adj.call("set_time", time.mktime((dt[0], dt[1], dt[2], dt[4], dt[5], dt[6], 0, 0)))


class I2S:
    RX = 0
    TX = 1
    STEREO = 1
    MONO = 0

    def __init__(self, id, *, sck, ws, sd, mode, bits, format, rate, ibuf):
        self._cfg = (bits, format, rate)
        self._id = _adj.call("i2s", "open", _adj.gpio(sck), _adj.gpio(ws), _adj.gpio(sd), 2 if mode else 1, bits, 0 if format else 1, rate)
        self._cb = None

    def irq(self, cb):
        self._cb = cb

    def _t(self, n):
        bits, fmt, rate = self._cfg
        return n * 8000000 // (bits * (2 if fmt else 1) * rate)

    def write(self, buf):
        import time

        _adj.call("i2s", "write", self._id, buf)
        if self._cb:
            Timer(-1).init(mode=Timer.ONE_SHOT, period=max(1, self._t(len(buf)) // 1000), callback=lambda t: self._cb(self))
        else:
            time.sleep_us(self._t(len(buf)))
        return len(buf)

    def readinto(self, buf):
        import time

        d = _adj.call("i2s", "read", self._id, len(buf))
        memoryview(buf)[: len(d)] = d
        time.sleep_us(self._t(len(d)))
        return len(d)

    def deinit(self):
        _adj.call("i2s", "close", self._id)
