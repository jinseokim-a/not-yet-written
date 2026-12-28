// 위키백과·위키데이터 클라이언트 테스트. fetch와 sleep은 모두 가짜다.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createWikimediaClient } from '../src/server/wikimedia.mjs';

const NOW = new Date('2026-12-21T01:00:00Z');
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const throttled = (retryAfter) => json({}, 429, retryAfter === undefined ? {} : { 'retry-after': retryAfter });

function setup(respond, options = {}) {
  const requests = [];
  const sleeps = [];
  const client = createWikimediaClient({
    baseUrl: 'https://wiki.test/w/api.php',
    wikidataUrl: 'https://wikidata.test/w/api.php',
    now: () => NOW,
    sleep: async (ms) => { sleeps.push(ms); },
    fetchImpl: async (url, init) => {
      const u = new URL(url);
      const params = Object.fromEntries(u.searchParams);
      requests.push({ host: u.host, params, headers: init.headers });
      return respond(params, requests.length);
    },
    ...options,
  });
  return { client, requests, sleeps };
}

const timeout = () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
const FAILURES = {
  '429 반복': () => throttled('1'),
  500: () => json({}, 500),
  'JSON이 아닌 본문': () => new Response('<html>', { status: 200 }),
  '200으로 온 오류': () => json({ error: { code: 'maxlag' } }),
  '시간 초과': timeout,
  '연결 실패': () => { throw new TypeError('fetch failed'); },
};

const TITLES_BODY = {
  query: {
    normalized: [{ from: 'lower', to: 'Lower' }],
    redirects: [{ from: '넘김', to: '중간' }, { from: '중간', to: '도착', tofragment: '절' }],
    pages: [
      { pageid: 1, ns: 0, title: '있음' },
      { pageid: 2, ns: 0, title: 'Lower' },
      { pageid: 3, ns: 0, title: '도착' },
      { ns: 0, title: '없음', missing: true },
      { pageid: 4, ns: 0, title: '동음이의', pageprops: { disambiguation: '' } },
      { ns: 0, title: '잘못[제목', invalid: true },
    ],
  },
};

describe('wikimedia: queryTitles', () => {
  test('응답 해석', async () => {
    const { client, requests } = setup(() => json(TITLES_BODY));
    const map = await client.queryTitles(['있음', 'lower', '넘김', '없음', '동음이의', '빠진 제목', '잘못[제목']);
    const [{ host, params, headers }] = requests;
    assert.equal(host, 'wiki.test');
    assert.equal(params.titles, '있음|lower|넘김|없음|동음이의|빠진 제목|잘못[제목');
    assert.deepEqual([params.action, params.format, params.formatversion, params.redirects, params.prop],
      ['query', 'json', '2', '1', 'pageprops']);
    assert.equal(headers['User-Agent'], 'NotYetWritten/1.0 (article preparation service)');
    assert.ok(!('Authorization' in headers));

    const page = (title, extra) => ({
      ok: true, missing: false, title, redirected: false, redirectTarget: null, disambiguation: false, ...extra,
    });
    assert.deepEqual(map.get('있음'), page('있음'));
    assert.deepEqual(map.get('lower'), page('Lower'));
    assert.deepEqual(map.get('넘김'), page('도착', { redirected: true, redirectTarget: '도착' }));
    assert.deepEqual(map.get('없음'), page('없음', { missing: true }));
    assert.deepEqual(map.get('동음이의'), page('동음이의', { disambiguation: true }));
    for (const t of ['빠진 제목', '잘못[제목']) {
      assert.equal(map.get(t).ok, false, t);
      assert.ok(!('missing' in map.get(t)), t);
    }
  });

  test('50개씩 나누고 | 문자를 뺀다', async () => {
    const { client, requests } = setup(({ titles }) => json({
      query: { pages: titles.split('|').map((title) => ({ ns: 0, title, missing: true })) },
    }));
    const titles = Array.from({ length: 120 }, (_, i) => `t${i}`);
    const map = await client.queryTitles([...titles, 'a|b']);
    assert.deepEqual(requests.map((r) => r.params.titles.split('|').length), [50, 50, 21]);
    assert.equal(map.size, 121);
    assert.ok([...map.values()].every((r) => r.ok && r.missing));
    assert.equal(map.get('a|b').title, 'ab');
  });

  test('429는 Retry-After만큼 쉬고 재시도하며 45초를 넘지 않는다', async () => {
    const { client, requests, sleeps } = setup((_, n) => (n <= 2 ? throttled(n === 1 ? '3' : '600') : json(TITLES_BODY)));
    assert.equal((await client.queryTitles(['있음'])).get('있음').ok, true);
    assert.deepEqual(sleeps, [3000, 45000]);
    assert.equal(requests.length, 3);
    assert.deepEqual(client.stats, { requests: 3, throttled: 2, failures: 0 });
  });

  test('재시도는 두 번까지, allowRetry가 false면 하지 않는다', async () => {
    const many = setup(FAILURES['429 반복']);
    assert.equal((await many.client.queryTitles(['있음'])).get('있음').ok, false);
    assert.equal(many.requests.length, 3);
    const once = setup(FAILURES['429 반복']);
    await once.client.queryTitles(['있음'], { allowRetry: false });
    assert.equal(once.requests.length, 1);
    assert.deepEqual(once.sleeps, []);
  });

  for (const [name, respond] of Object.entries(FAILURES)) {
    test(`실패는 없음이 되지 않는다: ${name}`, async () => {
      const { client } = setup(respond);
      const page = (await client.queryTitles(['없음'])).get('없음');
      assert.equal(page.ok, false);
      assert.ok(!('missing' in page));
      assert.equal(client.stats.failures, 1);
    });
  }

  test('한 묶음이 실패해도 다른 묶음의 결과는 남는다', async () => {
    const { client } = setup(({ titles }, n) => (n === 1 ? json({}, 500) : json({
      query: { pages: titles.split('|').map((title) => ({ ns: 0, title, missing: true })) },
    })));
    const map = await client.queryTitles(Array.from({ length: 51 }, (_, i) => `t${i}`));
    assert.equal(map.get('t0').ok, false);
    assert.equal(map.get('t50').ok, true);
  });
});

describe('wikimedia: recheckTitle', () => {
  test('상태별 결과', async () => {
    const { client } = setup(() => json(TITLES_BODY));
    const checkedAt = NOW.toISOString();
    for (const [title, status, wikiTitle] of [
      ['있음', 'exists', '있음'], ['넘김', 'redirect', '도착'],
      ['동음이의', 'disambiguation', '동음이의'], ['없음', 'none', null],
    ]) {
      assert.deepEqual(await client.recheckTitle(title), { ok: true, status, wikiTitle, checkedAt });
    }
  });

  test('실패하면 재시도 없이 이유를 알린다', async () => {
    const slow = setup(timeout);
    assert.deepEqual(await slow.client.recheckTitle('없음'), { ok: false, error: 'timeout' });
    const busy = setup(FAILURES['429 반복']);
    assert.deepEqual(await busy.client.recheckTitle('없음'), { ok: false, error: 'unavailable' });
    assert.equal(busy.requests.length, 1);
  });
});

describe('wikimedia: lookupWikidata', () => {
  const claim = (id) => ({ P31: [{ mainsnak: { datavalue: { value: { id } } } }] });
  const search = [
    { id: 'Q1', label: '무등산', match: { type: 'label', language: 'ko', text: '무등산' } },
    { id: 'Q2', label: '광주의 산', match: { type: 'alias', language: 'ko', text: '무등산' }, aliases: ['무등산'] },
    { id: 'Q3', label: '무등산 국립공원', match: { type: 'label', language: 'ko', text: '무등산 국립공원' } },
    { id: 'Q4', label: '무등산', match: { type: 'label', language: 'ko', text: '무등산' } },
  ];
  const entities = {
    Q1: {
      labels: { ko: { value: '무등산' } },
      claims: claim('Q8502'),
      sitelinks: { kowiki: { title: '무등산 (광주)' }, enwiki: { title: 'Mudeungsan' }, zhwiki: { title: '無等山' } },
    },
    Q2: { labels: {}, aliases: { ko: [{ value: '무등산' }] }, claims: claim('Q5'), sitelinks: {} },
    Q3: { labels: {}, claims: claim('Q4830453'), sitelinks: { jawiki: { title: '無等山国立公園' } } },
    Q4: { labels: {} },
  };

  test('일치 종류, 언어판, 항목 종류', async () => {
    const { client, requests } = setup(({ action }) => json(action === 'wbsearchentities' ? { search } : { entities }));
    const res = await client.lookupWikidata('무등산');
    assert.deepEqual(res, {
      ok: true,
      candidates: [
        { id: 'Q1', label: '무등산', matchKind: 'label', sitelinks: { kowiki: '무등산 (광주)', other: ['en', 'zh'] }, entityType: 'other' },
        { id: 'Q2', label: '무등산', matchKind: 'alias', sitelinks: { kowiki: null, other: [] }, entityType: 'person' },
        { id: 'Q3', label: '무등산 국립공원', matchKind: 'similar', sitelinks: { kowiki: null, other: ['ja'] }, entityType: 'company' },
        { id: 'Q4', label: '무등산', matchKind: 'label', sitelinks: { kowiki: null, other: [] }, entityType: 'other' },
      ],
    });
    assert.deepEqual(requests.map((r) => [r.host, r.params.action]),
      [['wikidata.test', 'wbsearchentities'], ['wikidata.test', 'wbgetentities']]);
    assert.equal(requests[0].params.search, '무등산');
    assert.equal(requests[1].params.ids, 'Q1|Q2|Q3|Q4');
    assert.ok(requests.every((r) => !('Authorization' in r.headers)));
  });

  test('후보가 없으면 빈 목록이고 두 번째 조회를 하지 않는다', async () => {
    const { client, requests } = setup(() => json({ search: [] }));
    assert.deepEqual(await client.lookupWikidata('없음'), { ok: true, candidates: [] });
    assert.equal(requests.length, 1);
  });

  test('어느 단계에서 실패해도 ok: false', async () => {
    const failed = { ok: false, candidates: [] };
    for (const [name, respond] of Object.entries(FAILURES)) {
      const first = setup(respond);
      assert.deepEqual(await first.client.lookupWikidata('무등산'), failed, name);
      const second = setup((params) => (params.action === 'wbsearchentities' ? json({ search }) : respond(params)));
      assert.deepEqual(await second.client.lookupWikidata('무등산'), failed, name);
    }
    const lacking = setup(({ action }) => json(action === 'wbsearchentities' ? { search } : { entities: { Q1: entities.Q1 } }));
    assert.deepEqual(await lacking.client.lookupWikidata('무등산'), failed);
  });

  test('429는 한 번만 짧게 쉬고 재시도한다', async () => {
    const { client, requests, sleeps } = setup(() => throttled('60'));
    await client.lookupWikidata('무등산');
    assert.equal(requests.length, 2);
    assert.deepEqual(sleeps, [5000]);
  });
});

describe('wikimedia: backlinksCount', () => {
  test('문서 수를 센다', async () => {
    const { client, requests } = setup(() => json({ query: { backlinks: [{ title: 'a' }, { title: 'b' }] } }));
    assert.equal(await client.backlinksCount('없음'), 2);
    const { params } = requests[0];
    assert.deepEqual([params.list, params.bltitle, params.blnamespace, params.blfilterredir, params.bllimit],
      ['backlinks', '없음', '0', 'nonredirects', '500']);
    const none = setup(() => json({ query: { backlinks: [] } }));
    assert.equal(await none.client.backlinksCount('없음'), 0);
  });

  test('실패하면 0이 아니라 null', async () => {
    for (const [name, respond] of Object.entries(FAILURES)) {
      assert.equal(await setup(respond).client.backlinksCount('없음'), null, name);
    }
  });
});
