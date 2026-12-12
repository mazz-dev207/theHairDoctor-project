import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const mode = process.argv[2];
if (mode !== 'dev' && mode !== 'preview') throw new Error('Alege modul dev sau preview.');
const viteEntry = 'node_modules/vite/bin/vite.js';
if (!existsSync(viteEntry)) {
  console.error('Instalează dependențele cu npm ci --include=dev, apoi încearcă din nou.');
  process.exit(1);
}

const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

function launch(entry, args = []) {
  const child = spawn(process.execPath, [entry, ...args], { stdio: 'inherit' });
  children.push(child);
  child.on('error', (issue) => {
    console.error(issue.message);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) stop(code || 1);
  });
}

async function waitForApi() {
  const port = process.env.HAIRDOCTOR_API_PORT || '3001';
  const healthUrl = 'http://127.0.0.1:' + port + '/api/health';
  for (let attempt = 0; attempt < 30 && !stopping; attempt += 1) {
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(600) });
      if (response.ok && (await response.json()).status === 'ok') return true;
    } catch {
      // The API may still be opening its database.
    }
    await wait(150);
  }
  return false;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const apiUrl = process.env.VITE_API_URL?.trim() || '';
if (!/^https?:\/\//i.test(apiUrl)) {
  launch('server/index.js');
  const ready = await waitForApi();
  if (!ready && !stopping) {
    console.error('API-ul local nu a pornit. Verifică setările din .env.local și portul API.');
    stop(1);
  }
}

if (!stopping) {
  const args = mode === 'preview' ? ['preview'] : [];
  launch(viteEntry, [
    ...args, '--host', '0.0.0.0', '--port', '3000', '--strictPort',
  ]);
}
