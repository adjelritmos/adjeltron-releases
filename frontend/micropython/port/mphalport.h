#pragma once
#include "py/obj.h"
#include "shared/runtime/interrupt_char.h"
#include "adj.h"

extern int adj_atomic;
#define MICROPY_BEGIN_ATOMIC_SECTION() (adj_atomic++)
#define MICROPY_END_ATOMIC_SECTION(state) ((void)(state), adj_atomic = adj_atomic > 0 ? adj_atomic - 1 : 0)
#define mp_hal_quiet_timing_enter() MICROPY_BEGIN_ATOMIC_SECTION()
#define mp_hal_quiet_timing_exit(s) MICROPY_END_ATOMIC_SECTION(s)

mp_uint_t mp_hal_ticks_us(void);
static inline mp_uint_t mp_hal_ticks_cpu(void) { return (mp_uint_t)(uint64_t)(adj_now * 240.0); }
void mp_hal_delay_us(mp_uint_t us);
#define mp_hal_delay_us_fast(us) mp_hal_delay_us(us)
void mp_hal_get_random(size_t n, uint8_t *buf);

#define MP_HAL_PIN_FMT "%u"
#define mp_hal_pin_obj_t uint32_t
#define mp_hal_get_pin_obj(o) ((uint32_t)adj_gpio(o))
#define mp_hal_pin_name(p) (p)
#define ADJ_IN 0
#define ADJ_OUT 1
#define ADJ_OD 2
#define PIN_T 0.4 // µs de cada acesso a um pino em C
static inline void mp_hal_pin_input(uint32_t p) { adj_pin_cfg(p, ADJ_IN, -1); }
static inline void mp_hal_pin_output(uint32_t p) { adj_pin_cfg(p, ADJ_OUT, -1); }
static inline void mp_hal_pin_open_drain(uint32_t p) { adj_pin_cfg(p, ADJ_OD, -1); }
static inline int mp_hal_pin_read(uint32_t p) { adj_now += PIN_T; return adj_pin_read(p); }
static inline int mp_hal_pin_read_output(uint32_t p) { return adj_pin_out(p); }
static inline void mp_hal_pin_write(uint32_t p, int v) { adj_now += PIN_T; adj_pin_write(p, v); }
static inline void mp_hal_pin_od_low(uint32_t p) { mp_hal_pin_write(p, 0); }
static inline void mp_hal_pin_od_high(uint32_t p) { mp_hal_pin_write(p, 1); }
