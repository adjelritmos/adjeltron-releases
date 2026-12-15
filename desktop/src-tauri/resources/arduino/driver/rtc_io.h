// driver/rtc_io.h (ESP-IDF) — só para VERIFICAR o sketch
#pragma once
#include "../esp_err.h"
typedef int gpio_num_t;
#ifndef GPIO_NUM_4
#define GPIO_NUM_4 4
#endif
esp_err_t gpio_hold_en(gpio_num_t pin);
esp_err_t gpio_hold_dis(gpio_num_t pin);
