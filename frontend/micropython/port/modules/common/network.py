# Wi-Fi da placa: o estado (redes virtuais, IP) é o mesmo modelo que o WiFi.h usa em C++.
import sys
import _adj

_ESP = sys.platform == "esp32"
STA_IF = 0
AP_IF = 1
MODE_11B = 1
MODE_11G = 2
MODE_11N = 4
AUTH_OPEN = 0
AUTH_WEP = 1
AUTH_WPA_PSK = 2
AUTH_WPA2_PSK = 3
AUTH_WPA_WPA2_PSK = 4
AUTH_WPA3_PSK = 6
if _ESP:
    STAT_IDLE = 1000
    STAT_CONNECTING = 1001
    STAT_GOT_IP = 1010
    STAT_NO_AP_FOUND = 201
    STAT_WRONG_PASSWORD = 202
    STAT_BEACON_TIMEOUT = 200
    STAT_ASSOC_FAIL = 203
    STAT_HANDSHAKE_TIMEOUT = 204
else:
    STAT_IDLE = 0
    STAT_CONNECTING = 1
    STAT_GOT_IP = 3
    STAT_NO_AP_FOUND = -2
    STAT_WRONG_PASSWORD = -3
    STAT_CONNECT_FAIL = -1

_hostname = "mpy-" + sys.platform if _ESP else "PicoW"
_country = "XX"


def hostname(name=None):
    global _hostname
    if name is None:
        return _hostname
    if len(name) > 32:
        raise ValueError("hostname too long")
    _hostname = name


def country(code=None):
    global _country
    if code is None:
        return _country
    if len(code) != 2:
        raise ValueError("country code must be 2 letters")
    _country = code


class WLAN:
    IF_STA = STA_IF
    IF_AP = AP_IF
    SEC_OPEN = 0
    SEC_WEP = 1
    SEC_WPA = 2
    SEC_WPA2 = 3
    SEC_WPA_WPA2 = 4
    SEC_WPA3 = 6
    PM_NONE = 0
    PM_PERFORMANCE = 1 if _ESP else 0xA11142
    PM_POWERSAVE = 2 if _ESP else 0xA11C81
    _all = {}

    def __new__(cls, interface=STA_IF):
        if interface not in (STA_IF, AP_IF):
            raise ValueError("invalid WLAN interface identifier")
        o = cls._all.get(interface)
        if o is None:
            o = cls._all[interface] = object.__new__(cls)
            o._if = interface
        return o

    def __init__(self, interface=STA_IF):
        pass

    def __repr__(self):
        return "<WLAN %s>" % ("AP" if self._if else "STA") if _ESP else "<CYW43 %s %s %s>" % (
            "AP" if self._if else "STA", "up" if self.isconnected() else "down", self.ifconfig()[0])

    def _w(self, op, *args):
        return _adj.call("wlan", self._if, op, *args)

    def active(self, on=None):
        if on is None:
            return self._w("active")
        self._w("active", bool(on))
        return bool(on) if _ESP else None

    def connect(self, ssid=None, key=None, *, bssid=None, security=None):
        if self._if:
            raise OSError("STA required" if not _ESP else "AP interface cannot connect")
        if _ESP and not self._w("active"):
            raise OSError("Wifi Not Started")
        self._w("connect", ssid, key)

    def disconnect(self):
        self._w("disconnect")

    def isconnected(self):
        return self._w("isconnected")

    def status(self, param=None):
        if param is None:
            s = self._w("status")
            return (STAT_IDLE, STAT_CONNECTING, STAT_GOT_IP, STAT_NO_AP_FOUND, STAT_WRONG_PASSWORD)[s]
        if param == "rssi":
            return self._w("rssi")
        if param == "stations":
            return [(bytes(m),) for m in self._w("stations")]
        raise ValueError("unknown status param")

    def scan(self, **_):
        import time

        if not self._w("active"):
            raise OSError("STA must be active")
        time.sleep_ms(2000)
        return [tuple(r) for r in self._w("scan")]

    def ifconfig(self, cfg=None):
        if cfg is None:
            return tuple(self._w("ifconfig"))
        if cfg == "dhcp":
            return self._w("static", None)
        self._w("static", *cfg)

    def ipconfig(self, *args, **kw):
        if args:
            c = self.ifconfig()
            return {"addr4": (c[0], c[1]), "gw4": c[2], "dhcp4": True, "has_dhcp4": self.isconnected(), "addr6": []}[args[0]]
        if "addr4" in kw:
            a = kw["addr4"]
            a = a.split("/")[0] if isinstance(a, str) else a[0]
            c = self.ifconfig()
            self._w("static", a, c[1], kw.get("gw4", c[2]), c[3])

    def config(self, *args, **kw):
        if args:
            k = args[0]
            if k in ("hostname", "dhcp_hostname"):
                return _hostname
            return self._w("get", "ssid" if k == "essid" else k)
        for k, v in kw.items():
            if k in ("hostname", "dhcp_hostname"):
                hostname(v)
            else:
                k = {"essid": "ssid", "password": "key", "authmode": "security"}.get(k, k)
                self._w("set", k, v)


def ipconfig(*args, **kw):
    if args:
        return {"dns": "192.168.4.1", "prefer": 4}[args[0]]
