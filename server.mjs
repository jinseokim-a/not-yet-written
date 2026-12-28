#!/usr/bin/env node
// 로컬 서버 진입점. 의존성 없이 Node http만 쓴다.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequestHandler } from './src/server/app.mjs';
import { DEFAULT_STORE_DIR } from './src/server/store.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));

function loadDevVars() {
  const file = join(ROOT, '.dev.vars');
  if (!existsSync(file)) return;
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch (err) { return; }
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const key = t.slice(0, eq).trim();
    let value = t.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDevVars();

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

const handler = createRequestHandler({
  storeDir: process.env.STORE_DIR || DEFAULT_STORE_DIR,
  snapshotPath: process.env.SNAPSHOT_PATH || undefined,
});

const server = createServer(handler);
server.listen(PORT, HOST, () => {
  const shown = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`아직 없는 문서: http://${shown}:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
