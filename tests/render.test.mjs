import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../src/server/render.mjs';
import { dispatch } from '../src/server/app.mjs';
import { FIELDS } from '../config/fields.mjs';
import { THRESHOLDS } from '../config/thresholds.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import {
  blankNamesForField, documentedPeers, fieldLedger, pickEvidenceSources, snapshotLedger, sourceDomainCounts, sourceHostCounts, sourceTypeCounts,
} from '../src/core/evidence.mjs';
import { PERSONAS, WORKFLOW_NOTE, blankAxisTerms } from '../src/core/copy.mjs';
import { NOT_ALLOWED_CSS } from './render_helpers.mjs';

const FIXTURE = JSON.parse(readFileSync(fileURLToPath(new URL('../src/fixtures/snapshot.example.json', import.meta.url)), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const NOW = new Date('2026-12-27T13:00:00Z'); // KST 2026-12-27(일) 22:00 → 2026-12-20 주는 이전 주
const NOW_IN_WEEK = new Date('2026-12-22T01:00:00Z'); // KST 2026-12-22(화) 10:00
const SITE = 'http://localhost:8787';

const stripTags = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
const textNodes = (html) => stripTags(html);

function firstCandidate(snapshot = FIXTURE, key = FIELDS[0].key) {
  return R.selectFirstScreenName(snapshot, key);
}
function findBlankWithD(snapshot, minD) {
  return Object.values(snapshot.names).find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count >= minD);
}
function findBlankWithLowD(snapshot) {
  return Object.values(snapshot.names).find((n) => isBlankStatus(n.wiki.status) && n.source_domain_count < THRESHOLDS.MIN_SOURCE_DOMAINS);
}

test('홈: 첫 HTML에 이름·F1·측정 주·두 원문 링크·주 버튼·출처가 있다', () => {
  const pick = firstCandidate();
  assert.ok(pick, '첫 화면 후보가 있어야 한다');
  const { html, title } = R.renderHomePage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.equal(title, '아직 없는 문서 — AI는 부르는데 백과사전에는 없는 이름');
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.ok(html.includes(`>${pick.name.label}<span class="cursor"`), '이름 h1과 커서');
  assert.ok(textNodes(html).includes('최근 4주 AI 답변에'));
  assert.ok(textNodes(html).includes('한국어 위키백과에는 아직 문서가 없다.'));
  assert.ok(textNodes(html).includes('2026-12-20 주 측정'));
  assert.ok(html.includes(`https://www.genrank.com/ko-kr/e/${encodeURIComponent(pick.name.slug)}`));
  assert.ok(html.includes('GenRank.com에서 보기'));
  assert.ok(html.includes('https://ko.wikipedia.org/wiki/'));
  assert.ok(html.includes('직접 확인'));
  assert.ok(html.includes(`href="/n/${pick.name.slug}"`));
  assert.ok(html.includes('이 문서 준비하기'));
  assert.ok(html.includes('다른 이름 보기'));
  assert.ok(html.includes(`href="/f/${FIELDS[0].key}"`));
  assert.ok(html.includes(`href="/f/${FIELDS[1].key}"`));
  assert.ok(html.includes(`href="/f/${FIELDS[2].key}"`));
  assert.ok(html.includes('href="/f">분야 12개 모두</a>'));
  assert.ok(html.includes('출처: GenRank.com'));
  assert.ok(html.includes('가상의 예시 데이터'), 'fixture 배너');
  assert.ok(html.includes('다음 측정 시작까지'));
  assert.ok(html.includes('결과는 측정이 끝난 뒤 평일에 반영된다.'));
  assert.ok(html.includes(`<link rel="canonical" href="${SITE}/">`));
  assert.ok(html.includes('property="og:image" content="' + SITE + '/og/n/'));
  assert.ok(html.includes('"@type":"WebSite"'));
  assert.ok(html.includes('<script src="/static/app.js?v=2026-12-20" defer></script>'));
  assert.equal(html.includes('noindex'), false);
  assert.equal(/<script[^>]+src="https?:/i.test(html), false);
  assert.equal(/<link[^>]+href="https?:/i.test(html.replace(/<link rel="canonical"[^>]*>/, '')), false, '외부 스타일시트 없음');
});

test('홈: 이전 주·쿼터·오류 상태 문구', () => {
  const staleFixture = R.renderHomePage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE }).html;
  assert.ok(textNodes(staleFixture).includes('2026-12-20 주 측정 결과다. 새 측정은 끝난 뒤 평일에 반영된다.'));
  const liveStaleSnap = clone(FIXTURE); liveStaleSnap.mode = 'live'; liveStaleSnap.fixture = false;
  const stale = R.renderHomePage({ snapshot: liveStaleSnap, now: NOW, siteUrl: SITE }).html;
  assert.ok(stale.includes('banner-stale') && stale.includes('GenRank.com에서 최신 상태 보기'));
  const quotaSnap = clone(FIXTURE);
  quotaSnap.meta.genrank_refresh.status = 'quota_exhausted';
  const quota = R.renderHomePage({ snapshot: quotaSnap, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(textNodes(quota).includes('이번 갱신에 쓸 호출을 모두 썼다. 2026-12-20 주 결과를 그대로 보여 준다.'));
  const errSnap = clone(FIXTURE);
  errSnap.meta.genrank_refresh.status = 'failed';
  const err = R.renderHomePage({ snapshot: errSnap, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(textNodes(err).includes('GenRank.com에서 새 데이터를 받지 못했다. 마지막으로 받은 주의 결과를 보여 준다.'));
  const liveSnap = clone(FIXTURE);
  liveSnap.mode = 'live';
  liveSnap.fixture = false;
  const live = R.renderHomePage({ snapshot: liveSnap, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.equal(live.includes('가상의 예시 데이터'), false, 'live 스냅샷에는 fixture 배너가 없다');
});

test('이름 페이지: 준비지·출처 체크박스·초기 뼈대·편집 창 주소·주의·이어 줄 문서', () => {
  const name = findBlankWithD(FIXTURE, THRESHOLDS.MIN_SOURCE_DOMAINS);
  assert.ok(name);
  const { html, title } = R.renderNamePage({ snapshot: FIXTURE, slug: name.slug, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.equal(title, `${name.label} — 아직 없는 문서`);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal((html.match(/class="src-cb"/g) || []).length, name.sources.length);
  assert.equal(/class="src-cb"[^>]*\bchecked\b/.test(html), false, '처음에는 모두 체크 해제');
  assert.ok(html.includes('문서 준비지'));
  assert.ok(html.includes('읽은 것만 고른다.'));
  assert.ok(html.includes('위키백과를 다시 확인하는 중'));
  const pre = /<pre id="skeleton-text"[^>]*>([\s\S]*?)<\/pre>/.exec(html);
  assert.ok(pre, 'skeleton pre');
  const preText = pre[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  assert.ok(preText.startsWith(`'''${name.label}'''`));
  assert.ok(preText.includes('== 각주 ==\n{{각주}}'));
  assert.ok(preText.includes('== 참고 자료 =='));
  assert.equal(preText.includes('* ['), false, '처음에는 고른 출처가 없어 참고 자료 줄이 없다');
  for (const sec of FIELDS.find((f) => f.key === name.category_key).sections) {
    assert.ok(preText.includes(`== ${sec} ==`), sec);
  }
  const editHref = `https://ko.wikipedia.org/w/index.php?title=${encodeURIComponent(name.label)}&action=edit&redlink=1`;
  assert.ok(html.includes(`href="${editHref.replace(/&/g, '&amp;')}"`), '편집 창 링크(이스케이프)');
  assert.ok(html.includes('위키백과 편집 창 열기'));
  assert.ok(html.includes('로그인하지 않고 편집하면 편집한 사람의 IP 주소가 공개된다.'));
  assert.ok(textNodes(html).includes('AI 답변에 나왔다는 것은 문서를 만들 근거가 되지 않는다.'));
  assert.ok(html.includes('문서 등재 기준'));
  assert.ok(html.includes('이해 충돌'));
  const dataRaw = /<script id="skeleton-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(dataRaw);
  const data = JSON.parse(dataRaw[1]);
  assert.equal(data.title, name.label);
  assert.deepEqual(data.sections, FIELDS.find((f) => f.key === name.category_key).sections);
  assert.equal(data.wikiEditUrl, editHref);
  assert.ok(data.week === '2026-12-20');
  // 출처마다 제목·도메인·질문 링크
  for (const s of name.sources.slice(0, 3)) {
    assert.ok(html.includes('GenRank.com 질문 원문 보기'));
    assert.ok(html.includes(`/ko-kr/q/${encodeURIComponent(s.question_slug)}`));
  }
  assert.ok(html.includes(`id="copy-skeleton"`));
  assert.ok(textNodes(html).includes('같은 답변에 나왔다'));
  assert.ok(html.includes('class="neighbors"'));
  assert.equal(html.includes('이 문서 준비하기'), false, '준비지 안에서는 자기 자신으로 가는 버튼을 두지 않는다');
  assert.ok(html.includes('다른 이름 보기'));
  assert.ok(html.includes('"@type":"WebPage"'));
  assert.ok(html.includes('"@type":"BreadcrumbList"'));
  assert.ok(html.includes(`<link rel="canonical" href="${SITE}/n/${name.slug}">`));
});

test('이름 페이지: D<2 blank는 출처 부족 안내와 다음 이름 버튼만 있고 복사·편집 버튼이 없다', () => {
  const name = findBlankWithLowD(FIXTURE);
  assert.ok(name);
  const html = R.renderNamePage({ snapshot: FIXTURE, slug: name.slug, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(textNodes(html).includes('출처 부족 — 지금은 쓰지 않는 편이 낫다'));
  assert.ok(html.includes('출처가 있는 다음 이름 보기'));
  assert.equal(html.includes('id="copy-skeleton"'), false);
  assert.equal(html.includes('id="wiki-edit"'), false);
  assert.equal(html.includes('id="skeleton-text"'), false);
});

test('이름 페이지: 문서가 생긴 이름(채워짐)과 확인 필요 상태', () => {
  const filledSnap = clone(FIXTURE);
  const fakeFilled = findBlankWithD(filledSnap, 2);
  fakeFilled.wiki = { ...fakeFilled.wiki, status: 'exists', wiki_title: '예시 문서', first_blank_at: '2026-12-13' };
  const filledHtml = R.renderNamePage({ snapshot: filledSnap, slug: fakeFilled.slug, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(textNodes(filledHtml).includes(`${fakeFilled.label} 문서가 생겼다`));
  assert.equal(filledHtml.includes('id="prep"'), false);
  assert.equal(filledHtml.includes('class="cursor"'), false);

  const checkSnap = clone(FIXTURE);
  const nc = findBlankWithD(checkSnap, 2);
  nc.wiki = { ...nc.wiki, status: 'needs_check', first_blank_at: null };
  nc.source_domain_count = 0;
  const ncHtml = R.renderNamePage({ snapshot: checkSnap, slug: nc.slug, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(textNodes(ncHtml).includes('문서 유무를 확정하지 못해 준비지를 열지 않는다.'));
  assert.equal(ncHtml.includes('id="prep"'), false);
});

test('분야 페이지: F2·F3·다른 이름 목록·after로 이름이 바뀐다', () => {
  const key = FIELDS[0].key;
  const page = R.renderFieldPage({ snapshot: FIXTURE, fieldKey: key, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(page);
  const cat = FIXTURE.categories.find((c) => c.key === key);
  const names = cat.name_ids.map((id) => FIXTURE.names[id]);
  const blankCount = names.filter((n) => isBlankStatus(n.wiki.status)).length;
  const txt = textNodes(page.html);
  assert.ok(txt.includes(`이 분야에서 확인한 이름 ${names.length}개 중 ${blankCount}개는 한국어 위키백과에 문서가 없다.`));
  assert.ok(txt.includes(`같은 분야의 답변 ${cat.wiki_cited_answers}개가 위키백과를 인용했다.`));
  assert.ok(page.html.includes(`https://www.genrank.com/ko-kr/c/${key}`));
  assert.equal(page.html.includes('1위'), false, '순위 번호 없음');
  assert.equal(page.html.includes('2위'), false);
  assert.ok(page.html.includes(`aria-current="page"`));
  const first = R.selectFirstScreenName(FIXTURE, key);
  const after = R.selectFirstScreenName(FIXTURE, key, { afterSlug: first.name.slug });
  assert.ok(after && after.name.slug !== first.name.slug);
  const page2 = R.renderFieldPage({ snapshot: FIXTURE, fieldKey: key, afterSlug: first.name.slug, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(page2.html.includes(`>${after.name.label}<span class="cursor"`) || page2.html.includes(`>${after.name.label}<`));
  // K가 null인 분야는 F3 문장이 없다
  const nullK = FIXTURE.categories.find((c) => c.wiki_cited_answers === null);
  const p3 = R.renderFieldPage({ snapshot: FIXTURE, fieldKey: nullK.key, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.equal(textNodes(p3.html).includes('위키백과를 인용했다'), false);
  assert.equal(R.renderFieldPage({ snapshot: FIXTURE, fieldKey: 'no-such-field', now: NOW, siteUrl: SITE }), null);
});

test('분야 페이지: 빈 결과 상태', () => {
  const snap = clone(FIXTURE);
  for (const n of Object.values(snap.names)) {
    if (isBlankStatus(n.wiki.status)) { n.wiki.status = 'exists'; n.wiki.wiki_title = n.label; }
  }
  const key = FIELDS[0].key;
  const page = R.renderFieldPage({ snapshot: snap, fieldKey: key, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(textNodes(page.html).includes('이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다.'));
  assert.ok(textNodes(page.html).includes('빈 문서가 있는 분야 보기'));
});

test('질문 페이지: 질문 문장·빈 문서 이름·출처·원문 링크, 빈 질문은 null', () => {
  const q = Object.values(FIXTURE.questions).find((x) => x.blank_slugs.length > 0);
  const page = R.renderQuestionPage({ snapshot: FIXTURE, slug: q.slug, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(page);
  assert.ok(page.html.includes(`<h1 class="question">${q.text}</h1>`));
  assert.ok(page.html.includes(`https://www.genrank.com/ko-kr/q/${q.slug}`));
  const firstSlug = q.blank_slugs[0];
  const name = R.findNameBySlug(FIXTURE, firstSlug);
  assert.ok(page.html.includes(`href="/n/${firstSlug}"`));
  assert.ok(textNodes(page.html).includes(name.label));
  assert.ok(page.html.includes('"@type":"WebPage"'));
  const snap = clone(FIXTURE);
  snap.questions[q.slug].blank_slugs = [];
  assert.equal(R.renderQuestionPage({ snapshot: snap, slug: q.slug, now: NOW, siteUrl: SITE }), null);
  assert.equal(R.renderQuestionPage({ snapshot: FIXTURE, slug: 'no-such-question', now: NOW, siteUrl: SITE }), null);
});

test('전체 분야 페이지: 12개 분야와 F2 요약', () => {
  const page = R.renderAllFieldsPage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE });
  for (const f of FIELDS) {
    assert.ok(page.html.includes(`href="/f/${f.key}"`));
    assert.ok(page.html.includes(f.name));
  }
  assert.ok(textNodes(page.html).includes('개 문서 없음'));
});

test('about·status·404·500 페이지', () => {
  const about = R.renderAboutPage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(about.includes('이 서비스에 대하여'));
  assert.ok(about.includes('Claude (Anthropic)'));
  assert.ok(about.includes('claude-opus-5-6'));
  assert.ok(about.includes('출처: GenRank.com'));
  assert.ok(about.includes('CC0'));
  assert.equal(about.includes('구현 전 확인'), false);
  assert.ok(about.includes('https://www.genrank.com/api/v2/docs.md'));
  assert.equal(about.includes('pick'+'le'), false);

  const status = R.renderStatusPage({
    snapshot: FIXTURE, now: NOW, siteUrl: SITE,
    envInfo: { keyConfigured: false },
    refreshLog: [{ at: '2026-12-22T00:00:00Z', status: 'unchanged', week_start: '2026-12-20', calls: 1, code: '' }],
  }).html;
  assert.ok(status.includes('2026-12-20 주 측정'));
  assert.ok(status.includes('가상의 예시 데이터'));
  assert.ok(status.includes('설정되지 않음'));
  assert.ok(status.includes('unchanged'));
  assert.equal(status.includes('grk_'), false);

  const nf = R.renderNotFoundPage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE });
  assert.equal(nf.status, 404);
  assert.ok(nf.html.includes('찾는 페이지가 없다'));
  assert.ok(nf.html.includes('출처: GenRank.com'));
  const er = R.renderErrorPage({ snapshot: FIXTURE, now: NOW, siteUrl: SITE });
  assert.equal(er.status, 500);
  assert.ok(er.html.includes('화면을 만들지 못했다'));
  assert.ok(er.html.includes('출처: GenRank.com'));
});

test('sitemap·robots: 모든 이름/빈 질문/분야, Disallow 없음', () => {
  const xml = R.renderSitemap(FIXTURE, SITE, NOW_IN_WEEK);
  assert.ok(xml.includes(`<loc>${SITE}/</loc>`));
  assert.ok(xml.includes(`<loc>${SITE}/f</loc>`));
  assert.ok(xml.includes(`<loc>${SITE}/about</loc>`));
  for (const f of FIELDS) assert.ok(xml.includes(`<loc>${SITE}/f/${f.key}</loc>`));
  const name = Object.values(FIXTURE.names)[0];
  assert.ok(xml.includes(`<loc>${SITE}/n/${name.slug}</loc>`));
  const q = Object.values(FIXTURE.questions).find((x) => x.blank_slugs.length > 0);
  assert.ok(xml.includes(`<loc>${SITE}/q/${q.slug}</loc>`));
  assert.ok(xml.includes('<lastmod>2026-12-22</lastmod>'));
  const robots = R.renderRobots(SITE);
  assert.ok(robots.includes('Allow: /'));
  assert.equal(robots.includes('Disallow: /'), false);
  assert.ok(robots.includes(`Sitemap: ${SITE}/sitemap.xml`));
});

test('OG SVG: 1200×630, 출처와 측정 주, 종류별로 내용이 다르다', () => {
  const name = findBlankWithD(FIXTURE, 2);
  const svgN = R.renderOgSvg(FIXTURE, 'n', name.slug, { now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(svgN.includes('width="1200" height="630" viewBox="0 0 1200 630"'));
  assert.ok(svgN.includes(name.label.replace(/&/g, '&amp;')));
  assert.ok(svgN.includes('출처: GenRank.com · 2026-12-20 주 측정'));
  const svgF = R.renderOgSvg(FIXTURE, 'f', FIELDS[0].key, { now: NOW_IN_WEEK });
  assert.ok(svgF.includes(FIELDS[0].name));
  assert.ok(svgF.includes('확인한 이름'));
  const q = Object.values(FIXTURE.questions).find((x) => x.blank_slugs.length > 0);
  const svgQ = R.renderOgSvg(FIXTURE, 'q', q.slug, { now: NOW_IN_WEEK });
  assert.ok(svgQ.includes('문서 없는 이름'));
  assert.notEqual(svgN, svgF);
  assert.equal(R.renderOgSvg(FIXTURE, 'n', 'no-such-slug', { now: NOW }), null);
  assert.equal(R.renderOgSvg(FIXTURE, 'x', name.slug, { now: NOW }), null);
});

test('금지 문자열·디자인·미채움 표식이 없다', () => {
  const name = findBlankWithD(FIXTURE, 2);
  const q = Object.values(FIXTURE.questions).find((x) => x.blank_slugs.length > 0);
  const pages = [
    R.renderHomePage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html,
    R.renderAllFieldsPage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html,
    R.renderFieldPage({ snapshot: FIXTURE, fieldKey: FIELDS[0].key, now: NOW_IN_WEEK, siteUrl: SITE }).html,
    R.renderNamePage({ snapshot: FIXTURE, slug: name.slug, now: NOW_IN_WEEK, siteUrl: SITE }).html,
    R.renderQuestionPage({ snapshot: FIXTURE, slug: q.slug, now: NOW_IN_WEEK, siteUrl: SITE }).html,
    R.renderAboutPage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html,
    R.renderStatusPage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html,
  ];
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const html of pages) {
    for (const bad of [...NOT_ALLOWED_CSS, 'style="', 'noindex', '심사', '채점', 'gradient(', 'box-shadow', 'border-left', 'backdrop-filter', 'blur(', 'pick'+'le', '피'+'클', '멘'+'디', 'men'+'dy']) {
      assert.equal(html.toLowerCase().includes(bad.toLowerCase()), false, `금지 문자열 ${bad}`);
    }
    assert.equal(emoji.test(html), false, '이모지 0');
    assert.equal(html.includes('undefined'), false, 'undefined 표식');
    assert.equal(html.includes('null'), false, 'null 표식');
    assert.equal(/\{(?:이름|label|week|M|n|name|slug)\}/.test(textNodes(html)), false, '채워지지 않은 중괄호');
    assert.equal(/\(\s*\)/.test(textNodes(html)), false, '빈 괄호');
  }
});

test('dispatch: 주요 라우트 status 200·본문·헤더', async () => {
  const base = { snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE, env: {} };
  const name = findBlankWithD(FIXTURE, 2);
  const q = Object.values(FIXTURE.questions).find((x) => x.blank_slugs.length > 0);
  const routes = [
    ['/', 200, '이 문서 준비하기'],
    ['/f', 200, '분야 12개'],
    [`/f/${FIELDS[0].key}`, 200, '다른 이름 보기'],
    [`/n/${name.slug}`, 200, '문서 준비지'],
    [`/q/${q.slug}`, 200, q.text],
    ['/about', 200, '이 서비스에 대하여'],
    ['/status', 200, '상태'],
    ['/robots.txt', 200, 'Sitemap:'],
    ['/sitemap.xml', 200, '<urlset'],
    [`/og/n/${name.slug}.svg`, 200, '<svg'],
    ['/static/styles.css', 200, '--desk'],
    ['/static/app.js', 200, 'buildSkeleton'],
  ];
  for (const [path, status, needle] of routes) {
    const res = await dispatch({ ...base, pathname: path });
    assert.equal(res.status, status, path);
    assert.ok(String(res.body).includes(needle), `${path} 본문에 ${needle}`);
    assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  }
  const statusRes = await dispatch({ ...base, pathname: '/status' });
  assert.equal(statusRes.headers['Cache-Control'], 'no-store');
  const htmlRes = await dispatch({ ...base, pathname: '/' });
  assert.equal(htmlRes.headers['Cache-Control'], 'public, max-age=300');
  for (const p of ['/no-such-page', '/f/no-such-field', '/n/no-such-slug', '/q/no-such-slug', '/og/n/no.svg']) {
    const r = await dispatch({ ...base, pathname: p });
    assert.equal(r.status, 404, p);
  }
  const head = await dispatch({ ...base, pathname: '/', method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  const post = await dispatch({ ...base, pathname: '/', method: 'POST' });
  assert.equal(post.status, 405);
});

test('dispatch: 위키 재확인 API는 저장된 slug만 받고 결과를 JSON으로 돌려준다', async () => {
  const name = findBlankWithD(FIXTURE, 2);
  const calls = [];
  const wikiClient = {
    async recheckTitle(title) {
      calls.push(title);
      return { ok: true, status: 'none', wikiTitle: null, checkedAt: '2026-12-27T13:05:00Z' };
    },
  };
  const base = { snapshot: FIXTURE, now: NOW, siteUrl: SITE, env: {}, wikiClient };
  const res = await dispatch({ ...base, pathname: `/api/wiki-check/${name.slug}` });
  assert.equal(res.status, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  const j = JSON.parse(res.body);
  assert.equal(j.ok, true);
  assert.equal(j.status, 'none');
  assert.equal(j.label, name.label);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], name.label);

  const unknown = await dispatch({ ...base, pathname: '/api/wiki-check/not-a-real-slug' });
  assert.equal(unknown.status, 404);
  assert.equal(calls.length, 1, '모르는 slug는 위키에 묻지 않는다');
  assert.equal(JSON.parse(unknown.body).error, 'unknown_slug');

  const failClient = { async recheckTitle() { return { ok: false, error: 'timeout' }; } };
  const fail = await dispatch({ ...base, wikiClient: failClient, pathname: `/api/wiki-check/${name.slug}` });
  const fj = JSON.parse(fail.body);
  assert.equal(fj.ok, false);
  assert.equal(fj.status, 'needs_check');
  assert.ok(fj.error);

  const foundClient = { async recheckTitle() { return { ok: true, status: 'exists', wikiTitle: name.label, checkedAt: '2026-12-27T13:06:00Z' }; } };
  const found = await dispatch({ ...base, wikiClient: foundClient, pathname: `/api/wiki-check/${name.slug}` });
  const rj = JSON.parse(found.body);
  assert.equal(rj.status, 'exists');
  assert.ok(rj.wikiUrl.startsWith('https://ko.wikipedia.org/wiki/'));
});

// ── 근거 노출 ──
const src = (domain, type = 'other', n = 1) => ({ url: `https://${domain}/${n}`, domain, type, title: `${domain} ${n}` });
const sectionOf = (html, cls) => new RegExp(`<section class="[^"]*\\b${cls}\\b[\\s\\S]*?</section>`).exec(html)?.[0] || '';
const ledgerValue = (html, term) => {
  const m = new RegExp(`<dt>${term}</dt><dd>([\\s\\S]*?)</dd>`).exec(html);
  return m ? stripTags(m[1]).trim() : '';
};

test('evidence: 도메인·종류 건수는 많은 순, 같으면 사전순', () => {
  const sources = [src('b.com', 'media'), src('c.com', 'community'), src('a.com', 'mystery'), src('c.com', 'community', 2), src('d.com', null)];
  assert.deepEqual(sourceDomainCounts(sources), [
    { domain: 'c.com', count: 2 }, { domain: 'a.com', count: 1 }, { domain: 'b.com', count: 1 }, { domain: 'd.com', count: 1 },
  ]);
  assert.deepEqual(sourceHostCounts(sources, 1), [{ domain: 'c.com', count: 2 }]);
  assert.deepEqual(sourceTypeCounts(sources), [
    { type: 'community', label: '커뮤니티', count: 2 },
    { type: 'other', label: '기타', count: 2 },
    { type: 'media', label: '언론·매체', count: 1 },
  ]);
  assert.deepEqual(sourceDomainCounts([]), []);
  assert.deepEqual(sourceTypeCounts(undefined), []);
});

test('evidence: 출처 예시는 서로 다른 도메인이 먼저, genrank.com은 맨 뒤', () => {
  const sources = [src('genrank.com'), src('a.com'), src('a.com', 'other', 2), src('b.com')];
  const urls = (max) => pickEvidenceSources({ sources }, max).map((s) => s.url);
  assert.deepEqual(urls(), ['https://a.com/1', 'https://b.com/1', 'https://a.com/2', 'https://genrank.com/1']);
  assert.deepEqual(urls(2), ['https://a.com/1', 'https://b.com/1']);
  assert.equal(pickEvidenceSources({ sources })[0], sources[1], '원래 source 객체를 돌려준다');
  assert.deepEqual(pickEvidenceSources({}), []);
});

test('evidence: 장부 숫자는 스냅샷에서 센 값과 같다', () => {
  const names = Object.values(FIXTURE.names);
  const blanks = names.filter((n) => isBlankStatus(n.wiki.status));
  const openQuestions = Object.values(FIXTURE.questions).filter((q) => q.blank_slugs.length > 0);
  assert.deepEqual(snapshotLedger(FIXTURE), {
    fields: 12,
    total: names.length,
    blank: blanks.length,
    withSources: blanks.filter((n) => n.source_domain_count >= 2).length,
    newNames: FIXTURE.new_name_ids.length,
    filled: 0,
    questions: openQuestions.length,
    sourcePages: blanks.reduce((sum, n) => sum + n.sources.length, 0),
    sourceDomains: new Set(blanks.flatMap((n) => n.sources.map((s) => s.domain))).size,
  });
  const key = FIELDS[0].key;
  const fieldBlanks = R.namesForField(FIXTURE, key).filter((n) => isBlankStatus(n.wiki.status));
  assert.deepEqual(blankNamesForField(FIXTURE, key), fieldBlanks);
  assert.deepEqual(fieldLedger(FIXTURE, key), {
    total: R.namesForField(FIXTURE, key).length,
    blank: fieldBlanks.length,
    withSources: fieldBlanks.filter((n) => n.source_domain_count >= 2).length,
    questions: openQuestions.filter((q) => q.category_key === key).length,
  });
  assert.deepEqual(fieldLedger(FIXTURE, 'no-such-field'), { total: 0, blank: 0, withSources: 0, questions: 0 });
});

test('홈: 근거 장부·출처 예시·질문·대조 결과·다시 올 이유가 있다', () => {
  const { name } = firstCandidate();
  const { html } = R.renderHomePage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(html.includes('<dl class="ledger" aria-label="근거">'));
  assert.equal(ledgerValue(html, '최근 4주 AI 답변'), `${name.mentions_4w}번`);
  assert.equal(ledgerValue(html, '이 답변이 인용한 곳'), `${name.source_domain_count}개 도메인 · ${name.sources.length}개 페이지`);

  const side = sectionOf(html, 'side-sources');
  for (const d of sourceHostCounts(name.sources)) assert.ok(side.includes(`${d.domain} <b>${d.count}</b>`), d.domain);
  for (const s of pickEvidenceSources(name)) {
    assert.ok(side.includes(`href="${s.url}" target="_blank" rel="noopener noreferrer"`), s.url);
    assert.ok(side.includes(`href="/q/${s.question_slug}"`));
  }
  const questions = sectionOf(html, 'side-questions');
  for (const q of name.questions) {
    assert.ok(questions.includes(`href="/q/${q.slug}"`));
    assert.ok(questions.includes(`https://www.genrank.com/ko-kr/q/${q.slug}`));
  }
  assert.ok(html.includes(`https://www.genrank.com/ko-kr/c/${FIELDS[0].key}`));

  const total = snapshotLedger(FIXTURE);
  const ledger = sectionOf(html, 'side-ledger');
  assert.ok(ledger.includes('이번 주 대조 결과'));
  assert.equal(ledgerValue(ledger, '확인한 이름'), `${total.total}개`);
  assert.equal(ledgerValue(ledger, '문서 없음'), `${total.blank}개`);
  assert.equal(ledgerValue(ledger, '이번 주 채워진 이름'), '0개');
  assert.ok(sectionOf(html, 'side-revisit').includes('다시 오면 달라지는 것'));
  assert.ok(html.includes('이번 주에 새로 채워진 문서는 없다.'));

  const main = /<main[^>]*>([\s\S]*?)<\/main>/.exec(html)[1];
  const length = textNodes(main).replace(/\s+/g, ' ').trim().length;
  assert.ok(length >= 800, `본문 ${length}자`);
});

test('홈: 후보가 없거나 채워진 이름이 있어도 옆판이 깨지지 않는다', () => {
  const snap = clone(FIXTURE);
  snap.filled_name_ids = [Object.keys(snap.names)[0]];
  snap.new_name_ids = [];
  snap.edition.previous_week = null;
  for (const n of Object.values(snap.names)) n.wiki.status = 'exists';
  const { html } = R.renderHomePage({ snapshot: snap, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.equal(html.includes('side-sources'), false);
  assert.equal(html.includes('side-questions'), false);
  assert.ok(html.includes('이번 주 대조 결과'));
  assert.ok(html.includes('이번 주에 문서가 새로 생긴 이름 1개'));
  assert.equal(/undefined|null/.test(html), false);
});

test('분야: K가 없어도 분야 원문 링크·장부·질문 목록이 있다', () => {
  const { key } = FIXTURE.categories.find((c) => c.wiki_cited_answers === null);
  const { html } = R.renderFieldPage({ snapshot: FIXTURE, fieldKey: key, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(html.includes(`href="https://www.genrank.com/ko-kr/c/${key}"`));
  assert.ok(html.includes('GenRank.com 분야 원문 보기'));
  const ledger = /<dl class="ledger ledger-field">[\s\S]*?<\/dl>/.exec(html)[0];
  const counts = fieldLedger(FIXTURE, key);
  assert.equal(ledgerValue(ledger, '확인한 이름'), `${counts.total}개`);
  assert.equal(ledgerValue(ledger, '이 분야 질문'), `${counts.questions}개`);
  const list = sectionOf(html, 'field-questions');
  assert.ok(list.includes(`이 분야의 질문 ${counts.questions}개`));
  const q = Object.values(FIXTURE.questions).find((x) => x.category_key === key && x.blank_slugs.length > 0);
  assert.ok(list.includes(`href="/q/${q.slug}"`));
  assert.ok(list.includes(`https://www.genrank.com/ko-kr/q/${q.slug}`));
  assert.ok(html.includes('class="evidence-side"'));
  assert.match(sectionOf(html, 'other-names'), /최근 4주 AI 답변 \d+번 · 인용 도메인 \d+곳/);
});

test('출처를 확인하지 않은 이름은 0곳으로 적지 않는다', () => {
  const snap = clone(FIXTURE);
  const key = FIELDS[0].key;
  const other = blankNamesForField(snap, key).find((n) => n.slug !== firstCandidate(snap, key).name.slug);
  Object.assign(other, { sources: [], source_domains: [], source_domain_count: 0, sources_checked: false, questions: [] });
  const field = R.renderFieldPage({ snapshot: snap, fieldKey: key, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.ok(sectionOf(field, 'other-names').includes('인용 도메인 확인 전'));
  const page = R.renderNamePage({ snapshot: snap, slug: other.slug, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.equal(ledgerValue(page, '이 답변이 인용한 곳'), '출처 후보 확인 전');
  assert.equal(page.includes('<dt>이 이름이 나온 질문</dt>'), false);
  assert.equal(page.includes('질문 원문 보기</a>'), false);
});

test('이름: 인용 도메인·종류와 질문마다 GenRank.com 원문 링크', () => {
  const name = findBlankWithD(FIXTURE, 2);
  const { html } = R.renderNamePage({ snapshot: FIXTURE, slug: name.slug, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(html.includes(`인용 도메인 ${name.source_domain_count}곳: `));
  const [type] = sourceTypeCounts(name.sources);
  assert.ok(html.includes(`인용 페이지 종류: ${type.label} ${type.count}건`));
  assert.ok(html.includes(`${name.wiki.first_blank_at} 주 대조에서 처음 빈 문서로 잡힌 이름이다.`));
  assert.equal(html.includes('이번 주 새로 확인된 이름이다.'), name.new_this_week);
  const links = sectionOf(html, 'q-links');
  for (const q of name.questions) assert.ok(links.includes(`https://www.genrank.com/ko-kr/q/${q.slug}`));
});

test('질문: 분야 원문과 이름별 원문 링크·인용 도메인', () => {
  const q = Object.values(FIXTURE.questions).find((x) => x.blank_slugs.length > 0);
  const { html } = R.renderQuestionPage({ snapshot: FIXTURE, slug: q.slug, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(html.includes(`https://www.genrank.com/ko-kr/c/${q.category_key}`));
  for (const slug of q.blank_slugs) {
    assert.ok(html.includes(`https://www.genrank.com/ko-kr/e/${encodeURIComponent(slug)}`));
    assert.ok(html.includes(`인용 도메인 ${R.findNameBySlug(FIXTURE, slug).source_domain_count}곳`));
  }
});

// ── 세 값의 교차·준비 세 단계·쓰는 사람 ──
const plain = (html) => textNodes(html).replace(/\s+/g, ' ').trim();
const blockOf = (html, tag, cls) => new RegExp(`<${tag} class="${cls}"[\\s\\S]*?</${tag}>`).exec(html)?.[0] || '';

test('홈: 이름 위에 세 값의 교차가 스냅샷 값으로 나온다', () => {
  const snap = clone(FIXTURE);
  const { name } = firstCandidate(snap);
  name.mentions_4w = 4321;
  const { html } = R.renderHomePage({ snapshot: snap, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.equal(plain(blockOf(html, 'p', 'blank-axis')), `AI 답변 4321번 × 인용 도메인 ${name.source_domain_count}곳 × 위키백과 문서 없음`);
  assert.ok(html.indexOf('class="blank-axis"') < html.indexOf('<h1'), '이름보다 먼저 나온다');

  const fact = plain(blockOf(html, 'p', 'blank-fact'));
  assert.ok(fact.includes('4321번') && fact.includes(`페이지 ${name.sources.length}개(도메인 ${name.source_domain_count}곳)`));
  assert.ok(fact.includes('한국어 위키백과 문서는 0개다.'));
  const peers = documentedPeers(snap, FIELDS[0].key, name);
  assert.ok(peers.documented > 0);
  assert.equal(peers.fewer, peers.documented, '가장 많이 나온 이름은 문서가 있는 이름 모두보다 많다');
  assert.ok(fact.includes(`이미 문서가 있는 이름 ${peers.documented}개 모두보다`));

  const total = snapshotLedger(snap);
  assert.ok(plain(sectionOf(html, 'side-ledger')).includes(`확인한 이름 ${total.total}개 중 ${total.withSources}개는`));
});

test('세 값: 모르는 값은 빼고, 문서가 있는 이름에는 넣지 않는다', () => {
  assert.deepEqual(blankAxisTerms({ mentions: 7, domains: 0, status: 'none' }).map((t) => t.label), ['AI 답변', '위키백과']);
  assert.deepEqual(blankAxisTerms({ mentions: null, domains: 3, status: 'other_lang_only' }).map((t) => t.label), ['인용 도메인', '한국어 위키백과']);
  assert.deepEqual(blankAxisTerms({ mentions: 7, domains: 3, status: 'exists' }), []);
  const snap = clone(FIXTURE);
  const name = findBlankWithD(snap, 2);
  name.wiki = { ...name.wiki, status: 'exists', wiki_title: name.label };
  const { html } = R.renderNamePage({ snapshot: snap, slug: name.slug, now: NOW_IN_WEEK, siteUrl: SITE });
  assert.equal(/blank-axis|blank-fact|class="flow"/.test(html), false);
});

test('준비 세 단계는 준비할 수 있는 이름의 홈·분야 원고면에만 있다', () => {
  const { name } = firstCandidate();
  const home = R.renderHomePage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  const flow = blockOf(home, 'ol', 'flow');
  assert.equal((flow.match(/class="flow-step"/g) || []).length, 3);
  const text = plain(flow);
  for (const part of ['빈칸 확인', '출처 읽고 고르기', '뼈대 복사·편집 창', `인용 페이지 ${name.sources.length}개 중 읽은 것만 체크`, `문단 제목 ${FIELDS[0].sections.length}개`]) {
    assert.ok(text.includes(part), part);
  }
  assert.ok(home.indexOf('이 문서 준비하기') < home.indexOf('class="flow"'), '버튼 아래');
  const page = (slug) => R.renderNamePage({ snapshot: FIXTURE, slug, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  assert.equal(page(name.slug).includes('class="flow"'), false, '준비지에서는 되풀이하지 않는다');
  assert.equal(page(findBlankWithLowD(FIXTURE).slug).includes('class="flow"'), false);
});

test('소개 화면과 README의 쓰는 사람 표가 같다', () => {
  const about = R.renderAboutPage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE }).html;
  const readme = readFileSync(fileURLToPath(new URL('../README.md', import.meta.url)), 'utf8');
  for (const text of ['3분 워크플로 — 누가 언제 쓰나', WORKFLOW_NOTE, ...PERSONAS.flatMap((p) => Object.values(p))]) {
    assert.ok(about.includes(text), `소개: ${text}`);
    assert.ok(readme.includes(text), `README: ${text}`);
  }
});

test('스타일: 새 요소의 규칙과 태블릿·데스크톱 구간이 있다', () => {
  const css = readFileSync(fileURLToPath(new URL('../src/client/styles.css', import.meta.url)), 'utf8');
  const tablet = css.indexOf('\n@media (min-width: 600px) {');
  const desktop = css.indexOf('\n@media (min-width: 960px) {');
  assert.ok(tablet > 0 && desktop > tablet, '좁은 화면부터 넓은 화면 순서');
  const base = css.slice(0, tablet);
  for (const cls of ['.blank-axis', '.blank-fact', '.flow', '.flow-step', '.flow-num', '.flow-body', '.persona-table']) {
    assert.ok(base.includes(`${cls} `), cls);
  }
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, '중괄호 짝');
});

// ── 빈칸 카드·주간 피드·찾기 ──
const BASE = { snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE, env: {} };
const cardPath = (slug) => `/card/${encodeURIComponent(slug)}.svg`;
const namePage = (snapshot, slug) => R.renderNamePage({ snapshot, slug, now: NOW_IN_WEEK, siteUrl: SITE }).html;
const cardSvg = (snapshot, slug, siteUrl = SITE) => R.renderBlankCardSvg(snapshot, slug, { now: NOW_IN_WEEK, siteUrl });

test('빈칸 카드: 1080×1350에 이름·세 값·출처·주소가 스냅샷 값으로 들어간다', () => {
  const snap = clone(FIXTURE);
  const name = findBlankWithD(snap, 2);
  name.mentions_4w = 4321;
  const svg = cardSvg(snap, name.slug, 'https://example.test');
  assert.ok(svg.includes('width="1080" height="1350" viewBox="0 0 1080 1350"'));
  for (const text of [
    `>${name.label}</text>`, '>AI 답변 4321번<', `>인용 도메인 ${name.source_domain_count}곳<`, '>한국어 위키백과 문서 없음<',
    '>출처: GenRank.com · 2026-12-20 주 측정<', `>example.test/n/${name.slug}<`,
  ]) assert.ok(svg.includes(text), text);
  assert.equal(/style="|undefined|null|NaN/.test(svg), false);

  name.mentions_4w = null;
  Object.assign(name, { sources: [], source_domains: [], source_domain_count: 0 });
  const unknown = cardSvg(snap, name.slug);
  assert.equal(/AI 답변|인용 도메인/.test(unknown), false, '모르는 값은 줄째 뺀다');
  assert.ok(unknown.includes('한국어 위키백과 문서 없음'));
});

test('빈칸 카드: 긴 이름은 두 줄 안에 줄이고 특수 문자를 이스케이프한다', () => {
  const snap = clone(FIXTURE);
  const name = findBlankWithD(snap, 2);
  const nameLines = () => [...cardSvg(snap, name.slug).matchAll(/fill="#B0281F">([^<]*)</g)].map((m) => m[1]);
  name.label = '사육신역사공원';
  assert.deepEqual(nameLines(), ['사육신역사공원'], '낱말 가운데서 끊지 않는다');
  name.label = '<b>"가" & 나</b>';
  assert.deepEqual(nameLines().join(' '), '&lt;b&gt;&quot;가&quot; &amp; 나&lt;/b&gt;');
  name.label = '가나다라 '.repeat(30).trim();
  assert.equal(nameLines().length, 2);
  assert.ok(nameLines()[1].endsWith('…'), '다 들어가지 않으면 줄임표');
});

test('빈칸 카드: 문서가 있거나 단정할 수 없는 이름·없는 slug는 null이고 404', async () => {
  const documented = Object.values(FIXTURE.names).find((n) => n.wiki.status === 'exists');
  const ambiguous = Object.values(FIXTURE.names).find((n) => n.wiki.status === 'disambiguation');
  const blank = findBlankWithD(FIXTURE, 2);
  for (const slug of [documented.slug, ambiguous.slug, 'no-such-slug']) {
    assert.equal(cardSvg(FIXTURE, slug), null, slug);
    const res = await dispatch({ ...BASE, pathname: cardPath(slug) });
    assert.equal(res.status, 404, slug);
    assert.equal(res.headers['Content-Type'], 'text/html; charset=utf-8');
    assert.ok(res.body.includes('찾는 페이지가 없다'));
  }
  assert.equal((await dispatch({ ...BASE, pathname: '/card/%E0%A4%A.svg' })).status, 404, '깨진 주소');
  const ok = await dispatch({ ...BASE, pathname: cardPath(blank.slug) });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['Content-Type'], 'image/svg+xml; charset=utf-8');
  assert.equal(ok.headers['Cache-Control'], 'public, max-age=604800');
  assert.equal(ok.body, cardSvg(FIXTURE, blank.slug));
});

test('이름 페이지: 카드 미리보기와 내려받기는 준비할 수 있는 이름에만 있다', () => {
  const name = findBlankWithD(FIXTURE, 2);
  const figure = blockOf(namePage(FIXTURE, name.slug), 'figure', 'blank-card');
  assert.ok(figure.includes(`<img src="${cardPath(name.slug)}" width="1080" height="1350"`));
  assert.ok(figure.includes(`alt="${name.label} 빈칸 카드 — AI 답변 ${name.mentions_4w}번 · 인용 도메인 ${name.source_domain_count}곳 · 한국어 위키백과 문서 없음"`));
  assert.ok(figure.includes(`<a href="${cardPath(name.slug)}" download="${name.label}-빈칸카드.svg">내려받기</a>`));

  const documented = Object.values(FIXTURE.names).find((n) => n.wiki.status === 'exists');
  const unchecked = clone(FIXTURE);
  R.findNameBySlug(unchecked, name.slug).sources_checked = false;
  assert.equal(namePage(FIXTURE, documented.slug).includes('/card/'), false, '문서 있음');
  assert.equal(namePage(FIXTURE, findBlankWithLowD(FIXTURE).slug).includes('/card/'), false, '출처 부족');
  assert.equal(namePage(unchecked, name.slug).includes('/card/'), false, '출처 확인 전');
});

test('피드: 이번 주 새 이름마다 제목·주소·문장이 있다', async () => {
  const xml = R.renderFeedXml(FIXTURE, { now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<rss version="2.0" xml:lang="ko"><channel>'));
  assert.ok(xml.includes('<title>아직 없는 문서 — 이번 주 빈칸</title>'));
  assert.ok(xml.includes('<lastBuildDate>Tue, 22 Dec 2026 01:00:00 GMT</lastBuildDate>'));
  assert.equal((xml.match(/<item>/g) || []).length, FIXTURE.new_name_ids.length);
  for (const id of FIXTURE.new_name_ids) {
    const name = FIXTURE.names[id];
    const link = `${SITE}/n/${encodeURIComponent(name.slug)}`;
    assert.ok(xml.includes(`<title>${name.label} — AI 답변 ${name.mentions_4w}번 · 한국어 위키백과 문서 없음</title>`), name.label);
    assert.ok(xml.includes(`<link>${link}</link>\n<guid isPermaLink="true">${link}</guid>`));
  }
  assert.ok(xml.includes('한국어 위키백과에는 아직 문서가 없다. 출처: GenRank.com</description>'));

  const res = await dispatch({ ...BASE, pathname: '/feed.xml' });
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'application/rss+xml; charset=utf-8');
  assert.equal(res.headers['Cache-Control'], 'public, max-age=1800');
  assert.equal(res.body, xml);
});

test('피드: 문서가 생긴 이름·XML 이스케이프·새 이름이 없는 주', () => {
  const snap = clone(FIXTURE);
  const name = snap.names[snap.new_name_ids[0]];
  snap.new_name_ids = [name.id];
  name.label = `A&B <'"\u0007>`;
  name.wiki.status = 'exists';
  const xml = R.renderFeedXml(snap, { now: NOW_IN_WEEK, siteUrl: SITE });
  assert.ok(xml.includes(`<title>A&amp;B &lt;&apos;&quot;&gt; — AI 답변 ${name.mentions_4w}번 · 한국어 위키백과 문서 생김</title>`));
  assert.equal(xml.includes('문서 없음'), false);

  snap.new_name_ids = [];
  const expected = Object.values(snap.names)
    .filter((n) => isBlankStatus(n.wiki.status) && n.source_domain_count >= 2)
    .sort((a, b) => b.mentions_4w - a.mentions_4w).slice(0, 20);
  const links = [...R.renderFeedXml(snap, { now: NOW_IN_WEEK, siteUrl: SITE }).matchAll(/<guid[^>]*>[^<]*\/n\/([^<]+)</g)].map((m) => decodeURIComponent(m[1]));
  assert.ok(expected.length > 0);
  assert.deepEqual(links, expected.map((n) => n.slug));
});

test('찾기 색인: 이름·질문이 스냅샷 값과 같고 답변 횟수 순이다', async () => {
  const snap = clone(FIXTURE);
  const unsure = findBlankWithD(snap, 2);
  unsure.wiki.status = 'needs_check';
  const { names, questions } = JSON.parse(R.renderSearchIndex(snap));
  assert.equal(names.length, Object.keys(snap.names).length);
  for (const [i, hit] of names.entries()) {
    const name = R.findNameBySlug(snap, hit.slug);
    const { unsure: flag, ...values } = hit;
    assert.deepEqual(values, {
      slug: name.slug, label: name.label, fieldKey: name.category_key,
      field: FIELDS.find((f) => f.key === name.category_key).name,
      mentions: name.mentions_4w, domains: name.source_domain_count, blank: isBlankStatus(name.wiki.status),
    });
    assert.equal(flag, ['needs_check', 'disambiguation'].includes(name.wiki.status) ? true : undefined, name.label);
    if (i) assert.ok(names[i - 1].mentions >= hit.mentions, '내림차순');
  }
  assert.deepEqual(questions, Object.values(snap.questions).filter((q) => q.blank_slugs.length > 0)
    .map((q) => ({ slug: q.slug, text: q.text, blankCount: q.blank_slugs.length })));

  const res = await dispatch({ ...BASE, pathname: '/data/search.json' });
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.equal(res.headers['Cache-Control'], 'public, max-age=3600');
  assert.equal(res.body, R.renderSearchIndex(FIXTURE));
});

test('홈: 찾기 상자는 소개와 분야 칩 사이에, 피드 링크는 head·옆판·푸터에 있다', () => {
  const { html } = R.renderHomePage({ snapshot: FIXTURE, now: NOW_IN_WEEK, siteUrl: SITE });
  const form = blockOf(html, 'form', 'find');
  assert.ok(form.includes('role="search" action="/f" method="get"'), '스크립트가 없으면 분야 목록으로 간다');
  assert.ok(form.includes('<label class="find-label" for="find-q">') && form.includes('id="find-q"'));
  assert.ok(form.includes('id="find-results" class="find-results" hidden'));
  const at = ['class="lead lead-home"', 'class="find"', 'class="chips"'].map((s) => html.indexOf(s));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));

  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes('<link rel="alternate" type="application/rss+xml" title="아직 없는 문서 — 주간 빈칸" href="/feed.xml">'));
  assert.ok(sectionOf(html, 'side-revisit').includes('href="/feed.xml"'));
  assert.ok(html.slice(html.indexOf('<footer')).includes('href="/feed.xml"'));
});

test('찾기 스크립트와 새 요소의 스타일이 있다', () => {
  const read = (file) => readFileSync(fileURLToPath(new URL(`../src/client/${file}`, import.meta.url)), 'utf8');
  const js = read('app.js');
  assert.ok(js.includes("'find-q'") && js.includes("'/data/search.json'"));
  assert.equal(/innerHTML|insertAdjacentHTML/.test(js), false, '넣은 글자를 HTML로 그리지 않는다');
  const css = read('styles.css');
  const base = css.slice(0, css.indexOf('\n@media (min-width: 600px) {'));
  for (const rule of ['.find {', '.find-label {', '.find input', '.find button', '.find-results {', '.find-results a {', '.find-hit-meta {', '.find-empty {', '.blank-card {', '.blank-card img {', '.blank-card figcaption {']) {
    assert.ok(base.includes(rule), rule);
  }
});
