#!/usr/bin/env node
// Pruebas de xi-0/con-servidor.js con un servidor HTTP de verdad en un repo temporal.
// Comprueba que levanta el servidor de la config, que el comando lo ve, que lo apaga al terminar, que
// devuelve la salida del comando y que corta si el servidor no responde.
// Uso: node pruebas/con-servidor.test.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'xi-0', 'con-servidor.js');
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'xi0-servidor-'));
execFileSync('git', ['init', '-q', repo]);
fs.mkdirSync(path.join(repo, '.claude', 'xi-0'), { recursive: true });
fs.mkdirSync(path.join(repo, '.xi-0', 'qa'), { recursive: true });
const puerto = 41000 + Math.floor(Math.random() * 2000);
const url = `http://127.0.0.1:${puerto}/`;
// El servidor tarda un poco en abrir el puerto, como uno de desarrollo.
fs.writeFileSync(path.join(repo, 'servidor.js'), `setTimeout(() => require('http').createServer((q, r) => r.end('hola')).listen(${puerto}, '127.0.0.1'), 800);\n`);
fs.writeFileSync(path.join(repo, 'mira.js'), `fetch('${url}').then((r) => r.text()).then((t) => { require('fs').writeFileSync('vio.txt', t); process.exit(Number(process.argv[2] || 0)); });\n`);
const config = (servidor) => fs.writeFileSync(path.join(repo, '.claude', 'xi-0', 'config.json'), JSON.stringify({ qa_visual: servidor ? { servidor } : {} }));
const correr = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: repo, encoding: 'utf8', timeout: 60000 });
const abierto = async () => { try { await fetch(url, { signal: AbortSignal.timeout(2000) }); return true; } catch { return false; } };

(async () => {
  const casos = [];
  const caso = (nombre, ok, detalle = '') => casos.push([nombre, ok, detalle]);

  config({ comando: 'node servidor.js', url, espera_s: 20 });
  let r = correr('--', 'node', 'mira.js');
  caso('el comando ve el servidor', r.status === 0 && fs.existsSync(path.join(repo, 'vio.txt')) && fs.readFileSync(path.join(repo, 'vio.txt'), 'utf8') === 'hola', r.stdout + r.stderr);
  caso('avisa que el servidor está listo', /Servidor listo/.test(r.stdout), r.stdout);
  caso('la salida del servidor queda en .xi-0/qa', fs.existsSync(path.join(repo, '.xi-0', 'qa', 'servidor.log')), '');
  await new Promise((res) => setTimeout(res, 1500));
  caso('apaga el servidor al terminar', !(await abierto()), 'el puerto sigue abierto');

  r = correr('--', 'node', 'mira.js', '7');
  caso('devuelve la salida del comando', r.status === 7, `salió con ${r.status}`);
  await new Promise((res) => setTimeout(res, 1500));
  caso('lo apaga también si el comando falla', !(await abierto()), 'el puerto sigue abierto');

  config({ comando: 'node -e "setTimeout(() => {}, 60000)"', url, espera_s: 3 });
  r = correr('--', 'node', 'mira.js');
  caso('corta si el servidor no responde', r.status === 3 && /no respondió/.test(r.stderr), r.stdout + r.stderr);

  config({ comando: 'node -e "process.exit(1)"', url, espera_s: 10 });
  r = correr('--', 'node', 'mira.js');
  caso('dice si el servidor terminó antes', r.status === 3 && /terminó antes/.test(r.stderr), r.stderr);

  config(null);
  r = correr('--', 'node', 'mira.js');
  caso('sin servidor en la config, error de config', r.status === 2 && /qa_visual/.test(r.stderr), r.stderr);
  r = correr();
  caso('sin comando, error de uso', r.status === 2 && /Uso/.test(r.stderr), r.stderr);

  let fallos = 0;
  for (const [nombre, ok, detalle] of casos) if (!ok) { fallos++; console.log(`FALLA  ${nombre}\n       ${String(detalle).trim().slice(0, 300)}`); }
  fs.rmSync(repo, { recursive: true, force: true });
  console.log(`${casos.length - fallos} de ${casos.length} casos bien${fallos ? `, ${fallos} con falla` : ''}.`);
  process.exit(fallos ? 1 : 0);
})();
