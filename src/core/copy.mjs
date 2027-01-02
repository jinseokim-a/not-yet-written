// 화면 문구. 모든 함수는 순수 함수다.
import { eul, eun, formatWeek } from './text.mjs';
import { isBlankStatus } from './match.mjs';
import { sourceDomainCount } from './evidence.mjs';

export const SITE_NAME = '아직 없는 문서';
export const TAGLINE = 'AI는 부르는데 백과사전에는 없는 이름';
export const LOGLINE = 'AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름을 찾아, 오늘 밤 첫 문서를 쓸 준비물을 만든다.';
export const SOURCE_LABEL = '출처: GenRank.com';
export const CALC_NOTE = '횟수 합계와 문서 유무 대조는 이 서비스의 계산이다.';
export const SOURCE_DISCLAIMER = '횟수 합계와 문서 유무 대조는 이 서비스의 계산이다. GenRank.com과 위키미디어 재단이 만들거나 보증한 서비스가 아니다.';
export const CAUTION_NOTE = 'AI 답변에 나왔다는 것은 문서를 만들 근거가 되지 않는다. 독립된 출처가 충분한지 직접 읽고 판단한다. 이 이름과 이해관계가 있다면 직접 만들지 않는다.';

export const filledSentence = (label) => `${label} 문서가 생겼다.`;

export function f1Sentence({ label, mentions, status }) {
  if (status === 'exists' || status === 'redirect') return filledSentence(label);
  const first = `${label}${eun(label)} 최근 4주 AI 답변에 ${mentions}번 나왔다.`;
  // 동음이의처럼 단정할 수 없는 상태는 모두 확인 필요로 말한다.
  if (!isBlankStatus(status)) return `${first} 한국어 위키백과 문서 유무는 확인이 더 필요하다.`;
  const second = status === 'other_lang_only'
    ? '다른 언어판에는 있지만 한국어 위키백과에는 아직 문서가 없다.'
    : '한국어 위키백과에는 아직 문서가 없다.';
  return `${first} ${second}`;
}

export const f2Sentence = ({ total, blank }) => (
  `이 분야에서 확인한 이름 ${total}개 중 ${blank}개는 한국어 위키백과에 문서가 없다.`
);
export const needsCheckNote = (n) => (n >= 1 ? `확인 필요 ${n}개` : '');

// F3~F5는 값이 1 이상일 때만 문장을 만든다. 모르는 값(null)을 0으로 적지 않는다.
export const f3Sentence = ({ k }) => (k >= 1 ? `같은 분야의 답변 ${k}개가 위키백과를 인용했다.` : '');
export const f4Sentence = ({ d }) => (
  d >= 1 ? `이 이름이 나온 답변은 공식 사이트와 위키백과를 빼고 ${d}개 도메인을 인용했다.` : ''
);
export const f5Sentence = ({ r }) => (
  r >= 1 ? `이미 한국어 위키백과 문서 ${r}개가 이 제목을 링크하고 있다.` : ''
);

// 이름을 고른 세 조건. 모르는 값은 0으로 적지 않고 항목째 뺀다.
export function blankAxisTerms({ mentions, domains, status }) {
  if (!isBlankStatus(status)) return [];
  return [
    mentions >= 1 && { label: 'AI 답변', value: `${mentions}번` },
    domains >= 1 && { label: '인용 도메인', value: `${domains}곳` },
    { label: status === 'other_lang_only' ? '한국어 위키백과' : '위키백과', value: '문서 없음', blank: true },
  ].filter(Boolean);
}

// 횟수를 아는 빈 문서에만 두 숫자를 맞대어 보인다.
export const hasParadox = (name) => isBlankStatus(name?.wiki?.status) && name.mentions_4w >= 1;
export const paradoxLabel = (mentions) => `AI 답변 ${mentions}번, 한국어 위키백과 0줄`;
// 그대로 붙여 넣을 수 있는 한 줄. 조사는 이름 끝의 문장 부호를 뺀 글자에 맞춘다(스팟 잇! → 을).
export function paradoxQuote(name, week) {
  if (!hasParadox(name)) return '';
  const { label, mentions_4w: mentions } = name;
  const domains = sourceDomainCount(name);
  const spoken = label.replace(/[^\p{L}\p{N}]+$/u, '');
  const source = [
    domains >= 1 && `인용 도메인 ${domains}곳`, SOURCE_LABEL, formatWeek(week),
  ].filter(Boolean).join(' · ');
  return `AI는 ${label}${eul(spoken)} ${mentions}번 말했는데, 한국어 위키백과는 0줄이다. ${source}`.replace(/\s+/g, ' ');
}

// 횟수는 4주 합계, 인용 페이지는 한 주의 값이라 기간을 나눠 적는다.
export const contrastSentence = ({ mentions, week, pages, domains }) => (
  mentions >= 1 && pages >= 1
    ? `최근 4주 AI 답변이 ${mentions}번 불렀고, ${week} 주에 이 이름이 나온 답변은 페이지 ${pages}개(도메인 ${domains}곳)를 인용했다.`
    : ''
);
export const zeroArticleSentence = () => '그런데 한국어 위키백과 문서는 0개다.';
export const peerSentence = ({ field, documented, fewer }) => {
  if (fewer < 1) return '';
  const count = fewer === documented ? `${documented}개 모두` : `${documented}개 중 ${fewer}개`;
  return `${field} 분야에서 이미 문서가 있는 이름 ${count}보다 AI 답변에 더 자주 나왔다.`;
};
export const gapSentence = ({ total, withSources, minDomains }) => (
  withSources >= 1
    ? `확인한 이름 ${total}개 중 ${withSources}개는 답변이 인용한 도메인이 ${minDomains}곳 이상인데 한국어 위키백과에는 문서가 없다.`
    : ''
);

export const flowSteps = ({ checkedAt, pages, sections }) => [
  { title: '빈칸 확인', detail: checkedAt ? `${checkedAt} 대조, 문서 없음` : '대조 결과 문서 없음' },
  { title: '출처 읽고 고르기', detail: `인용 페이지 ${pages}개 중 읽은 것만 체크` },
  { title: '뼈대 복사·편집 창', detail: `문단 제목 ${sections}개가 든 뼈대를 붙여 넣기` },
];

// 소개 화면과 README가 같은 문장을 쓴다(tests/render.test.mjs가 대조한다).
export const PERSONAS = Object.freeze([
  {
    who: '위키 편집자',
    when: '수요일 밤 10시, 퇴근 뒤 위키백과 편집 창을 열었는데 쓸 주제가 없을 때',
    does: '분야를 고르고 이름 위의 세 값을 본 뒤 「이 문서 준비하기」를 누른다',
    keeps: '읽은 출처만 들어간 위키 문법 뼈대와 열린 편집 창',
  },
  {
    who: '브랜드·기관 담당자',
    when: '맡은 이름이 AI 답변에는 나오는데 위키백과에도 있는지 궁금할 때',
    does: '분야에서 이름을 찾아 횟수, 인용 도메인, 문서 유무를 확인한다',
    keeps: '답변이 인용한 페이지 목록과 대조 시각. 이해관계가 있으므로 문서는 직접 만들지 않는다',
  },
  {
    who: '리서처',
    when: 'AI 답변과 백과사전이 어긋나는 사례가 필요할 때',
    does: '분야 장부의 문서 없는 이름 수를 보고, 이름이 나온 질문과 인용 페이지를 연다',
    keeps: '측정 주, 질문, 인용 페이지, GenRank.com 원문 링크가 갖춰진 사례 하나',
  },
]);
export const WORKFLOW_NOTE = '3분은 이름을 고르고 뼈대를 복사하기까지다. 출처를 끝까지 읽고 본문을 쓰는 시간은 따로 든다.';

export const notEnoughSourcesTitle = () => '출처 부족 — 지금은 쓰지 않는 편이 낫다';
export const daysUntilText = (n) => `다음 측정 시작까지 ${n}일`;
export const newNamesText = (n) => `이번 주 새로 나온 이름 ${n}개`;
export const weekLabel = formatWeek;

const state = (key, text, actionLabel) => Object.freeze({ key, text, actionLabel });

// text와 actionLabel의 {when}, {week}, {label}은 fillCopy로 채운다.
export const stateCopy = Object.freeze({
  empty: state('empty', '이 분야에서 확인한 이름은 모두 문서가 있거나 확인이 더 필요하다.', '빈 문서가 있는 분야 보기'),
  slow: state('slow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.', '출처 고르기'),
  apiErrorGenrank: state('apiErrorGenrank', 'GenRank.com에서 새 데이터를 받지 못했다. 마지막으로 받은 주의 결과를 보여 준다.', 'GenRank.com에서 보기'),
  apiErrorWiki: state('apiErrorWiki', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.', '위키백과에서 직접 확인'),
  stale: state('stale', '{week} 주 측정 결과다. 새 측정은 끝난 뒤 평일에 반영된다.', 'GenRank.com에서 최신 상태 보기'),
  quota: state('quota', '이번 갱신에 쓸 호출을 모두 썼다. {week} 주 결과를 그대로 보여 준다.', '저장된 결과 보기'),
  recheckNone: state('recheckNone', '지금도 문서가 없다', '위키백과에서 직접 확인'),
  recheckExists: state('recheckExists', '그사이 {label} 문서가 생겼다', '{label} 문서 보기'),
  recheckFailed: state('recheckFailed', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.', '다시 확인'),
  rechecking: state('rechecking', '위키백과를 다시 확인하는 중', ''),
  recheckSlow: state('recheckSlow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.', '출처 고르기'),
  recheckCaution: state('recheckCaution', '동음이의 문서가 있다. 직접 확인한다.', '동음이의 문서 보기'),
  findEmpty: state('findEmpty', '찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다.', ''),
  findError: state('findError', '찾기 목록을 받지 못했다. 분야 칩을 눌러 본다.', ''),
  studioEmpty: state('studioEmpty', '조건에 맞는 빈 문서가 없다. 횟수 조건을 낮춘다.', ''),
  draftEmpty: state('draftEmpty', '출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다.', ''),
});

export function fillCopy(template, values = {}) {
  return template.replace(/\{(\w+)\}/g, (whole, key) => (values[key] === undefined ? whole : String(values[key])));
}
