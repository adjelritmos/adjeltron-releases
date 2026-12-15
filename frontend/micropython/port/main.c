#include <string.h>
#include "py/builtin.h"
#include "py/compile.h"
#include "py/runtime.h"
#include "py/gc.h"
#include "py/stackctrl.h"
#include "py/mphal.h"
#include "py/mperrno.h"
#include "shared/runtime/pyexec.h"
#include "shared/readline/readline.h"
#include "extmod/modmachine.h"

// configuração da placa, escrita pelo simulador antes de adj_main() (mesma ordem no runner.js)
typedef struct {
    uint64_t pins, input_only, adc;
    double tick;                  // µs por volta de ciclo
    uint32_t hz, heap;
    int32_t cause, led, uarts, i2cs, spi_first, spi_last;
    int32_t i2c[4], spi[9];
    int32_t flash_start, flash_blocks;
} config_t;
static config_t cfg;
EXPORT(adj_config) config_t *adj_config(void) {
    return &cfg;
}
EXPORT(adj_clock) volatile double *adj_clock(void) {
    return &adj_now; // adj_limit está noutro sítio: ver adj_limit_ptr
}
EXPORT(adj_limit_ptr) volatile double *adj_limit_ptr(void) {
    return &adj_limit;
}

extern uint64_t adj_pin_mask, adj_input_only, adj_adc_mask;
extern int adj_led;
int adj_uart_count, adj_i2c_count, adj_i2c_pins[4], adj_spi_first, adj_spi_last, adj_spi_pins[9];
void adj_pins_init(void);
void adj_timers_init(void);
void adj_bus_init(void);
void adj_pwm_reset(void);
void adj_machine_init(uint32_t hz, int cause);
void adj_flash_init(int start, int blocks);
void adj_thread_gc_others(void);

EXPORT(adj_main) void adj_main(void) {
    adj_pin_mask = cfg.pins;
    adj_input_only = cfg.input_only;
    adj_adc_mask = cfg.adc;
    adj_tick = cfg.tick;
    adj_led = cfg.led;
    adj_uart_count = cfg.uarts;
    adj_i2c_count = cfg.i2cs;
    adj_spi_first = cfg.spi_first;
    adj_spi_last = cfg.spi_last;
    memcpy(adj_i2c_pins, cfg.i2c, sizeof(adj_i2c_pins));
    memcpy(adj_spi_pins, cfg.spi, sizeof(adj_spi_pins));
    adj_flash_init(cfg.flash_start, cfg.flash_blocks);
    char *heap = malloc(cfg.heap);
    int cause = cfg.cause;
    for (;;) {
        mp_cstack_init_with_sp_here(ADJ_STACK - 8192);
        gc_init(heap, heap + cfg.heap);
        mp_init();
        mp_obj_list_append(mp_sys_path, MP_OBJ_NEW_QSTR(MP_QSTR__slash_lib));
        adj_atomic = 0;
        adj_machine_init(cfg.hz, cause);
        adj_pins_init();
        adj_timers_init();
        adj_bus_init();
        adj_pwm_reset();
        for (int i = 0; i < 3; i++) {
            MP_STATE_PORT(adj_uart_obj)[i] = NULL;
        }
        memset(MP_STATE_PORT(adj_events), 0, sizeof(MP_STATE_PORT(adj_events)));
        readline_init0();
        pyexec_frozen_module("_boot.py", false);
        int ret = pyexec_file_if_exists("boot.py");
        if (!(ret & PYEXEC_FORCED_EXIT) && pyexec_mode_kind == PYEXEC_MODE_FRIENDLY_REPL) {
            ret = pyexec_file_if_exists("main.py");
        }
        if (!(ret & PYEXEC_FORCED_EXIT)) {
            for (;;) {
                if (pyexec_mode_kind == PYEXEC_MODE_RAW_REPL) {
                    if (pyexec_raw_repl() != 0) {
                        break;
                    }
                } else if (pyexec_friendly_repl() != 0) {
                    break;
                }
            }
        }
        mp_hal_stdout_tx_str("MPY: soft reboot\r\n");
        // pára temporizadores, interrupções, sockets e as outras threads
        mp_obj_t op = MP_OBJ_NEW_QSTR(MP_QSTR_soft_reset);
        adj_host(1, &op);
        gc_sweep_all();
        mp_deinit();
        cause = ADJ_ESP32 ? 5 : cfg.cause;
    }
}

void gc_collect(void) {
    gc_collect_start();
    void *sp = __builtin_frame_address(0);
    gc_collect_root(sp, ((uintptr_t)MP_STATE_THREAD(stack_top) - (uintptr_t)sp) / sizeof(void *));
    adj_thread_gc_others();
    gc_collect_end();
}
void nlr_jump_fail(void *val) {
    mp_hal_stdout_tx_str("FATAL: uncaught NLR\r\n");
    adj_reset(1);
    __builtin_trap();
}
void MP_NORETURN __fatal_error(const char *msg) {
    mp_hal_stdout_tx_str(msg);
    __builtin_trap();
}
#ifndef NDEBUG
void __assert_func(const char *file, int line, const char *func, const char *expr) {
    __fatal_error(expr);
}
#endif

const char adj_help_text[] =
    "Welcome to MicroPython!\n"
    "\n"
    "For online docs please visit http://docs.micropython.org/\n"
    "\n"
    "Control commands:\n"
    "  CTRL-A        -- on a blank line, enter raw REPL mode\n"
    "  CTRL-B        -- on a blank line, enter normal REPL mode\n"
    "  CTRL-C        -- interrupt a running program\n"
    "  CTRL-D        -- on a blank line, do a soft reset of the board\n"
    "  CTRL-E        -- on a blank line, enter paste mode\n"
    "\n"
    "For further help on a specific object, type help(obj)\n"
    "For a list of available modules, type help('modules')\n";
