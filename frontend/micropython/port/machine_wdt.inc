#define MICROPY_PY_MACHINE_WDT_CLASS_CONSTANTS
typedef struct _machine_wdt_obj_t {
    mp_obj_base_t base;
    double us;
} machine_wdt_obj_t;
static machine_wdt_obj_t wdt = { { &machine_wdt_type }, 0 };
#define WDT_SLOT 1000

static machine_wdt_obj_t *mp_machine_wdt_make_new_instance(mp_obj_t id, mp_int_t timeout_ms) {
    if (mp_obj_get_int(id) != 0) {
        mp_raise_ValueError(NULL);
    }
    if (timeout_ms <= 0) {
        mp_raise_ValueError(MP_ERROR_TEXT("WDT timeout too short"));
    }
    #if ADJ_RP2
    if (timeout_ms > 8388) {
        mp_raise_ValueError(MP_ERROR_TEXT("timeout exceeds 8388"));
    }
    #endif
    wdt.us = timeout_ms * 1000.0;
    adj_timer(WDT_SLOT, wdt.us, 0);
    return &wdt;
}
static void mp_machine_wdt_feed(machine_wdt_obj_t *self) {
    adj_timer(WDT_SLOT, self->us, 0);
}
