// 내 편집 수첩(체크리스트·관심 분야·지난 방문·다음 측정)과 첫 문단 초안 빌더.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS } from '../config/fields.mjs';
import { stateCopy } from '../src/core/copy.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { nextMeasurementStart } from '../src/core/quota.mjs';
import { buildWikiDraft, buildWikiSkeleton } from '../src/core/skeleton.mjs';
import * as R from '../src/server/render.mjs';
import { NOW, SITE, EMPTY_SNAPSHOT, jsonIsland, readClient, readSnapshot, textOf, unescape } from './render_helpers.mjs';

const FIXTURE = readSnapshot();
const PAGE = { snapshot: FIXTURE, now: NOW, siteUrl: SITE };
const names = Object.values(FIXTURE.names);
const ready = names.find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count >= 2);
const few = names.find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count < 2);
const namePage = (slug) => R.renderNamePage({ ...PAGE, slug }).html;
const home = R.renderHomePage(PAGE).html;
const js = readClient('app.js');

test('체크리스트: 빈 문서 이름마다 네 단계와 진행률이 있다', () => {
  for (const name of [ready, few]) {
    const html = namePage(name.slug);
    const box = /<section class="edit-checklist"[\s\S]*?<\/section>/.exec(html)[0];
    assert.ok(box.includes(`id="edit-checklist" data-slug="${name.slug}"`));
    assert.deepEqual([...box.matchAll(/<input type="checkbox" class="check-step" data-step="(\w+)">/g)].map((m) => m[1]), ['verify', 'read', 'copy', 'edit']);
    assert.match(box, /<progress id="checklist-progress" max="4" value="0"[^>]*>/);
    assert.ok(textOf(box).includes('0/4 · 0%'));
    assert.ok(html.indexOf('id="recheck-last"') < html.indexOf('id="edit-checklist"'));
  }
  const documented = names.find((n) => n.wiki.status === 'exists');
  assert.equal(namePage(documented.slug).includes('edit-checklist'), false);
});

test('초안 빌더: 준비할 수 있는 이름에만 있고 서버는 빈 안내만 적는다', () => {
  const html = namePage(ready.slug);
  const pre = /<pre id="draft-preview" class="draft-preview" tabindex="0" data-state="empty">([^<]*)<\/pre>/.exec(html);
  assert.equal(pre[1], stateCopy.draftEmpty.text);
  assert.ok(textOf(html).includes('체크한 출처 0개 · 각주 0개'));
  assert.ok(html.includes('id="copy-draft"') && html.includes('id="draft-copy-status"'));
  assert.equal(/\{\{|\}\}/.test(textOf(html).replaceAll('{{각주}}', '')), false, '채워지지 않은 틀 없음');
  assert.equal(namePage(few.slug).includes('draft-builder'), false, '출처 부족');
});

test('초안 빌더: 브라우저의 뼈대와 초안이 core와 같은 글자를 만든다', () => {
  const start = js.indexOf('  var TRACKING');
  const end = js.indexOf('  function checkedSources()');
  // 화면을 만지지 않는 함수만 떼어 실행한다.
  const client = new Function(`${js.slice(start, end)}\nreturn { buildDraft: buildDraft, buildSkeleton: buildSkeleton };`)();
  const sources = [
    ...ready.sources,
    { url: 'HTTPS://A.Example:443/x|y/?utm_source=z&q=가 나&b=%20#top', title: ' 규칙 | [안내]\n{{틀}} ' },
    { url: 'javascript:alert(1)', title: '버림' },
    { url: 'not a url', title: '버림' },
    { url: 'https://b.example', title: '' },
    { url: 'http://c.example:8080/가/', title: '가'.repeat(200) },
  ];
  const config = { title: "가|나 '다'", sections: ['게임 방법'], date: '2026-12-22' };
  for (const list of [[], sources, sources.slice(-4, -2), [sources.at(-1)]]) {
    assert.equal(client.buildDraft(config, list), buildWikiDraft({ ...config, sources: list }));
    assert.equal(client.buildSkeleton(config, list), buildWikiSkeleton({ ...config, sources: list }));
  }
  assert.ok(client.buildDraft(config, sources).includes(`src-${sources.length - 2}`));
});

test('홈: 지난 방문과 관심 분야는 감춘 채 소식 아래에 있고 데이터가 스냅샷과 같다', () => {
  assert.match(home, /<section class="revisit" id="revisit"[^>]* hidden>/);
  assert.match(home, /<section class="my-fields" id="my-fields"[^>]* hidden>/);
  const order = ['class="sheet"', 'class="insight-card"', 'class="news"', 'id="revisit"', 'id="my-fields"'].map((s) => home.indexOf(s));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.deepEqual(jsonIsland(home, 'revisit-data'), {
    week: FIXTURE.edition.week_start,
    newNames: FIXTURE.new_name_ids.map((id) => ({ slug: FIXTURE.names[id].slug, label: FIXTURE.names[id].label })),
    totalNew: FIXTURE.new_name_ids.length,
  });
  assert.deepEqual(jsonIsland(home, 'fields-data'), FIELDS.map((f) => ({ key: f.key, name: f.name })));
  const empty = R.renderHomePage({ ...PAGE, snapshot: EMPTY_SNAPSHOT }).html;
  assert.deepEqual(jsonIsland(empty, 'revisit-data').newNames, []);
});

test('홈: 다음 측정 시각과 RSS 주소 복사 버튼', () => {
  const line = /<p class="news-line countdown" id="next-measure" data-next="([^"]+)">([\s\S]*?)<\/p>/.exec(home);
  assert.equal(line[1], nextMeasurementStart(NOW).toISOString());
  assert.match(line[2], /^다음 측정 시작까지 \d+일<span id="next-measure-when" class="muted"><\/span>$/);
  const strip = /<p class="week-strip">[\s\S]*?<\/p>/.exec(home)[0];
  const button = /<button type="button" class="link-button" data-copy-text="([^"]*)"[^>]*>RSS 주소 복사<\/button>/.exec(strip);
  assert.equal(unescape(button[1]), `${SITE}/feed.xml`);
});

test('관심 분야: 분야 화면과 분야 목록에 분야마다 버튼이 있다', () => {
  const keys = (html) => [...html.matchAll(/<button type="button" class="interest-toggle" data-field="([^"]*)" aria-pressed="false">/g)].map((m) => m[1]);
  for (const f of FIELDS) assert.deepEqual(keys(R.renderFieldPage({ ...PAGE, fieldKey: f.key }).html), [f.key]);
  assert.deepEqual(keys(R.renderAllFieldsPage(PAGE).html), FIELDS.map((f) => f.key));
});

test('스크립트: 저장 키와 기능 함수가 있고 시작할 때 부른다', () => {
  for (const k of ["'nyw:check:v1'", "'nyw:fields:v1'", "'nyw:visit:v1'", "'nyw:prep:v1'", "'nyw:lastField:v1'", "'draft-preview'", '{{웹 인용', '확인날짜']) {
    assert.ok(js.includes(k), k);
  }
  const boot = js.slice(js.indexOf('function boot()'));
  for (const fn of ['initChecklist', 'initInterests', 'initRevisit', 'initCountdown', 'initCopyText', 'initStudio']) {
    assert.ok(js.includes(`function ${fn}(`) && boot.includes(`${fn}();`), fn);
  }
  assert.ok(js.includes('function initDraftBuilder('));
  assert.equal(/innerHTML|insertAdjacentHTML/.test(js), false);
  const about = R.renderAboutPage(PAGE).html;
  for (const text of ['편집 체크리스트', '관심 분야', '지난 방문 시각']) assert.ok(about.includes(text), `개인정보 안내: ${text}`);
});
