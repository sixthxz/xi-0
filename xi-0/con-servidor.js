#!/usr/bin/env node
// Corre un comando con el servidor de desarrollo del proyecto levantado, y lo apaga al terminar.
//
// La QA visual necesita el servidor vivo mientras toma capturas. Un compañero no puede dejarlo en segundo plano
// (el guardián lo niega con "reglas": 4: no le llega el aviso y se queda parado), así que este script lo hace
// todo en una llamada en primer plano: levanta el servidor, espera a que responda, corre el comando y lo apaga.
// Antes QA tuvo que escribir su propio script para esto (issue 46).
//
// El servidor sale de la config del repo, que solo cambia la sesión principal:
//   "qa_visual": { "servidor": { "comando": "pnpm dev -p 3100", "url": "http://localhost:3100/login", "espera_s": 120 } }
// Lo que va después de -- lo revisa el guardián contra la lista de comandos del equipo, como si corriera solo.
//
// Uso (en el worktree de la tarea, con timeout de hasta 600000):
//   node ~/.claude/xi-0/con-servidor.js -- <comando>
// Salida: la del comando · 2 error de uso o de config · 3 el servidor no respondió a tiempo.
// La salida del servidor queda en .xi-0/qa/servidor.log (o en la carpeta temporal si no hay .xi-0/qa).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');

const args = process.argv.slice(2);
const corte = args.indexOf('--');
const comando = corte >= 0 ? args.slice(corte + 1).join(' ') : '';
const cwd = process.cwd();
require('./anotar.js').alFallar('con-servidor.js', cwd);
const salir = (codigo, msg) => { if (msg) (codigo === 0 ? console.log : console.error)(msg); process.exit(codigo); };
if (!comando) salir(2, 'Uso: node con-servidor.js -- <comando>');

let raiz;
try {
  raiz = path.dirname(execFileSync('git', ['-c', 'safe.directory=*', '-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
} catch { salir(2, 'No es un repo de git: corre esto dentro del worktree de la tarea.'); }
let cfg = null;
try { cfg = JSON.parse(fs.readFileSync(path.join(raiz, '.claude', 'xi-0', 'config.json'), 'utf8').replace(/^﻿/, '')); } catch { /* sin config */ }
const srv = (cfg && cfg.qa_visual && cfg.qa_visual.servidor) || null;
if (!srv || !srv.comando || !srv.url) salir(2, 'La config no tiene "qa_visual": { "servidor": { "comando": "...", "url": "..." } }. Pídeselo a xi-0: la config solo la cambia la sesión principal.');
const espera = Number(srv.espera_s) || 120;

const dirLog = fs.existsSync(path.join(cwd, '.xi-0', 'qa')) ? path.join(cwd, '.xi-0', 'qa') : os.tmpdir();
const log = path.join(dirLog, 'servidor.log');
const fd = fs.openSync(log, 'w');
const windows = process.platform === 'win32';
// En Linux y macOS el servidor va en su propio grupo de procesos, para apagarlo con todos sus hijos.
const servidor = spawn(srv.comando, { cwd, shell: true, stdio: ['ignore', fd, fd], detached: !windows, windowsHide: true });
let vivo = true;
servidor.on('exit', () => { vivo = false; });

function apagar() {
  if (!vivo) return;
  try {
    if (windows) spawnSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-servidor.pid, 'SIGTERM');
  } catch { /* ya terminó */ }
}
process.on('exit', apagar);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { apagar(); process.exit(130); });

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function responde() {
  try {
    const r = await fetch(srv.url, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    return r.status < 500;
  } catch { return false; }
}

(async () => {
  const fin = Date.now() + espera * 1000;
  let listo = false;
  while (Date.now() < fin && vivo) {
    if (await responde()) { listo = true; break; }
    await dormir(1000);
  }
  if (!listo) {
    apagar();
    const cola = fs.readFileSync(log, 'utf8').split('\n').slice(-15).join('\n');
    salir(3, `El servidor (${srv.comando}) no respondió en ${srv.url} ${vivo ? `en ${espera} s` : 'y terminó antes'}. Últimas líneas de ${log}:\n${cola}`);
  }
  console.log(`Servidor listo en ${srv.url} (salida en ${log}).`);
  const r = spawnSync(comando, { cwd, shell: true, stdio: 'inherit' });
  apagar();
  salir(r.status === null ? 1 : r.status);
})();
