// 주소마다 제목·설명·대표 주소·공유 그림·구조화 데이터가 따로 있는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS } from '../config/fields.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { dispatch } from '../src/server/app.mjs';
import { pageMeta } from '../src/server/meta.mjs';
import { namesForField, selectFirstScreenName } from '../src/server/render.mjs';
import { NOW, SITE, EMPTY_SNAPSHOT, readSnapshot, unescape } from './render_helpers.mjs';

const FIXTURE = readSnapshot();
const WEEK = FIXTURE.edition.week_start;
const field = FIELDS[0];
const first = selectFirstScreenName(FIXTURE, field.key).name;
// 홈의 공유 그림은 첫 후보의 그림이므로, 이름 페이지는 다른 빈 문서로 견준다.
const name = Object.values(FIXTURE.names).find((n) => isBlankStatus(n.wiki.status) && n.slug !== first.slug);
const question = Object.values(FIXTURE.questions).find((q) => q.blank_slugs.length > 0);

const PAGES = [
  { path: '/', image: `/og/n/${encodeURIComponent(first.slug)}.svg` },
  { path: '/f', image: '/og/f.svg' },
  { path: `/f/${field.key}`, image: `/og/f/${field.key}.svg` },
  { path: `/n/${encodeURIComponent(name.slug)}`, image: `/og/n/${encodeURIComponent(name.slug)}.svg` },
  { path: `/q/${encodeURIComponent(question.slug)}`, image: `/og/q/${encodeURIComponent(question.slug)}.svg` },
  { path: '/insights', image: '/og/insights.svg' },
  { path: '/studio', image: '/og/studio.svg' },
  { path: '/about', image: '/og/about.svg' },
  { path: '/status', image: '/og/status.svg' },
];

const get = (path, snapshot = FIXTURE) => dispatch({ snapshot, now: NOW, siteUrl: SITE, env: {}, pathname: path });
const pick = (html, re) => {
  const m = re.exec(html);
  return m ? unescape(m[1]) : '';
};
function headOf(html) {
  const head = html.slice(0, html.indexOf('</head>'));
  const prop = (key) => pick(head, new RegExp(`<meta property="${key}" content="([^"]*)">`));
  return {
    title: pick(head, /<title>([^<]*)<\/title>/),
    description: pick(head, /<meta name="description" content="([^"]*)">/),
    canonical: pick(head, /<link rel="canonical" href="([^"]*)">/),
    ogTitle: prop('og:title'),
    ogDescription: prop('og:description'),
    ogImage: prop('og:image'),
    ogImageAlt: prop('og:image:alt'),
    ogUrl: prop('og:url'),
    ogType: prop('og:type'),
    jsonLd: [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])),
  };
}
const heads = new Map();
for (const page of PAGES) {
  const res = await get(page.path);
  assert.equal(res.status, 200, page.path);
  heads.set(page.path, headOf(res.body));
}
const all = (key) => PAGES.map((p) => heads.get(p.path)[key]);

test('메타: 제목·설명·대표 주소·공유 그림이 9개 주소마다 서로 다르다', () => {
  for (const key of ['title', 'description', 'canonical', 'ogImage', 'ogImageAlt']) {
    assert.ok(all(key).every(Boolean), `${key} 비어 있음`);
    assert.equal(new Set(all(key)).size, PAGES.length, `${key} 겹침`);
  }
});

test('메타: 대표 주소와 공유 그림 주소가 그 화면의 것이다', async () => {
  for (const { path, image } of PAGES) {
    const head = heads.get(path);
    assert.equal(head.canonical, `${SITE}${path}`);
    assert.equal(head.ogUrl, head.canonical);
    assert.equal(head.ogImage, `${SITE}${image}?v=${WEEK}`, path);
    const svg = await get(image);
    assert.equal(svg.status, 200, image);
    assert.equal(svg.headers['Content-Type'], 'image/svg+xml; charset=utf-8');
    assert.ok(svg.body.includes('<svg') && svg.body.includes('출처: GenRank.com'), image);
  }
});

test('메타: 공유 제목·설명이 본문 메타와 같고 JSON-LD를 읽을 수 있다', () => {
  for (const { path } of PAGES) {
    const head = heads.get(path);
    assert.equal(head.ogTitle, head.title, path);
    assert.equal(head.ogDescription, head.description, path);
    assert.equal(head.ogType, 'website', path);
    assert.ok(head.jsonLd.length >= 1, `${path} JSON-LD`);
    for (const ld of head.jsonLd) {
      assert.equal(ld['@context'], 'https://schema.org', path);
      assert.ok(ld['@type'], path);
    }
    assert.equal(/undefined|null|NaN/.test(JSON.stringify(head)), false, path);
  }
});

test('메타: 제목과 설명에 그 주소의 값이 들어간다', () => {
  assert.ok(heads.get(PAGES[3].path).title.includes(name.label));
  assert.ok(heads.get(PAGES[4].path).title.includes(question.text));
  const blank = namesForField(FIXTURE, field.key).filter((n) => isBlankStatus(n.wiki.status)).length;
  const { description } = heads.get(`/f/${field.key}`);
  assert.ok(description.includes(field.name) && description.includes(`문서가 없는 이름은 ${blank}개`), description);
  assert.ok(heads.get('/studio').title.includes('빈칸 스튜디오'));
});

test('pageMeta: 화면에 적힌 값과 같고, 모르는 종류는 받지 않는다', () => {
  const calls = {
    '/': ['home'],
    '/f': ['allFields'],
    [`/f/${field.key}`]: ['field', { fieldKey: field.key }],
    [PAGES[3].path]: ['name', { name }],
    [PAGES[4].path]: ['question', { question }],
    '/insights': ['insights'],
    '/studio': ['studio'],
    '/about': ['about'],
    '/status': ['status'],
  };
  for (const [path, [kind, options]] of Object.entries(calls)) {
    const meta = pageMeta(kind, FIXTURE, { siteUrl: SITE, now: NOW, ...options });
    const head = heads.get(path);
    for (const key of ['title', 'description', 'canonical', 'ogTitle', 'ogImage', 'ogImageAlt', 'ogType']) {
      assert.equal(meta[key], head[key], `${path} ${key}`);
    }
    assert.deepEqual([meta.jsonLd].flat(), head.jsonLd, path);
  }
  assert.throws(() => pageMeta('no-such-page', FIXTURE, { siteUrl: SITE }));
});

test('화면 공유 그림: 숫자는 스냅샷에서 세고, 빈 스냅샷에서도 만들어진다', async () => {
  const blank = Object.values(FIXTURE.names).filter((n) => isBlankStatus(n.wiki.status));
  const top = Math.max(...blank.map((n) => n.mentions_4w));
  const svg = async (path, snapshot) => (await get(path, snapshot)).body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok((await svg('/og/f.svg')).includes(`${blank.length}개`));
  assert.ok((await svg('/og/studio.svg')).includes(`AI 답변 ${top}번 ↔ 한국어 위키백과 0줄`));
  assert.ok((await svg('/og/status.svg')).includes(`측정 주 ${WEEK}`));
  assert.ok((await svg('/og/studio.svg', EMPTY_SNAPSHOT)).includes('빈 문서를 골라 카드로 만든다'));
  for (const path of ['/og/f.svg', '/og/about.svg', '/og/status.svg']) {
    assert.equal(/undefined|null|NaN/.test(await svg(path, EMPTY_SNAPSHOT)), false, path);
  }
});
