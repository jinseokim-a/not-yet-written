#!/usr/bin/env node
// 저장된 스냅샷(또는 예시 스냅샷)으로 정적 Pages 배포본(dist/)을 만든다.
// /api/wiki-check 는 functions/api/wiki-check/[slug].js(Cloudflare Pages Function)가 처리한다.
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dispatch } from '../src/server/app.mjs';
import { defaultSiteUrl } from '../src/server/render.mjs';
import { loadSnapshot, DEFAULT_STORE_DIR } from '../src/server/store.mjs';
import { FIELDS } from '../config/fields.mjs';
import { isBlankStatus } from '../src/core/match.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(APP_DIR, 'dist');
const SITE = defaultSiteUrl();
const NOW = new Date();

function safeDecode(p) {
  try { return decodeURIComponent(p); } catch (err) { return p; }
}

function fileForHeader(urlPath) {
  // '/' → index.html, '/'로 끝나면 index.html, 아니면 그대로 파일
  const noLead = urlPath.replace(/^\/+/, '');
  if (noLead === '') return 'index.html';
  return noLead;
}

async function main() {
  const { snapshot, source } = loadSnapshot({ storeDir: process.env.STORE_DIR || DEFAULT_STORE_DIR });
  const env = snapshot.mode === 'live' ? { GENRANK_API_KEY: 'configured' } : {};
  const base = { snapshot, now: NOW, siteUrl: SITE, env };

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  const encoder = new TextEncoder();
  let count = 0;
  async function emit(urlPath, { html = false, force = false } = {}) {
    const res = await dispatch({ ...base, pathname: urlPath });
    if (res.status !== 200 && !force) {
      console.error(`skip ${res.status} ${urlPath}`);
      return false;
    }
    let rel;
    const dec = safeDecode(urlPath);
    if (html) rel = join(dec.replace(/^\/+/, ''), 'index.html');
    else rel = fileForHeader(dec);
    const file = join(DIST, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, res.body, typeof res.body === 'string' ? 'utf8' : undefined);
    count += 1;
    return true;
  }

  await emit('/', { html: true });
  await emit('/f', { html: true });
  await emit('/insights', { html: true });
  await emit('/insights/report.svg');
  await emit('/og/insights.svg');
  await emit('/studio', { html: true });
  await emit('/about', { html: true });
  await emit('/status', { html: true });
  for (const f of FIELDS) await emit(`/f/${encodeURIComponent(f.key)}`, { html: true });
  const slugs = [];
  for (const n of Object.values(snapshot.names || {})) {
    if (!n || !n.slug) continue;
    await emit(`/n/${encodeURIComponent(n.slug)}`, { html: true });
    await emit(`/og/n/${encodeURIComponent(n.slug)}.svg`);
    if (isBlankStatus(n.wiki?.status)) await emit(`/card/${encodeURIComponent(n.slug)}.svg`);
    slugs.push(n.slug);
  }
  await emit('/og/f.svg');
  await emit('/og/studio.svg');
  await emit('/og/about.svg');
  await emit('/og/status.svg');
  for (const f of FIELDS) await emit(`/og/f/${encodeURIComponent(f.key)}.svg`);
  for (const q of Object.values(snapshot.questions || {})) {
    if (!q || !Array.isArray(q.blank_slugs) || q.blank_slugs.length === 0) continue;
    await emit(`/q/${encodeURIComponent(q.slug)}`, { html: true });
    await emit(`/og/q/${encodeURIComponent(q.slug)}.svg`);
  }
  await emit('/sitemap.xml');
  await emit('/robots.txt');
  await emit('/feed.xml');
  await emit('/data/search.json');
  await emit('/static/styles.css');
  await emit('/static/app.js');

  // 404.html
  const nf = await dispatch({ ...base, pathname: '/__not-found__' });
  writeFileSync(join(DIST, '404.html'), nf.body, 'utf8');

  // 위키 재확인 Pages Function이 slug→label을 찾을 수 있게 이름 색인을 둔다(횟수 없음).
  const nameIndex = {};
  for (const n of Object.values(snapshot.names || {})) {
    if (n && n.slug) nameIndex[n.slug] = n.label;
  }
  mkdirSync(join(DIST, 'data'), { recursive: true });
  writeFileSync(join(DIST, 'data', 'names.json'), JSON.stringify(nameIndex), 'utf8');
  // 한 주소가 두 규칙에 걸리면 같은 헤더의 값이 쉼표로 이어지므로 /data/는 파일마다 적는다.
  writeFileSync(join(DIST, '_headers'), `/static/*
  Cache-Control: public, max-age=3600
/og/*
  Cache-Control: public, max-age=604800
/card/*
  Cache-Control: public, max-age=604800
/insights/report.svg
  Cache-Control: public, max-age=604800
/feed.xml
  Content-Type: application/rss+xml; charset=utf-8
  Cache-Control: public, max-age=1800
/data/names.json
  Cache-Control: public, max-age=300
/data/search.json
  Cache-Control: public, max-age=3600
`, 'utf8');

  const mode = snapshot.mode === 'live' ? 'live 스냅샷' : '예시 스냅샷(가상의 예시 데이터)';
  console.log(`정적 배포본 생성: ${DIST}`);
  console.log(`- 데이터: ${mode} (${source}), 측정 주 ${snapshot.edition.week_start}, 이름 ${slugs.length}개`);
  console.log(`- 파일 ${count}개, 기준 주소 ${SITE}`);
  if (snapshot.mode !== 'live') {
    console.log('- 주의: 지금은 예시 데이터 배포본이다. 실제 배포 전에 GENRANK_API_KEY 설정 후 npm run refresh 로 live 스냅샷을 만든다.');
  }
  if (!existsSync(join(APP_DIR, 'functions', 'api', 'wiki-check', '[slug].js'))) {
    console.log('- 주의: functions/api/wiki-check/[slug].js 가 없어 배포본의 재확인 API가 동작하지 않는다.');
  }
}

main().catch((err) => {
  console.error('정적 배포본 생성 실패:', err.code || err.message);
  if (process.env.EXPORT_DEBUG) console.error(err.stack);
  process.exit(1);
});
