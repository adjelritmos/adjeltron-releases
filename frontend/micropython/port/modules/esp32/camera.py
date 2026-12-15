# Câmara do ESP32 (ESP32-CAM, OV2640/OV7670), com as duas interfaces mais usadas em MicroPython:
#   import camera; camera.init(0, format=camera.JPEG); img = camera.capture()
#   from camera import Camera, FrameSize, PixelFormat; cam = Camera(); img = cam.capture()
import _adj


class PixelFormat:
    RGB565 = 0
    YUV422 = 1
    YUV420 = 2
    GRAYSCALE = 3
    JPEG = 4
    RGB888 = 5


class FrameSize:
    R96X96 = 0
    QQVGA = 1
    QCIF = 2
    HQVGA = 3
    R240X240 = 4
    QVGA = 5
    CIF = 6
    HVGA = 7
    VGA = 8
    SVGA = 9
    XGA = 10
    HD = 11
    SXGA = 12
    UXGA = 13


class GrabMode:
    WHEN_EMPTY = 0
    LATEST = 1


JPEG = 4
GRAYSCALE = 3
RGB565 = 0
YUV422 = 1
RGB888 = 5
PSRAM = 0
DRAM = 1
XCLK_10MHz = 10000000
XCLK_20MHz = 20000000
EFFECT_NONE = 0
EFFECT_NEG = 1
EFFECT_BW = 2
EFFECT_RED = 3
EFFECT_GREEN = 4
EFFECT_BLUE = 5
EFFECT_RETRO = 6
WB_NONE = 0
WB_SUNNY = 1
WB_CLOUDY = 2
WB_OFFICE = 3
WB_HOME = 4
FRAME_96X96 = 0
FRAME_QQVGA = 1
FRAME_QCIF = 2
FRAME_HQVGA = 3
FRAME_240X240 = 4
FRAME_QVGA = 5
FRAME_CIF = 6
FRAME_HVGA = 7
FRAME_VGA = 8
FRAME_SVGA = 9
FRAME_XGA = 10
FRAME_HD = 11
FRAME_SXGA = 12
FRAME_UXGA = 13
_ERR = {0x106: "ESP_ERR_NOT_SUPPORTED", 0x103: "ESP_ERR_INVALID_STATE", 0x20001: "ESP_ERR_CAMERA_NOT_DETECTED", 0x20003: "ESP_ERR_CAMERA_NOT_SUPPORTED"}
_PINS = ("d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "vsync", "href", "pclk", "xclk", "siod", "sioc", "reset", "pwdn")


def _start(fmt, size, quality, pins):
    import time

    r = _adj.call("camera", "init", fmt, size, quality, [-1 if p is None else _adj.gpio(p) if p != -1 else -1 for p in pins])
    time.sleep_ms(300)
    return r


def _grab():
    import time

    r = _adj.call("camera", "capture")
    if r is None:
        time.sleep_ms(100)
        return None
    time.sleep_ms(r[0])
    return r[1]


# ---------- funções do módulo ----------
def init(id=0, *, format=JPEG, framesize=None, quality=12, fb_location=PSRAM, xclk_freq=XCLK_20MHz, **pins):
    e = _start(format, FRAME_QVGA if framesize is None else framesize, quality, [pins.get(p, -1) for p in _PINS])
    if e:
        raise OSError("Camera Init Failed (%s)" % _ERR.get(e, hex(e)))
    return True


def deinit():
    _adj.call("camera", "deinit")
    return True


def capture():
    r = _grab()
    if r is None:
        raise OSError("Camera Capture Failed")
    return r


def _set(name, v):
    _adj.call("camera", "set", name, v)


def flip(v):
    _set("vflip", v)


def mirror(v):
    _set("hmirror", v)


def framesize(v):
    _set("framesize", v)


def quality(v):
    _set("quality", v)


def contrast(v):
    _set("contrast", v)


def saturation(v):
    _set("saturation", v)


def brightness(v):
    _set("brightness", v)


def speffect(v):
    _set("special_effect", v)


def whitebalance(v):
    _set("wb_mode", v)


# ---------- classe Camera ----------
class Camera:
    def __init__(self, *, data_pins=None, pclk_pin=None, vsync_pin=None, href_pin=None, sda_pin=None, scl_pin=None, xclk_pin=None,
                 powerdown_pin=None, reset_pin=None, xclk_freq=20000000, frame_size=FrameSize.QQVGA, pixel_format=PixelFormat.RGB565,
                 jpeg_quality=85, fb_count=1, grab_mode=GrabMode.WHEN_EMPTY, init=True):
        d = list(data_pins) if data_pins else [-1] * 8
        self._pins = d + [vsync_pin, href_pin, pclk_pin, xclk_pin, sda_pin, scl_pin, reset_pin, powerdown_pin]
        self._cfg = [pixel_format, frame_size, jpeg_quality]
        self._on = False
        if init:
            self.init()

    def init(self):
        if self._on:
            return
        f, s, q = self._cfg
        e = _start(f, s, 64 - q * 63 // 100, self._pins)
        if e:
            raise OSError(e, "Failed to initialize camera: " + _ERR.get(e, hex(e)))
        self._on = True

    def deinit(self):
        self._on = False
        deinit()

    def capture(self):
        if not self._on:
            raise OSError("Camera not initialized")
        r = _grab()
        return None if r is None else memoryview(r)

    def frame_available(self):
        return self._on

    def free_buffer(self):
        pass

    def reconfigure(self, *, frame_size=None, pixel_format=None, grab_mode=None, fb_count=None):
        if pixel_format is not None:
            self._cfg[0] = pixel_format
        if frame_size is not None:
            self._cfg[1] = frame_size
        self.deinit()
        self.init()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.deinit()

    def get_sensor_name(self):
        return _adj.call("camera", "sensor")

    def get_pixel_width(self):
        return _adj.call("camera", "size")[0]

    def get_pixel_height(self):
        return _adj.call("camera", "size")[1]

    def get_pixel_format(self):
        return self._cfg[0]

    def get_frame_size(self):
        return self._cfg[1]

    def set_frame_size(self, v):
        self._cfg[1] = v
        _set("framesize", v)

    def set_quality(self, v):
        _set("quality", 64 - v * 63 // 100)

    def __getattr__(self, name):
        if name.startswith("set_"):
            return lambda v, _n=name[4:]: _set(_n, int(v))
        raise AttributeError(name)
