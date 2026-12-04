// Grupo W: kit RFID, altifalantes, fechadura elétrica e placas ESP32 pequenas (modelos 3D).
import ov7670 from './ov7670.jsx'
import rfidSom from './rfidSom.jsx'
import altifalantes from './altifalantes.jsx'
import microfones from './microfones.jsx'
import esp32Mini from './esp32Mini.jsx'

export const UI_W = [ov7670, ...rfidSom, ...altifalantes, ...microfones, ...esp32Mini]
