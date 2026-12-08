#pragma once
#include "Arduino.h"
// DHT sensor library for ESPx (beegee-tokyo) — interface usada pelo simulador
struct TempAndHumidity {
  float temperature;
  float humidity;
};
enum Perception {
  Perception_Dry = 0,
  Perception_VeryComfy = 1,
  Perception_Comfy = 2,
  Perception_Ok = 3,
  Perception_UnComfy = 4,
  Perception_QuiteUnComfy = 5,
  Perception_VeryUnComfy = 6,
  Perception_SevereUncomfy = 7
};
class DHTesp {
 public:
  typedef enum { AUTO_DETECT, DHT11, DHT22, AM2302, RHT03 } DHT_MODEL_t;
  typedef enum { ERROR_NONE = 0, ERROR_TIMEOUT, ERROR_CHECKSUM } DHT_ERROR_t;
  TempAndHumidity values;
  void setup(uint8_t pin, DHT_MODEL_t model = AUTO_DETECT);
  void resetTimer();
  float getTemperature();
  float getHumidity();
  TempAndHumidity getTempAndHumidity();
  DHT_ERROR_t getStatus();
  const char* getStatusString();
  DHT_MODEL_t getModel();
  uint8_t getPin();
  int getMinimumSamplingPeriod();
  int8_t getNumberOfDecimalsTemperature();
  int8_t getLowerBoundTemperature();
  int8_t getUpperBoundTemperature();
  int8_t getNumberOfDecimalsHumidity();
  int8_t getLowerBoundHumidity();
  int8_t getUpperBoundHumidity();
  static float toFahrenheit(float fromCelcius);
  static float toCelsius(float fromFahrenheit);
  float computeHeatIndex(float temperature, float percentHumidity, bool isFahrenheit = false);
  float computeDewPoint(float temperature, float percentHumidity, bool isFahrenheit = false);
  byte computePerception(float temperature, float percentHumidity, bool isFahrenheit = false);
  float computeAbsoluteHumidity(float temperature, float percentHumidity, bool isFahrenheit = false);
};
