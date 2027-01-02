// 빈칸 스튜디오의 목록: 답변에 나온 빈 문서를 많이 불린 순으로 고른다. 순수 함수다.
import { FIELD_BY_KEY } from '../../config/fields.mjs';
import { paradoxQuote } from './copy.mjs';
import { sourceDomainCount } from './evidence.mjs';
import { isBlankStatus } from './match.mjs';
import { genrankEntityUrl } from './skeleton.mjs';

const calledBlanks = (snapshot) => Object.values(snapshot?.names || {})
  .filter((n) => isBlankStatus(n.wiki?.status) && (n.mentions_4w || 0) >= 1);

export const studioTotal = (snapshot) => calledBlanks(snapshot).length;

// 조사(을·를)와 원문 주소 규칙을 브라우저에서 다시 만들지 않도록 문장과 주소를 항목에 담는다.
export function studioItems(snapshot, { max = 60 } = {}) {
  const week = snapshot?.edition?.week_start || '';
  return calledBlanks(snapshot)
    .map((n) => ({
      slug: n.slug,
      label: n.label,
      mentions: n.mentions_4w,
      // 출처 후보를 아직 받지 않은 이름은 0곳으로 적지 않고 null로 둔다.
      domains: n.sources_checked === false && !(n.sources || []).length ? null : sourceDomainCount(n),
      fieldKey: n.category_key,
      fieldName: FIELD_BY_KEY[n.category_key]?.name || n.category_key,
      quote: paradoxQuote(n, week),
      source: genrankEntityUrl(n.slug),
    }))
    .sort((a, b) => b.mentions - a.mentions || (b.domains ?? 0) - (a.domains ?? 0) || a.label.localeCompare(b.label, 'ko'))
    .slice(0, max);
}
