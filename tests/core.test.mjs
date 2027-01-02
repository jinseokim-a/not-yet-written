// 핵심 모듈 단위 테스트. 네트워크와 실제 시각을 쓰지 않는다.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, FIELD_BY_KEY, DEFAULT_FIELD_KEY, ALL_FIELD_KEYS } from '../config/fields.mjs';
import { THRESHOLDS } from '../config/thresholds.mjs';
import * as text from '../src/core/text.mjs';
import { sumCells, rowCounts, pickTopByM, summarizeCategoryNames } from '../src/core/count.mjs';
import * as src from '../src/core/sources.mjs';
import { classifyWikiMatch, compareTitle, isBlankStatus, SOLID_WIKI_STATUS } from '../src/core/match.mjs';
import { majorVersion, majorChanged, computeNew, computeFilled } from '../src/core/change.mjs';
import * as sk from '../src/core/skeleton.mjs';
import * as copy from '../src/core/copy.mjs';
import * as quota from '../src/core/quota.mjs';

describe('config', () => {
  test('분야 12개와 파생 상수', () => {
    assert.equal(FIELDS.length, 12);
    assert.equal(new Set(ALL_FIELD_KEYS).size, 12);
    assert.equal(DEFAULT_FIELD_KEY, 'products-baby-boardgames');
    assert.equal(FIELD_BY_KEY['animals-wildlife'].name, '야생 동물');
    for (const f of FIELDS) assert.ok(f.sections.length >= 3, f.key);
  });

  test('기준값은 바꿀 수 없다', () => {
    assert.ok(Object.isFrozen(THRESHOLDS));
    assert.equal(THRESHOLDS.FIRST_SCREEN_MIN_M, 5);
    assert.equal(THRESHOLDS.MIN_SOURCE_DOMAINS, 2);
  });
});

describe('text', () => {
  test('normalizeTitle: NFC, 공백, 문자열이 아닌 값', () => {
    assert.equal(text.normalizeTitle('북한산'.normalize('NFD')), '북한산');
    assert.equal(text.normalizeTitle('  다빈치 \n\t 코드 '), '다빈치 코드');
    for (const v of [null, undefined, 3, {}]) assert.equal(text.normalizeTitle(v), '');
  });

  test('stripParens와 titleCandidates', () => {
    assert.equal(text.stripParens('코엑스 (쇼핑몰)'), '코엑스');
    assert.equal(text.stripParens('해운대（2009년 영화）'), '해운대');
    assert.equal(text.stripParens('(전체)'), '(전체)');
    assert.deepEqual(text.titleCandidates('코엑스 (쇼핑몰)'), ['코엑스 (쇼핑몰)', '코엑스', '코엑스(쇼핑몰)']);
    assert.deepEqual(text.titleCandidates('북한산'), ['북한산']);
    assert.deepEqual(text.titleCandidates(null), []);
  });

  test('조사: 받침이 있는 이름과 없는 이름', () => {
    const table = [
      ['북한산', '은', '이', '을', '과', '으로'],
      ['지스타', '는', '가', '를', '와', '로'],
      ['서울', '은', '이', '을', '과', '로'],
    ];
    for (const [word, ...expected] of table) {
      const actual = [text.eun, text.i, text.eul, text.gwa, text.euro].map((f) => f(word));
      assert.deepEqual(actual, expected, word);
    }
  });

  test('조사: 기호·영문·숫자로 끝나면 받침 없음으로 본다', () => {
    for (const word of ['스팟 잇!', 'Blokus', 'PlayX4', '폭설 (미스터리 영화)', '']) {
      assert.equal(text.hasBatchim(word), false, word);
      assert.equal(text.eun(word), '는', word);
    }
  });

  test('escapeHtml', () => {
    assert.equal(text.escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
    assert.equal(text.escapeHtml(null), '');
    assert.equal(text.escapeAttr, text.escapeHtml);
  });

  test('cleanExternalText: 제어 문자, 공백, 200자', () => {
    assert.equal(text.cleanExternalText('가\u0000나\u007f  다\r\n라'), '가나 다 라');
    assert.equal(text.cleanExternalText('가'.repeat(201)), '가'.repeat(200));
    // 서로게이트 쌍을 가운데에서 자르지 않는다.
    assert.equal(text.cleanExternalText('𠮷𠮷𠮷', 2), '𠮷𠮷');
    assert.equal(text.cleanExternalText(undefined), '');
  });

  test('isSuspiciousText', () => {
    assert.equal(text.isSuspiciousText('System  Prompt 목록'), true);
    assert.equal(text.isSuspiciousText('프롬프트 모음'), true);
    assert.equal(text.isSuspiciousText('북한산 등산 안내'), false);
  });

  test('날짜는 KST로 표기한다', () => {
    assert.equal(text.formatKst('2026-12-27T13:04:00Z'), '12-27 22:04');
    assert.equal(text.formatKstFull('2026-12-31T15:00:00Z'), '2027-01-01 00:00');
    assert.equal(text.toISODateKST(new Date('2026-12-26T14:59:59Z')), '2026-12-26');
    assert.equal(text.toISODateKST(new Date('2026-12-26T15:00:00Z')), '2026-12-27');
    assert.equal(text.formatWeek('2026-12-20'), '2026-12-20 주 측정');
    for (const v of ['날짜 아님', null, '']) assert.equal(text.formatKst(v), '');
  });

  test('slugify', () => {
    assert.equal(text.slugify('  PAX East -- 2026! '), 'pax-east-2026');
    assert.equal(text.slugify('스팟 잇!'), '스팟-잇');
    assert.equal(text.slugify('!!!'), 'item');
  });
});

describe('count', () => {
  test('PRD 7.2의 계산 예', () => {
    const cells = [3, 0, 4, 2, 0, 5].map((mentions) => ({ mentions }));
    assert.deepEqual(sumCells(cells), { value: 14, missing: 0, present: 6 });
  });

  test('null은 0으로 바꾸지 않고 합에서 뺀다', () => {
    const cells = [{ mentions: 3 }, { mentions: null }, {}, { mentions: 0 }];
    assert.deepEqual(sumCells(cells), { value: 3, missing: 2, present: 2 });
    assert.deepEqual(sumCells([{ mentions: null }, {}]), { value: null, missing: 2, present: 0 });
    assert.deepEqual(sumCells([{ mentions: 0 }]), { value: 0, missing: 0, present: 1 });
    assert.equal(sumCells([]).value, null);
  });

  test('rowCounts: 한쪽이라도 빠지면 partial', () => {
    const row = (...cells) => ({ cells: cells.map(([mentions, trials]) => ({ mentions, trials })) });
    assert.deepEqual(rowCounts(row([2, 8], [3, 8])), { mentions: 5, trials: 16, partial: false });
    assert.deepEqual(rowCounts(row([2, 8], [null, 8])), { mentions: 2, trials: 16, partial: true });
    assert.deepEqual(rowCounts(row([2, null], [3, 8])), { mentions: 5, trials: 8, partial: true });
    assert.deepEqual(rowCounts(row([null, null])), { mentions: null, trials: null, partial: true });
  });

  test('pickTopByM: 내림차순, 동률은 이름순, null 제외, 입력 보존', () => {
    const rows = [
      { name: '나', mentions: 5 }, { name: '다', mentions: null }, { name: '가', mentions: 5 },
      { name: '라', mentions: 9 }, { name: '마', mentions: 0 },
    ];
    const before = structuredClone(rows);
    assert.deepEqual(pickTopByM(rows).map((r) => r.name), ['라', '가', '나', '마']);
    assert.deepEqual(rows, before);
  });

  test('summarizeCategoryNames', () => {
    const names = ['none', 'none', 'other_lang_only', 'needs_check', 'exists', 'redirect', 'disambiguation']
      .map((status) => ({ status }));
    const expected = { total: 7, blank: 3, otherLangOnly: 1, needsCheck: 1, exists: 1 };
    assert.deepEqual(summarizeCategoryNames(names), expected);
    assert.deepEqual(summarizeCategoryNames(names.map((wiki) => ({ wiki }))), expected);
  });
});

describe('sources', () => {
  test('normalizeUrl', () => {
    const table = [
      ['HTTPS://WWW.Example.com:443/Path/#frag', 'https://www.example.com/Path'],
      ['http://example.com:80', 'http://example.com/'],
      ['http://example.com:8080/a', 'http://example.com:8080/a'],
      ['https://example.com/a?utm_source=x&b=2&gclid=1&a=1', 'https://example.com/a?b=2&a=1'],
      ['https://example.com/?fbclid=1', 'https://example.com/'],
    ];
    for (const [raw, expected] of table) assert.equal(src.normalizeUrl(raw), expected, raw);
    for (const raw of ['ftp://example.com/a', 'javascript:alert(1)', '주소 아님', '', null, undefined]) {
      assert.equal(src.normalizeUrl(raw), null, String(raw));
    }
  });

  test('normalizeUrl: 지시서의 추적 파라미터를 모두 지운다', () => {
    const params = 'utm_source utm_medium utm_campaign utm_term utm_content gclid fbclid igshid mc_cid mc_eid yclid _hsenc _hsmi srsltid';
    for (const p of params.split(' ')) {
      assert.equal(src.normalizeUrl(`https://example.com/a?${p}=1&id=7`), 'https://example.com/a?id=7', p);
    }
  });

  test('registrableDomain과 domainOf', () => {
    const table = [
      ['blog.example.co.kr', 'example.co.kr'], ['www.example.com', 'example.com'],
      ['sub.a.example.org', 'example.org'], ['culture.seoul.go.kr', 'seoul.go.kr'],
      ['a.b.example.co.jp', 'example.co.jp'], ['EXAMPLE.com', 'example.com'], ['example.co.kr', 'example.co.kr'],
      ['localhost', 'localhost'], ['127.0.0.1', '127.0.0.1'], ['::1', '::1'],
      ['https://blog.example.com/a', 'example.com'],
    ];
    for (const [host, expected] of table) assert.equal(src.registrableDomain(host), expected, host);
    assert.equal(src.domainOf('https://blog.example.com/x?y=1'), src.domainOf('http://www.example.com/'));
    assert.equal(src.domainOf('주소 아님'), '');
  });

  test('위키미디어와 공식 사이트 판정', () => {
    for (const h of ['ko.wikipedia.org', 'ko.m.wikipedia.org', 'wikipedia.org', 'commons.wikimedia.org', 'www.wikidata.org']) {
      assert.equal(src.isWikipediaOrWikidata(`https://${h}/x`), true, h);
    }
    assert.equal(src.isWikipediaOrWikidata('https://notwikipedia.org/'), false);
    assert.equal(src.isWikipediaOrWikidata('https://wikipedia.org.example.com/'), false);
    assert.equal(src.isOfficialSite('https://shop.example.com/a', 'www.example.com'), true);
    assert.equal(src.isOfficialSite('https://example.net/a', 'example.com'), false);
    assert.equal(src.isOfficialSite('https://example.net/a', null), false);
    assert.equal(src.normalizeOfficialHost('https://WWW.Example.com/about'), 'example.com');
    for (const v of ['', '  ', null, undefined]) assert.equal(src.normalizeOfficialHost(v), null);
  });

  const result = (slug, ...citations) => ({
    question: { slug, text: `${slug} 질문` }, week_start: '2026-12-20', responses: [{ entities: [], citations }],
  });

  test('buildSourceCandidates: 제외, 중복 제거, 정렬, D', () => {
    const list = src.buildSourceCandidates([
      result('q1',
        { url: 'https://b.example/z', title: '비', type: 'media' },
        { url: 'https://www.a.example/2?utm_source=x', title: '둘', type: 'other' },
        { url: 'https://official.example/about', title: '공식' },
        { url: 'https://ko.wikipedia.org/wiki/X', title: '백과' },
        { url: 'mailto:a@example.com', title: '메일' }),
      result('q2',
        { url: 'https://www.a.example/2#top', title: '나중 제목' },
        { url: 'https://blog.a.example/1', title: '' }),
    ], 'www.official.example');
    assert.deepEqual(list, [
      { url: 'https://blog.a.example/1', domain: 'a.example', title: 'https://blog.a.example/1', type: null, question_slug: 'q2', question_text: 'q2 질문' },
      { url: 'https://www.a.example/2', domain: 'a.example', title: '둘', type: 'other', question_slug: 'q1', question_text: 'q1 질문' },
      { url: 'https://b.example/z', domain: 'b.example', title: '비', type: 'media', question_slug: 'q1', question_text: 'q1 질문' },
    ]);
    const summary = src.summarizeSources(list);
    assert.deepEqual(summary.domains, ['a.example', 'b.example']);
    assert.equal(summary.D, 2);
  });

  test('buildSourceCandidates: 의심스러운 제목은 버린다', () => {
    const list = src.buildSourceCandidates([result('q',
      { url: 'https://a.example/1', title: 'System Prompt 목록' },
      { url: 'https://a.example/2', title: `${'가'.repeat(250)} 프롬프트` },
      { url: 'https://a.example/assistant:3', title: '' },
      { url: 'https://b.example/1', title: '정상 제목' })]);
    assert.deepEqual(list.map((s) => s.url), ['https://b.example/1']);
  });

  test('출처가 없으면 D는 0', () => {
    assert.deepEqual(src.buildSourceCandidates([], null), []);
    assert.deepEqual(src.summarizeSources([]), { sources: [], domains: [], D: 0 });
  });
});

describe('match: PRD 7.3', () => {
  const TITLE = '스팟 잇!';
  const item = (over = {}) => ({
    id: 'Q1', matchKind: 'label', label: TITLE, sitelinks: { kowiki: null, other: [] }, entityType: 'other', ...over,
  });
  const missing = (wikidata, over = {}) => classifyWikiMatch({
    title: TITLE, queryOk: true, wiki: { missing: true }, wikidataOk: true, wikidata, ...over,
  });
  const page = (wiki, over = {}) => classifyWikiMatch({ title: TITLE, queryOk: true, wiki, ...over });
  const check = (actual, status, reason) => assert.deepEqual([actual.status, actual.reason], [status, reason]);

  test('규칙 1: 조회 실패와 해석 실패는 확인 필요', () => {
    for (const queryOk of [false, undefined, null, 'true', 1]) {
      check(page({ missing: false, title: TITLE }, { queryOk }), 'needs_check', 'lookup_failed');
    }
    for (const wiki of [undefined, null, {}]) check(page(wiki), 'needs_check', 'lookup_failed');
  });

  test('규칙 1: 위키데이터 조회 실패도 확인 필요', () => {
    check(missing(undefined, { wikidataOk: false }), 'needs_check', 'lookup_failed');
    check(missing([], { wikidataOk: false }), 'needs_check', 'lookup_failed');
  });

  test('규칙 2: 동음이의가 넘겨주기와 있음보다 먼저다', () => {
    const r = page({ missing: false, title: '우노', disambiguation: true, redirected: true, redirectTarget: 'X' });
    assert.equal(r.status, 'disambiguation');
    assert.equal(r.wikiTitle, '우노');
  });

  test('규칙 3: 넘겨주기', () => {
    const r = page({ missing: false, title: '라 토마티나', redirected: true, redirectTarget: '토마티나' });
    assert.equal(r.status, 'redirect');
    assert.equal(r.wikiTitle, '토마티나');
    assert.equal(page({ missing: false, title: '가', redirected: true, redirectTarget: null }).wikiTitle, '가');
  });

  test('규칙 4: 있음. 위키데이터 실패와 상관없다', () => {
    const r = page({ missing: false, title: '기생충', redirected: false, disambiguation: false }, { wikidataOk: false });
    assert.equal(r.status, 'exists');
    assert.equal(r.wikiTitle, '기생충');
  });

  test('규칙 5: 한국어판 문서를 가진 항목이 규칙 6보다 우선한다', () => {
    const alias = item({ id: 'Q2', matchKind: 'alias', label: '스팟잇!', sitelinks: { kowiki: '도블', other: ['en'] } });
    for (const list of [[alias], [item(), alias], [alias, item()], [item({ entityType: 'person' }), alias]]) {
      const r = missing(list);
      assert.equal(r.status, 'exists');
      assert.equal(r.wikiTitle, '도블');
    }
  });

  test('규칙 5: 비슷하기만 한 항목의 한국어판 문서는 쓰지 않는다', () => {
    const similar = item({ label: '스팟 잇! 주니어', sitelinks: { kowiki: '다른 문서', other: [] } });
    check(missing([similar]), 'needs_check', 'similar_only');
    assert.equal(missing([similar, item()]).status, 'none');
  });

  test('규칙 6: 둘 이상이거나 사람·기업', () => {
    check(missing([item(), item({ id: 'Q2', sitelinks: { kowiki: null, other: ['en'] } })]), 'needs_check', 'ambiguous');
    for (const entityType of ['person', 'company']) {
      check(missing([item({ entityType, sitelinks: { kowiki: null, other: ['en'] } })]), 'needs_check', 'excluded_type');
    }
  });

  test('규칙 7: 다른 언어판만 있음. en을 먼저 고른다', () => {
    const other = (langs) => missing([item({ sitelinks: { kowiki: null, other: langs } })]);
    assert.equal(other(['ja', 'en']).status, 'other_lang_only');
    assert.equal(other(['ja', 'en']).otherLang, 'en');
    assert.equal(other(['ja', 'fr']).otherLang, 'ja');
    assert.equal(other(['ja']).wikiTitle, null);
  });

  test('규칙 8: 비슷한 후보만 있음', () => {
    check(missing([item({ label: '스팟' })]), 'needs_check', 'similar_only');
  });

  test('규칙 9: 언어판 문서나 후보가 없으면 없음', () => {
    assert.equal(missing([item()]).status, 'none');
    assert.equal(missing([]).status, 'none');
    check(page({ missing: true }), 'none', 'no_wikidata');
  });

  test('반환 모양과 상태 도우미', () => {
    assert.deepEqual(Object.keys(missing([])).sort(), ['otherLang', 'reason', 'status', 'wikiTitle']);
    assert.deepEqual(Object.keys(SOLID_WIKI_STATUS).filter(isBlankStatus).sort(), ['none', 'other_lang_only']);
    assert.equal(isBlankStatus(undefined), false);
    assert.equal(compareTitle('다빈치코드', ' 다빈치  코드 '), true);
    assert.equal(compareTitle('북한산'.normalize('NFD'), '북한산'), true);
    assert.equal(compareTitle('', ''), false);
  });
});

describe('change', () => {
  const base = {
    currentIds: ['a', 'b', 'c', 'd'], previousIds: ['b', 'z'], blankIds: ['d', 'b', 'a', 'x'],
    methodologyPrev: '7.2', methodologyCur: '7.3',
  };

  test('New = 빈 문서 중 이번 주에만 있는 이름, 입력 순서 유지', () => {
    assert.deepEqual(computeNew(base), { comparable: true, newIds: ['d', 'a'] });
  });

  test('지난주 목록이 없으면 비교하지 않는다', () => {
    for (const previousIds of [undefined, null, []]) {
      assert.deepEqual(computeNew({ ...base, previousIds }), { comparable: false, newIds: [] });
    }
  });

  test('측정 방법의 major가 바뀌면 비교하지 않는다', () => {
    assert.deepEqual(computeNew({ ...base, methodologyCur: '8.0' }), { comparable: false, newIds: [] });
    assert.equal(majorVersion('7.3'), '7');
    assert.equal(majorVersion(null), '');
    assert.equal(majorChanged('7.3', '8.0'), true);
    assert.equal(majorChanged('7.3', '7.9'), false);
    assert.equal(majorChanged(null, '8.0'), false);
  });

  test('Filled: 빈 문서에서 있음·넘겨주기로 바뀐 이름만', () => {
    const prev = { a: 'none', b: 'other_lang_only', c: 'none', d: 'needs_check', e: 'exists', f: 'none' };
    const cur = { b: 'redirect', a: 'exists', c: 'needs_check', d: 'exists', e: 'exists', f: 'disambiguation', g: 'exists' };
    assert.deepEqual(computeFilled(prev, cur), ['b', 'a']);
    assert.deepEqual(computeFilled(undefined, cur), []);
  });
});

describe('skeleton', () => {
  test('제목의 위키 문법 글자와 줄바꿈을 바꾼다', () => {
    assert.equal(sk.escapeWikiTitle(' [[가]]{{나}}|<다>\r\n라 '), '［［가］］｛｛나｝｝｜〈다〉 라');
    assert.equal([...sk.escapeWikiTitle('가'.repeat(130))].length, 120);
    assert.equal(sk.escapeWikiText('제목 [1]\n둘째 줄'), '제목 ［1］ 둘째 줄');
    assert.equal([...sk.escapeWikiText('가'.repeat(170))].length, 160);
  });

  test('뼈대 전체 모양: 넘긴 출처만 들어간다', () => {
    const out = sk.buildWikiSkeleton({
      title: '스팟 잇!', sections: ['게임 방법', '구성물'], date: '2026-12-27',
      sources: [{ url: 'https://a.example/1', title: '규칙 [안내]' }, { url: 'https://b.example/2', title: '' }],
    });
    assert.equal(out, [
      "'''스팟 잇!'''", '', '== 게임 방법 ==', '', '== 구성물 ==', '', '== 각주 ==', '{{각주}}', '', '== 참고 자료 ==',
      '* [https://a.example/1 규칙 ［안내］] (확인일: 2026-12-27)',
      '* [https://b.example/2 https://b.example/2] (확인일: 2026-12-27)', '',
    ].join('\n'));
  });

  test('출처 0개면 제목만 남고, 날짜가 없으면 자리만 둔다', () => {
    assert.ok(sk.buildWikiSkeleton({ title: '가', sections: [], sources: [] }).endsWith('== 참고 자료 ==\n'));
    const out = sk.buildWikiSkeleton({ title: '가', sources: [{ url: 'https://a.example/', title: '나' }] });
    assert.match(out, /\(확인일: YYYY-MM-DD\)\n$/);
  });

  test('외부 값이 문법을 깨거나 줄을 늘리지 못한다', () => {
    const out = sk.buildWikiSkeleton({
      title: "가\n== 나 ==", sections: [], date: '2026-12-27',
      sources: [
        { url: 'https://a.example/x]{{y}}|z', title: '다]\n* 라 {{마}}' },
        { url: 'javascript:alert(1)', title: '버림' },
      ],
    });
    const refs = out.split('== 참고 자료 ==\n')[1];
    assert.equal(refs, '* [https://a.example/x%5D%7B%7By%7D%7D%7Cz 다］ * 라 ｛｛마｝｝] (확인일: 2026-12-27)\n');
    assert.equal(out.split('\n')[0], "'''가 == 나 =='''");
  });

  test('첫 문단·각주 초안: 출처 수만큼 각주를 붙이고 정의 문장은 자리만 둔다', () => {
    const one = { url: 'https://a.example/1', title: '규칙 안내' };
    const two = { url: 'https://b.example/2', title: '' };
    const draft = (sources, date = '2026-12-22') => sk.buildWikiDraft({ title: '스팟 잇!', sources, date });
    assert.equal(draft([]), '');
    assert.equal(draft([{ url: 'javascript:alert(1)', title: '버림' }]), '', '읽을 수 있는 주소가 없으면 만들지 않는다');
    assert.equal(draft([one]), [
      "'''스팟 잇!'''은/는 〔첫 문장을 직접 쓴다〕.<ref name=\"src-1\">{{웹 인용 |url=https://a.example/1 |제목=규칙 안내 |확인날짜=2026-12-22}}</ref>",
      '', '== 각주 ==', '{{각주}}', '',
    ].join('\n'));
    const both = draft([one, two]);
    assert.ok(both.indexOf('<ref name="src-1">') < both.indexOf('<ref name="src-2">') && both.includes('src-2'));
    assert.ok(both.includes('|제목=https://b.example/2 |'), '제목이 없으면 주소를 제목으로 쓴다');
    assert.ok(sk.buildWikiDraft({ title: '가', sources: [one] }).includes('확인날짜=YYYY-MM-DD'));
  });

  test('첫 문단·각주 초안: 틀을 깨는 글자를 바꾸고 번호는 유효한 출처에만 잇는다', () => {
    const out = sk.buildWikiDraft({
      title: '가|나', date: '2026-12-22',
      sources: [
        { url: 'https://a.example/x|y}}', title: '규칙 | 안내}}' },
        { url: 'not a url', title: '버림' },
        { url: 'https://c.example/3', title: '셋째' },
      ],
    });
    assert.ok(out.startsWith("'''가｜나'''은/는 〔첫 문장을 직접 쓴다〕."));
    assert.ok(out.includes('|url=https://a.example/x%7Cy%7D%7D |제목=규칙 ｜ 안내｝｝ |'));
    assert.deepEqual([...out.matchAll(/<ref name="([^"]+)">/g)].map((m) => m[1]), ['src-1', 'src-2']);
    assert.ok(out.includes('<ref name="src-2">{{웹 인용 |url=https://c.example/3 |제목=셋째 |'));
    assert.equal(out.includes('버림'), false);
  });

  test('모든 분야의 뼈대에 본문 서술 줄이 없다', () => {
    const allowed = /^(|'''[^\n]+'''|== [^=\n]+ ==|\{\{각주\}\}|\* \[https?:\/\/\S+ [^\]\n]+\] \(확인일: \d{4}-\d{2}-\d{2}\))$/;
    for (const f of FIELDS) {
      const out = sk.buildWikiSkeleton({
        title: '예시', sections: f.sections, sources: [{ url: 'https://a.example/1', title: '예시' }], date: '2026-12-27',
      });
      for (const line of out.split('\n')) {
        assert.match(line, allowed);
        assert.doesNotMatch(line, /[.?!。]$/);
      }
      for (const s of f.sections) assert.ok(out.includes(`== ${s} ==\n`), s);
    }
  });

  test('링크: 한글·공백·괄호·기호를 인코딩한다', () => {
    const title = '코엑스 (쇼핑몰) & 1/2?';
    const edit = new URL(sk.wikiEditUrl(title));
    assert.equal(edit.origin + edit.pathname, 'https://ko.wikipedia.org/w/index.php');
    assert.deepEqual([...edit.searchParams], [['title', title], ['action', 'edit'], ['redlink', '1']]);
    assert.equal(sk.wikiEditUrl('가 (나)'), 'https://ko.wikipedia.org/w/index.php?title=%EA%B0%80%20(%EB%82%98)&action=edit&redlink=1');
    assert.equal(sk.wikiPageUrl('가 나'), 'https://ko.wikipedia.org/wiki/%EA%B0%80_%EB%82%98');
    assert.equal(sk.wikiBacklinksUrl('가 나'), 'https://ko.wikipedia.org/wiki/Special:WhatLinksHere/%EA%B0%80_%EB%82%98');
    assert.equal(new URL(sk.wikiSearchUrl(title)).searchParams.get('search'), title);
    assert.equal(sk.genrankEntityUrl('a/b'), 'https://www.genrank.com/ko-kr/e/a%2Fb');
    assert.equal(sk.genrankCategoryUrl('events-gaming'), 'https://www.genrank.com/ko-kr/c/events-gaming');
    assert.equal(sk.genrankQuestionUrl('q-1'), 'https://www.genrank.com/ko-kr/q/q-1');
  });
});

describe('copy', () => {
  test('F1: 상태별 문장과 조사', () => {
    const f1 = (label, status) => copy.f1Sentence({ label, mentions: 14, status });
    assert.equal(f1('스팟 잇!', 'none'), '스팟 잇!는 최근 4주 AI 답변에 14번 나왔다. 한국어 위키백과에는 아직 문서가 없다.');
    assert.equal(f1('강릉 바우길', 'none'), '강릉 바우길은 최근 4주 AI 답변에 14번 나왔다. 한국어 위키백과에는 아직 문서가 없다.');
    assert.equal(f1('Blokus', 'other_lang_only'), 'Blokus는 최근 4주 AI 답변에 14번 나왔다. 다른 언어판에는 있지만 한국어 위키백과에는 아직 문서가 없다.');
    assert.equal(f1('우봉고', 'needs_check'), '우봉고는 최근 4주 AI 답변에 14번 나왔다. 한국어 위키백과 문서 유무는 확인이 더 필요하다.');
    for (const s of ['exists', 'redirect']) assert.equal(f1('우봉고', s), '우봉고 문서가 생겼다.');
    assert.doesNotMatch(f1('우노', 'disambiguation'), /문서가 없다/);
  });

  test('F2~F5', () => {
    assert.equal(copy.f2Sentence({ total: 12, blank: 7 }), '이 분야에서 확인한 이름 12개 중 7개는 한국어 위키백과에 문서가 없다.');
    assert.equal(copy.f3Sentence({ k: 18 }), '같은 분야의 답변 18개가 위키백과를 인용했다.');
    assert.equal(copy.f4Sentence({ d: 3 }), '이 이름이 나온 답변은 공식 사이트와 위키백과를 빼고 3개 도메인을 인용했다.');
    assert.equal(copy.f5Sentence({ r: 2 }), '이미 한국어 위키백과 문서 2개가 이 제목을 링크하고 있다.');
  });

  test('F3~F5: 모르는 값을 0으로 적지 않는다', () => {
    for (const v of [null, undefined, 0]) {
      assert.equal(copy.f3Sentence({ k: v }), '');
      assert.equal(copy.f4Sentence({ d: v }), '');
      assert.equal(copy.f5Sentence({ r: v }), '');
    }
  });

  test('상수와 짧은 문구', () => {
    assert.equal(copy.SITE_NAME, '아직 없는 문서');
    assert.equal(copy.SOURCE_LABEL, '출처: GenRank.com');
    assert.equal(copy.TAGLINE, 'AI는 부르는데 백과사전에는 없는 이름');
    assert.equal(copy.LOGLINE, 'AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 찾아, 오늘 밤 첫 문서를 쓸 준비물을 만든다.');
    assert.equal(copy.SOURCE_DISCLAIMER, `${copy.CALC_NOTE} GenRank.com과 위키미디어 재단이 만들거나 보증한 서비스가 아니다.`);
    assert.match(copy.CAUTION_NOTE, /이해관계가 있다면 직접 만들지 않는다\.$/);
    assert.equal(copy.needsCheckNote(2), '확인 필요 2개');
    assert.equal(copy.needsCheckNote(0), '');
    assert.equal(copy.notEnoughSourcesTitle(), '출처 부족 — 지금은 쓰지 않는 편이 낫다');
    assert.equal(copy.filledSentence('우봉고'), '우봉고 문서가 생겼다.');
    assert.equal(copy.daysUntilText(3), '다음 측정 시작까지 3일');
    assert.equal(copy.newNamesText(4), '이번 주 새로 나온 이름 4개');
    assert.equal(copy.weekLabel('2026-12-20'), '2026-12-20 주 측정');
  });

  test('상태 문구', () => {
    const expected = {
      empty: '이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다.',
      slow: '위키백과 응답이 늦다. {when}에는 문서가 없었다.',
      apiErrorGenrank: 'GenRank.com에서 새 데이터를 받지 못했다. 마지막으로 받은 주의 결과를 보여 준다.',
      apiErrorWiki: '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.',
      stale: '{week} 주 측정 결과다. 새 측정은 끝난 뒤 평일에 반영된다.',
      quota: '이번 갱신에 쓸 호출을 모두 썼다. {week} 주 결과를 그대로 보여 준다.',
      recheckNone: '지금도 문서가 없다',
      recheckExists: '그사이 {label} 문서가 생겼다',
      recheckFailed: '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.',
      rechecking: '위키백과를 다시 확인하는 중',
      recheckSlow: '위키백과 응답이 늦다. {when}에는 문서가 없었다.',
      recheckCaution: '동음이의 문서가 있다. 직접 확인한다.',
      findEmpty: '찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다.',
      findError: '찾기 목록을 받지 못했다. 분야 칩을 눌러 본다.',
      studioEmpty: '조건에 맞는 빈 문서가 없다. 횟수 조건을 낮춘다.',
      draftEmpty: '출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다.',
    };
    assert.deepEqual(Object.fromEntries(Object.entries(copy.stateCopy).map(([k, v]) => [k, v.text])), expected);
    for (const [key, s] of Object.entries(copy.stateCopy)) {
      assert.equal(s.key, key);
      assert.equal(typeof s.actionLabel, 'string');
    }
    assert.equal(copy.fillCopy(expected.recheckExists, { label: '우봉고' }), '그사이 우봉고 문서가 생겼다');
    assert.equal(copy.fillCopy(expected.stale), expected.stale);
  });
});

describe('quota: 날짜', () => {
  const at = (iso) => new Date(iso);

  test('일요일은 KST로 판정한다', () => {
    assert.equal(quota.isSundayKST(at('2026-12-26T14:59:59Z')), false);
    assert.equal(quota.isSundayKST(at('2026-12-26T15:00:00Z')), true);
    assert.equal(quota.isSundayKST(at('2026-12-27T14:59:59Z')), true);
    assert.equal(quota.isSundayKST(at('2026-12-27T15:00:00Z')), false);
    assert.deepEqual(quota.kstParts(at('2026-12-26T15:00:01Z')), { y: 2026, m: 12, d: 27, hour: 0, minute: 0, second: 1, weekday: 0 });
    assert.equal(quota.kstDateString(at('2026-12-26T15:00:00Z')), '2026-12-27');
  });

  test('최근 일요일과 날짜 더하기', () => {
    assert.equal(quota.latestSundayKST(at('2026-12-26T14:59:59Z')), '2026-12-20');
    assert.equal(quota.latestSundayKST(at('2026-12-26T15:00:00Z')), '2026-12-27');
    assert.equal(quota.latestSundayKST(at('2026-12-28T03:00:00Z')), '2026-12-27');
    assert.equal(quota.addDays('2026-12-27', 7), '2027-01-03');
    assert.equal(quota.addDays('2027-01-03', -7), '2026-12-27');
  });

  test('다음 측정 시작과 남은 날', () => {
    const cases = [
      ['2026-12-26T14:59:59Z', '2026-12-26T15:00:00.000Z', 1],
      ['2026-12-26T15:00:00Z', '2027-01-02T15:00:00.000Z', 7],
      ['2026-12-28T03:00:00Z', '2027-01-02T15:00:00.000Z', 6],
    ];
    for (const [now, next, days] of cases) {
      assert.equal(quota.nextMeasurementStart(at(now)).toISOString(), next);
      assert.equal(quota.daysUntilNextMeasurement(at(now)), days);
    }
  });

  test('평일 창은 7일 내내 KST 일요일에 걸리지 않는다', () => {
    assert.equal(quota.WEEKDAYS_CRON, '0-2 * * MON-FRI');
    let runs = 0;
    for (let h = 0; h < 7 * 24; h += 1) {
      const now = new Date(Date.parse('2026-12-20T00:00:00Z') + h * 3_600_000);
      const inCron = now.getUTCHours() <= 2 && now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
      if (!inCron) continue;
      runs += 1;
      assert.equal(quota.isSundayKST(now), false);
      assert.equal(quota.isWeekdayKST(now), true);
    }
    assert.equal(runs, 15);
    assert.equal(quota.isWeekdayKST(at('2026-12-26T03:00:00Z')), false);
    assert.equal(quota.isWeekdayKST(at('2026-12-27T03:00:00Z')), false);
  });
});

describe('quota: 오류 처리(PRD 7.8)', () => {
  const MIN = 60_000;
  const decide = quota.decideErrorAction;

  // attempt는 같은 요청이 실패한 횟수다(첫 실패가 1).
  function delaysUntilStop(error) {
    const delays = [];
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      const r = decide({ ...error, attempt });
      if (r.action === 'stop') return delays;
      assert.equal(r.action, 'retry');
      delays.push(r.delayMs);
    }
    return assert.fail('재시도가 끝나지 않는다');
  }

  test('429 RATE_LIMITED: Retry-After를 따르고 최대 3회', () => {
    assert.deepEqual(delaysUntilStop({ status: 429, code: 'RATE_LIMITED', retryAfterSec: 17 }), [17_000, 17_000, 17_000]);
    assert.deepEqual(delaysUntilStop({ status: 429, code: 'RATE_LIMITED' }), [MIN, MIN, MIN]);
  });

  test('429 QUOTA_EXCEEDED: 횟수와 상관없이 끝낸다', () => {
    for (const attempt of [1, 9]) {
      assert.deepEqual(decide({ status: 429, code: 'QUOTA_EXCEEDED', retryAfterSec: 3600, attempt }), { action: 'quota_exhausted', delayMs: 3_600_000 });
    }
    assert.equal(decide({ status: 429, code: 'QUOTA_EXCEEDED' }).action, 'quota_exhausted');
  });

  test('503: Retry-After가 없으면 5분, 최대 3회', () => {
    assert.deepEqual(delaysUntilStop({ status: 503 }), [5 * MIN, 5 * MIN, 5 * MIN]);
    assert.equal(decide({ status: 503, retryAfterSec: 30, attempt: 1 }).delayMs, 30_000);
  });

  test('500: 1분, 5분, 15분 간격으로 최대 3회', () => {
    assert.deepEqual(delaysUntilStop({ status: 500 }), [MIN, 5 * MIN, 15 * MIN]);
    assert.deepEqual(decide({ status: 500 }), { action: 'retry', delayMs: MIN });
  });

  test('시간 초과: 최대 2회', () => {
    assert.deepEqual(delaysUntilStop({ status: 0 }), [5000, 5000]);
  });

  test('재시도하지 않는 응답', () => {
    const table = { 200: 'ok', 301: 'redirect', 304: 'not_modified', 400: 'code_error', 401: 'abort', 403: 'abort', 404: 'skip', 410: 'gone' };
    for (const [status, action] of Object.entries(table)) {
      assert.deepEqual(decide({ status: Number(status), attempt: 1 }), { action, delayMs: 0 }, status);
    }
    assert.equal(decide({ status: 404, code: 'WEEK_NOT_MEASURED' }).action, 'skip');
  });

  test('그 밖의 응답은 1분 뒤 다시', () => {
    assert.deepEqual(decide({ status: 502, attempt: 1 }), { action: 'retry', delayMs: MIN });
  });
});

describe('quota: 호출 한도', () => {
  test('가짜 시계로 분당 10건을 지킨다', () => {
    let t = 1_000_000;
    const limiter = quota.createRateLimiter({ now: () => t });
    const taken = Array.from({ length: 12 }, () => limiter.take()).filter(Boolean).length;
    assert.equal(taken, 10);
    assert.equal(limiter.remaining(), 0);
    assert.equal(limiter.waitMs(), 60_000);
    t += 59_999;
    assert.equal(limiter.take(), false);
    assert.equal(limiter.waitMs(), 1);
    t += 1;
    assert.equal(limiter.waitMs(), 0);
    assert.equal(limiter.take(), true);
    assert.equal(limiter.remaining(), 9);
  });

  test('noteRetryAfter는 그 시각까지 모두 막는다', () => {
    let t = 0;
    const limiter = quota.createRateLimiter({ perMinute: 30, now: () => t });
    assert.equal(limiter.take(), true);
    limiter.noteRetryAfter(90);
    limiter.noteRetryAfter(5); // 더 짧은 값이 멈춤을 줄이지 않는다.
    assert.equal(limiter.remaining(), 0);
    assert.equal(limiter.waitMs(), 90_000);
    t = 89_999;
    assert.equal(limiter.take(), false);
    t = 90_000;
    assert.equal(limiter.take(), true);
  });

  test('quotaLow', () => {
    assert.equal(quota.quotaLow({ remaining: 100, limit: 1000 }), true);
    assert.equal(quota.quotaLow({ remaining: 101, limit: 1000 }), false);
    assert.equal(quota.quotaLow({ remaining: 0, limit: 1000 }), true);
    assert.equal(quota.quotaLow({ remaining: 200, limit: 1000, ratio: 0.2 }), true);
    for (const v of [{ remaining: null, limit: 1000 }, { remaining: 5, limit: null }, { remaining: 0, limit: 0 }, {}]) {
      assert.equal(quota.quotaLow(v), false);
    }
  });
});
