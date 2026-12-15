// MicroPython no editor: autocompletar dos módulos do firmware (machine, time, rp2…), deteção de um
// programa colado e o programa inicial. O realce, a indentação e os nomes do próprio programa vêm
// do @codemirror/lang-python.
import { python, pythonLanguage } from '@codemirror/lang-python'
import { indentUnit } from '@codemirror/language'
import { m as L } from '../../../../shared/i18n.js' // L(pt, en): textos no idioma da interface
import { detectLang as detectFoguOrCpp } from '../fogu/editor.js'

// ---------------------------------------------------------------- autocompletar
const fn = (label, detail, info, apply) => ({ label, type: 'function', detail, info, apply: apply ?? `${label}()` })
const cls = (label, detail, info, apply) => ({ label, type: 'class', detail, info, apply: apply ?? `${label}()` })
const val = (label, info) => ({ label, type: 'constant', info })

const MODULES = () => ({
  machine: [
    cls('Pin', '(15, Pin.OUT)', L('Pino digital: Pin(15, Pin.OUT), Pin(14, Pin.IN, Pin.PULL_UP); Pin("LED") é o LED da placa.', 'Digital pin: Pin(15, Pin.OUT), Pin(14, Pin.IN, Pin.PULL_UP); Pin("LED") is the onboard LED.')),
    cls('PWM', '(Pin(15))', L('PWM por hardware: .freq(hz), .duty_u16(0..65535), .duty_ns(ns).', 'Hardware PWM: .freq(hz), .duty_u16(0..65535), .duty_ns(ns).'), 'PWM(Pin())'),
    cls('ADC', '(26)', L('Entrada analógica (GP26–GP28; 4 = temperatura do chip): .read_u16().', 'Analog input (GP26–GP28; 4 = chip temperature): .read_u16().')),
    cls('I2C', '(0, sda=, scl=)', L('I2C por hardware.', 'Hardware I2C.'), 'I2C(0, sda=Pin(4), scl=Pin(5), freq=400_000)'),
    cls('SoftI2C', '(sda=, scl=)', L('I2C por software, em quaisquer pinos.', 'Software I2C, on any pins.'), 'SoftI2C(sda=Pin(4), scl=Pin(5))'),
    cls('SPI', '(0, …)', L('SPI por hardware.', 'Hardware SPI.'), 'SPI(0, baudrate=10_000_000, sck=Pin(18), mosi=Pin(19), miso=Pin(16))'),
    cls('SoftSPI', '(…)', L('SPI por software.', 'Software SPI.'), 'SoftSPI(sck=Pin(18), mosi=Pin(19), miso=Pin(16))'),
    cls('UART', '(0, 9600, …)', L('Porta série.', 'Serial port.'), 'UART(0, baudrate=9600, tx=Pin(0), rx=Pin(1))'),
    cls('Timer', '(period=, callback=)', L('Temporizador por software.', 'Software timer.'), 'Timer(period=1000, mode=Timer.PERIODIC, callback=lambda t: None)'),
    cls('I2S', '(0, sck=, ws=, sd=…)', L('Som digital: microfone INMP441 ou amplificador MAX98357A.', 'Digital sound: INMP441 microphone or MAX98357A amplifier.'), 'I2S(0, sck=Pin(), ws=Pin(), sd=Pin(), mode=I2S.TX, bits=16, format=I2S.MONO, rate=16000, ibuf=8000)'),
    cls('SDCard', '(slot=1)', L('Cartão SD do ESP32: vfs.mount(SDCard(), "/sd").', 'ESP32 SD card: vfs.mount(SDCard(), "/sd").'), 'SDCard()'),
    cls('TouchPad', '(Pin(4))', L('Pino tátil do ESP32: .read().', 'ESP32 touch pin: .read().'), 'TouchPad(Pin())'),
    cls('DAC', '(Pin(25))', L('Saída analógica do ESP32: .write(0..255).', 'ESP32 analog output: .write(0..255).'), 'DAC(Pin(25))'),
    fn('deepsleep', '(ms)', L('Sono profundo: acorda a reiniciar o programa.', 'Deep sleep: wakes up restarting the program.')),
    cls('WDT', '(timeout=)', L('Cão de guarda: reinicia a placa se não for alimentado.', 'Watchdog: resets the board if it is not fed.'), 'WDT(timeout=5000)'),
    cls('RTC', '()', L('Relógio da placa: .datetime().', 'Board clock: .datetime().')),
    fn('reset', '()', L('Reinicia a placa.', 'Resets the board.')),
    fn('freq', '() → Hz', L('Frequência do processador.', 'CPU frequency.')),
    fn('unique_id', '() → bytes', L('Número de série do chip.', 'Chip serial number.')),
    fn('time_pulse_us', '(pin, level, timeout)', L('Duração de um impulso em µs (sonar).', 'Length of a pulse in µs (sonar).')),
    fn('bitstream', '(pin, 0, timing, buf)', L('Envia bits com tempos exatos (NeoPixel).', 'Sends bits with exact timing (NeoPixel).')),
    fn('disable_irq', '()', L('Suspende as interrupções.', 'Suspends interrupts.')),
    fn('enable_irq', '(state)', L('Repõe as interrupções.', 'Restores interrupts.')),
  ],
  time: [
    fn('sleep', '(s)', L('Espera segundos (aceita frações: 0.5).', 'Waits seconds (fractions allowed: 0.5).')),
    fn('sleep_ms', '(ms)', L('Espera milissegundos.', 'Waits milliseconds.')),
    fn('sleep_us', '(us)', L('Espera microssegundos.', 'Waits microseconds.')),
    fn('ticks_ms', '() → int', L('Milissegundos desde o arranque.', 'Milliseconds since boot.')),
    fn('ticks_us', '() → int', L('Microssegundos desde o arranque.', 'Microseconds since boot.')),
    fn('ticks_diff', '(new, old) → int', L('Tempo entre dois ticks (trata a volta do contador).', 'Time between two ticks (handles counter wrap-around).')),
    fn('ticks_add', '(ticks, delta) → int', L('Soma um intervalo a um tick.', 'Adds an interval to a tick.')),
    fn('localtime', '() → tuple', L('Data e hora.', 'Date and time.')),
    fn('time', '() → int', L('Segundos do relógio da placa.', 'Seconds of the board clock.')),
  ],
  rp2: [
    cls('StateMachine', '(0, prog, freq=)', L('Máquina de estados PIO do RP2040.', 'RP2040 PIO state machine.'), 'StateMachine(0, )'),
    cls('PIO', '', L('Constantes do PIO: PIO.OUT_LOW, PIO.SHIFT_LEFT…', 'PIO constants: PIO.OUT_LOW, PIO.SHIFT_LEFT…'), 'PIO'),
    fn('asm_pio', '(…)', L('Decorador de um programa PIO.', 'Decorator of a PIO program.')),
    fn('bootsel_button', '() → 0/1', L('Botão BOOTSEL da placa (1 = premido).', 'Board BOOTSEL button (1 = pressed).')),
  ],
  network: [cls('WLAN', '(network.STA_IF)', L('Wi-Fi do ESP32 e da Pico W: .active(True), .connect(rede, palavra-passe), .isconnected(), .ifconfig().', 'ESP32 and Pico W Wi-Fi: .active(True), .connect(ssid, password), .isconnected(), .ifconfig().'), 'WLAN(network.STA_IF)'), val('STA_IF', L('liga-se a uma rede', 'joins a network')), val('AP_IF', L('cria uma rede', 'creates a network'))],
  socket: [cls('socket', '()', L('Ligação TCP ou UDP: .bind(), .listen(), .accept(), .connect(), .send(), .recv().', 'TCP or UDP connection: .bind(), .listen(), .accept(), .connect(), .send(), .recv().')), fn('getaddrinfo', '(host, port)', '')],
  requests: ['get', 'post', 'put', 'patch', 'delete', 'head'].map((n) => fn(n, '(url)', L('Pedido HTTP: .text, .json(), .status_code, .close().', 'HTTP request: .text, .json(), .status_code, .close().'))),
  ntptime: [fn('settime', '()', L('Acerta o relógio da placa pela Internet (UTC).', 'Sets the board clock from the Internet (UTC).'))],
  camera: [
    fn('init', '(0, format=, framesize=)', L('Liga a câmara da ESP32-CAM.', 'Starts the ESP32-CAM camera.'), 'init(0, format=camera.JPEG, framesize=camera.FRAME_VGA)'),
    fn('capture', '() → bytes', L('Tira uma fotografia.', 'Takes a picture.')),
    fn('deinit', '()', ''), fn('quality', '(10..63)', L('Qualidade do JPEG (menor = melhor).', 'JPEG quality (lower = better).')), fn('flip', '(0/1)', ''), fn('mirror', '(0/1)', ''), fn('framesize', '(…)', ''),
    val('JPEG', ''), val('GRAYSCALE', ''), val('RGB565', ''), val('FRAME_QVGA', '320×240'), val('FRAME_VGA', '640×480'), val('FRAME_SVGA', '800×600'), val('FRAME_UXGA', '1600×1200'),
  ],
  esp32: [cls('NVS', '("nome")', L('Memória que fica sem alimentação: .set_i32(), .get_i32(), .set_blob(), .commit().', 'Memory kept without power: .set_i32(), .get_i32(), .set_blob(), .commit().'), 'NVS("")'), fn('wake_on_ext0', '(pin, level)', L('Pino que acorda do sono profundo.', 'Pin that wakes from deep sleep.'))],
  _thread: [fn('start_new_thread', '(func, args)', L('Corre uma função em paralelo.', 'Runs a function in parallel.'), 'start_new_thread(, ())'), fn('allocate_lock', '()', '')],
  neopixel: [cls('NeoPixel', '(Pin(22), n)', L('LEDs WS2812: np[0] = (255, 0, 0); np.write().', 'WS2812 LEDs: np[0] = (255, 0, 0); np.write().'), 'NeoPixel(Pin(), )')],
  dht: [cls('DHT11', '(Pin(2))', L('.measure(), .temperature(), .humidity()', '.measure(), .temperature(), .humidity()'), 'DHT11(Pin())'), cls('DHT22', '(Pin(2))', L('.measure(), .temperature(), .humidity()', '.measure(), .temperature(), .humidity()'), 'DHT22(Pin())')],
  onewire: [cls('OneWire', '(Pin(16))', L('Barramento 1-Wire (DS18B20).', '1-Wire bus (DS18B20).'), 'OneWire(Pin())')],
  ds18x20: [cls('DS18X20', '(onewire)', L('.scan(), .convert_temp(), .read_temp(rom)', '.scan(), .convert_temp(), .read_temp(rom)'))],
  framebuf: [cls('FrameBuffer', '(buf, w, h, fmt)', L('Desenho num ecrã: .text(), .line(), .rect(), .pixel().', 'Drawing for a display: .text(), .line(), .rect(), .pixel().')), val('MONO_VLSB', 'SSD1306'), val('MONO_HLSB', ''), val('RGB565', 'TFT')],
  random: [fn('randint', '(a, b) → int', L('Inteiro entre a e b (inclusive).', 'Integer between a and b (inclusive).')), fn('random', '() → float', L('Número entre 0 e 1.', 'Number between 0 and 1.')), fn('choice', '(list)', L('Um elemento à sorte.', 'A random element.')), fn('uniform', '(a, b) → float', ''), fn('seed', '(n)', '')],
  math: ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sqrt', 'pow', 'exp', 'log', 'floor', 'ceil', 'radians', 'degrees'].map((n) => fn(n, '', '')).concat(val('pi', '3.14159…')),
  gc: [fn('collect', '()', L('Liberta a memória que já não é usada.', 'Frees memory no longer in use.')), fn('mem_free', '() → int', L('Bytes livres.', 'Free bytes.'))],
  os: [fn('listdir', '()', L('Ficheiros guardados na placa.', 'Files stored on the board.')), fn('remove', '(path)', L('Apaga um ficheiro.', 'Deletes a file.')), fn('rename', '(a, b)', ''), fn('mkdir', '(path)', ''), fn('statvfs', "('/')", L('Espaço da flash.', 'Flash space.'))],
  json: [fn('dumps', '(obj) → str', ''), fn('loads', '(str)', ''), fn('dump', '(obj, file)', ''), fn('load', '(file)', '')],
  struct: [fn('pack', "('>hh', …)", ''), fn('unpack', "('>hh', buf)", ''), fn('calcsize', '(fmt)', '')],
  sys: [val('stdin', ''), val('stdout', ''), val('implementation', ''), fn('exit', '()', L('Termina o programa.', 'Ends the program.')), fn('print_exception', '(e)', L('Escreve o erro completo.', 'Prints the full error.'))],
  asyncio: [fn('run', '(main())', L('Corre a tarefa principal.', 'Runs the main task.')), fn('create_task', '(coro)', L('Lança uma tarefa em paralelo.', 'Starts a concurrent task.')), fn('sleep', '(s)', ''), fn('sleep_ms', '(ms)', ''), fn('gather', '(…)', '')],
})
MODULES.alias = { utime: 'time', uasyncio: 'asyncio', urandom: 'random', ujson: 'json', ustruct: 'struct', uos: 'os', usys: 'sys', umachine: 'machine', usocket: 'socket', urequests: 'requests' }
const NAMES = ['machine', 'time', 'rp2', 'neopixel', 'dht', 'onewire', 'ds18x20', 'framebuf', 'random', 'math', 'gc', 'os', 'json', 'struct', 'sys', 'asyncio', 'network', 'socket', 'ssl', 'requests', 'umqtt.simple', 'ntptime', '_thread', 'esp32', 'camera', 'vfs', 'array', 'micropython', 'collections']
const membersOf = (mod) => MODULES()[MODULES.alias[mod] || mod]

const CONSTANTS = { Pin: ['OUT', 'IN', 'OPEN_DRAIN', 'ALT', 'PULL_UP', 'PULL_DOWN', 'IRQ_RISING', 'IRQ_FALLING'], Timer: ['PERIODIC', 'ONE_SHOT'], SPI: ['MSB', 'LSB'], PIO: ['OUT_LOW', 'OUT_HIGH', 'IN_LOW', 'IN_HIGH', 'SHIFT_LEFT', 'SHIFT_RIGHT', 'JOIN_NONE', 'JOIN_TX', 'JOIN_RX'] }

const BUS = () => [
  fn('scan', '() → list', L('Endereços que respondem no barramento.', 'Addresses that answer on the bus.')),
  fn('writeto', '(addr, buf)', ''),
  fn('readfrom', '(addr, n) → bytes', ''),
  fn('writeto_mem', '(addr, reg, buf)', L('Escreve num registo.', 'Writes to a register.')),
  fn('readfrom_mem', '(addr, reg, n) → bytes', L('Lê de um registo.', 'Reads from a register.')),
  fn('readfrom_mem_into', '(addr, reg, buf)', ''),
]
const METHODS = () => ({
  Pin: [
    fn('value', '(0/1)', L('Lê o nível ou, com argumento, escreve-o.', 'Reads the level or, with an argument, writes it.')),
    fn('on', '()', L('Saída a HIGH.', 'Output HIGH.')),
    fn('off', '()', L('Saída a LOW.', 'Output LOW.')),
    fn('toggle', '()', L('Inverte a saída.', 'Toggles the output.')),
    fn('irq', '(handler, trigger=)', L('Chama handler(pin) quando o nível muda.', 'Calls handler(pin) when the level changes.'), 'irq(trigger=Pin.IRQ_FALLING, handler=)'),
    fn('init', '(…)', L('Muda o modo do pino.', 'Changes the pin mode.')),
  ],
  PWM: [fn('freq', '(hz)', L('Frequência.', 'Frequency.')), fn('duty_u16', '(0..65535)', L('Ciclo de trabalho.', 'Duty cycle.')), fn('duty_ns', '(ns)', L('Duração do impulso (servo: 500_000 a 2_500_000).', 'Pulse width (servo: 500_000 to 2_500_000).')), fn('deinit', '()', L('Desliga o PWM.', 'Stops the PWM.'))],
  ADC: [fn('read_u16', '() → 0..65535', L('Leitura: 0 a 3,3 V em 16 bits.', 'Reading: 0 to 3.3 V as 16 bits.'))],
  WLAN: [fn('active', '(True)', L('Liga o rádio.', 'Turns the radio on.')), fn('connect', '(ssid, password)', ''), fn('isconnected', '() → bool', ''), fn('ifconfig', '() → tuple', L('IP, máscara, gateway e DNS.', 'IP, mask, gateway and DNS.')), fn('scan', '() → list', L('Redes à volta.', 'Networks nearby.')), fn('config', '(essid=, password=)', L('Nome e palavra-passe da rede criada (AP_IF).', 'Name and password of the created network (AP_IF).'))],
  I2C: BUS(),
  SoftI2C: BUS(),
  SPI: [fn('write', '(buf)', ''), fn('read', '(n) → bytes', ''), fn('write_readinto', '(out, in)', ''), fn('deinit', '()', '')],
  UART: [fn('any', '() → int', L('Bytes por ler.', 'Bytes waiting.')), fn('read', '(n) → bytes', ''), fn('readline', '() → bytes', ''), fn('write', '(buf)', '')],
  Timer: [fn('init', '(period=, mode=, callback=)', '', 'init(period=1000, mode=Timer.PERIODIC, callback=)'), fn('deinit', '()', L('Para o temporizador.', 'Stops the timer.'))],
  WDT: [fn('feed', '()', L('Alimenta o cão de guarda.', 'Feeds the watchdog.'))],
  RTC: [fn('datetime', '()', L('Lê ou acerta a data e a hora.', 'Reads or sets date and time.'))],
  NeoPixel: [fn('write', '()', L('Envia as cores para os LEDs.', 'Sends the colors to the LEDs.')), fn('fill', '((r, g, b))', L('A mesma cor em todos.', 'The same color on all of them.'))],
  DHT11: [fn('measure', '()', L('Faz uma leitura.', 'Takes a reading.')), fn('temperature', '() → °C', ''), fn('humidity', '() → %', '')],
  StateMachine: [fn('active', '(0/1)', L('Liga ou desliga.', 'Starts or stops it.')), fn('put', '(value)', ''), fn('get', '() → int', ''), fn('irq', '(handler)', '')],
})

// classe de uma variável criada no programa: led = Pin(…), led = machine.Pin(…)
function classOf(doc, name) {
  const c = doc.match(new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*(?:\\w+\\.)?([A-Z]\\w*)\\(`, 'm'))?.[1]
  return { SoftSPI: 'SPI', DHT22: 'DHT11' }[c] || c
}

const SNIPPETS = () => [
  { label: 'while True', type: 'text', detail: L('ciclo infinito', 'infinite loop'), apply: 'while True:\n    ' },
  { label: 'def', type: 'text', detail: L('função', 'function'), apply: 'def nome():\n    ' },
  { label: 'from machine import Pin', type: 'text', detail: L('pinos', 'pins'), apply: 'from machine import Pin\n' },
]

export function pythonCompletions(ctx) {
  const doc = ctx.state.doc.toString()
  const line = ctx.state.doc.lineAt(ctx.pos)
  const before = line.text.slice(0, ctx.pos - line.from)
  if (/#|'[^']*$|"[^"]*$/.test(before.replace(/'[^']*'|"[^"]*"/g, ''))) return null // comentário ou texto
  const word = before.match(/\w*$/)[0]
  const at = (options) => options && { from: ctx.pos - word.length, options, validFor: /^\w*$/ }
  // from machine import …   /   import …
  const from = before.match(/^\s*from\s+(\w+)\s+import\s+[\w\s,]*$/)
  if (from) return at((membersOf(from[1]) || []).map((o) => ({ ...o, apply: o.label })))
  if (/^\s*(import|from)\s+\w*$/.test(before)) return at(NAMES.map((n) => ({ label: n, type: 'namespace' })))
  // depois de um ponto: módulo, constantes de uma classe ou métodos de um objeto
  const member = before.match(/(\w+)\.\w*$/)
  if (member) {
    const obj = member[1]
    const alias = doc.match(new RegExp(`^\\s*import\\s+(\\w+)\\s+as\\s+${obj}\\b`, 'm'))?.[1]
    if (CONSTANTS[obj]) return at(CONSTANTS[obj].map((n) => val(n)))
    return at(METHODS()[classOf(doc, obj)] || membersOf(alias || obj)) || null
  }
  if (!word && !ctx.explicit) return null
  return at(SNIPPETS())
}

export const pythonEditor = [python(), indentUnit.of('    '), pythonLanguage.data.of({ autocomplete: pythonCompletions })]

// ---------------------------------------------------------------- deteção da linguagem
// 'micropython' | 'fogu' | 'cpp' | null — para trocar sozinho quando se cola um programa
export function detectLang(code) {
  const t = String(code || '')
  let py = 0
  if (/^\s*(from\s+(machine|micropython|rp2|utime|neopixel|umqtt)\b[\w.]*\s+import\b|import\s+(machine|micropython|rp2|utime|network|esp32|camera)\b)/m.test(t)) py += 5
  if (/^\s*(from\s+[\w.]+\s+import\s|import\s+\w+\s*(,\s*\w+\s*)*$)/m.test(t)) py += 2
  if (/^\s*def\s+\w+\s*\(.*\)\s*(->.*)?:/m.test(t)) py += 3
  if (/^\s*while\s+(True|1)\s*:/m.test(t)) py += 3
  if (/^\s*(if|elif|else|for|try|except)\b[^{;]*:\s*(#.*)?$/m.test(t)) py += 1
  if (/[;{]\s*$/m.test(t)) py -= 3
  return py >= 5 ? 'micropython' : detectFoguOrCpp(t)
}

// ---------------------------------------------------------------- programa inicial
// pin: como se chama o LED da placa no firmware ('"LED"' na Pico, o número do GPIO no ESP32)
export const pythonSketch = (pin = '"LED"') => `# Programa em MicroPython: corre no interpretador verdadeiro.
# Guarde-o como main.py na placa (no Thonny) e funciona da mesma forma.
from machine import Pin
import time

led = Pin(${pin}, Pin.OUT)    # o LED da placa
vezes = 0

print("Olá do MicroPython!")
while True:
    led.value(not led.value())
    vezes += 1
    print("piscou", vezes, "vezes")
    time.sleep(0.5)
`
export const PYTHON_SKETCH = pythonSketch()
export const isPythonSketch = (code) => code.trim().replace(/Pin\(\w+, Pin\.OUT\)/, 'Pin("LED", Pin.OUT)') === PYTHON_SKETCH.trim()
