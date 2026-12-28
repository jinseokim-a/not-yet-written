// Cloudflare Pages Function: GET /api/wiki-check/:slug
// 정적 배포본(dist/)에서 준비 시점의 위키백과 재확인만 서버 쪽에서 처리한다.
// 저장된 이름(slug)만 받고, 임의 제목을 대신 조회하는 통로가 되지 않는다.

const WIKI_API = 'https://ko.wikipedia.org/w/api.php';
const USER_AGENT = 'NotYetWritten/1.0 (article preparation service)';
const TIMEOUT_MS = 1500;

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

const enc = (s) => encodeURIComponent(s);
const wikiPageUrl = (title) => `https://ko.wikipedia.org/wiki/${enc(String(title).replace(/ /g, '_'))}`;
const wikiSearchUrl = (title) => `https://ko.wikipedia.org/w/index.php?search=${enc(title)}`;
const wikiEditUrl = (title) => `https://ko.wikipedia.org/w/index.php?title=${enc(title)}&action=edit&redlink=1`;

async function getTitle(label) {
  const title = String(label).replace(/\|/g, ' ').trim();
  const url = `${WIKI_API}?action=query&format=json&formatversion=2&redirects=1&prop=pageprops&titles=${enc(title)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return { ok: false, error: res.status === 429 ? 'throttled' : 'unavailable' };
  let body;
  try { body = await res.json(); } catch (err) { return { ok: false, error: 'unavailable' }; }
  const q = body && body.query;
  if (!q || !Array.isArray(q.pages)) return { ok: false, error: 'unavailable' };
  const norm = new Map((q.normalized || []).map((n) => [n.from, n.to]));
  const red = new Map((q.redirects || []).map((r) => [r.from, r.to]));
  let cur = norm.get(title) || title;
  let redirected = false;
  if (red.has(cur)) { cur = red.get(cur); redirected = true; }
  const page = q.pages.find((p) => p.title === cur);
  if (!page) return { ok: false, error: 'unavailable' };
  if (page.missing) return { ok: true, status: 'none', wikiTitle: null };
  if (page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation')) {
    return { ok: true, status: 'disambiguation', wikiTitle: page.title };
  }
  if (redirected) return { ok: true, status: 'redirect', wikiTitle: page.title };
  return { ok: true, status: 'exists', wikiTitle: page.title };
}

export async function onRequestGet(context) {
  const { params, request, env } = context;
  const rawSlug = params && params.slug ? String(params.slug) : '';
  // Cloudflare Pages Functions의 경로 값은 한글 slug가 퍼센트 인코딩된 채로 들어온다.
  let slug = rawSlug;
  try { slug = decodeURIComponent(rawSlug); } catch { /* 잘못된 인코딩은 그대로 둔다 */ }
  if (!slug) return json(404, { ok: false, slug, error: 'unknown_slug' });
  const origin = new URL(request.url).origin;
  let index = null;
  try {
    const namesUrl = new URL('/data/names.json', origin).toString();
    const res = env && env.ASSETS && env.ASSETS.fetch
      ? await env.ASSETS.fetch(new Request(namesUrl))
      : await fetch(namesUrl);
    if (res.ok) index = await res.json();
  } catch (err) {
    index = null;
  }
  const label = index && Object.prototype.hasOwnProperty.call(index, slug) ? index[slug] : null;
  if (!label) return json(404, { ok: false, slug, error: 'unknown_slug' });

  const checkedAt = new Date().toISOString();
  try {
    const r = await getTitle(label);
    if (r.ok) {
      const title = r.wikiTitle || label;
      return json(200, {
        ok: true, slug, label, status: r.status, wikiTitle: r.wikiTitle || null, checkedAt,
        wikiUrl: r.status === 'none' ? wikiPageUrl(label) : wikiPageUrl(title),
        searchUrl: wikiSearchUrl(label), editUrl: wikiEditUrl(label),
      });
    }
    return json(200, {
      ok: false, slug, label, status: 'needs_check', error: r.error || 'unavailable', checkedAt,
      wikiUrl: wikiSearchUrl(label), editUrl: wikiEditUrl(label),
    });
  } catch (err) {
    return json(200, {
      ok: false, slug, label, status: 'needs_check', error: 'unavailable', checkedAt,
      wikiUrl: wikiSearchUrl(label), editUrl: wikiEditUrl(label),
    });
  }
}
