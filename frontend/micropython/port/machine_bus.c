// machine.I2C e machine.SPI por hardware: cada transação vai inteira para o simulador, que a entrega
// à peça ligada a esses pinos. (SoftI2C/SoftSPI são os do MicroPython e mexem mesmo nos pinos.)
#include <string.h>
#include "py/runtime.h"
#include "py/mphal.h"
#include "py/mperrno.h"
#include "extmod/modmachine.h"

typedef struct _i2c_obj_t {
    mp_obj_base_t base;
    int id, scl, sda;
    uint32_t freq, timeout;
} i2c_obj_t;

static i2c_obj_t i2cs[2];
static const mp_obj_type_t *i2c_ready[2];

static void i2c_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    i2c_obj_t *self = MP_OBJ_TO_PTR(self_in);
    #if ADJ_ESP32
    mp_printf(print, "I2C(%u, scl=%u, sda=%u, freq=%u, timeout=%u)", self->id, self->scl, self->sda, self->freq, self->timeout);
    #else
    mp_printf(print, "I2C(%u, freq=%u, scl=%u, sda=%u, timeout=%u)", self->id, self->freq, self->scl, self->sda, self->timeout);
    #endif
}

static int i2c_transfer_single(mp_obj_base_t *self_in, uint16_t addr, size_t len, uint8_t *buf, unsigned int flags) {
    i2c_obj_t *self = (i2c_obj_t *)self_in;
    adj_now += ADJ_ESP32 ? 60 : 10;
    return adj_i2c(self->scl, self->sda, self->freq, addr, buf, len, flags);
}

static mp_obj_t i2c_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *all) {
    MP_MACHINE_I2C_CHECK_FOR_LEGACY_SOFTI2C_CONSTRUCTION(n_args, n_kw, all);
    enum { A_id, A_scl, A_sda, A_freq, A_timeout };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_id, MP_ARG_REQUIRED | MP_ARG_OBJ },
        { MP_QSTR_scl, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_sda, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_freq, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 400000} },
        { MP_QSTR_timeout, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = 50000} },
    };
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all_kw_array(n_args, n_kw, all, MP_ARRAY_SIZE(allowed), allowed, a);
    extern int adj_i2c_count, adj_i2c_pins[4];
    int id = mp_obj_get_int(a[A_id].u_obj);
    if (id < 0 || id >= adj_i2c_count) {
        mp_raise_msg_varg(&mp_type_ValueError, MP_ERROR_TEXT("I2C(%d) doesn't exist"), id);
    }
    i2c_obj_t *self = &i2cs[id];
    if (i2c_ready[id] == NULL) {
        self->base.type = type;
        self->id = id;
        self->scl = adj_i2c_pins[id * 2];
        self->sda = adj_i2c_pins[id * 2 + 1];
        i2c_ready[id] = type;
    }
    if (a[A_scl].u_obj != MP_OBJ_NULL) {
        self->scl = adj_gpio(a[A_scl].u_obj);
    }
    if (a[A_sda].u_obj != MP_OBJ_NULL) {
        self->sda = adj_gpio(a[A_sda].u_obj);
    }
    #if ADJ_RP2
    if (!(self->scl & 1) || ((self->scl >> 1) & 1) != id) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad SCL pin"));
    }
    if ((self->sda & 1) || ((self->sda >> 1) & 1) != id) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad SDA pin"));
    }
    #endif
    self->freq = a[A_freq].u_int;
    self->timeout = a[A_timeout].u_int;
    adj_pin_cfg(self->scl, ADJ_IN, 2);
    adj_pin_cfg(self->sda, ADJ_IN, 2);
    return MP_OBJ_FROM_PTR(self);
}
static void i2c_init(mp_obj_base_t *self_in, size_t n_args, const mp_obj_t *pos, mp_map_t *kw) {
    mp_obj_t args[16];
    i2c_obj_t *self = (i2c_obj_t *)self_in;
    args[0] = MP_OBJ_NEW_SMALL_INT(self->id);
    size_t n = 1;
    for (size_t i = 0; i < kw->alloc && n < 14; i++) {
        if (mp_map_slot_is_filled(kw, i)) {
            args[n++] = kw->table[i].key;
            args[n++] = kw->table[i].value;
        }
    }
    i2c_make_new(&machine_i2c_type, 1, (n - 1) / 2, args);
}
static const mp_machine_i2c_p_t i2c_p = {
    .init = i2c_init,
    .transfer = mp_machine_i2c_transfer_adaptor,
    .transfer_single = i2c_transfer_single,
};
MP_DEFINE_CONST_OBJ_TYPE(machine_i2c_type, MP_QSTR_I2C, MP_TYPE_FLAG_NONE,
    make_new, i2c_make_new, print, i2c_print, protocol, &i2c_p, locals_dict, &mp_machine_i2c_locals_dict);

// ---------- SPI ----------
typedef struct _spi_obj_t {
    mp_obj_base_t base;
    int id, sck, mosi, miso;
    uint32_t baud;
    uint8_t polarity, phase, bits, firstbit;
} spi_obj_t;
static spi_obj_t spis[3];

static void spi_print(const mp_print_t *print, mp_obj_t self_in, mp_print_kind_t kind) {
    spi_obj_t *self = MP_OBJ_TO_PTR(self_in);
    mp_printf(print, "SPI(%s%u, baudrate=%u, polarity=%u, phase=%u, bits=%u, %ssck=%d, mosi=%d, miso=%d)",
        ADJ_ESP32 ? "id=" : "", self->id, self->baud, self->polarity, self->phase, self->bits, ADJ_ESP32 ? "firstbit=0, " : "", self->sck, self->mosi, self->miso);
}
static void spi_init_helper(spi_obj_t *self, size_t n_args, const mp_obj_t *pos, mp_map_t *kw) {
    enum { A_baudrate, A_polarity, A_phase, A_bits, A_firstbit, A_sck, A_mosi, A_miso };
    static const mp_arg_t allowed[] = {
        { MP_QSTR_baudrate, MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_polarity, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_phase, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_bits, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_firstbit, MP_ARG_KW_ONLY | MP_ARG_INT, {.u_int = -1} },
        { MP_QSTR_sck, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_mosi, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
        { MP_QSTR_miso, MP_ARG_KW_ONLY | MP_ARG_OBJ, {.u_obj = MP_OBJ_NULL} },
    };
    mp_arg_val_t a[MP_ARRAY_SIZE(allowed)];
    mp_arg_parse_all(n_args, pos, kw, MP_ARRAY_SIZE(allowed), allowed, a);
    if (a[A_baudrate].u_int != -1) {
        self->baud = a[A_baudrate].u_int;
    }
    if (a[A_polarity].u_int != -1) {
        self->polarity = a[A_polarity].u_int;
    }
    if (a[A_phase].u_int != -1) {
        self->phase = a[A_phase].u_int;
    }
    if (a[A_bits].u_int != -1) {
        self->bits = a[A_bits].u_int;
    }
    if (a[A_sck].u_obj != MP_OBJ_NULL) {
        self->sck = a[A_sck].u_obj == mp_const_none ? -1 : adj_gpio(a[A_sck].u_obj);
    }
    if (a[A_mosi].u_obj != MP_OBJ_NULL) {
        self->mosi = a[A_mosi].u_obj == mp_const_none ? -1 : adj_gpio(a[A_mosi].u_obj);
    }
    if (a[A_miso].u_obj != MP_OBJ_NULL) {
        self->miso = a[A_miso].u_obj == mp_const_none ? -1 : adj_gpio(a[A_miso].u_obj);
    }
    #if ADJ_RP2
    // SPI0: SCK em GP2/6/18/22, SPI1: GP10/14/26 (TX no pino seguinte, RX 2 antes)
    if ((self->sck & 3) != 2 || ((self->sck >> 3) & 1) != self->id) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad SCK pin"));
    }
    if (self->mosi >= 0 && ((self->mosi & 3) != 3 || ((self->mosi >> 3) & 1) != self->id)) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad MOSI pin"));
    }
    if (self->miso >= 0 && ((self->miso & 3) != 0 || ((self->miso >> 3) & 1) != self->id)) {
        mp_raise_ValueError(MP_ERROR_TEXT("bad MISO pin"));
    }
    #endif
    if (self->sck >= 0) {
        adj_pin_cfg(self->sck, ADJ_OUT, -1);
    }
    if (self->mosi >= 0) {
        adj_pin_cfg(self->mosi, ADJ_OUT, -1);
    }
    if (self->miso >= 0) {
        adj_pin_cfg(self->miso, ADJ_IN, -1);
    }
}
static mp_obj_t spi_make_new(const mp_obj_type_t *type, size_t n_args, size_t n_kw, const mp_obj_t *args) {
    MP_MACHINE_SPI_CHECK_FOR_LEGACY_SOFTSPI_CONSTRUCTION(n_args, n_kw, args);
    mp_arg_check_num(n_args, n_kw, 1, MP_OBJ_FUN_ARGS_MAX, true);
    extern int adj_spi_first, adj_spi_last, adj_spi_pins[9];
    int id = mp_obj_get_int(args[0]);
    if (id < adj_spi_first || id > adj_spi_last) {
        mp_raise_msg_varg(&mp_type_ValueError, MP_ERROR_TEXT("SPI(%d) doesn't exist"), id);
    }
    spi_obj_t *self = &spis[id];
    if (self->base.type == NULL) {
        self->base.type = type;
        self->id = id;
        self->sck = adj_spi_pins[id * 3];
        self->mosi = adj_spi_pins[id * 3 + 1];
        self->miso = adj_spi_pins[id * 3 + 2];
        self->baud = 1000000;
        self->bits = 8;
    }
    mp_map_t kw;
    mp_map_init_fixed_table(&kw, n_kw, args + n_args);
    spi_init_helper(self, n_args - 1, args + 1, &kw);
    return MP_OBJ_FROM_PTR(self);
}
static void spi_init(mp_obj_base_t *self_in, size_t n_args, const mp_obj_t *pos, mp_map_t *kw) {
    spi_init_helper((spi_obj_t *)self_in, n_args, pos, kw);
}
static void spi_transfer(mp_obj_base_t *self_in, size_t len, const uint8_t *src, uint8_t *dest) {
    spi_obj_t *self = (spi_obj_t *)self_in;
    adj_now += 8;
    adj_spi(self->sck, self->mosi, self->miso, self->baud, len, src, dest);
}
static const mp_machine_spi_p_t spi_p = { .init = spi_init, .transfer = spi_transfer };
MP_DEFINE_CONST_OBJ_TYPE(machine_spi_type, MP_QSTR_SPI, MP_TYPE_FLAG_NONE,
    make_new, spi_make_new, print, spi_print, protocol, &spi_p, locals_dict, &mp_machine_spi_locals_dict);

void machine_bitstream_high_low(mp_hal_pin_obj_t pin, uint32_t *timing_ns, const uint8_t *buf, size_t len) {
    adj_bitstream(pin, timing_ns, buf, len);
}

void adj_bus_init(void) {
    memset(spis, 0, sizeof(spis));
    i2c_ready[0] = i2c_ready[1] = NULL;
}
