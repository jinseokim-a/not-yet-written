// GenRank API v2 클라이언트. 인증 헤더는 이 파일에서만 만든다.
// 로그와 오류 메시지에는 경로, 상태 코드, 오류 코드만 담는다.
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { createRateLimiter, decideErrorAction, isSundayKST, quotaLow } from '../core/quota.mjs';

const DEFAULT_BASE_URL = 'https://www.genrank.com/api/v2';
const LIMITER_MAX_WAITS = 10;

export class GenRankError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'GenRankError';
    this.code = code;
    Object.assign(this, extra);
  }
}

export function buildAuthHeader(apiKey) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) throw new GenRankError('NO_KEY', 'GENRANK_API_KEY가 없다');
  return { Authorization: `Bearer ${key}` };
}

const defaultSleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function headerNumber(headers, name) {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

// Retry-After는 초 또는 HTTP 날짜다.
function retryAfterSeconds(headers, nowMs) {
  const seconds = headerNumber(headers, 'retry-after');
  if (seconds !== null) return Math.max(0, seconds);
  const at = Date.parse(headers.get('retry-after') ?? '');
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - nowMs) / 1000));
}

function readHeaders(headers, nowMs) {
  const n = (name) => headerNumber(headers, name);
  return {
    quota: {
      dayLimit: n('x-quota-limit'),
      dayRemaining: n('x-quota-remaining'),
      monthLimit: n('x-quota-month-limit'),
      monthRemaining: n('x-quota-month-remaining'),
    },
    rateLimit: { limit: n('x-ratelimit-limit'), remaining: n('x-ratelimit-remaining'), reset: n('x-ratelimit-reset') },
    staleAt: headers.get('x-genrank-stale') || null,
    retryAfterSec: retryAfterSeconds(headers, nowMs),
    etag: headers.get('etag') || null,
  };
}

// 언어를 뺀 경로와 정렬된 파라미터. 같은 요청은 항상 같은 문자열이 된다.
function buildRequestKey(path, params) {
  const query = Object.keys(params).sort()
    .filter((k) => k !== 'language' && params[k] !== undefined && params[k] !== null)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent([params[k]].flat().join(','))}`)
    .join('&');
  return query ? `${path}?${query}` : path;
}

const safeCode = (code) => (typeof code === 'string' && /^[A-Z_]{1,40}$/.test(code) ? code : null);

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createGenRankClient({
  apiKey,
  fetchImpl = fetch,
  baseUrl = process.env.GENRANK_API_BASE || DEFAULT_BASE_URL,
  now = () => new Date(),
  log = () => {},
  etagStore = null,
  sleep = defaultSleep,
  limiter = null,
  perMinute = THRESHOLDS.RATE_LIMIT_DEFAULT_PER_MIN,
  pace = false,
  timeoutMs = THRESHOLDS.API_TIMEOUT_MS,
  maxRetries = THRESHOLDS.MAX_RETRIES,
  allowSunday = false,
} = {}) {
  const emptyQuota = { dayLimit: null, dayRemaining: null, monthLimit: null, monthRemaining: null };
  const stats = {
    calls: 0, byPath: {}, quota: emptyQuota, lastQuota: emptyQuota, stopRequested: false, lastStaleAt: null,
  };

  // 기다린 시간만큼 시계가 가지 않았으면(고정 시계) 그 차이를 더해 제한 창이 넘어가게 한다.
  let clockLag = 0;
  const clock = () => now().getTime() + clockLag;
  const gate = limiter ?? createRateLimiter({ perMinute, now: clock, pace });

  async function pause(ms) {
    const target = clock() + ms;
    await sleep(ms);
    clockLag += Math.max(0, target - clock());
  }

  async function takeToken() {
    for (let i = 0; i < LIMITER_MAX_WAITS; i += 1) {
      if (gate.take()) return;
      await pause(gate.waitMs());
    }
    throw new GenRankError('RATE_LIMITED', '분당 호출 제한이 풀리지 않는다');
  }

  // 재시도 대기 중에 일요일이 되거나 한도가 줄 수 있으므로 시도할 때마다 확인한다.
  function assertAllowed() {
    if (!allowSunday && isSundayKST(now())) {
      throw new GenRankError('SUNDAY_QUIET_DAY', '일요일(KST)에는 GenRank API를 부르지 않는다');
    }
    if (stats.stopRequested) {
      throw new GenRankError('QUOTA_RESERVE', '남은 한도가 예비분 이하라 요청을 멈춘다');
    }
  }

  function noteQuota(quota) {
    const known = Object.entries(quota).filter(([, v]) => v !== null);
    stats.quota = { ...stats.quota, ...Object.fromEntries(known) };
    stats.lastQuota = stats.quota;
    const { dayRemaining, dayLimit, monthRemaining, monthLimit } = quota;
    if (quotaLow({ remaining: dayRemaining, limit: dayLimit })
      || quotaLow({ remaining: monthRemaining, limit: monthLimit })) {
      stats.stopRequested = true;
    }
  }

  // 응답이 없으면 failure에 TIMEOUT 또는 NETWORK를 담는다. 원래 예외는 요청 내용을 담을 수 있어 넘기지 않는다.
  async function send(url, headers) {
    try {
      const res = await fetchImpl(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
      return { res, text: res.status === 304 ? '' : await res.text() };
    } catch (err) {
      return { failure: err?.name === 'AbortError' || err?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK' };
    }
  }

  // conditional이 false면 저장된 ETag를 쓰지도 고치지도 않는다.
  async function request(path, params = {}, { conditional = true } = {}) {
    const store = conditional ? etagStore : null;
    const requestKey = buildRequestKey(path, params);
    const url = `${baseUrl.replace(/\/+$/, '')}${requestKey}${requestKey.includes('?') ? '&' : '?'}language=ko`;

    for (let attempt = 1; ; attempt += 1) {
      assertAllowed();
      const headers = { ...buildAuthHeader(apiKey), Accept: 'application/json' };
      const knownEtag = store?.get(requestKey);
      if (knownEtag) headers['If-None-Match'] = knownEtag;
      await takeToken();
      assertAllowed();

      stats.calls += 1;
      stats.byPath[path] = (stats.byPath[path] ?? 0) + 1;
      const { res, text, failure } = await send(url, headers);

      const status = res?.status ?? 0;
      const body = res ? parseJson(text) : undefined;
      const code = failure ?? (status === 200 || status === 304 ? null : safeCode(body?.code));
      log({ path, status, code });

      const info = res ? readHeaders(res.headers, now().getTime()) : null;
      if (info) {
        noteQuota(info.quota);
        if (info.staleAt) stats.lastStaleAt = info.staleAt;
      }
      const fail = (fallback, extra = {}) => {
        const finalCode = code ?? fallback;
        return new GenRankError(finalCode, `${path} ${status} ${finalCode}`, { status, ...extra });
      };

      if (status === 200) {
        if (body === undefined || body === null) throw fail('BAD_RESPONSE');
        if (info.etag) store?.set(requestKey, info.etag);
        return { status, body, headers: res.headers, ...info, fromCache: false };
      }
      if (status === 304) {
        return { status, notModified: true, body: null, headers: res.headers, ...info, fromCache: false };
      }

      const retryAfterSec = info?.retryAfterSec ?? null;
      const { action, delayMs } = decideErrorAction({ status, code, retryAfterSec, attempt });
      if (action === 'retry' && attempt <= maxRetries) {
        if (status === 429) gate.noteRetryAfter(delayMs / 1000);
        await pause(delayMs);
        continue;
      }
      if (action === 'redirect') {
        const to = body?.redirected_to;
        throw new GenRankError('REDIRECTED', `${path} 301 REDIRECTED`, {
          status, redirectedTo: to === undefined || to === null || to === '' ? null : String(to),
        });
      }
      if (action === 'quota_exhausted') throw fail('QUOTA_EXCEEDED', { retryAfterSec });
      if (action === 'gone') throw new GenRankError('GONE', `${path} 410 GONE`, { status });
      if (action === 'abort') throw fail(status === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED');
      if (action === 'skip') throw fail('NOT_FOUND');
      if (action === 'code_error') throw fail('VALIDATION_ERROR');
      throw fail(`HTTP_${status}`, { retryAfterSec });
    }
  }

  const seg = encodeURIComponent;
  return {
    stats,
    request,
    getRuns: ({ weeks = 4, ...opts } = {}) => request('/runs', { scope: 'national', weeks }, opts),
    getCategories: ({ limit = 1000, ...opts } = {}) => request('/categories', { limit }, opts),
    getMatrix: (key, { limit = 50, ...opts } = {}) => request(`/categories/${seg(key)}/matrix`, { limit }, opts),
    getRankings: (key, { week, limit = 50, ...opts } = {}) => (
      request(`/categories/${seg(key)}/rankings`, { limit, week }, opts)
    ),
    getCitations: (key, { week, limit = 50, urls = 0, ...opts } = {}) => (
      request(`/categories/${seg(key)}/citations`, { limit, urls, week }, opts)
    ),
    getOverview: (id, opts = {}) => request(`/entities/${seg(id)}/overview`, {}, opts),
    getEntity: (id, opts = {}) => request(`/entities/${seg(id)}`, {}, opts),
    getQuestionResults: (slug, { week, ...opts } = {}) => request(`/questions/${seg(slug)}/results`, { week }, opts),
  };
}
