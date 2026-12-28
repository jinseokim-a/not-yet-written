// 횟수 합계. 값이 없는 칸(null)은 0으로 바꾸지 않고 합에서 뺀다.
import { isBlankStatus } from './match.mjs';

export function sumCells(cells, key = 'mentions') {
  let sum = 0;
  let present = 0;
  let missing = 0;
  for (const cell of cells ?? []) {
    const v = cell?.[key];
    if (Number.isFinite(v)) {
      sum += v;
      present += 1;
    } else {
      missing += 1;
    }
  }
  return { value: present === 0 ? null : sum, missing, present };
}

export function rowCounts(row) {
  const mentions = sumCells(row?.cells, 'mentions');
  const trials = sumCells(row?.cells, 'trials');
  return {
    mentions: mentions.value,
    trials: trials.value,
    partial: mentions.missing > 0 || trials.missing > 0,
  };
}

const rowName = (row) => String(row.name ?? row.label ?? '');

export function pickTopByM(rows) {
  return rows
    .filter((r) => r.mentions !== null && r.mentions !== undefined)
    .sort((a, b) => {
      if (a.mentions !== b.mentions) return b.mentions - a.mentions;
      const [x, y] = [rowName(a), rowName(b)];
      return x < y ? -1 : x > y ? 1 : 0;
    });
}

// 항목은 { status } 또는 스냅샷 이름({ wiki: { status } }) 모양을 받는다.
export function summarizeCategoryNames(names) {
  const statuses = names.map((n) => n.status ?? n.wiki?.status);
  const count = (s) => statuses.filter((x) => x === s).length;
  return {
    total: statuses.length,
    blank: statuses.filter(isBlankStatus).length,
    otherLangOnly: count('other_lang_only'),
    needsCheck: count('needs_check'),
    exists: count('exists'),
  };
}
