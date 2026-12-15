// Módulo _adj: a ponte dos módulos escritos em Python (network, camera, esp32…) para o simulador.
//   _adj.call(operação, *args)   pede algo ao simulador e espera a resposta
//   _adj.on(n, função)           função chamada quando o simulador emite o acontecimento n
//   _adj.Flash()                 a flash da placa, como dispositivo de blocos
#include <string.h>
#include "py/runtime.h"
#include "py/mphal.h"
#include "py/objstr.h"
#include "py/stream.h"
#include "extmod/vfs.h"
#include "adj.h"

// ---------- valores Python ↔ bytes: N T F, I + int32, D + double, S/B + tamanho + bytes, L + n ----------
static void enc(vstr_t *v, mp_obj_t o) {
    if (o == mp_const_none) {
        vstr_add_byte(v, 'N');
    } else if (o == mp_const_true || o == mp_const_false) {
        vstr_add_byte(v, o == mp_const_true ? 'T' : 'F');
    } else if (mp_obj_is_small_int(o)) {
        int32_t i = MP_OBJ_SMALL_INT_VALUE(o);
        vstr_add_byte(v, 'I');
        vstr_add_strn(v, (char *)&i, 4);
    } else if (mp_obj_is_int(o) || mp_obj_is_float(o)) {
        double d = mp_obj_is_int(o) ? (double)mp_obj_get_ll(o) : (double)mp_obj_get_float(o);
        vstr_add_byte(v, 'D');
        vstr_add_strn(v, (char *)&d, 8);
    } else if (mp_obj_is_type(o, &mp_type_tuple) || mp_obj_is_type(o, &mp_type_list)) {
        size_t n;
        mp_obj_t *items;
        mp_obj_get_array(o, &n, &items);
        uint32_t k = n;
        vstr_add_byte(v, 'L');
        vstr_add_strn(v, (char *)&k, 4);
        for (size_t i = 0; i < n; i++) {
            enc(v, items[i]);
        }
    } else {
        mp_buffer_info_t b;
        mp_get_buffer_raise(o, &b, MP_BUFFER_READ);
        uint32_t n = b.len;
        vstr_add_byte(v, mp_obj_is_str(o) ? 'S' : 'B');
        vstr_add_strn(v, (char *)&n, 4);
        vstr_add_strn(v, b.buf, b.len);
    }
}
static mp_obj_t dec(const uint8_t **p) {
    uint8_t t = *(*p)++;
    switch (t) {
        case 'T':
            return mp_const_true;
        case 'F':
            return mp_const_false;
        case 'I': {
            int32_t i;
            memcpy(&i, *p, 4);
            *p += 4;
            return mp_obj_new_int(i);
        }
        case 'D': {
            double d;
            memcpy(&d, *p, 8);
            *p += 8;
            return d == (double)(long long)d && (d > 1e9 || d < -1e9) ? mp_obj_new_int_from_ll((long long)d) : mp_obj_new_float((mp_float_t)d);
        }
        case 'S':
        case 'B':
        case 'E': {
            uint32_t n;
            memcpy(&n, *p, 4);
            const char *s = (const char *)*p + 4;
            *p += 4 + n;
            if (t == 'E') {
                mp_raise_msg_varg(&mp_type_ValueError, MP_ERROR_TEXT("%.*s"), (int)n, s);
            }
            return t == 'S' ? mp_obj_new_str(s, n) : mp_obj_new_bytes((const byte *)s, n);
        }
        case 'L': {
            uint32_t n;
            memcpy(&n, *p, 4);
            *p += 4;
            mp_obj_t l = mp_obj_new_list(0, NULL);
            while (n--) {
                mp_obj_list_append(l, dec(p));
            }
            return l;
        }
        case 'O': { // OSError(errno)
            int32_t e;
            memcpy(&e, *p, 4);
            mp_raise_OSError(e);
        }
        default:
            return mp_const_none;
    }
}

mp_obj_t adj_host(size_t n, const mp_obj_t *args) {
    vstr_t v;
    vstr_init(&v, 64);
    for (size_t i = 0; i < n; i++) {
        enc(&v, args[i]);
    }
    adj_now += 5;
    int r = adj_call(v.buf, v.len);
    vstr_clear(&v);
    int id = r;
    while (r < 0) {
        mp_handle_pending(MP_HANDLE_PENDING_CALLBACKS_AND_EXCEPTIONS);
        adj_idle(1e15);
        r = adj_call_poll(id);
    }
    uint8_t *buf = m_new(uint8_t, r + 1);
    adj_call_result(buf);
    const uint8_t *p = buf;
    mp_obj_t o = dec(&p);
    m_del(uint8_t, buf, r + 1);
    return o;
}
static MP_DEFINE_CONST_FUN_OBJ_VAR(call_obj, 1, adj_host);

MP_REGISTER_ROOT_POINTER(mp_obj_t adj_events[16]);
static mp_obj_t adj_on(mp_obj_t n, mp_obj_t fun) {
    MP_STATE_PORT(adj_events)[mp_obj_get_int(n) & 15] = fun == mp_const_none ? MP_OBJ_NULL : fun;
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_2(on_obj, adj_on);

void adj_pin_fire(int n, int flags);
void adj_timer_fire(int slot);
void adj_uart_fire(int id, int flags);
// acontecimentos vindos do simulador (chamada com o programa parado em adj_idle/adj_sync)
EXPORT(adj_fire) void adj_fire(int kind, int a, int b) {
    if (kind == 0) {
        adj_pin_fire(a, b);
    } else if (kind == 1) {
        adj_timer_fire(a);
    } else if (kind == 2) {
        adj_uart_fire(a, b);
    } else if (kind == 3) {
        mp_sched_keyboard_interrupt();
    } else if (kind == 4 && MP_STATE_PORT(adj_events)[a & 15] != MP_OBJ_NULL) {
        mp_sched_schedule(MP_STATE_PORT(adj_events)[a & 15], mp_obj_new_int(b));
    }
}
EXPORT(adj_interrupt_char) int adj_interrupt_char(void) {
    return mp_interrupt_char;
}

// (nomes dos pinos da placa, para Pin("LED") e Pin.board)
static mp_obj_t adj_board(mp_obj_t d) {
    MP_STATE_PORT(adj_board_pins) = d;
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_1(board_obj, adj_board);

static mp_obj_t adj_gpio_py(mp_obj_t p) {
    return MP_OBJ_NEW_SMALL_INT(adj_gpio(p));
}
static MP_DEFINE_CONST_FUN_OBJ_1(gpio_obj, adj_gpio_py);

// custo em µs de uma operação feita em Python que no chip é imediata
static mp_obj_t adj_spend(mp_obj_t us) {
    adj_now += (double)mp_obj_get_float(us);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_1(spend_obj, adj_spend);

// ---------- flash ----------
#define BLOCK 4096
static int flash_start, flash_blocks;
void adj_flash_init(int start, int blocks) {
    flash_start = start;
    flash_blocks = blocks;
}
static const mp_obj_type_t flash_type;
static const mp_obj_base_t flash_obj = { &flash_type };
static mp_obj_t flash_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    return MP_OBJ_FROM_PTR(&flash_obj);
}
static void flash_rw(int op, size_t n_args, const mp_obj_t *a) {
    mp_buffer_info_t b;
    mp_get_buffer_raise(a[2], &b, op ? MP_BUFFER_READ : MP_BUFFER_WRITE);
    int off = mp_obj_get_int(a[1]) * BLOCK;
    if (n_args == 4) {
        off += mp_obj_get_int(a[3]);
    } else if (op) {
        for (int i = 0; i < (int)b.len; i += BLOCK) {
            adj_flash(2, flash_start + off + i, NULL, BLOCK);
        }
    }
    adj_now += (op ? 0.4 : 0.03) * b.len;
    adj_flash(op, flash_start + off, b.buf, b.len);
}
static mp_obj_t flash_read(size_t n, const mp_obj_t *a) {
    flash_rw(0, n, a);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(flash_read_obj, 3, 4, flash_read);
static mp_obj_t flash_write(size_t n, const mp_obj_t *a) {
    flash_rw(1, n, a);
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(flash_write_obj, 3, 4, flash_write);
static mp_obj_t flash_ioctl(mp_obj_t self, mp_obj_t op, mp_obj_t arg) {
    switch (mp_obj_get_int(op)) {
        case MP_BLOCKDEV_IOCTL_BLOCK_COUNT:
            return MP_OBJ_NEW_SMALL_INT(flash_blocks);
        case MP_BLOCKDEV_IOCTL_BLOCK_SIZE:
            return MP_OBJ_NEW_SMALL_INT(BLOCK);
        case MP_BLOCKDEV_IOCTL_BLOCK_ERASE:
            adj_now += 2000;
            adj_flash(2, flash_start + mp_obj_get_int(arg) * BLOCK, NULL, BLOCK);
            return MP_OBJ_NEW_SMALL_INT(0);
        case MP_BLOCKDEV_IOCTL_INIT:
        case MP_BLOCKDEV_IOCTL_DEINIT:
        case MP_BLOCKDEV_IOCTL_SYNC:
            return MP_OBJ_NEW_SMALL_INT(0);
    }
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_3(flash_ioctl_obj, flash_ioctl);
static const mp_rom_map_elem_t flash_locals[] = {
    { MP_ROM_QSTR(MP_QSTR_readblocks), MP_ROM_PTR(&flash_read_obj) },
    { MP_ROM_QSTR(MP_QSTR_writeblocks), MP_ROM_PTR(&flash_write_obj) },
    { MP_ROM_QSTR(MP_QSTR_ioctl), MP_ROM_PTR(&flash_ioctl_obj) },
};
static MP_DEFINE_CONST_DICT(flash_locals_dict, flash_locals);
static MP_DEFINE_CONST_OBJ_TYPE(flash_type, MP_QSTR_Flash, MP_TYPE_FLAG_NONE, make_new, flash_new, locals_dict, &flash_locals_dict);

static const mp_rom_map_elem_t adj_globals[] = {
    { MP_ROM_QSTR(MP_QSTR___name__), MP_ROM_QSTR(MP_QSTR__adj) },
    { MP_ROM_QSTR(MP_QSTR_call), MP_ROM_PTR(&call_obj) },
    { MP_ROM_QSTR(MP_QSTR_on), MP_ROM_PTR(&on_obj) },
    { MP_ROM_QSTR(MP_QSTR_board), MP_ROM_PTR(&board_obj) },
    { MP_ROM_QSTR(MP_QSTR_gpio), MP_ROM_PTR(&gpio_obj) },
    { MP_ROM_QSTR(MP_QSTR_spend), MP_ROM_PTR(&spend_obj) },
    { MP_ROM_QSTR(MP_QSTR_Flash), MP_ROM_PTR(&flash_type) },
};
static MP_DEFINE_CONST_DICT(adj_globals_dict, adj_globals);
const mp_obj_module_t adj_module = { .base = { &mp_type_module }, .globals = (mp_obj_dict_t *)&adj_globals_dict };
MP_REGISTER_MODULE(MP_QSTR__adj, adj_module);
