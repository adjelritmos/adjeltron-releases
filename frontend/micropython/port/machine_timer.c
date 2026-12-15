// machine.Timer: temporizadores de hardware (ESP32) e virtuais (-1), com callback agendado.
#include "py/runtime.h"
#include "py/mphal.h"
#include "extmod/modmachine.h"

typedef struct _timer_obj_t {
    mp_obj_base_t base;
    struct _timer_obj_t *next;
    mp_int_t id;
    int slot;
    double period;   // µs
    double started;
    int repeat;
    mp_obj_t callback;
} timer_obj_t;

MP_REGISTER_ROOT_POINTER(void *adj_timers);
static int next_slot;
void adj_timers_init(void) {
    MP_STATE_PORT(adj_timers) = NULL;
    next_slot = 1;
}

static timer_obj_t *create(mp_int_t id) {
    #if ADJ_ESP32
    if (id >= 4) {
        mp_raise_msg_varg(&mp_type_ValueError, MP_ERROR_TEXT("Timer(%d) doesn't exist, there are only %d hardware timers"), (int)id, 4);
    }
    #else
    if (id != -1) {
        mp_raise_ValueError(MP_ERROR_TEXT("Timer doesn't exist"));
    }
    #endif
    if (id >= 0) {
        for (timer_obj_t *t = MP_STATE_PORT(adj_timers); t; t = t->next) {
            if (t->id == id) {
                return t;
            }
        }
    }
    timer_obj_t *self = mp_obj_malloc(timer_obj_t, &machine_timer_type);
    self->next = NULL;
    self->id = id;
    self->slot = 0;
    self->period = 0;
    self->started = 0;
    self->repeat = 0;
    self->callback = mp_const_none;
    return self;
}
static void unlink_timer(timer_obj_t *self) {
    for (timer_obj_t **t = (timer_obj_t **)&MP_STATE_PORT(adj_timers); *t; t = &(*t)->next) {
        if (*t == self) {
            *t = self->next;
            break;
        }
    }
}
static mp_obj_t timer_deinit(mp_obj_t self_in) {
    timer_obj_t *self = MP_OBJ_TO_PTR(self_in);
    if (self->slot) {
        adj_timer(self->slot, 0, 0);
        unlink_timer(self);
        self->slot = 0;
    }
    return mp_const_none;
}
static MP_DEFINE_CONST_FUN_OBJ_1(timer_deinit_obj, timer_deinit);

static mp_obj_t init_helper(timer_obj_t *self, size_t n_args, const mp_obj_t *pos, mp_map_t *kw) {
    enum { A_mode, A_callback, A_period, A_tick_hz, A_freq, A_hard };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_mode, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 1} },
        { MP_QSTR_callback, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_period, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 0x7fffffff} },
        { MP_QSTR_tick_hz, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 1000} },
        { MP_QSTR_freq, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = mp_const_none} },
        { MP_QSTR_hard, MP_ARG_KW_ONLY | MP_ARG_BOOL, {.u_bool = false} },
    };
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all(n_args, pos, kw, MP_ARRAY_SIZE(allowed), allowed, a);
    timer_deinit(MP_OBJ_FROM_PTR(self));
    #if ADJ_ESP32
    if (a[A_hard].u_bool) {
        mp_raise_ValueError(MP_ERROR_TEXT("hard Timers are not implemented"));
    }
    #endif
    if (a[A_freq].u_obj != mp_const_none) {
        self->period = 1e6 / (double)mp_obj_get_float(a[A_freq].u_obj);
    } else {
        self->period = a[A_period].u_int * 1e6 / a[A_tick_hz].u_int;
    }
    if (!(self->period >= 1)) {
        mp_raise_ValueError(MP_ERROR_TEXT("Timer period is too short for this timer"));
    }
    self->repeat = a[A_mode].u_int;
    self->callback = a[A_callback].u_obj;
    self->slot = next_slot++;
    self->started = adj_now;
    self->next = MP_STATE_PORT(adj_timers);
    MP_STATE_PORT(adj_timers) = self;
    adj_timer(self->slot, self->period, self->repeat);
    return mp_const_none;
}

// chamado pelo simulador quando o tempo passa
void adj_timer_fire(int slot) {
    for (timer_obj_t *t = MP_STATE_PORT(adj_timers); t; t = t->next) {
        if (t->slot == slot) {
            t->started = adj_now;
            if (t->callback != mp_const_none) {
                mp_sched_schedule(t->callback, MP_OBJ_FROM_PTR(t));
            }
            if (!t->repeat) {
                unlink_timer(t);
                t->slot = 0;
            }
            return;
        }
    }
}

static void timer_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    timer_obj_t *self = MP_OBJ_TO_PTR(self_in);
    #if ADJ_ESP32
    mp_printf(print, "Timer(%d, mode=%q, period=%u)", (int)self->id, self->repeat ? MP_QSTR_PERIODIC : MP_QSTR_ONE_SHOT, (unsigned)(self->period / 1000));
    #else
    mp_printf(print, "Timer(mode=%q, tick_hz=1000, period=%u)", self->repeat ? MP_QSTR_PERIODIC : MP_QSTR_ONE_SHOT, (unsigned)(self->period / 1000));
    #endif
}
static mp_obj_t timer_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_int_t id = -1;
    if (n_args > 0) {
        id = mp_obj_get_int(args[0]);
        n_args--;
        args++;
    }
    timer_obj_t *self = create(id);
    if (n_args > 0 || n_kw > 0) {
        mp_map_t kw;
        mp_map_init_fixed_table(&kw, n_kw, args + n_args);
        init_helper(self, n_args, args, &kw);
    }
    return MP_OBJ_FROM_PTR(self);
}
static mp_obj_t timer_init(size_t n_args, const mp_obj_t *args, mp_map_t *kw) {
    return init_helper(MP_OBJ_TO_PTR(args[0]), n_args - 1, args + 1, kw);
}
static MP_DEFINE_CONST_FUN_OBJ_KW(timer_init_obj, 1, timer_init);
static mp_obj_t timer_value(mp_obj_t self_in) {
    timer_obj_t *self = MP_OBJ_TO_PTR(self_in);
    return mp_obj_new_int((mp_int_t)((adj_now - self->started) / 1000));
}
static MP_DEFINE_CONST_FUN_OBJ_1(timer_value_obj, timer_value);

static const mp_rom_map_elem_t timer_locals[] = {
    { MP_ROM_QSTR(MP_QSTR_init), MP_ROM_PTR(&timer_init_obj) },
    { MP_ROM_QSTR(MP_QSTR_deinit), MP_ROM_PTR(&timer_deinit_obj) },
    { MP_ROM_QSTR(MP_QSTR_value), MP_ROM_PTR(&timer_value_obj) },
    { MP_ROM_QSTR(MP_QSTR_ONE_SHOT), MP_ROM_INT(0) },
    { MP_ROM_QSTR(MP_QSTR_PERIODIC), MP_ROM_INT(1) },
};
static MP_DEFINE_CONST_DICT(timer_locals_dict, timer_locals);
MP_DEFINE_CONST_OBJ_TYPE(machine_timer_type, MP_QSTR_Timer, MP_TYPE_FLAG_NONE,
    make_new, timer_make_new, print, timer_print, locals_dict, &timer_locals_dict);
