// 화면 주소를 만들고, 스냅샷에서 그 주소가 가리키는 이름·분야·질문을 찾는다. 모두 순수 함수다.
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { sourceDomainCount } from './evidence.mjs';
import { isBlankStatus } from './match.mjs';

export const nameHref = (slug) => `/n/${encodeURIComponent(slug)}`;
export const fieldHref = (key) => `/f/${encodeURIComponent(key)}`;
export const questionHref = (slug) => `/q/${encodeURIComponent(slug)}`;
export const cardHref = (slug) => `/card/${encodeURIComponent(slug)}.svg`;

export function namesForField(snapshot, key) {
  const cat = snapshot.categories.find((c) => c.key === key);
  if (!cat) return [];
  return (cat.name_ids || []).map((id) => snapshot.names[id]).filter(Boolean);
}

export function categoryByKey(snapshot, key) {
  return snapshot.categories.find((c) => c.key === key) || null;
}

export function findNameBySlug(snapshot, slug) {
  const names = snapshot.names || {};
  for (const id of Object.keys(names)) {
    if (names[id].slug === slug) return names[id];
  }
  return null;
}

export function findQuestion(snapshot, slug) {
  return snapshot.questions?.[slug] || null;
}

export function selectFirstScreenName(snapshot, fieldKey, { afterSlug = null } = {}) {
  const names = namesForField(snapshot, fieldKey);
  if (!names.length) return null;
  const eligible = (n) => isBlankStatus(n.wiki?.status)
    && (n.mentions_4w || 0) >= THRESHOLDS.FIRST_SCREEN_MIN_M
    && sourceDomainCount(n) >= THRESHOLDS.MIN_SOURCE_DOMAINS;
  const eligibleNames = names.filter(eligible);
  if (!eligibleNames.length) return null;

  let pool = eligibleNames;
  if (afterSlug) {
    const pos = names.findIndex((n) => n.slug === afterSlug);
    if (pos >= 0) {
      for (let step = 1; step <= names.length; step += 1) {
        const n = names[(pos + step) % names.length];
        if (eligible(n)) {
          pool = [n, ...eligibleNames.filter((x) => x.slug !== n.slug)];
          break;
        }
      }
    }
  }
  const hand = pool.find((n) => n.wiki?.checked_by_hand);
  if (hand) return { name: hand, autoChecked: false };
  return { name: pool[0], autoChecked: true };
}
