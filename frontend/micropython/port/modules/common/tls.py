# TLS: a encriptação é feita pelo simulador (a ligação sai mesmo em HTTPS/TLS quando o porto o pede),
# por isso aqui o socket é devolvido tal como está.
import _adj

PROTOCOL_TLS_CLIENT = 0
PROTOCOL_TLS_SERVER = 1
PROTOCOL_DTLS_CLIENT = 2
PROTOCOL_DTLS_SERVER = 3
CERT_NONE = 0
CERT_OPTIONAL = 1
CERT_REQUIRED = 2


class SSLContext:
    def __init__(self, protocol):
        self.protocol = protocol
        self.verify_mode = CERT_REQUIRED if protocol in (0, 2) else CERT_NONE
        self.check_hostname = protocol in (0, 2)

    def load_cert_chain(self, certfile, keyfile):
        pass

    def load_verify_locations(self, cafile=None, cadata=None):
        pass

    def set_ciphers(self, ciphers):
        pass

    def get_ciphers(self):
        return ["TLS-ECDHE-RSA-WITH-AES-128-GCM-SHA256"]

    def wrap_socket(self, sock, *, server_side=False, do_handshake_on_connect=True, server_hostname=None, client_id=None):
        _adj.call("tls", sock.fileno(), server_hostname)
        return sock


def wrap_socket(sock, server_side=False, key=None, cert=None, cert_reqs=CERT_NONE, cadata=None, server_hostname=None, do_handshake=True):
    return SSLContext(PROTOCOL_TLS_SERVER if server_side else PROTOCOL_TLS_CLIENT).wrap_socket(sock, server_side=server_side, server_hostname=server_hostname)
