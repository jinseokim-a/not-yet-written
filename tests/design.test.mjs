import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../src/server/render.mjs';
import { FIELDS } from '../config/fields.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { paradoxQuote, hasParadox, paradoxLabel } from '../src/core/copy.mjs';
import { NOT_ALLOWED_CSS } from './render_helpers.mjs';

const FIXTURE = JSON.parse(readFileSync(fileURLToPath(new URL('../src/fixtures/snapshot.example.json', import.meta.url)), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const NOW = new Date('2026-12-22T01:00:00Z');
const SITE = 'http://localhost:8787';

const stripTags = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
const text = (html) => stripTags(html).replace(/\s+/g, ' ').trim();

// 이름 위의 역설 대조표만 잘라 낸다(다음 <h1> 전까지).
function paradoxBlock(html) {
  const start = html.indexOf('<div class="paradox"');
  if (start < 0) return '';
  const h1 = html.indexOf('<h1', start);
  return html.slice(start, h1 > start ? h1 : start + 4000);
}

test('홈: 이름 위에 역설 대조표가 있고 눈금 수가 AI 답변 횟수와 같다', () => {
  const snap = clone(FIXTURE);
  const { name } = R.selectFirstScreenName(snap, FIELDS[0].key);
  assert.ok(name, '첫 화면 후보');
  name.mentions_4w = 77;
  const html = R.renderHomePage({ snapshot: snap, now: NOW, siteUrl: SITE }).html;
  const block = paradoxBlock(html);
  assert.ok(block.includes('class="paradox"'), '역설 대조표');
  assert.ok(html.indexOf('class="blank-axis"') < html.indexOf('class="paradox"'), '세 값 줄 아래');
  assert.ok(html.indexOf('class="paradox"') < html.indexOf('<h1'), '이름보다 먼저');
  assert.equal((block.match(/class="tick"/g) || []).length, 77, '눈금 77개');
  const t = text(block);
  assert.ok(t.includes('AI 답변 · 최근 4주'));
  assert.ok(t.includes('77'));
  assert.ok(t.includes('번'));
  assert.ok(t.includes('한국어 위키백과'));
  assert.ok(t.replace(/\s+/g, '').includes('0줄'));
  assert.ok(block.includes('aria-label="AI 답변 77번, 한국어 위키백과 0줄"'));
  assert.equal(block.includes('tally-more'), false, '100 이하는 + 없음');

  // 100을 넘는 횟수는 눈금을 100개까지만 긋고 +를 붙인다.
  name.mentions_4w = 4321;
  const big = paradoxBlock(R.renderHomePage({ snapshot: snap, now: NOW, siteUrl: SITE }).html);
  assert.equal((big.match(/class="tick"/g) || []).length, 100, '눈금 상한 100');
  assert.ok(big.includes('tally-more'));
  assert.ok(text(big).includes('4321'));
});

test('역설 대조표: 문서가 있거나 횟수를 모르는 이름에는 넣지 않는다', () => {
  const snap = clone(FIXTURE);
  const { name } = R.selectFirstScreenName(snap, FIELDS[0].key);
  name.mentions_4w = null;
  const unknown = R.renderNamePage({ snapshot: snap, slug: name.slug, now: NOW, siteUrl: SITE }).html;
  assert.equal(unknown.includes('class="paradox"'), false, '횟수를 모르면 없음');
  assert.equal(hasParadox({ wiki: { status: 'none' }, mentions_4w: null }), false);
  assert.equal(hasParadox({ wiki: { status: 'none' }, mentions_4w: 0 }), false);
  assert.equal(hasParadox({ wiki: { status: 'exists' }, mentions_4w: 77 }), false);
  assert.equal(hasParadox({ wiki: { status: 'redirect' }, mentions_4w: 77 }), false);
  assert.equal(hasParadox({ wiki: { status: 'other_lang_only' }, mentions_4w: 7 }), true);
  assert.equal(paradoxLabel(77), 'AI 답변 77번, 한국어 위키백과 0줄');

  const documented = Object.values(snap.names).find((n) => !isBlankStatus(n.wiki.status) && n.wiki.status !== 'needs_check');
  assert.ok(documented, '문서가 있는 이름');
  const page = R.renderNamePage({ snapshot: snap, slug: documented.slug, now: NOW, siteUrl: SITE }).html;
  assert.equal(/class="paradox"/.test(page), false);
});

test('한 줄 공유 문장: 이름·횟수·0줄·출처가 들어가고 횟수가 없으면 만들지 않는다', () => {
  const snap = clone(FIXTURE);
  const { name } = R.selectFirstScreenName(snap, FIELDS[0].key);
  name.mentions_4w = 77;
  const quote = paradoxQuote(name, '2026-12-20');
  assert.equal(quote.includes('\n'), false);
  assert.ok(quote.startsWith(`AI는 ${name.label}`), quote);
  assert.ok(quote.includes('77번 말했는데, 한국어 위키백과는 0줄이다.'));
  assert.ok(quote.includes('출처: GenRank.com'));
  assert.ok(quote.includes('2026-12-20 주 측정'));
  assert.equal(paradoxQuote({ ...name, mentions_4w: null }, '2026-12-20'), '');
  assert.equal(paradoxQuote({ ...name, wiki: { ...name.wiki, status: 'exists' } }, '2026-12-20'), '');
});

test('시트 공유 줄: 한 줄 복사 버튼과 빈칸 카드 내려받기 링크가 버튼 아래에 있다', () => {
  const { name } = R.selectFirstScreenName(FIXTURE, FIELDS[0].key);
  const html = R.renderHomePage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE }).html;
  assert.ok(html.indexOf('class="actions"') < html.indexOf('class="sheet-share"'), '행동 버튼 아래');
  assert.ok(html.indexOf('class="sheet-share"') < html.indexOf('class="flow"'), '준비 단계 위');
  const share = /<p class="sheet-share">[\s\S]*?<\/p>/.exec(html)?.[0] || '';
  assert.ok(share.includes('data-copy-quote'));
  assert.ok(share.includes('한 줄 공유 문장 복사'));
  assert.ok(share.includes('data-quote="'));
  assert.ok(share.includes(`href="/card/${encodeURIComponent(name.slug)}.svg"`));
  assert.ok(share.includes('download="'));
  assert.ok(share.includes('빈칸 카드 내려받기'));
  assert.ok(share.includes('1080×1350'));

  const documented = Object.values(FIXTURE.names).find((n) => n.wiki.status === 'exists');
  const page = R.renderNamePage({ snapshot: FIXTURE, slug: documented.slug, now: NOW, siteUrl: SITE }).html;
  assert.equal(page.includes('class="sheet-share"'), false, '문서가 있는 이름에는 없음');
});

test('인사이트: 맨 위 역설 대조 리드와 발견 2의 격차 막대 두 개가 있다', () => {
  const html = R.renderInsightsPage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE }).html;
  assert.ok(html.includes('class="paradox paradox-lead"'));
  assert.ok(html.includes('class="paradox-block"'));
  assert.equal((html.match(/<li class="fact-bar">/g) || []).length, 2, '높은 분야·낮은 분야');
  const fact2 = html.slice(html.indexOf('id="fact-2"'), html.indexOf('id="fact-3"'));
  assert.ok(fact2.includes('class="fact-bars"'));
  assert.equal((fact2.match(/<progress\b/g) || []).length, 2);

  const empty = {
    mode: 'fixture', schema_version: 1,
    edition: { week_start: '2026-12-20', previous_week: '2026-12-13' },
    meta: { genrank_refresh: {} }, categories: [], names: {}, questions: {}, new_name_ids: [], filled_name_ids: [],
  };
  const page = R.renderInsightsPage({ snapshot: empty, now: NOW, siteUrl: SITE }).html;
  assert.equal(page.includes('fact-bars'), false, '견줄 분야가 없으면 없음');
  assert.equal(page.includes('paradox-lead'), false, '빈 문서가 없으면 없음');
});

test('스크립트·스타일: data-copy-quote 버튼 전부에 붙고 새 규칙이 기본 구간에 있다', () => {
  const read = (file) => readFileSync(fileURLToPath(new URL(`../src/client/${file}`, import.meta.url)), 'utf8');
  const js = read('app.js');
  assert.ok(js.includes('[data-copy-quote]'));
  assert.equal(/innerHTML|insertAdjacentHTML/.test(js), false);

  const css = read('styles.css');
  const base = css.slice(0, css.indexOf('\n@media (min-width: 600px) {'));
  for (const rule of ['.paradox {', '.paradox-rule {', '.paradox-n {', '.tick {', '.paradox .tally {', '.tally-blank {', '.sheet-share {', '.fact-bars {', '.fact-bar-name {']) {
    assert.ok(base.includes(rule), rule);
  }
  assert.ok(css.includes('.paradox-lead {'));
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, '중괄호 짝');
  for (const bad of [...NOT_ALLOWED_CSS, 'style="', 'border-left', 'border-inline-start', 'gradient(', 'box-shadow', 'backdrop-filter', 'blur(']) {
    assert.equal(css.includes(bad), false, `금지 CSS ${bad}`);
  }
  // 새 요소는 기존 색 토큰만 쓴다(새 색값 금지).
  const added = css.slice(css.indexOf('/* 맞대조표'), css.indexOf('.eyebrow'));
  assert.equal(/#[0-9a-fA-F]{3,6}\b/.test(added), false, '새 색값 없음');
});
