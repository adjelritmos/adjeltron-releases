#include "py/runtime.h"
#include "py/mphal.h"
#include "py/stream.h"
#include "extmod/misc.h"

volatile double adj_now, adj_limit;
double adj_tick = 1.2;
int adj_atomic;

// o programa chegou ao fim da fatia de tempo (ou há um acontecimento): passa a vez ao simulador
MP_NOINLINE void adj_vm_yield(void) {
    if (adj_atomic) {
        adj_sync();
    } else {
        adj_idle(0);
    }
}
void adj_wait_us(double us) {
    for (double end = adj_now + us;;) {
        mp_handle_pending(MP_HANDLE_PENDING_CALLBACKS_AND_EXCEPTIONS);
        double left = end - adj_now;
        if (left <= 0) {
            break;
        }
        adj_idle(left);
    }
}
// espera de select/asyncio/UART: acorda com qualquer acontecimento
void adj_wfe(int timeout_ms) {
    adj_idle(timeout_ms < 0 ? 1e15 : timeout_ms * 1000.0);
}
void mp_hal_delay_ms(mp_uint_t ms) {
    adj_wait_us(ms * 1000.0);
}
void mp_hal_delay_us(mp_uint_t us) {
    double end = adj_now + us;
    if (!adj_atomic) {
        while (end > adj_limit && adj_now < end) {
            adj_idle(end - adj_now);
        }
    }
    if (adj_now < end) {
        adj_now = end;
    }
}
mp_uint_t mp_hal_ticks_us(void) {
    adj_now += 0.3;
    if (adj_now >= adj_limit) {
        adj_vm_yield();
    }
    return (mp_uint_t)(uint64_t)adj_now;
}
mp_uint_t mp_hal_ticks_ms(void) {
    return (mp_uint_t)(uint64_t)(adj_now / 1000);
}
uint64_t mp_hal_time_ns(void) {
    return (uint64_t)adj_epoch_us() * 1000;
}
void mp_hal_get_random(size_t n, uint8_t *buf) {
    while (n--) {
        *buf++ = adj_random_u32();
    }
}

// ---------- consola ----------
int mp_hal_stdin_rx_chr(void) {
    for (;;) {
        int c = adj_getc(0);
        if (c >= 0) {
            return c;
        }
        c = mp_os_dupterm_rx_chr();
        if (c >= 0) {
            return c;
        }
        mp_handle_pending(MP_HANDLE_PENDING_CALLBACKS_AND_EXCEPTIONS);
        adj_idle(1e15);
    }
}
mp_uint_t mp_hal_stdout_tx_strn(const char *str, size_t len) {
    adj_now += 5 + len * 0.5;
    adj_out(str, len);
    mp_os_dupterm_tx_strn(str, len);
    return len;
}
uintptr_t mp_hal_stdio_poll(uintptr_t flags) {
    uintptr_t ret = 0;
    if ((flags & MP_STREAM_POLL_RD) && adj_getc(1) >= 0) {
        ret |= MP_STREAM_POLL_RD;
    }
    return ret | (flags & MP_STREAM_POLL_WR);
}
uint32_t adj_seed(void) {
    return adj_random_u32();
}
