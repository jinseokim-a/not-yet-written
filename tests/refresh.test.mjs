// 주간 갱신, 저장소, CLI 테스트. GenRank와 위키 API는 모두 가짜 응답이고 파일은 임시 폴더에만 쓴다.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runRefresh } from '../src/server/refresh.mjs';
import {
  appendRefreshLog, createEtagStore, loadLatestLive, loadRefreshLog, loadSnapshot, saveSnapshot,
} from '../src/server/store.mjs';
import { loadDevVars, main, parseArgs, summarize } from '../scripts/refresh.mjs';

const KEY = 'test_key_dummy_value';
const SECRET_ANSWER = '저장하면 안 되는 답변 원문';
const PREV_WEEK = '2026-12-13';
const WEEK = '2026-12-20';
const MONDAY = new Date('2026-12-21T01:00:00Z');
const SUNDAY = new Date('2026-12-26T15:00:00Z'); // KST 12-27 00:00
const BOARD = 'products-baby-boardgames';
const MOUNTAIN = 'places-travel-mountains';

const tempDirs = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'nyw-'));
  tempDirs.push(dir);
  return dir;
}

const realFetch = globalThis.fetch;
const savedEnv = {};
before(() => {
  for (const k of ['SNAPSHOT_PATH', 'GENRANK_API_BASE', 'WIKI_API_BASE', 'WIKIDATA_API_BASE']) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  globalThis.fetch = async () => { throw new Error('테스트에서 실제 fetch를 불렀다'); };
});
after(() => {
  globalThis.fetch = realFetch;
  for (const [k, v] of Object.entries(savedEnv)) if (v !== undefined) process.env[k] = v;
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const apiError = (status, code, headers) => json({ error: SECRET_ANSWER, code }, status, headers);

// ---- 가짜 세계 ----
// 101 새 이름·빈 문서, 102 지난주 빈 문서에서 문서가 생김, 103 넘겨주기, 104 영어판만 있음, 201 산 분야의 빈 문서
const row = (id, name, mentions) => ({
  id, slug: `n-${id}`, name, rank: 77001, cells: [{ model_id: 'a', trials: 20, mentions }, { model_id: 'b', trials: 20, mentions: 1 }],
});
const WIKI_PAGES = {
  '루미큐브': {}, '이웃 문서': {}, '할리 갈리': { redirect: '할리갈리' }, '이웃 동음이의': { disambiguation: true },
};

const RUNS = [
  { id: 4, week_start: '2026-12-27', status: 'running' },
  { id: 3, week_start: WEEK, status: 'completed', completed_at: '2026-12-21T00:30:00Z' },
  { id: 2, week_start: PREV_WEEK, status: 'completed', completed_at: '2026-12-14T00:30:00Z' },
];

function genrankRoutes() {
  const overview = (id, extra) => ({
    entity: { id, slug: `n-${id}`, site: null },
    questions: [{ slug: 'q-board', text: '가족이 함께 할 보드게임은?', status: 'active' }],
    co_mentions: [],
    partial: [],
    ...extra,
  });
  const citation = (url, title = '자료') => ({ url, domain: 'wrong.example', title, type: 'blog' });
  return {
    '/runs': { runs: RUNS },
    '/categories': {
      categories: [
        { key: BOARD, name_ko: '보드게임 및 퍼즐', questions: 9 },
        { key: MOUNTAIN, name_ko: '산 및 등산로', questions: 4 },
      ],
    },
    [`/categories/${BOARD}/matrix`]: {
      rows: [
        row(103, '할리 갈리', 5), row(101, '새 놀이', 9), row(102, '루미큐브', 19), row(104, '외국 놀이', 7),
        { ...row(105, '횟수 없음', 1), cells: [{ model_id: 'a', trials: null, mentions: null }] },
      ],
    },
    [`/categories/${MOUNTAIN}/matrix`]: { rows: [row(201, '작은 산', 3), row(101, '새 놀이', 2)] },
    [`/categories/${BOARD}/rankings`]: (q) => ({
      week_start: q.week,
      methodology_version: '7.3',
      rankings: (q.week === WEEK ? [102, 101, 104, 103] : [102, 104, 103])
        .map((id, i) => ({ id, rank: 77001 + i, score: 88001.5 })),
    }),
    [`/categories/${MOUNTAIN}/rankings`]: (q) => (q.week === WEEK
      ? { week_start: WEEK, methodology_version: '7.3', rankings: [{ id: 201, rank: 1 }] }
      : apiError(404, 'WEEK_NOT_MEASURED')),
    [`/categories/${BOARD}/citations`]: {
      domains: [{ domain: 'a.com', responses: 30 }, { domain: 'ko.wikipedia.org', responses: 12 }],
    },
    [`/categories/${MOUNTAIN}/citations`]: { domains: [{ domain: 'a.com', responses: 3 }] },
    '/entities/101/overview': overview(101, {
      entity: { id: 101, site: { host: 'www.official.co.kr' } },
      questions: [
        { slug: 'q-old', text: '지난 질문', status: 'retired' },
        { slug: 'q-board', text: '가족이 함께 할 보드게임은?', status: 'active' },
        { slug: 'q-two', text: '둘이 할 보드게임은?', status: 'active' },
      ],
      co_mentions: [{ id: 1, name: '이웃 문서' }, { id: 2, name: '이웃 없음' }, { id: 3, name: '이웃 동음이의' }],
    }),
    '/entities/104/overview': overview(104),
    // site 항목 자체가 없으면 /entities/{id}로 한 번 더 확인한다.
    '/entities/201/overview': overview(201, {
      entity: { id: 201 }, questions: [{ slug: 'q-missing', text: '오르기 쉬운 산은?', status: 'active' }],
    }),
    '/entities/201': { entity: { id: 201, site: { host: 'mountain.go.kr' } } },
    '/questions/q-board/results': {
      question: { slug: 'q-board', categories: [BOARD] },
      responses: [
        {
          status: 'ok',
          response_text: SECRET_ANSWER,
          entities: [{ id: 101, rank: 77001 }, { id: 102, rank: 77002 }],
          citations: [
            citation('https://blog.a.com/1?utm_source=x'), citation('https://a.com/2'),
            citation('https://ko.wikipedia.org/wiki/x'), citation('https://shop.official.co.kr/p'),
          ],
        },
        // 101이 나오지 않은 답변의 출처는 101의 출처가 아니다.
        { status: 'ok', response_text: SECRET_ANSWER, entities: [{ id: 104 }], citations: [citation('https://only104.com/1')] },
      ],
    },
    '/questions/q-two/results': {
      question: { slug: 'q-two', categories: [BOARD] },
      responses: [{ response_text: SECRET_ANSWER, entities: [{ id: 101 }], citations: [citation('https://www.b.co.kr/3')] }],
    },
    '/questions/q-missing/results': () => apiError(404, 'WEEK_NOT_MEASURED'),
  };
}

function wikiAnswer(p, pages = WIKI_PAGES) {
  if (p.action === 'wbsearchentities') {
    return json({ search: p.search === '외국 놀이' ? [{ id: 'Q9', label: '외국 놀이', match: { type: 'label', text: '외국 놀이' } }] : [] });
  }
  if (p.action === 'wbgetentities') return json({ entities: { Q9: { sitelinks: { enwiki: { title: 'Foreign' } } } } });
  if (p.list === 'backlinks') return json({ query: { backlinks: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] } });
  const titles = p.titles.split('|');
  return json({
    query: {
      redirects: titles.filter((t) => pages[t]?.redirect).map((t) => ({ from: t, to: pages[t].redirect })),
      pages: titles.map((t) => (pages[t]
        ? { ns: 0, title: pages[t].redirect ?? t, ...(pages[t].disambiguation && { pageprops: { disambiguation: '' } }) }
        : { ns: 0, title: t, missing: true })),
    },
  });
}

function prevSnapshot(week = PREV_WEEK) {
  const name = (id, status, firstBlank) => [id, { id, slug: `n-${id}`, wiki: { status, first_blank_at: firstBlank } }];
  return {
    schema_version: 1,
    mode: 'live',
    fixture: false,
    edition: { week_start: week, previous_week: '2026-12-06', methodology_version: '7.3', state: 'live' },
    meta: {},
    categories: [],
    names: Object.fromEntries([name('102', 'none', '2026-12-06'), name('104', 'other_lang_only', '2026-12-06')]),
    questions: {},
    new_name_ids: [],
    filled_name_ids: [],
  };
}

// routes와 wiki를 바꿔 상황을 만든다. 라우트 값은 본문, 또는 본문이나 Response를 돌려주는 함수다.
function world({ routes = {}, wiki = wikiAnswer, prev = prevSnapshot(), ...options } = {}) {
  const storeDir = tempDir();
  if (prev) saveSnapshot(prev, { storeDir });
  const latest = join(storeDir, 'snapshots', 'latest.json');
  const w = { storeDir, latest, requests: [], wikiRequests: [], events: [], logs: [] };
  w.before = prev ? readFileSync(latest, 'utf8') : null;
  const all = { ...genrankRoutes(), ...routes };
  w.options = {
    apiKey: KEY,
    storeDir,
    fieldKeys: [BOARD, MOUNTAIN],
    now: () => MONDAY,
    sleep: async (ms) => { w.events.push(ms); },
    log: (entry) => w.logs.push(entry),
    fetchImpl: async (url, { headers }) => {
      const u = new URL(url);
      const path = u.pathname.replace('/api/v2', '');
      w.requests.push({ url: u, path, headers });
      w.events.push(path);
      assert.ok(path in all, `준비하지 않은 경로: ${path}`);
      const answer = typeof all[path] === 'function' ? all[path](Object.fromEntries(u.searchParams)) : all[path];
      return answer instanceof Response ? answer : json(answer);
    },
    wikiFetchImpl: async (url, { headers }) => {
      const u = new URL(url);
      w.wikiRequests.push({ url: u, headers });
      return wiki(Object.fromEntries(u.searchParams));
    },
    ...options,
  };
  w.run = () => runRefresh(w.options);
  w.latestText = () => (existsSync(latest) ? readFileSync(latest, 'utf8') : null);
  w.assertLatestKept = () => assert.equal(w.latestText(), w.before);
  return w;
}

const allFiles = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

function assertNoSecrets(w, extra = '') {
  const texts = [...allFiles(w.storeDir).map((f) => readFileSync(f, 'utf8')), JSON.stringify(w.logs), extra];
  for (const text of texts) {
    for (const secret of [KEY, 'grk_', 'Bearer', 'Authorization', 'response_text', SECRET_ANSWER]) {
      assert.ok(!text.includes(secret), `남으면 안 되는 문자열: ${secret}`);
    }
  }
}

describe('refresh: 정상 갱신', () => {
  let w;
  let result;
  let snap;
  before(async () => {
    w = world();
    result = await w.run();
    snap = JSON.parse(w.latestText());
  });

  test('결과와 에디션', () => {
    assert.deepEqual(result, {
      status: 'updated', week_start: WEEK, previous_week: PREV_WEEK, reason: null, calls: w.requests.length, names: 5, blank: 3, published: true, snapshotPath: w.latest,
    });
    assert.equal(snap.mode, 'live');
    assert.equal(snap.fixture, false);
    assert.deepEqual(snap.edition, {
      week_start: WEEK,
      previous_week: PREV_WEEK,
      methodology_version: '7.3',
      state: 'live',
      run_completed_at: '2026-12-21T00:30:00Z',
      published_at: MONDAY.toISOString(),
      stale_at: null,
    });
    assert.equal(snap.meta.genrank_refresh.calls, w.requests.length);
    assert.ok(existsSync(join(w.storeDir, 'snapshots', `${WEEK}.json`)));
    assert.equal(loadSnapshot({ snapshotPath: '', storeDir: w.storeDir }).source, 'live');
  });

  test('스냅샷은 픽스처의 항목을 모두 가진다', () => {
    const { snapshot: fixture } = loadSnapshot({ snapshotPath: '', storeDir: tempDir() });
    const first = (o) => Object.values(o)[0];
    const covers = (actual, expected, label) => {
      for (const k of Object.keys(expected)) assert.ok(k in actual, `${label}.${k}`);
    };
    covers(snap, fixture, 'snapshot');
    covers(snap.edition, fixture.edition, 'edition');
    covers(snap.meta, fixture.meta, 'meta');
    covers(snap.meta.genrank_refresh, fixture.meta.genrank_refresh, 'genrank_refresh');
    covers(snap.categories[0], fixture.categories[0], 'category');
    covers(first(snap.questions), first(fixture.questions), 'question');
    const withSource = Object.values(fixture.names).find((n) => n.sources.length > 0);
    covers(snap.names['101'], withSource, 'name');
    covers(snap.names['101'].wiki, withSource.wiki, 'wiki');
    covers(snap.names['101'].sources[0], withSource.sources[0], 'source');
  });

  test('분야: 이름은 M 순서, 위키백과 인용은 상위에 없으면 null', () => {
    const [board, mountain] = snap.categories;
    assert.deepEqual(board, {
      key: BOARD, name: '보드게임 및 퍼즐', question_count: 9, wiki_cited_answers: 12, wiki_cited_week: WEEK, name_ids: ['102', '101', '104', '103'],
    });
    assert.equal(mountain.wiki_cited_answers, null);
    assert.ok(!('105' in snap.names), '횟수를 모르는 이름은 넣지 않는다');
    assert.deepEqual(snap.names['101'].category_keys, [BOARD, MOUNTAIN]);
    assert.equal(snap.names['101'].category_key, BOARD);
    assert.equal(snap.names['101'].mentions_4w, 10);
    assert.equal(snap.names['101'].trials_4w, 40);
  });

  test('출처와 도메인 수 D', () => {
    const n = snap.names['101'];
    assert.deepEqual(n.sources.map((s) => [s.url, s.domain, s.question_slug]), [
      ['https://a.com/2', 'a.com', 'q-board'],
      ['https://blog.a.com/1', 'a.com', 'q-board'],
      ['https://www.b.co.kr/3', 'b.co.kr', 'q-two'],
    ]);
    assert.deepEqual(n.source_domains, ['a.com', 'b.co.kr']);
    assert.equal(n.source_domain_count, 2);
    assert.equal(n.sources_checked, true);
    assert.equal(n.site_host, 'official.co.kr');
    assert.equal(n.official_site_known, true);

    assert.deepEqual(snap.names['104'].source_domains, ['only104.com']);
    assert.equal(snap.names['104'].official_site_known, false);
    // 질문 결과가 없으면 출처가 0개인 것과 구분한다.
    assert.equal(snap.names['201'].source_domain_count, 0);
    assert.equal(snap.names['201'].sources_checked, false);
    assert.equal(snap.names['201'].site_host, 'mountain.go.kr');
  });

  test('문서 유무, 역링크, 이어 줄 문서', () => {
    const wiki = (id) => snap.names[id].wiki;
    assert.deepEqual(['101', '102', '103', '104', '201'].map((id) => wiki(id).status),
      ['none', 'exists', 'redirect', 'other_lang_only', 'none']);
    assert.equal(wiki('104').other_lang, 'en');
    assert.equal(wiki('103').wiki_title, '할리갈리');
    assert.equal(wiki('101').backlinks, 3);
    assert.equal(wiki('102').backlinks, null);
    assert.equal(wiki('101').first_blank_at, WEEK);
    assert.equal(wiki('104').first_blank_at, '2026-12-06');
    assert.equal(wiki('102').first_blank_at, null);
    assert.deepEqual(snap.names['101'].neighbors, [{ label: '이웃 문서', wiki_title: '이웃 문서', status: 'exists' }]);
  });

  test('주간 변화와 질문', () => {
    assert.deepEqual(snap.new_name_ids, ['101']);
    assert.deepEqual(Object.values(snap.names).filter((n) => n.new_this_week).map((n) => n.id), ['101']);
    assert.deepEqual(snap.filled_name_ids, ['102']);
    assert.deepEqual(Object.keys(snap.questions).sort(), ['q-board', 'q-missing', 'q-two']);
    assert.deepEqual(snap.questions['q-board'].blank_slugs.sort(), ['n-101', 'n-104']);
    assert.equal(snap.questions['q-board'].category_name, '보드게임 및 퍼즐');
  });

  test('인증 헤더는 GenRank 요청에만 있다', () => {
    assert.ok(w.requests.length > 0 && w.wikiRequests.length > 0);
    for (const { url, headers } of w.requests) {
      assert.equal(url.host, 'www.genrank.com');
      assert.equal(new Headers(headers).get('authorization'), `Bearer ${KEY}`);
      assert.equal(url.searchParams.get('language'), 'ko');
    }
    for (const { url, headers } of w.wikiRequests) {
      assert.ok(['ko.wikipedia.org', 'www.wikidata.org'].includes(url.host));
      assert.equal(new Headers(headers).get('authorization'), null);
      assert.ok(!JSON.stringify([url.href, headers]).includes('grk_'));
    }
  });

  test('키, 답변 원문, rank와 score 값을 파일과 로그에 남기지 않는다', () => {
    assertNoSecrets(w, JSON.stringify(result));
    assert.ok(!/7700\d|88001|"(rank|score)"/.test(w.latestText()));
    for (const entry of w.logs) assert.deepEqual(Object.keys(entry).sort(), ['code', 'path', 'status']);
  });

  test('같은 질문은 한 번만 묻고, 다시 돌리면 새 주가 없다', async () => {
    const paths = w.requests.map((r) => r.path);
    assert.equal(paths.filter((p) => p === '/questions/q-board/results').length, 1);
    assert.equal((await w.run()).status, 'unchanged');
  });
});

describe('refresh: 부르지 않거나 바꾸지 않는 경우', () => {
  test('일요일(KST)에는 어떤 fetch도 부르지 않는다', async () => {
    const w = world({ now: () => SUNDAY });
    const result = await w.run();
    assert.equal(result.status, 'skipped_sunday');
    assert.equal(result.calls, 0);
    assert.equal(w.requests.length, 0);
    assert.equal(w.wikiRequests.length, 0);
    w.assertLatestKept();
  });

  test('키가 없으면 부르지 않는다', async () => {
    const w = world({ apiKey: '' });
    assert.equal((await w.run()).status, 'no_key');
    assert.equal(w.requests.length + w.wikiRequests.length, 0);
  });

  test('새 주가 없으면 /runs만 부르고 끝낸다', async () => {
    const w = world({ prev: prevSnapshot(WEEK) });
    const result = await w.run();
    assert.equal(result.status, 'unchanged');
    assert.deepEqual(w.requests.map((r) => r.path), ['/runs']);
    assert.equal(w.wikiRequests.length, 0);
    w.assertLatestKept();
  });

  test('새 주의 측정이 끝나지 않았으면 기다린다', async () => {
    const runs = [{ week_start: WEEK, status: 'running' }, { week_start: PREV_WEEK, status: 'completed' }];
    const w = world({ routes: { '/runs': { runs } } });
    assert.equal((await w.run()).status, 'unchanged');
    w.assertLatestKept();
  });

  test('/runs가 304면 조건 없이 한 번 더 묻는다', async () => {
    let n = 0;
    const w = world({
      routes: { '/runs': () => { n += 1; return n === 1 ? new Response(null, { status: 304 }) : { runs: RUNS }; } },
    });
    writeFileSync(join(w.storeDir, 'http-cache.json'), JSON.stringify({ '/runs?scope=national&weeks=4': '"v1"' }));
    assert.equal((await w.run()).status, 'updated');
    const [first, second] = w.requests.filter((r) => r.path === '/runs');
    assert.equal(first.headers['If-None-Match'], '"v1"');
    assert.ok(!('If-None-Match' in second.headers));
  });

  test('dryRun은 아무 파일도 바꾸지 않는다', async () => {
    const w = world({ dryRun: true });
    const files = allFiles(w.storeDir).sort();
    const result = await w.run();
    assert.equal(result.status, 'updated');
    assert.equal(result.published, false);
    assert.deepEqual(allFiles(w.storeDir).sort(), files);
    w.assertLatestKept();
  });
});

describe('refresh: 한도와 오류', () => {
  test('429 RATE_LIMITED는 Retry-After만큼 쉰 뒤 이어서 끝낸다', async () => {
    let n = 0;
    const path = `/categories/${BOARD}/matrix`;
    const normal = genrankRoutes()[path];
    const w = world({
      routes: { [path]: () => { n += 1; return n === 1 ? apiError(429, 'RATE_LIMITED', { 'retry-after': '37' }) : normal; } },
    });
    assert.equal((await w.run()).status, 'updated');
    const at = w.events.indexOf(path);
    assert.deepEqual(w.events.slice(at, at + 3), [path, 37000, path]);
    assertNoSecrets(w);
  });

  for (const path of ['/runs', `/categories/${MOUNTAIN}/citations`, '/entities/101/overview', '/questions/q-board/results']) {
    test(`QUOTA_EXCEEDED면 저장하지 않는다: ${path}`, async () => {
      const w = world({ routes: { [path]: () => apiError(429, 'QUOTA_EXCEEDED', { 'retry-after': '3600' }) } });
      const result = await w.run();
      assert.equal(result.status, 'quota_exhausted');
      assert.equal(result.reason, 'QUOTA_EXCEEDED');
      assert.equal(w.requests.at(-1).path, path, '한도를 다 쓴 뒤에는 부르지 않는다');
      assert.deepEqual(readdirSync(join(w.storeDir, 'snapshots')).sort(), [`${PREV_WEEK}.json`, 'latest.json']);
      w.assertLatestKept();
      assertNoSecrets(w, JSON.stringify(result));
    });
  }

  test('남은 한도가 10% 이하면 멈춘다', async () => {
    const w = world({
      routes: { '/categories': () => json(genrankRoutes()['/categories'], 200, { 'x-quota-limit': '100', 'x-quota-remaining': '10' }) },
    });
    const result = await w.run();
    assert.deepEqual([result.status, result.reason, result.calls], ['quota_exhausted', 'QUOTA_RESERVE', 2]);
    w.assertLatestKept();
  });

  test('인증 실패, 서버 오류, 호출 상한, 빠진 분야는 failed', async () => {
    for (const [extra, reason] of [
      [{ routes: { '/runs': () => apiError(401, 'UNAUTHORIZED') } }, 'UNAUTHORIZED'],
      [{ routes: { '/entities/101/overview': () => apiError(500, 'INTERNAL_ERROR') } }, 'INTERNAL_ERROR'],
      [{ maxCalls: 4 }, 'MAX_CALLS'],
      [{ fieldKeys: [BOARD, 'animals-wildlife'] }, 'missing_fields:animals-wildlife'],
    ]) {
      const w = world(extra);
      const result = await w.run();
      assert.deepEqual([result.status, result.reason], ['failed', reason]);
      w.assertLatestKept();
      assertNoSecrets(w, JSON.stringify(result));
    }
  });

  test('합쳐진 이름은 새 id로 바꾸고 내려간 이름은 뺀다', async () => {
    const routes = genrankRoutes();
    const w = world({
      routes: {
        '/entities/101/overview': () => json({ redirected_to: 901 }, 301),
        '/entities/901/overview': { ...routes['/entities/101/overview'], entity: { id: 901, slug: 'n-901', site: null } },
        '/entities/104/overview': () => apiError(410, 'GONE'),
      },
    });
    assert.equal((await w.run()).status, 'updated');
    const snap = JSON.parse(w.latestText());
    assert.deepEqual(Object.keys(snap.names).sort(), ['102', '103', '201', '901']);
    assert.equal(snap.names['901'].slug, 'n-901');
    assert.ok(snap.names['901'].source_domain_count >= 2);
    assert.deepEqual(snap.new_name_ids, ['901']);
    assert.ok(snap.categories[0].name_ids.includes('901'));
  });
});

describe('refresh: 게시 조건', () => {
  async function assertPartial(w, reason) {
    const result = await w.run();
    assert.equal(result.status, 'partial');
    assert.equal(result.published, false);
    assert.ok(result.reason.split(',').includes(reason), result.reason);
    w.assertLatestKept();
    assert.ok(!existsSync(join(w.storeDir, 'snapshots', `${WEEK}.json`)));
    const building = JSON.parse(readFileSync(join(w.storeDir, 'snapshots', `${WEEK}.building.json`), 'utf8'));
    assert.equal(building.edition.state, 'building');
    assert.equal(loadSnapshot({ snapshotPath: '', storeDir: w.storeDir }).snapshot.edition.week_start, PREV_WEEK);
    assertNoSecrets(w, JSON.stringify(result));
    return building;
  }

  test('위키 조회가 모두 실패하면 needs_check로 두고 게시하지 않는다', async () => {
    const building = await assertPartial(world({ wiki: () => json({}, 503) }), 'wiki_check_incomplete');
    assert.ok(Object.values(building.names).every((n) => n.wiki.status === 'needs_check'));
  });

  test('D가 2 이상인 빈 문서가 없으면 게시하지 않는다', async () => {
    const result = { ...genrankRoutes()['/questions/q-two/results'], responses: [] };
    const building = await assertPartial(world({ routes: { '/questions/q-two/results': result } }), 'no_ready_name');
    assert.equal(building.names['101'].source_domain_count, 1);
  });

  test('받지 못한 분야가 있으면 게시하지 않는다', async () => {
    await assertPartial(world({
      routes: { [`/categories/${MOUNTAIN}/matrix`]: () => apiError(404, 'NOT_FOUND') },
    }), 'fields_incomplete');
  });

  test('이름 20개 가운데 19개를 확인하면 게시하고 18개면 게시하지 않는다', async () => {
    const make = (failures) => {
      const names = Array.from({ length: 15 }, (_, i) => `덧붙인 이름 ${i}`);
      const failing = new Set(names.slice(0, failures));
      const pages = { ...WIKI_PAGES, ...Object.fromEntries(names.slice(failures).map((n) => [n, {}])) };
      const board = genrankRoutes()[`/categories/${BOARD}/matrix`];
      return world({
        routes: { [`/categories/${BOARD}/matrix`]: { rows: [...board.rows, ...names.map((n, i) => row(500 + i, n, 1))] } },
        wiki: (p) => (failing.has(p.search) ? json({}, 500) : wikiAnswer(p, pages)),
      });
    };
    const enough = await make(1).run();
    assert.deepEqual([enough.status, enough.names], ['updated', 20]);
    await assertPartial(make(2), 'wiki_check_incomplete');
  });

  test('이전 에디션이 없어도 첫 갱신을 게시한다', async () => {
    const w = world({ prev: null });
    assert.equal((await w.run()).status, 'updated');
    assert.equal(loadLatestLive({ storeDir: w.storeDir }).edition.week_start, WEEK);
  });
});

describe('store', () => {
  const load = (storeDir, snapshotPath = '') => loadSnapshot({ snapshotPath, storeDir });

  test('SNAPSHOT_PATH, 최신 live, fixture 순서로 고른다', () => {
    const storeDir = tempDir();
    const fixture = load(storeDir);
    assert.equal(fixture.source, 'fixture');
    assert.equal(fixture.snapshot.mode, 'fixture');

    saveSnapshot(prevSnapshot(), { storeDir });
    const live = load(storeDir);
    assert.deepEqual([live.source, live.snapshot.edition.week_start], ['live', PREV_WEEK]);

    const path = join(tempDir(), 'pinned.json');
    writeFileSync(path, JSON.stringify(prevSnapshot('2026-11-29')));
    process.env.SNAPSHOT_PATH = path;
    try {
      const pinned = loadSnapshot({ storeDir });
      assert.deepEqual([pinned.source, pinned.path, pinned.snapshot.edition.week_start], ['env', path, '2026-11-29']);
    } finally {
      delete process.env.SNAPSHOT_PATH;
    }
  });

  test('깨졌거나 형식이 다른 파일이면 fixture로 내려간다', () => {
    const storeDir = tempDir();
    mkdirSync(join(storeDir, 'snapshots'));
    const latest = join(storeDir, 'snapshots', 'latest.json');
    const pinned = join(storeDir, 'pinned.json');
    for (const text of ['{"schema_version":1,', '{}', 'null', JSON.stringify({ ...prevSnapshot(), names: [] })]) {
      writeFileSync(latest, text);
      writeFileSync(pinned, text);
      for (const got of [load(storeDir), load(storeDir, pinned)]) {
        assert.equal(got.source, 'fixture-fallback', text);
        assert.equal(got.snapshot.mode, 'fixture', text);
      }
      assert.equal(loadLatestLive({ storeDir }), null);
    }
    assert.equal(load(storeDir, join(storeDir, 'nope.json')).source, 'fixture-fallback');
  });

  test('바뀌지 않은 파일은 다시 읽지 않고 바뀌면 다시 읽는다', () => {
    const storeDir = tempDir();
    const { latestPath } = saveSnapshot(prevSnapshot(), { storeDir });
    const first = load(storeDir).snapshot;
    assert.equal(load(storeDir).snapshot, first);
    utimesSync(latestPath, new Date(1000), new Date(1000));
    assert.notEqual(load(storeDir).snapshot, first);
  });

  test('최근 8개 에디션만 남기고 임시 파일을 남기지 않는다', () => {
    const storeDir = tempDir();
    const weeks = Array.from({ length: 10 }, (_, i) => `2026-10-${String(i + 10)}`);
    for (const week of weeks) saveSnapshot(prevSnapshot(week), { storeDir });
    assert.deepEqual(readdirSync(join(storeDir, 'snapshots')).sort(), [...weeks.slice(2).map((d) => `${d}.json`), 'latest.json']);
    assert.throws(() => saveSnapshot({ mode: 'live' }, { storeDir }));
    assert.equal(loadLatestLive({ storeDir }).edition.week_start, weeks.at(-1));
  });

  test('ETag 저장과 갱신 기록', () => {
    const storeDir = tempDir();
    const file = join(storeDir, 'http-cache.json');
    const etags = createEtagStore(file);
    etags.set('/runs', '"v1"');
    assert.ok(!existsSync(file));
    etags.flush();
    assert.equal(createEtagStore(file).get('/runs'), '"v1"');

    for (let i = 0; i < 55; i += 1) appendRefreshLog({ status: 'updated', calls: i, headers: KEY, body: SECRET_ANSWER }, { storeDir });
    const entries = loadRefreshLog({ storeDir });
    assert.equal(entries.length, 50);
    assert.equal(entries.at(-1).calls, 54);
    assert.deepEqual(Object.keys(entries[0]), ['at', 'week_start', 'status', 'calls', 'code', 'message']);
  });
});

describe('scripts/refresh.mjs', () => {
  const forbidden = async () => { throw new Error('부르면 안 된다'); };
  async function cli(options) {
    const lines = [];
    const code = await main({
      argv: [], env: {}, devVarsPath: join(tempDir(), '.dev.vars'), storeDir: tempDir(), now: () => MONDAY, print: (l) => lines.push(l), refresh: forbidden, ...options,
    });
    return { code, text: lines.join('\n') };
  }

  test('옵션 해석', () => {
    assert.deepEqual(parseArgs([]), {});
    assert.deepEqual(parseArgs(['--dry-run', '--fields=a, b,a', '--max-calls=50', '--snapshot=/x=y.json', '--min-fields=2']), {
      dryRun: true, fieldKeys: ['a', 'b'], maxCalls: 50, snapshotPath: '/x=y.json', minFields: 2, requireAllFields: false,
    });
    for (const arg of ['--max-calls=0', '--max-calls=x', '--max-calls', '--fields=', '--snapshot=', '--dry-run=1', '--other', KEY]) {
      assert.throws(() => parseArgs([arg]), (e) => !e.message.includes(KEY), arg);
    }
  });

  test('.dev.vars는 없는 값만 채운다', () => {
    const path = join(tempDir(), '.dev.vars');
    writeFileSync(path, `# 주석\r\nA="따옴표 값"\r\nB=x=y\nC=파일\n잘못된 줄\n`);
    const env = { C: '환경' };
    loadDevVars(path, env);
    assert.deepEqual(env, { A: '따옴표 값', B: 'x=y', C: '환경' });
    loadDevVars(join(tempDir(), '없음'), env);
  });

  test('키가 없으면 일요일에도 설정 방법을 알리고 2로 끝난다', async () => {
    for (const now of [MONDAY, SUNDAY]) {
      const { code, text } = await cli({ now: () => now });
      assert.equal(code, 2);
      assert.match(text, /^GENRANK_API_KEY가 설정되지 않았다\./);
    }
  });

  test('일요일이면 부르지 않고 0으로 끝난다', async () => {
    const w = world({ now: () => SUNDAY });
    const { code, text } = await cli({
      env: { GENRANK_API_KEY: KEY }, now: () => SUNDAY, refresh: (o) => runRefresh({ ...w.options, ...o }),
    });
    assert.equal(code, 0);
    assert.match(text, /^일요일\(KST\)은 주간 측정일이라/);
    assert.equal(w.requests.length + w.wikiRequests.length, 0);
  });

  test('.dev.vars의 키로 갱신하고 키를 출력하거나 기록하지 않는다', async () => {
    const w = world();
    const devVarsPath = join(tempDir(), '.dev.vars');
    writeFileSync(devVarsPath, `GENRANK_API_KEY=${KEY}\n`);
    const { code, text } = await cli({
      devVarsPath, storeDir: w.storeDir, refresh: (o) => runRefresh({ ...w.options, ...o }),
    });
    assert.equal(code, 0);
    assert.equal(text, `${WEEK} 주 측정으로 갱신했다. 이름 5개, 빈 문서 3개, GenRank 호출 ${w.requests.length}건.`);
    const [entry] = loadRefreshLog({ storeDir: w.storeDir });
    assert.deepEqual([entry.status, entry.week_start, entry.calls], ['updated', WEEK, w.requests.length]);
    assertNoSecrets(w, text);
  });

  test('상태별 요약과 종료 코드', async () => {
    const base = { week_start: WEEK, calls: 3, names: 4, blank: 2 };
    for (const [status, reason, code, pattern] of [
      ['unchanged', 'no_new_week', 0, /바뀐 것이 없다/],
      ['partial', 'wiki_check_incomplete,no_ready_name', 1, /95%에 못 미친다, 출처 도메인이/],
      ['quota_exhausted', 'QUOTA_EXCEEDED', 1, /한도를 모두 썼다/],
      ['failed', 'UNAUTHORIZED', 1, /키가 인증되지 않았다/],
      ['failed', 'missing_fields:a,b', 1, /응답에 없는 분야: a,b/],
      ['updated', 'dry_run', 0, /저장하지 않았다/],
    ]) {
      const got = await cli({ env: { GENRANK_API_KEY: KEY }, refresh: async () => ({ ...base, status, reason }) });
      assert.equal(got.code, code, status);
      assert.match(got.text, pattern);
      assert.match(got.text, /호출 3건/);
      assert.ok(!got.text.includes(KEY));
    }
    assert.match(summarize({ ...base, status: 'partial', reason: 'no_ready_name' }), /이름 4개, 빈 문서 2개/);
  });
});
