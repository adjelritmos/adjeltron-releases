// Grupo W: kit RFID, altifalantes, fechadura elétrica e placas ESP32 pequenas (modelos 3D).
import ov7670 from './ov7670.jsx'
import rfidSom from './rfidSom.jsx'
import altifalantes from './altifalantes.jsx'
import microfones from './microfones.jsx'
import esp32Mini from './esp32Mini.jsx'
import esp32cam from './esp32cam.jsx'
import pam8403 from './pam8403.jsx'
import pam8302 from './pam8302.jsx'
import max98357 from './max98357.jsx'

export const UI_W = [ov7670, ...rfidSom, ...altifalantes, ...microfones, ...esp32Mini, ...esp32cam, pam8403, pam8302, max98357]
