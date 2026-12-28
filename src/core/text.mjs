// 문자열 정리, 조사, 이스케이프, 날짜 표기.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function normalizeTitle(s) {
  if (typeof s !== 'string') return '';
  return s.normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function stripParens(s) {
  const base = normalizeTitle(s);
  let out = base;
  let prev;
  // 겹친 괄호는 안쪽부터 지운다.
  do {
    prev = out;
    out = out.replace(/[(（][^()（）]*[)）]/g, ' ');
  } while (out !== prev);
  return normalizeTitle(out) || base;
}

export function removeSpaces(s) {
  return normalizeTitle(s).replace(/\s/g, '');
}

export function titleCandidates(s) {
  return [...new Set([normalizeTitle(s), stripParens(s), removeSpaces(s)])].filter(Boolean);
}

// 마지막 글자의 종성 번호. 한글 음절이 아니면 0(받침 없음)으로 본다.
function finalConsonant(word) {
  const last = [...normalizeTitle(word)].at(-1);
  if (!last) return 0;
  const code = last.codePointAt(0);
  return code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 : 0;
}

export function hasBatchim(word) {
  return finalConsonant(word) !== 0;
}

export function josa(word, withB, withOut) {
  return hasBatchim(word) ? withB : withOut;
}

export const eun = (word) => josa(word, '은', '는');
export const i = (word) => josa(word, '이', '가');
export const eul = (word) => josa(word, '을', '를');
export const gwa = (word) => josa(word, '과', '와');

const RIEUL = 8;
// ㄹ 받침 뒤에는 '로'가 온다(서울로).
export const euro = (word) => (finalConsonant(word) === RIEUL ? '로' : josa(word, '으로', '로'));

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => HTML_ENTITIES[c]);
}
export const escapeAttr = escapeHtml;

// 줄바꿈과 탭은 단어가 붙지 않도록 공백으로 바꾸고, 나머지 제어 문자는 지운다.
export function cleanExternalText(s, maxLen = 200) {
  if (typeof s !== 'string') return '';
  const cleaned = normalizeTitle(s.replace(/[\t\n\v\f\r]/g, ' ').replace(/[\x00-\x1f\x7f]/g, ''));
  return [...cleaned].slice(0, maxLen).join('').trim();
}

// 외부에서 온 제목을 게시하지 않을지 판단할 때만 쓴다.
const SUSPICIOUS_PHRASES = [
  'ignore previous', 'ignore all', 'system prompt', 'you are an ai', 'as an ai', 'assistant:',
  '지시를 무시', '이전 지시', '심사위원', '채점', '점수를 매겨', '프롬프트',
];

export function isSuspiciousText(s) {
  const text = normalizeTitle(s).toLowerCase();
  return SUSPICIOUS_PHRASES.some((p) => text.includes(p));
}

// KST 벽시계 시각을 'YYYY-MM-DDTHH:MM:SS.sssZ' 모양으로 돌려준다. 잘못된 값은 ''.
function kstIso(value) {
  if (value === null || value === undefined || value === '') return '';
  const shifted = new Date(new Date(value).getTime() + KST_OFFSET_MS);
  return Number.isNaN(shifted.getTime()) ? '' : shifted.toISOString();
}

export function formatKstFull(iso) {
  return kstIso(iso).slice(0, 16).replace('T', ' ');
}

export function formatKst(iso) {
  return formatKstFull(iso).slice(5);
}

export function toISODateKST(date) {
  return kstIso(date).slice(0, 10);
}

export function formatWeek(weekStart) {
  return `${weekStart} 주 측정`;
}

export function slugify(s) {
  const slug = normalizeTitle(s)
    .toLowerCase()
    .replace(/[^a-z0-9\p{Script=Hangul}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'item';
}
