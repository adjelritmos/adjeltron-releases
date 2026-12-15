// MicroPython do adjeltron: o interpretador oficial compilado para WebAssembly, com o hardware
// (pinos, barramentos, Wi-Fi, relógio) ligado ao simulador pelas funções de adj.h.
// Duas variantes: ADJ_ESP32 (ESP32, C3, S3, ESP32-CAM) e ADJ_RP2 (Pico W, Pico 2, Nano RP2040).
#include <stdint.h>
#include <stdlib.h>
#include <alloca.h>

#define MICROPY_CONFIG_ROM_LEVEL            (MICROPY_CONFIG_ROM_LEVEL_EXTRA_FEATURES)

#define MICROPY_ALLOC_PATH_MAX              (128)
#define MICROPY_PERSISTENT_CODE_LOAD        (1)
#define MICROPY_READER_VFS                  (1)
#define MICROPY_ENABLE_GC                   (1)
#define MICROPY_GCREGS_SETJMP               (0)
#define MICROPY_NLR_SETJMP                  (1)
#define MICROPY_STACK_CHECK_MARGIN          (1024)
#define MICROPY_ENABLE_EMERGENCY_EXCEPTION_BUF (1)
#define MICROPY_LONGINT_IMPL                (MICROPY_LONGINT_IMPL_MPZ)
#define MICROPY_FLOAT_IMPL                  (MICROPY_FLOAT_IMPL_FLOAT)
#define MICROPY_WARNINGS                    (1)
#define MICROPY_USE_INTERNAL_ERRNO          (1)
#define MICROPY_USE_INTERNAL_PRINTF         (0)
#define MICROPY_STREAMS_POSIX_API           (0)
#define MICROPY_SCHEDULER_DEPTH             (8)
#define MICROPY_KBD_EXCEPTION               (1)
#define MICROPY_HELPER_REPL                 (1)
#define MICROPY_OPT_COMPUTED_GOTO           (0)
#define MICROPY_PY_BUILTINS_HELP_TEXT       adj_help_text
#define MICROPY_PY_BUILTINS_HELP_MODULES    (1)

// tempo simulado: cada volta de um ciclo e cada return custam adj_tick µs
extern volatile double adj_now, adj_limit;
extern double adj_tick;
void adj_vm_yield(void);
#define MICROPY_VM_HOOK_LOOP                adj_now += adj_tick; if (adj_now >= adj_limit) { adj_vm_yield(); }
#define MICROPY_VM_HOOK_RETURN              adj_now += adj_tick; if (adj_now >= adj_limit) { adj_vm_yield(); }
void adj_wfe(int timeout_ms);
uint32_t adj_seed(void);
#define MICROPY_INTERNAL_WFE(TIMEOUT_MS)    adj_wfe(TIMEOUT_MS)

// threads cooperativas (a troca faz-se nos mesmos pontos em que o programa espera)
#define MICROPY_PY_THREAD                   (1)
#define MICROPY_PY_THREAD_GIL               (0)
#define MICROPY_MPTHREADPORT_H              "mpthreadport.h"

// sistema de ficheiros
#define MICROPY_VFS                         (1)
#define MICROPY_FATFS_ENABLE_LFN            (1)
#define MICROPY_FATFS_LFN_CODE_PAGE         437
#define MICROPY_FATFS_RPATH                 (2)
#define MICROPY_FATFS_MAX_SS                (4096)

// módulos
#define MICROPY_PY_RE_MATCH_GROUPS          (1)
#define MICROPY_PY_RE_MATCH_SPAN_START_END  (1)
#define MICROPY_PY_HASHLIB_MD5              (1)
#define MICROPY_PY_HASHLIB_SHA1             (1)
#define MICROPY_PY_HASHLIB_SHA256           (1)
#define MICROPY_PY_CRYPTOLIB                (1)
#define MICROPY_PY_SSL                      (0)
#define MICROPY_PY_TIME_GMTIME_LOCALTIME_MKTIME (1)
#define MICROPY_PY_TIME_TIME_TIME_NS        (1)
#define MICROPY_PY_TIME_INCLUDEFILE         "ports/adjeltron/modtime.inc"
#define MICROPY_PY_RANDOM_SEED_INIT_FUNC    (adj_seed())
#define MICROPY_PY_OS_DUPTERM               (1)
#define MICROPY_PY_OS_SYNC                  (1)
#define MICROPY_PY_OS_UNAME                 (1)
#define MICROPY_PY_OS_URANDOM               (1)
#define MICROPY_PY_WEBSOCKET                (1)
#define MICROPY_PY_ONEWIRE                  (1)
#define MICROPY_PY_PLATFORM                 (1)
#define MICROPY_PY_IO_BUFFEREDWRITER        (1)

#define MICROPY_PY_MACHINE                  (1)
#define MICROPY_PY_MACHINE_INCLUDEFILE      "ports/adjeltron/modmachine.inc"
#define MICROPY_PY_MACHINE_RESET            (1)
#define MICROPY_PY_MACHINE_BARE_METAL_FUNCS (1)
#define MICROPY_PY_MACHINE_BOOTLOADER       (1)
#define MICROPY_PY_MACHINE_DISABLE_IRQ_ENABLE_IRQ (1)
#define MICROPY_PY_MACHINE_PIN_MAKE_NEW     mp_pin_make_new
#define MICROPY_PY_MACHINE_ADC              (1)
#define MICROPY_PY_MACHINE_ADC_INCLUDEFILE  "ports/adjeltron/machine_adc.inc"
#define MICROPY_PY_MACHINE_BITSTREAM        (1)
#define MICROPY_PY_MACHINE_DHT_READINTO     (1)
#define MICROPY_PY_MACHINE_PULSE            (1)
#define MICROPY_PY_MACHINE_PWM              (1)
#define MICROPY_PY_MACHINE_PWM_INCLUDEFILE  "ports/adjeltron/machine_pwm.inc"
#define MICROPY_PY_MACHINE_I2C              (1)
#define MICROPY_PY_MACHINE_SOFTI2C          (1)
#define MICROPY_PY_MACHINE_SPI              (1)
#define MICROPY_PY_MACHINE_SPI_MSB          (0)
#define MICROPY_PY_MACHINE_SPI_LSB          (1)
#define MICROPY_PY_MACHINE_SOFTSPI          (1)
#define MICROPY_PY_MACHINE_UART             (1)
#define MICROPY_PY_MACHINE_UART_INCLUDEFILE "ports/adjeltron/machine_uart.inc"
#define MICROPY_PY_MACHINE_UART_SENDBREAK   (1)
#define MICROPY_PY_MACHINE_UART_IRQ         (1)
#define MICROPY_PY_MACHINE_WDT              (1)
#define MICROPY_PY_MACHINE_WDT_INCLUDEFILE  "ports/adjeltron/machine_wdt.inc"
#define MICROPY_HW_SOFTSPI_MIN_DELAY        (0)
#define MICROPY_HW_SOFTSPI_MAX_BAUDRATE     (1000000)

#if ADJ_ESP32
#define MICROPY_PY_SYS_PLATFORM             "esp32"
#define MICROPY_PY_MACHINE_ADC_ATTEN_WIDTH  (1)
#define MICROPY_PY_MACHINE_ADC_INIT         (1)
#define MICROPY_PY_MACHINE_ADC_DEINIT       (1)
#define MICROPY_PY_MACHINE_ADC_READ         (1)
#define MICROPY_PY_MACHINE_ADC_READ_UV      (1)
#define MICROPY_PY_MACHINE_PWM_DUTY         (1)
#define MICROPY_EPOCH_IS_1970               (0)
#define MICROPY_EPOCH_IS_2000               (1)
#else
#define MICROPY_PY_SYS_PLATFORM             "rp2"
#define MICROPY_PY_MACHINE_FREQ_NUM_ARGS_MAX (2)
#define MICROPY_EPOCH_IS_1970               (1)
#endif

// o nome da placa é escrito pelo simulador em cima deste texto de 64 caracteres (ver runner.js)
#define ADJ_MACHINE_SLOT "@adj-machine@...................................................."
#define MICROPY_BANNER_MACHINE              ADJ_MACHINE_SLOT
#define MICROPY_HW_BOARD_NAME               ADJ_MACHINE_SLOT
#define MICROPY_HW_MCU_NAME                 "wasm"

#define MP_SSIZE_MAX                        (0x7fffffff)
typedef long mp_off_t;
#define MP_STATE_PORT                       MP_STATE_VM
