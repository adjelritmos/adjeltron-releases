// Versão browser de engine/sim/mqtt-client.js: o browser não abre TCP.
//  - com servidor (app desktop ou backend): TCP pelo servidor (Bun.connect de desktop/net.js);
//  - sem servidor, ou se ele não conseguir (a dormir, endereço da rede local…): MQTT por WebSocket.
import { mqttConnect as realConnect } from '@engine/sim/mqtt-client.js'
import { desktopNet } from '../desktop/state.js'
import { wsConnect } from '../wsTransport.js'

export async function mqttConnect(opts) {
  if (!desktopNet()) return realConnect({ ...opts, connect: wsConnect })
  const tcp = await realConnect(opts)
  if (tcp.ok || tcp.state !== -2) return tcp // o broker respondeu (ou recusou): não insistir
  const ws = await realConnect({ ...opts, connect: wsConnect })
  return ws.ok || ws.state > 0 ? ws : { ...ws, error: `${tcp.error}; ${ws.error}` }
}
