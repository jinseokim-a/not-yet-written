// 빈칸 스튜디오: 목록·기본 선택·데이터·라우트·연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, FIELD_BY_KEY } from '../config/fields.mjs';
import { paradoxQuote } from '../src/core/copy.mjs';
import { sourceDomainCount } from '../src/core/evidence.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { dispatch } from '../src/server/app.mjs';
import * as R from '../src/server/render.mjs';
import {
  NOT_ALLOWED_CSS, NOW, SITE, EMPTY_SNAPSHOT, jsonIsland, readClient, readSnapshot, textOf, unescape,
} from './render_helpers.mjs';

const FIXTURE = readSnapshot();
const PAGE = { snapshot: FIXTURE, now: NOW, siteUrl: SITE };
const WEEK = FIXTURE.edition.week_start;
const items = R.studioItems(FIXTURE);
const { html } = R.renderStudioPage(PAGE);
const called = Object.values(FIXTURE.names).filter((n) => isBlankStatus(n.wiki.status) && n.mentions_4w >= 1);
const attrOf = (id, name) => unescape(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`).exec(html)[0].match(new RegExp(`\\b${name}="([^"]*)"`))[1]);

test('스튜디오 목록: 답변에 나온 빈 문서만 횟수·도메인·이름 순으로 최대 60개', () => {
  assert.ok(called.length > 60, '예시 스냅샷이 상한을 넘는다');
  assert.equal(items.length, 60);
  assert.equal(R.studioItems(FIXTURE, { max: 5 }).length, 5);
  assert.equal(R.studioItems(FIXTURE, { max: 999 }).length, called.length);
  items.forEach((it, i) => {
    const name = R.findNameBySlug(FIXTURE, it.slug);
    assert.ok(isBlankStatus(name.wiki.status));
    assert.deepEqual(
      [it.label, it.mentions, it.domains, it.fieldKey, it.fieldName, it.quote],
      [name.label, name.mentions_4w, sourceDomainCount(name), name.category_key, FIELD_BY_KEY[name.category_key].name, paradoxQuote(name, WEEK)],
    );
    if (!i) return;
    const prev = items[i - 1];
    const order = prev.mentions - it.mentions || prev.domains - it.domains || it.label.localeCompare(prev.label, 'ko');
    assert.ok(order >= 0, `${prev.label} → ${it.label}`);
  });

  const snapshot = readSnapshot();
  const [a, b] = items;
  R.findNameBySlug(snapshot, a.slug).mentions_4w = null;
  R.findNameBySlug(snapshot, b.slug).wiki.status = 'exists';
  const slugs = R.studioItems(snapshot, { max: 999 }).map((it) => it.slug);
  assert.equal(slugs.includes(a.slug) || slugs.includes(b.slug), false, '횟수를 모르거나 문서가 있으면 뺀다');
});

test('스튜디오 화면: 줄·분야 칩·조건이 목록 값과 같다', () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  const rows = [...html.matchAll(/<li class="studio-row" data-slug="([^"]*)" data-field="([^"]*)" data-mentions="(\d+)" data-domains="(\d+)">/g)];
  assert.deepEqual(rows.map((m) => [unescape(m[1]), m[2], Number(m[3]), Number(m[4])]), items.map((it) => [it.slug, it.fieldKey, it.mentions, it.domains]));
  const picks = html.match(/<button type="button" class="studio-pick"[^>]*>/g);
  assert.equal(picks.length, items.length);
  assert.ok(picks[0].includes('aria-pressed="true"'), '첫 항목이 기본 선택');
  assert.equal(picks.filter((p) => p.includes('aria-pressed="true"')).length, 1);

  const chips = [...html.matchAll(/<button type="button" class="studio-chip" data-field="([^"]*)" aria-pressed="(\w+)">([^<]*)</g)].map((m) => m.slice(1));
  const counted = FIELDS.map((f) => [f, items.filter((it) => it.fieldKey === f.key).length]).filter(([, n]) => n > 0);
  assert.deepEqual(chips, [
    ['all', 'true', `전체 ${items.length}`], ...counted.map(([f, n]) => [f.key, 'false', `${f.name} ${n}`]),
  ]);
  assert.ok(html.includes('<label for="studio-sort">') && html.includes('<label for="studio-min">'));
  assert.ok(textOf(html).includes(`빈 문서 ${items.length}개`));
  assert.ok(textOf(html).includes(`빈 문서 ${called.length}개 가운데 많이 불린 ${items.length}개를 담았다.`), '상한을 밝힌다');
  assert.match(html, /<p class="state" id="studio-empty" data-state="empty" hidden>/);
  assert.ok(html.includes('class="paradox paradox-lead"'));
});

test('스튜디오 미리보기: 첫 이름의 카드·인용·링크와 데이터가 맞물린다', async () => {
  const [first] = items;
  const card = `/card/${encodeURIComponent(first.slug)}.svg`;
  assert.equal(attrOf('studio-card-img', 'src'), card);
  assert.ok(attrOf('studio-card-img', 'alt').includes(`${first.label} 빈칸 카드 — AI 답변 ${first.mentions}번`));
  assert.equal(attrOf('studio-copy', 'data-quote'), first.quote);
  assert.match(html, /id="studio-copy" data-copy-quote /);
  assert.equal(attrOf('studio-download', 'href'), card);
  assert.equal(attrOf('studio-download', 'download'), `${first.label}-빈칸카드.svg`);
  assert.equal(attrOf('studio-open', 'href'), `/n/${encodeURIComponent(first.slug)}`);
  assert.equal(attrOf('studio-field', 'href'), `/f/${first.fieldKey}`);
  assert.ok(textOf(html).includes(first.quote));

  const data = jsonIsland(html, 'studio-data');
  assert.deepEqual(data, { week: WEEK, siteUrl: SITE, items });
  for (const it of data.items) {
    assert.ok(it.quote.includes(`${it.mentions}번 말했는데`) && it.quote.includes('출처: GenRank.com'), it.slug);
    const res = await dispatch({ ...PAGE, env: {}, pathname: `/card/${encodeURIComponent(it.slug)}.svg` });
    assert.equal(res.status, 200, it.slug);
  }
});

test('스튜디오: 빈 스냅샷에서는 안내만 보이고 누를 수 없는 조건을 두지 않는다', () => {
  const page = R.renderStudioPage({ ...PAGE, snapshot: EMPTY_SNAPSHOT });
  assert.equal(page.status, 200);
  assert.match(page.html, /<p class="state" id="studio-empty" data-state="empty">/);
  assert.match(page.html, /id="studio-count" role="status">빈 문서 0개</);
  for (const k of ['studio-list', 'studio-preview', 'studio-data', 'studio-chip', 'paradox-lead']) assert.equal(page.html.includes(k), false, k);
  assert.equal(/\bundefined\b|\bnull\b|NaN/.test(page.html), false);
});

test('스튜디오: 이름의 특수 문자가 화면과 데이터를 깨지 않는다', () => {
  const snapshot = readSnapshot();
  R.findNameBySlug(snapshot, items[0].slug).label = '</script><b>"가" & 나';
  const page = R.renderStudioPage({ ...PAGE, snapshot }).html;
  assert.equal(page.includes('<b>"가"'), false);
  assert.equal(jsonIsland(page, 'studio-data').items[0].label, '</script><b>"가" & 나');
});

test('스튜디오: 라우트·사이트맵·푸터와 다른 화면의 링크', async () => {
  const res = await dispatch({ ...PAGE, env: {}, pathname: '/studio' });
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.equal(res.headers['Cache-Control'], 'public, max-age=3600');
  assert.equal(res.body, html);
  assert.ok(R.renderSitemap(FIXTURE, SITE, NOW).includes(`<loc>${SITE}/studio</loc>`));
  const home = R.renderHomePage(PAGE).html;
  assert.ok(home.slice(home.indexOf('<footer')).includes('<a href="/studio">빈칸 스튜디오</a>'));
  assert.ok(/<p class="week-strip">[\s\S]*?<\/p>/.exec(home)[0].includes('<a href="/studio">'));
  const insights = R.renderInsightsPage(PAGE).html;
  const at = insights.indexOf('<a href="/studio">');
  assert.ok(at > insights.indexOf('paradox-lead') && at < insights.indexOf('class="fact-list"'), '대조 리드 바로 아래');
});

test('스튜디오: 금지 표현이 없고 스타일은 정한 색만 쓴다', () => {
  for (const bad of [...NOT_ALLOWED_CSS, 'style="', 'gradient(', 'border-left', 'blur(', '한눈' + '에', '인' + '사이트', 'AI ' + '기반']) {
    assert.equal(html.includes(bad), false, bad);
  }
  assert.equal(/\{\{|\}\}/.test(textOf(html)), false);
  const css = readClient('styles.css');
  const added = css.slice(css.indexOf('/* ── 첫 문단·각주 초안'), css.indexOf('/* ── 푸터'));
  for (const rule of ['.studio-pick {', '.studio-name {', '.studio-chip {', '.studio-card img {', '.draft-preview {', '.checklist-steps label {', '.interest-toggle {', '.revisit, .my-fields {']) {
    assert.ok(added.includes(rule), rule);
  }
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(added), false, '새 색값 없음');
  assert.ok(readClient('app.js').includes('function initStudio()'));
});

test('스튜디오: 출처를 아직 받지 않은 이름은 인용 도메인 0곳이 아니라 확인 전으로 적는다', () => {
  const snap = readSnapshot();
  const target = R.studioItems(snap)[0];
  const name = R.findNameBySlug(snap, target.slug);
  name.sources = [];
  name.source_domains = [];
  name.source_domain_count = 0;
  name.sources_checked = false;
  const items = R.studioItems(snap);
  const it = items.find((x) => x.slug === target.slug);
  assert.equal(it.domains, null);
  assert.equal(it.quote.includes('인용 도메인'), false, '모르는 도메인 수를 인용문에 넣지 않는다');
  const page = R.renderStudioPage({ snapshot: snap, now: NOW, siteUrl: SITE }).html;
  const row = page.slice(page.indexOf(`data-slug="${target.slug}"`), page.indexOf('</li>', page.indexOf(`data-slug="${target.slug}"`)));
  assert.ok(row.includes('인용 도메인 확인 전'));
  assert.equal(row.includes('인용 도메인 0곳'), false);
  assert.ok(row.includes('data-domains=""'));
});
