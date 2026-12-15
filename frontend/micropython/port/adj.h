// Fronteira entre o MicroPython e o simulador (runner.js): funções importadas do JavaScript.
// Só adj_idle() pode suspender o programa (Asyncify); todas as outras devolvem logo.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include "py/obj.h"
#define HOST(name) __attribute__((import_module("adj"), import_name(#name))) extern
#define EXPORT(name) __attribute__((export_name(#name)))

HOST(idle) void adj_idle(double us);          // espera até `us` µs ou até haver um acontecimento
HOST(sync) void adj_sync(void);               // entrega os acontecimentos até ao instante adj_now
HOST(out) void adj_out(const char *s, int n);
HOST(getc) int adj_getc(int peek);
HOST(reset) void adj_reset(int kind);         // 1 hard, 2 wdt, 3 deepsleep, 4 bootloader
HOST(random) uint32_t adj_random_u32(void);
HOST(epoch) double adj_epoch_us(void);        // hora do dia (µs desde 1970)
HOST(set_epoch) void adj_set_epoch_us(double us);

HOST(pin_cfg) void adj_pin_cfg(int n, int mode, int pull);
HOST(pin_write) void adj_pin_write(int n, int v);
HOST(pin_read) int adj_pin_read(int n);
HOST(pin_out) int adj_pin_out(int n);
HOST(pin_irq) void adj_pin_irq(int n, int trigger);
HOST(pwm) void adj_pwm(int n, double freq, double duty);   // freq <= 0 desliga
HOST(adc) double adj_adc(int n);              // volts no pino (canal interno: -1)
HOST(i2c) int adj_i2c(int scl, int sda, int freq, int addr, void *buf, int len, int flags);
HOST(spi) void adj_spi(int sck, int mosi, int miso, int baud, int len, const void *src, void *dst);
HOST(uart_cfg) void adj_uart_cfg(int id, int tx, int rx, int baud, int irq);
HOST(uart_any) int adj_uart_any(int id);
HOST(uart_read) int adj_uart_read(int id, void *buf, int len);
HOST(uart_write) void adj_uart_write(int id, const void *buf, int len);
HOST(uart_busy) double adj_uart_busy(int id); // µs até acabar de enviar
HOST(timer) void adj_timer(int slot, double period_us, int repeat);
HOST(bitstream) void adj_bitstream(int n, uint32_t *t, const void *buf, int len);
HOST(flash) void adj_flash(int op, int off, void *buf, int len); // 0 lê, 1 escreve, 2 apaga
HOST(thread_new) void adj_thread_new(void *th);

// chamada genérica (rede, câmara, NVS…): pedido e resposta em bytes com marca de tipo (modadj.c)
HOST(call) int adj_call(const void *req, int len); // tamanho da resposta, ou -id se ainda não há
HOST(call_poll) int adj_call_poll(int id);
HOST(sock_read) int adj_sock_read(int id, void *buf, int len);   // 0 = fim, -errno
HOST(sock_write) int adj_sock_write(int id, const void *buf, int len);
HOST(sock_poll) int adj_sock_poll(int id);                       // 1 ler, 2 escrever, 4 fechado
HOST(call_result) void adj_call_result(void *buf);

extern volatile double adj_now, adj_limit;
void adj_wait_us(double us);      // espera de tempo certo; trata os callbacks pendentes
mp_obj_t adj_host(size_t n, const mp_obj_t *args);
int adj_gpio(mp_obj_t pin);       // Pin, número ou nome → GPIO
#define ADJ_PINS 64
