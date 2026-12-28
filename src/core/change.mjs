// 주간 변화: 새로 나온 이름과 문서가 생긴 이름.
import { isBlankStatus } from './match.mjs';

export function majorVersion(v) {
  return v === null || v === undefined ? '' : String(v).trim().split('.')[0];
}

export function majorChanged(a, b) {
  const x = majorVersion(a);
  const y = majorVersion(b);
  return x !== '' && y !== '' && x !== y;
}

export function computeNew({ currentIds, previousIds, blankIds, methodologyPrev, methodologyCur }) {
  if (!Array.isArray(previousIds) || previousIds.length === 0 || majorChanged(methodologyPrev, methodologyCur)) {
    return { comparable: false, newIds: [] };
  }
  const current = new Set(currentIds);
  const previous = new Set(previousIds);
  return { comparable: true, newIds: blankIds.filter((id) => current.has(id) && !previous.has(id)) };
}

export function computeFilled(prevStatusById, curStatusById) {
  return Object.keys(curStatusById ?? {}).filter((id) => (
    isBlankStatus(prevStatusById?.[id]) && ['exists', 'redirect'].includes(curStatusById[id])
  ));
}
