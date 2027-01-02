// 서버에서 HTML 문자열을 만든다. 외부 요청은 없다(render는 순수 함수).
import { FIELDS, FIELD_BY_KEY, DEFAULT_FIELD_KEY } from '../../config/fields.mjs';
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { escapeHtml, formatKst, formatKstFull, formatWeek, toISODateKST, eun } from '../core/text.mjs';
import { isBlankStatus } from '../core/match.mjs';
import { summarizeCategoryNames } from '../core/count.mjs';
import { latestSundayKST, daysUntilNextMeasurement, nextMeasurementStart } from '../core/quota.mjs';
import {
  f1Sentence, f2Sentence, needsCheckNote, f3Sentence, f4Sentence, f5Sentence,
  notEnoughSourcesTitle, daysUntilText, newNamesText, filledSentence, stateCopy, fillCopy,
  blankAxisTerms, contrastSentence, zeroArticleSentence, peerSentence, gapSentence, flowSteps,
  hasParadox, paradoxLabel, paradoxQuote,
  PERSONAS, WORKFLOW_NOTE, SITE_NAME, TAGLINE, LOGLINE, SOURCE_DISCLAIMER, CALC_NOTE, CAUTION_NOTE,
} from '../core/copy.mjs';
import {
  buildWikiSkeleton, wikiEditUrl, wikiPageUrl, wikiBacklinksUrl, wikiSearchUrl,
  genrankEntityUrl, genrankCategoryUrl, genrankQuestionUrl, GENRANK_HOME_URL,
} from '../core/skeleton.mjs';
import {
  documentedPeers, fieldLedger, pickEvidenceSources, questionsForField, snapshotLedger,
  sourceDomainCount, sourceHostCounts, sourceTypeCounts,
} from '../core/evidence.mjs';
import { buildFacts, computeInsights, shareQuote } from '../core/insights.mjs';
import {
  cardHref, categoryByKey, fieldHref, findNameBySlug, findQuestion, nameHref, namesForField, questionHref, selectFirstScreenName,
} from '../core/pages.mjs';
import { studioItems, studioTotal } from '../core/studio.mjs';
import { INSIGHTS_HEADING, pageMeta } from './meta.mjs';

export { categoryByKey, findNameBySlug, findQuestion, namesForField, selectFirstScreenName, studioItems };

const esc = (s) => escapeHtml(s == null ? '' : String(s));
const attr = esc;
const isHttp = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
const safeHref = (u) => (isHttp(u) ? u : '#');
// text는 이미 이스케이프된 HTML로 받는다.
const extLink = (url, text, cls = '') => (
  `<a${cls ? ` class="${cls}"` : ''} href="${attr(safeHref(url))}" target="_blank" rel="noopener noreferrer">${text}</a>`
);

export function defaultSiteUrl() {
  return (process.env.PUBLIC_SITE_URL || 'http://localhost:8787').replace(/\/+$/, '');
}

const FEED_LINK = '<a href="/feed.xml">주간 빈칸 피드(RSS)</a>';
const GENRANK_VIEW = 'GenRank.com에서 보기';
const nameSourceLink = (slug) => extLink(genrankEntityUrl(slug), GENRANK_VIEW);
const fieldSourceLink = (key) => extLink(genrankCategoryUrl(key), GENRANK_VIEW);

const safeJson = (obj) => JSON.stringify(obj)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

const chars = (s) => [...String(s == null ? '' : s)];
const isLongName = (label) => chars(label).length >= 13;
const isDocumented = (status) => status === 'exists' || status === 'redirect';
// 문서가 없고, 읽어 볼 출처가 서로 다른 도메인에 있어 준비지를 열 수 있는 이름
const canPrepare = (name) => isBlankStatus(name.wiki?.status)
  && sourceDomainCount(name) >= THRESHOLDS.MIN_SOURCE_DOMAINS
  && name.sources_checked !== false;

// 출처를 아직 확인하지 않은 이름은 0곳으로 적지 않는다.
const domainCountText = (name) => (
  name.sources_checked === false && !(name.sources || []).length
    ? '인용 도메인 확인 전'
    : `인용 도메인 ${sourceDomainCount(name)}곳`
);

const hasQuestionPage = (snapshot, slug) => (snapshot.questions?.[slug]?.blank_slugs || []).length > 0;

// rows는 [라벨, 값 HTML] 쌍이다. 값이 비면 그 행을 뺀다.
const renderLedger = (rows, { cls = 'ledger', label = '' } = {}) => (
  `<dl class="${cls}"${label ? ` aria-label="${attr(label)}"` : ''}>${rows
    .filter(([, value]) => value)
    .map(([term, value]) => `<div class="ledger-row"><dt>${esc(term)}</dt><dd>${value}</dd></div>`)
    .join('')}</dl>`
);

const newNamesOf = (snapshot) => (snapshot.new_name_ids || []).map((id) => snapshot.names[id]).filter(Boolean);

export function isFilledName(name) {
  const st = name?.wiki?.status;
  return Boolean(name?.wiki?.first_blank_at) && (st === 'exists' || st === 'redirect');
}

export function pageState(snapshot, now = new Date()) {
  const edition = snapshot.edition || {};
  const week = edition.week_start;
  const fixture = snapshot.mode === 'fixture' || snapshot.fixture === true;
  const latestSunday = latestSundayKST(now);
  const stale = Boolean(week && week < latestSunday) || Boolean(edition.stale_at);
  const refreshStatus = snapshot.meta?.genrank_refresh?.status || '';
  const genrankError = refreshStatus === 'error' || refreshStatus === 'failed';
  const quotaExhausted = refreshStatus === 'quota_exhausted';
  const nextDays = daysUntilNextMeasurement(now);
  return { fixture, stale, genrankError, quotaExhausted, nextDays, week, latestSunday, refreshStatus };
}

function renderBanners(snapshot, state) {
  const out = [];
  const week = state.week;
  if (state.fixture) {
    out.push(
      `<div class="banner banner-fixture" data-banner="fixture" role="status">가상의 예시 데이터 · <code>GENRANK_API_KEY</code>를 설정하면 실제 GenRank.com 응답으로 바뀝니다. <a href="/status">상태</a></div>`,
    );
  } else if (state.stale) {
    out.push(
      `<div class="banner banner-stale" data-banner="stale" role="status">${esc(fillCopy(stateCopy.stale.text, { week }))} <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com에서 최신 상태 보기</a></div>`,
    );
  }
  if (state.genrankError) {
    out.push(`<div class="banner banner-stale" data-banner="error" role="status">${esc(stateCopy.apiErrorGenrank.text)}</div>`);
  }
  if (state.quotaExhausted) {
    out.push(
      `<div class="banner banner-stale" data-banner="quota" role="status">${esc(fillCopy(stateCopy.quota.text, { week }))}</div>`,
    );
  }
  return out;
}

function renderFooter(env = process.env) {
  const repo = isHttp(env.PUBLIC_REPO_URL) ? env.PUBLIC_REPO_URL : '';
  const repoLink = repo
    ? ` · <a href="${attr(repo)}" target="_blank" rel="noopener noreferrer">코드 보기</a>`
    : '';
  return `<footer class="foot"><div class="foot-in">
<p class="source"><a href="https://www.genrank.com" target="_blank" rel="noopener noreferrer">출처: GenRank.com</a></p>
<p class="disclaimer">${esc(SOURCE_DISCLAIMER)}</p>
<nav class="foot-nav" aria-label="안내"><a href="/insights">이번 주 3가지 발견</a> · <a href="/studio">빈칸 스튜디오</a> · <a href="/f">분야 12개</a> · <a href="/about">이 서비스에 대하여</a> · <a href="/status">상태</a> · ${FEED_LINK}${repoLink}</nav>
</div></footer>`;
}

// 기다림·빈 결과·실패 문구를 브라우저 스크립트(app.js의 ST)에 넘긴다. 문구의 원본은 core/copy.mjs 하나다.
const STATE_DATA = {
  rechecking: stateCopy.rechecking.text,
  recheckSlow: stateCopy.recheckSlow.text,
  recheckCaution: stateCopy.recheckCaution.text,
  recheckOk: stateCopy.recheckNone.text,
  recheckFailed: stateCopy.recheckFailed.text,
  recheckExists: stateCopy.recheckExists.text,
  findEmpty: stateCopy.findEmpty.text,
  findError: stateCopy.findError.text,
  studioEmpty: stateCopy.studioEmpty.text,
  draftEmpty: stateCopy.draftEmpty.text,
  slow: stateCopy.slow.text,
  empty: stateCopy.empty.text,
};

// 주소가 있는 화면은 pageMeta()가 만든 meta를 넘긴다. 404·500은 낱개 값을 그대로 넘긴다.
export function renderLayout({
  meta = null, snapshot, now = new Date(), siteUrl = defaultSiteUrl(), activeField = null, body,
  bodyClass = '', banners = [], ...single
}) {
  const {
    title, description, canonical, ogImage, ogImageAlt, ogTitle, ogType = 'website', jsonLd,
  } = meta || single;
  const state = pageState(snapshot, now);
  const week = snapshot.edition?.week_start || '';
  const allBanners = [...renderBanners(snapshot, state), ...banners];
  const ld = jsonLd ? `<script type="application/ld+json">${safeJson(jsonLd)}</script>` : '';
  const image = ogImage || `${siteUrl}/og/f/${encodeURIComponent(activeField || DEFAULT_FIELD_KEY)}.svg?v=${week}`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${attr(description)}">
<link rel="canonical" href="${attr(canonical)}">
<meta property="og:title" content="${attr(ogTitle || title)}">
<meta property="og:description" content="${attr(description)}">
<meta property="og:image" content="${attr(image)}">
${ogImageAlt ? `<meta property="og:image:alt" content="${attr(ogImageAlt)}">\n` : ''}<meta property="og:url" content="${attr(canonical)}">
<meta property="og:type" content="${attr(ogType)}">
<meta property="og:site_name" content="${esc(SITE_NAME)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(ogTitle || title)}">
<meta name="twitter:description" content="${attr(description)}">
<meta name="twitter:image" content="${attr(image)}">
<link rel="alternate" type="application/rss+xml" title="아직 없는 문서 — 주간 빈칸" href="/feed.xml">
<link rel="stylesheet" href="/static/styles.css?v=${esc(week)}">
${ld}
<script id="state-data" type="application/json">${safeJson(STATE_DATA)}</script>
<script src="/static/app.js?v=${esc(week)}" defer></script>
</head>
<body class="${attr(bodyClass)}">
<a class="skip" href="#main">본문으로</a>
${allBanners.join('\n')}
<header class="topbar"><div class="topbar-in"><a class="brand" href="/">${esc(SITE_NAME)}</a><div id="prep-nav" class="prep-nav" hidden><button type="button" id="prep-toggle" class="prep-toggle" aria-expanded="false" aria-controls="prep-panel">준비 중 <span id="prep-count">0</span></button><div id="prep-panel" class="prep-panel" hidden></div></div></div></header>
<main id="main" class="wrap">${body}</main>
${renderFooter()}
</body>
</html>`;
}

function renderChips(activeKey = null, { home = false } = {}) {
  const fields = home ? FIELDS.slice(0, 3) : FIELDS;
  const chips = fields.map((f) => `<a class="chip" href="${fieldHref(f.key)}"${f.key === activeKey ? ' aria-current="page"' : ''}>${esc(f.name)}</a>`).join('');
  const all = home
    ? `<a class="chip chip-all" href="/f">분야 12개 모두</a>`
    : `<a class="chip chip-all" href="/f">분야 전체</a>`;
  return `<nav class="chips" aria-label="분야">${chips}${all}</nav>`;
}

function wikiStatusLine(name) {
  const wiki = name.wiki || {};
  const st = wiki.status;
  const label = name.label;
  const checked = wiki.checked_at ? `${formatKst(wiki.checked_at)} 대조` : '대조 시각 없음';
  const hand = wiki.checked_by_hand ? '직접 대조' : '자동 대조';
  let text = '한국어 위키백과 문서 유무 확인 필요';
  let href = wikiSearchUrl(label);
  if (st === 'none') { text = '한국어 위키백과 문서 없음'; href = wikiPageUrl(label); }
  else if (st === 'other_lang_only') { text = `다른 언어판(${wiki.other_lang || '다른 언어'})에만 문서 있음`; href = wikiPageUrl(label); }
  else if (st === 'exists' || st === 'redirect') { text = '한국어 위키백과 문서 있음'; href = wikiPageUrl(wiki.wiki_title || label); }
  else if (st === 'disambiguation') { text = '동음이의 문서 있음'; href = wikiPageUrl(wiki.wiki_title || label); }
  return `${esc(text)} · ${esc(checked)} · ${esc(hand)} · <a href="${attr(href)}" target="_blank" rel="noopener noreferrer">직접 확인</a>`;
}

function renderNameLedger({ name, fieldKey, week }) {
  const sources = name.sources || [];
  const questions = name.questions || [];
  let cited = '';
  if (sources.length) cited = `${sourceDomainCount(name)}개 도메인 · ${sources.length}개 페이지`;
  else if (name.sources_checked === false) cited = '출처 후보 확인 전';
  else if (isBlankStatus(name.wiki?.status)) cited = '인용 페이지 없음';

  const originals = [
    extLink(genrankEntityUrl(name.slug), 'GenRank.com에서 보기'),
    extLink(genrankCategoryUrl(fieldKey), '분야 원문 보기'),
  ];
  if (questions.length) originals.push(extLink(genrankQuestionUrl(questions[0].slug), '질문 원문 보기'));

  return renderLedger([
    ['최근 4주 AI 답변', name.mentions_4w == null
      ? ''
      : `<strong>${esc(name.mentions_4w)}번</strong>${name.partial_surface ? ' · 일부 표면 값 없음' : ''}`],
    ['이 답변이 인용한 곳', cited],
    ['이 이름이 나온 질문', questions.length ? `${questions.length}개` : ''],
    ['한국어 위키백과', wikiStatusLine(name)],
    ['측정 주', `${esc(week)} 주 측정`],
    ['GenRank.com 원문', originals.join(' · ')],
  ], { label: '근거' });
}

// 이름 위에 놓는 한 줄: 많이 불렸고 × 여러 곳이 인용됐고 × 문서가 없다.
function renderBlankAxis(name) {
  const terms = blankAxisTerms({
    mentions: name.mentions_4w, domains: sourceDomainCount(name), status: name.wiki?.status,
  });
  if (terms.length < 2) return '';
  return `<p class="blank-axis">${terms
    .map((t) => `<span class="axis-term${t.blank ? ' axis-blank' : ''}">${esc(t.label)} <b>${esc(t.value)}</b></span>`)
    .join(' <span class="axis-x">×</span> ')}</p>`;
}

const TALLY_MAX = 100;

// 이름 위의 맞대조표: 눈금은 AI 답변 한 번에 하나씩 긋고, 위키백과 쪽은 빈 줄로 둔다.
function renderParadox(mentions, cls = '') {
  const ticks = '<span class="tick"></span>'.repeat(Math.min(mentions, TALLY_MAX));
  const more = mentions > TALLY_MAX ? '<span class="tally-more">+</span>' : '';
  return `<div class="paradox${cls ? ` ${cls}` : ''}" role="group" aria-label="${attr(paradoxLabel(mentions))}">
<div class="paradox-side paradox-ai">
<p class="paradox-k">AI 답변 · 최근 4주</p>
<p class="paradox-n"><b>${esc(mentions)}</b><span class="paradox-u">번</span></p>
<p class="tally" aria-hidden="true">${ticks}${more}</p>
</div>
<span class="paradox-rule" aria-hidden="true"></span>
<div class="paradox-side paradox-wiki">
<p class="paradox-k">한국어 위키백과</p>
<p class="paradox-n paradox-n-zero"><b>0</b><span class="paradox-u">줄</span></p>
<p class="tally-blank" aria-hidden="true"></p>
</div>
</div>`;
}

function renderSheetShare(name, week) {
  const quote = paradoxQuote(name, week);
  const copy = quote
    ? `<button type="button" class="link-button" data-copy-quote data-quote="${attr(quote)}">한 줄 공유 문장 복사</button>
<span class="share-dot" aria-hidden="true">·</span>
`
    : '';
  return `<p class="sheet-share">
${copy}<a href="${attr(cardHref(name.slug))}" download="${attr(`${name.label}-빈칸카드.svg`)}">빈칸 카드 내려받기 · 1080×1350 SVG</a>
</p>`;
}

function renderBlankFact({ snapshot, name, fieldKey, week }) {
  if (!isBlankStatus(name.wiki?.status)) return '';
  const contrast = contrastSentence({
    mentions: name.mentions_4w, week, pages: (name.sources || []).length, domains: sourceDomainCount(name),
  });
  if (!contrast) return '';
  const peer = peerSentence({ field: FIELD_BY_KEY[fieldKey].name, ...documentedPeers(snapshot, fieldKey, name) });
  return `<p class="blank-fact">${esc(contrast)} <strong>${esc(zeroArticleSentence())}</strong>${peer ? ` ${esc(peer)}` : ''}</p>`;
}

function renderFlow(name, fieldKey) {
  const { sections } = FIELD_BY_KEY[name.category_key] || FIELD_BY_KEY[fieldKey];
  const steps = flowSteps({
    checkedAt: name.wiki.checked_at ? formatKst(name.wiki.checked_at) : '',
    pages: (name.sources || []).length,
    sections: sections.length,
  });
  return `<ol class="flow" aria-label="문서 준비 세 단계">${steps.map((s, i) => (
    `<li class="flow-step"><span class="flow-num" aria-hidden="true">${i + 1}</span><span class="flow-body"><b>${esc(s.title)}</b> <span>${esc(s.detail)}</span></span></li>`
  )).join('')}</ol>`;
}

// 빈칸 카드에 적는 사실. 모르는 값은 0으로 적지 않고 항목째 뺀다.
const blankCardFacts = (name) => [
  name.mentions_4w >= 1 && `AI 답변 ${name.mentions_4w}번`,
  sourceDomainCount(name) >= 1 && `인용 도메인 ${sourceDomainCount(name)}곳`,
  '한국어 위키백과 문서 없음',
].filter(Boolean);

function renderBlankCardFigure(name) {
  const href = attr(cardHref(name.slug));
  return `<figure class="blank-card">
<img src="${href}" width="1080" height="1350" alt="${attr(`${name.label} 빈칸 카드 — ${blankCardFacts(name).join(' · ')}`)}" loading="lazy">
<figcaption>빈칸 카드(1080×1350 SVG) · 위키프로젝트·SNS에 붙일 때 <a href="${href}" download="${attr(`${name.label}-빈칸카드.svg`)}">내려받기</a></figcaption>
</figure>`;
}

function renderSheetMain({ snapshot, name, fieldKey, now, siteUrl, autoChecked = false, selfPage = false }) {
  const week = snapshot.edition.week_start;
  const status = name.wiki?.status;
  const blank = isBlankStatus(status);
  const filled = isFilledName(name);
  const canPrep = canPrepare(name);
  const label = name.label;
  const longCls = isLongName(label) ? ' name--long' : '';

  let conclusion;
  let cursor = '';
  if (filled) {
    conclusion = `${esc(filledSentence(label))} <a href="${attr(wikiPageUrl(name.wiki.wiki_title || label))}" target="_blank" rel="noopener noreferrer">위키백과에서 보기</a>`;
  } else if (status === 'exists' || status === 'redirect') {
    conclusion = `${esc(label)}${esc(eun(label))} 이미 한국어 위키백과에 문서가 있다. <a href="${attr(wikiPageUrl(name.wiki.wiki_title || label))}" target="_blank" rel="noopener noreferrer">위키백과에서 보기</a>`;
  } else {
    conclusion = esc(f1Sentence({ label, mentions: name.mentions_4w, status, otherLang: name.wiki?.other_lang }));
    if (blank) cursor = '<span class="cursor" aria-hidden="true"></span>';
  }

  let actions;
  let extra = '';
  let flow = '';
  if (canPrep) {
    if (!selfPage) flow = renderFlow(name, fieldKey);
    // 문서 준비지 안에서는 자기 자신으로 가는 버튼을 빼고, 다음 이름만 보여 준다.
    actions = selfPage
      ? `<a class="secondary" href="${fieldHref(fieldKey)}?after=${encodeURIComponent(name.slug)}">다른 이름 보기</a>`
      : `<a class="primary" href="${nameHref(name.slug)}">이 문서 준비하기</a><a class="secondary" href="${fieldHref(fieldKey)}?after=${encodeURIComponent(name.slug)}">다른 이름 보기</a>`;
  } else if (blank) {
    extra = `<p class="state state-caution">${esc(notEnoughSourcesTitle())}</p>`;
    actions = `<a class="primary" href="${fieldHref(fieldKey)}?after=${encodeURIComponent(name.slug)}">출처가 있는 다음 이름 보기</a><a class="secondary" href="${fieldHref(fieldKey)}">분야의 다른 이름 보기</a>`;
  } else if (status === 'needs_check') {
    extra = '<p class="state state-caution">문서 유무를 확정하지 못해 준비지를 열지 않는다.</p>';
    actions = `<a class="secondary" href="${attr(wikiSearchUrl(label))}" target="_blank" rel="noopener noreferrer">위키백과에서 직접 확인</a><a class="secondary" href="${fieldHref(fieldKey)}?after=${encodeURIComponent(name.slug)}">다른 이름 보기</a>`;
  } else {
    actions = `<a class="secondary" href="${fieldHref(fieldKey)}">분야의 다른 이름 보기</a>`;
  }

  const auto = autoChecked
    ? '<p class="ev ev-small">첫 화면 후보는 사람이 직접 대조하지 않았다 — 자동 대조만 거친 이름이다. 쓰기 전에 위키백과에서 직접 확인한다.</p>'
    : '';

  return `<article class="sheet" aria-labelledby="sheet-name">
${renderBlankAxis(name)}
${hasParadox(name) ? renderParadox(name.mentions_4w) : ''}
<h1 id="sheet-name" class="name${longCls}">${esc(label)}${cursor}</h1>
<p class="conclusion">${conclusion}</p>
${extra}
<div class="actions">${actions}</div>
${canPrep ? renderSheetShare(name, week) : ''}
${flow}
<div class="evidence">
${renderBlankFact({ snapshot, name, fieldKey, week })}
${renderNameLedger({ name, fieldKey, week })}
${auto}
</div>
${selfPage && canPrep ? renderBlankCardFigure(name) : ''}
</article>`;
}

function renderSideSources({ snapshot, name, fieldKey, week }) {
  const sources = name.sources || [];
  let content = '<p class="hint">이 이름이 나온 답변의 인용 페이지가 아직 없다.</p>';
  if (sources.length) {
    const domains = sourceHostCounts(sources)
      .map((d) => `<span class="domain-chip">${esc(d.domain)} <b>${d.count}</b></span>`).join(' ');
    const items = pickEvidenceSources(name).map((s) => {
      const question = hasQuestionPage(snapshot, s.question_slug)
        ? ` <a class="src-q" href="${questionHref(s.question_slug)}">이 질문의 빈 문서</a>`
        : '';
      const original = s.question_slug
        ? ` ${extLink(genrankQuestionUrl(s.question_slug), 'GenRank.com 질문 원문', 'src-q')}`
        : '';
      const domainTag = s.title && s.title !== s.domain ? ` <span class="src-domain">${esc(s.domain)}</span>` : '';
      return `<li>${extLink(s.url, esc(s.title || s.url))}${domainTag}${question}${original}</li>`;
    }).join('');
    // 횟수는 4주 합계지만 인용 페이지는 이번 측정 주의 답변에서만 모으므로 기간을 나눠 적는다.
    content = `<p class="side-lead">최근 4주 AI 답변에 ${esc(name.mentions_4w)}번 나왔고, ${esc(week)} 주 답변이 인용한 ${sources.length}개 페이지 · ${sourceDomainCount(name)}개 도메인을 모았다.</p>
<p class="domain-line">${domains}</p>
<ul class="evidence-sources">${items}</ul>`;
  }
  return `<section class="side-block side-sources" aria-labelledby="side-sources-title"><h2 id="side-sources-title">이 발견을 뒷받침하는 출처</h2>
${content}
<p class="hint">${esc(week)} 주 측정 · ${extLink(genrankCategoryUrl(fieldKey), 'GenRank.com 분야 원문 보기')}</p>
</section>`;
}

function renderSideQuestions({ snapshot, name }) {
  const questions = name.questions || [];
  if (!questions.length) return '';
  const items = questions.map((q) => {
    const text = hasQuestionPage(snapshot, q.slug)
      ? `<a href="${questionHref(q.slug)}">${esc(q.text)}</a>`
      : esc(q.text);
    return `<li>${text} ${extLink(genrankQuestionUrl(q.slug), 'GenRank.com 질문 원문', 'src-q')}</li>`;
  }).join('');
  return `<section class="side-block side-questions" aria-labelledby="side-questions-title"><h2 id="side-questions-title">이 이름이 나온 질문</h2>
<ul class="question-links">${items}</ul>
</section>`;
}

// 홈과 분야 페이지에서 원고면 옆에 놓는다. 고른 이름이 없으면 이름에 딸린 두 칸을 뺀다.
export function renderEvidencePanels({
  snapshot, name = null, fieldKey, week, nextDays = daysUntilNextMeasurement(new Date()),
}) {
  const total = snapshotLedger(snapshot);
  const newNames = newNamesOf(snapshot);
  const previousWeek = snapshot.edition?.previous_week;
  const ledger = renderLedger([
    ['분야', `${total.fields}개`],
    ['확인한 이름', `${total.total}개`],
    ['문서 없음', `${total.blank}개`],
    [`출처 도메인 ${THRESHOLDS.MIN_SOURCE_DOMAINS}곳 이상`, `${total.withSources}개`],
    ['이번 주 새로 나온 이름', `${total.newNames}개`],
    ['이번 주 채워진 이름', `${total.filled}개`],
    ['이번 주 질문', `${total.questions}개`],
    ['측정 주', esc(week)],
  ], { cls: 'ledger ledger-total' });
  const gap = gapSentence({
    total: total.total, withSources: total.withSources, minDomains: THRESHOLDS.MIN_SOURCE_DOMAINS,
  });
  const newLine = newNames.length
    ? `<p>지난주${previousWeek ? `(${esc(previousWeek)})` : ''} 목록에 없던 이름 ${newNames.length}개가 이번 주에 새로 들어왔다. <a href="${nameHref(newNames[0].slug)}">${esc(newNames[0].label)}</a> · ${nameSourceLink(newNames[0].slug)}</p>`
    : '';

  return `<aside class="evidence-side" aria-label="근거와 출처">
${name ? renderSideSources({ snapshot, name, fieldKey, week }) : ''}
${name ? renderSideQuestions({ snapshot, name }) : ''}
<section class="side-block side-ledger" aria-labelledby="side-ledger-title"><h2 id="side-ledger-title">이번 주 대조 결과</h2>
${gap ? `<p class="side-lead side-gap">${esc(gap)}</p>` : ''}
${ledger}
<p class="hint">${esc(week)} 주 측정 · ${extLink(GENRANK_HOME_URL, GENRANK_VIEW)} · <a href="/insights">이번 주 3가지 발견</a></p>
</section>
<section class="side-block side-revisit" aria-labelledby="side-revisit-title"><h2 id="side-revisit-title">다시 오면 달라지는 것</h2>
<p>${esc(daysUntilText(nextDays))} — 새 측정이 끝나면 평일에 반영되고, 첫 후보와 새로 나온 이름이 바뀐다.</p>
${newLine}
<p>준비 중 목록은 브라우저에 남고(로그인 없음), 매주 갱신이 끝난 뒤 다시 열면 새로 나온 이름을 따로 모아 보여 준다. 새 이름은 ${FEED_LINK}로도 받는다. <a href="/status">갱신 상태</a> · <a href="/about">계산 방법</a></p>
</section>
</aside>`;
}

// 스크립트가 없으면 GET /f로 넘어가 분야 목록이 열린다.
const renderFind = () => `<form class="find" role="search" action="/f" method="get">
<label class="find-label" for="find-q">이름·질문 찾기</label>
<input id="find-q" name="q" type="search" placeholder="이름이나 질문을 넣어 보기 (예: 우봉고)" autocomplete="off">
<button type="submit">찾기</button>
<ul id="find-results" class="find-results" hidden></ul>
</form>`;

const renderWeekStrip = ({ week, newCount, siteUrl }) => (
  `<p class="week-strip"><span class="week-tag">${esc(week)} 주 측정</span> · 매주 월요일 새 측정 주 갱신 · 이번 주 새로 뜬 빈칸 <a href="/insights#new">${newCount}개</a> · <a href="/feed.xml">RSS 구독</a> · <button type="button" class="link-button" data-copy-text="${attr(`${siteUrl}/feed.xml`)}" data-copy-label="RSS 주소">RSS 주소 복사</button> · <a href="/insights">3가지 발견</a> · <a href="/studio">빈칸 스튜디오에서 골라 보기</a><span id="resume-prep" class="resume-prep" hidden></span></p>`
);

const renderCopyQuoteButton = (quote) => (
  `<button type="button" id="copy-quote" class="link-button" data-copy-quote data-quote="${attr(quote)}">한 줄 인용 복사</button>`
);

function renderInsightCard(snapshot, week) {
  const [first, ...others] = buildFacts(snapshot);
  const quote = shareQuote(snapshot);
  return `<section class="insight-card" aria-labelledby="insight-card-title">
<p class="insight-kicker">이 데이터로만 밝혀진 3가지 · ${esc(week)} 주 측정 · 출처: GenRank.com</p>
<h2 id="insight-card-title">${esc(first.headline)}</h2>
<p class="insight-detail">${esc(first.detail)}</p>
<ol class="insight-points">${others.map((f) => `<li><a href="/insights#${f.id}">${esc(f.headline)}</a></li>`).join('')}</ol>
<p class="share-quote">${esc(quote)}</p>
<p class="insight-links"><a href="/insights">3가지 발견과 근거 전체 보기</a> · ${renderCopyQuoteButton(quote)} · <a href="/insights/report.svg">한 장 요약 SVG</a></p>
</section>`;
}

// 내 편집 수첩: 지난 방문 요약과 관심 분야. 값은 브라우저에만 있으므로 빈 자리와 견줄 목록만 보낸다.
function renderNotebook({ week, newNames }) {
  const visit = {
    week, newNames: newNames.map((n) => ({ slug: n.slug, label: n.label })).slice(0, 60), totalNew: newNames.length,
  };
  return `<section class="revisit" id="revisit" aria-labelledby="revisit-title" hidden>
<h2 id="revisit-title">지난 방문 이후</h2>
<p id="revisit-text" class="revisit-text"></p>
</section>
<script id="revisit-data" type="application/json">${safeJson(visit)}</script>
<section class="my-fields" id="my-fields" aria-labelledby="my-fields-title" hidden>
<h2 id="my-fields-title">내 관심 분야</h2>
<ul class="my-fields-list" id="my-fields-list"></ul>
</section>
<script id="fields-data" type="application/json">${safeJson(FIELDS.map((f) => ({ key: f.key, name: f.name })))}</script>`;
}

const renderInterestToggle = (key, text) => (
  `<button type="button" class="interest-toggle" data-field="${attr(key)}" aria-pressed="false">${esc(text)}</button>`
);

export function renderHomePage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const state = pageState(snapshot, now);
  const week = snapshot.edition.week_start;
  const fieldKey = DEFAULT_FIELD_KEY;
  const field = FIELD_BY_KEY[fieldKey];
  const pick = selectFirstScreenName(snapshot, fieldKey);
  let sheet;
  if (pick) {
    sheet = renderSheetMain({ snapshot, name: pick.name, fieldKey, now, siteUrl, autoChecked: pick.autoChecked });
  } else {
    const otherFields = FIELDS.map((f) => {
      const s = summarizeCategoryNames(namesForField(snapshot, f.key));
      return { f, blank: s.blank };
    }).filter((x) => x.blank > 0).slice(0, 3);
    sheet = `<article class="sheet" data-state="empty" aria-labelledby="sheet-name">
<p class="eyebrow">${esc(field.name)}</p>
<h1 id="sheet-name" class="name name--long">${esc(SITE_NAME)}</h1>
<p class="conclusion">${esc(stateCopy.empty.text)}</p>
<div class="actions"><a class="primary" href="/f">빈 문서가 있는 분야 보기</a></div>
${otherFields.length ? `<ul class="links">${otherFields.map((x) => `<li><a href="${fieldHref(x.f.key)}">${esc(x.f.name)}</a> · ${fieldSourceLink(x.f.key)}</li>`).join('')}</ul>` : ''}
</article>`;
  }

  const newNames = newNamesOf(snapshot);
  const newBlock = newNames.length
    ? `<p class="news-line">${esc(newNamesText(newNames.length))} · <a href="${nameHref(newNames[0].slug)}">${esc(newNames[0].label)}</a> · ${nameSourceLink(newNames[0].slug)}</p>`
    : '';

  const filledCount = (snapshot.filled_name_ids || []).length;
  const filledLine = filledCount ? `이번 주에 문서가 새로 생긴 이름 ${filledCount}개` : '이번 주에 새로 채워진 문서는 없다.';

  const body = `<div class="frontpage">
<div class="frontpage-main">
<p class="tagline">AI는 부르는데<br>백과사전에는 없는 이름</p>
<p class="lead lead-home">AI 답변에는 나오는데 위키백과에는 없는 이름을 찾아, 첫 문서 쓸 준비물을 만든다. <span class="lead-meta">${esc(week)} 주 측정 · 출처: GenRank.com</span></p>
${renderWeekStrip({ ...computeInsights(snapshot), siteUrl })}
${renderFind()}
${renderChips(null, { home: true })}
${sheet}
${renderInsightCard(snapshot, week)}
<section class="news" aria-label="이번 주 소식">
${newBlock}
<p class="news-line">${esc(filledLine)}</p>
<p class="news-line countdown" id="next-measure" data-next="${attr(nextMeasurementStart(now).toISOString())}">${esc(daysUntilText(state.nextDays))}<span id="next-measure-when" class="muted"></span></p>
<p class="hint">결과는 측정이 끝난 뒤 평일에 반영된다.</p>
${state.fixture && state.stale ? `<p class="hint">${esc(fillCopy(stateCopy.stale.text, { week }))} <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com에서 최신 상태 보기</a></p>` : ''}
</section>
${renderNotebook({ week, newNames })}
</div>
${renderEvidencePanels({ snapshot, name: pick?.name, fieldKey, week, nextDays: state.nextDays })}
</div>`;

  const meta = pageMeta('home', snapshot, { siteUrl, now, name: pick?.name ?? null });
  const html = renderLayout({
    meta, snapshot, now, siteUrl, activeField: fieldKey, body, bodyClass: 'page-home',
  });
  return { status: 200, html, title: meta.title, description: meta.description };
}

function renderFieldEmpty(snapshot, field, fieldKey) {
  const others = FIELDS.map((f) => {
    const s = summarizeCategoryNames(namesForField(snapshot, f.key));
    return { f, blank: s.blank };
  }).filter((x) => x.blank > 0 && x.f.key !== fieldKey).slice(0, 3);
  return `<article class="sheet" aria-labelledby="sheet-name">
<p class="eyebrow">${esc(field.name)}</p>
<h1 id="sheet-name" class="name name--long">${esc(field.name)}</h1>
<p class="conclusion" data-state="empty">${esc(stateCopy.empty.text)}</p>
<div class="actions"><a class="primary" href="/f">빈 문서가 있는 분야 보기</a></div>
${others.length ? `<ul class="links">${others.map((x) => `<li><a href="${fieldHref(x.f.key)}">${esc(x.f.name)}</a> <span class="muted">문서 없는 이름 ${x.blank}개</span> · ${fieldSourceLink(x.f.key)}</li>`).join('')}</ul>` : ''}
</article>`;
}

export function renderFieldPage({ snapshot, fieldKey, afterSlug = null, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const field = FIELD_BY_KEY[fieldKey];
  const cat = categoryByKey(snapshot, fieldKey);
  if (!field || !cat) return null;
  const week = snapshot.edition.week_start;
  const state = pageState(snapshot, now);
  const names = namesForField(snapshot, fieldKey);
  const summary = summarizeCategoryNames(names);
  const total = names.length;
  const blankCount = summary.blank;
  const K = cat.wiki_cited_answers;

  const pick = selectFirstScreenName(snapshot, fieldKey, { afterSlug });

  const counts = fieldLedger(snapshot, fieldKey);
  const fieldLedgerBlock = renderLedger([
    ['확인한 이름', `${counts.total}개`],
    ['문서 없음', `${counts.blank}개`],
    [`출처 도메인 ${THRESHOLDS.MIN_SOURCE_DOMAINS}곳 이상`, `${counts.withSources}개`],
    ['이 분야 질문', `${counts.questions}개`],
  ], { cls: 'ledger ledger-field' });

  const fieldHead = `<div class="field-head">
<p class="eyebrow">${esc(field.name)}</p>
${renderInterestToggle(fieldKey, '관심 분야로 담기')}
<p class="conclusion conclusion-field">${esc(f2Sentence({ total, blank: blankCount }))}</p>
${summary.needsCheck >= 1 ? `<p class="hint">${esc(needsCheckNote(summary.needsCheck))}</p>` : ''}
${K != null && K >= 1 ? `<p class="ev ev-genrank">${esc(f3Sentence({ k: K }))} 한 주 기준 · ${esc(week)} 주 측정 · <a href="${attr(genrankCategoryUrl(fieldKey))}" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a></p>` : ''}
<p class="ev ev-genrank">${esc(week)} 주 측정 · ${extLink(genrankCategoryUrl(fieldKey), 'GenRank.com 분야 원문 보기')}</p>
${fieldLedgerBlock}
</div>`;

  const sheet = pick
    ? renderSheetMain({ snapshot, name: pick.name, fieldKey, now, siteUrl, autoChecked: pick.autoChecked })
    : renderFieldEmpty(snapshot, field, fieldKey);

  const otherBlank = names.filter((n) => isBlankStatus(n.wiki?.status) && (!pick || n.slug !== pick.name.slug));
  const otherList = otherBlank.length
    ? `<section class="other-names" aria-labelledby="other-title">
<h2 id="other-title">이 분야에서 문서가 없는 다른 이름</h2>
<ul class="name-links">${otherBlank.slice(0, 20).map((n) => `<li><a href="${nameHref(n.slug)}">${esc(n.label)}</a> <span class="muted">최근 4주 AI 답변 ${esc(n.mentions_4w)}번 · ${esc(domainCountText(n))}</span> · ${nameSourceLink(n.slug)}</li>`).join('')}</ul>
</section>`
    : '';

  const newOnes = names.filter((n) => n.new_this_week && isBlankStatus(n.wiki?.status));
  const newBlock = newOnes.length
    ? `<section class="news" aria-label="이번 주 새로 나온 이름"><h2>${esc(newNamesText(newOnes.length))}</h2><ul class="links">${newOnes.slice(0, 8).map((n) => `<li><a href="${nameHref(n.slug)}">${esc(n.label)}</a> · ${nameSourceLink(n.slug)}</li>`).join('')}</ul><p class="hint">지난주 확인 목록에 없던 이름이다.</p></section>`
    : '';

  const questions = questionsForField(snapshot, fieldKey);
  const questionsBlock = questions.length
    ? `<section class="field-questions" aria-labelledby="field-questions-title">
<h2 id="field-questions-title">이 분야의 질문 ${questions.length}개</h2>
<ul class="question-links">${questions.slice(0, 8).map((q) => `<li><a href="${questionHref(q.slug)}">${esc(q.text)}</a> <span class="muted">문서 없는 이름 ${q.blank_slugs.length}개</span> · ${extLink(genrankQuestionUrl(q.slug), 'GenRank.com 원문', 'src-q')}</li>`).join('')}</ul>
</section>`
    : '';

  const body = `<div class="frontpage">
<div class="frontpage-main">
${renderChips(fieldKey)}
${fieldHead}
${sheet}
${otherList}
${questionsBlock}
${newBlock}
<section class="news" aria-label="다음 측정"><p class="news-line">${esc(daysUntilText(state.nextDays))}</p><p class="hint">결과는 측정이 끝난 뒤 평일에 반영된다.</p>${state.fixture && state.stale ? `<p class="hint">${esc(fillCopy(stateCopy.stale.text, { week }))} <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com에서 최신 상태 보기</a></p>` : ''}</section>
</div>
${renderEvidencePanels({ snapshot, name: pick?.name, fieldKey, week, nextDays: state.nextDays })}
</div>`;

  const meta = pageMeta('field', snapshot, { siteUrl, now, fieldKey });
  const html = renderLayout({
    meta, snapshot, now, siteUrl, activeField: fieldKey, body, bodyClass: 'page-field',
  });
  return { status: 200, html, title: meta.title, description: meta.description };
}

export function renderAllFieldsPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const week = snapshot.edition.week_start;
  const items = FIELDS.map((field) => {
    const names = namesForField(snapshot, field.key);
    const s = summarizeCategoryNames(names);
    return { field, total: names.length, blank: s.blank, needsCheck: s.needsCheck };
  });
  const body = `<p class="tagline">분야 12개</p>
<p class="lead">분야를 고르면 그 분야에서 한국어 위키백과에 문서가 없는 이름을 한 장씩 보여 준다. ${esc(week)} 주 측정.</p>
<ul class="field-list">${items.map((it) => `<li><a class="field-link" href="${fieldHref(it.field.key)}">${esc(it.field.name)}</a><span class="field-sum">확인한 이름 ${it.total}개 중 ${it.blank}개 문서 없음${it.needsCheck >= 1 ? ` · 확인 필요 ${it.needsCheck}개` : ''} · ${fieldSourceLink(it.field.key)}</span>${renderInterestToggle(it.field.key, '관심 분야')}</li>`).join('')}</ul>`;
  const meta = pageMeta('allFields', snapshot, { siteUrl, now });
  const html = renderLayout({ meta, snapshot, now, siteUrl, body, bodyClass: 'page-fields' });
  return { status: 200, html, title: meta.title, description: meta.description };
}

const evidenceItem = ({ label, href, external }) => (
  `<li>${external ? extLink(href, esc(label), 'src-q') : `<a href="${attr(href)}">${esc(label)}</a>`}</li>`
);

// 가장 많이 빈 분야와 가장 적게 빈 분야를 같은 눈금의 막대로 견준다. 분야가 하나뿐이면 견줄 것이 없다.
const renderFactBar = (f) => `<li class="fact-bar">
<span class="fact-bar-name">${esc(f.name)}</span>
<progress class="rate-progress" max="${f.total}" value="${f.blank}" aria-label="${attr(`${f.name}: ${f.total}개 중 ${f.blank}개 문서 없음`)}"></progress>
<span class="rate-num">${f.rate}%(${f.blank}/${f.total})</span>
${extLink(genrankCategoryUrl(f.key), GENRANK_VIEW, 'rate-src')}
</li>`;
const renderFactBars = ({ high, low }) => (
  high && low && high.key !== low.key
    ? `<ul class="fact-bars" aria-label="분야별 빈 문서 비율">${[high, low].map(renderFactBar).join('\n')}</ul>`
    : ''
);

const renderParadoxLead = ({ topBlank }) => (
  topBlank?.mentions >= 1
    ? `<section class="paradox-block" aria-label="가장 많이 불린 빈 문서">
${renderParadox(topBlank.mentions, 'paradox-lead')}
<p class="paradox-note">가장 많이 불린 빈 문서: <a href="${nameHref(topBlank.slug)}">${esc(topBlank.label)}</a> · ${nameSourceLink(topBlank.slug)}</p>
</section>`
    : ''
);

const renderFact = (fact, bars = '') => `<section class="fact" id="${fact.id}">
<p class="fact-kicker">${esc(fact.kicker)}</p>
<h2 class="fact-headline">${esc(fact.headline)}</h2>
<p class="fact-detail">${esc(fact.detail)}</p>
${bars}
<ul class="fact-evidence">${fact.evidence.map(evidenceItem).join('')}</ul>
</section>`;

const renderRateRow = (f) => `<li class="rate-row">
<a class="rate-field" href="${fieldHref(f.key)}">${esc(f.name)}</a>
<progress class="rate-progress" max="${f.total}" value="${f.blank}" aria-label="${attr(`${f.name}: ${f.total}개 중 ${f.blank}개 문서 없음`)}"></progress>
<span class="rate-num">문서 없음 ${f.blank}/${f.total} · ${f.rate}%</span>
${extLink(genrankCategoryUrl(f.key), GENRANK_VIEW, 'rate-src')}
</li>`;

const renderTopRow = (n) => `<tr><th scope="row"><a href="${nameHref(n.slug)}">${esc(n.label)}</a></th><td data-label="최근 4주 AI 답변">${n.mentions}번</td><td data-label="인용 도메인">${n.domains}곳</td><td data-label="분야"><a href="${fieldHref(n.categoryKey)}">${esc(n.categoryName)}</a></td><td data-label="원문">${nameSourceLink(n.slug)}</td></tr>`;

// 빈 문서 역설 리포트. 숫자는 요청마다 스냅샷에서 다시 센다.
export function renderInsightsPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const week = snapshot.edition.week_start;
  const insights = computeInsights(snapshot);
  const facts = buildFacts(snapshot);
  const quote = shareQuote(snapshot);

  const fieldsBlock = insights.fieldRates.length
    ? `<section class="insights-fields">
<h2>분야별 빈 문서 비율 — ${insights.fieldRates.length}개 분야</h2>
<ol class="rate-list">${insights.fieldRates.map(renderRateRow).join('\n')}</ol>
</section>`
    : '';
  const topBlock = insights.top.length
    ? `<section class="insights-top">
<h2>가장 많이 불린 빈 문서 TOP ${insights.top.length}</h2>
<table class="data-table top-table">
<thead><tr><th>이름</th><th>최근 4주 AI 답변</th><th>인용 도메인</th><th>분야</th><th>원문</th></tr></thead>
<tbody>${insights.top.map(renderTopRow).join('')}</tbody>
</table>
</section>`
    : '';
  const changes = renderLedger([
    ['이번 주 새로 나온 이름', `${insights.newCount}개`],
    ['이번 주 채워진 문서', `${insights.filledCount}개`],
    ['빈 문서가 나온 질문', `${insights.questions}개`],
    ['측정 주', esc(week)],
  ], { cls: 'ledger ledger-total' });

  const body = `<nav class="crumbs" aria-label="위치"><a href="/">홈</a> › <span aria-current="page">이번 주 3가지 발견</span></nav>
<article class="sheet insights-hero">
<p class="eyebrow">${esc(week)} 주 측정 · 출처: GenRank.com</p>
<h1 class="name name--long">${INSIGHTS_HEADING}</h1>
<p class="conclusion">AI는 부르는데 백과사전에는 없는 이름에서 찾은 사실이다. 숫자는 모두 저장된 ${esc(week)} 주 스냅샷에서 바로 센다.</p>
<p class="hint"><a href="/insights/report.svg">한 장 요약(1080×1350 SVG)</a> · <a href="#share">이 리포트 알리기</a> · <a href="/">첫 화면</a></p>
</article>
${renderParadoxLead(insights)}
<p class="hint"><a href="/studio">빈칸 스튜디오에서 이름 골라 카드 만들기</a></p>
<section class="fact-list" aria-label="발견 3가지">
${facts.map((f) => renderFact(f, f.id === 'fact-2' ? renderFactBars(insights) : '')).join('\n')}
</section>
${fieldsBlock}
${topBlock}
<section class="insights-change" id="new">
<h2>이번 주 변화</h2>
${changes}
<p class="hint">새 이름은 지난주 목록에 없던 빈 문서다. <a href="/feed.xml">RSS 구독</a>으로도 받는다.</p>
</section>
<section class="insights-share" id="share">
<h2>이 리포트를 알릴 때</h2>
<p class="share-quote" id="share-quote">${esc(quote)}</p>
<p class="share-actions">${renderCopyQuoteButton(quote)} · <a href="/insights/report.svg" download="아직-없는-문서-이번주-3가지.svg">한 장 요약 내려받기(1080×1350 SVG)</a> · ${FEED_LINK} · <a href="/">첫 화면</a></p>
<p class="hint">출처: GenRank.com · ${esc(week)} 주 측정 · 이 서비스가 스냅샷에서 센 값이다.</p>
</section>`;

  const meta = pageMeta('insights', snapshot, { siteUrl, now });
  const html = renderLayout({ meta, snapshot, now, siteUrl, body, bodyClass: 'page-insights' });
  return { status: 200, html, title: meta.title, description: meta.description };
}

const STUDIO_MIN_CHOICES = [1, 10, 30, 50];
const studioFacts = (item) => `AI 답변 ${item.mentions}번 · ${item.domains == null ? '인용 도메인 확인 전' : `인용 도메인 ${item.domains}곳`}`;
const studioDomainsAttr = (item) => (item.domains == null ? '' : String(item.domains));

const renderStudioRow = (item, i) => `<li class="studio-row" data-slug="${attr(item.slug)}" data-field="${attr(item.fieldKey)}" data-mentions="${item.mentions}" data-domains="${studioDomainsAttr(item)}"><button type="button" class="studio-pick" data-slug="${attr(item.slug)}" aria-pressed="${i === 0}"><span class="studio-name">${esc(item.label)}</span><span class="studio-meta">${studioFacts(item)} · ${esc(item.fieldName)}</span></button></li>`;

function renderStudioControls(items) {
  const fields = FIELDS
    .map((f) => ({ key: f.key, name: f.name, count: items.filter((it) => it.fieldKey === f.key).length }))
    .filter((f) => f.count > 0);
  const chip = (key, text, pressed) => `<button type="button" class="studio-chip" data-field="${attr(key)}" aria-pressed="${pressed}">${esc(text)}</button>`;
  return `<section class="studio-controls" aria-label="고르기 조건">
<nav class="studio-fields" aria-label="분야 거르기">${chip('all', `전체 ${items.length}`, true)}${fields.map((f) => chip(f.key, `${f.name} ${f.count}`, false)).join('')}</nav>
<p class="studio-selects"><span class="studio-select"><label for="studio-sort">정렬</label><select id="studio-sort"><option value="mentions">AI 답변 많은 순</option><option value="domains">인용 도메인 많은 순</option><option value="label">이름순</option></select></span>
<span class="studio-select"><label for="studio-min">최소 답변</label><select id="studio-min">${STUDIO_MIN_CHOICES.map((n) => `<option value="${n}">${n}번 이상</option>`).join('')}</select></span></p>
</section>`;
}

function renderStudioPreview(item, week) {
  const href = attr(cardHref(item.slug));
  return `<aside class="studio-preview" id="studio-preview" aria-label="고른 이름의 빈칸 카드">
<figure class="studio-card"><img id="studio-card-img" src="${href}" width="1080" height="1350" loading="lazy" alt="${attr(`${item.label} 빈칸 카드 — ${studioFacts(item)} · 한국어 위키백과 문서 없음`)}"></figure>
<p class="share-quote studio-quote" id="studio-quote">${esc(item.quote)}</p>
<div class="studio-actions">
<button type="button" class="primary link-button" id="studio-copy" data-copy-quote data-quote="${attr(item.quote)}">한 줄 인용 복사</button>
<a class="secondary" id="studio-download" href="${href}" download="${attr(`${item.label}-빈칸카드.svg`)}">빈칸 카드 내려받기 · 1080×1350 SVG</a>
<a class="secondary" id="studio-open" href="${attr(nameHref(item.slug))}">이 이름 문서 준비하기</a>
</div>
<p class="hint" id="studio-source">측정 주 ${esc(week)} · <a id="studio-genrank" href="${attr(item.source)}" target="_blank" rel="noopener noreferrer">${GENRANK_VIEW}</a> · <a id="studio-field" href="${attr(fieldHref(item.fieldKey))}">${esc(item.fieldName)} 분야</a></p>
</aside>`;
}

// 빈칸 스튜디오: 목록과 첫 이름의 카드는 서버가 그리고, 거르기와 고르기는 app.js의 initStudio가 맡는다.
export function renderStudioPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const week = snapshot.edition.week_start;
  const items = studioItems(snapshot);
  const total = studioTotal(snapshot);
  const { topBlank } = computeInsights(snapshot);
  const emptyNote = `<p class="state" id="studio-empty" data-state="empty"${items.length ? ' hidden' : ''}>${esc(stateCopy.studioEmpty.text)}</p>`;
  const limitNote = total > items.length
    ? `<p class="hint">답변에 나온 빈 문서 ${total}개 가운데 많이 불린 ${items.length}개를 담았다.</p>`
    : '';
  const picker = items.length
    ? `<div class="studio-body">
<div class="studio-side">
<ul class="studio-list" id="studio-list">
${items.map(renderStudioRow).join('\n')}
</ul>
${emptyNote}
${limitNote}
</div>
${renderStudioPreview(items[0], week)}
</div>
<script id="studio-data" type="application/json">${safeJson({ week, siteUrl, items })}</script>`
    : emptyNote;

  const body = `<div class="frontpage studio-page" id="studio">
<p class="eyebrow">빈칸 스튜디오</p>
<h1 class="studio-title">AI는 부르는데 문서는 없는 이름을 골라 카드로 만든다</h1>
<p class="lead">분야와 답변 횟수로 추린 빈 문서를 고르면 그 이름의 빈칸 카드·한 줄 인용·원문 링크가 바로 바뀐다. <span class="lead-meta">${esc(week)} 주 측정 · 출처: GenRank.com</span></p>
${renderParadoxLead({ topBlank })}
${items.length ? renderStudioControls(items) : ''}
<p class="studio-count" id="studio-count" role="status">빈 문서 ${items.length}개</p>
${picker}
</div>`;
  const meta = pageMeta('studio', snapshot, { siteUrl, now });
  const html = renderLayout({ meta, snapshot, now, siteUrl, body, bodyClass: 'page-studio' });
  return { status: 200, html, title: meta.title, description: meta.description };
}

const CHECK_STEPS = [
  ['verify', '위키백과에서 문서가 없는지 직접 확인했다'],
  ['read', '출처를 읽고 쓸 것만 골랐다'],
  ['copy', '뼈대나 첫 문단 초안을 복사했다'],
  ['edit', '편집 창에 붙여 넣고 임시 저장했다'],
];

const renderChecklist = (name) => `<section class="edit-checklist" id="edit-checklist" data-slug="${attr(name.slug)}" data-label="${attr(name.label)}" aria-labelledby="checklist-title">
<h3 id="checklist-title">내 편집 체크리스트</h3>
<p class="checklist-progress-line"><progress id="checklist-progress" max="${CHECK_STEPS.length}" value="0" aria-labelledby="checklist-title">0/${CHECK_STEPS.length}</progress> <span id="checklist-progress-text">0/${CHECK_STEPS.length} · 0%</span></p>
<ul class="checklist-steps">
${CHECK_STEPS.map(([step, text]) => `<li><label><input type="checkbox" class="check-step" data-step="${step}"> ${esc(text)}</label></li>`).join('\n')}
</ul>
<p class="hint">체크 상태는 이 브라우저에만 저장된다.</p>
</section>`;

// 초안 글자는 브라우저가 체크한 출처로 채운다. 서버는 빈 상태 안내만 적는다.
const DRAFT_BUILDER = `<section class="draft-builder" id="draft-builder" aria-labelledby="draft-title">
<h3 id="draft-title">첫 문단·각주 초안 빌더</h3>
<p class="hint">체크한 출처만으로 첫 문단과 각주를 위키 문법으로 조립한다. 정의 문장은 직접 쓴다.</p>
<p class="draft-status" id="draft-status" role="status">체크한 출처 0개 · 각주 0개</p>
<pre id="draft-preview" class="draft-preview" tabindex="0" data-state="empty">${esc(stateCopy.draftEmpty.text)}</pre>
<p class="draft-actions"><button type="button" id="copy-draft" class="secondary">첫 문단·각주 초안 복사</button></p>
<p id="draft-copy-status" class="sr-status" aria-live="polite"></p>
</section>`;

function renderPrepSection({ snapshot, name, field, siteUrl, now }) {
  const label = name.label;
  const week = snapshot.edition.week_start;
  const D = sourceDomainCount(name);
  const blank = isBlankStatus(name.wiki?.status);
  if (!blank) return '';
  const sources = Array.isArray(name.sources) ? name.sources : [];
  const canPrep = canPrepare(name);

  const srcItems = sources.map((s) => {
    const title = s.title ? s.title : s.url;
    const qLink = hasQuestionPage(snapshot, s.question_slug)
      ? ` · <a href="${questionHref(s.question_slug)}">이 질문의 빈 문서</a>`
      : '';
    const original = s.question_slug
      ? ` · ${extLink(genrankQuestionUrl(s.question_slug), 'GenRank.com 질문 원문 보기')}`
      : '';
    return `<li><label class="source"><input type="checkbox" class="src-cb" data-url="${attr(s.url)}" data-title="${attr(s.title || '')}"><span class="src-body"><span class="src-title">${esc(title)}</span><span class="src-meta">${esc(s.domain)} · ${esc(week)} 주 측정${original}${qLink}</span></span></label></li>`;
  }).join('');

  let sourcesBlock;
  if (name.sources_checked === false) {
    sourcesBlock = '<p class="state state-caution">출처를 아직 확인하지 못했다.</p>';
  } else if (!sources.length) {
    sourcesBlock = '<p class="state">출처 후보를 찾지 못했다.</p>';
  } else {
    sourcesBlock = `<ul class="sources">${srcItems}</ul>`;
  }

  const f4 = D >= 1
    ? `<p class="conclusion conclusion-sub">${esc(f4Sentence({ d: D }))}</p><p class="hint">${esc(week)} 주 측정 · 한 주 기준 · <a href="${attr(genrankCategoryUrl(field.key))}" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a></p>`
    : '';

  const citedBlock = sources.length
    ? `<p class="ev ev-domains">인용 도메인 ${D}곳: ${sourceHostCounts(sources).map((d) => `${esc(d.domain)} ${d.count}건`).join(' · ')}</p>
<p class="ev ev-types">인용 페이지 종류: ${sourceTypeCounts(sources).slice(0, 4).map((t) => `${esc(t.label)} ${t.count}건`).join(' · ')}</p>`
    : '';
  const sinceBlock = [
    name.wiki.first_blank_at ? `<p class="hint">${esc(name.wiki.first_blank_at)} 주 대조에서 처음 빈 문서로 잡힌 이름이다.</p>` : '',
    name.new_this_week ? '<p class="hint">이번 주 새로 확인된 이름이다.</p>' : '',
  ].filter(Boolean).join('\n');

  const caution = `<p class="notice-caution"><strong>주의</strong> ${esc(CAUTION_NOTE)} <a href="https://ko.wikipedia.org/wiki/위키백과:문서_등재_기준" target="_blank" rel="noopener noreferrer">문서 등재 기준</a> · <a href="https://ko.wikipedia.org/wiki/위키백과:이해_충돌" target="_blank" rel="noopener noreferrer">이해 충돌</a></p>`;

  let actionsBlock = '';
  let skeletonBlock = '';
  if (canPrep) {
    actionsBlock = `<div id="prep-actions" class="prep-actions">
<a id="wiki-edit" class="secondary" href="${attr(wikiEditUrl(label))}" target="_blank" rel="noopener noreferrer">위키백과 편집 창 열기</a>
<p class="hint">로그인하지 않고 편집하면 편집한 사람의 IP 주소가 공개된다.</p>
<button type="button" id="share-name" class="secondary" data-url="${attr(`${siteUrl}${nameHref(name.slug)}`)}">이 이름 주소 복사</button>
<p id="copy-status" class="sr-status" aria-live="polite"></p>
<p id="recheck-extra" class="state" hidden></p>
</div>
<div class="copy-bar" id="copy-bar"><button type="button" id="copy-skeleton" class="primary" data-default="뼈대 복사">뼈대 복사</button></div>`;

    const initialSkeleton = buildWikiSkeleton({
      title: label, sections: field.sections, sources: [], date: toISODateKST(now),
    });
    const data = {
      title: label,
      sections: field.sections,
      date: toISODateKST(now),
      wikiEditUrl: wikiEditUrl(label),
      week,
    };
    skeletonBlock = `<details class="skeleton-view"><summary>뼈대 보기</summary><pre id="skeleton-text" tabindex="0">${esc(initialSkeleton)}</pre></details>
<p id="copy-fallback-hint" class="hint" hidden>길게 눌러 전체를 복사한다.</p>
<textarea id="copy-fallback" class="copy-fallback" readonly hidden aria-label="복사할 위키 문법 뼈대"></textarea>
<script id="skeleton-data" type="application/json">${safeJson(data)}</script>
${DRAFT_BUILDER}`;
  } else {
    actionsBlock = `<p class="state state-caution">${esc(notEnoughSourcesTitle())}</p>
<p class="hint">출처 후보가 서로 다른 도메인 ${esc(D)}곳뿐이다. 이 서비스는 2곳 이상을 기준으로 삼는다.</p>
<div class="actions"><a class="primary" href="${fieldHref(field.key)}?after=${encodeURIComponent(name.slug)}">출처가 있는 다음 이름 보기</a></div>`;
  }

  const neighborExists = (Array.isArray(name.neighbors) ? name.neighbors : [])
    .filter((n) => n.status === 'exists')
    .slice(0, THRESHOLDS.NEIGHBORS_PER_NAME);
  const neighborsBlock = neighborExists.length
    ? `<section class="neighbors" aria-labelledby="neighbors-title">
<h3 id="neighbors-title">저장했다면, 관련 있는 문서에서 이 문서를 링크한다</h3>
<p class="hint">같은 답변에 나왔다는 뜻이며 관련 여부는 직접 판단한다.</p>
${name.wiki?.backlinks >= 1 ? `<p class="ev">${esc(f5Sentence({ r: name.wiki.backlinks }))} <a href="${attr(wikiBacklinksUrl(label))}" target="_blank" rel="noopener noreferrer">가리키는 문서 목록</a></p>` : ''}
<ul class="links">${neighborExists.map((n) => `<li><a href="${attr(wikiPageUrl(n.wiki_title || n.label))}" target="_blank" rel="noopener noreferrer">${esc(n.label)}</a> <a class="small" href="${attr(wikiEditUrl(n.wiki_title || n.label))}" target="_blank" rel="noopener noreferrer">편집 창 열기</a></li>`).join('')}</ul>
</section>`
    : '';

  const qLinks = (name.questions || []).map((q) => {
    const text = hasQuestionPage(snapshot, q.slug)
      ? `<a href="${questionHref(q.slug)}">${esc(q.text)}</a>`
      : esc(q.text);
    return `<li>${text} · ${extLink(genrankQuestionUrl(q.slug), 'GenRank.com 질문 원문', 'src-q')}</li>`;
  }).join('');
  const questionsBlock = qLinks ? `<section class="q-links"><h3>이 이름이 나온 질문</h3><ul class="links">${qLinks}</ul></section>` : '';

  return `<section class="prep" id="prep" data-slug="${attr(name.slug)}" data-label="${attr(label)}" aria-labelledby="prep-title">
<h2 id="prep-title">문서 준비지</h2>
<p id="recheck" class="recheck" role="status" aria-live="polite">위키백과를 다시 확인하는 중</p>
<p class="hint" id="recheck-last">${esc(formatKst(name.wiki.checked_at))}에 마지막으로 확인했다.</p>
${renderChecklist(name)}
${f4}
${citedBlock}
${sinceBlock}
<h3>이 이름이 나온 답변이 인용한 페이지</h3>
<p class="hint">읽은 것만 고른다.</p>
${sourcesBlock}
${caution}
${actionsBlock}
${skeletonBlock}
${neighborsBlock}
${questionsBlock}
</section>`;
}

export function renderNamePage({ snapshot, slug, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const name = findNameBySlug(snapshot, slug);
  if (!name) return null;
  const fieldKey = FIELD_BY_KEY[name.category_key] ? name.category_key : DEFAULT_FIELD_KEY;
  const field = FIELD_BY_KEY[fieldKey];
  const week = snapshot.edition.week_start;

  const sheet = renderSheetMain({ snapshot, name, fieldKey, now, siteUrl, selfPage: true });
  const prep = renderPrepSection({ snapshot, name, field, siteUrl, now });

  const others = namesForField(snapshot, fieldKey)
    .filter((n) => n.slug !== name.slug && isBlankStatus(n.wiki?.status))
    .slice(0, 3);
  const otherBlock = `<section class="other-names" aria-labelledby="other-title">
<h2 id="other-title">${esc(field.name)}의 다른 빈 문서</h2>
${others.length ? `<ul class="links">${others.map((n) => `<li><a href="${nameHref(n.slug)}">${esc(n.label)}</a> <span class="muted">${esc(domainCountText(n))}</span> · ${nameSourceLink(n.slug)}</li>`).join('')}</ul>` : '<p class="hint">이 분야에 다른 빈 문서가 없다.</p>'}
<p><a class="secondary" href="${fieldHref(fieldKey)}">${esc(field.name)} 분야 전체 보기</a></p>
</section>`;

  const crumbs = `<nav class="crumbs" aria-label="위치"><a href="/">홈</a> › <a href="${fieldHref(fieldKey)}">${esc(field.name)}</a> › <span aria-current="page">${esc(name.label)}</span></nav>`;
  const body = `${crumbs}
${sheet}
${prep}
${otherBlock}`;

  const meta = pageMeta('name', snapshot, { siteUrl, now, name });
  const html = renderLayout({
    meta, snapshot, now, siteUrl, activeField: fieldKey, body, bodyClass: 'page-name',
  });
  return { status: 200, html, title: meta.title, description: meta.description };
}

export function renderQuestionPage({ snapshot, slug, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const q = findQuestion(snapshot, slug);
  if (!q || !Array.isArray(q.blank_slugs) || q.blank_slugs.length === 0) return null;
  const week = snapshot.edition.week_start;
  const fieldKey = FIELD_BY_KEY[q.category_key] ? q.category_key : DEFAULT_FIELD_KEY;
  const field = FIELD_BY_KEY[fieldKey];
  const names = q.blank_slugs.map((s) => findNameBySlug(snapshot, s)).filter(Boolean);

  const items = names.map((n) => {
    const sources = (n.sources || []).filter((s) => s.question_slug === slug).slice(0, 5);
    const src = sources.length
      ? `<ul class="q-sources">${sources.map((s) => `<li><a href="${attr(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a>${s.title && s.title !== s.domain ? ` <span class="muted">${esc(s.domain)}</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="hint">이 질문에 대한 출처 후보가 없다.</p>';
    return `<section class="q-name">
<h2><a href="${nameHref(n.slug)}">${esc(n.label)}</a></h2>
<p class="hint">최근 4주 AI 답변 ${esc(n.mentions_4w)}번 · ${esc(week)} 주 측정 · ${esc(domainCountText(n))} · ${extLink(genrankEntityUrl(n.slug), 'GenRank.com 이름 원문')}</p>
${src}
<p><a class="secondary" href="${nameHref(n.slug)}">이 이름 준비지 보기</a></p>
</section>`;
  }).join('\n');

  const body = `<nav class="crumbs" aria-label="위치"><a href="/">홈</a> › <a href="${fieldHref(fieldKey)}">${esc(field.name)}</a> › <span aria-current="page">질문</span></nav>
<h1 class="question">${esc(q.text)}</h1>
<p class="q-meta">${esc(q.category_name || field.name)} · ${esc(week)} 주 측정 · <a href="${attr(genrankQuestionUrl(slug))}" target="_blank" rel="noopener noreferrer">GenRank.com 질문 원문 보기</a> · ${extLink(genrankCategoryUrl(q.category_key), 'GenRank.com 분야 원문 보기')}</p>
<p class="lead">이 질문의 AI 답변에 나온 이름 가운데 한국어 위키백과에 문서가 없는 이름이다.</p>
${items}
<p><a class="secondary" href="${fieldHref(fieldKey)}">${esc(field.name)} 분야 전체 보기</a></p>`;

  const meta = pageMeta('question', snapshot, { siteUrl, now, question: q });
  const html = renderLayout({
    meta, snapshot, now, siteUrl, activeField: fieldKey, body, bodyClass: 'page-question',
  });
  return { status: 200, html, title: meta.title, description: meta.description };
}

export function renderAboutPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const week = snapshot.edition.week_start;
  const body = `<article class="doc">
<h1 class="doc-title">이 서비스에 대하여</h1>
<p class="lead">${esc(LOGLINE)}</p>
<p>수요일 밤 10시. 퇴근하고 위키백과 편집 창을 열었는데 쓸 주제가 없다. 그럴 때 여는 서비스다. 보드게임·산·영화처럼 잘 아는 분야를 고르면, AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 한 장씩 보여 준다. 결과는 순위표가 아니라 문서를 쓰기 위한 준비물이다.</p>

<h2 id="workflow">3분 워크플로 — 누가 언제 쓰나</h2>
<table class="data-table persona-table">
<thead><tr><th>쓰는 사람</th><th>여는 순간</th><th>첫 화면에서 하는 일</th><th>3분 뒤 손에 남는 것</th></tr></thead>
<tbody>${PERSONAS.map((p) => `<tr><th scope="row">${esc(p.who)}</th><td data-label="여는 순간">${esc(p.when)}</td><td data-label="첫 화면에서 하는 일">${esc(p.does)}</td><td data-label="3분 뒤 손에 남는 것">${esc(p.keeps)}</td></tr>`).join('')}</tbody>
</table>
<p class="hint">${esc(WORKFLOW_NOTE)}</p>

<h2>이 데이터로만 알 수 있는 3가지</h2>
<p><a href="/insights">이번 주 3가지 발견</a>은 많이 불리는 이름 속의 빈 문서, 분야 사이의 격차, 인용은 많은데 문서가 없는 이름을 근거 링크와 함께 보여 준다. <a href="/insights/report.svg">한 장 요약</a>은 같은 내용을 1080×1350 SVG 한 장에 담은 공유용 그림이다. 숫자는 저장된 스냅샷에서 매번 다시 센다.</p>

<h2>계산 방법</h2>
<p>이 화면의 숫자는 GenRank.com API v2 응답의 원시 횟수를 더한 값과, 이 서비스가 한국어 위키백과·위키데이터에 묻고 판정한 결과다. GenRank.com 점수(score)는 쓰지 않고 표면별 가중치를 곱하지 않는다.</p>
<dl class="defs">
<dt>M(e)</dt><dd>최근 4주 동안 표면(모델)별 답변에서 이름 e가 언급된 횟수(mentions)의 단순 합. 값이 비어 있는 표면은 0으로 바꾸지 않고 합에서 빼며 "일부 표면 값 없음"이라고 적는다.</dd>
<dt>T(e)</dt><dd>표면별 시도 횟수(trials)의 합. 저장만 하고 화면에는 쓰지 않는다.</dd>
<dt>빈 문서</dt><dd>한국어 위키백과에 문서가 없다고 판정한 이름. 판정 결과가 "없음" 또는 "다른 언어판만"인 이름만 센다. "확인 필요"는 빈 문서로 세지 않는다.</dd>
<dt>K(c)</dt><dd>분야 c의 한 주 답변 중 ko.wikipedia.org를 인용한 답변 수. 도메인 상위 50에 없으면 0으로 적지 않고 문장을 뺀다.</dd>
<dt>S(e), D(e)</dt><dd>이름 e가 나온 답변이 인용한 페이지에서 공식 사이트와 위키백과·위키미디어 페이지를 뺀 것의 모음과 서로 다른 도메인 수. "이 이름을 다룬 출처"가 아니라 "이 이름이 나온 답변이 인용한 페이지"다. 홈·분야·이름 화면에 상위 도메인 5곳과 건수를 함께 보여 준다.</dd>
<dt>L(e)</dt><dd>함께 언급된 이름 가운데 한국어 위키백과 문서가 있는 것. 저장한 뒤 새 문서를 링크할 기존 문서다.</dd>
<dt>R(e)</dt><dd>이 제목을 이미 링크하고 있는 한국어 위키백과 일반 문서 수.</dd>
<dt>새로 나온 이름</dt><dd>이번 주와 지난주 ranking 목록의 id 집합을 비교해, 이번 주에 새로 보이면서 빈 문서인 이름. 지난주에 한 번도 나오지 않았다는 뜻은 아니다.</dd>
</dl>
<p>이 서비스가 정한 기준값은 다음과 같으며, 위키백과의 등재 기준이 아니다: 첫 화면 후보 M 5 이상·서로 다른 출처 도메인 2곳 이상, 분야마다 준비지 최대 10개, 이름마다 질문 최대 3개, 이어 줄 문서 최대 5개, 게시 조건 대조 완료 95% 이상.</p>

<h2>문서 유무 판정 규칙</h2>
<ol>
<li>조회 실패·시간 초과·응답 해석 실패 → 확인 필요. 실패를 "없음"으로 바꾸지 않는다.</li>
<li>제목이 동음이의 문서 → 동음이의</li>
<li>제목이 다른 문서로 넘겨짐 → 넘겨주기</li>
<li>제목의 문서가 있음 → 있음</li>
<li>위키데이터에서 이름이나 별칭이 정확히 같은 항목이 한국어판 문서를 가짐 → 있음</li>
<li>정확히 같은 항목이 둘 이상이거나 항목 종류가 사람·기업 → 확인 필요</li>
<li>정확히 같은 항목이 하나이고 다른 언어판 문서만 있음 → 다른 언어판만</li>
<li>비슷한 이름만 있고 정확히 같은 항목이 없음 → 확인 필요</li>
<li>언어판 문서가 없거나 후보 항목이 없음 → 없음</li>
</ol>
<p>비교 전에 유니코드 NFC와 앞뒤·연속 공백을 정리하고, 괄호를 뺀 이름과 띄어쓰기를 없앤 이름도 제목 후보로 함께 묻는다. 문서가 있는데 없다고 말하는 오류를 줄이는 쪽으로 규칙을 정했다.</p>

<h2>갱신과 저장</h2>
<p>보여 주는 데이터는 ${esc(week)} 주 측정 에디션을 저장한 파일(JSON 스냅샷)에서 읽는다. 방문할 때 GenRank.com API를 부르지 않는다. 갱신 스크립트가 <code>GET /runs</code>에서 새 주가 completed가 된 것을 확인한 뒤에만 분야 목록·matrix·rankings·citations·overview·질문 결과를 받아 새 에디션을 만들고, 게시 조건을 통과하면 교체한다. 일요일(KST)에는 호출 코드가 아예 실행되지 않는다. 갱신 결과와 남은 한도는 <a href="/status">상태</a> 화면에 있다.</p>

<h2>출처 표기와 API 약관</h2>
<p>모든 화면과 공유 그림에 <strong>출처: GenRank.com</strong>을 적는다. 이 서비스는 GenRank.com 또는 위키미디어 재단이 만들거나 보증한 서비스가 아니다. GenRank.com 데이터는 API v2 실응답만 쓰고, 지수 561개 분야 중 12개 분야의 상위 이름만 다룬다. 답변 원문(response_text)은 읽지도 저장하지도 않으며, GenRank.com 전체 데이터의 내려받기나 공개 API를 두지 않는다. AI 답변에 나온 횟수는 품질이나 판매 순위가 아니고, 문서를 만들 근거도 되지 않는다. 첫 화면의 찾기 상자는 화면에 이미 나오는 이름·분야·횟수·질문만 담은 색인(<code>/data/search.json</code>)을 읽는다. 이용 조건: <a href="https://www.genrank.com/terms#data-license" target="_blank" rel="noopener noreferrer">GenRank.com 약관</a> · <a href="https://www.genrank.com/api/v2/docs.md" target="_blank" rel="noopener noreferrer">API 문서</a> · <a href="https://www.genrank.com/data" target="_blank" rel="noopener noreferrer">데이터 안내</a></p>

<h2>개인정보</h2>
<p>로그인·회원가입이 없고, 이 서비스의 코드가 만드는 쿠키가 없으며, 분석 도구와 제3자 스크립트·글꼴을 쓰지 않는다. 마지막으로 고른 분야, 준비 중 목록, 편집 체크리스트, 관심 분야, 지난 방문 시각과 그때 본 새 이름은 브라우저의 <code>localStorage</code>에만 저장되고 서버로 보내지 않는다. 준비 중 목록은 화면 위쪽에서 한 번에 지울 수 있다. 준비 시점의 위키백과 재확인 요청에는 이름의 slug만 보내고, 서버가 제목만 위키백과에 묻는다. 접속 처리 과정에서 호스팅 사업자(Cloudflare)가 IP 주소를 다룬다. 위키백과 편집 창을 연 뒤의 계정·IP 처리는 위키백과 정책을 따른다.</p>

<h2>제3자 데이터와 자산</h2>
<table class="data-table">
<thead><tr><th>이름</th><th>쓰는 것</th><th>조건</th></tr></thead>
<tbody>
<tr><td>GenRank.com API v2</td><td>이름, 횟수, 질문, 인용 주소와 제목</td><td>GenRank.com API 약관 · 출처: GenRank.com</td></tr>
<tr><td>한국어 위키백과</td><td>제목, 문서 유무, 가리키는 문서 수 (본문은 가져오지 않음)</td><td>본문 CC BY-SA 4.0 · 제목·링크만 사용</td></tr>
<tr><td>위키데이터</td><td>항목, 별칭, 언어판 링크</td><td>CC0</td></tr>
<tr><td>인용된 외부 페이지</td><td>제목과 주소</td><td>각 저작권자 · 본문과 그림을 싣지 않음</td></tr>
<tr><td>직접 쓴 코드</td><td>—</td><td>MIT (데이터·외부 글꼴·라이브러리에는 적용하지 않음)</td></tr>
</tbody>
</table>
<p>글꼴은 기기에 있는 명조·고딕 글꼴을 우선 쓰고, 외부 글꼴 서버를 부르지 않는다.</p>

<h2>만든 방법</h2>
<p>AI 코딩 도구: Claude (Anthropic) — Claude Code <code>claude-opus-5-6</code> (effort: high). 사용 부위: 기획·요구사항 정리, PRD 작성, 코드 초안·리팩터링, 테스트 작성, 문서·문구 교정. 서비스 안에서는 언어 모델을 호출하지 않으며 문서 본문을 생성하지 않는다. GenRank.com 데이터는 API v2 실응답만 사용하고 수치를 가공하지 않았다. 화면의 횟수는 원시 mentions의 단순 합이며 가중치를 곱하지 않았다. 문서 유무 대조와 도메인 수는 이 서비스의 계산이다. 2차 개선에서 화면에 인용 도메인·페이지·질문·대조 시각을 바로 보이게 하고, 분야·질문·이름마다 GenRank.com 원문 링크를 달았다. 만든 사람: 김진서.</p>
</article>`;
  const meta = pageMeta('about', snapshot, { siteUrl, now });
  const html = renderLayout({ meta, snapshot, now, siteUrl, body, bodyClass: 'page-about' });
  return { status: 200, html, title: meta.title, description: meta.description };
}

export function renderStatusPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl(), envInfo = {}, refreshLog = [] }) {
  const week = snapshot.edition.week_start;
  const names = Object.values(snapshot.names || {});
  const total = names.length;
  const checked = names.filter((n) => n.wiki?.checked_at && n.wiki?.status !== 'needs_check').length;
  const blank = names.filter((n) => isBlankStatus(n.wiki?.status)).length;
  const needsCheck = names.filter((n) => n.wiki?.status === 'needs_check').length;
  const filled = names.filter(isFilledName).length;
  const refresh = snapshot.meta?.genrank_refresh || {};
  const quotaDay = [refresh.quota_day_remaining, refresh.quota_month_remaining]
    .map((v) => (typeof v === 'number' ? v : '—')).join(' / ');
  const logRows = (Array.isArray(refreshLog) ? refreshLog.slice(-5).reverse() : []).map((e) => (
    `<tr><td>${esc(formatKstFull(e.at))}</td><td>${esc(e.status || '')}</td><td>${esc(e.week_start || '')}</td><td>${esc(e.calls ?? '')}</td><td>${esc(e.code || '')}</td></tr>`
  )).join('');

  const body = `<h1 class="doc-title">상태</h1>
<dl class="status-list">
<dt>지금 보이는 측정 주</dt><dd>${esc(week)} 주 측정</dd>
<dt>에디션 상태</dt><dd>${esc(snapshot.edition.state || '')}</dd>
<dt>게시 시각</dt><dd>${esc(formatKstFull(snapshot.edition.published_at))}</dd>
<dt>측정 완료 시각</dt><dd>${esc(formatKstFull(snapshot.edition.run_completed_at))}</dd>
<dt>마지막 위키백과 대조</dt><dd>${esc(formatKstFull(snapshot.meta?.wiki_checked_at))}</dd>
<dt>데이터 출처 모드</dt><dd>${snapshot.mode === 'live' ? 'GenRank.com API v2 응답 저장본' : '가상의 예시 데이터'}</dd>
<dt>GENRANK_API_KEY</dt><dd>${envInfo.keyConfigured ? '설정됨 (값은 표시하지 않는다)' : '설정되지 않음 — 예시 데이터로 보여 준다'}</dd>
<dt>마지막 갱신 결과</dt><dd>${esc(refresh.status || '—')}${refresh.last_code ? ` · ${esc(refresh.last_code)}` : ''}${refresh.last_attempt_at ? ` · ${esc(formatKstFull(refresh.last_attempt_at))}` : ''}</dd>
<dt>남은 호출 (하루 / 한 달)</dt><dd>${esc(quotaDay)}</dd>
</dl>
<h2>이름 집계</h2>
<p>확인한 이름 ${total}개 · 대조 완료 ${checked}개 · 문서 없음 ${blank}개 · 확인 필요 ${needsCheck}개 · 채워짐 ${filled}개</p>
<h2>최근 갱신 기록</h2>
${logRows ? `<table class="status-table"><thead><tr><th>시각</th><th>결과</th><th>주</th><th>호출</th><th>코드</th></tr></thead><tbody>${logRows}</tbody></table>` : '<p class="hint">아직 기록이 없다.</p>'}
<p class="hint">GenRank.com 최신 상태: <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com에서 보기</a> · <a href="https://www.genrank.com/api/v2/docs.md" target="_blank" rel="noopener noreferrer">API 문서</a></p>`;

  const meta = pageMeta('status', snapshot, { siteUrl, now });
  const html = renderLayout({ meta, snapshot, now, siteUrl, body, bodyClass: 'page-status' });
  return { status: 200, html, title: meta.title, description: meta.description };
}

export function renderNotFoundPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const week = snapshot.edition.week_start;
  const blanks = FIELDS.map((f) => ({ f, s: summarizeCategoryNames(namesForField(snapshot, f.key)) }))
    .filter((x) => x.s.blank > 0).slice(0, 3);
  const body = `<article class="doc">
<h1 class="doc-title">찾는 페이지가 없다</h1>
<p class="lead">주소가 바뀌었거나 아직 없는 이름·분야·질문이다. 최근 8개 에디션에 한 번도 나오지 않은 이름은 내린다.</p>
<div class="actions"><a class="primary" href="/">첫 화면으로</a><a class="secondary" href="/f">분야 12개 모두</a></div>
${blanks.length ? `<h2>빈 문서가 있는 분야</h2><ul class="links">${blanks.map((x) => `<li><a href="${fieldHref(x.f.key)}">${esc(x.f.name)}</a> <span class="muted">문서 없는 이름 ${x.s.blank}개</span> · ${fieldSourceLink(x.f.key)}</li>`).join('')}</ul>` : ''}
</article>`;
  const html = renderLayout({
    title: `찾는 페이지가 없다 — ${SITE_NAME}`,
    description: '찾는 페이지가 없다. 첫 화면과 분야 목록으로 안내한다. 출처: GenRank.com',
    canonical: `${siteUrl}/`, ogImage: `${siteUrl}/og/f/${DEFAULT_FIELD_KEY}.svg?v=${week}`,
    snapshot, now, siteUrl, body, bodyClass: 'page-404',
  });
  return { status: 404, html };
}

export function renderErrorPage({ snapshot, now = new Date(), siteUrl = defaultSiteUrl() }) {
  const week = snapshot?.edition?.week_start || '';
  const fallback = snapshot || {
    mode: 'fixture', edition: { week_start: week, published_at: '', week: '' }, names: {}, categories: [], questions: {},
    meta: { genrank_refresh: {} },
  };
  const body = `<article class="doc">
<h1 class="doc-title">화면을 만들지 못했다</h1>
<p class="lead">잠시 뒤 다시 시도한다. 저장된 측정 결과는 그대로 있다.</p>
<div class="actions"><a class="primary" href="/">첫 화면으로</a></div>
</article>`;
  const html = renderLayout({
    title: `화면을 만들지 못했다 — ${SITE_NAME}`,
    description: '화면을 만들지 못했다. 첫 화면으로 안내한다. 출처: GenRank.com',
    canonical: `${siteUrl}/`, ogImage: `${siteUrl}/og/f/${DEFAULT_FIELD_KEY}.svg?v=${week}`,
    snapshot: fallback, now, siteUrl, body, bodyClass: 'page-500',
  });
  return { status: 500, html };
}

export function renderSitemap(snapshot, siteUrl = defaultSiteUrl(), now = new Date()) {
  const base = siteUrl.replace(/\/+$/, '');
  const lastmod = (snapshot.edition.published_at || snapshot.meta?.generated_at || '').slice(0, 10);
  const urls = [];
  const add = (loc) => urls.push(`<url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ''}</url>`);
  add(`${base}/`);
  add(`${base}/f`);
  add(`${base}/insights`);
  add(`${base}/studio`);
  add(`${base}/about`);
  add(`${base}/feed.xml`);
  for (const f of FIELDS) add(`${base}${fieldHref(f.key)}`);
  for (const n of Object.values(snapshot.names || {})) {
    if (n && n.slug && (n.mentions_4w || 0) >= 1) add(`${base}${nameHref(n.slug)}`);
  }
  for (const q of Object.values(snapshot.questions || {})) {
    if (q && Array.isArray(q.blank_slugs) && q.blank_slugs.length > 0) add(`${base}${questionHref(q.slug)}`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function renderRobots(siteUrl = defaultSiteUrl()) {
  const base = siteUrl.replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
}

function wrapText(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const wChars = chars(w);
    const curLen = chars(cur).length;
    if (!cur) {
      if (wChars.length <= maxChars) cur = w;
      else {
        for (let i = 0; i < wChars.length; i += maxChars) lines.push(wChars.slice(i, i + maxChars).join(''));
        cur = lines.pop() || '';
      }
    } else if (curLen + 1 + wChars.length <= maxChars) {
      cur = `${cur} ${w}`;
    } else {
      lines.push(cur);
      if (wChars.length <= maxChars) cur = w;
      else {
        for (let i = 0; i < wChars.length; i += maxChars) lines.push(wChars.slice(i, i + maxChars).join(''));
        cur = lines.pop() || '';
      }
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 5);
}

// 글자 폭 어림값(em). 한글은 1em, 나머지는 0.6em으로 센다.
const textEm = (text) => chars(text).reduce((total, c) => total + (c.codePointAt(0) < 0x1100 ? 0.6 : 1), 0);

// 폭 안에 들어가는 가장 긴 줄로 나누고, 줄 수를 넘기면 줄임표로 끝낸다.
function wrapToWidth(text, { size, width, maxLines = 2 }) {
  const limit = width / size;
  let max = Math.floor(limit / 0.6);
  let lines = wrapText(text, max);
  while (max > limit && lines.some((ln) => textEm(ln) > limit)) {
    max -= 1;
    lines = wrapText(text, max);
  }
  if (lines.length <= maxLines) return lines;
  const last = chars(lines[maxLines - 1]);
  while (textEm(last.join('')) + 1 > limit) last.pop();
  return [...lines.slice(0, maxLines - 1), `${last.join('').trimEnd()}…`];
}

function renderInsightsOgSvg(snapshot) {
  const week = snapshot.edition?.week_start || '';
  const sans = "font-family=\"'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif\"";
  const [first, , third] = buildFacts(snapshot);
  const factsSvg = [first, third].map((fact, i) => (
    wrapToWidth(fact.headline, { size: 32, width: 960 }).map((ln, idx) => (
      `<text x="120" y="${270 + i * 130 + idx * 46}" ${sans} font-size="32" font-weight="600" fill="#17211C">${esc(ln)}</text>`
    )).join('\n')
  )).join(`\n<path d="M120 348h960" stroke="#B9C4BD" stroke-width="1"/>\n`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${attr(`이 데이터로만 알 수 있는 3가지 — ${first.headline}`)}">
<rect width="1200" height="630" fill="#E6ECE8"/>
<rect x="60" y="40" width="1080" height="550" fill="#FCFDFB" stroke="#B9C4BD" stroke-width="1"/>
<text x="120" y="96" ${sans} font-size="24" fill="#4C5A53">아직 없는 문서</text>
<text x="120" y="184" font-family="'Noto Serif KR', 'Apple SD Gothic Neo', 'Malgun Gothic', serif" font-size="62" font-weight="600" fill="#B0281F">이 데이터로만 알 수 있는 3가지</text>
${factsSvg}
<text x="120" y="552" ${sans} font-size="24" fill="#4C5A53">출처: GenRank.com · ${esc(week)} 주 측정</text>
</svg>`;
}

// 이름·분야·질문에 매이지 않는 화면의 공유 그림 문구. 숫자는 스냅샷에서 센다.
const PAGE_OG = {
  fields: (snapshot) => ({
    label: `분야 ${FIELDS.length}개`,
    lines: wrapText(`${FIELDS.length}개 분야에서 한국어 위키백과에 문서가 없는 이름 ${snapshotLedger(snapshot).blank}개`, 26),
  }),
  studio: (snapshot) => {
    const items = studioItems(snapshot);
    return {
      label: '빈칸 스튜디오',
      lines: items.length
        ? [`AI 답변 ${items[0].mentions}번 ↔ 한국어 위키백과 0줄`, `빈 문서 ${items.length}개 중 골라 카드로 만든다`]
        : ['빈 문서를 골라 카드로 만든다'],
    };
  },
  about: () => ({
    label: '이 서비스에 대하여',
    lines: wrapText('이름과 횟수를 계산하는 방법, 문서 유무 판정 규칙, 출처와 개인정보 처리', 26),
  }),
  status: (snapshot) => ({
    label: '상태',
    lines: [
      `측정 주 ${snapshot.edition?.week_start || ''}`,
      `문서 없는 이름 ${snapshotLedger(snapshot).blank}개 · 출처: GenRank.com`,
    ],
  }),
};

export function renderOgSvg(snapshot, kind, slug, { now = new Date(), siteUrl = defaultSiteUrl() } = {}) {
  if (kind === 'insights') return renderInsightsOgSvg(snapshot);
  const week = snapshot.edition?.week_start || '';
  let label = '';
  let lines = [];
  let aria = '';
  if (kind === 'n') {
    const name = findNameBySlug(snapshot, slug);
    if (!name) return null;
    label = name.label;
    const sentence = f1Sentence({
      label: name.label, mentions: name.mentions_4w, status: name.wiki?.status, otherLang: name.wiki?.other_lang,
    });
    lines = wrapText(sentence, 24);
    aria = `${name.label} — 아직 없는 문서`;
  } else if (kind === 'f') {
    const field = FIELD_BY_KEY[slug];
    const cat = categoryByKey(snapshot, slug);
    if (!field || !cat) return null;
    const s = summarizeCategoryNames(namesForField(snapshot, slug));
    label = field.name;
    lines = wrapText(f2Sentence({ total: namesForField(snapshot, slug).length, blank: s.blank }), 26);
    aria = `${field.name}에서 아직 문서가 없는 이름`;
  } else if (kind === 'q') {
    const q = findQuestion(snapshot, slug);
    if (!q || !(q.blank_slugs || []).length) return null;
    label = q.text;
    lines = wrapText(q.text, 22);
    lines = [...lines.slice(0, 2), `문서 없는 이름 ${q.blank_slugs.length}개`];
    aria = `${q.text}의 답에 나온, 문서 없는 이름`;
  } else if (PAGE_OG[kind]) {
    ({ label, lines } = PAGE_OG[kind](snapshot));
    aria = `${label} — ${lines.join(' ')}`;
  } else {
    return null;
  }
  const labelChars = chars(label);
  const labelSize = labelChars.length >= 18 ? 44 : labelChars.length >= 11 ? 56 : 64;
  const labelLines = wrapText(label, labelChars.length >= 18 ? 18 : 14).slice(0, 2);
  const labelSvg = labelLines.map((ln, idx) => (
    `<text x="120" y="${150 + idx * (labelSize + 14)}" font-family="'Noto Serif KR', 'Apple SD Gothic Neo', 'Malgun Gothic', serif" font-size="${labelSize}" font-weight="600" fill="#B0281F">${esc(ln)}</text>`
  )).join('\n');
  const bodyStart = 150 + Math.max(1, labelLines.length) * (labelSize + 14) + 18;
  const bodySvg = lines.map((ln, idx) => (
    `<text x="120" y="${bodyStart + idx * 40}" font-family="'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif" font-size="28" fill="#17211C">${esc(ln)}</text>`
  )).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${attr(aria)}">
<rect width="1200" height="630" fill="#E6ECE8"/>
<rect x="60" y="40" width="1080" height="550" fill="#FCFDFB" stroke="#B9C4BD" stroke-width="1"/>
<text x="120" y="96" font-family="'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif" font-size="24" fill="#4C5A53">아직 없는 문서</text>
${labelSvg}
${bodySvg}
<text x="120" y="552" font-family="'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif" font-size="24" fill="#4C5A53">출처: GenRank.com · ${esc(week)} 주 측정</text>
</svg>`;
}

const byMentions = (a, b) => (b.mentions_4w || 0) - (a.mentions_4w || 0);
const CARD_NAME_SIZES = [132, 116, 100, 88, 76, 66, 58, 50, 42];
const CARD_WIDTH = 864; // 원고면 1080×1350 안쪽 글자 폭
const siteHost = (siteUrl) => siteUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '');
// 긴 주소는 글자를 줄여 원고면 안에 둔다.
const addressSize = (address) => Math.min(28, Math.floor(CARD_WIDTH / textEm(address)));

// 이름이 두 줄 안에 들어가는 가장 큰 글자. 되도록 낱말 가운데서 끊지 않는다.
function fitCardName(label) {
  const longest = Math.max(...label.split(/\s+/).map((w) => chars(w).length));
  const fits = CARD_NAME_SIZES
    .map((size) => ({ size, max: Math.floor(CARD_WIDTH / size) }))
    .map((f) => ({ ...f, lines: wrapText(label, f.max) }))
    .filter((f) => f.lines.length <= 2);
  const best = fits.find((f) => longest <= f.max) || fits[0];
  if (best) return best;
  const size = CARD_NAME_SIZES.at(-1);
  const max = Math.floor(CARD_WIDTH / size);
  const [first, second] = wrapText(label, max);
  return { size, lines: [first, `${chars(second).slice(0, max - 1).join('')}…`] };
}

// 문서가 없는 이름 하나를 원고지 한 장에 적은 공유 카드. 문서가 있거나 단정할 수 없으면 만들지 않는다.
export function renderBlankCardSvg(snapshot, slug, { now = new Date(), siteUrl = defaultSiteUrl() } = {}) {
  const name = findNameBySlug(snapshot, slug);
  if (!name || !isBlankStatus(name.wiki?.status)) return null;
  const week = snapshot.edition?.week_start || '';
  const sans = "font-family=\"'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif\"";
  const serif = "font-family=\"'Noto Serif KR', 'Apple SD Gothic Neo', 'Malgun Gothic', serif\"";
  const facts = blankCardFacts(name);

  const { size, lines } = fitCardName(name.label);
  const step = Math.round(size * 1.18);
  const firstLine = Math.round(345 - ((lines.length - 1) * step) / 2 + size * 0.36);
  const nameSvg = lines.map((ln, idx) => (
    `<text x="108" y="${firstLine + idx * step}" ${serif} font-size="${size}" font-weight="600" fill="#B0281F">${esc(ln)}</text>`
  )).join('\n');

  // 비어 있는 원고지 열 칸 세 줄
  const cell = CARD_WIDTH / 10;
  const gridSvg = [530, 628, 726].map((y) => {
    const bars = Array.from({ length: 9 }, (_, i) => `M${(108 + cell * (i + 1)).toFixed(1)} ${y}v${cell}`).join('');
    return `<rect x="108" y="${y}" width="${CARD_WIDTH}" height="${cell}" fill="none" stroke="#B9C4BD" stroke-width="2"/><path d="${bars}" stroke="#B9C4BD" stroke-width="2"/>`;
  }).join('\n');

  const factsSvg = facts.map((fact, idx) => (
    `<text x="108" y="${914 + idx * 82}" ${sans} font-size="44" font-weight="600" fill="#17211C">${esc(fact)}</text>
<path d="M108 ${940 + idx * 82}h${CARD_WIDTH}" stroke="#B9C4BD" stroke-width="2"/>`
  )).join('\n');

  const address = `${siteHost(siteUrl)}/n/${name.slug}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-label="${attr(`${name.label} — ${facts.join(' · ')}`)}">
<rect width="1080" height="1350" fill="#E6ECE8"/>
<rect x="48" y="48" width="984" height="1254" fill="#FCFDFB" stroke="#B9C4BD" stroke-width="2"/>
<text x="108" y="136" ${sans} font-size="32" fill="#4C5A53">아직 없는 문서</text>
<path d="M108 164h${CARD_WIDTH}" stroke="#17211C" stroke-width="3"/>
${nameSvg}
${gridSvg}
<path d="M126 546v54" stroke="#17211C" stroke-width="4"/>
${factsSvg}
<text x="108" y="1198" ${sans} font-size="28" fill="#4C5A53">출처: GenRank.com · ${esc(week)} 주 측정</text>
<text x="108" y="1244" ${sans} font-size="${addressSize(address)}" fill="#4C5A53">${esc(address)}</text>
</svg>`;
}

// 발견 세 가지를 원고지 한 장에 적은 공유용 요약.
export function renderInsightsReportSvg(snapshot, { now = new Date(), siteUrl = defaultSiteUrl() } = {}) {
  const week = snapshot.edition?.week_start || '';
  const sans = "font-family=\"'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif\"";
  const serif = "font-family=\"'Noto Serif KR', 'Apple SD Gothic Neo', 'Malgun Gothic', serif\"";
  const facts = buildFacts(snapshot);

  const textX = 196; // 번호 오른쪽에서 시작하는 글자
  const width = 108 + CARD_WIDTH - textX;
  const factsSvg = facts.map((fact, i) => {
    const top = 424 + i * 236;
    const headline = wrapToWidth(fact.headline, { size: 35, width });
    const detail = wrapToWidth(fact.detail, { size: 25, width });
    const detailTop = top + 58 + (headline.length - 1) * 47 + 44;
    return [
      `<path d="M108 ${top}h${CARD_WIDTH}" stroke="#B9C4BD" stroke-width="2"/>`,
      `<text x="108" y="${top + 82}" ${serif} font-size="84" font-weight="600" fill="#B0281F">${i + 1}</text>`,
      ...headline.map((ln, idx) => `<text x="${textX}" y="${top + 58 + idx * 47}" ${sans} font-size="35" font-weight="700" fill="#17211C">${esc(ln)}</text>`),
      ...detail.map((ln, idx) => `<text x="${textX}" y="${detailTop + idx * 37}" ${sans} font-size="25" fill="#4C5A53">${esc(ln)}</text>`),
    ].join('\n');
  }).join('\n');

  const address = `${siteHost(siteUrl)}/insights`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-label="${attr(`이 데이터로만 알 수 있는 3가지 — ${facts.map((f) => f.headline).join(' ')}`)}">
<rect width="1080" height="1350" fill="#E6ECE8"/>
<rect x="48" y="48" width="984" height="1254" fill="#FCFDFB" stroke="#B9C4BD" stroke-width="2"/>
<text x="108" y="136" ${sans} font-size="32" fill="#4C5A53">아직 없는 문서 · 이 데이터로만 알 수 있는 3가지</text>
<path d="M108 164h${CARD_WIDTH}" stroke="#17211C" stroke-width="3"/>
<text x="108" y="268" ${serif} font-size="84" font-weight="600" fill="#17211C">AI는 부르는데,</text>
<text x="108" y="372" ${serif} font-size="84" font-weight="600" fill="#17211C">백과사전에는 없다</text>
${factsSvg}
<path d="M108 1142h${CARD_WIDTH}" stroke="#17211C" stroke-width="3"/>
<text x="108" y="1198" ${sans} font-size="28" fill="#4C5A53">출처: GenRank.com · ${esc(week)} 주 측정</text>
<text x="108" y="1244" ${sans} font-size="${addressSize(address)}" fill="#4C5A53">${esc(address)}</text>
</svg>`;
}

const XML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
// XML 1.0이 허용하지 않는 제어 문자는 지운다. 하나라도 남으면 피드 전체를 읽지 못한다.
const escXml = (s) => String(s ?? '')
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
  .replace(/[&<>"']/g, (c) => XML_ENTITIES[c]);

const FEED_FALLBACK_MAX = 20;

// 이번 주 새로 나온 이름. 없으면 준비할 수 있는 빈 문서를 답변 횟수 순으로 대신 보낸다.
function feedNames(snapshot) {
  const fresh = newNamesOf(snapshot);
  if (fresh.length) return fresh;
  return Object.values(snapshot.names || {}).filter(canPrepare).sort(byMentions).slice(0, FEED_FALLBACK_MAX);
}

function feedStatusText(status) {
  if (isBlankStatus(status)) return '한국어 위키백과 문서 없음';
  return isDocumented(status) ? '한국어 위키백과 문서 생김' : '한국어 위키백과 문서 유무 확인 필요';
}

export function renderFeedXml(snapshot, { now = new Date(), siteUrl = defaultSiteUrl() } = {}) {
  const base = siteUrl.replace(/\/+$/, '');
  const items = feedNames(snapshot).map((name) => {
    const { label, mentions_4w: mentions, wiki } = name;
    const status = feedStatusText(wiki?.status);
    const title = `${label} — ${mentions >= 1 ? `AI 답변 ${mentions}번 · ` : ''}${status}`;
    const sentence = mentions >= 1 ? f1Sentence({ label, mentions, status: wiki?.status }) : `${label}: ${status}.`;
    const link = escXml(`${base}${nameHref(name.slug)}`);
    return `<item>
<title>${escXml(title)}</title>
<link>${link}</link>
<guid isPermaLink="true">${link}</guid>
<description>${escXml(`${sentence} 출처: GenRank.com`)}</description>
</item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xml:lang="ko"><channel>
<title>아직 없는 문서 — 이번 주 빈칸</title>
<link>${escXml(`${base}/`)}</link>
<description>AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 매주 골라 보낸다. 출처: GenRank.com</description>
<language>ko</language>
<lastBuildDate>${now.toUTCString()}</lastBuildDate>
${items.join('\n')}
</channel></rss>
`;
}

// 첫 화면 찾기 상자가 읽는 색인. 화면에 이미 나오는 값만 담는다.
export function renderSearchIndex(snapshot) {
  const names = Object.values(snapshot.names || {}).filter((n) => n && n.slug).sort(byMentions).map((name) => {
    const status = name.wiki?.status;
    const blank = isBlankStatus(status);
    return {
      slug: name.slug,
      label: name.label,
      fieldKey: name.category_key,
      field: FIELD_BY_KEY[name.category_key]?.name || '',
      mentions: name.mentions_4w ?? null,
      domains: sourceDomainCount(name),
      blank,
      // 단정할 수 없는 이름을 '문서 있음'으로 보이지 않게 따로 표시한다.
      ...(!blank && !isDocumented(status) ? { unsure: true } : {}),
    };
  });
  const questions = Object.values(snapshot.questions || {})
    .filter((q) => q && Array.isArray(q.blank_slugs) && q.blank_slugs.length > 0)
    .map((q) => ({ slug: q.slug, text: q.text, blankCount: q.blank_slugs.length }));
  return JSON.stringify({ names, questions });
}
