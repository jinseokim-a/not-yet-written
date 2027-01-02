// 요청을 화면·JSON·정적 파일로 바꾼다. 순수 함수 dispatch를 HTTP 서버(server.mjs)가 감싼다.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  renderHomePage, renderFieldPage, renderAllFieldsPage, renderNamePage, renderQuestionPage,
  renderAboutPage, renderStatusPage, renderNotFoundPage, renderErrorPage,
  renderSitemap, renderRobots, renderOgSvg, renderBlankCardSvg, renderFeedXml, renderSearchIndex, findNameBySlug, defaultSiteUrl,
  renderInsightsPage, renderInsightsReportSvg, renderStudioPage,
} from './render.mjs';
import { loadSnapshot, loadRefreshLog, DEFAULT_STORE_DIR } from './store.mjs';
import { wikiPageUrl, wikiEditUrl, wikiSearchUrl } from '../core/skeleton.mjs';
import { createWikimediaClient } from './wikimedia.mjs';

const CLIENT_DIR = fileURLToPath(new URL('../client/', import.meta.url));
const STATIC_FILES = {
  '/static/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8' },
  '/static/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
};
const staticCache = new Map();
function readStatic(pathname) {
  const entry = STATIC_FILES[pathname];
  if (!entry) return null;
  if (!staticCache.has(pathname)) {
    try {
      staticCache.set(pathname, readFileSync(CLIENT_DIR + entry.file, 'utf8'));
    } catch (err) {
      return null;
    }
  }
  return { body: staticCache.get(pathname), type: entry.type };
}

const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

// 이름·분야·질문에 매이지 않는 화면의 공유 그림
const PAGE_OG_KINDS = {
  '/og/f.svg': 'fields',
  '/og/studio.svg': 'studio',
  '/og/about.svg': 'about',
  '/og/status.svg': 'status',
};

function safeDecode(seg) {
  try { return decodeURIComponent(seg); } catch (err) { return null; }
}

function jsonResponse(status, payload) {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
    body: JSON.stringify(payload),
  };
}

export async function handleWikiCheck({ slug, snapshot, wikiClient, now = new Date() }) {
  const name = findNameBySlug(snapshot, slug);
  if (!name) return jsonResponse(404, { ok: false, slug, error: 'unknown_slug' });
  const client = wikiClient || createWikimediaClient();
  let res;
  try {
    res = await client.recheckTitle(name.label);
  } catch (err) {
    res = { ok: false, error: 'unavailable' };
  }
  const checkedAt = res.ok && res.checkedAt ? res.checkedAt : now.toISOString();
  if (res.ok) {
    const title = res.wikiTitle || name.label;
    return jsonResponse(200, {
      ok: true,
      slug,
      label: name.label,
      status: res.status,
      wikiTitle: res.wikiTitle || null,
      checkedAt,
      wikiUrl: res.status === 'none' ? wikiPageUrl(name.label) : wikiPageUrl(title),
      searchUrl: wikiSearchUrl(name.label),
      editUrl: wikiEditUrl(name.label),
    });
  }
  return jsonResponse(200, {
    ok: false,
    slug,
    label: name.label,
    status: 'needs_check',
    error: res.error || 'unavailable',
    checkedAt,
    wikiUrl: wikiSearchUrl(name.label),
    editUrl: wikiEditUrl(name.label),
  });
}

export async function dispatch({
  method = 'GET', pathname = '/', query = new URLSearchParams(), snapshot,
  now = new Date(), siteUrl = defaultSiteUrl(), env = process.env,
  wikiClient = null, refreshLog = [],
}) {
  const isHead = method === 'HEAD';
  const finalize = (res) => {
    const out = { status: res.status, headers: { ...res.headers }, body: res.body };
    if (!out.headers['X-Content-Type-Options']) out.headers['X-Content-Type-Options'] = 'nosniff';
    if (isHead) out.body = '';
    return out;
  };

  if (method !== 'GET' && method !== 'HEAD') {
    return finalize({
      status: 405,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' },
      body: 'GET만 지원한다.\n',
    });
  }

  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  // 정적 파일
  const st = readStatic(path);
  if (st) {
    return finalize({
      status: 200,
      headers: { 'Content-Type': st.type, 'Cache-Control': 'public, max-age=3600' },
      body: st.body,
    });
  }

  if (path === '/robots.txt') {
    return finalize({
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      body: renderRobots(siteUrl),
    });
  }
  if (path === '/sitemap.xml') {
    return finalize({
      status: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      body: renderSitemap(snapshot, siteUrl, now),
    });
  }
  if (path === '/feed.xml') {
    return finalize({
      status: 200,
      headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=1800' },
      body: renderFeedXml(snapshot, { now, siteUrl }),
    });
  }
  if (path === '/data/search.json') {
    return finalize({
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      body: renderSearchIndex(snapshot),
    });
  }

  // 준비 시점 위키백과 재확인 API (slug만 받는다)
  if (path.startsWith('/api/wiki-check/')) {
    const raw = path.slice('/api/wiki-check/'.length);
    if (!raw || raw.includes('/')) return finalize(jsonResponse(404, { ok: false, error: 'unknown_slug' }));
    const slug = safeDecode(raw);
    if (!slug) return finalize(jsonResponse(404, { ok: false, error: 'unknown_slug' }));
    const res = await handleWikiCheck({ slug, snapshot, wikiClient, now });
    return finalize(res);
  }

  // 빈 문서 역설 리포트의 한 장 요약과 공유 그림
  if (path === '/insights/report.svg' || path === '/og/insights.svg') {
    return finalize({
      status: 200,
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=604800' },
      body: path === '/og/insights.svg'
        ? renderOgSvg(snapshot, 'insights', null, { now, siteUrl })
        : renderInsightsReportSvg(snapshot, { now, siteUrl }),
    });
  }

  // 공유 그림
  if (path.startsWith('/og/')) {
    const pageKind = PAGE_OG_KINDS[path];
    if (pageKind) {
      return finalize({
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=604800' },
        body: renderOgSvg(snapshot, pageKind, null, { now, siteUrl }),
      });
    }
    const m = /^\/og\/(n|f|q)\/(.+)\.svg$/.exec(path);
    if (m) {
      const kind = m[1];
      const slug = safeDecode(m[2]);
      const svg = slug ? renderOgSvg(snapshot, kind, slug, { now, siteUrl }) : null;
      if (svg) {
        return finalize({
          status: 200,
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=604800',
          },
          body: svg,
        });
      }
    }
    const nf = renderNotFoundPage({ snapshot, now, siteUrl });
    return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
  }

  // 빈칸 카드: 문서가 없는 이름만 있다
  if (path.startsWith('/card/')) {
    const m = /^\/card\/(.+)\.svg$/.exec(path);
    const slug = m ? safeDecode(m[1]) : null;
    const svg = slug ? renderBlankCardSvg(snapshot, slug, { now, siteUrl }) : null;
    if (svg) {
      return finalize({
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=604800' },
        body: svg,
      });
    }
    const nf = renderNotFoundPage({ snapshot, now, siteUrl });
    return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
  }

  if (path === '/status') {
    return finalize({
      status: 200,
      headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' },
      body: renderStatusPage({
        snapshot, now, siteUrl, envInfo: { keyConfigured: Boolean(env.GENRANK_API_KEY) }, refreshLog,
      }).html,
    });
  }

  try {
    if (path === '/') {
      const page = renderHomePage({ snapshot, now, siteUrl });
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=300' }, body: page.html });
    }
    if (path === '/f') {
      const page = renderAllFieldsPage({ snapshot, now, siteUrl });
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=300' }, body: page.html });
    }
    if (path === '/insights') {
      const page = renderInsightsPage({ snapshot, now, siteUrl });
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=3600' }, body: page.html });
    }
    if (path === '/studio') {
      const page = renderStudioPage({ snapshot, now, siteUrl });
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=3600' }, body: page.html });
    }
    if (path === '/about') {
      const page = renderAboutPage({ snapshot, now, siteUrl });
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=3600' }, body: page.html });
    }
    if (path.startsWith('/f/')) {
      const key = safeDecode(path.slice(3));
      if (!key || key.includes('/')) {
        const nf = renderNotFoundPage({ snapshot, now, siteUrl });
        return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
      }
      const afterSlug = query.get('after') || null;
      const page = renderFieldPage({ snapshot, fieldKey: key, afterSlug, now, siteUrl });
      if (!page) {
        const nf = renderNotFoundPage({ snapshot, now, siteUrl });
        return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
      }
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=300' }, body: page.html });
    }
    if (path.startsWith('/n/')) {
      const slug = safeDecode(path.slice(3));
      const page = slug && !slug.includes('/') ? renderNamePage({ snapshot, slug, now, siteUrl }) : null;
      if (!page) {
        const nf = renderNotFoundPage({ snapshot, now, siteUrl });
        return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
      }
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=300' }, body: page.html });
    }
    if (path.startsWith('/q/')) {
      const slug = safeDecode(path.slice(3));
      const page = slug && !slug.includes('/') ? renderQuestionPage({ snapshot, slug, now, siteUrl }) : null;
      if (!page) {
        const nf = renderNotFoundPage({ snapshot, now, siteUrl });
        return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
      }
      return finalize({ status: 200, headers: { ...HTML_HEADERS, 'Cache-Control': 'public, max-age=300' }, body: page.html });
    }
  } catch (err) {
    const page = renderErrorPage({ snapshot, now, siteUrl });
    return finalize({ status: 500, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: page.html });
  }

  const nf = renderNotFoundPage({ snapshot, now, siteUrl });
  return finalize({ status: 404, headers: { ...HTML_HEADERS, 'Cache-Control': 'no-store' }, body: nf.html });
}

export function createRequestHandler({
  storeDir = DEFAULT_STORE_DIR, snapshotPath = undefined, siteUrl = undefined,
  now = () => new Date(), wikiClientFactory = null, env = process.env,
} = {}) {
  return async function handler(req, res) {
    let url;
    try {
      const host = req.headers.host || 'localhost';
      url = new URL(req.url || '/', `http://${host}`);
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('잘못된 요청이다.\n');
      return;
    }
    const resolvedSiteUrl = (siteUrl || (env.PUBLIC_SITE_URL || `http://${req.headers.host || 'localhost:8787'}`)).replace(/\/+$/, '');
    let snapshot;
    let refreshLog = [];
    try {
      const snapOpts = snapshotPath ? { snapshotPath, storeDir } : { storeDir };
      snapshot = loadSnapshot(snapOpts).snapshot;
      try { refreshLog = loadRefreshLog({ storeDir }); } catch (err) { refreshLog = []; }
    } catch (err) {
      snapshot = loadSnapshot({ storeDir }).snapshot;
    }
    let wikiClient = null;
    if (url.pathname.startsWith('/api/wiki-check/')) {
      try { wikiClient = wikiClientFactory ? wikiClientFactory() : createWikimediaClient(); } catch (err) { wikiClient = null; }
    }
    const out = await dispatch({
      method: req.method, pathname: url.pathname, query: url.searchParams, snapshot,
      now: now(), siteUrl: resolvedSiteUrl, env, wikiClient, refreshLog,
    });
    const headers = { ...out.headers };
    if (out.body) headers['Content-Length'] = String(Buffer.byteLength(out.body));
    res.writeHead(out.status, headers);
    res.end(out.body);
  };
}
