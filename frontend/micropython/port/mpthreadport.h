#pragma once
typedef struct _mp_thread_mutex_t {
    volatile int locked;
} mp_thread_mutex_t;
// só protege código que nunca espera (GC, imports): com threads cooperativas basta contar
typedef struct _mp_thread_recursive_mutex_t {
    volatile int count;
} mp_thread_recursive_mutex_t;
