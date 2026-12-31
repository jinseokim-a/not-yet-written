// 빈 문서 역설 리포트: 저장된 스냅샷에서 바로 세는 발견 세 가지. 모두 순수 함수다.
import { FIELD_BY_KEY } from '../../config/fields.mjs';
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { summarizeCategoryNames } from './count.mjs';
import { snapshotLedger, sourceDomainCount } from './evidence.mjs';
import { isBlankStatus } from './match.mjs';
import { GENRANK_HOME_URL, genrankCategoryUrl, genrankEntityUrl } from './skeleton.mjs';
import { eun } from './text.mjs';

const TOP_COUNT = 5;
const MANY_DOMAINS = 5;
const GENRANK_LABEL = 'GenRank.com에서 보기';

const list = (v) => (Array.isArray(v) ? v : []);
const sum = (values) => values.reduce((total, v) => total + v, 0);
const round1 = (n) => Math.round(n * 10) / 10;
const percent = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : 0);
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isBlankName = (name) => isBlankStatus(name.wiki?.status);
const isDocumentedName = (name) => name.wiki?.status === 'exists' || name.wiki?.status === 'redirect';

// 횟수를 모르는 이름은 0번으로 치지 않고 순위에서 뺀다.
const rankByMentions = (names) => names
  .filter((n) => Number.isFinite(n.mentions_4w))
  .sort((a, b) => b.mentions_4w - a.mentions_4w || byText(String(a.label), String(b.label)));

const namesOf = (snapshot) => Object.values(snapshot?.names ?? {}).filter(Boolean);
const namesOfCategory = (snapshot, cat) => (
  list(cat?.name_ids).map((id) => snapshot.names?.[id]).filter(Boolean)
);

const topEntry = (name) => ({
  slug: name.slug,
  label: name.label,
  mentions: name.mentions_4w,
  domains: sourceDomainCount(name),
  pages: list(name.sources).length,
  categoryKey: name.category_key,
  categoryName: FIELD_BY_KEY[name.category_key]?.name || '',
});

function rateOfField(snapshot, cat) {
  const names = namesOfCategory(snapshot, cat);
  const { total, blank } = summarizeCategoryNames(names);
  const [first] = rankByMentions(names.filter(isBlankName));
  return {
    key: cat.key,
    name: FIELD_BY_KEY[cat.key]?.name || cat.name,
    total,
    blank,
    rate: percent(blank, total),
    topBlankSlug: first?.slug ?? null,
    topBlankLabel: first?.label ?? null,
  };
}

export function computeInsights(snapshot) {
  const names = namesOf(snapshot);
  const blankNames = names.filter(isBlankName);
  const ledger = snapshotLedger(snapshot);
  const mentionsOf = (items) => sum(items.map((n) => n.mentions_4w).filter(Number.isFinite));
  const mentionsAll = mentionsOf(names);
  const mentionsBlank = mentionsOf(blankNames);

  const ranked = rankByMentions(names);
  const blanksWithin = (n) => ranked.slice(0, n).filter(isBlankName).length;
  const rankIndex = ranked.findIndex(isBlankName);
  const top = ranked.filter(isBlankName).slice(0, TOP_COUNT).map(topEntry);

  const fieldRates = list(snapshot?.categories)
    .map((cat) => rateOfField(snapshot, cat))
    .filter((f) => f.total > 0)
    .sort((a, b) => b.rate - a.rate || byText(a.name, b.name));
  const high = fieldRates[0] ?? null;
  const low = fieldRates.at(-1) ?? null;

  return {
    week: snapshot?.edition?.week_start ?? '',
    total: names.length,
    blanks: blankNames.length,
    blankRate: percent(blankNames.length, names.length),
    fields: ledger.fields,
    questions: ledger.questions,
    newCount: ledger.newNames,
    filledCount: ledger.filled,
    otherLangOnly: summarizeCategoryNames(names).otherLangOnly,
    mentionsAll,
    mentionsBlank,
    mentionsBlankShare: percent(mentionsBlank, mentionsAll),
    top,
    topBlank: top[0] ?? null,
    topBlankRank: rankIndex >= 0 ? rankIndex + 1 : null,
    top20Blank: blanksWithin(20),
    top50Blank: blanksWithin(50),
    top100Blank: blanksWithin(100),
    withSources: ledger.withSources,
    with5: blankNames.filter((n) => sourceDomainCount(n) >= MANY_DOMAINS).length,
    sourcePages: ledger.sourcePages,
    sourceDomains: ledger.sourceDomains,
    domainsTotal: sum(blankNames.map(sourceDomainCount)),
    fieldRates,
    high,
    low,
    gap: high ? round1(high.rate - low.rate) : 0,
  };
}

const inner = (label, href) => ({ label, href, external: false });
const genrank = (href) => ({ label: GENRANK_LABEL, href, external: true });

// 상위 20개 안에 빈 문서가 없는 주에는 상위 100개로 넓혀 말한다.
const isInTop20 = ({ topBlank, topBlankRank }) => Boolean(topBlank) && topBlankRank <= 20;
const rankSubject = (insights) => (
  isInTop20(insights)
    ? `AI가 가장 자주 부르는 이름 20개 중 ${insights.top20Blank}개`
    : `AI가 많이 부르는 이름 100개 중 ${insights.top100Blank}개`
);

function rankFact(insights) {
  const { topBlank, top100Blank } = insights;
  const headline = `${rankSubject(insights)}가 한국어 위키백과에 없다.`;
  if (!topBlank) {
    return {
      headline,
      detail: '이번 주 스냅샷에는 답변 횟수를 셀 수 있는 빈 문서가 0개다.',
      evidence: [inner('분야 전체', '/f'), genrank(GENRANK_HOME_URL)],
    };
  }
  return {
    headline,
    detail: `1위 ${topBlank.label} — 최근 4주 AI 답변 ${topBlank.mentions}번 · 인용 도메인 ${topBlank.domains}곳 · 한국어 위키백과 문서 0개.${isInTop20(insights) ? ` 상위 100개로 넓히면 ${top100Blank}개다.` : ''}`,
    evidence: [
      inner(`${topBlank.label} 이름 페이지`, `/n/${encodeURIComponent(topBlank.slug)}`),
      genrank(genrankEntityUrl(topBlank.slug)),
    ],
  };
}

// 빈 문서가 0개여도 '확인 필요'나 동음이의가 섞여 있으면 모두 문서가 있다고 단정하지 않는다.
function lowFieldText(snapshot, low) {
  const subject = `${low.name}${eun(low.name)}`;
  if (low.blank > 0) return `${subject} ${low.rate}%만 비었다`;
  const cat = snapshot.categories.find((c) => c.key === low.key);
  return namesOfCategory(snapshot, cat).every(isDocumentedName)
    ? `${subject} ${low.total}개 모두 문서가 있다`
    : `${subject} ${low.total}개 중 빈 문서가 하나도 없다`;
}

function fieldFact(snapshot, { high, low, gap }) {
  if (!high) {
    return {
      headline: '분야별 빈 문서 비율을 셀 이름이 아직 0개다',
      detail: '분야마다 확인한 이름이 생기면 가장 많이 빈 분야와 가장 적게 빈 분야를 견준다.',
      evidence: [inner('분야 전체', '/f'), genrank(GENRANK_HOME_URL)],
    };
  }
  const share = (f) => `${f.name} ${f.rate}%(${f.blank}/${f.total})`;
  const links = (f) => [
    inner(`${f.name} 분야 페이지`, `/f/${encodeURIComponent(f.key)}`),
    genrank(genrankCategoryUrl(f.key)),
  ];
  return {
    headline: `${high.name}${eun(high.name)} ${high.total}개 중 ${high.blank}개가 비었는데, ${lowFieldText(snapshot, low)}`,
    detail: `분야별 빈 문서 비율 — ${share(high)} vs ${share(low)}. 격차 ${gap}%p.`,
    evidence: [...links(high), ...links(low)],
  };
}

const citationFact = ({ blanks, mentionsBlank, sourceDomains, sourcePages, withSources, with5 }) => ({
  headline: `문서 없는 이름 ${blanks}개는 AI 답변에 ${mentionsBlank}번 불렸고, ${sourceDomains}개 도메인에서 인용됐다.`,
  detail: `인용 페이지 ${sourcePages}개를 모았지만 한국어 위키백과 문서는 0개다. 도메인 ${THRESHOLDS.MIN_SOURCE_DOMAINS}곳 이상 ${withSources}개 · ${MANY_DOMAINS}곳 이상 ${with5}개.`,
  evidence: [inner('이번 주 3가지 발견 페이지', '/insights'), genrank(GENRANK_HOME_URL)],
});

export function buildFacts(snapshot) {
  const insights = computeInsights(snapshot);
  return [rankFact(insights), fieldFact(snapshot, insights), citationFact(insights)]
    .map((fact, idx) => ({ id: `fact-${idx + 1}`, kicker: `발견 ${idx + 1}`, ...fact }));
}

// 그대로 붙여 넣을 수 있는 한 줄. 외부에서 온 이름에 줄바꿈이 있어도 한 줄로 만든다.
export function shareQuote(snapshot) {
  const insights = computeInsights(snapshot);
  const { topBlank, total, blanks, week } = insights;
  const source = `출처: GenRank.com · ${week} 주 측정`;
  const quote = topBlank
    ? `${rankSubject(insights)}는 한국어 위키백과에 없다. 1위 ${topBlank.label} — AI 답변 ${topBlank.mentions}번 · 인용 도메인 ${topBlank.domains}곳 · 문서 0개. ${source}`
    : `AI 답변에 나온 이름 ${total}개 중 ${blanks}개는 한국어 위키백과에 문서가 없다. ${source}`;
  return quote.replace(/\s+/g, ' ');
}
