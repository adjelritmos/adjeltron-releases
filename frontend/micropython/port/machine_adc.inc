// ADC: lê a tensão verdadeira do pino no circuito simulado.
#if ADJ_ESP32
#define MICROPY_PY_MACHINE_ADC_CLASS_CONSTANTS \
    { MP_ROM_QSTR(MP_QSTR_ATTN_0DB), MP_ROM_INT(0) }, \
    { MP_ROM_QSTR(MP_QSTR_ATTN_2_5DB), MP_ROM_INT(1) }, \
    { MP_ROM_QSTR(MP_QSTR_ATTN_6DB), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_ATTN_11DB), MP_ROM_INT(3) }, \
    { MP_ROM_QSTR(MP_QSTR_WIDTH_9BIT), MP_ROM_INT(9) }, \
    { MP_ROM_QSTR(MP_QSTR_WIDTH_10BIT), MP_ROM_INT(10) }, \
    { MP_ROM_QSTR(MP_QSTR_WIDTH_11BIT), MP_ROM_INT(11) }, \
    { MP_ROM_QSTR(MP_QSTR_WIDTH_12BIT), MP_ROM_INT(12) },
#else
#define MICROPY_PY_MACHINE_ADC_CLASS_CONSTANTS \
    { MP_ROM_QSTR(MP_QSTR_CORE_TEMP), MP_ROM_INT(4) },
#endif

typedef struct _machine_adc_obj_t {
    mp_obj_base_t base;
    int gpio;
    uint8_t atten;
    uint8_t width;
} machine_adc_obj_t;

extern uint64_t adj_adc_mask;

static void mp_machine_adc_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    machine_adc_obj_t *self = MP_OBJ_TO_PTR(self_in);
    #if ADJ_ESP32
    mp_printf(print, "ADC(Pin(%d), atten=%u)", self->gpio, self->atten);
    #else
    mp_printf(print, "<ADC channel=%d>", self->gpio < 0 ? 4 : self->gpio - 26);
    #endif
}

#if ADJ_ESP32
static void mp_machine_adc_atten_set(machine_adc_obj_t *self, mp_int_t atten) {
    if (atten < 0 || atten > 3) {
        mp_raise_ValueError(MP_ERROR_TEXT("invalid atten"));
    }
    self->atten = atten;
}
static void mp_machine_adc_width_set(machine_adc_obj_t *self, mp_int_t width) {
    if (width < 9 || width > 12) {
        mp_raise_ValueError(MP_ERROR_TEXT("invalid bits"));
    }
    self->width = width;
}
static void mp_machine_adc_init_helper(machine_adc_obj_t *self, size_t n_pos_args, const mp_obj_t *pos_args, mp_map_t *kw_args) {
    static const mp_arg_t allowed[] = { { MP_QSTR_atten, MP_ARG_INT, {.u_int = -1} } };
    mp_arg_val_t args[1];
    mp_arg_parse_all(n_pos_args, pos_args, kw_args, 1, allowed, args);
    if (args[0].u_int != -1) {
        mp_machine_adc_atten_set(self, args[0].u_int);
    }
}
static void mp_machine_adc_deinit(machine_adc_obj_t *self) {
}
#endif

static mp_obj_t mp_machine_adc_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    mp_arg_check_num(n_args, n_kw, 1, MP_OBJ_FUN_ARGS_MAX, true);
    int gpio;
    #if ADJ_RP2
    if (mp_obj_is_int(args[0]) && mp_obj_get_int(args[0]) <= 4) {
        gpio = mp_obj_get_int(args[0]);
        gpio = gpio == 4 ? -1 : gpio + 26;
    } else
    #endif
    {
        gpio = adj_gpio(args[0]);
    }
    if (gpio >= 0 && !((adj_adc_mask >> gpio) & 1)) {
        #if ADJ_ESP32
        mp_raise_ValueError(MP_ERROR_TEXT("invalid pin"));
        #else
        mp_raise_ValueError(MP_ERROR_TEXT("Pin doesn't have ADC capabilities"));
        #endif
    }
    machine_adc_obj_t *self = mp_obj_malloc(machine_adc_obj_t, type);
    self->gpio = gpio;
    self->atten = 0;
    self->width = 12;
    if (gpio >= 0) {
        adj_pin_cfg(gpio, ADJ_IN, 0);
    }
    #if ADJ_ESP32
    mp_map_t kw;
    mp_map_init_fixed_table(&kw, n_kw, args + n_args);
    mp_machine_adc_init_helper(self, n_args - 1, args + 1, &kw);
    #endif
    return MP_OBJ_FROM_PTR(self);
}

// leitura de 12 bits com a atenuação escolhida (fundo de escala aproximado de cada uma)
static int adc_raw(machine_adc_obj_t *self, double *volt) {
    adj_now += ADJ_ESP32 ? 20 : 2;
    double v = adj_adc(self->gpio);
    #if ADJ_ESP32
    static const double full[] = { 1.0, 1.34, 2.0, 3.3 };
    double ref = full[self->atten];
    #else
    double ref = 3.3;
    #endif
    if (volt) {
        *volt = v < 0 ? 0 : v > ref ? ref : v;
    }
    int raw = (int)(v / ref * 4095 + 0.5);
    return raw < 0 ? 0 : raw > 4095 ? 4095 : raw;
}
static mp_int_t mp_machine_adc_read_u16(machine_adc_obj_t *self) {
    int raw = adc_raw(self, NULL);
    return raw << 4 | raw >> 8;
}
#if ADJ_ESP32
static mp_int_t mp_machine_adc_read(machine_adc_obj_t *self) {
    return adc_raw(self, NULL) >> (12 - self->width);
}
static mp_int_t mp_machine_adc_read_uv(machine_adc_obj_t *self) {
    double v;
    adc_raw(self, &v);
    return (mp_int_t)(v * 1000 + 0.5) * 1000;
}
#endif
