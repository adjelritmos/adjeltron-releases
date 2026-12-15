// ESP32 em MicroPython: versões em Python dos exemplos de IoT em C++ (as mesmas montagens e
// cenários de verificação) e a ESP32-CAM, com página web, flash e fotografias no cartão, em C++ e
// em MicroPython. Verificação: bun scripts/check-examples.js --micropython
import { H } from '../examples.js'
import { localNet } from '../gateway.js'

const { part } = H

// ---------------- MQTT: LED e potenciómetro ----------------
const MQTT_LED = `# ==========================================
#  ESP32 + MQTT nos dois sentidos, em MicroPython (umqtt)
#  - publica o potenciómetro (GPIO34) em robolab/esp32/pot (0 a 100 %)
#  - subscreve robolab/esp32/led: "1" acende o LED (GPIO18), "0" apaga
#  Abra o separador "MQTT" (ao lado do Monitor Série) e publique 1 ou 0
#  em robolab/esp32/led.
# ==========================================
from machine import Pin, ADC
from umqtt.simple import MQTTClient
import network
import time

# "localhost" = broker MQTT do adjeltron (o do Node-RED);
# um broker público na Internet: "broker.hivemq.com"
BROKER = "localhost"
T_LED = b"robolab/esp32/led"
T_POT = b"robolab/esp32/pot"
T_ESTADO = b"robolab/esp32/estado"

led = Pin(18, Pin.OUT)
pot = ADC(Pin(34), atten=ADC.ATTN_11DB)


def recebida(topico, msg):
    print("Recebido [{}] {}".format(topico.decode(), msg.decode()))
    if topico == T_LED:
        ligar = msg.lower() in (b"1", b"on")
        led.value(ligar)
        print("LED -> ligado" if ligar else "LED -> desligado")
        mqtt.publish(b"robolab/esp32/led/estado", b"1" if ligar else b"0", retain=True)


wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect("RoboLab-GUEST", "")       # rede aberta do simulador
while not wifi.isconnected():
    time.sleep_ms(250)
print("Ligado! IP:", wifi.ifconfig()[0])

mqtt = MQTTClient("esp32-micropython", BROKER, keepalive=60)
mqtt.set_callback(recebida)
# testamento: se a ligação cair, o broker publica "offline" (retido)
mqtt.set_last_will(T_ESTADO, b"offline", retain=True)
mqtt.connect()
print("MQTT: ligado!")
mqtt.publish(T_ESTADO, b"online", retain=True)
mqtt.subscribe(T_LED)

ultimo = time.ticks_ms()
while True:
    mqtt.check_msg()
    if time.ticks_diff(time.ticks_ms(), ultimo) > 1000:
        ultimo = time.ticks_ms()
        pct = pot.read_u16() * 100 // 65535
        mqtt.publish(T_POT, str(pct).encode())
        print("Publicado robolab/esp32/pot =", pct)
    time.sleep_ms(20)
`

// ---------------- estação MQTT com JSON (DHT22 + OLED) ----------------
const MQTT_DHT = `# ==========================================
#  Estação meteorológica MQTT com JSON, em MicroPython
#  DHT22 (GPIO4) + OLED SSD1306 (I2C: SDA 21, SCL 22)
#  Publica {"t":22.0,"h":55,"rssi":-50} em robolab/estacao/dados
#  e aceita comandos em robolab/estacao/cmd, ex.: {"intervalo":1000}
# ==========================================
from machine import Pin, I2C
from umqtt.simple import MQTTClient
import dht
import framebuf
import json
import network
import time


class Oled(framebuf.FrameBuffer):
    """Ecrã SSD1306 de 128x64: desenha-se na memória e mostra-se com show()."""

    def __init__(self, i2c):
        self.i2c = i2c
        self.memoria = bytearray(128 * 64 // 8)
        super().__init__(self.memoria, 128, 64, framebuf.MONO_VLSB)
        self.comandos(0xAE, 0x20, 0x00, 0xA1, 0xC8, 0xA8, 0x3F, 0xDA, 0x12,
                      0x81, 0xCF, 0xA4, 0xA6, 0x8D, 0x14, 0xAF)

    def comandos(self, *lista):
        for c in lista:
            self.i2c.writeto(0x3C, bytes((0x80, c)))

    def show(self):
        self.comandos(0x21, 0, 127, 0x22, 0, 7)
        self.i2c.writeto(0x3C, b"\\x40" + self.memoria)


ecra = Oled(I2C(0, sda=Pin(21), scl=Pin(22), freq=400_000))
sensor = dht.DHT22(Pin(4))
intervalo = 3000


def comando(topico, msg):
    global intervalo
    try:
        intervalo = json.loads(msg).get("intervalo", intervalo)
        print("Novo intervalo =", intervalo, "ms")
    except ValueError:
        print("JSON inválido:", msg)


wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect("RoboLab", "12345678")
while not wifi.isconnected():
    time.sleep_ms(200)

mqtt = MQTTClient("estacao-robolab", "localhost")
mqtt.set_callback(comando)
mqtt.connect()
mqtt.subscribe(b"robolab/estacao/cmd")
print("MQTT ligado")

enviadas = 0
ultimo = time.ticks_add(time.ticks_ms(), -intervalo)
while True:
    mqtt.check_msg()
    if time.ticks_diff(time.ticks_ms(), ultimo) < intervalo:
        time.sleep_ms(20)
        continue
    ultimo = time.ticks_ms()
    try:
        sensor.measure()
    except OSError:
        print("DHT22 sem resposta")
        continue
    t, h = sensor.temperature(), sensor.humidity()
    dados = json.dumps({"t": t, "h": h, "rssi": wifi.status("rssi")})
    mqtt.publish(b"robolab/estacao/dados", dados.encode())
    enviadas += 1
    print("Enviado:", dados)

    ecra.fill(0)
    ecra.text("MQTT  msgs: {}".format(enviadas), 0, 0)
    ecra.text("{:.1f} C".format(t), 0, 24)
    ecra.text("{:.0f} %".format(h), 0, 44)
    ecra.show()
`

// ---------------- servidor web: LED + potenciómetro ----------------
const WEB_LED = `# ==========================================
#  Servidor web no ESP32 em MicroPython (socket)
#  Controla o LED (GPIO18) e mostra o potenciómetro (GPIO34).
#  Inicie a simulação e carregue em "Abrir página da placa".
# ==========================================
from machine import Pin, ADC
import json
import network
import socket
import time

led = Pin(18, Pin.OUT)
pot = ADC(Pin(34), atten=ADC.ATTN_11DB)

PAGINA = """<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ESP32 em MicroPython</title>
<style>
  body { font-family: system-ui, sans-serif; background: #000; color: #fff; text-align: center; padding: 24px; }
  a { display: inline-block; margin: 8px; padding: 12px 28px; border: 1px solid #fff; border-radius: 10px; color: #fff; text-decoration: none; }
  #pot { font-size: 48px; margin: 16px; }
</style></head><body>
<h2>LED: %s</h2>
<a href="/led?estado=1">Ligar</a><a href="/led?estado=0">Desligar</a>
<div id="pot">-- %%</div>
<script>setInterval(async () => {
  const r = await (await fetch('/estado')).json();
  document.getElementById('pot').textContent = r.pot + ' %%';
}, 1000)</script></body></html>"""

wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect("RoboLab", "12345678")
while not wifi.isconnected():
    time.sleep_ms(200)

servidor = socket.socket()
servidor.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
servidor.bind(("0.0.0.0", 80))
servidor.listen(5)
print("Servidor em http://" + wifi.ifconfig()[0])


def responde(cliente, corpo, tipo="text/html", estado="200 OK", extra=""):
    cliente.write("HTTP/1.1 {}\\r\\nContent-Type: {}\\r\\n{}Connection: close\\r\\n\\r\\n".format(estado, tipo, extra))
    cliente.write(corpo)


while True:
    cliente, de = servidor.accept()
    pedido = cliente.readline().decode().split(" ")
    while cliente.readline() not in (b"\\r\\n", b""):
        pass                            # restantes cabeçalhos
    caminho = pedido[1] if len(pedido) > 1 else "/"
    if caminho.startswith("/led"):
        led.value("estado=1" in caminho)
        print("GET /led ->", "ligado" if led.value() else "desligado")
        responde(cliente, "", estado="303 See Other", extra="Location: /\\r\\n")
    elif caminho == "/estado":
        responde(cliente, json.dumps({"led": led.value(), "pot": pot.read_u16() * 100 // 65535}), "application/json")
    else:
        responde(cliente, PAGINA % ("ligado" if led.value() else "desligado"))
    cliente.close()
`

export const MICROPYTHON = { iotMqttLed: MQTT_LED, iotMqttDht: MQTT_DHT, iotWebLed: WEB_LED }

// ---------------- ESP32-CAM: página com a câmara, flash e fotografias no cartão ----------------
const PAGINA = `<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ESP32-CAM</title>
<style>
  body { font-family: system-ui, sans-serif; background: #000; color: #fff; text-align: center; padding: 16px; }
  img { width: 100%; max-width: 640px; border-radius: 10px; background: #111; }
  button { margin: 10px 6px; padding: 12px 24px; border: 1px solid #fff; border-radius: 10px; background: #000; color: #fff; font-size: 16px; }
</style></head><body>
<h2>ESP32-CAM</h2>
<img id="foto" alt="Imagem da câmara"><br>
<button onclick="pede('/flash')">Flash</button>
<button onclick="pede('/guardar')">Guardar no cartão</button>
<p id="msg"></p>
<script>
const foto = document.getElementById('foto');
async function pede(u) { document.getElementById('msg').textContent = await (await fetch(u)).text(); }
// cada fotografia que chega pede a seguinte: vídeo em direto
foto.onload = () => setTimeout(nova, 50);
foto.onerror = () => setTimeout(nova, 1000);
function nova() { foto.src = 'foto?t=' + Date.now(); }
nova();
</script></body></html>`

const CAM_CPP = `// ==========================================
//  ESP32-CAM: página com a câmara em direto
//  - carregue em "Abrir página da placa" (globo, acima do Monitor Série)
//  - botão Flash: LED branco da placa (GPIO4)
//  - botão Guardar: fotografia no cartão microSD da placa (SD_MMC)
// ==========================================
#include "esp_camera.h"
#include <WiFi.h>
#include <WebServer.h>
#include "FS.h"
#include "SD_MMC.h"

const int FLASH = 4;
WebServer server(80);
bool temCartao = false;
int fotografias = 0;

const char PAGINA[] PROGMEM = R"html(${PAGINA})html";

// pinos da câmara na ESP32-CAM (modelo AI-Thinker)
bool ligarCamara() {
  camera_config_t config;
  config.pin_d0 = 5;  config.pin_d1 = 18; config.pin_d2 = 19; config.pin_d3 = 21;
  config.pin_d4 = 36; config.pin_d5 = 39; config.pin_d6 = 34; config.pin_d7 = 35;
  config.pin_xclk = 0;
  config.pin_pclk = 22;
  config.pin_vsync = 25;
  config.pin_href = 23;
  config.pin_sccb_sda = 26;
  config.pin_sccb_scl = 27;
  config.pin_pwdn = 32;
  config.pin_reset = -1;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_VGA;   // 640 x 480
  config.jpeg_quality = 12;            // 0 a 63: menor = melhor
  config.fb_count = 1;
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Falha na camara: 0x%x\\n", err);
    return false;
  }
  return true;
}

void enviarFoto() {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) {
    server.send(503, "text/plain", "sem imagem");
    return;
  }
  server.send_P(200, "image/jpeg", (const char *)fb->buf, fb->len);
  esp_camera_fb_return(fb);
}

void mudarFlash() {
  digitalWrite(FLASH, !digitalRead(FLASH));
  server.send(200, "text/plain", digitalRead(FLASH) ? "Flash ligado" : "Flash desligado");
}

void guardarFoto() {
  camera_fb_t *fb = temCartao ? esp_camera_fb_get() : NULL;
  if (!fb) {
    server.send(503, "text/plain", "sem cartao ou sem imagem");
    return;
  }
  String nome = "/foto" + String(++fotografias) + ".jpg";
  File f = SD_MMC.open(nome, FILE_WRITE);
  f.write(fb->buf, fb->len);
  f.close();
  Serial.printf("Guardada %s (%d bytes)\\n", nome.c_str(), (int)fb->len);
  esp_camera_fb_return(fb);
  server.send(200, "text/plain", "Guardada em " + nome);
}

void setup() {
  Serial.begin(115200);
  if (!ligarCamara()) return;
  Serial.println("Camara pronta");

  // 1 fio de dados: deixa livres o GPIO4 (flash), o 12 e o 13
  temCartao = SD_MMC.begin("/sdcard", true);
  Serial.println(temCartao ? "Cartao SD pronto" : "Sem cartao SD");
  pinMode(FLASH, OUTPUT);

  WiFi.begin("RoboLab", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(200);

  server.on("/", []() { server.send_P(200, "text/html", PAGINA); });
  server.on("/foto", enviarFoto);
  server.on("/flash", mudarFlash);
  server.on("/guardar", guardarFoto);
  server.begin();
  Serial.print("Pagina em http://");
  Serial.println(WiFi.localIP());
}

void loop() {
  server.handleClient();
  delay(2);
}
`

const CAM_PY = `# ==========================================
#  ESP32-CAM em MicroPython: página com a câmara em direto
#  - carregue em "Abrir página da placa" (globo, acima do Monitor Série)
#  - botão Flash: LED branco da placa (GPIO4)
#  - botão Guardar: fotografia no cartão microSD da placa
#  (numa placa verdadeira use um firmware com o módulo camera)
# ==========================================
from machine import Pin, SDCard
import camera
import network
import os
import socket
import time

flash = Pin(4, Pin.OUT, value=0)
fotografias = 0

PAGINA = """${PAGINA}"""

camera.init(0, format=camera.JPEG, framesize=camera.FRAME_VGA)   # 640 x 480
camera.quality(12)                      # 0 a 63: menor = melhor
print("Camara pronta")

try:
    os.mount(SDCard(slot=1, width=1), "/sd")
    print("Cartao SD pronto")
    tem_cartao = True
except OSError:
    print("Sem cartao SD")
    tem_cartao = False

wifi = network.WLAN(network.STA_IF)
wifi.active(True)
wifi.connect("RoboLab", "12345678")
while not wifi.isconnected():
    time.sleep_ms(200)

servidor = socket.socket()
servidor.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
servidor.bind(("0.0.0.0", 80))
servidor.listen(5)
print("Pagina em http://" + wifi.ifconfig()[0])


def responde(cliente, corpo, tipo="text/plain"):
    cliente.write("HTTP/1.1 200 OK\\r\\nContent-Type: {}\\r\\nContent-Length: {}\\r\\nConnection: close\\r\\n\\r\\n".format(tipo, len(corpo)))
    cliente.write(corpo)


def guardar():
    global fotografias
    if not tem_cartao:
        return "sem cartao"
    fotografias += 1
    nome = "/foto{}.jpg".format(fotografias)
    imagem = camera.capture()
    with open("/sd" + nome, "wb") as f:
        f.write(imagem)
    print("Guardada {} ({} bytes)".format(nome, len(imagem)))
    return "Guardada em " + nome


while True:
    cliente, de = servidor.accept()
    pedido = cliente.readline().decode().split(" ")
    while cliente.readline() not in (b"\\r\\n", b""):
        pass                            # restantes cabeçalhos
    caminho = pedido[1].split("?")[0] if len(pedido) > 1 else "/"
    try:
        if caminho == "/foto":
            responde(cliente, camera.capture(), "image/jpeg")
        elif caminho == "/flash":
            flash.value(not flash.value())
            responde(cliente, "Flash ligado" if flash.value() else "Flash desligado")
        elif caminho == "/guardar":
            responde(cliente, guardar())
        else:
            responde(cliente, PAGINA.encode(), "text/html; charset=utf-8")
    except OSError as e:
        print("pedido interrompido:", e)
    cliente.close()
`

// a placa de pé na borda de uma mesa pequena, a olhar ao longo da linha da pista oval
function buildCam() {
  const parts = [
    part('mesa', 'mesa', { pos: [85, 0, -16], config: { l: 12, w: 8, h: 7 } }),
    part('cam', 'esp32camMB', { parent: ['mesa', 'topo'], pos: [0, 2.6, 2], rot: [115, -90, 0], config: { usb: true }, sch: [0, 0] }),
  ]
  return { parts, wires: [] }
}

const once = (fn) => {
  let done = false
  return () => {
    if (!done) fn()
    done = true
  }
}
const pede = (path, got) => localNet().server?.enqueue({ method: 'GET', path, query: new URLSearchParams(), headers: {}, body: '', resolve: got })
const resposta = {}

export const PRESETS = {
  esp32camWeb: {
    name: 'ESP32-CAM: câmara em direto numa página web, flash e cartão SD',
    cat: 'ESP32',
    track: 'oval',
    build: buildCam,
    code: CAM_CPP,
    micropython: CAM_PY,
    scenario: {
      inputs: [
        { t0: 3.5, t1: 3.6, fn: once(() => ((resposta.foto = null), pede('/foto', (r) => (resposta.foto = r)))) },
        { t0: 4.5, t1: 4.6, fn: once(() => pede('/guardar', () => {})) },
      ],
      check: (S) => {
        const f = resposta.foto?.body
        const jpeg = f && f[0] === 0xff && f[1] === 0xd8
        const g = S.serial.match(/Guardada \/foto1\.jpg \((\d+) bytes\)/)
        return jpeg && g && /Pagina em http:\/\/192\.168\.4\.42/.test(S.serial) ? `página ativa; fotografia JPEG de ${f.length} bytes; ${g[0]}` : null
      },
    },
  },
}
