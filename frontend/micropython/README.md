# MicroPython do simulador

O interpretador verdadeiro do MicroPython (v1.29.0) compilado para WebAssembly. `port/` é uma porta do
MicroPython como as oficiais (`ports/esp32`, `ports/rp2`): os módulos `machine`, `network`, `socket`,
`camera`… têm a interface das placas, mas em vez do hardware chamam o simulador.

| Pasta | Conteúdo |
|---|---|
| `port/*.c`, `*.inc` | `machine` (pinos, PWM, ADC, I2C, SPI, UART, Timer, WDT), tempo, threads, sockets |
| `port/modadj.c` | módulo `_adj`: as chamadas ao simulador feitas em Python |
| `port/modules/` | módulos em Python gravados no firmware: comuns, do ESP32 e do RP2040 |
| `build.sh` | compila e escreve `src/engine/sim/mpy/firmware/esp32.wasm` e `rp2.wasm` |

O lado do simulador está em `src/engine/sim/mpy/` (`vm.js`: WebAssembly e relógio; `runner.js`: pinos e
barramentos; `calls.js`: câmara, Wi-Fi, NVS, I2S…; `net.js`: rede; `pio.js`: PIO).

Os `.wasm` estão no repositório. Só é preciso recompilar quando se muda `port/`:

```bash
# com o Emscripten instalado (emcc no PATH, ou EMSDK=/caminho/do/emsdk)
WORK=/tmp/mpy ./build.sh          # WORK: pasta sem espaços no caminho
cd .. && bun run check:micropython
```

Licenças do código incluído: `src/engine/sim/mpy/firmware/LICENSE.txt`.
