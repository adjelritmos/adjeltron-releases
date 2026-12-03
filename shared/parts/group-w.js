// Grupo W: kit RFID (leitor RC522, cartão e porta-chaves), altifalantes (8 Ω de Ø 40 mm e os
// outros formatos), fechadura elétrica de 12 V com a chapa do trinco, e as placas ESP32 pequenas.
import rfid from './rfid.js'
import somFechadura from './somFechadura.js'
import altifalantes from './altifalantes.js'
import microfones from './microfones.js'
import esp32Mini from './esp32Mini.js'

export const GROUP_W = [...rfid, ...somFechadura, ...altifalantes, ...microfones, ...esp32Mini]
