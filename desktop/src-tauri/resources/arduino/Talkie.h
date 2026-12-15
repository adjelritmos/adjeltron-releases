#pragma once
#include "Arduino.h"

#define ORIGINAL_SAMPLE_RATE 8000
#define SAMPLE_RATE_DEFAULT ORIGINAL_SAMPLE_RATE
#define FIFO_BUFFER_SIZE 24
#define TALKIE_USE_PIN_FLAG 0xFF
#define TALKIE_DO_NOT_USE_PIN_FLAG 0x00

class Talkie {
 public:
  Talkie();
  Talkie(bool aUseNonInvertedOutputPin, bool aUseInvertedOutputPin);
  void beginPWM(uint8_t aPinPWM);
  void say(const uint8_t *aWordDataAddress, unsigned int aSampleRateForPitch = ORIGINAL_SAMPLE_RATE);
  int8_t sayQ(const uint8_t *aWordDataAddress, unsigned int aSampleRateForPitch = ORIGINAL_SAMPLE_RATE);
  void wait();
  void stop();
  void terminate();
  void resetFIFO();
  void initializeHardware();
  void terminateHardware();
  void doNotUseInvertedOutput(bool aDoNotUseInvertedOutput = true);
  void doNotUseNonInvertedOutput(bool aDoNotUseNonInvertedOutput = true);
  void digitalWriteInvertedOutput(uint8_t aValue);
  void digitalWriteNonInvertedOutput(uint8_t aValue);
  uint8_t NonInvertedOutputPin;
  uint8_t InvertedOutputPin;
  uint8_t getNumberOfWords();
  bool isTalking();
  volatile uint8_t free;
};
