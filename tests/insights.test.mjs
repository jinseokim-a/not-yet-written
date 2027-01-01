import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeInsights, buildFacts, shareQuote } from '../src/core/insights.mjs';
import * as R from '../src/server/render.mjs';
import { dispatch } from '../src/server/app.mjs';
import { FIELDS } from '../config/fields.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { sourceDomainCount } from '../src/core/evidence.mjs';
import { genrankEntityUrl, genrankCategoryUrl } from '../src/core/skeleton.mjs';
import { NOT_ALLOWED_CSS } from './render_helpers.mjs';

const FIXTURE = JSON.parse(readFileSync(fileURLToPath(new URL('../src/fixtures/snapshot.example.json', import.meta.url)), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const NOW = new Date('2026-12-22T01:00:00Z');
const SITE = 'http://localhost:8787';
const BASE = { snapshot: FIXTURE, now: NOW, siteUrl: SITE, env: {} };

const stripTags = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
const sectionOf = (html, cls) => {
  const i = html.indexOf(cls);
  if (i < 0) return '';
  const start = html.lastIndexOf('<section', i);
  if (start < 0) return '';
  const end = html.indexOf('</section>', i);
  return end >= 0 ? html.slice(start, end + '</section>'.length) : '';
};
const byMentions = (a, b) => (b.mentions_4w || 0) - (a.mentions_4w || 0) || String(a.label).localeCompare(String(b.label), 'ko');

test('insights: 숫자는 스냅샷에서 직접 센 값과 같고 비율은 내림차순이다', () => {
  const names = Object.values(FIXTURE.names);
  const blanks = names.filter((n) => isBlankStatus(n.wiki.status));
  const ranked = names.filter((n) => Number.isFinite(n.mentions_4w)).sort(byMentions);
  const domainSets = new Set();
  let pages = 0;
  for (const n of blanks) for (const s of n.sources || []) {
    if (s.domain) domainSets.add(s.domain);
    pages += 1;
  }
  const i = computeInsights(FIXTURE);
  assert.equal(i.week, FIXTURE.edition.week_start);
  assert.equal(i.total, names.length);
  assert.equal(i.blanks, blanks.length);
  assert.equal(i.fields, FIXTURE.categories.length);
  assert.equal(i.newCount, FIXTURE.new_name_ids.length);
  assert.equal(i.filledCount, FIXTURE.filled_name_ids.length);
  assert.equal(i.questions, Object.values(FIXTURE.questions).filter((q) => q.blank_slugs.length > 0).length);
  assert.equal(i.mentionsAll, names.reduce((a, n) => a + (n.mentions_4w || 0), 0));
  assert.equal(i.mentionsBlank, blanks.reduce((a, n) => a + (n.mentions_4w || 0), 0));
  assert.equal(i.top20Blank, ranked.slice(0, 20).filter((n) => isBlankStatus(n.wiki.status)).length);
  assert.equal(i.top100Blank, ranked.slice(0, 100).filter((n) => isBlankStatus(n.wiki.status)).length);
  assert.equal(i.sourcePages, pages);
  assert.equal(i.sourceDomains, domainSets.size);
  assert.equal(i.withSources, blanks.filter((n) => sourceDomainCount(n) >= 2).length);
  assert.equal(i.with5, blanks.filter((n) => sourceDomainCount(n) >= 5).length);
  assert.equal(i.topBlank.label, ranked.filter((n) => isBlankStatus(n.wiki.status))[0].label);
  assert.equal(i.topBlankRank, ranked.findIndex((n) => isBlankStatus(n.wiki.status)) + 1);
  assert.equal(i.blankRate, Math.round((blanks.length / names.length) * 1000) / 10);
  for (const v of [i.blanks, i.mentionsBlank, i.blankRate, i.withSources, i.gap]) assert.ok(Number.isFinite(v), 'NaN 없음');
  for (let k = 1; k < i.fieldRates.length; k += 1) assert.ok(i.fieldRates[k - 1].rate >= i.fieldRates[k].rate, '내림차순');
  assert.equal(i.fieldRates.length, FIXTURE.categories.length);
  assert.equal(i.gap, Math.round((i.high.rate - i.low.rate) * 10) / 10);
});

test('insights: 분야의 문서 상태를 바꾸면 high·low·gap이 다시 계산된다', () => {
  const snap = clone(FIXTURE);
  const top = computeInsights(snap).high;
  for (const id of snap.categories.find((c) => c.key === top.key).name_ids) {
    snap.names[id].wiki.status = 'exists';
  }
  const next = computeInsights(snap);
  assert.notEqual(next.high.key, top.key);
  assert.equal(next.fieldRates.find((f) => f.key === top.key).blank, 0);
  assert.ok(next.high.rate <= 100 && next.high.rate >= 0);
  assert.equal(next.gap, Math.round((next.high.rate - next.low.rate) * 10) / 10);
});

test('발견 3가지: 실측 숫자로 문장을 만들고 하드코딩하지 않는다', () => {
  const snap = clone(FIXTURE);
  const before = buildFacts(snap);
  assert.equal(before.length, 3);
  assert.deepEqual(before.map((f) => f.id), ['fact-1', 'fact-2', 'fact-3']);
  assert.deepEqual(before.map((f) => f.kicker), ['발견 1', '발견 2', '발견 3']);
  for (const f of before) {
    assert.ok(f.headline.length > 10 && f.detail.length > 10, f.id);
    assert.equal(/null|undefined|NaN/.test(`${f.headline} ${f.detail}`), false, f.id);
    assert.ok(f.evidence.length >= 2, f.id);
  }
  const i = computeInsights(snap);
  assert.ok(before[0].detail.includes(i.topBlank.label) && before[0].detail.includes(`${i.topBlank.mentions}번`));
  assert.ok(before[0].detail.includes(`${i.topBlank.domains}곳`));
  assert.ok(before[1].headline.includes(i.high.name) && before[1].headline.includes(i.low.name));
  assert.ok(before[1].detail.includes(`${i.gap}%p`));
  assert.ok(before[2].headline.includes(`${i.blanks}개`) && before[2].headline.includes(`${i.sourceDomains}개 도메인`));

  const topSlug = i.topBlank.slug;
  R.findNameBySlug(snap, topSlug).mentions_4w = 4321;
  const after = buildFacts(snap);
  assert.ok(after[0].detail.includes('4321번'), '스냅샷 값을 바꾸면 문장도 바뀐다');
});

test('한 줄 인용문: 한 줄이고 출처·측정 주·숫자를 담는다', () => {
  const i = computeInsights(FIXTURE);
  const quote = shareQuote(FIXTURE);
  assert.equal(quote.includes('\n'), false);
  assert.ok(quote.includes('출처: GenRank.com'));
  assert.ok(quote.includes(`${FIXTURE.edition.week_start} 주 측정`));
  assert.ok(quote.includes(i.topBlank.label));
  assert.ok(quote.includes(`AI 답변 ${i.topBlank.mentions}번`));
  assert.ok(quote.includes(`인용 도메인 ${i.topBlank.domains}곳`));
});

test('리포트 페이지: 발견 3가지·분야 12줄·TOP 5·공유 문구·GenRank 링크가 있다', () => {
  const page = R.renderInsightsPage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE });
  const { html, title, description } = page;
  assert.equal(page.status, 200);
  assert.equal(title, '이 데이터로만 알 수 있는 3가지 — 아직 없는 문서');
  assert.ok(description.includes('출처: GenRank.com') && description.includes('2026-12-20 주 측정'));
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.ok(html.includes('이 데이터로만 알 수 있는 3가지'));
  for (const k of ['발견 1', '발견 2', '발견 3', 'id="fact-1"', 'id="fact-2"', 'id="fact-3"']) assert.ok(html.includes(k), k);
  assert.equal((html.match(/<progress\b/g) || []).length, FIXTURE.categories.length + 2, '분야 12줄 + 격차 막대 2개');
  assert.equal((html.match(/<li class="fact-bar">/g) || []).length, 2);
  assert.ok(html.includes('class="paradox paradox-lead"'));
  assert.ok((html.match(/GenRank\.com에서 보기/g) || []).length >= 15);
  assert.ok(html.includes('id="copy-quote"') && html.includes('data-quote="'));
  assert.ok(html.includes('id="share-quote"'));
  assert.ok(html.includes('/insights/report.svg'));
  assert.ok(html.includes('/feed.xml'));
  assert.ok(html.includes('출처: GenRank.com'));
  assert.ok(html.includes(`<link rel="canonical" href="${SITE}/insights">`));
  assert.ok(html.includes(`<meta property="og:image" content="${SITE}/og/insights.svg?v=${FIXTURE.edition.week_start}">`));
  const text = stripTags(html);
  assert.equal(/\bnull\b|\bundefined\b|NaN/.test(text), false);
  assert.equal(/\(\s*\)/.test(text), false, '빈 괄호 없음');
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const bad of [...NOT_ALLOWED_CSS, 'style="', 'noindex', '심사', '채점', 'gradient(', 'box-shadow', 'border-left', 'backdrop-filter', 'blur(', 'pick' + 'le', '피' + '클', '멘' + '디', 'men' + 'dy', '인' + '사이트']) {
    assert.equal(html.toLowerCase().includes(bad.toLowerCase()), false, `금지 문자열 ${bad}`);
  }
  assert.equal(emoji.test(html), false);
  assert.notEqual(title, R.renderHomePage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE }).title);
});

test('리포트 페이지: 빈 스냅샷에서도 null 없이 만들어진다', () => {
  const empty = {
    mode: 'fixture', schema_version: 1,
    edition: { week_start: '2026-12-20', previous_week: '2026-12-13' },
    meta: { genrank_refresh: {} }, categories: [], names: {}, questions: {}, new_name_ids: [], filled_name_ids: [],
  };
  const page = R.renderInsightsPage({ snapshot: empty, now: NOW, siteUrl: SITE });
  assert.equal(page.status, 200);
  assert.equal(/<progress\b/.test(page.html), false);
  assert.equal(/\bnull\b|\bundefined\b|NaN/.test(stripTags(page.html)), false);
  const svg = R.renderInsightsReportSvg(empty, { now: NOW, siteUrl: SITE });
  assert.equal(/null|undefined|NaN/.test(svg), false);
});

test('한 장 요약 SVG: 1080×1350에 번호 1·2·3, 출처, 주소가 있다', () => {
  const svg = R.renderInsightsReportSvg(FIXTURE, { now: NOW, siteUrl: 'https://example.test' });
  assert.ok(svg.includes('width="1080" height="1350" viewBox="0 0 1080 1350"'));
  assert.ok(svg.includes('이 데이터로만 알 수 있는 3가지'));
  assert.ok(svg.includes('출처: GenRank.com · 2026-12-20 주 측정'));
  assert.ok(svg.includes('>example.test/insights<'));
  assert.ok(svg.includes('>1</text>') && svg.includes('>2</text>') && svg.includes('>3</text>'));
  assert.ok(svg.includes('AI는 부르는데,'));
  assert.equal(/style="|undefined|null|NaN/.test(svg), false);
  assert.ok(svg.includes('문서'));
  assert.ok(svg.includes('>4</text>') === false, '번호는 1~3만');
});

test('공유 그림과 라우트: /insights·report.svg·og/insights.svg·sitemap', async () => {
  const og = R.renderOgSvg(FIXTURE, 'insights', null, { now: NOW, siteUrl: SITE });
  assert.ok(og.includes('width="1200" height="630"'));
  assert.ok(og.includes('이 데이터로만 알 수 있는 3가지') && og.includes('출처: GenRank.com · 2026-12-20 주 측정'));
  const ins = await dispatch({ ...BASE, pathname: '/insights' });
  assert.equal(ins.status, 200);
  assert.equal(ins.headers['Content-Type'], 'text/html; charset=utf-8');
  assert.equal(ins.headers['Cache-Control'], 'public, max-age=3600');
  assert.ok(ins.body.includes('이 데이터로만 알 수 있는 3가지'));
  const report = await dispatch({ ...BASE, pathname: '/insights/report.svg' });
  assert.equal(report.status, 200);
  assert.equal(report.headers['Content-Type'], 'image/svg+xml; charset=utf-8');
  assert.equal(report.headers['Cache-Control'], 'public, max-age=604800');
  assert.equal(report.body, R.renderInsightsReportSvg(FIXTURE, { now: NOW, siteUrl: SITE }));
  const ogRes = await dispatch({ ...BASE, pathname: '/og/insights.svg' });
  assert.equal(ogRes.status, 200);
  assert.equal(ogRes.headers['Content-Type'], 'image/svg+xml; charset=utf-8');
  assert.ok(R.renderSitemap(FIXTURE, SITE, NOW).includes(`<loc>${SITE}/insights</loc>`));
});

test('첫 화면: 재방문 동선·3가지 발견 카드가 새 순서대로 들어간다', () => {
  const { html } = R.renderHomePage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE });
  const stripAt = html.indexOf('class="week-strip"');
  const strip = stripAt >= 0 ? html.slice(html.lastIndexOf('<p', stripAt), html.indexOf('</p>', stripAt) + 4) : '';
  assert.ok(strip.includes('매주 월요일 새 측정 주 갱신'));
  assert.ok(strip.includes('이번 주 새로 뜬 빈칸'));
  assert.ok(strip.includes('/feed.xml') && strip.includes('RSS 구독'));
  assert.ok(strip.includes('id="resume-prep"'));
  const card = sectionOf(html, 'insight-card');
  assert.ok(card.includes('id="insight-card-title"') && card.includes('이 데이터로만 밝혀진 3가지'));
  assert.ok(card.includes('/insights#fact-2') && card.includes('/insights#fact-3'));
  assert.ok(card.includes('data-quote="') && card.includes('/insights/report.svg'));
  assert.ok(card.includes('class="share-quote"'));
  assert.ok(html.includes('이 문서 준비하기'));
  const order = ['class="lead lead-home"', 'class="week-strip"', 'class="find"', 'class="chips"', 'class="insight-card"', 'class="news"'].map((s) => html.indexOf(s));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(html.slice(html.indexOf('<footer')).includes('href="/insights"'));
  assert.ok(sectionOf(html, 'side-ledger').includes('GenRank.com에서 보기'));
});

test('GenRank.com 원문 링크: 모든 분야·다른 이름·새 이름 줄 옆에 있다', () => {
  const all = R.renderAllFieldsPage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE }).html;
  const fieldList = all.slice(all.indexOf('class="field-list"'), all.indexOf('</ul>', all.indexOf('class="field-list"')));
  for (const f of FIELDS) assert.ok(fieldList.includes(genrankCategoryUrl(f.key)), f.key);

  const fieldPage = R.renderFieldPage({ snapshot: FIXTURE, fieldKey: FIELDS[0].key, now: NOW, siteUrl: SITE }).html;
  const other = sectionOf(fieldPage, 'other-names');
  const otherSlugs = [...other.matchAll(/class="muted">최근 4주 AI 답변 [^<]+<\/span> · <a[^>]+href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(otherSlugs.length >= 2, '다른 빈 문서 줄');
  for (const href of otherSlugs) assert.ok(href.startsWith('https://www.genrank.com/ko-kr/e/'), href);

  const blank = Object.values(FIXTURE.names).find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count >= 2);
  const namePage = R.renderNamePage({ snapshot: FIXTURE, slug: blank.slug, now: NOW, siteUrl: SITE }).html;
  const nameOther = sectionOf(namePage, 'other-names');
  assert.ok((nameOther.match(/genrank\.com\/ko-kr\/e\//g) || []).length >= 1);

  const home = R.renderHomePage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE }).html;
  const firstNew = FIXTURE.names[FIXTURE.new_name_ids[0]];
  const news = sectionOf(home, 'news');
  assert.ok(news.includes(genrankEntityUrl(firstNew.slug)));
});

test('스크립트·스타일: 인용 복사·이어 쓰기·상태 표식과 새 규칙이 있다', () => {
  const read = (file) => readFileSync(fileURLToPath(new URL(`../src/client/${file}`, import.meta.url)), 'utf8');
  const js = read('app.js');
  for (const k of ['initCopyQuote', 'data-quote', 'resume-prep', '내 준비 목록 이어 쓰기', "setAttribute('data-state'", "'slow'", "'error'", "'empty'"]) {
    assert.ok(js.includes(k), k);
  }
  assert.equal(/innerHTML|insertAdjacentHTML/.test(js), false);
  const css = read('styles.css');
  const base = css.slice(0, css.indexOf('\n@media (min-width: 600px) {'));
  for (const rule of ['.week-strip {', '.insight-card {', '.insight-card h2 {', '.share-quote {', '.fact {', '.fact-headline {', '.rate-row, .fact-bar {', '.rate-progress {', '.page-insights .wrap {', '.page-home .insight-card', '.paradox {', '.tick {', '.sheet-share {']) {
    assert.ok(base.includes(rule), rule);
  }
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, '중괄호 짝');
});
