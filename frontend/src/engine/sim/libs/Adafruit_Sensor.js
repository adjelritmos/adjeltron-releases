// Adafruit_Sensor.h (Unified Sensor): só o tipo sensors_event_t e as constantes.
const vec = () => ({ x: 0, y: 0, z: 0, roll: 0, pitch: 0, heading: 0, v: [0, 0, 0] })

export class SensorsEvent {
  constructor() {
    Object.assign(this, { version: 0, sensor_id: 0, type: 0, timestamp: 0, temperature: 0, distance: 0, light: 0, pressure: 0, relative_humidity: 0, current: 0, voltage: 0 })
    this.acceleration = vec()
    this.gyro = vec()
    this.magnetic = vec()
    this.orientation = vec()
  }
}

export class SensorInfo {
  constructor() {
    Object.assign(this, { name: '', version: 0, sensor_id: 0, type: 0, max_value: 0, min_value: 0, resolution: 0, min_delay: 0 })
  }
}

export default {
  header: 'Adafruit_Sensor.h',
  globals: {
    SENSORS_GRAVITY_EARTH: 9.80665,
    SENSORS_GRAVITY_STANDARD: 9.80665,
    SENSORS_DPS_TO_RADS: 0.017453293,
    SENSORS_RADS_TO_DPS: 57.29577793,
    SENSOR_TYPE_ACCELEROMETER: 1, SENSOR_TYPE_MAGNETIC_FIELD: 2, SENSOR_TYPE_ORIENTATION: 3, SENSOR_TYPE_GYROSCOPE: 4, SENSOR_TYPE_LIGHT: 5, SENSOR_TYPE_PRESSURE: 6,
    SENSOR_TYPE_PROXIMITY: 8, SENSOR_TYPE_GRAVITY: 9, SENSOR_TYPE_LINEAR_ACCELERATION: 10, SENSOR_TYPE_ROTATION_VECTOR: 11, SENSOR_TYPE_RELATIVE_HUMIDITY: 12,
    SENSOR_TYPE_AMBIENT_TEMPERATURE: 13, SENSOR_TYPE_VOLTAGE: 15, SENSOR_TYPE_CURRENT: 16, SENSOR_TYPE_COLOR: 17,
  },
  // sensor_t: descrição do sensor (getSensor(&s): nome, limites, resolução, intervalo mínimo em µs)
  classes: { sensors_event_t: () => SensorsEvent, sensor_t: () => SensorInfo },
}
