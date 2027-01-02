// GenRank.com 원문 링크가 항목마다 그 항목의 원문으로 가는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS } from '../config/fields.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { computeInsights } from '../src/core/insights.mjs';
import { genrankCategoryUrl, genrankEntityUrl, genrankQuestionUrl } from '../src/core/skeleton.mjs';
import { dispatch } from '../src/server/app.mjs';
import * as R from '../src/server/render.mjs';
import { NOW, SITE, EMPTY_SNAPSHOT, readSnapshot, textOf, unescape } from './render_helpers.mjs';

const FIXTURE = readSnapshot();
const PAGE = { snapshot: FIXTURE, now: NOW, siteUrl: SITE };
const HOME_URLS = ['https://www.genrank.com', 'https://www.genrank.com/ko-kr'];
const names = Object.values(FIXTURE.names);
const questions = Object.values(FIXTURE.questions).filter((q) => q.blank_slugs.length > 0);
const ITEM_URLS = new Set([
  ...names.map((n) => genrankEntityUrl(n.slug)),
  ...FIELDS.map((f) => genrankCategoryUrl(f.key)),
  ...Object.keys(FIXTURE.questions).map(genrankQuestionUrl),
]);

const linksOf = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
  .map((m) => ({ href: unescape(m[1]), text: textOf(m[2]), tag: m[0] }));
const hrefsOf = (html) => linksOf(html).map((l) => l.href);
const genrankLinks = (html) => linksOf(html).filter((l) => /^https:\/\/www\.genrank\.com(\/ko-kr(\/|$)|$)/.test(l.href));
const block = (html, from, to) => {
  const start = html.indexOf(from);
  assert.ok(start >= 0, `없는 구역: ${from}`);
  return html.slice(start, html.indexOf(to, start) + to.length);
};
const rows = (html, re = /<li\b[\s\S]*?<\/li>/g) => html.match(re) || [];
const nameBySlug = (slug) => R.findNameBySlug(FIXTURE, slug);
// 줄 안의 /n/ 링크가 가리키는 이름
const rowName = (row) => nameBySlug(decodeURIComponent(/href="\/n\/([^"]+)"/.exec(row)[1]));

async function everyPage() {
  const paths = [
    '/', '/f', '/insights', '/studio', '/about', '/status', '/no-such-page',
    ...FIELDS.map((f) => `/f/${f.key}`),
    ...names.map((n) => `/n/${encodeURIComponent(n.slug)}`),
    ...questions.map((q) => `/q/${encodeURIComponent(q.slug)}`),
  ];
  return Promise.all(paths.map(async (pathname) => ({
    pathname, html: (await dispatch({ ...PAGE, env: {}, pathname })).body,
  })));
}

test('원문 링크: 모든 화면에서 스냅샷에 있는 이름·분야·질문이나 정해 둔 홈으로만 간다', async () => {
  let items = 0;
  for (const { pathname, html } of await everyPage()) {
    for (const link of genrankLinks(html)) {
      if (HOME_URLS.includes(link.href)) {
        assert.match(link.text, /^(출처: GenRank\.com|GenRank\.com에서 (최신 상태 )?보기)$/, `${pathname} 홈 링크 문구`);
        continue;
      }
      assert.match(link.href, /^https:\/\/www\.genrank\.com\/ko-kr\/[ecq]\/[^/]+$/, pathname);
      assert.ok(ITEM_URLS.has(link.href), `${pathname} 스냅샷에 없는 원문 ${link.href}`);
      items += 1;
    }
    for (const { href, tag } of linksOf(html)) {
      assert.equal(/undefined|null|NaN|\/ko-kr\/[ecq]\/?$/.test(href), false, `${pathname} ${href}`);
      if (/^https?:/.test(href)) assert.ok(tag.includes('target="_blank" rel="noopener noreferrer"'), `${pathname} ${href}`);
    }
  }
  assert.ok(items > names.length, `항목 원문 링크 ${items}개`);
});

test('원문 링크: 홈 링크는 항목이 아닌 자리(배너·대조 결과·소식·발견 3·상태·푸터)에만 있다', async () => {
  for (const { pathname, html } of await everyPage()) {
    const rest = html
      .replace(/<div class="banner[\s\S]*?<\/div>/g, '')
      .replace(/<section class="side-block side-ledger"[\s\S]*?<\/section>/g, '')
      .replace(/<section class="news" aria-label="(?:이번 주 소식|다음 측정)">[\s\S]*?<\/section>/g, '')
      .replace(/<section class="fact" id="fact-3">[\s\S]*?<\/section>/g, '')
      .replace(/<footer[\s\S]*?<\/footer>/g, '');
    const left = genrankLinks(rest).filter((l) => HOME_URLS.includes(l.href));
    assert.equal(left.length, pathname === '/status' ? 1 : 0, `${pathname} ${left.map((l) => l.text)}`);
  }
});

test('원문 링크: 홈의 첫 이름과 분야', () => {
  const { name } = R.selectFirstScreenName(FIXTURE, FIELDS[0].key);
  const sheet = block(R.renderHomePage(PAGE).html, '<article class="sheet"', '</article>');
  const links = genrankLinks(sheet);
  assert.equal(links.find((l) => l.text === 'GenRank.com에서 보기').href, genrankEntityUrl(name.slug));
  assert.equal(links.find((l) => l.text === '분야 원문 보기').href, genrankCategoryUrl(FIELDS[0].key));
  assert.equal(links.find((l) => l.text === '질문 원문 보기').href, genrankQuestionUrl(name.questions[0].slug));
});

test('원문 링크: 분야 목록과 분야 화면의 줄마다 그 항목으로 간다', () => {
  const list = block(R.renderAllFieldsPage(PAGE).html, '<ul class="field-list">', '</ul>');
  assert.equal(rows(list).length, FIELDS.length);
  rows(list).forEach((row, i) => assert.deepEqual(genrankLinks(row).map((l) => l.href), [genrankCategoryUrl(FIELDS[i].key)]));

  for (const { key } of FIELDS) {
    const { html } = R.renderFieldPage({ ...PAGE, fieldKey: key });
    const links = genrankLinks(html);
    const category = links.filter((l) => l.href.includes('/ko-kr/c/'));
    assert.ok(category.some((l) => l.text === 'GenRank.com 분야 원문 보기'), key);
    for (const l of category) assert.equal(l.href, genrankCategoryUrl(key));
    for (const row of rows(block(html, '<ul class="name-links">', '</ul>'))) {
      assert.deepEqual(genrankLinks(row).map((l) => l.href), [genrankEntityUrl(rowName(row).slug)], key);
    }
    for (const row of rows(block(html, '<section class="field-questions"', '</section>'))) {
      const slug = decodeURIComponent(/href="\/q\/([^"]+)"/.exec(row)[1]);
      assert.deepEqual(genrankLinks(row).map((l) => l.href), [genrankQuestionUrl(slug)], key);
    }
  }
});

test('원문 링크: 이름 화면의 이름·분야·질문·출처', () => {
  for (const name of names.filter((n) => isBlankStatus(n.wiki.status))) {
    const { html } = R.renderNamePage({ ...PAGE, slug: name.slug });
    const hrefs = hrefsOf(html);
    assert.ok(hrefs.includes(genrankEntityUrl(name.slug)), name.slug);
    assert.ok(hrefs.includes(genrankCategoryUrl(name.category_key)), name.slug);
    for (const q of name.questions) assert.ok(hrefs.includes(genrankQuestionUrl(q.slug)), `${name.slug} ${q.slug}`);
    if (!name.sources.length) continue;
    const items = rows(block(html, '<ul class="sources">', '</ul>'));
    assert.equal(items.length, name.sources.length);
    items.forEach((row, i) => assert.deepEqual(
      genrankLinks(row).map((l) => l.href), [genrankQuestionUrl(name.sources[i].question_slug)], name.slug,
    ));
  }
});

test('원문 링크: 질문을 모르는 출처에는 질문 원문 링크를 달지 않는다', () => {
  const snapshot = readSnapshot();
  const name = Object.values(snapshot.names).find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count >= 2);
  for (const s of name.sources) delete s.question_slug;
  const { html } = R.renderNamePage({ ...PAGE, snapshot, slug: name.slug });
  const list = block(html, '<ul class="sources">', '</ul>');
  assert.equal(rows(list).length, name.sources.length);
  assert.equal(genrankLinks(list).length, 0);
  assert.equal(html.includes('undefined'), false);
});

test('원문 링크: 질문 화면의 질문과 이름', () => {
  for (const q of questions) {
    const { html } = R.renderQuestionPage({ ...PAGE, slug: q.slug });
    const meta = genrankLinks(block(html, '<p class="q-meta">', '</p>'));
    assert.equal(meta.find((l) => l.text === 'GenRank.com 질문 원문 보기').href, genrankQuestionUrl(q.slug));
    const items = rows(html, /<section class="q-name">[\s\S]*?<\/section>/g);
    assert.equal(items.length, q.blank_slugs.length);
    items.forEach((row, i) => assert.deepEqual(genrankLinks(row).map((l) => l.href), [genrankEntityUrl(q.blank_slugs[i])]));
  }
});

test('원문 링크: 3가지 발견의 분야 줄·TOP 줄·대조 리드', () => {
  const { html } = R.renderInsightsPage(PAGE);
  const { fieldRates, top, topBlank } = computeInsights(FIXTURE);
  const rates = rows(html, /<li class="rate-row">[\s\S]*?<\/li>/g);
  assert.equal(rates.length, fieldRates.length);
  rates.forEach((row, i) => assert.deepEqual(genrankLinks(row).map((l) => l.href), [genrankCategoryUrl(fieldRates[i].key)]));
  const tops = rows(block(html, '<table class="data-table top-table">', '</table>'), /<tr><th scope="row">[\s\S]*?<\/tr>/g);
  assert.equal(tops.length, top.length);
  tops.forEach((row, i) => assert.deepEqual(genrankLinks(row).map((l) => l.href), [genrankEntityUrl(top[i].slug)]));
  const note = genrankLinks(block(html, '<p class="paradox-note">', '</p>'));
  assert.deepEqual(note.map((l) => l.href), [genrankEntityUrl(topBlank.slug)]);
});

test('원문 링크: 스튜디오의 고른 이름과 목록 데이터', () => {
  const { html } = R.renderStudioPage(PAGE);
  const items = R.studioItems(FIXTURE);
  const link = linksOf(html).find((l) => l.tag.includes('id="studio-genrank"'));
  assert.equal(link.href, genrankEntityUrl(items[0].slug));
  for (const item of items) assert.equal(item.source, genrankEntityUrl(item.slug));
});

test('원문 링크: 빈 스냅샷에서도 잘못된 주소를 만들지 않는다', async () => {
  for (const pathname of ['/', '/f', '/insights', '/studio', '/status', '/no-such-page']) {
    const { body } = await dispatch({ ...PAGE, snapshot: EMPTY_SNAPSHOT, env: {}, pathname });
    for (const href of hrefsOf(body)) assert.equal(/undefined|null|\/ko-kr\/[ecq]\/?$/.test(href), false, `${pathname} ${href}`);
  }
});
