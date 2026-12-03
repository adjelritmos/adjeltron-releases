// Kit RFID de 13,56 MHz: leitor MFRC522 (módulo RC522 azul, 60 × 39 mm, SPI), cartão branco e
// porta-chaves azul (MIFARE Classic 1K, UID de 4 bytes). O cartão e o porta-chaves são peças
// soltas com física: durante a simulação agarram-se com o rato na vista 3D e aproximam-se do
// leitor como na mão; o leitor vê-os quando estão a menos de ~4 cm da antena (posição real).
import { rowZ } from '../geometry.js'

// centro da antena (bobina impressa) no referencial do módulo, e o alcance (cm)
export const RFID_ANTENNA = [0.75, 0.1, 0]
export const RFID_RANGE = 4

const READER_PINS = rowZ(['SDA', 'SCK', 'MOSI', 'MISO', 'IRQ', 'GND', 'RST', '3.3V'], -2.75, 0.3, ['in', 'in', 'in', 'out', 'out', 'gnd', 'in', 'pwr']).map((p) => ({
  ...p,
  label: { SDA: 'SDA (SS / CS do SPI)', SCK: 'SCK (relógio do SPI)', MOSI: 'MOSI', MISO: 'MISO', IRQ: 'IRQ (interrupção, opcional)', GND: 'GND', RST: 'RST (reset, ativo LOW)', '3.3V': '3.3V (alimentação — NÃO 5 V)' }[p.id],
}))

const mfrc522 = {
  type: 'mfrc522',
  name: 'Leitor RFID RC522 (MFRC522, 13,56 MHz)',
  short: 'RC522',
  cat: 'input',
  description:
    'Lê e grava cartões e porta-chaves RFID MIFARE (13,56 MHz) a até ~4 cm da antena. Liga por SPI: no Uno SDA → D10, SCK → D13, MOSI → D11, MISO → D12, RST → D9, GND → GND e 3.3V → 3.3V (é um chip de 3,3 V: o pino 3.3V NUNCA vai ao 5V; as entradas aguentam os 5 V dos pinos do Uno). IRQ pode ficar por ligar. Biblioteca MFRC522: SPI.begin(); rfid.PCD_Init(); e no loop() if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) — o código do cartão fica em rfid.uid.uidByte[0..rfid.uid.size-1]. Para ler/gravar a memória: PCD_Authenticate (chave A de fábrica FF FF FF FF FF FF), MIFARE_Read e MIFARE_Write (blocos de 16 bytes). No fim: rfid.PICC_HaltA(); rfid.PCD_StopCrypto1();',
  size: [6.0, 0.9, 3.9],
  pins: READER_PINS,
  lib: {
    header: 'MFRC522.h',
    usage: '#include <SPI.h>\n#include <MFRC522.h>\nMFRC522 rfid(10, 9); // SDA, RST\nvoid setup() { SPI.begin(); rfid.PCD_Init(); }\nvoid loop() {\n  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;\n  for (byte i = 0; i < rfid.uid.size; i++) Serial.print(rfid.uid.uidByte[i], HEX);\n  rfid.PICC_HaltA();\n}',
  },
  view2d: { view: 'top', x: [-3.05, 3.05], z: [-1.98, 1.98] },
}

const tagFields = [{ key: 'uid', label: 'UID (4 bytes em hexadecimal, ex.: E2 91 7D 4A)', type: 'text' }]

const rfidCard = {
  type: 'rfidCard',
  name: 'Cartão RFID MIFARE 1K (13,56 MHz)',
  short: 'Cartão RFID',
  cat: 'input',
  description:
    'Cartão branco ISO (85,6 × 54 mm) com um chip MIFARE Classic 1K e a antena por dentro: não tem pilha — é alimentado pelo campo do leitor RC522 quando está a menos de ~4 cm da antena. Tem um número de série (UID) de 4 bytes, que se muda no painel, e 1 KB de memória em 16 setores de 4 blocos (16 bytes cada); o último bloco de cada setor guarda as chaves (de fábrica FF FF FF FF FF FF). Durante a simulação, agarre-o com o rato na vista 3D e aproxime-o do leitor (ou largue-o em cima dele), como faria com a mão.',
  size: [8.56, 0.08, 5.4],
  mass: 5,
  loose: true,
  pins: [],
  config: { uid: 'E2 91 7D 4A' },
  fields: tagFields,
  view2d: { view: 'top', x: [-4.3, 4.3], z: [-2.7, 2.7] },
}

const rfidTag = {
  type: 'rfidTag',
  name: 'Porta-chaves RFID MIFARE 1K (13,56 MHz)',
  short: 'Porta-chaves RFID',
  cat: 'input',
  description:
    'Porta-chaves de plástico azul com o mesmo chip MIFARE Classic 1K do cartão (UID de 4 bytes e 1 KB de memória), sem pilha. O leitor RC522 lê-o a 1–3 cm (a antena é mais pequena do que a do cartão). Durante a simulação, agarre-o com o rato na vista 3D e aproxime-o do leitor (ou largue-o em cima dele), como faria com a mão.',
  size: [3.2, 0.55, 4.0],
  // disco e a aba da argola (a argola é fina e dobra-se: não segura nada)
  handColliders: true, // não usar os gerados do modelo 3D (scripts/collider-bake.mjs)
  collider: [
    { radius: 1.55, height: 0.505, pos: [0, 0.2525, -0.6] },
    { size: [1.2, 0.5, 1.2], pos: [0, 0.25, 1.5] },
  ],
  mass: 4,
  loose: true,
  pins: [],
  config: { uid: 'A3 5F 1C 0B' },
  fields: tagFields,
  view2d: { view: 'top', x: [-1.6, 1.6], z: [-2.0, 2.0] },
}

export default [mfrc522, rfidCard, rfidTag]
