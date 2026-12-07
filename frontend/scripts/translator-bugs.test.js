// Ensaios do tradutor rápido (C++ → JavaScript) contra o comportamento real das placas:
// inteiros que dão a volta, char como número, texto dentro de "…" intacto, casts, ponteiros…
// Cada caso corre o corpo de setup() no Uno (arduino) e/ou no ESP32 e compara o Monitor Série.
//   bun scripts/translator-bugs.test.js            todos
//   bun scripts/translator-bugs.test.js char       só os casos com "char" no nome
import { plugin } from 'bun'
const R = decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/\/$/, '')
plugin({ name: 'alias', setup(b) { b.onResolve({ filter: /^@shared\// }, (a) => ({ path: R + '/shared/' + a.path.slice(8) })); b.onResolve({ filter: /^@engine\// }, (a) => ({ path: R + '/frontend/src/engine/' + a.path.slice(8) })) } })
const { compileFast } = await import(R + '/frontend/src/engine/compile-fast.js')
const { createEngine } = await import(R + '/frontend/src/engine/sim/engine.js')
const { getTrackModel } = await import(R + '/frontend/src/engine/sim/track.js')

// { n: nome, g: código global (opcional), c: corpo de setup(), uno / esp: linhas esperadas (println) }
const CASES = [
  // bug 1: inteiros dão a volta segundo o tipo e a placa
  { n: 'vetor e inteiro inicializado na mesma declaração', c: 'int e[9], n = 0; for (int i = 0; i < 9; i++) if (i % 2) e[n++] = i; int a[3], k = max(4, 7), z; Serial.println(n); Serial.println(e[2]); Serial.println(k); Serial.println(z);', uno: ['4', '5', '7', '0'], esp: ['4', '5', '7', '0'] },
  { n: 'int++ no limite', c: 'int a = 32767; a++; Serial.println(a);', uno: ['-32768'], esp: ['32768'] },
  { n: 'byte += 10', c: 'byte b = 250; b += 10; Serial.println(b);', uno: ['4'], esp: ['4'] },
  { n: 'unsigned int --', c: 'unsigned int u = 0; u--; Serial.println(u);', uno: ['65535'], esp: ['4294967295'] },
  { n: 'int = 200*200', c: 'int x = 200 * 200; Serial.println(x);', uno: ['-25536'], esp: ['40000'] },
  { n: 'print 300*300', c: 'Serial.println(300 * 300);', uno: ['24464'], esp: ['90000'] },
  { n: 'uint8_t 200+100', c: 'uint8_t a = 200; a = a + 100; Serial.println(a);', uno: ['44'], esp: ['44'] },
  { n: 'int8_t 100+100', c: 'int8_t a = 100; a += 100; Serial.println(a);', uno: ['-56'], esp: ['-56'] },
  { n: 'long overflow', c: 'long l = 2147483647; l = l + 1; Serial.println(l);', uno: ['-2147483648'], esp: ['-2147483648'] },
  { n: 'unsigned long +1', c: 'unsigned long m = 4294967295UL; m = m + 1; Serial.println(m);', uno: ['0'], esp: ['0'] },
  { n: 'int16_t / uint32_t', c: 'int16_t s = 32767; s++; uint32_t w = 0; w--; Serial.println(s); Serial.println(w);', uno: ['-32768', '4294967295'], esp: ['-32768', '4294967295'] },
  { n: 'pós-incremento devolve o valor antigo', c: 'byte k = 255; byte j = k++; Serial.println(j); Serial.println(k);', uno: ['255', '0'] },
  { n: 'pré-incremento', c: 'byte k = 255; Serial.println(++k);', uno: ['0'] },
  { n: 'vetor de byte ++', c: 'byte v[3] = {255, 1, 2}; v[0]++; v[1] += 255; Serial.println(v[0]); Serial.println(v[1]);', uno: ['0', '0'] },
  { n: 'int global e local', g: 'int g = 32000;', c: 'g += 1000; Serial.println(g);', uno: ['-32536'] },
  { n: 'cast (byte)', c: 'int v = 300; Serial.println((byte)v);', uno: ['44'] },
  // bug 40: contador byte num for termina
  { n: 'for com byte dá a volta', c: 'int n = 0; for (byte k = 250; k != 4; k++) n++; Serial.println(n); Serial.println("done");', uno: ['10', 'done'] },
  // bug 8: unsigned long sem sinal na subtração
  { n: 'unsigned long t1 - t0', c: 'unsigned long t0 = 4294967290UL, t1 = 5; Serial.println(t1 - t0);', uno: ['11'], esp: ['11'] },
  { n: 'millis() - last >= intervalo', c: 'unsigned long last = millis() + 1000; if (millis() - last >= 500) Serial.println("sim"); else Serial.println("nao");', uno: ['sim'] },
  // bug 2: char como número
  { n: 'char ++', c: "char c = 'a'; c++; Serial.println(c);", uno: ['b'], esp: ['b'] },
  { n: 'char += 2', c: "char d = 'a'; d += 2; Serial.println(d);", uno: ['c'] },
  { n: 'char = char + 1', c: "char g = 'A'; g = g + 1; Serial.println(g);", uno: ['B'] },
  { n: 'char de número', c: 'char h = 66; Serial.println(h);', uno: ['B'] },
  { n: 'int de char', c: "char c = 'a'; int x = c + 1; Serial.println(x);", uno: ['98'] },
  { n: 'char em for', c: "for (char c = 'a'; c <= 'c'; c++) Serial.print(c); Serial.println();", uno: ['abc'] },
  // bug 3: texto dentro de literais intacto
  { n: 'texto com tipos', c: 'Serial.println("int overflow"); Serial.println("(int)-2.7");', uno: ['int overflow', '(int)-2.7'] },
  { n: 'texto com /=', c: 'int x = 10; Serial.println("x /= 2"); x /= 2; Serial.println(x);', uno: ['x /= 2', '5'] },
  { n: 'texto com chamadas', g: 'int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }', c: 'Serial.print("fact(5)="); Serial.println(fact(5)); Serial.println("delay(5) sizeof(int)");', uno: ['fact(5)=120', 'delay(5) sizeof(int)'] },
  { n: 'texto com PROGMEM e #define', c: 'Serial.println("PROGMEM; A::B; #define X 1");', uno: ['PROGMEM; A::B; #define X 1'] },
  // bug 13: divisão inteira com o mesmo nome float noutra função
  { n: 'nome float noutra função', g: 'float half(float val) { return val / 2; }', c: 'int val = 7; int h = val / 2; Serial.println(h); Serial.println(half(7));', uno: ['3', '3.50'] },
  // bug 14: casts funcionais
  { n: 'int(x) long(x) byte(x)', c: 'float v = 2.7; int a = int(v); long b = long(-v); byte c = byte(300); Serial.println(a); Serial.println(b); Serial.println(c);', uno: ['2', '-2', '44'] },
  { n: 'float(x)', c: 'int i = 7; Serial.println(float(i) / 2);', uno: ['3.50'] },
  // bug 7: round e (int)
  { n: 'round(-2.5) e (int)-2.7', c: 'Serial.println(round(-2.5)); Serial.println((int)-2.7); Serial.println(round(2.5));', uno: ['-3', '-2', '3'] },
  // bug 15: parâmetros ponteiro
  { n: 'ponteiro int *p', g: 'void incp(int *p) { (*p)++; *p += 10; }', c: 'int v = 1; incp(&v); Serial.println(v);', uno: ['12'] },
  { n: 'ponteiro para vetor continua', g: 'int soma(int *a, int n) { int s = 0; for (int i = 0; i < n; i++) s += a[i]; return s; }', c: 'int t[3] = {1, 2, 3}; Serial.println(soma(t, 3));', uno: ['6'] },
  // bug 20: função int devolve inteiro
  { n: 'sobrecarga int', g: 'int over(int a) { return 1; }\nint over(float a) { return 2; }', c: 'Serial.println(over(1.5f));', uno: ['2'] },
  { n: 'return int trunca', g: 'int f() { return 2.7; }', c: 'Serial.println(f());', uno: ['2'] },
  // bug 24: float de 32 bits
  { n: 'float 32 bits', c: 'float f = 16777217.0; Serial.println(f, 1); float s = 0; for (int i = 0; i < 10000; i++) s += 0.1; Serial.println(s, 4);', uno: ['16777216.0', '999.9029'] },
  // bug 25: divisão inteira por zero
  { n: 'divisão por zero', c: 'int a = 5, b = 0; Serial.println(a / b); Serial.println(a % b);', uno: ['-1', '5'] },
  // bug 43: sizeof
  { n: 'sizeof(long) sizeof(double)', c: 'Serial.println(sizeof(long)); Serial.println(sizeof(double)); Serial.println(sizeof(int));', uno: ['4', '4', '2'], esp: ['4', '8', '4'] },
  // bug 45: leitura fora dos limites dá um número
  { n: 'vetor fora dos limites', c: 'int arr[5]; int i = 7; Serial.println(arr[i]);', uno: ['0'] },
  // regressões: coisas que já funcionavam
  { n: 'int division normal', c: 'int a = 7, b = 2; Serial.println(a / b); Serial.println(-7 % 3); Serial.println(7.0 / 2);', uno: ['3', '-1', '3.50'] },
  { n: 'String concat', c: 'String s = "a"; s += 1; s += \'b\'; Serial.println(s); char c = \'x\'; Serial.println(String(c) + "y");', uno: ['a1b', 'xy'] },
  { n: 'Serial.read em int', c: 'int x = Serial.read(); Serial.println(x);', uno: ['-1'] },
  { n: 'unsigned long millis', c: 'unsigned long t = millis(); delay(20); Serial.println(millis() - t >= 20 ? "ok" : "no");', uno: ['ok'] },
  { n: 'bool', c: 'bool b = 5; b = !b; Serial.println(b);', uno: ['0'] },
  { n: 'switch char', c: "char c = 'b'; switch (c) { case 'a': Serial.println(1); break; case 'b': Serial.println(2); break; }", uno: ['2'] },
  { n: 'struct membro', g: 'struct P { int x; byte y; };', c: 'P p; p.x = 3; p.y = 4; p.x++; Serial.println(p.x + p.y);', uno: ['8'] },
  { n: 'classe com membro', g: 'class C { public: int n; C() { n = 0; } void inc() { n++; } };\nC c;', c: 'c.inc(); c.inc(); Serial.println(c.n);', uno: ['2'] },
  { n: 'referência', g: 'void dobra(int &r) { r *= 2; }', c: 'int v = 21; dobra(v); Serial.println(v);', uno: ['42'] },
  { n: 'volatile e static', g: 'volatile int cont = 0;\nint passo() { static byte k = 254; k++; return k; }', c: 'cont++; cont += 2; passo(); Serial.println(cont); Serial.println(passo());', uno: ['3', '0'] },
  { n: 'char de String e char[]', c: 'String s = "Ola"; char c = s[0]; char buf[8]; strcpy(buf, "ab"); Serial.println(c); Serial.println(buf); c++; Serial.println(c);', uno: ['O', 'ab', 'P'] },
  { n: 'enum e classe com nome repetido', g: 'enum Cor { VERMELHO, VERDE };\nclass Led { public: int pin; Led(int p) { pin = p; } };\nLed led(13);\nfloat pin = 2.5;', c: 'Cor k = VERDE; if (k == VERDE) Serial.println(led.pin); Serial.println(pin);', uno: ['13', '2.50'] },
  { n: 'ternário e atribuição encadeada', c: 'int a, b; a = b = 40000; byte c = a < 0 ? 300 : 1; Serial.println(a); Serial.println(c);', uno: ['-25536', '44'] },
  // &c de um char (sscanf "%c"): o & é o endereço, não um "e" bit a bit (dava erro em execução)
  { n: 'sscanf com %c num char e & bit a bit', c: 'char t = \' \'; float v = 0; int n = sscanf("c,100.5", "%c,%f", &t, &v); Serial.println(n); Serial.println(t); Serial.println(v, 1); char k = \'a\'; Serial.println(k & 0x0F);', uno: ['2', 'c', '100.5', '1'] },
  // char numa conta fora de uma atribuição: entra como o código (int), como em C++; String + char junta texto
  { n: 'char em contas no print e no if', c: 'char k = \'a\'; String s = "x"; s += k; Serial.println(k + 1); Serial.println(k * 2); Serial.println(~k); if (k > 96) Serial.println("maior"); Serial.println(s + k); Serial.println((char)(k + 1));', uno: ['98', '194', '-98', 'maior', 'xaa', 'b'] },
  // declarações antecipadas (struct X; class Y;) antes da definição: C++ válido
  { n: 'declaração antecipada de struct e class', g: 'struct Ponto; class Robo;\nstruct Ponto { int x; int y; };\nclass Robo { public: int v; Robo() { v = 7; } };\nPonto p; Robo r;', c: 'p.x = 3; p.y = 4; Serial.println(p.x + p.y + r.v);', uno: ['14'] },
  // declarações extern (como no Vocab_US_Large.h da Talkie): só anunciam o nome
  { n: 'declarações extern', g: 'extern const uint8_t tabela[] PROGMEM;\nextern int x;\nextern void f();\nconst uint8_t tabela[] PROGMEM = {5, 6};\nint x = 3;\nvoid f() { x++; }', c: 'f(); Serial.println(x + pgm_read_byte(&tabela[1]));', uno: ['10'] },
  { n: 'float normal', c: 'float t = 25.3; Serial.println(t); double d = 1.0 / 3; Serial.println(d, 6);', uno: ['25.30', '0.333333'] },
]

const only = process.argv.slice(2)
const run = (c, board) => {
  const code = `${c.g || ''}\nvoid setup() {\nSerial.begin(9600);\n${c.c}\n}\nvoid loop() {}\n`
  const r = compileFast(code, { board, lint: false })
  if (!r.ok) return 'ERRO: ' + r.diagnostics.map((d) => d.message).join(' | ')
  let out = ''
  const engine = createEngine({ parts: [{ id: 'mcu', type: board, pos: [0, 0, 0], config: { usb: true } }], wires: [], code, compiled: r.js, track: getTrackModel('mesa'), inputs: {}, onSerial: (t, lv) => (out += lv ? '' : t) })
  for (let ms = 0; ms < 300; ms += 10) engine.advance(0.01, 1e9)
  return out.replace(/\r/g, '').trimEnd()
}
let bad = 0
for (const c of CASES) {
  if (only.length && !only.some((o) => c.n.includes(o))) continue
  for (const [board, exp] of [['arduino', c.uno], ['esp32', c.esp]]) {
    if (!exp) continue
    const got = run(c, board)
    const ok = got === exp.join('\n')
    if (!ok) bad++
    console.log(`${ok ? '  ✔' : '  ✘'} [${board}] ${c.n}${ok ? '' : `\n      esperado: ${JSON.stringify(exp.join('\n'))}\n      obtido:   ${JSON.stringify(got)}`}`)
  }
}
console.log(bad ? `\n${bad} caso(s) falharam` : '\nTODOS OS CASOS OK')
process.exit(bad ? 1 : 0)
