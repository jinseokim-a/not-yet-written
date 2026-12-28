// 한국어 위키백과와 위키데이터 조회. 실패는 예외 대신 ok: false나 null로 돌려주며 '없음'으로 바꾸지 않는다.
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { compareTitle } from '../core/match.mjs';
import { normalizeTitle } from '../core/text.mjs';

const DEFAULT_WIKI_URL = 'https://ko.wikipedia.org/w/api.php';
const DEFAULT_WIKIDATA_URL = 'https://www.wikidata.org/w/api.php';
const DEFAULT_USER_AGENT = 'NotYetWritten/1.0 (article preparation service)';

const TITLE_RETRIES = 2;
const DEFAULT_RETRY_AFTER_SEC = 5;
const WIKIDATA_MAX_WAIT_SEC = 5;
const MAX_TITLES_CHARS = 6000; // 인코딩한 제목 묶음의 길이 상한. 긴 주소는 서버가 거절한다.

const HUMAN = 'Q5';
// 사업체, 회사, 기업, 상장 기업, 방송국
const COMPANY_TYPES = new Set(['Q4830453', 'Q783794', 'Q6881511', 'Q891723', 'Q1616075']);
const OTHER_WIKIS = ['en', 'ja', 'zh'];

const defaultSleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function splitTitles(titles) {
  const batches = [];
  let batch = [];
  let chars = 0;
  for (const title of titles) {
    const size = encodeURIComponent(title).length + 3;
    if (batch.length > 0 && (batch.length >= THRESHOLDS.WIKI_BATCH || chars + size > MAX_TITLES_CHARS)) {
      batches.push(batch);
      batch = [];
      chars = 0;
    }
    batch.push(title);
    chars += size;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

function readTitle(sent, query) {
  const normalized = new Map((query.normalized ?? []).map((r) => [r.from, r.to]));
  const redirects = new Map((query.redirects ?? []).map((r) => [r.from, r.to]));
  const pages = new Map(query.pages.map((p) => [p.title, p]));

  const start = normalized.get(sent) ?? sent;
  let title = start;
  const seen = new Set([title]);
  while (redirects.has(title) && !seen.has(redirects.get(title))) {
    title = redirects.get(title);
    seen.add(title);
  }
  const page = pages.get(title);
  // 제목으로 쓸 수 없는 글자, 일반 문서가 아닌 이름공간은 문서 유무를 말할 수 없다.
  if (!page || page.invalid || (page.ns ?? 0) !== 0) return { ok: false, error: 'unavailable' };
  const redirected = title !== start;
  return {
    ok: true,
    missing: Boolean(page.missing),
    title,
    redirected,
    redirectTarget: redirected ? title : null,
    disambiguation: page.pageprops?.disambiguation !== undefined,
  };
}

function entityTypeOf(claims) {
  const types = (claims?.P31 ?? []).map((c) => c?.mainsnak?.datavalue?.value?.id);
  if (types.includes(HUMAN)) return 'person';
  return types.some((id) => COMPANY_TYPES.has(id)) ? 'company' : 'other';
}

function readCandidate(hit, entity, title) {
  const same = (name) => compareTitle(name, title);
  const labels = [hit.label, ...Object.values(entity.labels ?? {}).map((x) => x.value)];
  const aliases = [hit.match?.text, ...(hit.aliases ?? []), ...Object.values(entity.aliases ?? {}).flat().map((x) => x.value)];
  const exactLabel = labels.find(same);
  const exact = exactLabel ?? aliases.find(same);
  let matchKind = 'similar';
  if (exact !== undefined) {
    const byLabel = exactLabel !== undefined || hit.match?.type === 'label';
    matchKind = byLabel && hit.match?.type !== 'alias' ? 'label' : 'alias';
  }
  return {
    id: hit.id,
    label: exact ?? hit.label ?? hit.match?.text ?? '',
    matchKind,
    sitelinks: {
      kowiki: entity.sitelinks?.kowiki?.title ?? null,
      other: OTHER_WIKIS.filter((lang) => entity.sitelinks?.[`${lang}wiki`]),
    },
    entityType: entityTypeOf(entity.claims),
  };
}

export function createWikimediaClient({
  fetchImpl = fetch,
  baseUrl = process.env.WIKI_API_BASE || DEFAULT_WIKI_URL,
  wikidataUrl = process.env.WIKIDATA_API_BASE || DEFAULT_WIKIDATA_URL,
  now = () => new Date(),
  sleep = defaultSleep,
  timeoutMs = THRESHOLDS.WIKI_TIMEOUT_MS,
  maxRetryAfterSec = 45,
  minIntervalMs = 0, // 배치에서 요청 사이에 두는 간격
  userAgent = DEFAULT_USER_AGENT,
} = {}) {
  const stats = { requests: 0, throttled: 0, failures: 0 };

  // 성공하면 { ok: true, body }, 실패하면 { ok: false, error: 'timeout' | 'unavailable' }.
  async function get(base, params, { retries, limitMs = timeoutMs, maxWaitSec = maxRetryAfterSec }) {
    const url = `${base}?${new URLSearchParams({ format: 'json', ...params })}`;
    const failed = (error) => {
      stats.failures += 1;
      return { ok: false, error };
    };
    for (let attempt = 0; ; attempt += 1) {
      if (minIntervalMs > 0 && stats.requests > 0) await sleep(minIntervalMs);
      stats.requests += 1;
      try {
        const res = await fetchImpl(url, {
          headers: { 'User-Agent': userAgent, Accept: 'application/json' },
          signal: AbortSignal.timeout(limitMs),
        });
        if (res.status === 429) {
          stats.throttled += 1;
          if (attempt >= retries) return failed('unavailable');
          const raw = Number.parseInt(res.headers.get('retry-after') ?? '', 10);
          const seconds = Number.isNaN(raw) ? DEFAULT_RETRY_AFTER_SEC : Math.max(0, raw);
          await sleep(Math.min(seconds, maxWaitSec) * 1000);
          continue;
        }
        if (res.status !== 200) return failed('unavailable');
        const body = await res.json();
        // 미디어위키는 오류도 200으로 답한다.
        return !body || body.error ? failed('unavailable') : { ok: true, body };
      } catch (err) {
        return failed(err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'unavailable');
      }
    }
  }

  async function queryTitles(titles, { allowRetry = true, timeoutMs: limitMs = timeoutMs } = {}) {
    const sentByInput = new Map(titles.map((t) => [t, normalizeTitle(String(t ?? '').replaceAll('|', ''))]));
    const bySent = new Map();
    for (const batch of splitTitles(new Set([...sentByInput.values()].filter(Boolean)))) {
      const res = await get(baseUrl, {
        action: 'query', formatversion: '2', redirects: '1', prop: 'pageprops', titles: batch.join('|'),
      }, { retries: allowRetry ? TITLE_RETRIES : 0, limitMs });
      const query = res.body?.query;
      for (const title of batch) {
        bySent.set(title, res.ok && Array.isArray(query?.pages)
          ? readTitle(title, query)
          : { ok: false, error: res.error ?? 'unavailable' });
      }
    }
    return new Map([...sentByInput].map(([input, sent]) => (
      [input, bySent.get(sent) ?? { ok: false, error: 'unavailable' }]
    )));
  }

  async function lookupWikidata(title) {
    const failed = { ok: false, candidates: [] };
    const options = { retries: 1, maxWaitSec: Math.min(maxRetryAfterSec, WIKIDATA_MAX_WAIT_SEC) };
    const found = await get(wikidataUrl, {
      action: 'wbsearchentities', search: normalizeTitle(title), language: 'ko', uselang: 'ko', limit: '5', type: 'item', origin: '*',
    }, options);
    if (!found.ok || !Array.isArray(found.body.search)) return failed;
    const hits = found.body.search.slice(0, 10);
    if (hits.length === 0) return { ok: true, candidates: [] };

    const details = await get(wikidataUrl, {
      action: 'wbgetentities',
      ids: hits.map((h) => h.id).join('|'),
      props: 'labels|aliases|sitelinks|claims|descriptions',
      languages: 'ko|en|ja',
      sitefilter: 'kowiki|enwiki|jawiki|zhwiki',
      origin: '*',
    }, options);
    const entities = details.body?.entities;
    // 항목 하나라도 내용을 모르면 문서가 없다고 말할 수 없다.
    if (!details.ok || hits.some((h) => !entities?.[h.id] || entities[h.id].missing !== undefined)) return failed;
    return { ok: true, candidates: hits.map((h) => readCandidate(h, entities[h.id], title)) };
  }

  async function backlinksCount(title) {
    const res = await get(baseUrl, {
      action: 'query',
      formatversion: '2',
      list: 'backlinks',
      bltitle: normalizeTitle(title),
      blnamespace: '0',
      blfilterredir: 'nonredirects',
      bllimit: '500',
    }, { retries: 1 });
    const links = res.body?.query?.backlinks;
    return Array.isArray(links) ? links.length : null;
  }

  // 준비를 시작할 때 한 번만 다시 확인한다.
  async function recheckTitle(title) {
    const result = await queryTitles([title], { allowRetry: false, timeoutMs: THRESHOLDS.WIKI_TIMEOUT_MS });
    const page = result.get(title);
    if (!page.ok) return { ok: false, error: page.error };
    let status = 'exists';
    if (page.disambiguation) status = 'disambiguation';
    else if (page.redirected) status = 'redirect';
    else if (page.missing) status = 'none';
    return { ok: true, status, wikiTitle: status === 'none' ? null : page.title, checkedAt: now().toISOString() };
  }

  return { stats, queryTitles, lookupWikidata, backlinksCount, recheckTitle };
}
