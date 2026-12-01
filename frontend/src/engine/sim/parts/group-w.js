// Grupo W: kit RFID (RC522, cartão, porta-chaves), altifalantes e fechadura elétrica de 12 V.
import rfid from './rfid.js'
import somFechadura from './somFechadura.js'
import altifalantes from './altifalantes.js'

export const GROUP_W = [...rfid, ...somFechadura, ...altifalantes]
