// 스냅샷, ETag, 갱신 로그를 파일로 저장한다. 쓰기는 임시 파일을 만든 뒤 이름을 바꿔 끝낸다.
import {
  mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { THRESHOLDS } from '../../config/thresholds.mjs';

export const DEFAULT_STORE_DIR = fileURLToPath(new URL('../../data', import.meta.url));
const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/snapshot.example.json', import.meta.url));

const REFRESH_LOG_MAX = 50;
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const EDITION_FILE_RE = /^\d{4}-\d{2}-\d{2}\.json$/;

const snapshotsDir = (storeDir) => join(storeDir, 'snapshots');
const latestPath = (storeDir) => join(snapshotsDir(storeDir), 'latest.json');
const refreshLogPath = (storeDir) => join(storeDir, 'refresh-log.json');

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function isSnapshot(s) {
  return isObject(s) && s.schema_version === 1 && ['live', 'fixture'].includes(s.mode)
    && WEEK_RE.test(s.edition?.week_start) && isObject(s.meta) && Array.isArray(s.categories)
    && isObject(s.names) && isObject(s.questions)
    && Array.isArray(s.new_name_ids) && Array.isArray(s.filled_name_ids);
}

function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, text);
    renameSync(temp, path);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

// 같은 파일이 바뀌지 않았으면 다시 읽지 않는다. 돌려준 객체는 고치지 않는다.
const cache = new Map();

// 파일이 없으면 { missing: true }, 읽거나 해석하지 못하면 { snapshot: null }.
function readSnapshot(path) {
  try {
    const { mtimeMs, size, ino } = statSync(path);
    const version = `${mtimeMs}:${size}:${ino}`;
    if (cache.get(path)?.version !== version) {
      const parsed = readJson(path, null);
      cache.set(path, { version, snapshot: isSnapshot(parsed) ? parsed : null });
    }
    return { snapshot: cache.get(path).snapshot };
  } catch (err) {
    return { snapshot: null, missing: err.code === 'ENOENT' };
  }
}

export function loadSnapshot({ snapshotPath = process.env.SNAPSHOT_PATH, storeDir = DEFAULT_STORE_DIR } = {}) {
  const path = snapshotPath || latestPath(storeDir);
  const { snapshot, missing } = readSnapshot(path);
  if (snapshot) {
    const stored = snapshot.mode === 'live' ? 'live' : 'fixture';
    return { snapshot, source: snapshotPath ? 'env' : stored, path };
  }
  return {
    snapshot: readSnapshot(FIXTURE_PATH).snapshot,
    source: missing && !snapshotPath ? 'fixture' : 'fixture-fallback',
    path: FIXTURE_PATH,
  };
}

export function loadLatestLive({ storeDir = DEFAULT_STORE_DIR } = {}) {
  const { snapshot } = readSnapshot(latestPath(storeDir));
  return snapshot?.mode === 'live' ? snapshot : null;
}

function serialize(snapshot) {
  if (!isSnapshot(snapshot)) throw new Error('스냅샷 형식이 올바르지 않다');
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

export function saveSnapshot(snapshot, { storeDir = DEFAULT_STORE_DIR } = {}) {
  const text = serialize(snapshot);
  const dir = snapshotsDir(storeDir);
  const editionPath = join(dir, `${snapshot.edition.week_start}.json`);
  writeAtomic(editionPath, text);
  writeAtomic(latestPath(storeDir), text);

  const removed = readdirSync(dir).filter((f) => EDITION_FILE_RE.test(f)).sort().reverse()
    .slice(THRESHOLDS.ARCHIVE_EDITIONS)
    .map((f) => join(dir, f));
  for (const path of removed) rmSync(path, { force: true });
  return { editionPath, latestPath: latestPath(storeDir), removed };
}

// 게시 조건을 채우지 못한 에디션. 화면은 이 파일을 읽지 않는다.
export function saveBuilding(snapshot, { storeDir = DEFAULT_STORE_DIR } = {}) {
  const path = join(snapshotsDir(storeDir), `${snapshot.edition?.week_start}.building.json`);
  writeAtomic(path, serialize(snapshot));
  return path;
}

export function createEtagStore(file = join(DEFAULT_STORE_DIR, 'http-cache.json')) {
  const saved = readJson(file, {});
  const etags = new Map(Object.entries(isObject(saved) ? saved : {}));
  let dirty = false;
  return {
    get: (key) => etags.get(key) ?? null,
    set(key, etag) {
      if (etags.get(key) === etag) return;
      etags.set(key, etag);
      dirty = true;
    },
    flush() {
      if (!dirty) return;
      writeAtomic(file, `${JSON.stringify(Object.fromEntries(etags), null, 2)}\n`);
      dirty = false;
    },
  };
}

export function loadRefreshLog({ storeDir = DEFAULT_STORE_DIR } = {}) {
  const entries = readJson(refreshLogPath(storeDir), []);
  return Array.isArray(entries) ? entries : [];
}

// 정해 둔 항목만 남겨 다른 값이 섞여 저장되지 않게 한다.
export function appendRefreshLog(entry, { storeDir = DEFAULT_STORE_DIR } = {}) {
  const { at = null, week_start = null, status = null, calls = 0, code = null, message = null } = entry;
  const entries = [...loadRefreshLog({ storeDir }), { at, week_start, status, calls, code, message }]
    .slice(-REFRESH_LOG_MAX);
  writeAtomic(refreshLogPath(storeDir), `${JSON.stringify(entries, null, 2)}\n`);
  return entries;
}
