// 화면에 보여 줄 근거(인용 도메인·페이지 종류·대조 결과)를 스냅샷에서 센다. 모두 순수 함수다.
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { isBlankStatus } from './match.mjs';

const TYPE_LABELS = new Map([
  ['community', '커뮤니티'],
  ['shopping', '쇼핑'],
  ['portal', '포털'],
  ['social', '소셜'],
  ['reference', '참고 자료'],
  ['media', '언론·매체'],
  ['directory', '목록·디렉터리'],
  ['public', '공공'],
  ['other', '기타'],
]);
const SELF_DOMAIN = 'genrank.com';

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const list = (v) => (Array.isArray(v) ? v : []);
const isBlankName = (name) => isBlankStatus(name?.wiki?.status);
const hasBlankNames = (question) => list(question?.blank_slugs).length > 0;

function tally(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts];
}

export function sourceDomainCount(name) {
  if (typeof name?.source_domain_count === 'number') return name.source_domain_count;
  if (Array.isArray(name?.source_domains)) return name.source_domains.length;
  return new Set(list(name?.sources).map((s) => s.domain)).size;
}

export function sourceDomainCounts(sources) {
  return tally(list(sources).map((s) => s.domain).filter(Boolean))
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || byText(a.domain, b.domain));
}

export function sourceHostCounts(sources, max = 5) {
  return sourceDomainCounts(sources).slice(0, max);
}

// 모르는 종류는 따로 두지 않고 기타(other)에 합친다.
export function sourceTypeCounts(sources) {
  return tally(list(sources).map((s) => (TYPE_LABELS.has(s.type) ? s.type : 'other')))
    .map(([type, count]) => ({ type, label: TYPE_LABELS.get(type), count }))
    .sort((a, b) => b.count - a.count || byText(a.type, b.type));
}

function namesOfField(snapshot, key) {
  const cat = list(snapshot?.categories).find((c) => c.key === key);
  return list(cat?.name_ids).map((id) => snapshot.names?.[id]).filter(Boolean);
}

export function blankNamesForField(snapshot, key) {
  return namesOfField(snapshot, key).filter(isBlankName);
}

export function questionsForField(snapshot, key) {
  return Object.values(snapshot?.questions ?? {}).filter((q) => q.category_key === key && hasBlankNames(q));
}

// 같은 분야에서 문서가 있는 이름 가운데, 이 이름보다 AI 답변에 덜 나온 이름을 센다.
export function documentedPeers(snapshot, key, name) {
  const documented = namesOfField(snapshot, key)
    .filter((n) => n.wiki?.status === 'exists' && Number.isFinite(n.mentions_4w));
  const fewer = documented.filter((n) => n.mentions_4w < name.mentions_4w);
  return { documented: documented.length, fewer: fewer.length };
}

const countWithSources = (names) => (
  names.filter((n) => sourceDomainCount(n) >= THRESHOLDS.MIN_SOURCE_DOMAINS).length
);

export function fieldLedger(snapshot, key) {
  const blanks = blankNamesForField(snapshot, key);
  return {
    total: namesOfField(snapshot, key).length,
    blank: blanks.length,
    withSources: countWithSources(blanks),
    questions: questionsForField(snapshot, key).length,
  };
}

export function snapshotLedger(snapshot) {
  const names = Object.values(snapshot?.names ?? {});
  const blanks = names.filter(isBlankName);
  const sources = blanks.flatMap((n) => list(n.sources));
  return {
    fields: list(snapshot?.categories).length,
    total: names.length,
    blank: blanks.length,
    withSources: countWithSources(blanks),
    newNames: list(snapshot?.new_name_ids).filter((id) => snapshot.names?.[id]).length,
    filled: list(snapshot?.filled_name_ids).length,
    questions: Object.values(snapshot?.questions ?? {}).filter(hasBlankNames).length,
    sourcePages: sources.length,
    sourceDomains: sourceDomainCounts(sources).length,
  };
}

// 많이 인용된 도메인부터 한 건씩 고르고, 모자라면 같은 도메인의 다른 페이지로 채운다. genrank.com은 맨 뒤에 둔다.
export function pickEvidenceSources(name, max = 5) {
  const sources = list(name?.sources);
  const others = sources.filter((s) => s.domain !== SELF_DOMAIN);
  const first = sourceDomainCounts(others).map(({ domain }) => others.find((s) => s.domain === domain));
  const rest = others.filter((s) => !first.includes(s));
  return [...first, ...rest, ...sources.filter((s) => s.domain === SELF_DOMAIN)].slice(0, max);
}
