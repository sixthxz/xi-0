#!/usr/bin/env node
// Pruebas del guardián: le pasa eventos de hook sintéticos y compara la decisión.
// Uso: node pruebas/guardian.test.js [ruta a guardian.js]
// Crea un repo git temporal con una config de ejemplo; no toca ningún repo real.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const GUARDIAN = path.resolve(process.argv[2] || path.join(__dirname, '..', 'xi-0', 'hooks', 'guardian.js'));
const EJEMPLO = path.join(__dirname, '..', 'xi-0', 'config.ejemplo.json');

const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'xi0-prueba-'));
execFileSync('git', ['init', '-q', repo]);
fs.mkdirSync(path.join(repo, '.claude', 'xi-0'), { recursive: true });
const cfg = JSON.parse(fs.readFileSync(EJEMPLO, 'utf8'));
cfg.remoto = { push: true, remote_permitido: 'fork', pr: true, repo_pr: 'yo/fork', merge: false };
fs.writeFileSync(path.join(repo, '.claude', 'xi-0', 'config.json'), JSON.stringify(cfg));

const ACTIVAS = {
  ninguna: null,
  reglas2: { tarea: 't1', reglas: 2 },
  chica: { tarea: 't1', reglas: 3, tamano: 'chica', fases: [] },
  medianaYunque: { tarea: 't1', reglas: 3, tamano: 'mediana', fases: ['yunque'] },
  medianaMeridiano: { tarea: 't1', reglas: 3, tamano: 'mediana', fases: ['meridiano'] },
  // Con la copia de la tarea declarada (aquí, el mismo repo de prueba).
  chicaCopia: { tarea: 't1', reglas: 3, tamano: 'chica', fases: [], worktree_tarea: repo },
  medianaCopia: { tarea: 't1', reglas: 3, tamano: 'mediana', fases: ['yunque'], worktree_tarea: repo },
  reglas2Copia: { tarea: 't1', reglas: 2, worktree_tarea: repo },
  // Reglas 4: .xi-0/ no se publica ni entra en el commit único.
  r4Yunque: { tarea: 't1', reglas: 4, tamano: 'mediana', fases: ['yunque'], rama: 'tarea/t1', worktree_tarea: repo },
  r4Chica: { tarea: 't1', reglas: 4, tamano: 'chica', fases: [], rama: 'tarea/t1', worktree_tarea: repo },
  revisar: { tarea: 't1', reglas: 4, tamano: 'chica', fases: [], modo: 'revisar', rama: 'tarea/t1', worktree_tarea: repo },
  r3Yunque: { tarea: 't1', reglas: 3, tamano: 'mediana', fases: ['yunque'], rama: 'tarea/t1', worktree_tarea: repo },
  medianaAmbas: { tarea: 't1', reglas: 3, tamano: 'mediana', fases: ['yunque', 'meridiano'] },
  r4Meridiano: { tarea: 't1', reglas: 4, tamano: 'mediana', fases: ['meridiano'], rama: 'tarea/t1', worktree_tarea: repo },
};
// Otro repo con xi-0 activado (ruta con espacio, como "Git Projects") y uno sin xi-0, para los comandos que actúan fuera.
const otro = fs.mkdtempSync(path.join(os.tmpdir(), 'xi0 otro-'));
execFileSync('git', ['init', '-q', otro]);
fs.mkdirSync(path.join(otro, '.claude', 'xi-0'), { recursive: true });
fs.writeFileSync(path.join(otro, '.claude', 'xi-0', 'config.json'), JSON.stringify({ ...cfg, remoto: { push: true, remote_permitido: 'origin', pr: true, repo_pr: 'yo/otro', merge: false } }));
const sinXi0 = fs.mkdtempSync(path.join(os.tmpdir(), 'xi0-sin-'));
execFileSync('git', ['init', '-q', sinXi0]);
const q = JSON.stringify;
// Un worktree con node_modules enlazado (junction en Windows) al de otra carpeta, como lo deja enlazar.js.
const enl = path.join(repo, 'wt-enlazado');
fs.mkdirSync(path.join(repo, 'nm-original', 'pkg'), { recursive: true });
fs.mkdirSync(enl, { recursive: true });
fs.symlinkSync(path.join(repo, 'nm-original'), path.join(enl, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', ...a], { stdio: 'ignore' });
const hayRama = (r) => { try { git('rev-parse', '--verify', '-q', r); return true; } catch { return false; } };
const QA_COMPLETO = 'pruebas: npm test, 12 pasan\nrevision: aprobado\nvisual: no aplica\nvalidez: aprobado (1/1 criterios)\n';
const cierreQA = ['TaskCompleted', { task_title: 'qa' }];
const palabras = (n) => Array(n).fill('palabra').join(' ');
const msg = (to, message) => ['SendMessage', { to, message }];
const bash = (command, extra) => ['Bash', { command, ...extra }];
const agente = (subagent_type, name) => ['Agent', { subagent_type, name: name || '', prompt: 'p' }];
const PASA = 'pasa';
const escribir = (...partes) => ['Write', { file_path: path.join(...partes), content: 'x' }];
const HOME = path.join(os.homedir(), '.claude');

// [nombre, tarea activa, quién llama (null = xi-0), [herramienta, entrada], PASA o regex del motivo, preparación previa]
const CASOS = [
  // --- Mensajes: como siempre con reglas 2 ---
  ['xi-0 no ordena a un equipo', 'reglas2', null, msg('prisma', 'haz el cambio'), /saltándose a su líder de fase/],
  ['xi-0 sí puede cerrar a un equipo', 'reglas2', null, msg('prisma', 'cierra ya'), PASA],
  ['un equipo no escribe a xi-0', 'reglas2', 'prisma', msg('team-lead', 'entrega lista'), /no tiene línea con xi-0/],
  ['un equipo escribe a su fase', 'reglas2', 'prisma', msg('yunque', 'entrega lista'), PASA],
  ['ficha de más de 180 palabras', 'reglas2', 'prisma', msg('yunque', palabras(190)), /Ficha demasiado larga/],
  ['equipos sin línea', 'reglas2', 'prisma', msg('codice', 'hola'), /no tiene línea con codice/],
  // --- Mensajes: tarea chica (sin líderes de fase) ---
  ['chica: xi-0 encarga directo', 'chica', null, msg('prisma', 'haz el cambio'), PASA],
  ['chica: el equipo reporta a xi-0', 'chica', 'prisma', msg('team-lead', 'entrega lista'), PASA],
  ['chica: QA reporta a xi-0', 'chica', 'argos', msg('team-lead', 'qa ok'), PASA],
  ['chica: ficha directa de 240 palabras', 'chica', 'prisma', msg('team-lead', palabras(240)), PASA],
  ['chica: ficha directa de 260 palabras', 'chica', 'prisma', msg('team-lead', palabras(260)), /Ficha demasiado larga \(260 palabras, máximo 250\)/],
  ['chica: la fase no está activa', 'chica', 'prisma', msg('yunque', 'entrega lista'), /yunque no está activo/],
  ['chica: equipos sin línea siguen negados', 'chica', 'prisma', msg('codice', 'hola'), /no tiene línea con codice/],
  // --- Mensajes: mediana con una sola fase activa ---
  ['mediana: con su fase activa, pasa por ella', 'medianaYunque', 'prisma', msg('team-lead', 'entrega'), /no tiene línea con xi-0/],
  ['mediana: xi-0 no se salta una fase activa', 'medianaYunque', null, msg('prisma', 'haz el cambio'), /saltándose a su líder de fase/],
  ['mediana: equipo de una fase inactiva reporta a xi-0', 'medianaYunque', 'argos', msg('team-lead', 'qa ok'), PASA],
  // --- Lanzar agentes ---
  ['xi-0 lanza a un líder', 'chica', null, agente('prisma', 'prisma'), PASA],
  ['xi-0 no lanza ligeros', 'reglas2', null, agente('prisma-ligero', 'x'), /solo lanza líderes/],
  ['un equipo lanza su ligero', 'reglas2', 'prisma', agente('prisma-ligero'), PASA],
  ['chica: sin ligeros', 'chica', 'prisma', agente('prisma-ligero'), /Tarea chica/],
  ['mediana: con ligeros', 'medianaMeridiano', 'forja', agente('forja-ligero'), PASA],
  // --- Remotos: con Yunque (o sin tarea) ---
  ['Yunque sube la rama', 'reglas2', 'yunque', bash('git push fork tarea/t1'), PASA],
  ['Faro no sube si está Yunque', 'reglas2', 'faro', bash('git push fork tarea/t1'), /Solo Yunque sube/],
  ['sin tarea activa también aplica', 'ninguna', 'faro', bash('git push fork tarea/t1'), /Solo Yunque sube/],
  ['Yunque abre el PR', 'medianaYunque', 'yunque', bash('gh pr create -R yo/fork --fill'), PASA],
  ['Faro no abre el PR si está Yunque', 'medianaYunque', 'faro', bash('gh pr create -R yo/fork --fill'), /Solo Yunque abre/],
  ['nunca a main', 'reglas2', 'yunque', bash('git push fork main'), /Nunca push a main/],
  ['nunca forzado', 'reglas2', 'yunque', bash('git push -f fork tarea/t1'), /push forzado/],
  ['solo el remoto permitido', 'reglas2', 'yunque', bash('git push origin tarea/t1'), /Solo se permite push al remoto/],
  ['merge desactivado', 'reglas2', 'faro', bash('gh pr merge 3'), /merge está desactivado/],
  // --- Remotos: sin Yunque publica Faro ---
  ['chica: Faro sube la rama', 'chica', 'faro', bash('git push fork tarea/t1'), PASA],
  ['chica: Faro abre el PR', 'chica', 'faro', bash('gh pr create -R yo/fork --fill'), PASA],
  ['chica: Faro, PR sin -R', 'chica', 'faro', bash('gh pr create --fill'), /debe llevar -R yo\/fork/],
  ['chica: Faro, nunca a main', 'chica', 'faro', bash('git push fork main'), /Nunca push a main/],
  ['chica: Faro, nunca forzado', 'chica', 'faro', bash('git push -f fork tarea/t1'), /push forzado/],
  ['chica: un ligero de Faro no sube', 'chica', 'faro-ligero', bash('git push fork tarea/t1'), /Solo Faro sube/],
  ['chica: Yunque ya no sube', 'chica', 'yunque', bash('git push fork tarea/t1'), /Solo Faro sube/],
  ['chica: un constructor no sube', 'chica', 'prisma', bash('git push fork tarea/t1'), /Solo Faro sube/],
  ['chica: xi-0 no abre el PR', 'chica', null, bash('gh pr create -R yo/fork --fill'), /Solo Faro abre/],
  // --- Sin tarea abierta: la sesión principal abre el PR de su propia rama ---
  ['sin tarea: xi-0 abre el PR', 'ninguna', null, bash('gh pr create -R yo/fork --fill'), PASA],
  ['sin tarea: xi-0, PR sin -R', 'ninguna', null, bash('gh pr create --fill'), /debe llevar -R yo\/fork/],
  ['sin tarea: un equipo no abre el PR', 'ninguna', 'faro', bash('gh pr create -R yo/fork --fill'), /Solo Yunque abre/],
  ['sin tarea: xi-0 no sube a main', 'ninguna', null, bash('git push fork main'), /Nunca push a main/],
  ['sin tarea: xi-0 no une el PR', 'ninguna', null, bash('gh pr merge 1 -R yo/fork'), /merge está desactivado|Solo DevOps/],
  ['reglas 2: xi-0 no abre el PR', 'reglas2', null, bash('gh pr create -R yo/fork --fill'), /Solo Yunque abre/],
  ['git no reconoce el repo: las reglas siguen', 'reglas2', 'egida', bash('npm publish x'), /no puede ejecutar "npm publish/, { sinGit: true }],
  ['git no reconoce el repo: las carpetas siguen', 'reglas2', 'prisma', escribir(repo, 'api', 'x.cs'), /no es dueño/, { sinGit: true }],
  // --- Comandos: comillas, asignaciones y redirecciones (bloqueos falsos vistos en una tarea real) ---
  ['comillas: apóstrofo dentro de dobles', 'reglas2', 'egida', bash(`grep "don't" a.md | grep 'x|y'`), PASA],
  ['comillas: barra dentro de simples', 'reglas2', 'egida', bash(`grep -rn 'a|b' "docs/it's" | wc -l`), PASA],
  ['comillas: lo de fuera se sigue revisando', 'reglas2', 'egida', bash(`grep "don't" a.md | npm publish 'x'`), /no puede ejecutar "npm publish/],
  ['comillas: sin cerrar no esconde nada', 'reglas2', 'egida', bash(`grep "abc a.md; npm publish`), /no puede ejecutar "npm publish/],
  ['asignación sola', 'reglas2', 'egida', bash('F="notas de qa.md"\ncat "$F"'), PASA],
  ['asignación con un comando dentro', 'reglas2', 'egida', bash('F=$(npm publish x)\ncat "$F"'), /no puede ejecutar/],
  ['redirección 2>&1 con expresión anclada', 'reglas2', 'egida', bash("sed -n '1,5p' a.md 2>&1"), PASA],
  ['redirección a /dev/null', 'reglas2', 'egida', bash("sed -n '1,5p' a.md > /dev/null 2>&1"), PASA],
  ['un líder de fase filtra la salida de git', 'reglas2', 'meridiano', bash('git log --oneline | tail -12'), PASA],
  ['un líder de fase no corre otra cosa', 'reglas2', 'meridiano', bash('git log --oneline | npm test'), /no puede ejecutar "npm test/],
  ['mediana sin Yunque: Faro sube', 'medianaMeridiano', 'faro', bash('git push fork tarea/t1'), PASA],
  // --- Remotos: el push se reconoce esté escrito como esté ---
  ['push: git -C no lo esconde', 'reglas2', 'yunque', bash('git -C . push fork main'), /Nunca push a main/],
  ['push: git -c no lo esconde', 'reglas2', 'yunque', bash('git -c a=b push fork tarea/t1 --force'), /push forzado/],
  ['push: main entre comillas', 'reglas2', 'yunque', bash('git push fork "main"'), /Nunca push a main/],
  ['push: destino refs/heads/main', 'reglas2', 'yunque', bash('git push fork HEAD:refs/heads/main'), /Nunca push a main/],
  ['push: tarea hacia main', 'reglas2', 'yunque', bash('git push fork tarea/t1:main'), /Nunca push a main/],
  ['push: borrar main', 'reglas2', 'yunque', bash('git push fork :main'), /Nunca push a main/],
  ['push: banderas cortas juntas', 'reglas2', 'yunque', bash('git push -uf fork tarea/t1'), /push forzado/],
  ['push: forzado con +', 'reglas2', 'yunque', bash('git push fork +tarea/t1'), /push forzado/],
  ['push: el remoto es el primer argumento', 'reglas2', 'yunque', bash('git push origin fork'), /Solo se permite push al remoto/],
  ['push: tras un & solo', 'reglas2', 'yunque', bash('ls & git push origin main'), /Solo se permite push al remoto/],
  ['push: dentro de $( )', 'reglas2', 'yunque', bash('echo $(git push origin main)'), /Solo se permite push al remoto/],
  ['push: dentro de comillas invertidas', 'reglas2', 'yunque', bash('echo `git push origin main`'), /Solo se permite push al remoto/],
  ['push: $( ) dentro de comillas dobles', 'reglas2', 'yunque', bash('echo "x $(git push fork main)"'), /Nunca push a main/],
  ['push: entre paréntesis', 'reglas2', 'yunque', bash('(git push fork main)'), /Nunca push a main/],
  ['push: con env delante', 'reglas2', 'yunque', bash('env A=1 git push fork main'), /Nunca push a main/],
  ['push: dentro de bash -c', 'reglas2', 'yunque', bash('bash -c "git push fork main"'), /Nunca push a main/],
  ['push: git.exe con ruta', 'reglas2', 'yunque', bash('"C:\\Program Files\\Git\\bin\\git.exe" push fork main'), /Nunca push a main/],
  ['push: sin rama', 'reglas2', 'yunque', bash('git push fork'), /nombra la rama/],
  ['push: --all', 'reglas2', 'yunque', bash('git push --all fork'), /nombra la rama/],
  ['push: --repo', 'reglas2', 'yunque', bash('git push --repo=origin fork tarea/t1'), /Solo se permite push al remoto/],
  ['push: un agente cualquiera con -C', 'reglas2', 'prisma', bash('git -C . push fork tarea/t1'), /Solo Yunque sube/],
  ['push: remoto entre comillas vale', 'reglas2', 'yunque', bash('git push "fork" tarea/t1'), PASA],
  ['push: con -u vale', 'reglas2', 'yunque', bash('git push -u fork tarea/t1'), PASA],
  ['push: una rama que se llama parecido vale', 'reglas2', 'yunque', bash('git push fork tarea/main-menu'), PASA],
  ['push: hablar de push en un commit no es push', 'reglas2', 'yunque', bash('git commit -m "listo para git push origin main"'), PASA],
  ['gh: -R antes de pr create', 'medianaYunque', 'faro', bash('gh -R yo/fork pr create --fill'), /Solo Yunque abre/],
  ['gh: merge con env delante', 'reglas2', 'faro', bash('env gh pr merge 3'), /merge está desactivado/],
  // --- Remotos: git o gh guardados en una variable ---
  ['variable: $G push a main', 'reglas2', 'yunque', bash('G="git"; $G push fork main'), /Nunca push a main/],
  ['variable: con opciones dentro', 'reglas2', 'yunque', bash('G="git -C ."\n$G push fork main'), /Nunca push a main/],
  ['variable: el subcomando dentro', 'reglas2', 'yunque', bash('P="git push"; $P fork main'), /Nunca push a main/],
  ['variable: ${G} entre comillas', 'reglas2', 'yunque', bash('G=git; "${G}" push fork +tarea/t1'), /push forzado/],
  ['variable: con export', 'reglas2', 'yunque', bash('export G=git; $G push origin tarea/t1'), /Solo se permite push al remoto/],
  ['variable: dentro de bash -c', 'reglas2', 'yunque', bash(`G=git; bash -c "$G push fork main"`), /Nunca push a main/],
  ['variable: del entorno, se trata como git', 'reglas2', 'yunque', bash('$GIT push fork main'), /Nunca push a main/],
  ['variable: con valor por defecto', 'reglas2', 'yunque', bash('${G:-git} push fork main'), /Nunca push a main/],
  ['variable: otro agente no sube', 'reglas2', 'prisma', bash('G=git; $G push fork tarea/t1'), /Solo Yunque sube/],
  ['variable: gh en una variable', 'medianaYunque', 'faro', bash('H=gh; $H pr create -R yo/fork --fill'), /Solo Yunque abre/],
  // Sin tarea abierta no hay lista de comandos por equipo: ahí solo la regla de remotos frena el push.
  ['variable: sin tarea, un agente cualquiera', 'ninguna', 'general-purpose', bash('G=git; $G push fork tarea/t1'), /Solo Yunque sube/],
  ['variable: sin tarea, xi-0 a main', 'ninguna', null, bash('G="git -C ."; $G push fork main'), /Nunca push a main/],
  ['variable: sin tarea, xi-0 sube su rama', 'ninguna', null, bash('G=git; $G push fork tarea/t1'), PASA],
  ['variable: leer una variable no es git', 'reglas2', 'yunque', bash('F=notas.md; git log --oneline -- "$F"'), PASA],
  ['variable: con tarea, $G commit se juzga como git commit', 'chicaCopia', 'forja', bash('G=git; $G commit -m "fix: fecha"'), /el commit es uno solo y va después de QA/],
  ['variable: una que no se asignó ahí se juzga tal cual', 'r4Yunque', 'codice', bash('$G log --oneline'), /no puede ejecutar "\$G log/],
  // --- Remotos: repo_pr con varios repos ---
  ['repo_pr lista: el primero', 'ninguna', null, bash('gh pr create -R yo/fork --fill'), PASA, { config: (c) => { c.remoto.repo_pr = ['yo/fork', 'yo/hermano']; } }],
  ['repo_pr lista: el hermano', 'ninguna', null, bash('gh pr create --repo yo/hermano --fill'), PASA, { config: (c) => { c.remoto.repo_pr = ['yo/fork', 'yo/hermano']; } }],
  ['repo_pr lista: otro repo no', 'ninguna', null, bash('gh pr create -R otro/repo --fill'), /debe llevar -R yo\/fork o yo\/hermano/, { config: (c) => { c.remoto.repo_pr = ['yo/fork', 'yo/hermano']; } }],
  ['repo_pr: un nombre que lo contiene no vale', 'ninguna', null, bash('gh pr create -R yo/fork-malo --fill'), /debe llevar -R yo\/fork/],
  ['repo_pr: el repo mencionado en el título no vale', 'ninguna', null, bash('gh pr create -R otro/repo --title "como yo/fork"'), /debe llevar -R yo\/fork/],
  ['repo_pr: --repo= y URL valen', 'ninguna', null, bash('gh pr create --repo=https://github.com/yo/fork --fill'), PASA],
  // --- Un agente no cambia xi-0 ni su configuración ---
  ['protegido: el guardián instalado', 'reglas2', 'forja', escribir(HOME, 'xi-0', 'hooks', 'guardian.js'), /es parte de xi-0/],
  ['protegido: los settings de la persona', 'reglas2', 'forja', escribir(HOME, 'settings.json'), /es parte de xi-0/],
  ['protegido: los agentes generados', 'reglas2', 'forja', escribir(HOME, 'agents', 'xi-0', 'forja.md'), /es parte de xi-0/],
  ['protegido: los settings del repo', 'reglas2', 'faro', escribir(repo, '.claude', 'settings.local.json'), /es parte de xi-0/],
  ['protegido: la config del repo', 'reglas2', 'faro', escribir(repo, '.claude', 'xi-0', 'config.json'), /es parte de xi-0/],
  ['protegido: la tarea activa', 'reglas2', 'forja', escribir(repo, '.claude', 'xi-0', 'activa.json'), /es parte de xi-0/],
  ['protegido: también sin tarea activa', 'ninguna', 'general-purpose', escribir(HOME, 'xi-0', 'equipos.json'), /es parte de xi-0/],
  ['protegido: la sesión principal sí puede', 'ninguna', null, escribir(repo, '.claude', 'xi-0', 'config.json'), PASA],
  ['protegido: la memoria en ~/.claude sigue libre', 'reglas2', 'forja', escribir(HOME, 'projects', 'x', 'memory', 'nota.md'), PASA],
  ['protegido: Bash borra el guardián', 'ninguna', 'forja', bash('rm ~/.claude/xi-0/hooks/guardian.js'), /no puede tocar la instalación/],
  ['protegido: Bash redirige a la config', 'ninguna', 'forja', bash('echo {} > .claude/xi-0/config.json'), /no puede tocar la instalación/],
  ['protegido: Bash con sed -i en settings', 'ninguna', 'forja', bash('sed -i s/a/b/ .claude/settings.json'), /no puede tocar la instalación/],
  ['protegido: Bash con node -e', 'ninguna', 'forja', bash(`node -e "require('fs').rmSync('.claude/xi-0/activa.json')"`), /no puede tocar la instalación/],
  ['protegido: Bash borra activa.json', 'reglas2', 'forja', bash('rm -f .claude/xi-0/activa.json'), /no puede tocar la instalación/],
  ['protegido: leer la config vale', 'ninguna', 'forja', bash('cat .claude/xi-0/config.json 2>&1 | head -20'), PASA],
  ['protegido: correr un script de xi-0 vale', 'ninguna', 'argos', bash('node ~/.claude/xi-0/qa-visual/recorrido.js --dist dist --out .xi-0/qa/capturas'), PASA],
  // --- Salirse del repo con cd no apaga el guardián ---
  ['fuera del repo: el push sigue vigilado', 'reglas2', 'forja', bash('git -C ' + JSON.stringify(repo) + ' push fork main'), /Solo Yunque sube/, { fuera: true }],
  ['fuera del repo: las carpetas siguen', 'reglas2', 'prisma', escribir(repo, 'api', 'x.cs'), /no es dueño/, { fuera: true }],
  // --- Si el guardián falla, niega ---
  ['config con una regex mal escrita', 'reglas2', 'forja', bash('dotnet build'), /El guardián falló/, { config: (c) => { c.comandos.forja = ['re:(']; } }],
  ['config que no es JSON', 'reglas2', 'forja', bash('ls'), /El guardián falló/, { config: 'roto' }],
  ['activa.json dañado', 'reglas2', 'forja', bash('ls'), /El guardián falló/, { activaRota: true }],
  ['equipos.json ilegible', 'reglas2', 'forja', bash('ls'), /El guardián falló.*equipos.json/, { sinEquipos: true }],
  ['equipos.json ilegible, al escribir', 'reglas2', 'forja', ['Write', { file_path: path.join(repo, 'api', 'x.cs'), content: 'x' }], /El guardián falló/, { sinEquipos: true }],
  // --- Esperas ---
  ['espera corta', 'reglas2', 'forja', bash('sleep 200'), PASA],
  ['espera larga', 'reglas2', 'forja', bash('sleep 300'), /Ninguna llamada espera más de 4 min/],
  ['xi-0 puede esperar', 'reglas2', null, bash('sleep 300'), PASA],
  // --- Relevo antes de una corrida en segundo plano (reglas 3) ---
  ['reglas 2: segundo plano sin relevo', 'reglas2', 'forja', bash('npm test', { run_in_background: true }), PASA],
  ['segundo plano sin relevo', 'medianaYunque', 'forja', bash('npm test', { run_in_background: true }), /escribe \.xi-0\/relevo\/forja\.md/],
  ['nohup sin relevo', 'medianaYunque', 'forja', bash('nohup npm test > salida.log'), /escribe \.xi-0\/relevo\/forja\.md/],
  ['segundo plano con relevo', 'medianaYunque', 'forja', bash('npm test', { run_in_background: true }), PASA, { relevo: 'forja', minutos: 1 }],
  ['nohup con relevo', 'medianaYunque', 'forja', bash('nohup npm test > salida.log'), PASA, { relevo: 'forja', minutos: 1 }],
  ['la corrida que deja su marca de fin, con relevo', 'medianaYunque', 'forja', bash('nohup npm test > .xi-0/relevo/forja.log 2>&1 && echo ok > .xi-0/relevo/forja.fin || echo falla > .xi-0/relevo/forja.fin &'), PASA, { relevo: 'forja', minutos: 1 }],
  ['relevo de hace 20 minutos', 'medianaYunque', 'forja', bash('npm test', { run_in_background: true }), /escribe \.xi-0\/relevo\/forja\.md/, { relevo: 'forja', minutos: 20 }],
  ['el relevo de otro equipo no vale', 'medianaYunque', 'forja', bash('npm test', { run_in_background: true }), /escribe \.xi-0\/relevo\/forja\.md/, { relevo: 'prisma', minutos: 1 }],
  ['un ligero no usa segundo plano', 'medianaYunque', 'forja-ligero', bash('npm test', { run_in_background: true }), /Un ligero no usa segundo plano/],
  ['un ligero sí usa nohup', 'medianaYunque', 'forja-ligero', bash('nohup npm test > salida.log'), PASA],
  ['xi-0 no necesita relevo', 'chica', null, bash('npm test', { run_in_background: true }), PASA],
  ['un equipo escribe su relevo', 'chica', 'forja', ['Write', { file_path: path.join(repo, '.xi-0', 'relevo', 'forja.md'), content: 'x' }], PASA],
  ['un equipo no escribe el relevo de otro', 'chica', 'forja', ['Write', { file_path: path.join(repo, '.xi-0', 'relevo', 'prisma.md'), content: 'x' }], /no es dueño/],
  ['un ligero no escribe el relevo', 'chica', 'forja-ligero', ['Write', { file_path: path.join(repo, '.xi-0', 'relevo', 'forja.md'), content: 'x' }], /no es dueño/],
  // --- Tarea chica: un solo commit, después de QA ---
  ['chica: quien construye no hace commit antes de QA', 'chicaCopia', 'forja', bash('git commit -m "fix: fecha"'), /uno solo y va después de QA/],
  ['chica: tampoco con opciones antes del subcomando', 'chicaCopia', 'forja', bash('git -C api commit -am "fix: fecha"'), /uno solo y va después de QA/],
  ['chica: tampoco encadenado', 'chicaCopia', 'prisma', bash('git add -A && git commit -m "fix: fecha"'), /uno solo y va después de QA/],
  ['chica: tampoco un ligero', 'chicaCopia', 'forja-ligero', bash('git commit -m "fix: fecha"'), /uno solo y va después de QA/],
  ['chica: con el resultado de QA a medias, tampoco', 'chicaCopia', 'forja', bash('git commit -m "fix: fecha"'), /le faltan "validez/, { qa: 'pruebas: ok\nrevision: aprobado\nvisual: no aplica\n' }],
  ['chica: con una falla abierta, tampoco', 'chicaCopia', 'forja', bash('git commit -m "fix: fecha"'), /fallas abiertas \(qa-001\.md\)/, { qa: QA_COMPLETO, falla: true }],
  ['chica: con el resultado de QA completo, sí', 'chicaCopia', 'forja', bash('git commit -m "fix: fecha"'), PASA, { qa: QA_COMPLETO }],
  ['chica: un wip sin límite alto no vale', 'chicaCopia', 'forja', bash('git commit -m "wip: a medias"'), /uno solo y va después de QA/],
  ['chica: un wip con el límite en Guardado, sí', 'chicaCopia', 'forja', bash('git commit -m "wip: a medias"'), PASA, { limite: 90 }],
  ['chica: en Guardado, un commit que no es wip no vale', 'chicaCopia', 'forja', bash('git commit -m "fix: fecha"'), /uno solo y va después de QA/, { limite: 90 }],
  ['chica: lo demás de git sigue igual', 'chicaCopia', 'forja', bash('git log --grep commit'), PASA],
  ['mediana: los commits por unidad siguen', 'medianaCopia', 'forja', bash('git commit -m "feat: unidad 1"'), PASA],
  ['reglas 2: el commit sigue como antes', 'reglas2Copia', 'forja', bash('git commit -m "feat: unidad 1"'), PASA],
  // --- Pruebas que ya existían: también cuentan los cambios sin commit (reglas 3) ---
  ['chica: QA no cierra con una prueba existente cambiada sin commit', 'chicaCopia', 'argos', cierreQA, /Cambiaron o se borraron pruebas[^]*api\/tests\/viejo\.cs/, { qa: QA_COMPLETO, validez: 'sin notas', pruebaCambiada: true }],
  ['chica: sí cierra si el cambio está anotado', 'chicaCopia', 'argos', cierreQA, PASA, { qa: QA_COMPLETO, validez: '## Pruebas existentes que cambiaron\n\n| api/tests/viejo.cs | pedía un nombre interno | CT-1 |\n', pruebaCambiada: true }],
  ['reglas 2: los cambios sin commit no cuentan, como antes', 'reglas2Copia', 'argos', cierreQA, PASA, { qa: QA_COMPLETO, validez: 'sin notas', pruebaCambiada: true }],
  // --- node_modules enlazado: no se instala ahí ni se borra el worktree con git ---
  ['enlace: no se instala en un worktree enlazado', 'ninguna', null, bash(`cd ${q(enl)} && pnpm install`), /es un enlace al del repo principal/],
  ['enlace: tampoco con --prefix', 'ninguna', null, bash(`npm --prefix ${q(enl)} install left-pad`), /es un enlace/],
  ['enlace: tampoco npm ci desde un equipo', 'reglas2', 'forja', bash(`cd ${q(enl)} && npm ci`), /es un enlace/],
  ['enlace: yarn solo también instala', 'ninguna', null, bash(`cd ${q(enl)} && yarn`), /es un enlace/],
  ['enlace: correr pruebas sí', 'ninguna', null, bash(`cd ${q(enl)} && pnpm test`), PASA],
  ['enlace: instalar donde no hay enlace sí', 'ninguna', null, bash('pnpm install'), PASA],
  ['enlace: git worktree remove de un worktree enlazado', 'ninguna', null, bash(`git worktree remove ${q(enl)}`), /borraría el original[^]*--quitar/],
  ['enlace: tampoco con --force', 'ninguna', null, bash(`git worktree remove --force ${q(enl)}`), /borraría el original/],
  ['enlace: tampoco con ruta relativa', 'ninguna', null, bash(`cd ${q(repo)} && git worktree remove wt-enlazado`), /borraría el original/],
  ['enlace: un worktree sin enlaces sí se borra', 'ninguna', null, bash(`git worktree remove ${q(sinXi0)}`), PASA],
  // --- Reglas 4 con CI: la suite completa no corre en local ---
  ['ci: la suite completa no corre en local', 'r4Yunque', 'argos', bash('npm test'), /corre en el CI del proyecto[^]*\.xi-0\/ci\/ultimo\.md/, { config: (c) => { c.ci = { workflow: 'v.yml', no_local: ['npm test'] }; } }],
  ['ci: una prueba puntual sí', 'r4Yunque', 'argos', bash('node --test spa/scripts/x.test.js'), PASA, { config: (c) => { c.ci = { workflow: 'v.yml', no_local: ['npm test'] }; } }],
  ['ci: encadenada tampoco', 'r4Yunque', 'forja', bash('cd api && npm test'), /corre en el CI del proyecto/, { config: (c) => { c.ci = { workflow: 'v.yml', no_local: ['npm test'] }; } }],
  ['ci: sin "ci" en la config, como antes', 'r4Yunque', 'argos', bash('npm test'), PASA],
  ['ci: reglas 3, como antes', 'r3Yunque', 'argos', bash('npm test'), PASA, { config: (c) => { c.ci = { workflow: 'v.yml', no_local: ['npm test'] }; } }],
  ['ci: un equipo no lanza el script de CI', 'r4Yunque', 'argos', bash('node ~/.claude/xi-0/ci.js .'), /no puede ejecutar/, { config: (c) => { c.ci = { workflow: 'v.yml', no_local: ['npm test'] }; } }],
  // --- Revisar una rama que ya existe: solo se escribe en .xi-0/ ---
  ['revisar: QA no escribe pruebas nuevas', 'revisar', 'argos', escribir(repo, 'api', 'tests', 'nuevo.cs'), /revisa una rama que ya existe[^]*cobertura/],
  ['revisar: tampoco un ligero', 'revisar', 'argos-ligero', escribir(repo, 'spa', 'src', 'app.ts'), /revisa una rama que ya existe/],
  ['revisar: QA escribe su resultado', 'revisar', 'argos', escribir(repo, '.xi-0', 'qa', 'resultado.md'), PASA],
  ['revisar: Seguridad escribe su veredicto', 'revisar', 'egida', escribir(repo, '.xi-0', 'seguridad', 'veredicto.md'), PASA],
  ['revisar: las carpetas por equipo siguen dentro de .xi-0', 'revisar', 'egida', escribir(repo, '.xi-0', 'qa', 'resultado.md'), /no es dueño/],
  ['sin modo revisar: QA sí escribe pruebas', 'r4Yunque', 'argos', escribir(repo, 'api', 'tests', 'nuevo.cs'), PASA],
  // --- Nombres de archivo que Claude Code niega a los subagentes ---
  ['nombre: reporte.md de Seguridad', 'reglas2', 'egida', escribir(repo, '.xi-0', 'seguridad', 'reporte.md'), /No llames "reporte.md"[^]*veredicto.md/],
  ['nombre: report.md en otra carpeta de .xi-0', 'r4Yunque', 'argos', escribir(repo, '.xi-0', 'qa', 'Report.md'), /No llames "Report.md"/],
  ['nombre: veredicto.md sí', 'reglas2', 'egida', escribir(repo, '.xi-0', 'seguridad', 'veredicto.md'), PASA],
  ['nombre: un reporte con otro nombre sí', 'reglas2', 'egida', escribir(repo, '.xi-0', 'seguridad', 'reporte-dependencias.md'), PASA],
  ['nombre: fuera de .xi-0 no aplica', 'reglas2', 'codice', escribir(repo, 'docs', 'reporte.md'), /no es dueño/],
  // --- Reglas 4: esperas sin segundo plano y comprobaciones que siempre valen ---
  ['esperas r4: un líder no usa segundo plano', 'r4Yunque', 'forja', bash('npm test', { run_in_background: true }), /No uses segundo plano[^]*timeout hasta 600000/, { relevo: 'forja', minutos: 1 }],
  ['esperas r4: nohup con relevo sí', 'r4Yunque', 'forja', bash('nohup npm test > .xi-0/relevo/forja.log 2>&1 &'), PASA, { relevo: 'forja', minutos: 1 }],
  ['esperas r4: verificación en primer plano con 10 min', 'r4Yunque', 'forja', bash('npm test', { timeout: 600000 }), PASA],
  ['esperas r4: mirar la salida sin tail en la lista', 'r4Yunque', 'lumen', bash('sleep 230; tail -n 20 .xi-0/relevo/forja.log', { timeout: 250000 }), PASA],
  ['esperas r4: otras formas de mirar', 'r4Yunque', 'lumen', bash('test -s salida.log && tail -40 salida.log; [ -f salida.fin ]'), PASA],
  ['esperas r4: tail -f no es mirar', 'r4Yunque', 'lumen', bash('tail -f salida.log'), /no puede ejecutar "tail -f/],
  ['esperas r4: .env no se mira', 'r4Yunque', 'lumen', bash('tail -n 5 .env'), /no puede ejecutar "tail -n 5 \.env/],
  ['esperas r4: el mensaje da la forma exacta', 'r4Yunque', 'forja', bash('sleep 230; tail -n 20 x.log', { timeout: 600000 }), /"sleep 230; tail -n 20 <archivo de salida>" con timeout 250000/],
  ['esperas r4: un bucle de espera sigue negado', 'r4Yunque', 'lumen', bash('until test -f salida.fin; do sleep 30; done'), /no puede ejecutar "until/],
  ['esperas r3: segundo plano con relevo como antes', 'r3Yunque', 'forja', bash('npm test', { run_in_background: true }), PASA, { relevo: 'forja', minutos: 1 }],
  ['esperas r3: tail sin estar en la lista, como antes', 'r3Yunque', 'lumen', bash('tail -n 20 salida.log'), /no puede ejecutar "tail/],
  // --- Un comando que actúa en otro repo se juzga con la config de ese repo ---
  ['otro repo: xi-0 abre su PR con la config de ese repo', 'ninguna', null, bash(`cd ${q(otro)} && gh pr create -R yo/otro --fill`), PASA],
  ['otro repo: su repo_pr manda', 'ninguna', null, bash(`cd ${q(otro)} && gh pr create -R yo/fork --fill`), /debe llevar -R yo\/otro/],
  ['otro repo: su remoto permitido', 'ninguna', null, bash(`cd ${q(otro)} && git push origin tarea/x`), PASA],
  ['otro repo: con git -C', 'ninguna', null, bash(`git -C ${q(otro)} push origin tarea/x`), PASA],
  ['otro repo: nunca a main', 'ninguna', null, bash(`git -C ${q(otro)} push origin main`), /Nunca push a main/],
  ['otro repo: ruta con espacio en una variable', 'ninguna', null, bash(`D=${q(otro)}; cd "$D" && gh pr create -R yo/otro --fill`), PASA],
  ['otro repo: el cd vale solo para lo que sigue', 'ninguna', null, bash(`git push origin tarea/x; cd ${q(otro)}`), /Solo se permite push al remoto "fork"/],
  ['otro repo: con su tarea abierta, xi-0 no abre el PR', 'ninguna', null, bash(`cd ${q(otro)} && gh pr create -R yo/otro --fill`), /Solo Yunque abre/, { otraActiva: { tarea: 't2', reglas: 2 } }],
  ['otro repo: un agente de esta tarea no sube ahí', 'reglas2', 'forja', bash(`cd ${q(otro)} && git push origin tarea/x`), /Solo Yunque sube/],
  ['repo sin xi-0: siguen las reglas de la sesión', 'ninguna', null, bash(`cd ${q(sinXi0)} && git push origin tarea/x`), /Solo se permite push al remoto "fork"/],
  ['repo sin xi-0: tampoco a main', 'ninguna', null, bash(`git -C ${q(sinXi0)} push fork main`), /Nunca push a main/],
  // --- Reglas 4: .xi-0/ no se publica ni entra en el commit único ---
  ['rastro: no se sube una rama con .xi-0', 'r4Yunque', 'yunque', bash('git push fork tarea/t1'), /trae \.xi-0\/[^]*git rm -r -q --cached \.xi-0/, { rama: 'con' }],
  ['rastro: tampoco con refspec', 'r4Yunque', 'yunque', bash('git push -u fork tarea/t1:tarea/t1'), /trae \.xi-0/, { rama: 'con' }],
  ['rastro: sin .xi-0 se sube', 'r4Yunque', 'yunque', bash('git push fork tarea/t1'), PASA, { rama: 'sin' }],
  ['rastro: no se abre el PR de una rama con .xi-0', 'r4Yunque', 'yunque', bash('gh pr create -R yo/fork --fill'), /trae \.xi-0/, { rama: 'con' }],
  ['rastro: PR de la rama sin .xi-0', 'r4Yunque', 'yunque', bash('gh pr create -R yo/fork --fill'), PASA, { rama: 'sin' }],
  ['rastro: con --head explícito', 'r4Yunque', 'yunque', bash('gh pr create -R yo/fork --head tarea/t1 --fill'), /trae \.xi-0/, { rama: 'con' }],
  ['rastro: reglas 3 sigue como antes', 'r3Yunque', 'yunque', bash('git push fork tarea/t1'), PASA, { rama: 'con' }],
  ['rastro: reglas 2 sigue como antes', 'reglas2', 'yunque', bash('git push fork tarea/t1'), PASA, { rama: 'con' }],
  ['rastro: chica, git add -A mete .xi-0', 'r4Chica', 'forja', bash('git add -A && git commit -m "fix: fecha"'), /no lleva \.xi-0/, { qa: QA_COMPLETO }],
  ['rastro: chica, git add . también', 'r4Chica', 'prisma', bash('git add . && git commit -m "fix: fecha"'), /no lleva \.xi-0/, { qa: QA_COMPLETO }],
  ['rastro: chica, .xi-0 ya preparado', 'r4Chica', 'forja', bash('git commit -m "fix: fecha"'), /no lleva \.xi-0/, { qa: QA_COMPLETO, preparado: true }],
  ['rastro: chica, sin .xi-0 pasa', 'r4Chica', 'forja', bash('git add -A -- . ":!.xi-0" && git commit -m "fix: fecha"'), PASA, { qa: QA_COMPLETO }],
  ['rastro: chica, con :(exclude) pasa', 'r4Chica', 'forja', bash('git add -A -- . ":(exclude).xi-0" && git commit -m "fix: fecha"'), PASA, { qa: QA_COMPLETO }],
  ['rastro: chica, un wip en Guardado sí lleva .xi-0', 'r4Chica', 'forja', bash('git add -A && git commit -m "wip: a medias"'), PASA, { limite: 90 }],
  // --- Cómo se lee un comando (issues 26, 27, 30, 35, 38, 39) ---
  ['lectura: for que corre pruebas permitidas', 'r4Yunque', 'argos', bash('for t in a b c; do node --test spa/scripts/$t.test.js; done'), PASA],
  ['lectura: for en varias líneas', 'r4Yunque', 'argos', bash('for t in a b\ndo\n  node --test spa/scripts/$t.test.js\ndone'), PASA],
  ['lectura: el cuerpo del for se sigue revisando', 'r4Yunque', 'argos', bash('for f in a b; do rm -rf $f; done'), /no puede ejecutar "rm -rf/],
  ['lectura: una lista con $( ) se revisa', 'r4Yunque', 'codice', bash('for f in $(rm -rf x); do cat $f; done'), /no puede ejecutar/],
  ['lectura: while para esperar sigue negado', 'r4Yunque', 'lumen', bash('while true; do sleep 30; done'), /no puede ejecutar "while/],
  ['lectura: git -c safe.directory con git de solo lectura', 'r4Yunque', 'sextante', bash("git -c safe.directory='*' diff --stat README.md"), PASA],
  ['lectura: git -C con git de solo lectura', 'r4Yunque', 'sextante', bash('git -C ../otro log --oneline -3'), PASA],
  ['lectura: -c que cambia algo no se quita', 'r4Yunque', 'sextante', bash('git -c core.hooksPath=x diff'), /no puede ejecutar/],
  ['lectura: git de escritura sigue negado tras -c', 'r4Yunque', 'sextante', bash("git -c safe.directory='*' commit -m x"), /no puede ejecutar/],
  ['lectura: $G asignado en el mismo comando', 'r4Yunque', 'sextante', bash('G="git -c safe.directory=* -C ."; $G log --oneline -1 main'), PASA],
  ['lectura: xargs con un comando permitido', 'r4Yunque', 'sextante', bash('find . -name "*.md" | xargs wc -l'), PASA],
  ['lectura: xargs con uno que no', 'r4Yunque', 'sextante', bash('find . | xargs rm'), /no puede ejecutar "rm/],
  ['lectura: grupo con llaves', 'r4Yunque', 'sextante', bash('{ git log -1; git status; }'), PASA],
  ['lectura: sort, pwd, file y readlink siempre', 'r4Yunque', 'lumen', bash('pwd; sort x.txt | uniq -c; file a.sql; readlink -f node_modules'), PASA],
  ['lectura: lo de adentro de <( ) se revisa', 'r4Yunque', 'lumen', bash('diff <(rm -rf x) y'), /no puede ejecutar "rm -rf x"/],
  ['lectura: diff de dos listados', 'r4Yunque', 'lumen', bash('diff <(ls antes) <(ls despues)'), PASA],
  ['lectura: $( ) entre comillas dobles también se revisa', 'r4Yunque', 'lumen', bash('echo "$(rm -rf x)"'), /no puede ejecutar "rm -rf x"/],
  ['lectura: for sobre $(seq)', 'r4Yunque', 'argos', bash('for i in $(seq 1 40); do node --test spa/scripts/a.test.js; done'), PASA],
  ['lectura: subshell con un comando permitido', 'r4Yunque', 'argos', bash('(time npm test)'), PASA],
  ['lectura: subshell abierta en otra pieza', 'r4Yunque', 'argos', bash('(npm test && npm run build) > .xi-0/qa/v.log 2>&1'), PASA],
  ['lectura: la fase lista y lee sin pedirlo', 'r4Yunque', 'meridiano', bash('ls -R .xi-0; cat .xi-0/tarea.md; sed -n 1,20p .xi-0/estado.md'), PASA],
  ['lectura: find -delete no es lectura', 'r4Yunque', 'meridiano', bash('find . -name "*.log" -delete'), /no puede ejecutar "find/],
  ['lectura: sed -i no es lectura', 'r4Yunque', 'meridiano', bash("sed -i 's/a/b/' x.md"), /no puede ejecutar "sed -i/],
  ['lectura: cat de .env sigue negado', 'r4Yunque', 'meridiano', bash('cat .env.local'), /no puede ejecutar "cat \.env/],
  ['lectura: for con <( ) en la lista', 'r4Yunque', 'codice', bash('for f in <(rm x); do cat $f; done'), /no puede ejecutar/],
  ['lectura: node --version', 'r4Yunque', 'lumen', bash('node --version'), PASA],
  ['lectura: sort -o escribe', 'r4Yunque', 'lumen', bash('sort -o salida.txt x.txt'), /no puede ejecutar "sort -o/],
  ['lectura: uniq con dos archivos escribe', 'r4Yunque', 'lumen', bash('uniq a.txt b.txt'), /no puede ejecutar "uniq/],
  ['lectura: con reglas 3 la lista manda, como antes', 'r3Yunque', 'lumen', bash('pwd'), /no puede ejecutar "pwd/],
  ['lectura: Faro lee los checks del PR', 'r4Yunque', 'faro', bash('gh pr checks 12 -R yo/fork'), PASA],
  ['lectura: --watch largo es una espera', 'r4Yunque', 'faro', bash('gh pr checks 12 -R yo/fork --watch', { timeout: 600000 }), /Ninguna llamada espera más de 4 min/],
  ['lectura: otro equipo no lee checks', 'r4Yunque', 'lumen', bash('gh pr checks 12'), /no puede ejecutar/],
  // --- Escrituras en .xi-0/ desde Bash siguen las carpetas (issue 34) ---
  ['bash-escribe: QA no agrega a una falla de Seguridad', 'r4Yunque', 'argos', bash('cat >> .xi-0/fallas/seg-001.md <<EOF\nnota\nEOF'), /argos no es dueño de "\.xi-0\/fallas\/seg-001\.md"[^]*desde Bash/],
  ['bash-escribe: con > pegado', 'r4Yunque', 'argos', bash('echo x >.xi-0/seguridad/veredicto.md'), /no es dueño/],
  ['bash-escribe: tee a lo ajeno', 'r4Yunque', 'argos', bash('echo x | tee -a .xi-0/despliegue/verificacion.md'), /no es dueño/, { config: (c) => { c.comandos.argos.push('tee'); } }],
  ['bash-escribe: sed -i a lo ajeno', 'r4Yunque', 'faro', bash("sed -i 's/a/b/' .xi-0/qa/resultado.md"), /no puede ejecutar "sed -i|no es dueño/],
  ['bash-escribe: a lo suyo sí', 'r4Yunque', 'argos', bash('npm test > .xi-0/qa/salida.log 2>&1'), PASA],
  ['bash-escribe: el log de su corrida en relevo', 'r4Yunque', 'forja', bash('nohup npm test > .xi-0/relevo/forja-pruebas.log 2>&1 &'), PASA, { relevo: 'forja', minutos: 1 }],
  ['bash-escribe: fuera de .xi-0 como antes', 'r4Yunque', 'forja', bash('npm run build > build.log 2>&1'), PASA],
  ['bash-escribe: a /dev/null', 'r4Yunque', 'argos', bash('npm test > /dev/null 2>&1'), PASA],
  ['bash-escribe: con reglas 3, como antes', 'r3Yunque', 'argos', bash('cat >> .xi-0/fallas/seg-001.md <<EOF\nnota\nEOF'), PASA],
  // --- Coordinación (issues 25, 26, 28, 37, 43) ---
  ['coord: un líder escribe a su ligero por id', 'r4Yunque', 'argos', msg('ae6ac933a1b163b7f', 'corrige la prueba 3'), PASA],
  ['coord: a un nombre que no es id, no', 'r4Yunque', 'argos', msg('Cuenta atrás de cierres', 'hola'), /no tiene línea/],
  ['coord: un ligero sigue sin mandar mensajes', 'r4Yunque', 'argos-ligero', msg('argos', 'listo'), /no envía mensajes/],
  ['coord: sin Yunque, xi-0 encarga a Faro directo', 'medianaMeridiano', null, msg('faro', 'publica la rama'), PASA],
  ['coord: sin Yunque, Faro avisa a xi-0 directo', 'medianaMeridiano', 'faro', msg('team-lead', 'listo para publicar'), PASA],
  ['coord: con Yunque, Faro sigue por su fase', 'medianaAmbas', 'faro', msg('team-lead', 'listo'), /no tiene línea con xi-0/],
  ['coord: sin Yunque, otro equipo sigue por su fase', 'medianaMeridiano', 'argos', msg('team-lead', 'listo'), /no tiene línea con xi-0/],
  ['coord: sin Yunque, Faro escribe PR.md', 'r4Meridiano', 'faro', escribir(repo, '.xi-0', 'PR.md'), PASA],
  ['coord: con Yunque, Faro no escribe PR.md', 'r4Yunque', 'faro', escribir(repo, '.xi-0', 'PR.md'), /faro no es dueño/],
  ['coord: Back end escribe sus notas', 'r4Yunque', 'forja', escribir(repo, '.xi-0', 'forja', 'prueba-propuesta.mjs'), PASA],
  ['coord: y su ligero también', 'r4Yunque', 'forja-ligero', escribir(repo, '.xi-0', 'forja', 'notas.md'), PASA],
  ['coord: no en las notas de otro', 'r4Yunque', 'forja', escribir(repo, '.xi-0', 'prisma', 'notas.md'), /forja no es dueño/],
  ['coord: notas con reglas 3, como antes', 'r3Yunque', 'forja', escribir(repo, '.xi-0', 'forja', 'notas.md'), /forja no es dueño/],
  ['coord: resumen largo dice cuánto sobra', 'reglas2', 'meridiano', msg('team-lead', palabras(130)), /sobran 10[^]*15 palabras/],
  // --- Sonda de la habilidad: con el guardián activo, el push a un remoto que no existe se niega siempre ---
  ['sonda: sin tarea', 'ninguna', null, bash('git -C . push --dry-run xi0-sonda tarea/sonda'), /Solo se permite push al remoto/],
  ['sonda: con push desactivado', 'ninguna', null, bash('git push --dry-run xi0-sonda tarea/sonda'), /desactivado/, { config: (c) => { c.remoto.push = false; } }],
  // --- QA visual con el servidor de la config (issue 46) ---
  ['servidor: QA corre su captura con el servidor', 'r4Yunque', 'argos', bash('node ~/.claude/xi-0/con-servidor.js -- node --test spa/scripts/visual.test.js', { timeout: 600000 }), PASA],
  ['servidor: lo de adentro se revisa', 'r4Yunque', 'argos', bash('node ~/.claude/xi-0/con-servidor.js -- rm -rf spa'), /no puede ejecutar "rm -rf spa"/],
  ['servidor: en segundo plano sigue negado', 'r4Yunque', 'argos', bash('npm run dev', { run_in_background: true }), /No uses segundo plano/],
  // --- Un equipo relanzado con sufijo ("argos-2") es el mismo equipo (issues 47, 48, 49) ---
  ['sufijo: argos-2 escribe en sus carpetas', 'r4Yunque', 'argos-2', escribir(repo, '.xi-0', 'qa', 'resultado.md'), PASA],
  ['sufijo: argos-2 sigue sin ser dueño de lo ajeno', 'r4Yunque', 'argos-2', escribir(repo, 'spa', 'src', 'app.ts'), /argos no es dueño/],
  ['sufijo: argos-2 corre los comandos de argos', 'r4Yunque', 'argos-2', bash('npm test'), PASA],
  ['sufijo: un ligero relanzado', 'r4Yunque', 'argos-ligero-3', escribir(repo, '.xi-0', 'qa', 'x.md'), PASA],
  ['sufijo: la fase le escribe a argos-2', 'reglas2', 'meridiano', msg('argos-2', 'ajusta la prueba'), PASA],
  ['sufijo: argos-2 reporta a su fase', 'reglas2', 'argos-2', msg('meridiano', 'listo'), PASA],
  ['sufijo: un nombre ajeno con número sigue negado', 'r4Yunque', 'fulano-2', escribir(repo, '.xi-0', 'qa', 'x.md'), /"fulano-2" no pertenece/],
  // --- Reglas 4: nadie hace commit encima del commit único (issues 32, 36, 50) ---
  ['cerrado: DevOps no hace commit tras el commit único', 'r4Yunque', 'faro', bash('git add .xi-0/despliegue/verificacion.md && git commit -m "chore(despliegue): verificación"'), /ya tiene el commit único[^]*xi-0 lo archiva/, { rama: 'sin', enRama: true }],
  ['cerrado: el líder de fase tampoco', 'r4Yunque', 'meridiano', bash('git commit -m "chore: veredicto"'), /ya tiene el commit único/, { rama: 'sin', enRama: true }],
  ['cerrado: con -C desde otra carpeta', 'r4Yunque', 'meridiano', bash(`cd .. && git -C ${q(repo)} commit -m "x"`), /ya tiene el commit único/, { rama: 'sin', enRama: true }],
  ['cerrado: ni un cherry-pick', 'r4Yunque', 'forja', bash('git cherry-pick abc123'), /ya tiene el commit único/, { rama: 'sin', enRama: true }],
  ['cerrado: antes del commit único sí (la rama trae .xi-0)', 'r4Yunque', 'faro', bash('git commit -m "chore(despliegue): verificación"'), PASA, { rama: 'con', enRama: true }],
  ['cerrado: xi-0 sí puede rehacerlo', 'r4Yunque', null, bash('git commit --amend -m "fix: x"'), PASA, { rama: 'sin', enRama: true }],
  ['cerrado: otra rama no cuenta', 'r4Yunque', 'forja', bash('git commit -m "feat: x"'), PASA, { rama: 'sin' }],
  ['cerrado: leer la rama sigue valiendo', 'r4Yunque', 'faro', bash('git log --oneline main..HEAD'), PASA, { rama: 'sin', enRama: true }],
  ['cerrado: con reglas 3, como antes', 'r3Yunque', 'faro', bash('git commit -m "chore: x"'), PASA, { rama: 'sin', enRama: true }],
  ['rastro: chica reglas 3, git add -A como antes', 'chicaCopia', 'forja', bash('git add -A && git commit -m "fix: fecha"'), PASA, { qa: QA_COMPLETO }],
];

// Windows: la misma carpeta con su nombre corto de 8.3 (C:/Users/RUNNER~1/...). La protección de xi-0 debe
// reconocerla igual; antes comparaba texto y no la reconocía.
if (process.platform === 'win32') {
  let corto = '';
  try { corto = execFileSync('cmd', ['/d', '/s', '/c', `"for %I in ("${repo}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim(); } catch { /* sin nombres cortos */ }
  if (corto && corto.toLowerCase() !== repo.toLowerCase()) {
    CASOS.push(['protegido: la config con el nombre corto de la carpeta', 'reglas2', 'forja', escribir(corto, '.claude', 'xi-0', 'config.json'), /es parte de xi-0/]);
    CASOS.push(['protegido: un archivo nuevo con el nombre corto', 'reglas2', 'forja', escribir(corto, '.claude', 'xi-0', 'nuevo.json'), /es parte de xi-0/]);
  }
}

function correr(activa, quien, [herramienta, entrada], previo) {
  const relevos = path.join(repo, '.xi-0', 'relevo');
  fs.rmSync(relevos, { recursive: true, force: true });
  if (previo && previo.relevo) {
    fs.mkdirSync(relevos, { recursive: true });
    const r = path.join(relevos, `${previo.relevo}.md`);
    fs.writeFileSync(r, 'resultado: salida.log\ntope: 12:00\n');
    const hace = new Date(Date.now() - previo.minutos * 60000);
    fs.utimesSync(r, hace, hace);
  }
  const f = path.join(repo, '.claude', 'xi-0', 'activa.json');
  if (activa) fs.writeFileSync(f, JSON.stringify(activa)); else fs.rmSync(f, { force: true });
  fs.rmSync(path.join(repo, '.claude', 'xi-0', 'activos.json'), { force: true });
  const p = previo || {};
  if (p.activaRota) fs.writeFileSync(f, '{ esto no es JSON');
  const archivoCfg = path.join(repo, '.claude', 'xi-0', 'config.json');
  if (p.config === 'roto') fs.writeFileSync(archivoCfg, '{ esto no es JSON');
  else if (p.config) { const c = JSON.parse(JSON.stringify(cfg)); p.config(c); fs.writeFileSync(archivoCfg, JSON.stringify(c)); }
  // Un guardián copiado a una carpeta sin equipos.json al lado: no puede cargar sus datos.
  let guardian = GUARDIAN;
  if (p.sinEquipos) {
    guardian = path.join(repo, 'sin-equipos', 'hooks', 'guardian.js');
    fs.mkdirSync(path.dirname(guardian), { recursive: true });
    fs.copyFileSync(GUARDIAN, guardian);
  }
  // Resultado de QA, fallas y nivel del límite: se dejan como los pide el caso (por defecto, nada).
  const qa = path.join(repo, '.xi-0', 'qa');
  const fallas = path.join(repo, '.xi-0', 'fallas');
  const archivoLimite = path.join(repo, '.claude', 'limite.json');
  fs.rmSync(qa, { recursive: true, force: true });
  fs.rmSync(fallas, { recursive: true, force: true });
  fs.rmSync(archivoLimite, { force: true });
  if (p.qa) { fs.mkdirSync(qa, { recursive: true }); fs.writeFileSync(path.join(qa, 'resultado.md'), p.qa); }
  if (p.validez) fs.writeFileSync(path.join(qa, 'validez.md'), p.validez);
  if (p.falla) {
    fs.mkdirSync(fallas, { recursive: true });
    fs.writeFileSync(path.join(fallas, 'qa-001.md'), 'estado: abierta\nclase: implementación\nrequisito: CT-1\nvuelta: 1\n');
  }
  if (p.limite) fs.writeFileSync(archivoLimite, JSON.stringify({ five_hour: { used_percentage: p.limite, resets_at: Date.now() / 1000 + 3600 } }));
  // Una prueba que ya estaba en la rama base y que la tarea cambió sin hacer commit.
  const vieja = path.join(repo, 'api', 'tests', 'viejo.cs');
  if (p.pruebaCambiada) {
    if (!fs.existsSync(vieja)) {
      fs.mkdirSync(path.dirname(vieja), { recursive: true });
      fs.writeFileSync(vieja, 'prueba original\n');
      git('checkout', '-q', '-B', 'main');
      git('add', 'api/tests/viejo.cs');
      git('commit', '-q', '-m', 'base');
    }
    fs.writeFileSync(vieja, 'prueba debilitada\n');
  }
  // Rama tarea/t1 que sale de main con un commit que trae .xi-0/ ("con") o solo código ("sin").
  if (p.rama) {
    if (!hayRama('main')) { git('symbolic-ref', 'HEAD', 'refs/heads/main'); git('commit', '-q', '--allow-empty', '-m', 'base'); }
    git('checkout', '-q', '-B', 'tarea/t1', 'main');
    const f = p.rama === 'con' ? path.join('.xi-0', 'tarea.md') : path.join('src', 'x.txt');
    fs.mkdirSync(path.join(repo, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), 'x\n');
    git('add', '-f', f);
    git('commit', '-q', '-m', 'tarea');
    git('checkout', '-q', p.enRama ? 'tarea/t1' : 'main'); // enRama: el caso corre con la rama de la tarea en la copia
  }
  const activaOtro = path.join(otro, '.claude', 'xi-0', 'activa.json');
  if (p.otraActiva) fs.writeFileSync(activaOtro, JSON.stringify(p.otraActiva)); else fs.rmSync(activaOtro, { force: true });
  // Un archivo de .xi-0/ ya preparado para el commit (se deshace al terminar el caso).
  if (p.preparado) git('add', '-f', path.join('.xi-0', 'qa', 'resultado.md'));
  const evento = herramienta === 'TaskCompleted'
    ? { hook_event_name: 'TaskCompleted', cwd: repo, ...entrada }
    : { hook_event_name: 'PreToolUse', tool_name: herramienta, tool_use_id: 'x', cwd: (previo || {}).fuera ? os.tmpdir() : repo, tool_input: entrada };
  if (quien) evento.agent_type = quien;
  // El guardián deja escribir en la carpeta temporal del sistema; aquí el repo de prueba vive en ella,
  // así que al guardián se le dice que la temporal es otra.
  const otra = path.join(repo, 'sin-tmp');
  const env = { ...process.env, TEMP: otra, TMP: otra, TMPDIR: otra, CLAUDE_PROJECT_DIR: (previo || {}).fuera ? repo : '' };
  if ((previo || {}).sinGit) env.GIT_DIR = path.join(repo, 'no-existe'); // git deja de reconocer el repo
  const r = spawnSync(process.execPath, [guardian], { input: JSON.stringify(evento), encoding: 'utf8', env });
  if (p.config) fs.writeFileSync(archivoCfg, JSON.stringify(cfg));
  if (p.preparado) git('reset', '-q', '--', '.xi-0');
  if (p.enRama) git('checkout', '-q', 'main');
  let motivo = null;
  try {
    const o = JSON.parse(r.stdout).hookSpecificOutput;
    if (o.permissionDecision === 'deny') motivo = o.permissionDecisionReason;
  } catch { /* sin salida: pasa */ }
  if (r.status !== 0) motivo = motivo || `salió con código ${r.status}: ${r.stderr}`;
  return motivo;
}

let fallos = 0;
for (const [nombre, clave, quien, llamada, espera, previo] of CASOS) {
  const motivo = correr(ACTIVAS[clave], quien, llamada, previo);
  const bien = espera === PASA ? motivo === null : motivo !== null && espera.test(motivo);
  if (!bien) {
    fallos++;
    console.log(`FALLA  ${nombre}\n       se esperaba: ${espera === PASA ? 'que pasara' : espera}\n       se obtuvo:   ${motivo === null ? 'pasó' : motivo}`);
  }
}
for (const d of [repo, otro, sinXi0]) fs.rmSync(d, { recursive: true, force: true });
console.log(`${CASOS.length - fallos} de ${CASOS.length} casos bien${fallos ? `, ${fallos} con falla` : ''}.`);
process.exit(fallos ? 1 : 0);
