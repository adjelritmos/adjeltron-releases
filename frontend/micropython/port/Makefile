# Compilado por ../build.sh (dentro de ports/adjeltron do repositório do MicroPython).
BOARD ?= esp32
BUILD ?= build-$(BOARD)
include ../../py/mkenv.mk
QSTR_DEFS = qstrdefsport.h
MICROPY_VFS_LFS2 = 1
MICROPY_VFS_FAT = 1
FROZEN_MANIFEST = manifest_$(BOARD).py
include $(TOP)/py/py.mk
include $(TOP)/extmod/extmod.mk

CC = emcc
LD = emcc
AR = emar
STACK = 524288
AX = lib/axtls
INC += -I. -I$(TOP) -I$(BUILD) -I$(TOP)/extmod/axtls-include -I$(TOP)/$(AX)/ssl -I$(TOP)/$(AX)/crypto -I$(TOP)/$(AX)/config
DEF_esp32 = -DADJ_ESP32=1 -DADJ_RP2=0
DEF_rp2 = -DADJ_ESP32=0 -DADJ_RP2=1
CFLAGS += $(INC) -std=gnu11 -Wall -Wno-unused-function -O2 -DNDEBUG -fno-strict-aliasing -DMICROPY_SSL_AXTLS=1 -Dabort=abort_ -DRT_MAX_PLAIN_LENGTH=1024 -sSUPPORT_LONGJMP=wasm $(DEF_$(BOARD)) -DADJ_STACK=$(STACK)
LDFLAGS += -O2 --no-entry -sSTANDALONE_WASM -sSUPPORT_LONGJMP=wasm -sERROR_ON_UNDEFINED_SYMBOLS=0 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=4MB -sSTACK_SIZE=$(STACK) -Wl,--export=malloc,--export=free,--export=__stack_pointer,--export=__stack_low,--export=__stack_high --profiling-funcs

SRC_C = main.c mphalport.c mpthreadport.c modadj.c modsocket.c machine_pin.c machine_timer.c machine_bus.c
SRC_SHARED = $(addprefix shared/, libc/printf.c readline/readline.c runtime/pyexec.c runtime/stdout_helpers.c \
	runtime/interrupt_char.c runtime/mpirq.c runtime/sys_stdio_mphal.c timeutils/timeutils.c)
SRC_DRV = drivers/bus/softspi.c drivers/dht/dht.c
SRC_AX = $(addprefix $(AX)/crypto/, aes.c md5.c sha1.c crypto_misc.c)
SRC_QSTR += $(SRC_C) $(SRC_SHARED) $(SRC_DRV)
OBJ += $(PY_O) $(addprefix $(BUILD)/, $(SRC_C:.c=.o) $(SRC_SHARED:.c=.o) $(SRC_DRV:.c=.o) $(SRC_AX:.c=.o))

all: $(BUILD)/firmware.wasm
$(BUILD)/firmware.wasm: $(OBJ)
	$(ECHO) "LINK $@"
	$(Q)$(LD) $(LDFLAGS) -o $@ $(OBJ)
include $(TOP)/py/mkrules.mk
