// PWM: o simulador recebe a frequência e o duty e trata-os como o ledcWrite()/analogWrite().
typedef struct _machine_pwm_obj_t {
    mp_obj_base_t base;
    int gpio;
    bool on;
    bool invert;
    mp_int_t freq;
    mp_int_t duty; // 0..65536
    mp_int_t ns;   // > 0 quando foi dado em ns
} machine_pwm_obj_t;

static machine_pwm_obj_t pwm_tab[ADJ_PINS];
#define FREQ_DEFAULT 5000

static double pwm_ratio(machine_pwm_obj_t *self) {
    double d = self->ns ? (double)self->ns * self->freq / 1e9 : self->duty / 65535.0;
    return d > 1 ? 1 : d;
}
static void pwm_apply(machine_pwm_obj_t *self) {
    if (self->on && self->freq > 0) {
        double d = pwm_ratio(self);
        adj_pwm(self->gpio, self->freq, self->invert ? 1 - d : d);
    }
}
// machine.Pin volta a mandar no pino
void adj_pwm_release(int gpio) {
    if (pwm_tab[gpio].on) {
        pwm_tab[gpio].on = false;
        adj_pwm(gpio, 0, 0);
    }
}
void adj_pwm_reset(void) {
    memset(pwm_tab, 0, sizeof(pwm_tab));
}

static void mp_machine_pwm_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    machine_pwm_obj_t *self = MP_OBJ_TO_PTR(self_in);
    #if ADJ_ESP32
    mp_printf(print, "PWM(Pin(%d)", self->gpio);
    if (self->on) {
        mp_printf(print, ", freq=%d, duty=%d", (int)self->freq, (int)(pwm_ratio(self) * 1023 + 0.5));
    }
    mp_printf(print, ")");
    #else
    mp_printf(print, "<PWM slice=%d channel=%d invert=%d>", (self->gpio >> 1) & 7, self->gpio & 1, self->invert);
    #endif
}

static void pwm_set_freq(machine_pwm_obj_t *self, mp_int_t freq) {
    #if ADJ_ESP32
    if (freq < 1 || freq > 40000000) {
        mp_raise_ValueError(MP_ERROR_TEXT("frequency must be from 1Hz to 40MHz"));
    }
    #else
    if (freq < 8) {
        mp_raise_ValueError(MP_ERROR_TEXT("freq too small"));
    }
    if (freq > 62500000) {
        mp_raise_ValueError(MP_ERROR_TEXT("freq too large"));
    }
    // os dois canais de uma "slice" do RP2040/RP2350 partilham a frequência
    for (int n = 0; n < ADJ_PINS; n++) {
        machine_pwm_obj_t *o = &pwm_tab[n];
        if (o != self && o->on && ((n >> 1) & 7) == ((self->gpio >> 1) & 7)) {
            o->freq = freq;
            pwm_apply(o);
        }
    }
    #endif
    self->freq = freq;
}

static void mp_machine_pwm_init_helper(machine_pwm_obj_t *self, size_t n_args, const mp_obj_t *pos_args, mp_map_t *kw_args) {
    enum { A_freq, A_duty, A_duty_u16, A_duty_ns, A_invert };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_freq, MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_duty, MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_duty_u16, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_duty_ns, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_invert, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
    };
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all(n_args, pos_args, kw_args, MP_ARRAY_SIZE(allowed), allowed, a);
    self->on = true;
    if (a[A_freq].u_int != -1) {
        pwm_set_freq(self, a[A_freq].u_int);
    }
    if (a[A_invert].u_int != -1) {
        self->invert = a[A_invert].u_int != 0;
    }
    if (a[A_duty].u_int != -1) {
        #if ADJ_ESP32
        mp_machine_pwm_duty_set(self, a[A_duty].u_int);
        #else
        mp_raise_TypeError(MP_ERROR_TEXT("extra keyword arguments given"));
        #endif
    }
    if (a[A_duty_u16].u_int != -1) {
        mp_machine_pwm_duty_set_u16(self, a[A_duty_u16].u_int);
    }
    if (a[A_duty_ns].u_int != -1) {
        mp_machine_pwm_duty_set_ns(self, a[A_duty_ns].u_int);
    }
    pwm_apply(self);
}

static mp_obj_t mp_machine_pwm_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 1, MP_OBJ_FUN_ARGS_MAX, true);
    int gpio = adj_gpio(args[0]);
    extern uint64_t adj_input_only;
    if ((adj_input_only >> gpio) & 1) {
        mp_raise_ValueError(MP_ERROR_TEXT("invalid pin"));
    }
    machine_pwm_obj_t *self = &pwm_tab[gpio];
    self->base.type = type;
    self->gpio = gpio;
    if (!self->on) {
        self->freq = ADJ_ESP32 ? FREQ_DEFAULT : 0;
        self->duty = ADJ_ESP32 ? 32768 : 0;
        self->ns = 0;
        self->invert = false;
    }
    mp_map_t kw;
    mp_map_init_fixed_table(&kw, n_kw, args + n_args);
    mp_machine_pwm_init_helper(self, n_args - 1, args + 1, &kw);
    return MP_OBJ_FROM_PTR(self);
}
static void mp_machine_pwm_deinit(machine_pwm_obj_t *self) {
    adj_pwm_release(self->gpio);
}
static mp_obj_t mp_machine_pwm_freq_get(machine_pwm_obj_t *self) {
    return MP_OBJ_NEW_SMALL_INT(self->freq);
}
static void mp_machine_pwm_freq_set(machine_pwm_obj_t *self, mp_int_t freq) {
    self->on = true;
    pwm_set_freq(self, freq);
    pwm_apply(self);
}
static mp_obj_t mp_machine_pwm_duty_get_u16(machine_pwm_obj_t *self) {
    return MP_OBJ_NEW_SMALL_INT((mp_int_t)(pwm_ratio(self) * 65535 + 0.5));
}
static void mp_machine_pwm_duty_set_u16(machine_pwm_obj_t *self, mp_int_t duty) {
    if (duty < 0 || (ADJ_ESP32 && duty > 65536)) {
        mp_raise_ValueError(MP_ERROR_TEXT("duty_u16 must be from 0 to 65536"));
    }
    self->on = true;
    self->duty = duty > 65535 ? 65535 : duty;
    self->ns = 0;
    pwm_apply(self);
}
#if MICROPY_PY_MACHINE_PWM_DUTY
static mp_obj_t mp_machine_pwm_duty_get(machine_pwm_obj_t *self) {
    return MP_OBJ_NEW_SMALL_INT((mp_int_t)(pwm_ratio(self) * 1023 + 0.5));
}
static void mp_machine_pwm_duty_set(machine_pwm_obj_t *self, mp_int_t duty) {
    if (duty < 0 || duty > 1024) {
        mp_raise_ValueError(MP_ERROR_TEXT("duty must be from 0 to 1024"));
    }
    mp_machine_pwm_duty_set_u16(self, duty >= 1023 ? 65535 : duty * 65535 / 1023);
}
#endif
static mp_obj_t mp_machine_pwm_duty_get_ns(machine_pwm_obj_t *self) {
    return mp_obj_new_int((mp_int_t)(self->freq ? pwm_ratio(self) * 1e9 / self->freq + 0.5 : 0));
}
static void mp_machine_pwm_duty_set_ns(machine_pwm_obj_t *self, mp_int_t ns) {
    if (ns < 0) {
        mp_raise_ValueError(MP_ERROR_TEXT("invalid duty_ns"));
    }
    self->on = true;
    self->ns = ns;
    self->duty = 0;
    pwm_apply(self);
}
