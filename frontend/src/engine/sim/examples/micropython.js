// Exemplos em MicroPython na Raspberry Pi Pico: correm no firmware verdadeiro, emulado
// (../rp2040). Aqui estão os exemplos novos e as versões em Python dos exemplos da Pico em C++
// (export MICROPYTHON = { chave: código }, como o FOGU de foguVersoes.js).
// Verificação: bun scripts/check-examples.js --micropython
import { H } from '../examples.js'

const { part, plug, mesa, assentar, fios, railAt, ledChain, RED, BLK, COR } = H

// Pico encaixada na breadboard (colunas 2 a 21), com 3V3 e GND nos trilhos de cima
function bancada(resto) {
  const bb = mesa(part('bb', 'breadboard'), 0, 0)
  const parts = assentar([bb, plug(part('pico', 'pico'), bb, 'GP0', '2h'), ...resto(bb)])
  const W = fios(parts)
  const col = (id) => 2 + Math.round((W.at('pico', id)[0] - W.at('bb', '2a')[0]) / 10.16)
  const wires = [W('bb', `${col('GND.5')}a`, 'bb', railAt('tn', col('GND.5')), BLK)]
  return { parts, wires, W, col, tp: () => wires.push(W('bb', `${col('3V3')}a`, 'bb', railAt('tp', col('3V3')), RED)) }
}

// ---------------- semáforo ----------------
const CODE_SEMAFORO = `# ==========================================
#  Semáforo em MicroPython (Raspberry Pi Pico)
#  LED vermelho no GP13, amarelo no GP14 e verde no GP15,
#  cada um com uma resistência de 220 ohms.
# ==========================================
from machine import Pin
import time

vermelho = Pin(13, Pin.OUT)
amarelo = Pin(14, Pin.OUT)
verde = Pin(15, Pin.OUT)

# (LED, nome, segundos aceso)
FASES = [
    (vermelho, "VERMELHO", 1.5),
    (verde, "VERDE", 1.5),
    (amarelo, "AMARELO", 0.6),
]

while True:
    for led, nome, segundos in FASES:
        print(nome)
        led.on()
        time.sleep(segundos)
        led.off()
`

function buildSemaforo() {
  const { parts, wires, W, col } = bancada((bb) => [...ledChain(bb, 'ledR', 23, 'red'), ...ledChain(bb, 'ledY', 26, 'yellow'), ...ledChain(bb, 'ledG', 29, 'green')])
  const leds = [
    ['GP13', 23, COR.laranja],
    ['GP14', 26, COR.amarelo],
    ['GP15', 29, COR.verde],
  ]
  // do GPIO para a resistência de cada LED por baixo da breadboard, um canal por fio
  leds.forEach(([gpio, c, cor], i) => wires.push(W('bb', `${col(gpio)}j`, 'bb', `${c}j`, cor, { y: 112 + i * 9 }), W('bb', `${c + 1}a`, 'bb', railAt('tn', c + 1), BLK)))
  return { parts, wires }
}

// ---------------- estação meteorológica: DHT22 → OLED e ficheiro na flash ----------------
const CODE_ESTACAO = `# ==========================================
#  Estação meteorológica em MicroPython (Raspberry Pi Pico)
#  DHT22 no GP15 (DATA), OLED SSD1306 em I2C (GP4 = SDA, GP5 = SCL).
#  Cada leitura aparece no ecrã e fica guardada em dados.csv, na
#  flash da placa: escreva no Monitor Série (depois de Ctrl+C)
#    print(open("dados.csv").read())
# ==========================================
from machine import Pin, I2C
import dht
import framebuf
import time


class Oled(framebuf.FrameBuffer):
    """Ecrã SSD1306 de 128x64: desenha-se na memória e mostra-se com show()."""

    INICIO = (0xAE, 0x20, 0x00, 0xA1, 0xC8, 0xA8, 0x3F, 0xDA, 0x12, 0x81, 0xCF,
              0xA4, 0xA6, 0x8D, 0x14, 0xAF)

    def __init__(self, i2c, endereco=0x3C):
        self.i2c = i2c
        self.endereco = endereco
        self.memoria = bytearray(128 * 64 // 8)
        super().__init__(self.memoria, 128, 64, framebuf.MONO_VLSB)
        for c in self.INICIO:
            self.comando(c)

    def comando(self, c):
        self.i2c.writeto(self.endereco, bytes((0x80, c)))

    def show(self):
        for c in (0x21, 0, 127, 0x22, 0, 7):
            self.comando(c)
        self.i2c.writeto(self.endereco, b"\\x40" + self.memoria)


ecra = Oled(I2C(0, sda=Pin(4), scl=Pin(5), freq=400_000))
sensor = dht.DHT22(Pin(15))
time.sleep(1)                       # o DHT22 precisa de 1 s para acordar

with open("dados.csv", "w") as f:
    f.write("segundos,temperatura,humidade\\n")

while True:
    try:
        sensor.measure()
    except OSError:
        print("DHT22 sem resposta: confirme o fio DATA")
        time.sleep(1)
        continue
    t = sensor.temperature()
    h = sensor.humidity()

    ecra.fill(0)
    ecra.text("Estacao Pico", 16, 0)
    ecra.hline(0, 12, 128, 1)
    ecra.text("Temp {:5.1f} C".format(t), 8, 24)
    ecra.text("Hum  {:5.1f} %".format(h), 8, 40)
    ecra.show()

    with open("dados.csv", "a") as f:
        f.write("{},{},{}\\n".format(time.ticks_ms() // 1000, t, h))
    print("Temperatura:", t, "C  Humidade:", h, "%")
    time.sleep(2)
`

function buildEstacao() {
  // DHT22 à direita da Pico, virado para baixo: VCC 28j, DATA 27j, NC 26j, GND 25j
  const { parts, wires, W, col, tp } = bancada((bb) => [plug(part('dht', 'dht22'), bb, 'VCC', '28j', 180), mesa(part('oled', 'ssd1306'), -95, 215)])
  tp()
  wires.push(
    W('bb', '28f', 'bb', railAt('tp', 28), RED),
    W('bb', '25f', 'bb', railAt('tn', 25), BLK),
    W('bb', '27h', 'bb', `${col('GP15')}j`, COR.amarelo),
    // OLED por baixo da breadboard; o VCC vem do trilho de cima, pela esquerda
    W('oled', 'GND', 'bb', `${col('GND.1')}j`, BLK, { y: 118 }),
    W('oled', 'SDA', 'bb', `${col('GP4')}j`, COR.azul, { y: 134 }),
    W('oled', 'SCL', 'bb', `${col('GP5')}j`, COR.laranja, { y: 126 }),
    W('oled', 'VCC', 'bb', 'tp.1', RED, { y: 142, x: -175 }),
  )
  return { parts, wires }
}

export const PRESETS = {
  mpSemaforo: {
    name: 'Semáforo em MicroPython (Pico)',
    cat: 'Placas',
    track: 'mesa',
    lang: 'micropython',
    build: buildSemaforo,
    code: CODE_SEMAFORO,
    scenario: {
      check: (S) => {
        const ids = ['ledR', 'ledY', 'ledG']
        const juntos = S.samples.some((s) => ids.filter((id) => s.leds[id] > 0.1).length > 1)
        return ids.every((id) => S.ledMax(id) > 0.1) && !juntos && /VERMELHO\r?\nVERDE\r?\nAMARELO\r?\nVERMELHO/.test(S.serial) ? 'vermelho → verde → amarelo, um de cada vez' : null
      },
    },
  },
  mpEstacao: {
    name: 'Estação meteorológica em MicroPython (DHT22 + OLED + ficheiro)',
    cat: 'Placas',
    track: 'mesa',
    lang: 'micropython',
    build: buildEstacao,
    code: CODE_ESTACAO,
    scenario: {
      inputs: [{ t0: 2.0, t1: 9, fn: (I) => (I.dht = { ...I.dht, value: 30 }) }],
      check: (S) => {
        const temps = [...S.serial.matchAll(/Temperatura: ([\d.]+)/g)].map((m) => +m[1])
        const fb = new Set(S.samples.map((s) => s.live.oled?.fb).filter(Boolean))
        return temps.length >= 2 && Math.abs(temps[0] - 22) < 1.5 && Math.abs(temps.at(-1) - 30) < 1.5 && fb.size > 1 ? `${temps[0]} °C → ${temps.at(-1)} °C; OLED ${fb.size} imagens` : null
      },
    },
  },
}

// ---------------- versões dos exemplos em C++ ----------------
const PICO_BOTAO = `# ==========================================
#  Raspberry Pi Pico: botão com pull-down interno, em MicroPython
#  Botão entre 3V3 e GP14 (PULL_DOWN: solto = 0, carregado = 1).
#  Cada clique troca o LED da placa.
# ==========================================
from machine import Pin
import time

botao = Pin(14, Pin.IN, Pin.PULL_DOWN)
led = Pin("LED", Pin.OUT)
contagem = 0
antes = 0

print("Carregue no botao (GP14)")
while True:
    agora = botao.value()
    if agora and not antes:
        contagem += 1
        led.value(contagem % 2)
        print("Carregado", contagem, "vezes")
        time.sleep_ms(30)          # anti-ressalto
    antes = agora
    time.sleep_ms(5)
`

const PICO_RESPIRAR = `# ==========================================
#  Raspberry Pi Pico em MicroPython
#  LED externo a "respirar" com PWM no GP15,
#  potenciómetro no GP26 (ADC) muda a velocidade,
#  OLED SSD1306 em I2C (GP4 = SDA, GP5 = SCL).
#  O LED da placa troca a cada ciclo.
# ==========================================
from machine import Pin, PWM, ADC, I2C, freq
import framebuf
import time

led = PWM(Pin(15))
led.freq(1000)
pot = ADC(26)
placa = Pin("LED", Pin.OUT)
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400_000)

# ecrã SSD1306: a imagem desenha-se na memória (framebuf) e envia-se inteira
memoria = bytearray(128 * 64 // 8)
ecra = framebuf.FrameBuffer(memoria, 128, 64, framebuf.MONO_VLSB)


def comandos(*lista):
    for c in lista:
        i2c.writeto(0x3C, bytes((0x80, c)))


comandos(0xAE, 0x20, 0x00, 0xA1, 0xC8, 0xA8, 0x3F, 0xDA, 0x12, 0x81, 0xCF, 0xA4, 0xA6, 0x8D, 0x14, 0xAF)


def mostra(valor, passo):
    ecra.fill(0)
    ecra.text("Raspberry Pi", 0, 0)
    ecra.text("pot   {}".format(valor), 0, 24)
    ecra.text("passo {}".format(passo), 0, 44)
    comandos(0x21, 0, 127, 0x22, 0, 7)
    i2c.writeto(0x3C, b"\\x40" + memoria)


def brilho(b):                      # 0 a 1023
    led.duty_u16(b * 64)
    time.sleep_ms(8)


print("RP2040 a", freq() // 1_000_000, "MHz")
while True:
    valor = pot.read_u16() >> 4     # 0 a 4095, como em C++
    passo = 8 + valor * 88 // 4095
    mostra(valor, passo)
    for b in range(0, 1024, passo):
        brilho(b)
    for b in range(1023, -1, -passo):
        brilho(b)
    placa.toggle()
    print("pot={:4d}  passo={:2d}".format(valor, passo))
`

export const MICROPYTHON = { picoBotao: PICO_BOTAO, picoRespirar: PICO_RESPIRAR }
