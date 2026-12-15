// Testes do MicroPython: cada caso corre o firmware verdadeiro no RP2040 emulado, ligado a peças
// do simulador, e confirma o que a peça recebeu e o que o programa imprimiu.
// uso (em frontend/): bun scripts/check-micropython.js [nome...]
const R = decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/\/$/, '')
const { createEngine } = await import(R + '/frontend/src/engine/sim/engine.js')
const { getTrackModel } = await import(R + '/frontend/src/engine/sim/track.js')
const { handleGateway } = await import(R + '/frontend/src/engine/sim/gateway.js')
const { RP2040_BOARDS } = await import(R + '/frontend/src/engine/sim/mpy/boards.js')
const { planMicroPython } = await import(R + '/frontend/src/engine/sim/mpy/plan.js')

// peças: { id: tipo | [tipo, config] }; fios: 'id.pino id.pino' (a placa é "p")
const VCC = (id, v = 'VCC', g = 'GND') => [`p.3V3 ${id}.${v}`, `p.GND.1 ${id}.${g}`]
const end = (s) => {
  const i = s.indexOf('.')
  return { part: s.slice(0, i), pin: s.slice(i + 1) }
}

const CASES = {
  led: {
    parts: { led: 'led', r: 'resistor' },
    wires: ['p.GP15 r.1', 'r.2 led.A', 'led.K p.GND.1'],
    code: `from machine import Pin
import time
led = Pin(15, Pin.OUT)
while True:
    led.value(not led.value())
    print('led', led.value(), time.ticks_ms())
    time.sleep(0.5)
`,
    check: (S) => S.max((e) => e.leds[0].b) > 0.3 && S.min((e) => e.leds[0].b) < 0.05 && /led 1/.test(S.serial) && /led 0/.test(S.serial),
  },
  ledPicoW: {
    board: 'picow',
    code: `from machine import Pin
Pin('LED', Pin.OUT).on()
print('ok')
`,
    check: (S) => S.e.pinState()[64].out === 1 && /ok/.test(S.serial),
  },
  botaoIrq: {
    parts: { btn: 'button' },
    wires: ['p.GP14 btn.1.l', 'btn.2.l p.GND.1'],
    code: `from machine import Pin
import time
n = 0
def carregou(pin):
    global n
    n += 1
b = Pin(14, Pin.IN, Pin.PULL_UP)
b.irq(carregou, Pin.IRQ_FALLING)
while True:
    print('n', n, b.value())
    time.sleep_ms(100)
`,
    input: (t, I) => (I.btn = { pressed: (t > 0.5 && t < 0.8) || (t > 1.2 && t < 1.5) }),
    check: (S) => /n 2 1\s*$/.test(S.serial) && /n 1 0/.test(S.serial),
  },
  adcPwm: {
    parts: { pot: ['pot', { value: 0.25 }], led: 'led', r: 'resistor' },
    wires: ['p.3V3 pot.A', 'p.GND.1 pot.B', 'p.GP26 pot.W', 'p.GP15 r.1', 'r.2 led.A', 'led.K p.GND.1'],
    code: `from machine import Pin, PWM, ADC
import time
pot = ADC(26)
temp = ADC(4)
pwm = PWM(Pin(15))
pwm.freq(1000)
while True:
    v = pot.read_u16()
    pwm.duty_u16(v)
    print('v', round(v / 65535, 2), 'T', round(27 - (temp.read_u16() * 3.3 / 65535 - 0.706) / 0.001721))
    time.sleep_ms(50)
`,
    inputs: { pot: { value: 0.25 } },
    input: (t, I) => (I.pot = { value: t < 1 ? 0.25 : 0.75 }),
    check: (S) => {
      const p = S.e.pinState()[15]
      const v = [...S.serial.matchAll(/v ([\d.]+) T (\d+)/g)]
      return p.pwm && Math.abs(p.duty - +v.at(-1)[1]) < 0.02 && Math.abs(p.freq - 1000) < 5 && Math.abs(+v[2][1] - +v.at(-1)[1]) > 0.4 && Math.abs(+v.at(-1)[2] - 27) < 4
    },
  },
  servo: {
    parts: { s: 'servo' },
    wires: ['p.VBUS s.VCC', 'p.GND.1 s.GND', 'p.GP16 s.SIG'],
    code: `from machine import Pin, PWM
import time
s = PWM(Pin(16))
s.freq(50)
s.duty_ns(1472000)
time.sleep(1)
s.duty_ns(2400000)
`,
    check: (S) => Math.abs(S.e.pinState()[16].servo - 180) < 2,
  },
  dht22: {
    parts: { d: 'dht22' },
    wires: [...VCC('d'), 'p.GP2 d.DATA'],
    code: `import dht, time
from machine import Pin
d = dht.DHT22(Pin(2, Pin.IN, Pin.PULL_UP))
time.sleep(1.5)
d.measure()
print('T', d.temperature(), 'H', d.humidity())
`,
    inputs: { d: { value: 31.5, humidity: 64 } },
    check: (S) => /T 31\.5 H 64/.test(S.serial),
  },
  hcsr04: {
    parts: { u: 'hcsr04' },
    wires: ['p.VBUS u.VCC', 'p.GND.1 u.GND', 'p.GP3 u.Trig', 'p.GP2 u.Echo'],
    code: `from machine import Pin, time_pulse_us
import time
trig = Pin(3, Pin.OUT, value=0)
echo = Pin(2, Pin.IN)
while True:
    trig.on(); time.sleep_us(10); trig.off()
    print('us', time_pulse_us(echo, 1, 60000))
    time.sleep_ms(100)
`,
    ignore: /3[.,]3|5 V|díodos|Pino/, // o Echo a 5 V num pino de 3,3 V (aviso certo do simulador)
    check: (S) => +S.serial.match(/us (\d+)/)?.[1] > 100,
  },
  oledI2c: {
    parts: { o: 'ssd1306' },
    wires: [...VCC('o'), 'p.GP4 o.SDA', 'p.GP5 o.SCL'],
    code: oled('I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)'),
    check: (S) => /\[60\]/.test(S.serial) && Buffer.from(S.e.live.o.fb, 'base64').some((b) => b),
  },
  oledI2c1: {
    parts: { o: 'ssd1306' },
    wires: [...VCC('o'), 'p.GP6 o.SDA', 'p.GP7 o.SCL'],
    code: oled('I2C(1, sda=Pin(6), scl=Pin(7))'),
    check: (S) => /\[60\]/.test(S.serial) && Buffer.from(S.e.live.o.fb, 'base64').some((b) => b),
  },
  oledSoftI2c: {
    parts: { o: 'ssd1306' },
    wires: [...VCC('o'), 'p.GP10 o.SDA', 'p.GP11 o.SCL'],
    code: oled('SoftI2C(sda=Pin(10), scl=Pin(11), freq=400000)'),
    check: (S) => /\[60\]/.test(S.serial) && Buffer.from(S.e.live.o.fb, 'base64').some((b) => b),
  },
  mpu6050: {
    parts: { m: 'mpu6050' },
    wires: [...VCC('m'), 'p.GP4 m.SDA', 'p.GP5 m.SCL'],
    code: `from machine import I2C, SoftI2C, Pin
import struct
for make in (lambda: I2C(0, sda=Pin(4), scl=Pin(5)), lambda: SoftI2C(sda=Pin(4), scl=Pin(5))):
    bus = make()
    print('id', bus.readfrom_mem(0x68, 0x75, 1)[0])
    bus.writeto_mem(0x68, 0x6B, b'\\x00')
    ax, ay, az = struct.unpack('>hhh', bus.readfrom_mem(0x68, 0x3B, 6))
    print('g', round(max(abs(ax), abs(ay), abs(az)) / 16384, 1))
`,
    check: (S) => (S.serial.match(/id 104/g) || []).length === 2 && (S.serial.match(/g (1\.0|0\.9|1\.1)/g) || []).length === 2,
  },
  neopixel: {
    parts: { n: 'neopixelRing' },
    wires: ['p.VBUS n.VCC', 'p.GND.1 n.GND', 'p.GP22 n.DIN'],
    code: `from machine import Pin
from neopixel import NeoPixel
np = NeoPixel(Pin(22), 8)
np[0] = (255, 0, 0)
np[3] = (0, 0, 255)
np.write()
print('feito')
`,
    check: (S) => JSON.stringify(S.e.live.n?.c || []).length > 10 && new Set(S.e.live.n.c).size >= 3,
  },
  neopixelPio: {
    parts: { n: 'neopixelRing' },
    wires: ['p.VBUS n.VCC', 'p.GND.1 n.GND', 'p.GP22 n.DIN'],
    code: `import array, time, rp2
from machine import Pin
@rp2.asm_pio(sideset_init=rp2.PIO.OUT_LOW, out_shiftdir=rp2.PIO.SHIFT_LEFT, autopull=True, pull_thresh=24)
def ws2812():
    T1 = 2
    T2 = 5
    T3 = 3
    wrap_target()
    label("bitloop")
    out(x, 1).side(0)[T3 - 1]
    jmp(not_x, "do_zero").side(1)[T1 - 1]
    jmp("bitloop").side(1)[T2 - 1]
    label("do_zero")
    nop().side(0)[T2 - 1]
    wrap()
sm = rp2.StateMachine(0, ws2812, freq=8_000_000, sideset_base=Pin(22))
sm.active(1)
sm.put(array.array("I", [0x00FF00, 0xFF0000, 0x0000FF]), 8)
time.sleep_ms(10)
print('feito')
`,
    check: (S) => new Set((S.e.live.n?.c || []).slice(0, 3)).size === 3,
  },
  tftSpi: {
    parts: { t: 'ili9341' },
    wires: [...VCC('t'), 'p.GP17 t.CS', 'p.GP21 t.RST', 'p.GP20 t.DC', 'p.GP19 t.MOSI', 'p.GP18 t.SCK', 'p.3V3 t.LED'],
    code: tft('SPI(0, baudrate=40000000, sck=Pin(18), mosi=Pin(19))'),
    check: (S) => S.e.circuit.st.t.tft?.buf.filter((c) => c === 0xf800).length === 800 && /pronto/.test(S.serial),
  },
  tftSoftSpi: {
    parts: { t: 'ili9341' },
    wires: [...VCC('t'), 'p.GP17 t.CS', 'p.GP21 t.RST', 'p.GP20 t.DC', 'p.GP19 t.MOSI', 'p.GP18 t.SCK', 'p.3V3 t.LED'],
    code: tft('SoftSPI(baudrate=1000000, sck=Pin(18), mosi=Pin(19), miso=Pin(16))'),
    check: (S) => S.e.circuit.st.t.tft?.buf.filter((c) => c === 0xf800).length === 800 && /pronto/.test(S.serial),
  },
  ds18b20: {
    parts: { d: 'ds18b20', r: ['resistor', { ohms: 4700 }] },
    wires: [...VCC('d', 'VDD'), 'p.GP8 d.DQ', 'p.3V3 r.1', 'r.2 d.DQ'],
    code: `import onewire, ds18x20, time
from machine import Pin
ds = ds18x20.DS18X20(onewire.OneWire(Pin(8)))
roms = ds.scan()
ds.convert_temp()
time.sleep_ms(750)
print('n', len(roms), 'T', ds.read_temp(roms[0]))
`,
    inputs: { d: { value: 25 } },
    check: (S) => /n 1 T 2[45]\./.test(S.serial),
  },
  gpsUart: {
    parts: { g: 'gpsNeo6m' },
    wires: [...VCC('g'), 'p.GP4 g.RX', 'p.GP5 g.TX'],
    seconds: 3,
    code: `from machine import UART, Pin
import time
u = UART(1, baudrate=9600, tx=Pin(4), rx=Pin(5))
while True:
    if u.any():
        l = u.readline()
        if l: print(l)
    time.sleep_ms(20)
`,
    check: (S) => /\$GP/.test(S.serial),
  },
  buzzer: {
    parts: { b: 'buzzer' },
    wires: ['p.GP15 b.+', 'b.- p.GND.1'],
    code: `from machine import Pin, PWM
b = PWM(Pin(15))
b.freq(440)
b.duty_u16(32768)
`,
    check: (S) => Math.abs(S.e.pinState()[15].tone - 440) <= 2,
  },
  ficheiros: {
    libs: [{ name: 'x', files: { 'minha/util.py': 'def dobro(x):\n    return 2 * x\n', 'outra.py': "NOME = 'ação'\n" } }],
    code: `import os
from minha.util import dobro
import outra
with open('dados.csv', 'a') as f:
    f.write('linha\\n')
print('arranque', len(open('dados.csv').read().split('\\n')) - 1, dobro(21), outra.NOME, sorted(os.listdir()))
`,
    input: (t, I) => (I.p = { usb: true, reset: t > 1 && t < 1.2 }),
    check: (S) => /arranque 1 42 ação \['boot\.py', 'dados\.csv', 'main\.py', 'minha', 'outra\.py'\]/.test(S.serial) && /arranque 2/.test(S.serial),
  },
  machineReset: {
    seconds: 1.5,
    code: `import machine, os, time
if 'flag' in os.listdir():
    print('segunda vez')
else:
    open('flag', 'w').close()
    print('primeira vez')
    time.sleep_ms(200)
    machine.reset()
`,
    check: (S) => /primeira vez[\s\S]*segunda vez/.test(S.serial) && (S.serial.match(/primeira/g) || []).length === 1,
  },
  consola: {
    seconds: 3,
    code: `nome = input('Nome: ')
print('Ola', nome)
`,
    input: (t, I, e, once) => {
      if (t >= 0.5) once('a', () => e.serialInput('Ana\n'))
      if (t >= 1.5) once('b', () => e.serialInput('print(6 * 7)\n'))
    },
    check: (S) => /Ola Ana/.test(S.serial) && />>> print\(6 \* 7\)\n42/.test(S.serial),
  },
  erroExecucao: {
    code: `x = 0
print(1 / x)
`,
    check: (S) => /File "main.py", line 2, in <module>\nZeroDivisionError/.test(S.serial),
  },
  bootsel: {
    code: `import rp2, time
while True:
    print('b', rp2.bootsel_button())
    time.sleep_ms(50)
`,
    input: (t, I) => (I.p = { usb: true, pressed: t > 1 && t < 1.5 }),
    check: (S) => /b 0/.test(S.serial) && /b 1/.test(S.serial),
  },
  // ---------- ESP32 ----------
  espWifi: {
    board: 'esp32', slow: true,
    code: `import network, time, ntptime, machine, socket
w = network.WLAN(network.WLAN.IF_STA)
w.active(True)
w.connect('RoboLab', 'errada123')
while w.status() == network.STAT_CONNECTING: time.sleep_ms(50)
print('errada', w.status() == network.STAT_WRONG_PASSWORD)
w.connect('RoboLab', '12345678')
t = time.ticks_ms()
while not w.isconnected(): time.sleep_ms(20)
print('ligado', w.ifconfig()[0], w.config('mac').hex())
ntptime.settime()
print('ano', time.localtime()[0] >= 2025, machine.RTC().datetime()[0] >= 2025)
try:
    w.disconnect()
    socket.getaddrinfo('a.pt', 80)
except OSError as e:
    print('sem rede', e.errno)
`,
    seconds: 6,
    check: (S) => /errada True\nligado 192\.168\.4\.42 24a1607c3b10\nano True True\nsem rede -202/.test(S.serial),
  },
  espMqtt: {
    board: 'esp32', seconds: 4, slow: true,
    code: `import network, time
from umqtt.simple import MQTTClient
w = network.WLAN(network.STA_IF); w.active(True); w.connect('Wokwi-GUEST')
while not w.isconnected(): time.sleep_ms(20)
got = []
c = MQTTClient('placa', 'localhost', keepalive=30)
c.set_callback(lambda t, m: got.append((t, m)))
c.connect()
c.subscribe(b'casa/#', qos=1)
c.publish('casa/luz', 'ação'.encode(), retain=True, qos=1)
t = time.ticks_ms()
while not got and time.ticks_diff(time.ticks_ms(), t) < 1000:
    c.check_msg(); time.sleep_ms(10)
print(got[0][0], got[0][1].decode())
c.disconnect()
`,
    ignore: /broker/,
    check: (S) => /b'casa\/luz' ação/.test(S.serial),
  },
  espServidor: {
    board: 'esp32', seconds: 4, slow: true,
    code: `import network, socket
ap = network.WLAN(network.AP_IF)
ap.config(ssid='Robo', key='12345678')
ap.active(True)
print(ap.ifconfig()[0], ap.config('ssid'))
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(('', 80)); s.listen(2)
while True:
    c, a = s.accept()
    r = c.recv(1024).decode()
    print('pedido', r.split('\\r\\n')[0])
    c.send('HTTP/1.0 200 OK\\r\\nContent-Type: application/octet-stream\\r\\n\\r\\n')
    c.send(bytes([0, 255, 128, 7]))
    c.close()
`,
    input: (t, I, e, once) => {
      if (t >= 1)
        once('a', () => {
          globalThis.__gw = null
          handleGateway(new Request('http://x/api/gw/local/dados?a=1'), new URL('http://x/api/gw/local/dados?a=1')).then(async (r) => (globalThis.__gw = [r.status, r.headers.get('content-type'), ...new Uint8Array(await r.arrayBuffer())].join()))
        })
    },
    check: (S) => /192\.168\.4\.1 Robo/.test(S.serial) && /pedido GET \/dados\?a=1 HTTP\/1\.1/.test(S.serial) && globalThis.__gw === '200,application/octet-stream,0,255,128,7',
  },
  espThreads: {
    board: 'esp32',
    code: `import _thread, time, asyncio
lock = _thread.allocate_lock()
n = 0
def soma(k):
    global n
    for i in range(500):
        with lock:
            n += 1
        if i % 100 == 0: time.sleep_ms(1)
for k in range(4): _thread.start_new_thread(soma, (k,))
# ciclo sem esperas: as outras threads têm de avançar na mesma
while n < 2000: pass
print('n', n)
async def a(k):
    await asyncio.sleep_ms(10 * k); print('a', k)
async def m(): await asyncio.gather(*[a(k) for k in (3, 1, 2)])
asyncio.run(m())
`,
    check: (S) => /n 2000\na 1\na 2\na 3/.test(S.serial),
  },
  espNvsSono: {
    board: 'esp32', seconds: 3,
    code: `import esp32, machine, time
nvs = esp32.NVS('app')
try: n = nvs.get_i32('n')
except OSError: n = 0
rtc = machine.RTC()
print('arranque', n, machine.reset_cause() == machine.DEEPSLEEP_RESET, machine.wake_reason() == machine.TIMER_WAKE, rtc.memory())
nvs.set_i32('n', n + 1); nvs.commit()
rtc.memory(b'x%d' % n)
if n < 2: machine.deepsleep(500)
`,
    check: (S) => /arranque 0 False False b''\n[\s\S]*arranque 1 True True b'x0'\n[\s\S]*arranque 2 True True b'x1'/.test(S.serial) && S.e.nvmTake().prefs.app.n.v === 3,
  },
  espPinos: {
    board: 'esp32',
    parts: { led: 'led', r: 'resistor', pot: 'pot' },
    wires: ['p.GPIO4 r.1', 'r.2 led.A', 'led.K p.GND.1', 'p.3V3 pot.A', 'p.GND.1 pot.B', 'p.GPIO34 pot.W', 'p.GPIO5 p.GPIO18'],
    inputs: { pot: { value: 0.5 } },
    code: `from machine import Pin, PWM, ADC, DAC, TouchPad, Timer, time_pulse_us
import time
adc = ADC(Pin(34), atten=ADC.ATTN_11DB)
print('mv', 1300 < adc.read_uv() // 1000 < 2000, 1500 < adc.read() < 2500)
p = PWM(Pin(4), freq=1000, duty=512)
print(p.freq(), p.duty())
n = 0
def irq(pin):
    global n
    n += 1
Pin(18, Pin.IN).irq(irq, Pin.IRQ_RISING)
o = Pin(5, Pin.OUT, value=0)
for i in range(10): o.on(); o.off()
print('irq', n)
DAC(Pin(25)).write(128)
print('touch', TouchPad(Pin(4)).read() > 100)
k = 0
def tick(t):
    global k
    k += 1
Timer(0).init(period=10, callback=tick)
time.sleep_ms(105)
print('timer', k)
try: Pin(34, Pin.OUT)
except ValueError as e: print(e)
try: ADC(Pin(5))
except ValueError as e: print(e)
`,
    check: (S) => /mv True True\n1000 512\nirq 10\ntouch True\ntimer 10\npin can only be input\ninvalid pin/.test(S.serial) && S.e.leds[0].b > 0.1,
  },
  espSd: {
    board: 'esp32',
    parts: { sd: 'microSD' },
    wires: ['p.VIN sd.VCC', 'p.GND.1 sd.GND', 'p.GPIO5 sd.CS', 'p.GPIO23 sd.MOSI', 'p.GPIO19 sd.MISO', 'p.GPIO18 sd.SCK'],
    slow: true,
    code: `import machine, os, vfs
sd = machine.SDCard(slot=2, sck=18, miso=19, mosi=23, cs=5)
vfs.mount(sd, '/sd')
with open('/sd/registo de dados.csv', 'w') as f: f.write('a;b\\n1;2\\n')
os.mkdir('/sd/pasta')
with open('/sd/pasta/x.txt', 'w') as f: f.write('ola')
print(os.listdir('/sd'), os.statvfs('/sd')[0])
vfs.umount('/sd')
`,
    check: (S) => {
      const f = S.e.live.sd.files
      return /registo de dados\.csv/.test(S.serial) && f.some((x) => x.name === '/registo de dados.csv' && x.size === 8) && f.some((x) => x.name === '/pasta/x.txt')
    },
  },
  espWdt: {
    board: 'esp32', seconds: 2,
    code: `import machine, time
print('causa', machine.reset_cause())
machine.WDT(timeout=500)
while True: time.sleep_ms(100)
`,
    check: (S) => /causa 1[\s\S]*causa 3/.test(S.serial),
  },
  c3: {
    board: 'esp32c3Mini',
    code: `from machine import Pin
import os
Pin(8, Pin.OUT).off()
print(os.uname().machine)
try: Pin(30)
except ValueError as e: print(e)
`,
    check: (S) => S.e.pinState()[8].out === 0 && /C3[\s\S]*invalid pin/.test(S.serial),
  },
  nanoRp: {
    board: 'nanorp2040',
    code: `from machine import Pin
Pin('LED', Pin.OUT).on()
Pin('D2', Pin.OUT).on()
print(Pin('D2'), Pin('D13'))
`,
    check: (S) => S.e.pinState()[13].out === 1 && S.e.pinState()[2].out === 1 && /GPIO25[\s\S]*GPIO6/.test(S.serial),
  },
  pico2: {
    board: 'pico2',
    code: `import os, _thread, time
print(os.uname().machine)
def nucleo1():
    for i in range(3): print('n1', i); time.sleep_ms(10)
_thread.start_new_thread(nucleo1, ())
try: _thread.start_new_thread(nucleo1, ())
except OSError as e: print(e)
time.sleep_ms(100); print('fim')
`,
    check: (S) => /RP2350[\s\S]*core1 in use[\s\S]*n1 2\nfim/.test(S.serial),
  },
  // ---------- peças que em C++ dependem de bibliotecas: aqui fala-se com o chip ----------
  sh1106: {
    parts: { d: 'sh1106' },
    wires: ['p.GP4 d.SDA', 'p.GP5 d.SCL', ...VCC('d')],
    code: `from machine import I2C, Pin
i2c = I2C(0, scl=Pin(5), sda=Pin(4), freq=400000)
def cmd(*c):
    for x in c: i2c.writeto(0x3c, bytes((0x80, x)))
cmd(0xAE, 0xA1, 0xC8, 0xAF)
for pag in range(8):
    cmd(0xB0 | pag, 0x02, 0x10)
    i2c.writeto(0x3c, b'\\x40' + (b'\\xff' if pag == 0 else b'\\x00') + bytes(126) + (b'\\x80' if pag == 7 else b'\\x00'))
print('feito')
`,
    check: (S) => {
      const b = Buffer.from(S.e.live.d.fb, 'base64')
      return S.e.live.d.on && b[0] === 0x80 && b[7 * 16] === 0x80 && !b[8 * 16] && b[63 * 16 + 15] === 1 && b.reduce((a, x) => a + (x ? 1 : 0), 0) === 9
    },
  },
  nokia: {
    parts: { d: 'pcd8544' },
    wires: ['p.GP18 d.CLK', 'p.GP19 d.DIN', 'p.GP20 d.DC', 'p.GP21 d.RST', 'p.GP17 d.CE', ...VCC('d')],
    code: `from machine import SPI, Pin
import time
spi = SPI(0, sck=Pin(18), mosi=Pin(19), miso=Pin(16))
cs, dc, rst = Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=0), Pin(21, Pin.OUT, value=0)
time.sleep_ms(1); rst(1)
def envia(d, b): dc(d); cs(0); spi.write(b); cs(1)
envia(0, b'\\x21\\xb8\\x04\\x14\\x20\\x0c\\x80\\x40')
envia(1, bytes([255] * 84 + [0] * 420))
print('feito')
`,
    check: (S) => S.e.live.d.on && S.e.live.d.contrast === 0x38 && S.e.live.d.lit === 84 * 8,
  },
  mcp3008: {
    parts: { d: 'mcp3008', pot: ['pot', { value: 0.25 }] },
    wires: ['p.GP18 d.CLK', 'p.GP19 d.DIN', 'p.GP16 d.DOUT', 'p.GP17 d.CS', 'p.3V3 d.VDD', 'p.3V3 d.VREF', 'p.GND.1 d.AGND', 'p.GND.1 d.DGND', 'p.3V3 pot.A', 'p.GND.1 pot.B', 'pot.W d.CH3'],
    inputs: { pot: { value: 0.25 } },
    code: `from machine import SPI, SoftSPI, Pin
cs = Pin(17, Pin.OUT, value=1)
def le(spi, canal):
    b = bytearray(3)
    cs(0); spi.write_readinto(bytes((1, 0x80 | canal << 4, 0)), b); cs(1)
    return (b[1] & 3) << 8 | b[2]
pinos = dict(sck=Pin(18), mosi=Pin(19), miso=Pin(16))
print('spi', le(SPI(0, **pinos), 3), 'soft', le(SoftSPI(**pinos), 3))
# MOSI e SCK trocados: o chip não responde
print('trocado', le(SoftSPI(sck=Pin(19), mosi=Pin(18), miso=Pin(16)), 3))
`,
    check: (S) => {
      const [, a, b] = S.serial.match(/spi (\d+) soft (\d+)/) || []
      return Math.abs(a - 767) < 8 && Math.abs(b - 767) < 8 && !/trocado 76/.test(S.serial)
    },
  },
  microSdSpi: {
    parts: { d: 'microSD' },
    wires: ['p.GP18 d.SCK', 'p.GP19 d.MOSI', 'p.GP16 d.MISO', 'p.GP17 d.CS', 'p.VBUS d.VCC', 'p.GND.1 d.GND'],
    slow: true,
    code: `from machine import SPI, Pin
import os
try: import vfs
except ImportError: vfs = os
class Cartao:
    def __init__(s, spi, cs):
        s.spi, s.cs = spi, cs
        cs.init(Pin.OUT, value=1)
        spi.write(b'\\xff' * 10)
        s.ok(s.cmd(0, 0, 0x95) == 1)
        s.ok(s.cmd(8, 0x1aa, 0x87, 4) == 1)
        while True:
            s.cmd(55, 0)
            if s.cmd(41, 0x40000000) == 0: break
    def ok(s, v):
        if not v: raise OSError(5)
    def cmd(s, c, arg, crc=0xff, extra=0, larga=True):
        s.cs(0)
        s.spi.write(bytes((0x40 | c,)) + arg.to_bytes(4, 'big') + bytes((crc,)))
        for _ in range(100):
            r = s.spi.read(1, 0xff)[0]
            if not r & 0x80: break
        s.spi.read(extra, 0xff)
        if larga: s.fim()
        return r
    def fim(s): s.cs(1); s.spi.write(b'\\xff')
    def readblocks(s, n, buf):
        m = memoryview(buf)
        for i in range(len(buf) // 512):
            s.ok(s.cmd(17, n + i, larga=False) == 0)
            while s.spi.read(1, 0xff)[0] != 0xfe: pass
            s.spi.readinto(m[i * 512:i * 512 + 512], 0xff)
            s.spi.read(2, 0xff); s.fim()
    def writeblocks(s, n, buf):
        m = memoryview(buf)
        for i in range(len(buf) // 512):
            s.ok(s.cmd(24, n + i, larga=False) == 0)
            s.spi.write(b'\\xfe'); s.spi.write(m[i * 512:i * 512 + 512]); s.spi.write(b'\\xff\\xff')
            s.ok(s.spi.read(1, 0xff)[0] & 0x1f == 5)
            while s.spi.read(1, 0xff)[0] == 0: pass
            s.fim()
    def ioctl(s, op, a):
        if op == 4: return 65536
        if op == 5: return 512
c = Cartao(SPI(0, baudrate=10000000, sck=Pin(18), mosi=Pin(19), miso=Pin(16)), Pin(17))
vfs.mount(vfs.VfsFat(c), '/sd')
with open('/sd/dados.txt', 'w') as f: f.write('temperatura;21\\n' * 100)
print(os.listdir('/sd'), len(open('/sd/dados.txt').read()))
`,
    check: (S) => /\['dados.txt'\] 1500/.test(S.serial) && S.e.live.d.files?.[0]?.size === 1500 && S.e.live.d.mounted,
  },
  tcs34725: {
    parts: { d: 'tcs34725' },
    wires: ['p.GP4 d.SDA', 'p.GP5 d.SCL', ...VCC('d', 'VIN')],
    inputs: { d: { r: 200, g: 50, b: 20 } },
    code: `from machine import I2C, Pin
import time, struct
i2c = I2C(0, scl=Pin(5), sda=Pin(4))
reg = lambda r, *v: i2c.writeto(0x29, bytes((0x80 | r,) + v))
print(hex(i2c.readfrom_mem(0x29, 0x92, 1)[0]))
reg(1, 0xf6); reg(0xf, 1); reg(0, 1); time.sleep_ms(3); reg(0, 3)
while not i2c.readfrom_mem(0x29, 0x93, 1)[0] & 1: pass
print('cor', *struct.unpack('<4H', i2c.readfrom_mem(0x29, 0xb4, 8)))
`,
    check: (S) => {
      const [, c, r, g, b] = S.serial.match(/cor (\d+) (\d+) (\d+) (\d+)/)?.map(Number) || []
      return /0x44/.test(S.serial) && r > 3 * g && g > 1.5 * b && c > r
    },
  },
  apds9960: {
    parts: { d: 'apds9960' },
    wires: ['p.GP4 d.SDA', 'p.GP5 d.SCL', ...VCC('d')],
    inputs: { d: { prox: 120, r: 10, g: 200, b: 20, gesture: 0 } },
    input: (t, I) => (I.d = { ...I.d, gesture: t < 1 ? 0 : t < 1.5 ? 3 : 1 }),
    code: `from machine import I2C, Pin
import time
i2c = I2C(0, scl=Pin(5), sda=Pin(4))
le = lambda r, n=1: i2c.readfrom_mem(0x39, r, n)
esc = lambda r, v: i2c.writeto_mem(0x39, r, bytes((v,)))
print(hex(le(0x92)[0]))
esc(0x80, 0x47); esc(0xab, 1); time.sleep_ms(50)
c = le(0x94, 8)
print('prox', le(0x9c)[0], 'cor', *(c[i] | c[i + 1] << 8 for i in range(0, 8, 2)))
while True:
    n = le(0xae)[0]
    if n >= 4:
        d = [le(0xfc, 4) for _ in range(n)]
        v = [d[-1][0] - d[-1][1] - d[0][0] + d[0][1], d[-1][2] - d[-1][3] - d[0][2] + d[0][3]]
        print('gesto', 'cima' if v[0] < -50 else 'baixo' if v[0] > 50 else 'esquerda' if v[1] < -50 else 'direita' if v[1] > 50 else '?')
    time.sleep_ms(20)
`,
    check: (S) => {
      const [, p, , r, g, b] = S.serial.match(/prox (\d+) cor (\d+) (\d+) (\d+) (\d+)/)?.map(Number) || []
      return /0xab/.test(S.serial) && Math.abs(p - 120) < 4 && g > 5 * r && g > 5 * b && /gesto esquerda\s+gesto cima\s*$/.test(S.serial)
    },
  },
  vl53l0x: {
    parts: { d: 'vl53l0x' },
    wires: ['p.GP4 d.SDA', 'p.GP5 d.SCL', 'p.GP6 d.XSHUT', ...VCC('d', 'VIN')],
    inputs: { d: { value: 456 } },
    code: `from machine import I2C, Pin
import time
x = Pin(6, Pin.OUT, value=0)
i2c = I2C(0, scl=Pin(5), sda=Pin(4))
time.sleep_ms(20); print('desligado', i2c.scan())
x(1); time.sleep_ms(20); print('ligado', i2c.scan())
i2c.writeto_mem(0x29, 0x8a, b'\\x30')
print(i2c.scan(), i2c.readfrom_mem(0x30, 0xc0, 3))
i2c.writeto_mem(0x30, 0x00, b'\\x01')
t = time.ticks_ms()
while not i2c.readfrom_mem(0x30, 0x13, 1)[0] & 7: pass
print('mm', int.from_bytes(i2c.readfrom_mem(0x30, 0x1e, 2), 'big'), 'ms', time.ticks_diff(time.ticks_ms(), t))
`,
    check: (S) => {
      const [, mm, ms] = S.serial.match(/mm (\d+) ms (\d+)/)?.map(Number) || []
      return /desligado \[\]\s+ligado \[41\]\s+\[48\] b'\\xee\\xaa\\x10'/.test(S.serial) && Math.abs(mm - 456) < 15 && ms >= 30 && ms < 40
    },
  },
  epaper: {
    parts: { d: 'epaper290' },
    wires: ['p.GP8 d.DC', 'p.GP17 d.CS', 'p.GP18 d.CLK', 'p.GP19 d.DIN', 'p.GP12 d.RST', 'p.GP13 d.BUSY', ...VCC('d')],
    seconds: 4,
    code: `from machine import SPI, Pin
import time
spi = SPI(0, sck=Pin(18), mosi=Pin(19), miso=Pin(16))
dc, cs, rst, busy = Pin(8, Pin.OUT), Pin(17, Pin.OUT, value=1), Pin(12, Pin.OUT, value=0), Pin(13, Pin.IN)
time.sleep_ms(2); rst(1)
def cmd(c, d=b''):
    cs(0); dc(0); spi.write(bytes((c,))); dc(1); spi.write(d); cs(1)
cmd(0x12); cmd(0x11, b'\\x03'); cmd(0x44, b'\\x00\\x0f'); cmd(0x45, b'\\x00\\x00\\x27\\x01')
cmd(0x4e, b'\\x00'); cmd(0x4f, b'\\x00\\x00')
cmd(0x24, b'\\x00' * 16 + b'\\xff' * (16 * 295))
cmd(0x22, b'\\xf7'); t = time.ticks_ms(); cmd(0x20)
time.sleep_ms(5)
while busy(): time.sleep_ms(5)
print('ms', time.ticks_diff(time.ticks_ms(), t))
`,
    // a 1.ª linha do controlador (128 pontos) é a 1.ª coluna da imagem deitada
    check: (S) => {
      const { img } = S.e.circuit.st.d
      const ms = +S.serial.match(/ms (\d+)/)?.[1]
      return Math.abs(ms - 2000) < 40 && img.reduce((a, v) => a + v, 0) === 128 && img[0] === 1 && img[127 * 296] === 1 && S.e.live.d.refreshes === 1
    },
  },
  rfid: {
    parts: { d: 'mfrc522' },
    wires: ['p.GP18 d.SCK', 'p.GP19 d.MOSI', 'p.GP16 d.MISO', 'p.GP17 d.SDA', 'p.GP20 d.RST', 'p.3V3 d.3.3V', 'p.GND.1 d.GND'],
    code: `from machine import SPI, SoftSPI, Pin
cs, rst = Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT, value=1)
def versao(spi):
    cs(0); spi.write(b'\\xee'); v = spi.read(1)[0]; cs(1)
    return hex(v)
pinos = dict(sck=Pin(18), mosi=Pin(19), miso=Pin(16))
print(versao(SPI(0, **pinos)), versao(SoftSPI(**pinos)))
`,
    check: (S) => /0x92 0x92/.test(S.serial),
  },
}

function oled(bus) {
  return `from machine import I2C, SoftI2C, Pin
import framebuf
i2c = ${bus}
print(i2c.scan())
buf = bytearray(1024)
fb = framebuf.FrameBuffer(buf, 128, 64, framebuf.MONO_VLSB)
fb.text('Ola Pico', 0, 0)
for c in (0xAE, 0x20, 0, 0x21, 0, 127, 0x22, 0, 7, 0xA1, 0xC8, 0xAF):
    i2c.writeto(0x3C, bytes((0x80, c)))
i2c.writevto(0x3C, (b'\\x40', buf))
print('feito')
`
}
function tft(bus) {
  return `from machine import SPI, SoftSPI, Pin
import time
spi = ${bus}
cs, dc, rst = Pin(17, Pin.OUT, value=1), Pin(20, Pin.OUT), Pin(21, Pin.OUT, value=1)
def cmd(c, *d):
    cs(0); dc(0); spi.write(bytes((c,)))
    if d: dc(1); spi.write(bytes(d))
    cs(1)
cmd(0x11); cmd(0x36, 0x48); cmd(0x3A, 0x55); cmd(0x29)
cmd(0x2A, 0, 10, 0, 49); cmd(0x2B, 0, 10, 0, 29)
cs(0); dc(0); spi.write(b'\\x2c'); dc(1)
spi.write(b'\\xf8\\x00' * 800)
cs(1)
print('pronto')
`
}

// ---------- verificação de sintaxe e placas sem suporte ----------
const only = process.argv.slice(2)
let failed = 0
const report = (name, ok, extra = '') => {
  if (!ok) failed++
  console.log(`${ok ? '✔' : '✖'} ${name}${extra}`)
}
if (!only.length) {
  const bad = await planMicroPython({ code: 'import time\nprint("a")\nx = (1 +\n', board: 'pico' })
  report('erro de sintaxe', bad.failed && bad.compile.diagnostics[0]?.line >= 3 && /SyntaxError/.test(bad.compile.diagnostics[0].message))
  const uno = await planMicroPython({ code: 'print(1)', board: 'arduino' })
  report('placa sem suporte', uno.failed && /MicroPython/.test(uno.compile.diagnostics[0].message))
}

// ---------- casos ----------
// cada caso da Pico corre nos dois motores: o firmware oficial no chip emulado e o WebAssembly
const runs = Object.entries(CASES).flatMap(([name, c]) => (RP2040_BOARDS.has(c.board || 'pico') && !c.mpy ? [[name, c, 'auto'], [`${name} (wasm)`, c, 'fast']] : [[name, c, c.mode || 'auto']]))
for (const [name, c, mode] of runs) {
  if (only.length && !only.includes(name.split(' ')[0])) continue
  const parts = [{ id: 'p', type: c.board || 'pico', pos: [0, 0, 0], rot: [0, 0, 0], config: {} }]
  Object.entries(c.parts || {}).forEach(([id, t], i) => parts.push({ id, type: [t].flat()[0], config: Array.isArray(t) ? t[1] : {}, pos: [10 + i * 8, 0, 0], rot: [0, 0, 0] }))
  const wires = (c.wires || []).map((w, i) => ({ id: `w${i}`, a: end(w.split(' ')[0]), b: end(w.split(' ')[1]) }))
  const plan = await planMicroPython({ code: c.code, board: parts[0].type, libs: c.libs, mode })
  if (plan.failed) {
    report(name, false, ` — ${JSON.stringify(plan.compile.diagnostics)}`)
    continue
  }
  let serial = ''
  const warn = []
  const inputs = { ...(c.inputs || {}), p: { usb: true } }
  const e = createEngine({ parts, wires, code: c.code, firmware: plan.firmware, track: getTrackModel('mesa'), realism: true, inputs, onSerial: (t, lv) => (lv ? lv !== 'info' && !c.ignore?.test(t) && warn.push(t.trim()) : (serial += t)) })
  const vals = []
  const S = {
    e,
    get serial() {
      return serial
    },
    max: (f) => Math.max(...vals.map((v) => f(v))),
    min: (f) => Math.min(...vals.map((v) => f(v))),
  }
  const did = new Set()
  const once = (k, fn) => did.has(k) || (did.add(k), fn())
  const t0 = performance.now()
  const secs = c.seconds || 2
  for (let k = 0; k < secs * 50; k++) {
    if (c.input) {
      c.input(k / 50, inputs, e, once)
      e.invalidate()
    }
    e.advance(0.02, 1e9)
    if (c.slow) await new Promise((r) => setTimeout(r, 5)) // rede verdadeira: dá tempo às respostas
    vals.push({ leds: e.leds.map((l) => ({ b: l.b })) })
  }
  let ok = false
  let why = ''
  try {
    ok = !!c.check(S) && !e.error && !warn.length
  } catch (err) {
    why = err.message
  }
  const wall = (performance.now() - t0) / 1000
  report(name, ok, ` (${secs} s em ${wall.toFixed(1)} s)`)
  if (!ok) console.log('   ', why, e.error || '', warn.join(' | '), '\n    série:', JSON.stringify(serial.slice(-500)))
}
console.log(failed ? `${failed} FALHA(S)` : 'TUDO OK')
process.exit(failed ? 1 : 0)
