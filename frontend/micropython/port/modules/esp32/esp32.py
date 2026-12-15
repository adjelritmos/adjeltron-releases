# Módulo esp32: NVS (a mesma memória das Preferences em C++), temperatura, pinos que acordam e RMT.
import _adj

WAKEUP_ALL_LOW = False
WAKEUP_ANY_HIGH = True
HEAP_DATA = 4
HEAP_EXEC = 1


class NVS:
    def __init__(self, namespace):
        self._ns = namespace

    def set_i32(self, key, value):
        _adj.call("nvs", "set", self._ns, key, "i32", value)

    def get_i32(self, key):
        v = _adj.call("nvs", "get", self._ns, key, "i32")
        if v is None:
            raise OSError(-4354, "ESP_ERR_NVS_NOT_FOUND")
        return v

    def set_blob(self, key, value):
        _adj.call("nvs", "set", self._ns, key, "blob", bytes(value) if not isinstance(value, str) else value.encode())

    def get_blob(self, key, buffer):
        v = _adj.call("nvs", "get", self._ns, key, "blob")
        if v is None:
            raise OSError(-4354, "ESP_ERR_NVS_NOT_FOUND")
        if len(v) > len(buffer):
            raise OSError(-4364, "ESP_ERR_NVS_INVALID_LENGTH")
        memoryview(buffer)[: len(v)] = v
        return len(v)

    def erase_key(self, key):
        if not _adj.call("nvs", "erase", self._ns, key):
            raise OSError(-4354, "ESP_ERR_NVS_NOT_FOUND")

    def commit(self):
        _adj.call("nvs", "commit")


def raw_temperature():
    return 127


def mcu_temperature():
    return 41


def hall_sensor():
    return 20


def wake_on_touch(wake):
    _adj.call("wake", "touch", wake)


def wake_on_ext0(pin=None, level=0):
    _adj.call("wake", "ext0", -1 if pin is None else _adj.gpio(pin), int(level))


def wake_on_ext1(pins=None, level=0):
    _adj.call("wake", "ext1", [] if pins is None else [_adj.gpio(p) for p in pins], int(level))


def wake_on_gpio(pins=None, level=0):
    wake_on_ext1(pins, level)


def gpio_deep_sleep_hold(enable):
    pass


def idf_heap_info(capabilities):
    return [(163840, 120000, 110592, 110000)]


class Partition:
    BOOT = 0
    RUNNING = 1
    TYPE_APP = 0
    TYPE_DATA = 1

    def __init__(self, id=1):
        self._b = _adj.Flash()

    @classmethod
    def find(cls, type=0, subtype=0xFF, label=None, block_size=4096):
        return [cls()] if type == 1 else []

    def info(self):
        n = self._b.ioctl(4, 0)
        return (1, 129, 0x200000, n * 4096, "vfs", False)

    def readblocks(self, *a):
        return self._b.readblocks(*a)

    def writeblocks(self, *a):
        return self._b.writeblocks(*a)

    def ioctl(self, *a):
        return self._b.ioctl(*a)


class RMT:
    PULSE_MAX = 32767

    def __init__(self, channel=0, *, pin, clock_div=8, idle_level=False, tx_carrier=None, resolution_hz=None):
        self._p = pin
        self._hz = resolution_hz or 80000000 // clock_div
        self._idle = bool(idle_level)
        self._loop = False
        pin.init(pin.OUT, value=self._idle)

    def source_freq(self=None):
        return 80000000

    def clock_div(self):
        return 80000000 // self._hz

    def wait_done(self, *, timeout=0):
        return True

    def loop(self, on):
        self._loop = on

    def write_pulses(self, duration, data=True):
        if isinstance(duration, int):
            levels = [bool(x) for x in data]
            ds = [duration] * len(levels)
        else:
            ds = list(duration)
            levels = [bool(data) ^ bool(i & 1) for i in range(len(ds))] if isinstance(data, (bool, int)) else [bool(x) for x in data]
        _adj.spend(_adj.call("pulses", _adj.gpio(self._p), [d * 1e6 / self._hz for d in ds], levels, self._idle))

    def active(self, *a):
        return False

    def deinit(self):
        pass
