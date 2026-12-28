// GenRank 클라이언트 테스트. fetch와 sleep은 모두 가짜다.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAuthHeader, createGenRankClient, GenRankError } from '../src/server/genrank.mjs';

const KEY = 'test_key_dummy_value';
const BASE = 'https://genrank.test/api/v2';
const MONDAY = new Date('2026-12-21T01:00:00Z');
const SUNDAY = new Date('2026-12-26T15:00:00Z'); // KST 12-27 00:00

const json = (status, body, headers = {}) => () => new Response(JSON.stringify(body), { status, headers });
const error = (status, code, headers, extra) => json(status, { error: '설명 문장', code, ...extra }, headers);
const ok = (body = { meta: {} }, headers = {}) => json(200, body, headers);

// steps를 차례로 돌려준다. 마지막 응답은 되풀이한다. events에는 fetch와 sleep의 순서가 남는다.
function setup(steps, options = {}) {
  const events = [];
  const requests = [];
  const logs = [];
  const client = createGenRankClient({
    apiKey: KEY,
    baseUrl: BASE,
    now: () => MONDAY,
    log: (entry) => logs.push(entry),
    sleep: async (ms) => { events.push(ms); },
    fetchImpl: async (url, init) => {
      const step = steps[Math.min(requests.length, steps.length - 1)];
      requests.push({ url: new URL(url), headers: init.headers, signal: init.signal });
      events.push('fetch');
      return step();
    },
    ...options,
  });
  return { client, events, requests, logs };
}

const rejects = (promise, expected) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof GenRankError, String(err));
  for (const [k, v] of Object.entries(expected)) assert.equal(err[k], v, k);
  assert.ok(!err.message.includes(KEY));
  return true;
});

describe('genrank: 인증과 정상 응답', () => {
  test('buildAuthHeader', () => {
    assert.deepEqual(buildAuthHeader('grk_test'), { Authorization: 'Bearer grk_test' });
    for (const v of ['', '  ', undefined, null]) {
      assert.throws(() => buildAuthHeader(v), (e) => e instanceof GenRankError && e.code === 'NO_KEY');
    }
  });

  test('키가 없으면 fetch 전에 멈춘다', async () => {
    const { client, requests } = setup([ok()], { apiKey: '' });
    await rejects(client.getRuns(), { code: 'NO_KEY' });
    assert.equal(requests.length, 0);
  });

  test('200: 주소, 헤더, 한도, ETag', async () => {
    const { client, requests } = setup([ok({ runs: [] }, {
      etag: '"v1"',
      'x-quota-limit': '1000',
      'x-quota-remaining': '900',
      'x-quota-month-limit': '30000',
      'x-quota-month-remaining': '29000',
      'x-ratelimit-limit': '30',
      'x-ratelimit-remaining': '29',
      'x-genrank-stale': '2026-12-20T00:00:00Z',
    })]);
    const res = await client.getRuns({ weeks: 4 });
    const [{ url, headers, signal }] = requests;
    assert.equal(url.origin + url.pathname, `${BASE}/runs`);
    assert.deepEqual(Object.fromEntries(url.searchParams), { language: 'ko', scope: 'national', weeks: '4' });
    assert.equal(headers.Authorization, `Bearer ${KEY}`);
    assert.equal(headers.Accept, 'application/json');
    assert.ok(!('If-None-Match' in headers));
    assert.ok(signal instanceof AbortSignal);
    assert.ok(!url.href.includes(KEY));

    const quota = { dayLimit: 1000, dayRemaining: 900, monthLimit: 30000, monthRemaining: 29000 };
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { runs: [] });
    assert.deepEqual(res.quota, quota);
    assert.equal(res.etag, '"v1"');
    assert.equal(res.staleAt, '2026-12-20T00:00:00Z');
    assert.equal(res.fromCache, false);
    assert.equal(client.stats.calls, 1);
    assert.deepEqual(client.stats.byPath, { '/runs': 1 });
    assert.deepEqual(client.stats.quota, quota);
    assert.equal(client.stats.lastStaleAt, '2026-12-20T00:00:00Z');
    assert.equal(client.stats.stopRequested, false);
  });

  test('저장한 ETag로 다시 물으면 304를 돌려준다', async () => {
    const etags = new Map();
    const { client, requests } = setup([
      ok({ runs: [] }, { etag: '"v1"' }),
      () => new Response(null, { status: 304, headers: { etag: '"v1"' } }),
    ], { etagStore: { get: (k) => etags.get(k), set: (k, v) => etags.set(k, v) } });
    await client.getRuns();
    const res = await client.getRuns();
    assert.equal(requests[1].headers['If-None-Match'], '"v1"');
    assert.equal(res.status, 304);
    assert.equal(res.notModified, true);
    assert.equal(res.body, null);
    assert.equal(client.stats.calls, 2);
    assert.ok([...etags.keys()].every((k) => !k.includes('language')));

    await client.getRuns({ conditional: false });
    assert.ok(!('If-None-Match' in requests[2].headers));
  });

  test('파라미터: 빈 값은 빼고 배열은 쉼표로, 순서가 달라도 같은 요청으로 본다', async () => {
    const keys = [];
    const { client, requests } = setup([ok({}, { etag: '"a"' })], {
      etagStore: { get: () => null, set: (k) => keys.push(k) },
    });
    await client.request('/x', { b: [1, 2], a: 'ㄱ', c: undefined, d: null });
    await client.request('/x', { a: 'ㄱ', b: [1, 2] });
    assert.deepEqual(Object.fromEntries(requests[0].url.searchParams), { a: 'ㄱ', b: '1,2', language: 'ko' });
    assert.equal(keys[0], keys[1]);
  });

  test('편의 메서드의 경로', async () => {
    const { client, requests } = setup([ok()]);
    await client.getCategories();
    await client.getMatrix('k');
    await client.getRankings('k', { week: '2026-12-20' });
    await client.getCitations('k', { week: '2026-12-20' });
    await client.getOverview('a/b');
    await client.getEntity('7');
    await client.getQuestionResults('q', { week: '2026-12-20' });
    assert.deepEqual(requests.map(({ url }) => url.href.slice(BASE.length)), [
      '/categories?limit=1000&language=ko',
      '/categories/k/matrix?limit=50&language=ko',
      '/categories/k/rankings?limit=50&week=2026-12-20&language=ko',
      '/categories/k/citations?limit=50&urls=0&week=2026-12-20&language=ko',
      '/entities/a%2Fb/overview?language=ko',
      '/entities/7?language=ko',
      '/questions/q/results?week=2026-12-20&language=ko',
    ]);
  });
});

describe('genrank: 오류 처리', () => {
  test('429 RATE_LIMITED는 Retry-After만큼 쉰 뒤에만 재시도한다', async () => {
    const { client, events } = setup([error(429, 'RATE_LIMITED', { 'retry-after': '7' }), ok()]);
    assert.equal((await client.getRuns()).status, 200);
    assert.deepEqual(events, ['fetch', 7000, 'fetch']);
    assert.equal(client.stats.calls, 2);
  });

  test('Retry-After가 1초여도 바로 부르지 않는다', async () => {
    const { client, events } = setup([error(429, 'RATE_LIMITED', { 'retry-after': '1' }), ok()]);
    await client.getRuns();
    assert.ok(events[1] >= 1000);
    assert.equal(events.filter((e) => e === 'fetch').length, 2);
  });

  test('429 QUOTA_EXCEEDED는 재시도하지 않는다', async () => {
    const { client, events } = setup([error(429, 'QUOTA_EXCEEDED', { 'retry-after': '3600' })]);
    await rejects(client.getRuns(), { code: 'QUOTA_EXCEEDED', status: 429, retryAfterSec: 3600 });
    assert.deepEqual(events, ['fetch']);
  });

  test('503은 Retry-After가 없으면 5분, 있으면 그만큼 쉰다', async () => {
    const without = setup([error(503, 'UNAVAILABLE'), ok()]);
    await without.client.getRuns();
    assert.deepEqual(without.events, ['fetch', 300000, 'fetch']);
    const withHeader = setup([error(503, 'UNAVAILABLE', { 'retry-after': '20' }), ok()]);
    await withHeader.client.getRuns();
    assert.deepEqual(withHeader.events, ['fetch', 20000, 'fetch']);
  });

  test('500은 1분, 5분, 15분 뒤 재시도하고 멈춘다', async () => {
    const { client, events } = setup([error(500, 'INTERNAL_ERROR')]);
    await rejects(client.getRuns(), { code: 'INTERNAL_ERROR', status: 500 });
    assert.deepEqual(events, ['fetch', 60000, 'fetch', 300000, 'fetch', 900000, 'fetch']);
  });

  const finals = [
    [401, 'UNAUTHORIZED'], [403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [404, 'WEEK_NOT_MEASURED'],
    [410, 'GONE'], [400, 'VALIDATION_ERROR'], [400, 'UNKNOWN_REGION'],
  ];
  for (const [status, code] of finals) {
    test(`${status} ${code}는 재시도하지 않는다`, async () => {
      const { client, events } = setup([error(status, code)]);
      await rejects(client.getOverview('1'), { code, status });
      assert.deepEqual(events, ['fetch']);
    });
  }

  test('301은 새 id를 알려 준다', async () => {
    const { client, events } = setup([json(301, { redirected_to: 42 })]);
    await rejects(client.getOverview('1'), { code: 'REDIRECTED', status: 301, redirectedTo: '42' });
    assert.deepEqual(events, ['fetch']);
  });

  test('시간 초과와 연결 실패는 두 번까지만 재시도하고 원래 예외를 드러내지 않는다', async () => {
    for (const [name, code] of [['TimeoutError', 'TIMEOUT'], ['AbortError', 'TIMEOUT'], ['TypeError', 'NETWORK']]) {
      const { client, requests, events } = setup([() => {
        throw Object.assign(new Error(`Bearer ${KEY}`), { name });
      }]);
      await rejects(client.getRuns(), { code, status: 0 });
      assert.equal(requests.length, 3);
      assert.equal(events.filter((e) => typeof e === 'number' && e > 0).length, 2);
    }
  });
});

describe('genrank: 호출 제한', () => {
  test('일요일(KST)에는 fetch를 부르지 않는다', async () => {
    const { client, requests } = setup([ok()], { now: () => SUNDAY });
    await rejects(client.getRuns(), { code: 'SUNDAY_QUIET_DAY' });
    assert.equal(requests.length, 0);
    assert.equal(client.stats.calls, 0);

    const before = setup([ok()], { now: () => new Date(SUNDAY.getTime() - 1) });
    await before.client.getRuns();
    assert.equal(before.requests.length, 1);
  });

  test('쉬는 사이 일요일이 되면 재시도하지 않는다', async () => {
    let time = SUNDAY.getTime() - 5000;
    const { client, requests } = setup([error(429, 'RATE_LIMITED', { 'retry-after': '10' }), ok()], {
      now: () => new Date(time),
      sleep: async (ms) => { time += ms; },
    });
    await rejects(client.getRuns(), { code: 'SUNDAY_QUIET_DAY' });
    assert.equal(requests.length, 1);
  });

  test('남은 한도가 10% 이하면 다음 요청부터 멈춘다', async () => {
    for (const headers of [
      { 'x-quota-remaining': '5', 'x-quota-limit': '100' },
      { 'x-quota-month-remaining': '1000', 'x-quota-month-limit': '10000' },
    ]) {
      const { client, requests } = setup([ok({}, headers)]);
      await client.getRuns();
      assert.equal(client.stats.stopRequested, true);
      await rejects(client.getRuns(), { code: 'QUOTA_RESERVE' });
      assert.equal(requests.length, 1);
    }
  });

  test('분당 10건을 넘기면 창이 바뀔 때까지 쉰다', async () => {
    const { client, events } = setup([ok()]);
    for (let i = 0; i < 11; i += 1) await client.getRuns();
    assert.deepEqual(events, [...Array(10).fill('fetch'), 60000, 'fetch']);
  });

  test('로그에는 path, status, code만 남는다', async () => {
    const { client, logs } = setup([
      error(429, 'RATE_LIMITED', { 'retry-after': '1' }),
      ok({ response_text: '답변 원문' }, { etag: '"secret-etag"' }),
      error(404, `${KEY} 이상한 코드`),
    ]);
    await client.getRuns();
    await rejects(client.getRuns(), { code: 'NOT_FOUND' });
    assert.deepEqual(logs, [
      { path: '/runs', status: 429, code: 'RATE_LIMITED' },
      { path: '/runs', status: 200, code: null },
      { path: '/runs', status: 404, code: null },
    ]);
  });
});
