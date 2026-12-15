# ESP-NOW: só há uma placa na simulação, por isso o que se envia não chega a ninguém.
MAX_DATA_LEN = 250
KEY_LEN = 16
ADDR_LEN = 6
MAX_TOTAL_PEER_NUM = 20


class ESPNow:
    def __init__(self):
        self._on = False
        self._peers = {}

    def active(self, on=None):
        if on is None:
            return self._on
        self._on = bool(on)
        return self._on

    def config(self, *a, **k):
        pass

    def add_peer(self, mac, *a, **k):
        if bytes(mac) in self._peers:
            raise OSError(-12395, "ESP_ERR_ESPNOW_EXIST")
        self._peers[bytes(mac)] = a

    def del_peer(self, mac):
        if bytes(mac) not in self._peers:
            raise OSError(-12393, "ESP_ERR_ESPNOW_NOT_FOUND")
        del self._peers[bytes(mac)]

    def get_peers(self):
        return tuple((m, b"", 0, 0, False) for m in self._peers)

    def send(self, mac, msg=None, sync=True):
        import time

        if not self._on:
            raise OSError(-12389, "ESP_ERR_ESPNOW_NOT_INIT")
        if msg is None:
            mac, msg = b"\xff" * 6, mac
        time.sleep_ms(2)
        return bytes(mac) == b"\xff" * 6

    def irecv(self, timeout_ms=300000):
        import time

        time.sleep_ms(timeout_ms)
        return (None, None)

    recv = irecv

    def any(self):
        return False

    def irq(self, cb):
        pass

    def stats(self):
        return (0, 0, 0, 0, 0)
