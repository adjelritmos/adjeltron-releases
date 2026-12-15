// socket: TCP e UDP pela rede simulada (Wi-Fi do simulador): broker MQTT interno, HTTP/HTTPS, NTP e
// servidores da placa abertos no browser. A interface é a das portas oficiais.
#include <string.h>
#include "py/runtime.h"
#include "py/mphal.h"
#include "py/stream.h"
#include "py/mperrno.h"

typedef struct _sock_t {
    mp_obj_base_t base;
    int id;
    int type;
    int timeout; // ms, -1 = espera sempre
    mp_obj_t callback;
} sock_t;
static const mp_obj_type_t sock_type;

#define SOCK_STREAM 1
#define SOCK_DGRAM 2

static mp_obj_t host(qstr op, size_t n, const mp_obj_t *a) {
    mp_obj_t args[6] = { MP_OBJ_NEW_QSTR(op) };
    memcpy(args + 1, a, n * sizeof(mp_obj_t));
    return adj_host(n + 1, args);
}
static sock_t *sock_new(int id, int type) {
    sock_t *s = mp_obj_malloc_with_finaliser(sock_t, &sock_type);
    s->id = id;
    s->type = type;
    s->timeout = -1;
    s->callback = mp_const_none;
    return s;
}
static mp_obj_t sock_make_new(const mp_obj_type_t *type_in, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 0, 4, false);
    int type = n_args > 1 ? mp_obj_get_int(args[1]) : SOCK_STREAM;
    mp_obj_t a = MP_OBJ_NEW_SMALL_INT(type);
    return MP_OBJ_FROM_PTR(sock_new(mp_obj_get_int(host(MP_QSTR_socket, 1, &a)), type));
}
static void addr_of(mp_obj_t addr, mp_obj_t *out) {
    mp_obj_t *items;
    size_t n;
    mp_obj_get_array(addr, &n, &items);
    if (n < 2) {
        mp_raise_ValueError(NULL);
    }
    out[0] = items[0];
    out[1] = items[1];
}
static void check_open(sock_t *s) {
    if (s->id < 0) {
        mp_raise_OSError(MP_EBADF);
    }
}
// espera que o socket fique pronto; devolve false se o tempo acabar
static bool wait_for(sock_t *s, int flags) {
    double end = s->timeout < 0 ? 1e18 : adj_now + s->timeout * 1000.0;
    for (;;) {
        adj_sync();
        if (adj_sock_poll(s->id) & (flags | 4)) {
            return true;
        }
        if (adj_now >= end) {
            return false;
        }
        mp_handle_pending(MP_HANDLE_PENDING_CALLBACKS_AND_EXCEPTIONS);
        adj_idle(end - adj_now);
    }
}

static mp_obj_t sock_connect(mp_obj_t self_in, mp_obj_t addr) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    check_open(s);
    mp_obj_t a[4] = { MP_OBJ_NEW_SMALL_INT(s->id), 0, 0, mp_obj_new_bool(s->timeout == 0) };
    addr_of(addr, a + 1);
    if (s->timeout > 0) {
        a[3] = MP_OBJ_NEW_SMALL_INT(s->timeout);
    }
    host(MP_QSTR_connect, 4, a);
    if (s->timeout == 0 && s->type == SOCK_STREAM) {
        mp_raise_OSError(MP_EINPROGRESS);
    }
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_2(sock_connect_obj, sock_connect);

static mp_obj_t sock_bind(mp_obj_t self_in, mp_obj_t addr) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    check_open(s);
    mp_obj_t a[3] = { MP_OBJ_NEW_SMALL_INT(s->id) };
    addr_of(addr, a + 1);
    host(MP_QSTR_bind, 3, a);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_2(sock_bind_obj, sock_bind);

static mp_obj_t sock_listen(size_t n, const mp_obj_t *args) {
    sock_t *s = MP_OBJ_TO_PTR(args[0]);
    check_open(s);
    mp_obj_t a = MP_OBJ_NEW_SMALL_INT(s->id);
    host(MP_QSTR_listen, 1, &a);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_listen_obj, 1, 2, sock_listen);

static mp_obj_t sock_accept(mp_obj_t self_in) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    check_open(s);
    if (!wait_for(s, 1)) {
        mp_raise_OSError(s->timeout == 0 ? MP_EAGAIN : MP_ETIMEDOUT);
    }
    mp_obj_t a = MP_OBJ_NEW_SMALL_INT(s->id);
    mp_obj_t r = host(MP_QSTR_accept, 1, &a); // [id, ip, porto]
    mp_obj_t *items;
    mp_obj_get_array_fixed_n(r, 3, &items);
    mp_obj_t t[2] = { MP_OBJ_FROM_PTR(sock_new(mp_obj_get_int(items[0]), SOCK_STREAM)), mp_obj_new_tuple(2, items + 1) };
    return mp_obj_new_tuple(2, t);
}
static MP_DEFINE_CONST_FUN_OBJ_1(sock_accept_obj, sock_accept);

static mp_uint_t sock_read(mp_obj_t self_in, void *buf, mp_uint_t size, int *errcode) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    if (s->id < 0) {
        *errcode = MP_EBADF;
        return MP_STREAM_ERROR;
    }
    if (size == 0) {
        return 0;
    }
    if (!wait_for(s, 1)) {
        *errcode = s->timeout == 0 ? MP_EAGAIN : MP_ETIMEDOUT;
        return MP_STREAM_ERROR;
    }
    adj_now += 30 + size * 0.2;
    int n = adj_sock_read(s->id, buf, size);
    if (n < 0) {
        *errcode = -n;
        return MP_STREAM_ERROR;
    }
    return n;
}
static mp_uint_t sock_write(mp_obj_t self_in, const void *buf, mp_uint_t size, int *errcode) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    if (s->id < 0) {
        *errcode = MP_EBADF;
        return MP_STREAM_ERROR;
    }
    adj_now += 60 + size * 0.5;
    int n = adj_sock_write(s->id, buf, size);
    if (n < 0) {
        *errcode = -n;
        return MP_STREAM_ERROR;
    }
    return n;
}
static void sock_close_id(sock_t *s) {
    if (s->id >= 0) {
        mp_obj_t a = MP_OBJ_NEW_SMALL_INT(s->id);
        s->id = -1;
        host(MP_QSTR_close, 1, &a);
    }
}
static mp_uint_t sock_ioctl(mp_obj_t self_in, mp_uint_t request, uintptr_t arg, int *errcode) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    if (request == MP_STREAM_POLL) {
        if (s->id < 0) {
            return MP_STREAM_POLL_NVAL;
        }
        int f = adj_sock_poll(s->id);
        mp_uint_t r = 0;
        if ((f & 5) && (arg & MP_STREAM_POLL_RD)) {
            r |= MP_STREAM_POLL_RD;
        }
        if ((f & 2) && (arg & MP_STREAM_POLL_WR)) {
            r |= MP_STREAM_POLL_WR;
        }
        if (f & 4) {
            r |= MP_STREAM_POLL_HUP;
        }
        return r;
    }
    if (request == MP_STREAM_CLOSE) {
        sock_close_id(s);
        return 0;
    }
    *errcode = MP_EINVAL;
    return MP_STREAM_ERROR;
}

static mp_obj_t sock_recv(size_t n_args, const mp_obj_t *args) {
    mp_int_t len = mp_obj_get_int(args[1]);
    vstr_t v;
    vstr_init_len(&v, len);
    int err = 0;
    mp_uint_t n = sock_read(args[0], v.buf, len, &err);
    if (n == MP_STREAM_ERROR) {
        mp_raise_OSError(err);
    }
    v.len = n;
    return mp_obj_new_bytes_from_vstr(&v);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_recv_obj, 2, 3, sock_recv);
static mp_obj_t sock_send(size_t n_args, const mp_obj_t *args) {
    mp_buffer_info_t b;
    mp_get_buffer_raise(args[1], &b, MP_BUFFER_READ);
    int err = 0;
    mp_uint_t n = sock_write(args[0], b.buf, b.len, &err);
    if (n == MP_STREAM_ERROR) {
        mp_raise_OSError(err);
    }
    return MP_OBJ_NEW_SMALL_INT(n);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_send_obj, 2, 3, sock_send);
static mp_obj_t sock_sendall(size_t n_args, const mp_obj_t *args) {
    sock_send(n_args, args);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_sendall_obj, 2, 3, sock_sendall);
static mp_obj_t sock_sendto(size_t n_args, const mp_obj_t *args) {
    sock_t *s = MP_OBJ_TO_PTR(args[0]);
    check_open(s);
    mp_obj_t a[4] = { MP_OBJ_NEW_SMALL_INT(s->id), args[1] };
    addr_of(args[n_args - 1], a + 2);
    return host(MP_QSTR_sendto, 4, a);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_sendto_obj, 3, 4, sock_sendto);
static mp_obj_t sock_recvfrom(size_t n_args, const mp_obj_t *args) {
    sock_t *s = MP_OBJ_TO_PTR(args[0]);
    mp_obj_t t[2];
    t[0] = sock_recv(n_args, args);
    mp_obj_t a = MP_OBJ_NEW_SMALL_INT(s->id);
    mp_obj_t *items;
    mp_obj_get_array_fixed_n(host(MP_QSTR_peer, 1, &a), 2, &items);
    t[1] = mp_obj_new_tuple(2, items);
    return mp_obj_new_tuple(2, t);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_recvfrom_obj, 2, 3, sock_recvfrom);

static mp_obj_t sock_settimeout(mp_obj_t self_in, mp_obj_t t) {
    sock_t *s = MP_OBJ_TO_PTR(self_in);
    s->timeout = t == mp_const_none ? -1 : (int)(mp_obj_get_float(t) * 1000);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_2(sock_settimeout_obj, sock_settimeout);
static mp_obj_t sock_setblocking(mp_obj_t self_in, mp_obj_t b) {
    ((sock_t *)MP_OBJ_TO_PTR(self_in))->timeout = mp_obj_is_true(b) ? -1 : 0;
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_2(sock_setblocking_obj, sock_setblocking);
static mp_obj_t sock_setsockopt(size_t n_args, const mp_obj_t *args) {
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_setsockopt_obj, 4, 4, sock_setsockopt);
static mp_obj_t sock_makefile(size_t n_args, const mp_obj_t *args) {
    return args[0];
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_makefile_obj, 1, 3, sock_makefile);
static mp_obj_t sock_fileno(mp_obj_t self_in) {
    return MP_OBJ_NEW_SMALL_INT(((sock_t *)MP_OBJ_TO_PTR(self_in))->id);
}
static MP_DEFINE_CONST_FUN_OBJ_1(sock_fileno_obj, sock_fileno);

static const mp_rom_map_elem_t sock_locals[] = {
    { MP_ROM_QSTR(MP_QSTR___del__), MP_ROM_PTR(&mp_stream_close_obj) },
    { MP_ROM_QSTR(MP_QSTR___enter__), MP_ROM_PTR(&mp_identity_obj) },
    { MP_ROM_QSTR(MP_QSTR___exit__), MP_ROM_PTR(&mp_stream___exit___obj) },
    { MP_ROM_QSTR(MP_QSTR_close), MP_ROM_PTR(&mp_stream_close_obj) },
    { MP_ROM_QSTR(MP_QSTR_bind), MP_ROM_PTR(&sock_bind_obj) },
    { MP_ROM_QSTR(MP_QSTR_listen), MP_ROM_PTR(&sock_listen_obj) },
    { MP_ROM_QSTR(MP_QSTR_accept), MP_ROM_PTR(&sock_accept_obj) },
    { MP_ROM_QSTR(MP_QSTR_connect), MP_ROM_PTR(&sock_connect_obj) },
    { MP_ROM_QSTR(MP_QSTR_send), MP_ROM_PTR(&sock_send_obj) },
    { MP_ROM_QSTR(MP_QSTR_sendall), MP_ROM_PTR(&sock_sendall_obj) },
    { MP_ROM_QSTR(MP_QSTR_sendto), MP_ROM_PTR(&sock_sendto_obj) },
    { MP_ROM_QSTR(MP_QSTR_recv), MP_ROM_PTR(&sock_recv_obj) },
    { MP_ROM_QSTR(MP_QSTR_recvfrom), MP_ROM_PTR(&sock_recvfrom_obj) },
    { MP_ROM_QSTR(MP_QSTR_setsockopt), MP_ROM_PTR(&sock_setsockopt_obj) },
    { MP_ROM_QSTR(MP_QSTR_settimeout), MP_ROM_PTR(&sock_settimeout_obj) },
    { MP_ROM_QSTR(MP_QSTR_setblocking), MP_ROM_PTR(&sock_setblocking_obj) },
    { MP_ROM_QSTR(MP_QSTR_makefile), MP_ROM_PTR(&sock_makefile_obj) },
    { MP_ROM_QSTR(MP_QSTR_fileno), MP_ROM_PTR(&sock_fileno_obj) },
    { MP_ROM_QSTR(MP_QSTR_read), MP_ROM_PTR(&mp_stream_read_obj) },
    { MP_ROM_QSTR(MP_QSTR_readinto), MP_ROM_PTR(&mp_stream_readinto_obj) },
    { MP_ROM_QSTR(MP_QSTR_readline), MP_ROM_PTR(&mp_stream_unbuffered_readline_obj) },
    { MP_ROM_QSTR(MP_QSTR_write), MP_ROM_PTR(&mp_stream_write_obj) },
};
static MP_DEFINE_CONST_DICT(sock_locals_dict, sock_locals);
static const mp_stream_p_t sock_stream = { .read = sock_read, .write = sock_write, .ioctl = sock_ioctl };
static MP_DEFINE_CONST_OBJ_TYPE(sock_type, MP_QSTR_socket, MP_TYPE_FLAG_NONE, make_new, sock_make_new, protocol, &sock_stream, locals_dict, &sock_locals_dict);

static mp_obj_t sock_getaddrinfo(size_t n_args, const mp_obj_t *args) {
    mp_obj_t ip = host(MP_QSTR_dns, 1, args);
    mp_obj_t addr[2] = { ip, mp_obj_new_int(mp_obj_is_int(args[1]) ? mp_obj_get_int(args[1]) : 0) };
    mp_int_t type = n_args > 3 && mp_obj_get_int(args[3]) ? mp_obj_get_int(args[3]) : SOCK_STREAM;
    mp_obj_t t[5] = { MP_OBJ_NEW_SMALL_INT(2), MP_OBJ_NEW_SMALL_INT(type), MP_OBJ_NEW_SMALL_INT(0), mp_obj_new_str("", 0), mp_obj_new_tuple(2, addr) };
    mp_obj_t tuple = mp_obj_new_tuple(5, t);
    return mp_obj_new_list(1, &tuple);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(sock_getaddrinfo_obj, 2, 6, sock_getaddrinfo);

static const mp_rom_map_elem_t globals[] = {
    { MP_ROM_QSTR(MP_QSTR___name__), MP_ROM_QSTR(MP_QSTR_socket) },
    { MP_ROM_QSTR(MP_QSTR_socket), MP_ROM_PTR(&sock_type) },
    { MP_ROM_QSTR(MP_QSTR_getaddrinfo), MP_ROM_PTR(&sock_getaddrinfo_obj) },
    { MP_ROM_QSTR(MP_QSTR_AF_INET), MP_ROM_INT(2) },
    { MP_ROM_QSTR(MP_QSTR_AF_INET6), MP_ROM_INT(10) },
    { MP_ROM_QSTR(MP_QSTR_SOCK_STREAM), MP_ROM_INT(SOCK_STREAM) },
    { MP_ROM_QSTR(MP_QSTR_SOCK_DGRAM), MP_ROM_INT(SOCK_DGRAM) },
    { MP_ROM_QSTR(MP_QSTR_SOCK_RAW), MP_ROM_INT(3) },
    { MP_ROM_QSTR(MP_QSTR_IPPROTO_TCP), MP_ROM_INT(6) },
    { MP_ROM_QSTR(MP_QSTR_IPPROTO_UDP), MP_ROM_INT(17) },
    { MP_ROM_QSTR(MP_QSTR_IPPROTO_IP), MP_ROM_INT(0) },
    { MP_ROM_QSTR(MP_QSTR_SOL_SOCKET), MP_ROM_INT(0xfff) },
    { MP_ROM_QSTR(MP_QSTR_SO_REUSEADDR), MP_ROM_INT(4) },
    { MP_ROM_QSTR(MP_QSTR_SO_KEEPALIVE), MP_ROM_INT(8) },
    { MP_ROM_QSTR(MP_QSTR_SO_BROADCAST), MP_ROM_INT(0x20) },
    { MP_ROM_QSTR(MP_QSTR_TCP_NODELAY), MP_ROM_INT(1) },
    { MP_ROM_QSTR(MP_QSTR_IP_ADD_MEMBERSHIP), MP_ROM_INT(3) },
};
static MP_DEFINE_CONST_DICT(globals_dict, globals);
const mp_obj_module_t adj_socket_module = { .base = { &mp_type_module }, .globals = (mp_obj_dict_t *)&globals_dict };
MP_REGISTER_EXTENSIBLE_MODULE(MP_QSTR_socket, adj_socket_module);
