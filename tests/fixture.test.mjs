// 예시 스냅샷의 모양과 내용 검사.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FIELDS, ALL_FIELD_KEYS } from '../config/fields.mjs';
import { THRESHOLDS } from '../config/thresholds.mjs';
import { serializeSnapshot } from '../scripts/build-fixture.mjs';
import { SOLID_WIKI_STATUS, isBlankStatus } from '../src/core/match.mjs';
import { domainOf, isOfficialSite, isWikipediaOrWikidata, summarizeSources } from '../src/core/sources.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const raw = readFileSync(new URL('../src/fixtures/snapshot.example.json', import.meta.url), 'utf8');
const snapshot = JSON.parse(raw);
const names = Object.values(snapshot.names);
const slugs = new Set(names.map((n) => n.slug));
const isBlank = (n) => isBlankStatus(n.wiki.status);
const D = (n) => new Set(n.sources.map((s) => domainOf(s.url))).size;

// 이 파일이 스스로 걸리지 않도록 금지어를 나눠 적는다.
const BANNED = new RegExp([['pick', 'le'], ['피', '클'], ['멘', '디'], ['men', 'dy']].map((p) => p.join('')).join('|'), 'i');
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

// 지시서 11절: 분야별 이름 수와 최대 M.
const EXPECTED = {
  'products-baby-boardgames': [12, 126], 'places-travel-mountains': [13, 176], 'content-film-korean': [13, 203],
  'places-travel-parks': [10, 136], 'places-travel-attractions': [14, 116], 'places-travel-unesco': [12, 112],
  'events-cultural': [14, 111], 'events-gaming': [15, 123], 'content-film-japanese': [12, 151],
  'content-film-european': [11, 159], 'content-film-chinese': [14, 130], 'animals-wildlife': [13, 82],
};

test('최상위 스키마', () => {
  assert.deepEqual(Object.keys(snapshot), [
    'schema_version', 'mode', 'edition', 'meta', 'categories', 'names', 'questions', 'new_name_ids', 'filled_name_ids',
  ]);
  assert.equal(snapshot.schema_version, 1);
  assert.equal(snapshot.mode, 'fixture');
  assert.equal(snapshot.meta.fixture, true);
  assert.deepEqual(snapshot.edition, {
    week_start: '2026-12-20', previous_week: '2026-12-13', methodology_version: '7.3', state: 'live',
    run_completed_at: '2026-12-21T01:40:00Z', published_at: '2026-12-22T00:30:00Z', stale_at: null,
  });
  assert.equal(snapshot.meta.genrank_refresh.status, 'fixture');
  assert.deepEqual(snapshot.filled_name_ids, []);
});

test('저장된 파일은 생성 스크립트의 결과와 같다', () => {
  assert.equal(raw, serializeSnapshot());
});

test('분야 12개가 설정 순서와 같고 이름 수와 최대 M이 시드와 같다', () => {
  assert.deepEqual(snapshot.categories.map((c) => [c.key, c.name]), FIELDS.map((f) => [f.key, f.name]));
  assert.equal(names.length, 153);
  for (const c of snapshot.categories) {
    const ms = c.name_ids.map((id) => snapshot.names[id].mentions_4w);
    assert.deepEqual([ms.length, ms[0]], EXPECTED[c.key], c.key);
    assert.deepEqual(ms, ms.toSorted((a, b) => b - a), c.key);
    assert.equal(c.question_count, 3);
    assert.equal(c.wiki_cited_week, '2026-12-20');
    assert.ok(c.wiki_cited_answers === null || Number.isInteger(c.wiki_cited_answers));
  }
  assert.deepEqual(snapshot.categories.flatMap((c) => c.name_ids).sort(), Object.keys(snapshot.names).sort());
});

test('이름 필드', () => {
  assert.equal(slugs.size, names.length);
  for (const [id, n] of Object.entries(snapshot.names)) {
    assert.equal(n.id, id);
    assert.match(id, /^fx:[a-z-]+:\d{2}$/);
    assert.match(n.slug, /^fx-[a-z-]+-\d{2}$/);
    assert.ok(n.label.length > 0);
    assert.ok(ALL_FIELD_KEYS.includes(n.category_key), id);
    assert.deepEqual(n.category_keys, [n.category_key]);
    assert.ok(Object.hasOwn(SOLID_WIKI_STATUS, n.wiki.status), id);
    assert.ok(Number.isInteger(n.mentions_4w) && n.mentions_4w >= (isBlank(n) ? 6 : 1), id);
    assert.equal(n.trials_4w, Math.max(n.mentions_4w + 12, 48));
    assert.equal(n.partial_surface, false);
    assert.equal(n.wiki.first_blank_at, isBlank(n) ? '2026-12-20' : null);
    assert.equal(n.wiki.wiki_title === null, isBlank(n), id);
    assert.equal(n.wiki.other_lang !== null, n.wiki.status === 'other_lang_only', id);
    assert.equal(n.wiki.backlinks > 0, n.wiki.status === 'exists', id);
    assert.ok(n.questions.length >= 2 && n.questions.length <= 3);
    assert.ok(n.neighbors.length >= 2 && n.neighbors.length <= 4);
    for (const x of n.neighbors) {
      assert.equal(x.status, 'exists');
      const target = names.find((m) => m.category_key === n.category_key && m.label === x.label);
      assert.equal(target?.wiki.status, 'exists');
      assert.notEqual(target.id, id);
    }
  }
});

test('출처: 도메인 수 D와 제외 규칙', () => {
  for (const n of names) {
    assert.equal(summarizeSources(n.sources).D, D(n), n.id);
    if (!isBlank(n)) assert.deepEqual(n.sources, [], n.id);
    assert.equal(new Set(n.sources.map((s) => s.url)).size, n.sources.length);
    for (const s of n.sources) {
      assert.equal(s.domain, domainOf(s.url));
      assert.equal(isWikipediaOrWikidata(s.url), false);
      assert.equal(isOfficialSite(s.url, n.site_host), false);
      assert.match(s.title, /예시 출처 \d+$/);
      assert.equal(snapshot.questions[s.question_slug]?.text, s.question_text);
    }
  }
});

test('빈 문서와 첫 화면 후보', () => {
  const ready = names.filter((n) => isBlank(n) && D(n) >= THRESHOLDS.MIN_SOURCE_DOMAINS);
  assert.ok(ready.length >= 15, `D 2 이상 ${ready.length}개`);
  assert.ok(ready.some((n) => n.mentions_4w >= THRESHOLDS.FIRST_SCREEN_MIN_M));
  assert.ok(names.some((n) => isBlank(n) && D(n) === 1), '출처 부족 예시');
  for (const c of snapshot.categories) {
    const blanks = c.name_ids.map((id) => snapshot.names[id]).filter(isBlank);
    assert.ok(blanks.length >= 1, c.key);
    // 새 이름은 M이 큰 빈 문서 1~2개다.
    const fresh = blanks.filter((n) => n.new_this_week).length;
    assert.ok(fresh === 1 || fresh === 2, c.key);
    assert.ok(blanks.slice(0, fresh).every((n) => n.new_this_week), c.key);
  }
  assert.deepEqual(names.filter((n) => n.new_this_week).map((n) => n.id).sort(), snapshot.new_name_ids.toSorted());
  assert.ok(snapshot.new_name_ids.every((id) => isBlank(snapshot.names[id])));
});

test('질문', () => {
  assert.equal(Object.keys(snapshot.questions).length, 36);
  for (const [slug, q] of Object.entries(snapshot.questions)) {
    assert.equal(q.slug, slug);
    assert.equal(q.week_start, '2026-12-20');
    assert.equal(FIELDS.find((f) => f.key === q.category_key)?.name, q.category_name);
    for (const s of q.blank_slugs) assert.ok(slugs.has(s), s);
    const expected = names.filter((n) => isBlank(n) && n.questions.some((x) => x.slug === slug)).map((n) => n.slug);
    assert.deepEqual(q.blank_slugs.toSorted(), expected.sort());
  }
  for (const n of names) {
    for (const q of n.questions) assert.equal(snapshot.questions[q.slug]?.text, q.text);
  }
});

test('금지어와 그림 문자 0건: 스냅샷', () => {
  assert.doesNotMatch(raw, BANNED);
  assert.doesNotMatch(raw, EMOJI);
});

test('금지어와 그림 문자 0건: 소스 파일의 경로와 내용', () => {
  let checked = 0;
  for (const dir of ['config', 'scripts', 'src', 'tests']) {
    for (const entry of readdirSync(`${ROOT}${dir}`, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const path = `${entry.parentPath}/${entry.name}`;
      const body = readFileSync(path, 'utf8');
      for (const re of [BANNED, EMOJI]) {
        assert.equal(re.test(path.slice(ROOT.length)) || re.test(body), false, path);
      }
      checked += 1;
    }
  }
  assert.ok(checked >= 14);
});
