// _thread: cada thread tem a sua pilha C e o seu buffer do Asyncify; quem escolhe a que corre é o
// simulador (runner.js), nos pontos em que o programa espera ou esgota a fatia de tempo.
#include <stdlib.h>
#include <string.h>
#include "py/runtime.h"
#include "py/gc.h"
#include "py/mphal.h"
#include "py/mpthread.h"
#include "py/cstack.h"

#define C_STACK (48 * 1024)
#define UNWIND (160 * 1024)

// a ordem destes campos é conhecida pelo runner.js
typedef struct _adj_thread_t {
    mp_state_thread_t *state;   // 0: estado do MicroPython desta thread
    uint8_t *stack;             // 4
    uint32_t stack_len;         // 8
    uint8_t *unwind;            // 12
    uint32_t unwind_len;        // 16
    uint32_t sp;                // 20: __stack_pointer enquanto está parada
    uint32_t id;                // 24
    uint32_t done;              // 28
    void *(*entry)(void *);
    void *arg;
    struct _adj_thread_t *next;
} adj_thread_t;

static adj_thread_t main_thread;
static adj_thread_t *threads;
static adj_thread_t *current;
static uint32_t next_id;
extern char __stack_low[], __stack_high[];

EXPORT(adj_current) void adj_current(adj_thread_t *th) {
    current = th;
}
EXPORT(adj_main_thread) adj_thread_t *adj_main_thread(void) {
    main_thread.state = &mp_state_ctx.thread;
    main_thread.stack = (uint8_t *)__stack_low;
    main_thread.stack_len = __stack_high - __stack_low;
    main_thread.unwind_len = 1024 * 1024;
    main_thread.unwind = malloc(main_thread.unwind_len);
    main_thread.id = 1;
    next_id = 2;
    current = threads = &main_thread;
    return &main_thread;
}

mp_state_thread_t *mp_thread_get_state(void) {
    return current->state;
}
void mp_thread_set_state(mp_state_thread_t *state) {
    current->state = state;
}
mp_uint_t mp_thread_get_id(void) {
    return current->id;
}
void mp_thread_start(void) {
}
void mp_thread_finish(void) {
}

// pilha de uma thread parada (os ponteiros vivos estão lá: passo spill-pointers do wasm-opt)
void adj_thread_gc_others(void) {
    for (adj_thread_t *t = threads; t; t = t->next) {
        gc_collect_root((void **)&t->arg, 1);
        if (t == current || t->done) {
            continue;
        }
        if (t->sp) {
            gc_collect_root((void **)t->sp, (t->stack + t->stack_len - (uint8_t *)t->sp) / sizeof(void *));
        }
        if (t != &main_thread && t->state) {
            gc_collect_root((void **)t->state, sizeof(mp_state_thread_t) / sizeof(void *));
        }
    }
    if (current != &main_thread) {
        gc_collect_root((void **)main_thread.state, sizeof(mp_state_thread_t) / sizeof(void *));
    }
}

mp_uint_t mp_thread_create(void *(*entry)(void *), void *arg, size_t *stack_size) {
    int n = 0;
    for (adj_thread_t *t = threads; t; t = t->next) {
        n += !t->done;
    }
    #if ADJ_RP2
    if (n >= 2) {
        mp_raise_msg(&mp_type_OSError, MP_ERROR_TEXT("core1 in use"));
    }
    #endif
    adj_thread_t *t = n < 16 ? calloc(1, sizeof(adj_thread_t)) : NULL;
    if (!t) {
        mp_raise_msg(&mp_type_OSError, MP_ERROR_TEXT("can't create thread"));
    }
    t->stack_len = C_STACK;
    t->stack = malloc(C_STACK);
    t->unwind_len = UNWIND;
    t->unwind = malloc(UNWIND);
    t->entry = entry;
    t->arg = arg;
    t->id = next_id++;
    t->next = threads;
    threads = t;
    *stack_size = C_STACK - 2048;
    adj_thread_new(t);
    return t->id;
}
EXPORT(adj_thread_run) void adj_thread_run(adj_thread_t *t) {
    t->entry(t->arg);
    t->done = 1;
    t->state = NULL;
}
EXPORT(adj_thread_free) void adj_thread_free(adj_thread_t *t) {
    for (adj_thread_t **p = &threads; *p; p = &(*p)->next) {
        if (*p == t) {
            *p = t->next;
            break;
        }
    }
    free(t->stack);
    free(t->unwind);
    free(t);
}

void mp_thread_mutex_init(mp_thread_mutex_t *m) {
    m->locked = 0;
}
int mp_thread_mutex_lock(mp_thread_mutex_t *m, int wait) {
    while (m->locked) {
        if (!wait) {
            return 0;
        }
        mp_handle_pending(MP_HANDLE_PENDING_CALLBACKS_AND_EXCEPTIONS);
        adj_idle(100);
    }
    m->locked = 1;
    return 1;
}
void mp_thread_mutex_unlock(mp_thread_mutex_t *m) {
    m->locked = 0;
}
void mp_thread_recursive_mutex_init(mp_thread_recursive_mutex_t *m) {
    m->count = 0;
}
int mp_thread_recursive_mutex_lock(mp_thread_recursive_mutex_t *m, int wait) {
    m->count++;
    return 1;
}
void mp_thread_recursive_mutex_unlock(mp_thread_recursive_mutex_t *m) {
    m->count--;
}
