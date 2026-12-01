// Grupo B de bibliotecas (um import por biblioteca)
import keypad from './Keypad.js'
import dht, { dhtUnified } from './DHT.js'
import mathExtras from './mathExtras.js'
import pulseSensor from './PulseSensorPlayground.js'

export const LIBS_B = [keypad, dht, dhtUnified, mathExtras, pulseSensor]
