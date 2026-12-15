// soc/soc.h (ESP-IDF) — só para VERIFICAR o sketch
#pragma once
#include <stdint.h>
#define WRITE_PERI_REG(addr, val) ((void)(addr), (void)(val))
#define READ_PERI_REG(addr) ((uint32_t)((void)(addr), 0))
