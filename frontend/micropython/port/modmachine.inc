// Parte do módulo machine que depende da placa (incluído por extmod/modmachine.c).
#define MICROPY_PY_MACHINE_EXTRA_GLOBALS \
    { MP_ROM_QSTR(MP_QSTR_Pin), MP_ROM_PTR(&machine_pin_type) }, \
    { MP_ROM_QSTR(MP_QSTR_Timer), MP_ROM_PTR(&machine_timer_type) }, \
    ADJ_MACHINE_GLOBALS

static uint32_t adj_cpu_hz;
static int adj_cause;
void adj_machine_init(uint32_t hz, int cause) {
    adj_cpu_hz = hz;
    adj_cause = cause;
}

#if ADJ_ESP32
#define ADJ_MACHINE_GLOBALS \
    { MP_ROM_QSTR(MP_QSTR_sleep), MP_ROM_PTR(&machine_lightsleep_obj) }, \
    { MP_ROM_QSTR(MP_QSTR_SLEEP), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_DEEPSLEEP), MP_ROM_INT(4) }, \
    { MP_ROM_QSTR(MP_QSTR_PWRON_RESET), MP_ROM_INT(1) }, \
    { MP_ROM_QSTR(MP_QSTR_HARD_RESET), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_WDT_RESET), MP_ROM_INT(3) }, \
    { MP_ROM_QSTR(MP_QSTR_DEEPSLEEP_RESET), MP_ROM_INT(4) }, \
    { MP_ROM_QSTR(MP_QSTR_SOFT_RESET), MP_ROM_INT(5) }, \
    { MP_ROM_QSTR(MP_QSTR_PIN_WAKE), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_EXT0_WAKE), MP_ROM_INT(2) }, \
    { MP_ROM_QSTR(MP_QSTR_EXT1_WAKE), MP_ROM_INT(3) }, \
    { MP_ROM_QSTR(MP_QSTR_TIMER_WAKE), MP_ROM_INT(4) }, \
    { MP_ROM_QSTR(MP_QSTR_TOUCHPAD_WAKE), MP_ROM_INT(5) }, \
    { MP_ROM_QSTR(MP_QSTR_ULP_WAKE), MP_ROM_INT(6) },

static void mp_machine_set_freq(size_t n_args, const mp_obj_t *args) {
    mp_int_t f = mp_obj_get_int(args[0]) / 1000000;
    if (f != 20 && f != 40 && f != 80 && f != 160 && f != 240) {
        mp_raise_ValueError(MP_ERROR_TEXT("frequency must be 20MHz, 40MHz, 80Mhz, 160MHz or 240MHz"));
    }
    adj_tick = adj_tick * ((double)adj_cpu_hz / (f * 1e6));
    adj_cpu_hz = f * 1000000;
}
#else
#define ADJ_MACHINE_GLOBALS \
    { MP_ROM_QSTR(MP_QSTR_PWRON_RESET), MP_ROM_INT(1) }, \
    { MP_ROM_QSTR(MP_QSTR_WDT_RESET), MP_ROM_INT(3) },

static void mp_machine_set_freq(size_t n_args, const mp_obj_t *args) {
    mp_int_t f = mp_obj_get_int(args[0]);
    if (f < 12000000 || f > 300000000) {
        mp_raise_ValueError(MP_ERROR_TEXT("cannot change frequency"));
    }
    adj_tick = adj_tick * ((double)adj_cpu_hz / f);
    adj_cpu_hz = f;
}
#endif

static mp_obj_t mp_machine_get_freq(void) {
    return mp_obj_new_int_from_uint(adj_cpu_hz);
}
static void mp_machine_lightsleep(size_t n_args, const mp_obj_t *args) {
    adj_wait_us(n_args ? mp_obj_get_int(args[0]) * 1000.0 : 1e15);
}
MP_NORETURN static void mp_machine_deepsleep(size_t n_args, const mp_obj_t *args) {
    double us = n_args ? mp_obj_get_int(args[0]) * 1000.0 : 1e15;
    mp_obj_t a[2] = { MP_OBJ_NEW_QSTR(MP_QSTR_deepsleep), mp_obj_new_float(us / 1e6) };
    adj_host(2, a);
    for (double end = adj_now + us; adj_now < end;) {
        adj_idle(end - adj_now);
    }
    adj_reset(3);
    for (;;) {
        adj_idle(1e15);
    }
}
static mp_int_t mp_machine_reset_cause(void) {
    return adj_cause;
}
MP_NORETURN static void mp_machine_reset(void) {
    adj_reset(1);
    for (;;) {
        adj_idle(1e15);
    }
}
MP_NORETURN void mp_machine_bootloader(size_t n_args, const mp_obj_t *args) {
    adj_reset(4);
    for (;;) {
        adj_idle(1e15);
    }
}
static mp_obj_t mp_machine_unique_id(void) {
    #if ADJ_ESP32
    static const uint8_t id[] = { 0x24, 0xa1, 0x60, 0x7c, 0x3b, 0x10 };
    #else
    static const uint8_t id[] = { 0xe6, 0x61, 0x41, 0x04, 0x03, 0x2d, 0x4c, 0x2a };
    #endif
    return mp_obj_new_bytes(id, sizeof(id));
}
static void mp_machine_idle(void) {
    adj_wait_us(50);
}
