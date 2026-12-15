// machine.Pin: mesma interface das portas oficiais (constantes e mensagens de cada família).
#include <string.h>
#include "py/runtime.h"
#include "py/mphal.h"
#include "extmod/modmachine.h"
#include "extmod/virtpin.h"

typedef struct _pin_obj_t {
    mp_obj_base_t base;
    uint8_t id;
} pin_obj_t;

static pin_obj_t pins[ADJ_PINS];
// configurado no arranque pelo simulador: pinos que existem, os só de entrada e os do ADC
uint64_t adj_pin_mask, adj_input_only, adj_adc_mask;
int adj_led = -1;

MP_REGISTER_ROOT_POINTER(mp_obj_t adj_pin_handler[64]);
MP_REGISTER_ROOT_POINTER(mp_obj_t adj_board_pins);
static uint8_t trig[ADJ_PINS];
static int8_t mode_of[ADJ_PINS], pull_of[ADJ_PINS];
void adj_pwm_release(int gpio);

#if ADJ_ESP32
enum { P_IN = 1, P_OUT = 3, P_OD = 7, P_DOWN = 1, P_UP = 2, T_RISE = 1, T_FALL = 2, T_LOW = 4, T_HIGH = 5 };
#else
enum { P_IN = 0, P_OUT = 1, P_OD = 2, P_ALT = 3, P_UP = 1, P_DOWN = 2, T_LOW = 1, T_HIGH = 2, T_FALL = 4, T_RISE = 8 };
#endif

void adj_pins_init(void) {
    for (int i = 0; i < ADJ_PINS; i++) {
        pins[i].base.type = &machine_pin_type;
        pins[i].id = i;
        MP_STATE_PORT(adj_pin_handler)[i] = MP_OBJ_NULL;
        trig[i] = 0;
        mode_of[i] = 0;
        pull_of[i] = 0;
    }
    MP_STATE_PORT(adj_board_pins) = mp_obj_new_dict(0);
}

static pin_obj_t *find(mp_obj_t o) {
    if (mp_obj_is_type(o, &machine_pin_type)) {
        return MP_OBJ_TO_PTR(o);
    }
    if (mp_obj_is_int(o)) {
        mp_int_t n = mp_obj_get_int(o);
        if (n >= 0 && n < ADJ_PINS && ((adj_pin_mask >> n) & 1)) {
            return &pins[n];
        }
    } else if (mp_obj_is_str(o)) {
        mp_map_elem_t *e = mp_map_lookup(mp_obj_dict_get_map(MP_STATE_PORT(adj_board_pins)), o, MP_MAP_LOOKUP);
        if (e) {
            return find(e->value);
        }
        #if ADJ_RP2
        mp_raise_ValueError(MP_ERROR_TEXT("unknown named pin"));
        #endif
    }
    mp_raise_ValueError(MP_ERROR_TEXT("invalid pin"));
}
int adj_gpio(mp_obj_t o) {
    return find(o)->id;
}

static void pin_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    pin_obj_t *self = MP_OBJ_TO_PTR(self_in);
    int n = self->id;
    static const uint16_t modes[] = { MP_QSTR_IN, MP_QSTR_OUT, MP_QSTR_OPEN_DRAIN };
    #if ADJ_ESP32
    mp_printf(print, "Pin(%u, mode=Pin.%q", n, modes[mode_of[n]]);
    if (pull_of[n]) {
        mp_printf(print, ", pull=Pin.%q", pull_of[n] == 2 ? MP_QSTR_PULL_UP : MP_QSTR_PULL_DOWN);
    }
    #else
    if (n == adj_led && n > 29) {
        mp_printf(print, "Pin(WL_GPIO0, mode=%q", modes[mode_of[n]]);
    } else {
        mp_printf(print, "Pin(GPIO%u, mode=%q", n, modes[mode_of[n]]);
    }
    if (pull_of[n]) {
        mp_printf(print, ", pull=%q", pull_of[n] == 2 ? MP_QSTR_PULL_UP : MP_QSTR_PULL_DOWN);
    }
    #endif
    mp_printf(print, ")");
}

static mp_obj_t init_helper(pin_obj_t *self, size_t n_args, const mp_obj_t *pos, mp_map_t *kw) {
    enum { A_mode, A_pull, A_value, A_drive, A_hold, A_alt };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_mode, MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_pull, MP_ARG_OBJ, {.u_obj = MP_OBJ_NEW_SMALL_INT(-1)} },
        { MP_QSTR_value, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_drive, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_hold, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_alt, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 0} },
    };
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all(n_args, pos, kw, MP_ARRAY_SIZE(allowed), allowed, a);
    int n = self->id;
    adj_now += 2;
    if (a[A_mode].u_obj != mp_const_none) {
        adj_pwm_release(n);
    }
    if (a[A_value].u_obj != MP_OBJ_NULL) {
        adj_pin_write(n, mp_obj_is_true(a[A_value].u_obj));
    }
    int pull = -1;
    if (a[A_pull].u_obj != MP_OBJ_NEW_SMALL_INT(-1)) {
        int p = a[A_pull].u_obj == mp_const_none ? 0 : mp_obj_get_int(a[A_pull].u_obj);
        pull = (p & P_UP) ? 2 : (p & P_DOWN) ? 1 : 0;
        pull_of[n] = pull;
    }
    #if ADJ_RP2
    else if (a[A_mode].u_obj != mp_const_none) {
        pull = pull_of[n] = 0;
    }
    #endif
    if (a[A_mode].u_obj != mp_const_none) {
        mp_int_t m = mp_obj_get_int(a[A_mode].u_obj);
        mode_of[n] = m == P_OUT ? ADJ_OUT : m == P_OD ? ADJ_OD : ADJ_IN;
        if (mode_of[n] != ADJ_IN && ((adj_input_only >> n) & 1)) {
            mode_of[n] = ADJ_IN;
            mp_raise_ValueError(MP_ERROR_TEXT("pin can only be input"));
        }
        adj_pin_cfg(n, mode_of[n], pull);
    } else if (pull >= 0) {
        adj_pin_cfg(n, -1, pull);
    }
    return mp_const_none;
}

mp_obj_t mp_pin_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 1, MP_OBJ_FUN_ARGS_MAX, true);
    pin_obj_t *self = find(args[0]);
    if (n_args > 1 || n_kw > 0) {
        mp_map_t kw;
        mp_map_init_fixed_table(&kw, n_kw, args + n_args);
        init_helper(self, n_args - 1, args + 1, &kw);
    }
    return MP_OBJ_FROM_PTR(self);
}

static mp_obj_t pin_call(mp_obj_t self_in, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 0, 1, false);
    int n = ((pin_obj_t *)MP_OBJ_TO_PTR(self_in))->id;
    adj_now += 0.6;
    if (n_args == 0) {
        return MP_OBJ_NEW_SMALL_INT(adj_pin_read(n));
    }
    adj_pin_write(n, mp_obj_is_true(args[0]));
    return mp_const_none;
}
static mp_obj_t pin_init(size_t n_args, const mp_obj_t *args, mp_map_t *kw) {
    return init_helper(MP_OBJ_TO_PTR(args[0]), n_args - 1, args + 1, kw);
}
static MP_DEFINE_CONST_FUN_OBJ_KW(pin_init_obj, 1, pin_init);
static mp_obj_t pin_value(size_t n_args, const mp_obj_t *args) {
    return pin_call(args[0], n_args - 1, 0, args + 1);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(pin_value_obj, 1, 2, pin_value);
static mp_obj_t pin_off(mp_obj_t self_in) {
    return pin_call(self_in, 1, 0, (mp_obj_t[]) { mp_const_false });
}
static MP_DEFINE_CONST_FUN_OBJ_1(pin_off_obj, pin_off);
static mp_obj_t pin_on(mp_obj_t self_in) {
    return pin_call(self_in, 1, 0, (mp_obj_t[]) { mp_const_true });
}
static MP_DEFINE_CONST_FUN_OBJ_1(pin_on_obj, pin_on);
static mp_obj_t pin_toggle(mp_obj_t self_in) {
    int n = ((pin_obj_t *)MP_OBJ_TO_PTR(self_in))->id;
    adj_now += 0.6;
    adj_pin_write(n, !adj_pin_out(n));
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_1(pin_toggle_obj, pin_toggle);

// ---------- interrupções ----------
typedef struct _pin_irq_obj_t {
    mp_obj_base_t base;
    uint8_t id;
} pin_irq_obj_t;
static pin_irq_obj_t irqs[ADJ_PINS];
static const mp_obj_type_t pin_irq_type;
static int last_flags[ADJ_PINS];

// tipo de disparo comum às duas famílias (bits: 1 subida, 2 descida, 4 nível baixo, 8 nível alto)
static int common_trigger(int t) {
    #if ADJ_ESP32
    return t == T_LOW ? 4 : t == T_HIGH ? 8 : t & 3;
    #else
    return (t & T_RISE ? 1 : 0) | (t & T_FALL ? 2 : 0) | (t & T_LOW ? 4 : 0) | (t & T_HIGH ? 8 : 0);
    #endif
}
static mp_obj_t pin_irq(size_t n_args, const mp_obj_t *pos, mp_map_t *kw) {
    enum { A_handler, A_trigger, A_hard, A_wake, A_priority };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_handler, MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_trigger, MP_ARG_INT, {.u_int = T_RISE | T_FALL} },
        { MP_QSTR_hard, MP_ARG_KW_ONLY | MP_ARG_BOOL, {.u_bool = false} },
        { MP_QSTR_wake, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_priority, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 1} },
    };
    pin_obj_t *self = MP_OBJ_TO_PTR(pos[0]);
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all(n_args - 1, pos + 1, kw, MP_ARRAY_SIZE(allowed), allowed, a);
    int n = self->id;
    if (n_args > 1 || kw->used) {
        mp_obj_t h = a[A_handler].u_obj;
        trig[n] = h == mp_const_none ? 0 : a[A_trigger].u_int;
        MP_STATE_PORT(adj_pin_handler)[n] = h == mp_const_none ? MP_OBJ_NULL : h;
        adj_pin_irq(n, common_trigger(trig[n]));
    }
    irqs[n].base.type = &pin_irq_type;
    irqs[n].id = n;
    return MP_OBJ_FROM_PTR(&irqs[n]);
}
static MP_DEFINE_CONST_FUN_OBJ_KW(pin_irq_obj, 1, pin_irq);

void adj_pin_fire(int n, int flags) {
    mp_obj_t h = MP_STATE_PORT(adj_pin_handler)[n];
    if (h != MP_OBJ_NULL) {
        last_flags[n] = flags == 1 ? T_RISE : T_FALL;
        mp_sched_schedule(h, MP_OBJ_FROM_PTR(&pins[n]));
    }
}
static mp_obj_t pin_irq_call(mp_obj_t self_in, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 0, 0, false);
    adj_pin_fire(((pin_irq_obj_t *)MP_OBJ_TO_PTR(self_in))->id, 1);
    return mp_const_none;
}
static mp_obj_t pin_irq_trigger(size_t n_args, const mp_obj_t *args) {
    int n = ((pin_irq_obj_t *)MP_OBJ_TO_PTR(args[0]))->id;
    int old = trig[n];
    if (n_args == 2) {
        trig[n] = mp_obj_get_int(args[1]);
        adj_pin_irq(n, common_trigger(trig[n]));
    }
    return MP_OBJ_NEW_SMALL_INT(old);
}
static MP_DEFINE_CONST_FUN_OBJ_VAR_BETWEEN(pin_irq_trigger_obj, 1, 2, pin_irq_trigger);
static mp_obj_t pin_irq_flags(mp_obj_t self_in) {
    return MP_OBJ_NEW_SMALL_INT(last_flags[((pin_irq_obj_t *)MP_OBJ_TO_PTR(self_in))->id]);
}
static MP_DEFINE_CONST_FUN_OBJ_1(pin_irq_flags_obj, pin_irq_flags);
static const mp_rom_map_elem_t pin_irq_locals[] = {
    { MP_ROM_QSTR(MP_QSTR_trigger), MP_ROM_PTR(&pin_irq_trigger_obj) },
    { MP_ROM_QSTR(MP_QSTR_flags), MP_ROM_PTR(&pin_irq_flags_obj) },
};
static MP_DEFINE_CONST_DICT(pin_irq_locals_dict, pin_irq_locals);
static MP_DEFINE_CONST_OBJ_TYPE(pin_irq_type, MP_QSTR_IRQ, MP_TYPE_FLAG_NONE, call, pin_irq_call, locals_dict, &pin_irq_locals_dict);

// ---------- Pin.board.NOME ----------
static void board_attr(mp_obj_t self_in, qstr attr, mp_obj_t *dest) {
    if (dest[0] != MP_OBJ_NULL) {
        return;
    }
    mp_map_elem_t *e = mp_map_lookup(mp_obj_dict_get_map(MP_STATE_PORT(adj_board_pins)), MP_OBJ_NEW_QSTR(attr), MP_MAP_LOOKUP);
    if (e) {
        dest[0] = MP_OBJ_FROM_PTR(find(e->value));
    }
}
static MP_DEFINE_CONST_OBJ_TYPE(board_type, MP_QSTR_board, MP_TYPE_FLAG_NONE, attr, board_attr);
static const mp_obj_base_t board_obj = { &board_type };

static const mp_rom_map_elem_t pin_locals[] = {
    { MP_ROM_QSTR(MP_QSTR_init), MP_ROM_PTR(&pin_init_obj) },
    { MP_ROM_QSTR(MP_QSTR_value), MP_ROM_PTR(&pin_value_obj) },
    { MP_ROM_QSTR(MP_QSTR_off), MP_ROM_PTR(&pin_off_obj) },
    { MP_ROM_QSTR(MP_QSTR_on), MP_ROM_PTR(&pin_on_obj) },
    { MP_ROM_QSTR(MP_QSTR_toggle), MP_ROM_PTR(&pin_toggle_obj) },
    { MP_ROM_QSTR(MP_QSTR_irq), MP_ROM_PTR(&pin_irq_obj) },
    { MP_ROM_QSTR(MP_QSTR_board), MP_ROM_PTR(&board_obj) },
    { MP_ROM_QSTR(MP_QSTR_IN), MP_ROM_INT(P_IN) },
    { MP_ROM_QSTR(MP_QSTR_OUT), MP_ROM_INT(P_OUT) },
    { MP_ROM_QSTR(MP_QSTR_OPEN_DRAIN), MP_ROM_INT(P_OD) },
    { MP_ROM_QSTR(MP_QSTR_PULL_UP), MP_ROM_INT(P_UP) },
    { MP_ROM_QSTR(MP_QSTR_PULL_DOWN), MP_ROM_INT(P_DOWN) },
    { MP_ROM_QSTR(MP_QSTR_IRQ_RISING), MP_ROM_INT(T_RISE) },
    { MP_ROM_QSTR(MP_QSTR_IRQ_FALLING), MP_ROM_INT(T_FALL) },
    #if ADJ_ESP32
    { MP_ROM_QSTR(MP_QSTR_WAKE_LOW), MP_ROM_INT(T_LOW) },
    { MP_ROM_QSTR(MP_QSTR_WAKE_HIGH), MP_ROM_INT(T_HIGH) },
    { MP_ROM_QSTR(MP_QSTR_DRIVE_0), MP_ROM_INT(0) },
    { MP_ROM_QSTR(MP_QSTR_DRIVE_1), MP_ROM_INT(1) },
    { MP_ROM_QSTR(MP_QSTR_DRIVE_2), MP_ROM_INT(2) },
    { MP_ROM_QSTR(MP_QSTR_DRIVE_3), MP_ROM_INT(3) },
    #else
    { MP_ROM_QSTR(MP_QSTR_low), MP_ROM_PTR(&pin_off_obj) },
    { MP_ROM_QSTR(MP_QSTR_high), MP_ROM_PTR(&pin_on_obj) },
    { MP_ROM_QSTR(MP_QSTR_ALT), MP_ROM_INT(P_ALT) },
    { MP_ROM_QSTR(MP_QSTR_IRQ_LOW_LEVEL), MP_ROM_INT(T_LOW) },
    { MP_ROM_QSTR(MP_QSTR_IRQ_HIGH_LEVEL), MP_ROM_INT(T_HIGH) },
    #endif
};
static MP_DEFINE_CONST_DICT(pin_locals_dict, pin_locals);

static mp_uint_t pin_ioctl(mp_obj_t self_in, mp_uint_t request, uintptr_t arg, int *errcode) {
    int n = ((pin_obj_t *)MP_OBJ_TO_PTR(self_in))->id;
    adj_now += 0.6;
    if (request == MP_PIN_READ) {
        return adj_pin_read(n);
    }
    if (request == MP_PIN_WRITE) {
        adj_pin_write(n, arg);
        return 0;
    }
    return -1;
}
static const mp_pin_p_t pin_p = { .ioctl = pin_ioctl };

MP_DEFINE_CONST_OBJ_TYPE(machine_pin_type, MP_QSTR_Pin, MP_TYPE_FLAG_NONE,
    make_new, mp_pin_make_new, print, pin_print, call, pin_call, protocol, &pin_p, locals_dict, &pin_locals_dict);
