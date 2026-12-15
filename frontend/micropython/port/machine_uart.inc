// UART: bytes trocados com os módulos ligados aos pinos TX/RX no circuito simulado.
#include "py/stream.h"
#include "py/mperrno.h"

#define IRQ_RX 1
#define IRQ_RXIDLE 2
#define IRQ_BREAK 4
#define MICROPY_PY_MACHINE_UART_CLASS_CONSTANTS \
    { MP_ROM_QSTR(MP_QSTR_INV_TX), MP_ROM_INT(1) }, \
    { MP_ROM_QSTR(MP_QSTR_INV_RX), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_RTS), MP_ROM_INT(1) }, \
    { MP_ROM_QSTR(MP_QSTR_CTS), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_IRQ_RX), MP_ROM_INT(IRQ_RX) }, \
    { MP_ROM_QSTR(MP_QSTR_IRQ_RXIDLE), MP_ROM_INT(IRQ_RXIDLE) }, \
    { MP_ROM_QSTR(MP_QSTR_IRQ_BREAK), MP_ROM_INT(IRQ_BREAK) },

#define UARTS 3
typedef struct _machine_uart_obj_t {
    mp_obj_base_t base;
    int id;
    bool on;
    int baud, bits, parity, stop, tx, rx;
    uint32_t timeout, timeout_char;
    int trigger;
    mp_irq_obj_t *irq;
} machine_uart_obj_t;

MP_REGISTER_ROOT_POINTER(void *adj_uart_obj[3]);
extern int adj_uart_count, adj_uart_first;

static void mp_machine_uart_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    machine_uart_obj_t *self = MP_OBJ_TO_PTR(self_in);
    static const char *const parity[] = { "None", "0", "1" };
    mp_printf(print, "UART(%u, baudrate=%u, bits=%u, parity=%s, stop=%u, tx=%d, rx=%d, timeout=%u, timeout_char=%u)",
        self->id, self->baud, self->bits, parity[self->parity], self->stop, self->tx, self->rx, self->timeout, self->timeout_char);
}

static void uart_config(machine_uart_obj_t *self) {
    adj_uart_cfg(self->id, self->tx, self->rx, self->baud, self->irq ? self->trigger : 0);
}

static void mp_machine_uart_init_helper(machine_uart_obj_t *self, size_t n_args, const mp_obj_t *pos_args, mp_map_t *kw_args) {
    enum { A_baudrate, A_bits, A_parity, A_stop, A_tx, A_rx, A_rts, A_cts, A_txbuf, A_rxbuf, A_timeout, A_timeout_char, A_invert, A_flow };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_baudrate, MP_ARG_INT, {.u_int = 0} },
        { MP_QSTR_bits, MP_ARG_INT, {.u_int = 0} },
        { MP_QSTR_parity, MP_ARG_OBJ, {.u_obj = MP_OBJ_NEW_SMALL_INT(-1)} },
        { MP_QSTR_stop, MP_ARG_INT, {.u_int = 0} },
        { MP_QSTR_tx, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_rx, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_rts, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_cts, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_txbuf, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 256} },
        { MP_QSTR_rxbuf, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 256} },
        { MP_QSTR_timeout, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_timeout_char, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_invert, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 0} },
        { MP_QSTR_flow, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 0} },
    };
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all(n_args, pos_args, kw_args, MP_ARRAY_SIZE(allowed), allowed, a);
    if (a[A_baudrate].u_int > 0) {
        self->baud = a[A_baudrate].u_int;
    }
    if (a[A_bits].u_int) {
        if (a[A_bits].u_int < 5 || a[A_bits].u_int > 8) {
            mp_raise_ValueError(MP_ERROR_TEXT("invalid data bits"));
        }
        self->bits = a[A_bits].u_int;
    }
    if (a[A_parity].u_obj != MP_OBJ_NEW_SMALL_INT(-1)) {
        self->parity = a[A_parity].u_obj == mp_const_none ? 0 : (mp_obj_get_int(a[A_parity].u_obj) & 1) + 1;
    }
    if (a[A_stop].u_int) {
        if (a[A_stop].u_int > 2) {
            mp_raise_ValueError(MP_ERROR_TEXT("invalid stop bits"));
        }
        self->stop = a[A_stop].u_int;
    }
    if (a[A_tx].u_obj != mp_const_none) {
        self->tx = adj_gpio(a[A_tx].u_obj);
    }
    if (a[A_rx].u_obj != mp_const_none) {
        self->rx = adj_gpio(a[A_rx].u_obj);
    }
    #if ADJ_RP2
    // cada UART só sai em certos pinos
    if ((self->tx & 3) != 0 || (((self->tx + 4) >> 3) & 1) != self->id) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad TX pin"));
    }
    if ((self->rx & 3) != 1 || (((self->rx + 4) >> 3) & 1) != self->id) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad RX pin"));
    }
    #endif
    if (a[A_timeout].u_int >= 0) {
        self->timeout = a[A_timeout].u_int;
    }
    if (a[A_timeout_char].u_int >= 0) {
        self->timeout_char = a[A_timeout_char].u_int;
    }
    uint32_t min_char = 13000 / self->baud + 1;
    if (self->timeout_char < min_char) {
        self->timeout_char = min_char;
    }
    self->on = true;
    uart_config(self);
}

static mp_obj_t mp_machine_uart_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 1, MP_OBJ_FUN_ARGS_MAX, true);
    int id = mp_obj_get_int(args[0]);
    if (id < 0 || id >= adj_uart_count) {
        mp_raise_msg_varg(&mp_type_ValueError, MP_ERROR_TEXT("UART(%d) doesn't exist"), id);
    }
    machine_uart_obj_t *self = MP_STATE_PORT(adj_uart_obj)[id];
    if (!self) {
        self = mp_obj_malloc(machine_uart_obj_t, type);
        memset((char *)self + sizeof(mp_obj_base_t), 0, sizeof(*self) - sizeof(mp_obj_base_t));
        self->id = id;
        self->baud = 115200;
        self->bits = 8;
        self->stop = 1;
        #if ADJ_ESP32
        static const int8_t tx[] = { 1, 10, 17 }, rx[] = { 3, 9, 16 };
        #else
        static const int8_t tx[] = { 0, 4, 0 }, rx[] = { 1, 5, 0 };
        #endif
        self->tx = tx[id];
        self->rx = rx[id];
        MP_STATE_PORT(adj_uart_obj)[id] = self;
    }
    mp_map_t kw;
    mp_map_init_fixed_table(&kw, n_kw, args + n_args);
    mp_machine_uart_init_helper(self, n_args - 1, args + 1, &kw);
    return MP_OBJ_FROM_PTR(self);
}
static void mp_machine_uart_deinit(machine_uart_obj_t *self) {
    self->on = false;
    adj_uart_cfg(self->id, -1, -1, 0, 0);
}
static mp_int_t mp_machine_uart_any(machine_uart_obj_t *self) {
    adj_now += 1;
    adj_sync();
    return adj_uart_any(self->id);
}
static bool mp_machine_uart_txdone(machine_uart_obj_t *self) {
    adj_now += 1;
    return adj_uart_busy(self->id) <= 0;
}
static void mp_machine_uart_sendbreak(machine_uart_obj_t *self) {
    adj_wait_us(13e6 / self->baud);
}

static mp_uint_t uart_irq_trigger(mp_obj_t self_in, mp_uint_t trigger) {
    machine_uart_obj_t *self = MP_OBJ_TO_PTR(self_in);
    self->trigger = trigger;
    uart_config(self);
    return 0;
}
static int uart_flags;
static mp_uint_t uart_irq_info(mp_obj_t self_in, mp_uint_t type) {
    machine_uart_obj_t *self = MP_OBJ_TO_PTR(self_in);
    return type == MP_IRQ_INFO_FLAGS ? uart_flags : type == MP_IRQ_INFO_TRIGGERS ? self->trigger : 0;
}
static const mp_irq_methods_t uart_irq_methods = { .trigger = uart_irq_trigger, .info = uart_irq_info };
static mp_irq_obj_t *mp_machine_uart_irq(machine_uart_obj_t *self, bool any, mp_arg_val_t *a) {
    if (!self->irq) {
        self->irq = mp_irq_new(&uart_irq_methods, MP_OBJ_FROM_PTR(self));
    }
    if (any) {
        self->irq->handler = a[MP_IRQ_ARG_INIT_handler].u_obj;
        self->trigger = self->irq->handler == mp_const_none ? 0 : a[MP_IRQ_ARG_INIT_trigger].u_int;
        uart_config(self);
    }
    return self->irq;
}
// o simulador avisa que chegou um byte (IRQ_RX) ou que a linha parou (IRQ_RXIDLE)
void adj_uart_fire(int id, int flags) {
    machine_uart_obj_t *self = MP_STATE_PORT(adj_uart_obj)[id];
    if (self && self->irq && (self->trigger & flags)) {
        uart_flags = flags;
        mp_irq_handler(self->irq);
    }
}

static mp_uint_t mp_machine_uart_read(mp_obj_t self_in, void *buf, mp_uint_t size, int *errcode) {
    machine_uart_obj_t *self = MP_OBJ_TO_PTR(self_in);
    mp_uint_t got = 0;
    double end = adj_now + self->timeout * 1000.0;
    while (got < size) {
        adj_now += 1;
        adj_sync();
        int n = adj_uart_read(self->id, (uint8_t *)buf + got, size - got);
        if (n > 0) {
            got += n;
            end = adj_now + self->timeout_char * 1000.0;
            continue;
        }
        if (adj_now >= end) {
            break;
        }
        mp_event_wait_ms(1);
    }
    if (!got) {
        *errcode = MP_EAGAIN;
        return MP_STREAM_ERROR;
    }
    return got;
}
static mp_uint_t mp_machine_uart_write(mp_obj_t self_in, const void *buf, mp_uint_t size, int *errcode) {
    machine_uart_obj_t *self = MP_OBJ_TO_PTR(self_in);
    adj_now += 10;
    adj_uart_write(self->id, buf, size);
    // a FIFO e o buffer aceitam 256 bytes: acima disso o programa espera
    double busy = adj_uart_busy(self->id) - 256 * 1e7 / self->baud;
    if (busy > 0) {
        adj_wait_us(busy);
    }
    return size;
}
static mp_uint_t mp_machine_uart_ioctl(mp_obj_t self_in, mp_uint_t request, uintptr_t arg, int *errcode) {
    machine_uart_obj_t *self = MP_OBJ_TO_PTR(self_in);
    if (request == MP_STREAM_POLL) {
        mp_uint_t ret = 0;
        if ((arg & MP_STREAM_POLL_RD) && adj_uart_any(self->id)) {
            ret |= MP_STREAM_POLL_RD;
        }
        if ((arg & MP_STREAM_POLL_WR) && adj_uart_busy(self->id) < 256 * 1e7 / self->baud) {
            ret |= MP_STREAM_POLL_WR;
        }
        return ret;
    }
    if (request == MP_STREAM_FLUSH) {
        double us = adj_uart_busy(self->id);
        if (us > 0) {
            adj_wait_us(us);
        }
        return 0;
    }
    *errcode = MP_EINVAL;
    return MP_STREAM_ERROR;
}
