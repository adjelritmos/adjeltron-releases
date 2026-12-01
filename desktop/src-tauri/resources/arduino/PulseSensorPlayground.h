#pragma once
#include "Arduino.h"
// PulseSensor Playground (World Famous Electronics) — interface usada pelo simulador
#ifndef USE_ARDUINO_INTERRUPTS
#define USE_ARDUINO_INTERRUPTS true
#endif
#define SERIAL_PLOTTER 1
#define PROCESSING_VISUALIZER 2
class PulseSensorPlayground {
 public:
  PulseSensorPlayground(int numberOfSensors = 1);
  boolean begin();
  void analogInput(int inputPin, int sensorIndex = 0);
  void blinkOnPulse(int blinkPin, int sensorIndex = 0);
  void fadeOnPulse(int fadePin, int sensorIndex = 0);
  void setSerial(Stream &output);
  void setOutputType(byte outputType);
  void setThreshold(int threshold, int sensorIndex = 0);
  boolean sawNewSample();
  boolean sawStartOfBeat(int sensorIndex = 0);
  boolean isInsideBeat(int sensorIndex = 0);
  int getLatestSample(int sensorIndex = 0);
  int getBeatsPerMinute(int sensorIndex = 0);
  int getInterBeatIntervalMs(int sensorIndex = 0);
  int getPulseAmplitude(int sensorIndex = 0);
  unsigned long getLastBeatTime(int sensorIndex = 0);
  void outputSample();
  void outputBeat(int sensorIndex = 0);
  boolean pause();
  boolean resume();
  boolean isPaused();
};
