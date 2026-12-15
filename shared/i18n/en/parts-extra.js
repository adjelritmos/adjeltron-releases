// Inglês de peças acrescentadas depois dos blocos parts-1/2/3 (ver shared/i18n.js).
import { registerOverlay } from '../../i18n.js'
import { DEFS } from '../../components.js'

const digital = [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]
const pins = {}
for (const d of digital) Object.assign(pins, { [`D${d}.G`]: { label: `GND (D${d} column)` }, [`D${d}.V`]: { label: `5V (D${d} column)` } })
for (let k = 0; k < 8; k++) Object.assign(pins, { [`A${k}.G`]: { label: `GND (A${k} column)` }, [`A${k}.V`]: { label: `5V (A${k} column)` } })
for (const k of [6, 7]) pins[`A${k}.S`] = { label: `A${k} (analog only)` }
Object.assign(pins, {
  TX: { label: 'Serial · TX (D1)' }, RX: { label: 'Serial · RX (D0)' }, 'U.GND': { label: 'Serial · GND' }, 'U.5V': { label: 'Serial · 5V' },
  SCL: { label: 'I2C · SCL (A5)' }, SDA: { label: 'I2C · SDA (A4)' }, 'I.5V': { label: 'I2C · 5V' }, 'I.GND': { label: 'I2C · GND' },
  '3V3.1': { label: '3V3 (AMS1117 regulator)' }, '3V3.2': { label: '3V3 (AMS1117 regulator)' }, '3V3.3': { label: '3V3 (AMS1117 regulator)' },
  'DC+': { label: 'DC jack + (7–12 V)' }, 'DC-': { label: 'DC jack − (GND)' },
})
for (const p of DEFS.nanoShield?.pins || []) if (p.id.startsWith('S.')) pins[p.id] = { label: `Nano socket · ${p.id.slice(2).replace(/\.\d$/, '')}` }


// pinos das placas ESP32 pequenas (esp32Mini.js): os rótulos traduzidos a partir dos portugueses
const PIN_EN = [['(USB / entrada 5 V)', '(USB / 5 V input)'], ['flash — não usar', 'flash — do not use'], ['só entrada', 'input only'], ['LED azul', 'blue LED'], ['não simulado', 'not simulated'], ['entrada 5 V', '5 V input'], ['saída 3,3 V', '3.3 V output'], ['LED de flash', 'flash LED'], ['não usar com a câmara', 'do not use with the camera'], ['XCLK da câmara', 'camera XCLK']]
const miniPins = (type) => {
  const out = {}
  for (const p of DEFS[type]?.pins || []) {
    let l = p.label
    for (const [a, b] of PIN_EN) l = l.replace(a, b)
    if (l !== p.label) out[p.id] = { label: l }
  }
  return out
}
const USB_EN = { label: 'Power', options: { true: 'USB-C (computer)', false: 'External (5V or 3V3)' } }
const SPK_SOLDER = 'It is an 8 Ω coil: connected straight to a pin it would draw ~150 mA (a pin only gives 40 mA and may burn out). Connect it with a 100–220 Ω series resistor (quiet sound) or, for more volume, with a transistor (2N2222/BC547 with 1 kΩ on the base, speaker between 5V and the collector, and a 1N4007 diode in parallel) or with an amplifier (PAM8403, LM386, MAX98357).'
const roundEn = (mm, w, extra) => ({
  name: `8 Ω ${w} W speaker (Ø ${mm} mm)`,
  short: `Speaker Ø${mm}`,
  description: `Round ${mm} mm speaker (8 Ω, ${w} W): plays sounds and notes with tone(pin, frequency) and "hums" at the PWM frequency with analogWrite(). ${extra} ${SPK_SOLDER} The terminal with the red mark is +.`,
  pins: { '+': { label: '+ (terminal with the red mark)' } },
})
const rectEn = (label) => ({
  name: `${label} mm rectangular speaker (8 Ω 1 W, with wires)`,
  short: `Speaker ${label}`,
  description: `Thin ${label} mm rectangular speaker (8 Ω, 1 W), the kind used in toys, doorbells and MP3 players: a plastic case with the diaphragm at the front and two wires (red + and black −) with a 2 mm JST-PH plug. It plays with tone(pin, frequency). ${SPK_SOLDER}`,
  pins: { '+': { label: '+ (red wire)' }, '-': { label: '− (black wire)' } },
})

const CAM_EN =
  'Classic ESP32 (240 MHz, Wi‑Fi + Bluetooth, 4 MB of PSRAM) with the OV2640 camera (up to 1600 × 1200, in JPEG) and a microSD slot. 3.3 V logic: 5 V on a GPIO damages it. Use the camera with esp_camera.h and the AI-Thinker model pins (in MicroPython: import camera), and the card with SD_MMC.h. White flash LED on GPIO4; red LED on GPIO33 (lights on LOW). Few free pins: while the SD card is in use, IO2, IO4 and IO12–IO15 are taken; GPIO0 is the camera clock.'

registerOverlay('parts-extra', () => DEFS, {
  esp32cam: {
    name: 'ESP32-CAM (AI-Thinker, OV2640)',
    short: 'ESP32-CAM',
    description: `${CAM_EN} It has no USB: it connects to the computer through a USB-serial programmer (FTDI) or the ESP32-CAM-MB base; in a project, power it with 5 V on the 5V pin.`,
    pins: miniPins('esp32cam'),
    fields: { usb: { label: 'Power', options: { true: 'USB-serial programmer (5 V)', false: 'External (5V pin)' } } },
  },
  esp32camMB: {
    name: 'ESP32-CAM with USB base (ESP32-CAM-MB)',
    short: 'ESP32-CAM-MB',
    description: `The ESP32-CAM plugged into the ESP32-CAM-MB programming base (CH340, micro-USB, IO0 and RST buttons): connects to the computer with just a USB cable. ${CAM_EN}`,
    pins: miniPins('esp32camMB'),
    fields: { usb: { label: 'Power', options: { true: 'USB (computer)', false: 'External (5V pin)' } } },
  },
  nanoShield: {
    name: 'Arduino Nano expansion board (I/O shield)',
    short: 'Nano shield',
    description:
      'Expansion board with a socket for the Arduino Nano: drag the Nano onto the socket and the pins connect by themselves. G/V/S headers (GND, 5 V, signal) for D2–D13 and A0–A7 — servos and sensors plug in directly —, serial header (TX RX GND 5V), I2C (SCL SDA 5V GND), 3V3 and GND pins. 7–12 V DC jack with a power switch: the 5 V regulator powers the V rails and the Nano (the AMS1117 gives 3.3 V). Without a supply on the jack, the rails get the Nano’s own 5 V (USB, ~500 mA max).',
    fields: { on: { label: 'Power switch', options: { true: 'On', false: 'Off' } }, sinal: { label: 'Signal row color (S)', options: { azul: 'Blue', amarelo: 'Yellow (Keyestudio)' } } },
    interactive: { label: 'Power_Switch' },
    mounts: { socket: { label: 'Arduino Nano socket' } },
    pins,
  },
  nanoKeyestudio: {
    name: 'Keyestudio Nano CH340',
    short: 'Keyestudio Nano',
    description:
      'Keyestudio Arduino Nano compatible: ATmega328P at 16 MHz with the same 30 pins as the Nano (D0–D13, A0–A7, PWM on 3, 5, 6, 9, 10, 11), CH340 USB-serial converter (your computer may need the CH340 driver) and mini-USB. Fits the breadboard or the Nano expansion board socket. Powered by USB, 5V or VIN (7–12 V). L LED on pin 13.',
    fields: { usb: { label: 'Power', options: { true: 'USB (computer)', false: 'External (VIN or 5V)' } } },
  },
  aaBox4: {
    name: '4×AA battery case, 2 layers (6 V)',
    short: '4×AA 2×2',
    description:
      'Black case for four AA batteries stacked 2 × 2 (two on top, two below), wired in series: ~6 V, ~0.4 Ω total internal resistance, with red (+) and black (−) leads. More compact than the flat holder. Good for small motors and servos (6 V is the SG90/MG90S maximum). With alkaline cells, the Arduino needs the VIN of a board with a regulator (7–12 V); with rechargeable NiMH cells (4 × 1.2 V ≈ 4.8–5.5 V, as in the Otto DIY) it goes straight to 5V. Always connect − to the common GND.',
    fields: { charge: { label: 'Charge' }, pilhas: { label: 'Batteries', options: { alcalinas: 'Alkaline (1.5 V: ~6 V)', nimh: 'Rechargeable NiMH (1.2 V: ~4.8–5.5 V)' } } },
    pins: { '+': { label: '+ (red)' }, '-': { label: '− (black)' } },
  },
  ov7670: {
    name: 'OV7670 camera (18 pins)',
    short: 'OV7670',
    description:
      'Real camera that you wire to an ESP32 DevKit. Power: 3V3 → 3V3 and GND → GND (5 V damages it); RESET → 3V3 and PWDN → GND. Wiring that works: SIOD → 21, SIOC → 22, VSYNC → 34, HREF → 35, XCLK → 32, PCLK → 33, D0 → 25, D1 → 26, D2 → 27, D3 → 14, D4 → 13, D5 → 18, D6 → 19, D7 → 23. Put the same numbers in camera_config_t (pin_d0…pin_d7, pin_xclk…) and use esp_camera.h. This camera has no JPEG: use PIXFORMAT_GRAYSCALE or PIXFORMAT_RGB565, up to FRAMESIZE_QVGA. A wrong wire = camera not found, no image or a corrupted image. The Arduino Uno has little memory for this, and the simulator does not support it with this camera.',
    pins: {
      '3V3': { label: '3V3 (power — NOT 5 V)' }, SIOC: { label: 'SIOC (SCL, control clock)' }, SIOD: { label: 'SIOD (SDA, control data)' }, VSYNC: { label: 'VSYNC (frame start)' },
      HREF: { label: 'HREF (valid line)' }, PCLK: { label: 'PCLK (pixel clock)' }, XCLK: { label: 'XCLK (clock from the board)' }, RESET: { label: 'RESET (connect to 3V3)' }, PWDN: { label: 'PWDN (connect to GND)' },
    },
  },
  mfrc522: {
    name: 'RC522 RFID reader (MFRC522, 13.56 MHz)',
    short: 'RC522',
    description:
      'Reads and writes MIFARE RFID cards and key fobs (13.56 MHz) up to ~4 cm from the antenna. It uses SPI: on the Uno SDA → D10, SCK → D13, MOSI → D11, MISO → D12, RST → D9, GND → GND and 3.3V → 3.3V (it is a 3.3 V chip: the 3.3V pin NEVER goes to 5V; the inputs tolerate the 5 V of the Uno pins). IRQ can stay unconnected. MFRC522 library: SPI.begin(); rfid.PCD_Init(); and in loop() if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) — the card code is in rfid.uid.uidByte[0..rfid.uid.size-1]. To read/write the memory: PCD_Authenticate (factory key A FF FF FF FF FF FF), MIFARE_Read and MIFARE_Write (16-byte blocks). At the end: rfid.PICC_HaltA(); rfid.PCD_StopCrypto1();',
    pins: { SDA: { label: 'SDA (SPI SS / CS)' }, SCK: { label: 'SCK (SPI clock)' }, IRQ: { label: 'IRQ (interrupt, optional)' }, RST: { label: 'RST (reset, active LOW)' }, '3.3V': { label: '3.3V (power — NOT 5 V)' } },
  },
  rfidCard: {
    name: 'MIFARE 1K RFID card (13.56 MHz)',
    short: 'RFID card',
    description:
      'White ISO card (85.6 × 54 mm) with a MIFARE Classic 1K chip and the antenna inside: it has no battery — it is powered by the field of the RC522 reader when it is less than ~4 cm from the antenna. It has a 4-byte serial number (UID), which you can change in the panel, and 1 KB of memory in 16 sectors of 4 blocks (16 bytes each); the last block of each sector holds the keys (factory FF FF FF FF FF FF). During the simulation, grab it with the mouse in the 3D view and bring it close to the reader (or drop it on it), as you would by hand.',
    fields: { uid: { label: 'UID (4 hex bytes, e.g. E2 91 7D 4A)' } },
  },
  rfidTag: {
    name: 'MIFARE 1K RFID key fob (13.56 MHz)',
    short: 'RFID key fob',
    description:
      'Blue plastic key fob with the same MIFARE Classic 1K chip as the card (4-byte UID and 1 KB of memory), with no battery. The RC522 reads it at 1–3 cm (its antenna is smaller than the card\'s). During the simulation, grab it with the mouse in the 3D view and bring it close to the reader (or drop it on it), as you would by hand.',
    fields: { uid: { label: 'UID (4 hex bytes, e.g. A3 5F 1C 0B)' } },
  },
  speaker: {
    name: '8 Ω 0.5 W speaker (Ø 40 mm)',
    short: 'Speaker',
    description:
      'Plays sounds and notes with tone(pin, frequency) — louder and deeper than the passive buzzer — and "hums" at the PWM frequency with analogWrite(). It is an 8 Ω coil: connected straight to a pin it would draw ~150 mA (a pin only gives 40 mA and may burn out). Connect it with a 100–220 Ω series resistor (quiet sound) or, for more volume, with a transistor (2N2222/BC547 with 1 kΩ on the base, speaker between 5V and the collector, and a 1N4007 diode in parallel) or with an amplifier (PAM8403, LM386). The terminal with the red mark is +.',
    pins: { '+': { label: '+ (terminal with the red mark)' } },
  },
  fechaduraEletrica: {
    name: '12 V electric lock (drawer/cabinet, brass bolt)',
    short: '12 V lock',
    description:
      'Solenoid lock for cabinet doors, lockers and drawers: without current the brass bolt (with a slanted face, so it latches by itself when you push the door) sticks out and locks into the L strike plate; with 12 V on the wires (red + and black −) the coil pulls it in and the door opens. It draws ~0.5 A: NEVER connect it to an Arduino pin — use a relay module or a MOSFET (IRLZ44N / IRF520 with the pin on the gate) and a 12 V supply (with GND shared with the Arduino), and a 1N4007 diode in parallel with the coil (cathode to +). It is intermittent duty: open it only for a few seconds (at most ~10 s in a row) or it heats up.',
    pins: { '+': { label: '+ (red wire, 12 V)' }, '-': { label: '− (black wire)' } },
  },
  chapaFechadura: {
    name: 'Strike plate (for the electric lock)',
    short: 'Strike plate',
    description: 'Stainless steel angle bracket with the square window the electric lock bolt goes into: it is screwed to the door (or the frame), facing the bolt. Without current the bolt enters the window and the door stays locked.',
  },
  esp32c3Mini: {
    name: 'ESP32-C3 SuperMini',
    short: 'ESP32-C3 Mini',
    description:
      'Tiny board (22.5 × 18 mm) with the ESP32-C3 (RISC-V at 160 MHz, Wi‑Fi and Bluetooth LE — no classic Bluetooth and no DAC) and native USB-C. 3.3 V logic: 5 V on a GPIO damages it. Use the GPIO numbers in the code: 12-bit ADC on GPIO0–4 (A0–A4), PWM on any output, I2C on GPIO8 (SDA) and GPIO9 (SCL), Serial over USB. Blue LED on GPIO8, which lights when LOW (LED_BUILTIN = 8). BOOT is GPIO9 (held at power-up it enters download mode).',
    pins: { ...miniPins('esp32c3Mini'), GPIO8: { label: 'IO8 (SDA · blue LED)' } },
    fields: { usb: USB_EN },
  },
  esp32D1Mini: {
    name: 'D1 Mini ESP32 (ESP-WROOM-32)',
    short: 'D1 Mini ESP32',
    description:
      'The classic ESP32 (ESP-WROOM-32, 240 MHz, Wi‑Fi + Bluetooth) in the WEMOS D1 mini form factor: the two inner columns sit where the D1 mini ones are (it takes its shields) and the outer ones add more GPIO. 3.3 V logic — 5 V on a GPIO damages it. In the code use the GPIO numbers (or D0–D8 as on the D1 mini: D1 = IO22/SCL, D2 = IO21/SDA, D4 = IO16…). Blue LED on GPIO2. IO34, 35, 36 and 39 are input-only; IO6–IO11 are wired to the flash memory (do not use them).',
    pins: miniPins('esp32D1Mini'),
    fields: { usb: { label: 'Power', options: { true: 'USB (computer)', false: 'External (5V or 3V3)' } } },
  },
  xiaoEsp32c3: {
    name: 'Seeed Studio XIAO ESP32C3',
    short: 'XIAO ESP32C3',
    description:
      'XIAO board (21 × 17.8 mm, castellated pins) with the ESP32-C3 (RISC-V at 160 MHz, Wi‑Fi and Bluetooth LE, no DAC) and an external antenna on the U.FL connector. 3.3 V logic. In the code use D0–D10 or the GPIO numbers (D0 = IO2, D4 = IO6/SDA, D5 = IO7/SCL, D6 = IO21/TX, D7 = IO20/RX). 12-bit ADC on D0–D2 (A0–A2; D3 is on ADC2, unreliable). It has no user LED (the red one is the battery charge LED): connect an LED to a pin. BOOT is GPIO9 (D9).',
    pins: miniPins('xiaoEsp32c3'),
    fields: { usb: USB_EN },
  },
  xiaoEsp32s3: {
    name: 'Seeed Studio XIAO ESP32S3',
    short: 'XIAO ESP32S3',
    description:
      'XIAO board (21 × 17.8 mm, castellated pins) with the ESP32-S3 (2 cores at 240 MHz, Wi‑Fi and Bluetooth LE, 8 MB PSRAM, native USB, no DAC) and an external antenna on the U.FL connector. 3.3 V logic. In the code use D0–D10 or the GPIO numbers (D0 = IO1, D4 = IO5/SDA, D5 = IO6/SCL, D6 = IO43/TX, D7 = IO44/RX). 12-bit ADC on D0–D5 and D8–D10. Orange user LED on GPIO21, which lights when LOW (LED_BUILTIN = 21). BOOT is GPIO0.',
    pins: miniPins('xiaoEsp32s3'),
    fields: { usb: USB_EN },
  },
  speaker28: roundEn(28, 0.5, 'It is small (fits in boxes and toys) and sounds higher and quieter than the bigger ones.'),
  speaker50: roundEn(50, 0.5, 'More bass and more volume than the 40 mm one.'),
  speaker57: roundEn(57, 1, 'It handles 1 W: with an amplifier (PAM8403, LM386) it is one of the loudest for robots and doorbells.'),
  speaker2030: rectEn('20 × 30'),
  speaker4028: rectEn('40 × 28'),
  speaker3w: {
    name: '8 Ω 3 W enclosed speaker (with wires)',
    short: '3 W speaker',
    description:
      '3 W, 8 Ω speaker inside a closed black ABS enclosure (70 × 31 × 17 mm) with a grille and mounting ears: the enclosure gives much more bass and volume than a bare speaker. It is meant for an amplifier — PAM8403 (2 × 3 W at 5 V), MAX98357 (I2S, 3 W) or LM386 — not straight on a pin (it would draw ~150 mA; a pin only gives 40 mA). Red (+) and black (−) wires with a 2 mm JST-PH plug. In the simulation it plays with tone(pin, frequency) through a transistor or the amplifier.',
    pins: { '+': { label: '+ (red wire)' }, '-': { label: '− (black wire)' } },
  },
  chassisPcbLinha: {
    name: 'PCB line-follower chassis (T shape, N20)',
    short: 'PCB line chassis',
    description:
      'Lightweight chassis made from the circuit board itself (1.6 mm FR-4, T shape with rounded corners), like competition line followers. On the rear crossbar attach an N20 micro motor to each "left/right motor" point (on top, lying along the rear edge, shaft outward) and a 43 mm wheel on the shaft: the wheels sit outside the board, which ends up ~1.3 cm above the floor. Under the tip of the stem goes the 8-sensor IR bar ("sensor bar" point) and, before it, the small ball caster ("caster" point). On top fit the small LiPo battery (over the windows), the motor driver and the Arduino Nano along the stem. It has free physics (falls, collides and is pushed by the wheels). The solder-mask color is changed in the panel (Material → Color).',
    mounts: {
      top: { label: 'on top' },
      bottom: { label: 'underneath' },
      motorL: { label: 'left motor (N20, on top)' },
      motorR: { label: 'right motor (N20, on top)' },
      rodizio: { label: 'caster (small ball, underneath)' },
      sensores: { label: 'sensor bar (under the tip)' },
    },
  },
  lineTracker8: {
    name: '8-sensor line bar (IR)',
    short: 'Line 8',
    description:
      'Black bar with 8 IR reflection sensors (9.5 mm pitch, each with its own comparator and a red LED that lights over the line), for fast line followers. GND → GND, VCC → 5V and S1–S8 (S1 = leftmost) → digital pins: each output goes HIGH over the black line. With 8 sensors the error is the average position of the ones that see the line (−3.5 … +3.5), so the robot knows how far it drifted. Mount it under the tip of the chassis, 5–10 mm above the floor (on the T-shaped PCB chassis: "sensor bar" point). In the simulation, mounted on a robot, each sensor reads the track below it; loose on the bench, the line position (cm, 0 = center) is set in the "Controls" panel (1.8 cm black tape).',
    pins: {
      S1: { label: 'S1 (sensor 1, left)' },
      S8: { label: 'S8 (sensor 8, right)' },
    },
    fields: { invert: { label: 'Output', options: { false: 'HIGH over black', true: 'LOW over black (inverted modules)' } } },
    interactive: { label: 'Line position' },
  },
  lipo2sMini: {
    name: '2S LiPo battery 500 mAh (7.4 V, small)',
    short: '2S LiPo 500',
    description:
      '2 lithium-polymer cells in series in a small pack (56 × 30 × 14 mm, ~30 g): 7.4 V nominal, 8.4 V full, ~6.6 V empty, 500 mAh and ~80 mΩ internal resistance. It is the battery of light robots (line followers, mini-sumo): connect + to the motor driver VM and to the Arduino VIN (its regulator gives the 5 V), − to GND. 2-way JST plug (+ red, − black). Never discharge it below 3.3 V per cell.',
    pins: { '+': { label: '+ (JST plug, red)' }, '-': { label: '− (JST plug, black)' } },
    fields: { charge: { label: 'Charge' }, color: { label: 'Sleeve color' } },
  },
  multimetro: {
    name: 'Digital multimeter',
    short: 'Multimeter',
    description:
      'Digital bench multimeter with test leads: DC and AC voltage, resistance (with a continuity beep below 30 Ω), diode test and DC current (mA up to 400 mA, A up to 10 A). Choose the function on the selector (click the left or right half of the knob during the simulation, or use the "Controls" panel). Connect wires to the jacks: they are the test leads (black in COM, red in VΩ, mA or 10A). Voltage and resistance: red in VΩ, connect IN PARALLEL (measure resistance with the circuit unpowered). Current: red in mA or 10A and connect IN SERIES, breaking the circuit — never across the terminals of a source: it blows the fuse. As in a real meter, the current jacks are always connected to COM, whatever function is selected.',
    pins: {
      '10A': { label: '10A (red: current up to 10 A)' },
      mA: { label: 'mA (red: current up to 400 mA)' },
      COM: { label: 'COM (black lead)' },
      V: { label: 'VΩ (red: voltage, resistance, diodes)' },
    },
    fields: { mode: { label: 'Function', options: { off: 'Off (OFF)', vac: 'AC voltage (V~)', vdc: 'DC voltage (V⎓)', ohm: 'Resistance / continuity (Ω)', diode: 'Diode test (→|)', madc: 'DC current up to 400 mA (mA)', adc: 'DC current up to 10 A (A)' } } },
    interactive: { items: { mode: { label: 'Function' }, hold: { label: 'HOLD', options: { 0: 'Off', 1: 'On' } }, light: { label: 'Backlight', options: { 0: 'Off', 1: 'On' } } } },
  },
  lipoBolsa: {
    name: '1S pouch LiPo battery (3.7 V, custom size)',
    short: '1S LiPo',
    description:
      'Lithium-polymer pouch cell (the "103450 3.7 V 2000 mAh" of projects and toys), with a protection board (PCM) under the yellow tape and a 2-way JST-PH plug (+ red, − black). Choose the thickness, width and length in mm: the printed code, the capacity (~118 mAh/cm³), the mass and the internal resistance follow the size. 4.2 V full, 3.7 V nominal, ~3.0 V empty. The protection switches the output off above ~1.5 C or below 2.9 V. It drives a 3 V 130 motor directly or, through a 5 V boost converter, an Arduino/ESP32.',
    pins: { '+': { label: '+ (JST plug, red)' }, '-': { label: '− (JST plug, black)' } },
    fields: { t: { label: 'Thickness' }, w: { label: 'Width' }, l: { label: 'Length' }, charge: { label: 'Charge' }, color: { label: 'Tape color' } },
  },
  pam8302: {
    name: 'PAM8302 mono audio amplifier (3 W, 2–5.5 V)',
    short: 'PAM8302',
    description:
      'Small board with the PAM8302 chip: a class-D mono amplifier (up to 3 W into a 4 Ω speaker at 5 V, 14 dB = ×5 gain) to make a 4–8 Ω speaker play loud from an Arduino/ESP32 pin or a DAC. Wiring: VIN to 3–5 V (the board 5V or 3V3) and GND to GND, SIGNAL to the pin that calls tone() (preferably through a 10 kΩ resistor or a potentiometer, which acts as volume). The speaker goes between VO+ and VO− (or on the "4–8 Ω Load" terminal). The outputs are bridged: NEVER connect VO− to GND (it is a short that shuts down or burns the chip). For stereo use the PAM8403.',
    pins: {
      'VO-': { label: 'VO− (output −, speaker)' },
      'VO+': { label: 'VO+ (output +, speaker)' },
      SIGNAL: { label: 'SIGNAL (audio input)' },
      VIN: { label: 'VIN (2–5.5 V supply)' },
      GND: { label: 'GND (supply and signal ground)' },
    },
  },
  max98357: {
    name: 'MAX98357A I2S amplifier (3 W, class D)',
    short: 'MAX98357A',
    description:
      'A 3 W mono amplifier with a digital I2S input: the ESP32 (or the Pico) sends the audio samples over 3 wires and the MAX98357A converts and amplifies them — no DAC or filters needed. Wiring: Vin to 5 V (or 3.3 V, with less power) and GND to GND; BCLK, LRC (WS) and DIN to the I2S pins (in ESP_I2S.h: i2s.setPins(BCLK, LRC, DOUT) — the amplifier DIN goes to the board DOUT). The 4–8 Ω speaker goes on the terminal (+ and −); the outputs are bridged, never connect − to GND. SD left floating plays the average of both channels (L+R)/2, tied to Vin only the left one, tied to GND shuts it down. GAIN floating = 9 dB; to GND 12 dB, to Vin 6 dB, through 100 kΩ to GND 15 dB or to Vin 3 dB. For stereo use two boards: one with SD to Vin (left) and the other with 680 kΩ from SD to Vin (right).',
    pins: {
      LRC: { label: 'LRC (I2S word clock / WS)' },
      BCLK: { label: 'BCLK (I2S bit clock)' },
      DIN: { label: 'DIN (I2S audio data — connect to the board DOUT)' },
      GAIN: { label: 'GAIN (gain: floating 9 dB, GND 12 dB, Vin 6 dB)' },
      SD: { label: 'SD (shutdown / channel: GND = off, floating = (L+R)/2, Vin = left)' },
      GND: { label: 'GND' },
      VIN: { label: 'Vin (2.5–5.5 V supply)' },
      'SPK-': { label: 'Speaker − (bridged output)' },
      'SPK+': { label: 'Speaker + (bridged output)' },
    },
  },
  pam8403: {
    name: 'PAM8403 audio amplifier (2 × 3 W, 5 V)',
    short: 'PAM8403',
    description:
      'Mini board with the PAM8403 chip: a class-D stereo amplifier (2 × 3 W at 5 V, 24 dB gain) to make 4–8 Ω speakers play loud from an Arduino/ESP32 pin or a DAC. Wiring: 5V (+) and GND (−) to a 5 V supply (USB is enough for moderate volume; the PAM8403 takes at most 5.5 V), L and/or R to the pin that calls tone() (preferably through a 10 kΩ resistor or a potentiometer, which acts as volume) and ⊥ to the board GND. Left speaker between L+ and L−, right speaker between R+ and R−. The outputs are bridged: NEVER connect L− or R− to GND (it is a short that shuts down or burns the chip) and do not join the two channels.',
    pins: {
      'L-': { label: 'L− (left output −)' },
      'L+': { label: 'L+ (left output +)' },
      'R+': { label: 'R+ (right output +)' },
      'R-': { label: 'R− (right output −)' },
      L: { label: 'L (left input)' },
      G: { label: '⊥ (input ground)' },
      R: { label: 'R (right input)' },
      '5V': { label: '5V + (supply)' },
      GND: { label: '− GND (supply)' },
    },
  },
  speakerModule: {
    name: 'Speaker module (with transistor, 3 pins)',
    short: 'Speaker module',
    description:
      'Board with a Ø 20 mm speaker that already has the transistor (S8050) and the base resistor: it connects straight to the Arduino — SIG to a digital (or PWM) pin, VCC to 5V (or 3.3 V, quieter) and GND to GND. It plays notes with tone(pin, frequency) and stops with noTone(pin). The speaker current comes from VCC, not from the pin, so the board is safe.',
  },
  brushlessMotor: {
    name: 'Brushless motor 2205 (no propeller)',
    short: 'Brushless 2205',
    description:
      'Ø 28 mm brushless motor (2205/2207 stator), ~30 g, with the M5 threaded shaft free. It connects ONLY to an ESC (phases A, B, C), never to the Arduino. On its own, unloaded, it spins at KV × voltage (2300 KV × 11.1 V ≈ 25,000 rpm) and draws only ~1 A. Drag a drone propeller (2 or 3 blades) onto the shaft: the air brakes the motor, the current rises a lot (up to ~25 A with the 5" 3-blade one on 3S) and thrust appears. A propeller that is too big draws too much current from the ESC. Use it like this, without a propeller, to test drone code — that is the safety rule in real life. Swapping two of the three wires reverses it.',
    fields: { fios: { label: 'Wire exit', options: { auto: 'Automatic', lado: 'Sideways', tras: 'Behind the base' } } },
    pins: { A: { label: 'A (phase)' }, B: { label: 'B (phase)' }, C: { label: 'C (phase)' } },
    mounts: { shaft: { label: 'M5 shaft (propeller)' } },
  },
  electretMic: {
    name: 'Electret microphone (capsule)',
    short: 'Microphone',
    description:
      '9.7 mm microphone capsule (CMA-4544PF-W type), the component inside the sound modules. It gives no voltage by itself: a transistor inside draws ~0.25 mA, which sound changes slightly. Wiring: + to a 2.2 kΩ resistor going to 5V, and − (the terminal tied to the metal case) to GND. + sits at ~4.45 V with the sound on top: only ~6 mV for a loud sound (94 dB = 1 pascal). That is too little for analogRead() (1 step = 4.9 mV): remove the constant part with a capacitor and amplify it (LM358, MAX4466) before reading.',
    pins: { '+': { label: '+ (output, with resistor to VCC)' }, '-': { label: '− (case, GND)' } },
    interactive: { label: 'Sound level' },
  },
  max4466: {
    name: 'MAX4466 microphone (adjustable-gain amplifier)',
    short: 'MAX4466',
    description:
      'Electret microphone with a low-noise amplifier. VCC at 2.4–5 V (3.3 V is best, less noise), GND to GND, OUT to an analog input. In silence OUT sits at half of VCC; sound makes the voltage go up and down around it. Gain from 25 to 125 times on the trimpot at the back. To measure volume read many samples for ~50 ms and compute max − min. With very loud sounds the wave clips at 0 V and VCC.',
    fields: { gain: { label: 'Gain (trimpot)' } },
    interactive: { label: 'Sound level' },
  },
  max9814: {
    name: 'MAX9814 microphone (automatic gain)',
    short: 'MAX9814',
    description:
      'Electret microphone with automatic gain control (AGC): it amplifies quiet sounds a lot and lowers the gain on loud ones, so a distant voice and a near one come out almost the same — good for detecting sounds, bad for measuring volume. VDD 2.7–5.5 V, GND to GND, OUT to an analog input: the wave moves around 1.25 V (not half of VDD) with at most 2 V peak to peak. GAIN sets the maximum gain: floating 60 dB (1000 ×), to GND 50 dB, to VDD 40 dB. AR changes how fast the AGC is and may be left floating.',
    interactive: { label: 'Sound level' },
  },
  soundSensorFC04: {
    name: 'FC-04 sound sensor (digital only)',
    short: 'FC-04',
    description:
      '3-pin module with a microphone and an LM393 comparator: OUT is HIGH in silence and goes LOW (green LED on) while the sound exceeds the trimpot threshold — the opposite of the KY-038. VCC 3.3–5 V, GND to GND, OUT to a digital pin. Good for claps and sound switches; it does not measure volume. The pulses are short (the wave goes up and down): read very fast or use a FALLING interrupt.',
    fields: { db: { label: 'Threshold (trimpot)' } },
    interactive: { label: 'Sound level' },
  },
  inmp441: {
    name: 'INMP441 digital microphone (I2S)',
    short: 'INMP441',
    description:
      'MEMS microphone with I2S digital output, for real audio recording with the ESP32. VDD to 3.3 V (NEVER 5 V), GND to GND, SCK (clock), WS (channel) and SD (data) to three GPIOs; L/R to GND = left channel, to VDD = right (do not leave it floating). In the program use ESP_I2S.h: I2S.setPins(SCK, WS, -1, SD); I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO); int32_t s = I2S.read() >> 8 gives the 24-bit sample. A 94 dB sound gives −26 dBFS (5 % of full scale); it saturates at 120 dB.',
    interactive: { label: 'Sound level' },
  },
  rolamento: {
    name: 'Ball bearing',
    short: 'Bearing',
    description:
      'Loose ball bearing in several sizes (bore × outer diameter × width). Attach it to a plate or block: the outer ring stays fixed and the inner one spins with almost no friction. Attach a shaft, wheel or gear to the "inner ring": it spins freely, or is driven by a gear or belt. The 624 has a 4 mm bore, matching the 4 mm steel shaft. For a long shaft put one aligned bearing at each end, and attach the shaft to only one of them.',
    fields: { modelo: { label: 'Size' }, vedante: { label: 'Shield', options: { metal: 'Metal (ZZ)', borracha: 'Rubber (2RS)', aberto: 'Open (balls visible)' } } },
    mounts: { inner: { label: 'inner ring (spins freely)' } },
  },
})
