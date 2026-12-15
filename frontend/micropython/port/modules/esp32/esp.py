# Módulo esp (funções antigas, mantidas por compatibilidade).
import _adj

LOG_NONE = 0
LOG_ERROR = 1
LOG_WARNING = 2
LOG_INFO = 3
LOG_DEBUG = 4
LOG_VERBOSE = 5


def osdebug(*_):
    pass


def flash_size():
    return 4194304


def flash_user_start():
    return 0x200000


def freemem():
    import gc

    return gc.mem_free()


def neopixel_write(pin, grb, is800khz):
    from machine import bitstream

    bitstream(pin, 0, (400, 850, 800, 450), grb)
