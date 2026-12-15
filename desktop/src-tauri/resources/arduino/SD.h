#pragma once
#include "Arduino.h"
#include "SPI.h"
// SD (Arduino) — interface usada pelo simulador
#define FILE_READ 0x01
#define FILE_WRITE 0x13
#define O_READ 0x01
#define O_WRITE 0x02
#define O_APPEND 0x04
#define O_CREAT 0x10
#ifndef SS
#define SS 10
#endif
#ifdef ESP32
#define FILE_APPEND 0x33
typedef enum { CARD_NONE, CARD_MMC, CARD_SD, CARD_SDHC, CARD_UNKNOWN } sdcard_type_t;
#endif
class File : public Print {
 public:
  File();
  size_t write(uint8_t b);
  size_t write(const uint8_t *buf, size_t size);
  using Print::write;
  int read();
  int read(void *buf, uint16_t nbyte);
  int peek();
  int available();
  void flush();
  bool seek(uint32_t pos);
  uint32_t position();
  uint32_t size();
  void close();
  operator bool();
  char *name();
#ifdef ESP32
  const char *path();
#endif
  bool isDirectory(void);
  File openNextFile(uint8_t mode = FILE_READ);
  void rewindDirectory(void);
  String readStringUntil(char terminator);
  String readString();
};
#ifdef ESP32
namespace fs {
class FS {
 public:
  File open(const char *path, const char *mode, bool create = false);
  File open(const char *path, int mode = FILE_READ, bool create = false);
  File open(const String &path, const char *mode, bool create = false);
  File open(const String &path, int mode = FILE_READ, bool create = false);
  bool exists(const char *path);
  bool exists(const String &path);
  bool remove(const char *path);
  bool remove(const String &path);
  bool rename(const char *from, const char *to);
  bool rename(const String &from, const String &to);
  bool mkdir(const char *path);
  bool mkdir(const String &path);
  bool rmdir(const char *path);
  bool rmdir(const String &path);
};
}  // namespace fs
using fs::FS;
class SDClass : public fs::FS {
 public:
  bool begin(uint8_t csPin = SS);
  template <typename S> bool begin(uint8_t csPin, S &spi, uint32_t frequency = 4000000, const char *mountpoint = "/sd", uint8_t max_files = 5);
  void end();
  sdcard_type_t cardType();
  uint64_t cardSize();
  uint64_t totalBytes();
  uint64_t usedBytes();
};
#else
class SDClass {
 public:
  bool begin(uint8_t csPin = SS);
  void end();
  File open(const char *filename, uint8_t mode = FILE_READ);
  File open(const String &filename, uint8_t mode = FILE_READ);
  bool exists(const char *filepath);
  bool exists(const String &filepath);
  bool mkdir(const char *filepath);
  bool remove(const char *filepath);
  bool remove(const String &filepath);
  bool rmdir(const char *filepath);
};
#endif
extern SDClass SD;
