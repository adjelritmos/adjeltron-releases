#!/bin/bash
# Compila o MicroPython do simulador para WebAssembly (port/ → src/engine/sim/mpy/firmware/).
# Só é preciso quando se muda port/ ou a versão do MicroPython: os .wasm estão no repositório.
#   ./build.sh [esp32|rp2]...        (sem nada: os dois)
# Precisa de git, python3, make e do Emscripten (https://emscripten.org): emcc no PATH, ou EMSDK a
# apontar para a pasta do emsdk. Descarrega o MicroPython para WORK (omissão: ./.work, ignorada).
set -euo pipefail
VERSION=v1.29.0 # mudar também FIRMWARE em src/engine/sim/mpy/check.js
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../src/engine/sim/mpy/firmware"
WORK="${WORK:-$HERE/.work}"
MP="$WORK/micropython-$VERSION"

if ! command -v emcc >/dev/null; then
  [ -n "${EMSDK:-}" ] || { echo "falta o Emscripten: ponha o emcc no PATH ou defina EMSDK" >&2; exit 1; }
  # shellcheck disable=SC1091
  source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
fi
WASM_OPT="$(command -v wasm-opt || echo "$(dirname "$(command -v emcc)")/../bin/wasm-opt")"

# o make do MicroPython não aceita espaços no caminho
case "$MP" in *\ *) echo "WORK não pode ter espaços: WORK=/tmp/mpy $0" >&2; exit 1 ;; esac
if [ ! -d "$MP" ]; then
  mkdir -p "$WORK"
  git clone --depth 1 --branch "$VERSION" https://github.com/micropython/micropython "$MP"
  git -C "$MP" submodule update --init --depth 1 lib/axtls lib/micropython-lib
  make -C "$MP/mpy-cross"
fi
SOURCE_DATE_EPOCH="$(git -C "$MP" log -1 --format=%ct)" # data fixa: mesmo código, mesmo ficheiro
export SOURCE_DATE_EPOCH

PORT="$MP/ports/adjeltron"
mkdir -p "$PORT" "$OUT"
[ $# -gt 0 ] || set -- esp32 rp2
for board in "$@"; do
  rm -rf "${PORT:?}"
  cp -R "$HERE/port" "$PORT"
  # a 1.ª passagem em paralelo pode falhar em cabeçalhos ainda por gerar; a 2.ª acaba o trabalho
  make -C "$PORT" -j8 BOARD="$board" >/dev/null 2>&1 || make -C "$PORT" BOARD="$board"
  # asyncify: o simulador para o programa a meio (time.sleep, espera por um pino…) e continua depois
  "$WASM_OPT" "$PORT/build-$board/firmware.wasm" -o "$OUT/$board.wasm" \
    --enable-exception-handling --enable-bulk-memory --enable-mutable-globals --enable-sign-ext \
    --enable-nontrapping-float-to-int --enable-multivalue --enable-reference-types \
    --spill-pointers --asyncify --pass-arg=asyncify-imports@adj.idle -O2 --strip-debug --strip-producers
  echo "$board: $(wc -c <"$OUT/$board.wasm") bytes"
done
