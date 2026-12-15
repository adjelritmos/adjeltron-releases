// Grupo W: kit RFID (leitor RC522, cartão e porta-chaves), altifalantes (8 Ω de Ø 40 mm e os
// outros formatos), fechadura elétrica de 12 V com a chapa do trinco, as placas ESP32 pequenas e a ESP32-CAM.
import rfid from './rfid.js'
import somFechadura from './somFechadura.js'
import altifalantes from './altifalantes.js'
import microfones from './microfones.js'
import ov7670 from './ov7670.js'
import esp32Mini from './esp32Mini.js'
import esp32cam from './esp32cam.js'
import pam8403 from './pam8403.js'
import pam8302 from './pam8302.js'
import max98357 from './max98357.js'

export const GROUP_W = [...rfid, ...somFechadura, ...altifalantes, ...microfones, ov7670, ...esp32Mini, ...esp32cam, pam8403, pam8302, max98357]
