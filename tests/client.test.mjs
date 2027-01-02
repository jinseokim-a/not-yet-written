// 서버 HTML 위에서 app.js를 실제로 돌려 누르고 고른 결과를 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS } from '../config/fields.mjs';
import { stateCopy } from '../src/core/copy.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { buildWikiDraft } from '../src/core/skeleton.mjs';
import * as R from '../src/server/render.mjs';
import { openPage, settle } from './mini_dom.mjs';
import { NOW, SITE, EMPTY_SNAPSHOT, readSnapshot } from './render_helpers.mjs';

const FIXTURE = readSnapshot();
const PAGE = { snapshot: FIXTURE, now: NOW, siteUrl: SITE };
const ready = Object.values(FIXTURE.names).find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count >= 2);
const html = {
  home: R.renderHomePage(PAGE).html,
  name: R.renderNamePage({ ...PAGE, slug: ready.slug }).html,
  studio: R.renderStudioPage(PAGE).html,
  fields: R.renderAllFieldsPage(PAGE).html,
  field: R.renderFieldPage({ ...PAGE, fieldKey: FIELDS[0].key }).html,
};
const items = R.studioItems(FIXTURE);
const now = NOW.getTime();
const json = (body) => async () => ({ ok: true, status: 200, json: async () => body });

test('동작: 모든 화면에서 태그 짝이 맞고 스크립트가 오류 없이 시작한다', () => {
  for (const page of [
    ...Object.values(html), R.renderInsightsPage(PAGE).html, R.renderAboutPage(PAGE).html, R.renderStatusPage(PAGE).html,
    R.renderNotFoundPage(PAGE).html, R.renderHomePage({ ...PAGE, snapshot: EMPTY_SNAPSHOT }).html,
    R.renderStudioPage({ ...PAGE, snapshot: EMPTY_SNAPSHOT }).html,
  ]) openPage(page, { now });
  const broken = { 'nyw:check:v1': '{"a":null}', 'nyw:fields:v1': '5', 'nyw:visit:v1': '[1]', 'nyw:prep:v1': '{' };
  for (const page of [html.home, html.name, html.fields]) openPage(page, { now, store: { ...broken } });
});

test('동작: 출처를 체크하면 초안이 조립되고 복사하면 체크리스트에 남는다', async () => {
  const store = {};
  const p = openPage(html.name, { store, now });
  const copy = p.byId('copy-draft');
  const label = copy.textContent;
  copy.click();
  assert.equal(p.byId('draft-copy-status').textContent, '먼저 출처를 하나 이상 체크한다.');
  assert.equal(p.copied.length, 0);

  p.all('.src-cb').slice(0, 2).forEach((cb) => cb.click());
  const draft = buildWikiDraft({ title: ready.label, sources: ready.sources.slice(0, 2), date: '2026-12-22' });
  assert.equal(p.byId('draft-preview').textContent, draft);
  assert.equal(p.byId('draft-preview').getAttribute('data-state'), 'ready');
  assert.equal(p.byId('draft-status').textContent, '체크한 출처 2개 · 각주 2개');
  copy.click();
  await settle();
  assert.deepEqual(p.copied, [draft]);
  assert.equal(copy.textContent, '복사했다 · 각주 2개');
  assert.equal(p.byId('draft-copy-status').textContent, '첫 문단·각주 초안을 복사했다. 출처 2개.');
  p.runTimers(1500);
  assert.equal(copy.textContent, label);
  assert.equal(p.byId('checklist-progress-text').textContent, '1/4 · 25%');

  p.all('input[data-step]')[0].click();
  const saved = JSON.parse(store['nyw:check:v1'])[ready.slug];
  assert.deepEqual(saved, { label: ready.label, verify: true, read: false, copy: true, edit: false, updatedAt: NOW.toISOString() });
  const again = openPage(html.name, { store, now });
  assert.deepEqual(again.all('input[data-step]').map((i) => i.checked), [true, false, true, false]);
  assert.equal(again.byId('checklist-progress').value, 2);
  assert.equal(again.byId('checklist-progress').getAttribute('aria-valuetext'), '2/4 · 50%');
  again.all('input[data-step]').filter((i) => i.checked).forEach((i) => i.click());
  assert.equal(store['nyw:check:v1'], '{}', '모두 풀면 준비 중으로 세지 않는다');

  p.all('.src-cb').slice(0, 2).forEach((cb) => cb.click());
  assert.equal(p.byId('draft-preview').textContent, stateCopy.draftEmpty.text);
  assert.equal(p.byId('draft-preview').getAttribute('data-state'), 'empty');
});

test('동작: 복사가 막히면 초안을 글상자에 펼치고 체크하지 않는다', async () => {
  const p = openPage(html.name, { now, clipboard: false });
  p.all('.src-cb')[0].click();
  p.byId('copy-draft').click();
  await settle();
  assert.equal(p.byId('copy-fallback').hidden, false);
  assert.equal(p.byId('copy-fallback').value, p.byId('draft-preview').textContent);
  assert.ok(p.byId('draft-copy-status').textContent.includes('복사 권한이 없어'));
  assert.equal(p.byId('checklist-progress-text').textContent, '0/4 · 0%');
});

test('동작: 위키백과 재확인의 느림·없음·생김·동음이의·실패', async () => {
  const open = async (fetch) => {
    const p = openPage(html.name, { now, fetch });
    await settle();
    return p;
  };
  const shown = (p) => [p.byId('recheck').getAttribute('data-state'), p.byId('recheck').textContent];
  const slow = await open(() => new Promise(() => {}));
  assert.deepEqual(shown(slow), ['pending', stateCopy.rechecking.text]);
  slow.runTimers(1200);
  assert.equal(shown(slow)[0], 'slow');
  assert.match(shown(slow)[1], /^위키백과 응답이 늦다\. \d\d-\d\d \d\d:\d\d에는 문서가 없었다\.$/);

  const none = await open(json({ ok: true, status: 'none', checkedAt: '2026-12-22T01:00:00Z' }));
  assert.deepEqual(shown(none), ['ok', '지금도 문서가 없다 · 10:00 확인']);
  assert.equal(none.all('input[data-step]')[0].checked, false, '직접 확인 단계는 사람이 체크한다');
  const redirect = await open(json({ ok: true, status: 'redirect', wikiTitle: '도블' }));
  assert.deepEqual(shown(redirect), ['filled', `그사이 ${ready.label} 문서가 생겼다 (넘겨주기: 도블)`]);
  assert.ok(redirect.byId('draft-builder').hidden && redirect.byId('prep-actions').hidden);
  assert.deepEqual(shown(await open(json({ ok: true, status: 'exists' }))), ['filled', `그사이 ${ready.label} 문서가 생겼다`]);
  assert.deepEqual(shown(await open(json({ ok: true, status: 'disambiguation' }))), ['caution', stateCopy.recheckCaution.text]);
  for (const fetch of [json({ ok: false }), async () => { throw new Error('끊김'); }]) {
    const p = await open(fetch);
    assert.deepEqual(shown(p), ['error', stateCopy.recheckFailed.text]);
    assert.equal(p.byId('recheck-retry').textContent, '다시 확인');
  }
});

test('동작: 찾기의 결과·빈 결과·실패', async () => {
  const find = async (text, fetch) => {
    const p = openPage(html.home, { now, fetch });
    p.byId('find-q').value = text;
    p.byId('find-q').fire('input');
    await settle();
    return [p.byId('find-results').getAttribute('data-state'), p.byId('find-results').textContent];
  };
  const index = json(JSON.parse(R.renderSearchIndex(FIXTURE)));
  const hit = await find(ready.label, index);
  assert.ok(hit[0] === 'hits' && hit[1].includes(ready.label));
  assert.deepEqual(await find('없는이름없는이름', index), ['empty', stateCopy.findEmpty.text]);
  assert.deepEqual(await find(ready.label, async () => ({ ok: false, status: 500 })), ['error', stateCopy.findError.text]);
});

test('동작: 관심 분야를 담고 빼면 모든 화면과 홈 목록이 따라온다', () => {
  const store = {};
  const field = openPage(html.field, { store, now });
  const [toggle] = field.all('.interest-toggle');
  toggle.click();
  assert.deepEqual([toggle.textContent, toggle.getAttribute('aria-pressed')], ['관심 분야에서 빼기', 'true']);
  assert.equal(store['nyw:fields:v1'], JSON.stringify([FIELDS[0].key]));

  const list = openPage(html.fields, { store, now });
  assert.deepEqual(list.all('.interest-toggle').slice(0, 2).map((b) => b.textContent), ['관심 분야에서 빼기', '관심 분야']);
  list.all('.interest-toggle')[4].click();
  const home = openPage(html.home, { store, now });
  assert.equal(home.byId('my-fields').hidden, false);
  assert.deepEqual(home.all('#my-fields-list a').map((a) => [a.href, a.textContent]), [FIELDS[0], FIELDS[4]].map((f) => [`/f/${f.key}`, f.name]));

  toggle.click();
  assert.equal(toggle.textContent, '관심 분야로 담기');
  list.all('.interest-toggle')[4].click();
  assert.equal(store['nyw:fields:v1'], '[]');
  assert.equal(openPage(html.home, { store, now }).byId('my-fields').hidden, true);
});

test('동작: 다시 오면 지난 방문·준비 상황·새 이름을 알려 준다', () => {
  const store = {};
  assert.equal(openPage(html.home, { store, now }).byId('revisit').hidden, true, '첫 방문');
  const fresh = FIXTURE.new_name_ids.map((id) => FIXTURE.names[id]);
  const visit = JSON.parse(store['nyw:visit:v1']);
  assert.deepEqual(visit, { at: NOW.toISOString(), week: FIXTURE.edition.week_start, seenNew: fresh.map((n) => n.slug) });
  assert.ok(openPage(html.home, { store, now }).byId('revisit-text').textContent.endsWith('지난 방문 12-22 · 체크한 편집 없음 · 그 뒤 새 이름 0개'));

  const step = { verify: true, read: true, copy: false, edit: false };
  store['nyw:check:v1'] = JSON.stringify({
    old: { label: '먼저', ...step, updatedAt: '2026-12-20T00:00:00Z' },
    '새 이름': { label: '나중', ...step, edit: true, updatedAt: '2026-12-21T00:00:00Z' },
  });
  store['nyw:visit:v1'] = JSON.stringify({ at: '2026-12-15T20:00:00Z', week: '2026-12-13', seenNew: visit.seenNew.slice(2) });
  // 마지막으로 본 분야가 있어도 요약을 보여 주려고 첫 화면에 머문다.
  store['nyw:lastField:v1'] = FIELDS[0].key;
  const back = openPage(html.home, { store, now });
  assert.deepEqual(back.moved, []);
  assert.equal(back.byId('revisit').hidden, false);
  assert.equal(
    back.byId('revisit-text').textContent,
    `지난 방문 12-16 · 준비 중 2개(체크 5/8) · 그 뒤 새 이름 2개 이어서 준비하기 — 나중 · ${fresh[0].label} 새로 뜬 이름 보기`,
  );
  assert.deepEqual(back.all('#revisit-text a').map((a) => a.href), [`/n/${encodeURIComponent('새 이름')}`, `/n/${fresh[0].slug}`]);
  assert.equal(JSON.parse(store['nyw:visit:v1']).at, NOW.toISOString());
});

test('동작: 목록 밖의 새 이름도 주가 바뀐 첫 방문에만 더해 센다', () => {
  const page = html.home.replace(/"totalNew":\d+/, '"totalNew":75');
  const count = (week) => {
    const store = { 'nyw:visit:v1': JSON.stringify({ at: NOW.toISOString(), week, seenNew: [] }) };
    return /새 이름 (\d+)개/.exec(openPage(page, { store, now }).byId('revisit-text').textContent)[1];
  };
  assert.equal(count('2026-12-13'), '75');
  assert.equal(count(FIXTURE.edition.week_start), String(FIXTURE.new_name_ids.length));
});

test('동작: 다음 측정은 저장된 화면을 나중에 열어도 지금 시각으로 센다', () => {
  const line = (iso) => openPage(html.home, { now: Date.parse(iso) }).byId('next-measure').textContent;
  assert.equal(line('2026-12-22T01:00:00Z'), '다음 측정 시작까지 5일 · 12월 27일 (일) 00:00 KST');
  assert.equal(line('2026-12-26T14:00:00Z'), '다음 측정 시작까지 1일 · 12월 27일 (일) 00:00 KST');
  assert.equal(line('2026-12-26T15:00:00Z'), '다음 측정 시작까지 0일 · 오늘 새 측정이 시작된다');
  assert.equal(line('2026-12-28T01:00:00Z'), '다음 측정 시작까지 6일 · 1월 3일 (일) 00:00 KST');
});

test('동작: RSS 주소를 복사하고, 막히면 주소를 보여 준다', async () => {
  const press = async (clipboard) => {
    const p = openPage(html.home, { now, clipboard });
    const [btn] = p.all('[data-copy-text]');
    btn.click();
    await settle();
    return { p, btn };
  };
  const ok = await press(true);
  assert.deepEqual(ok.p.copied, [`${SITE}/feed.xml`]);
  assert.equal(ok.btn.textContent, '복사했다');
  ok.p.runTimers(1500);
  assert.equal(ok.btn.textContent, 'RSS 주소 복사');
  assert.equal((await press(false)).btn.textContent, `${SITE}/feed.xml`);
});

test('동작: 스튜디오에서 고르면 카드·인용·링크가 함께 바뀐다', async () => {
  const p = openPage(html.studio, { now });
  const it = items[3];
  p.all('.studio-pick')[3].click();
  const card = `/card/${encodeURIComponent(it.slug)}.svg`;
  assert.equal(p.byId('studio-card-img').src, card);
  assert.ok(p.byId('studio-card-img').alt.startsWith(`${it.label} 빈칸 카드 — AI 답변 ${it.mentions}번`));
  assert.equal(p.byId('studio-quote').textContent, it.quote);
  assert.equal(p.byId('studio-download').href, card);
  assert.equal(p.byId('studio-download').getAttribute('download'), `${it.label}-빈칸카드.svg`);
  assert.equal(p.byId('studio-open').href, `/n/${encodeURIComponent(it.slug)}`);
  assert.equal(p.byId('studio-genrank').href, it.source);
  assert.deepEqual([p.byId('studio-field').href, p.byId('studio-field').textContent], [`/f/${it.fieldKey}`, `${it.fieldName} 분야`]);
  assert.deepEqual(p.all('.studio-pick[aria-pressed="true"]').map((b) => b.getAttribute('data-slug')), [it.slug]);
  p.byId('studio-copy').click();
  await settle();
  assert.deepEqual(p.copied, [it.quote]);
});

test('동작: 스튜디오의 분야·최소 답변·정렬과 조건에 맞는 이름이 없을 때', () => {
  const p = openPage(html.studio, { now });
  const slugs = () => p.all('.studio-pick').map((b) => b.getAttribute('data-slug'));
  const picked = () => p.all('.studio-pick[aria-pressed="true"]').map((b) => b.getAttribute('data-slug'));
  const chip = (key) => p.all('.studio-chip').find((c) => c.getAttribute('data-field') === key).click();
  const expect = (test) => items.filter(test).map((it) => it.slug);

  const key = items.find((it) => it.fieldKey !== items[0].fieldKey).fieldKey;
  chip(key);
  assert.deepEqual(slugs(), expect((it) => it.fieldKey === key));
  assert.deepEqual(p.all('.studio-chip[aria-pressed="true"]').map((c) => c.getAttribute('data-field')), [key]);
  assert.deepEqual(picked(), [slugs()[0]], '고른 이름이 빠지면 첫 항목으로 옮긴다');
  assert.equal(p.byId('studio-count').textContent, `조건에 맞는 빈 문서 ${slugs().length}개 · 전체 ${items.length}개`);

  chip('all');
  p.byId('studio-min').pick('30');
  assert.deepEqual(slugs(), expect((it) => it.mentions >= 30));
  p.byId('studio-min').pick('999');
  assert.deepEqual([slugs().length, p.byId('studio-empty').hidden, p.byId('studio-preview').hidden], [0, false, true]);
  assert.equal(p.byId('studio-count').textContent, `조건에 맞는 빈 문서 0개 · 전체 ${items.length}개`);

  p.byId('studio-min').pick('1');
  assert.deepEqual([p.byId('studio-empty').hidden, p.byId('studio-preview').hidden], [true, false]);
  assert.deepEqual(slugs(), items.map((it) => it.slug), '처음 순서로 돌아온다');
  p.byId('studio-sort').pick('label');
  const labels = p.all('.studio-name').map((n) => n.textContent);
  assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b, 'ko')));
  p.byId('studio-sort').pick('domains');
  const domains = p.all('.studio-row').map((r) => Number(r.getAttribute('data-domains')));
  assert.deepEqual(domains, [...domains].sort((a, b) => b - a));
});
