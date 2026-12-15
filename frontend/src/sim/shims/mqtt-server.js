// Versão browser de engine/sim/mqtt-server.js.
//  - site: localhost:1883 é o broker dentro do browser (engine/sim/mqtt.js); qualquer outro
//    endereço (ou porta local, ex.: um Mosquitto com WebSocket na 9001) é um broker verdadeiro;
//  - app desktop: o servidor Rust abre as portas (TCP 1883 / WS 9001) e entrega as ligações ao
//    worker (desktop/net.js), que corre o protocolo MQTT do mqtt-server.js verdadeiro.
import * as real from '@engine/sim/mqtt-server.js'
import { desktopNet } from '../desktop/state.js'

export const mqttInfo = real.mqttInfo
export const isLocalHost = real.isLocalHost
export const createConnection = real.createConnection // MicroPython (mpy/net.js): o broker em bytes
export const usesInternalBroker = (h, p) => {
  // sem broker de rede (site, com ou sem backend)
  if (!desktopNet() || !mqttInfo.tcpPort) return real.isLocalHost(h) && (Number(p) || 1883) === 1883
  return real.usesInternalBroker(h, p)
}
export const startMqttServer = () => null
export const mqttWs = { upgrade: () => false, open() {}, message() {}, close() {} }
export const handleMqttApi = () => null
