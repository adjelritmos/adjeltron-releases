#pragma once
#include "SD.h"
// SD_MMC (ESP32): ranhura microSD da ESP32-CAM; ver frontend/src/engine/sim/libs/SD.js
class SDMMCFS : public fs::FS {
 public:
  bool setPins(int clk, int cmd, int d0);
  bool setPins(int clk, int cmd, int d0, int d1, int d2, int d3);
  bool begin(const char *mountpoint = "/sdcard", bool mode1bit = false, bool format_if_mount_failed = false, int sdmmc_frequency = 20000, uint8_t maxOpenFiles = 5);
  void end();
  sdcard_type_t cardType();
  uint64_t cardSize();
  uint64_t totalBytes();
  uint64_t usedBytes();
};
extern SDMMCFS SD_MMC;
