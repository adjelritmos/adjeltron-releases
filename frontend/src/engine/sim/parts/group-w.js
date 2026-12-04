// Grupo W: kit RFID (RC522, cartão, porta-chaves), altifalantes e fechadura elétrica de 12 V.
import ov7670 from './ov7670.js'
import rfid from './rfid.js'
import somFechadura from './somFechadura.js'
import altifalantes from './altifalantes.js'
import microfones from './microfones.js'

export const GROUP_W = [...rfid, ...somFechadura, ...altifalantes, ...microfones, ov7670]
