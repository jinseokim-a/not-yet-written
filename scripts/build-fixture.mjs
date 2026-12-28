// 가상의 예시 스냅샷을 만든다. 난수와 현재 시각을 쓰지 않아 항상 같은 파일이 나온다.
// 횟수, 질문, 출처는 모두 지어낸 값이며 GenRank.com의 측정값이 아니다.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FIELDS } from '../config/fields.mjs';
import { pickTopByM } from '../src/core/count.mjs';
import { isBlankStatus } from '../src/core/match.mjs';
import { buildSourceCandidates, registrableDomain } from '../src/core/sources.mjs';

const OUTPUT = fileURLToPath(new URL('../src/fixtures/snapshot.example.json', import.meta.url));
const WEEK = '2026-12-20';
const PREVIOUS_WEEK = '2026-12-13';
const CHECKED_AT = '2026-12-27T12:00:00Z';
const MIN_BLANK_M = 6;
const READY_BLANKS = 3; // 분야마다 출처가 두 곳 이상인 빈 문서 수

// 예시용으로 예약된 도메인만 쓴다.
const SITE_HOSTS = ['example.org', null, 'example.net', 'example.com', null];
const SOURCE_DOMAINS = ['example.org', 'example.net', 'example.com', 'fixture.example'];
const SOURCE_TYPES = ['other', 'media', 'community'];

// names 항목: [이름, 상태, 위키백과 제목?, 다른 언어판?]
const SEED = {
  'products-baby-boardgames': {
    maxM: 126,
    questions: ['아이와 가족이 함께 즐기기 좋은 보드게임은?', '가성비 좋은 보드게임은?', '초등학생이랑 하기 좋은 보드게임 추천해 줘'],
    names: [
      ['할리갈리', 'redirect', '할리갈리'], ['스팟 잇!', 'none'], ['다빈치 코드', 'exists'], ['펭귄 얼음 깨기', 'none'],
      ['루미큐브', 'exists'], ['우봉고', 'none'], ['딕싯', 'none'], ['코드네임', 'exists'], ['아줄', 'none'],
      ['젝스님트', 'none'], ['Blokus', 'other_lang_only', null, 'en'], ['우노', 'disambiguation'],
    ],
  },
  'places-travel-mountains': {
    maxM: 176,
    questions: ['등산하기 가장 좋은 산은 어디인가?', '초보자에게 가장 좋은 등산 코스는?', '단풍 구경하기 좋은 산 추천해 줘'],
    names: [
      ['설악산', 'exists'], ['아차산', 'exists'], ['북한산', 'exists'], ['덕유산', 'exists'], ['한라산', 'exists'],
      ['인왕산', 'exists'], ['울산바위 코스', 'none'], ['강릉 바우길', 'none'], ['경북 영덕 블루로드', 'none'],
      ['서울 안산 자락길', 'none'], ['청계산', 'disambiguation'], ['용마산', 'disambiguation'], ['계방산', 'disambiguation'],
    ],
  },
  'content-film-korean': {
    maxM: 203,
    questions: ['한국 영화를 처음 보는 사람에게 권할 작품은?', '결말이 오래 기억에 남는 한국 영화는?', '부모님과 함께 볼 한국 영화 추천해 줘'],
    names: [
      ['기생충', 'exists'], ['살인의 추억', 'exists'], ['올드보이', 'exists'], ['극한직업', 'exists'], ['국제시장', 'exists'],
      ['곡성', 'exists'], ['파묘', 'exists'], ['명량', 'disambiguation'], ['내일의 민재', 'none'],
      ['폭설 (미스터리 영화)', 'none'], ['슬픈 열대 (박해수 주연 영화)', 'none'], ['곤지암 (2018년 영화)', 'none'],
      ['해운대 (2009년 영화)', 'none'],
    ],
  },
  'places-travel-parks': {
    maxM: 136,
    questions: ['평생 한 번은 가 볼 만한 국립공원은?', '아이와 함께 걷기 좋은 국립공원은?', '야생 동물을 볼 수 있는 국립공원 추천해 줘'],
    names: [
      ['옐로스톤 국립공원', 'exists'], ['설악산 국립공원', 'exists'], ['지리산', 'exists'], ['밴프 국립공원', 'exists'],
      ['세렝게티 국립공원', 'exists'], ['요세미티 국립공원', 'exists'], ['한려해상 국립공원', 'exists'],
      ['플리트비체 호수 국립공원', 'none'], ['란탐보르 국립공원', 'none'], ['그랜드 티턴 국립공원', 'exists'],
    ],
  },
  'places-travel-attractions': {
    maxM: 116,
    questions: ['서울에서 하루 동안 둘러볼 만한 곳은?', '비 오는 날 가기 좋은 실내 명소는?', '외국인 친구와 함께 갈 관광지 추천해 줘'],
    names: [
      ['N서울타워', 'exists'], ['서울숲', 'exists'], ['국립중앙박물관', 'exists'], ['에펠탑', 'exists'], ['서울식물원', 'exists'],
      ['경복궁', 'exists'], ['별마당 도서관', 'none'], ['로마 콜로세움', 'none'], ['여의도 더현대 서울', 'none'],
      ['성수동 카페거리', 'none'], ['서울스카이 전망대', 'none'], ['빛의 시어터', 'none'], ['DDP', 'disambiguation'],
      ['코엑스 (쇼핑몰)', 'none'],
    ],
  },
  'places-travel-unesco': {
    maxM: 112,
    questions: ['꼭 가 봐야 할 유네스코 세계유산은?', '한국에 있는 유네스코 세계유산은 어디인가?', '역사 공부하기 좋은 세계유산 추천해 줘'],
    names: [
      ['제주 화산섬과 용암동굴', 'exists'], ['경주 역사유적지구', 'exists'], ['창덕궁', 'exists'], ['마추픽추', 'exists'],
      ['수원화성', 'exists'], ['종묘', 'exists'], ['앙코르', 'disambiguation'], ['플리트비체 호수 국립공원', 'none'],
      ['로마 역사 지구', 'none'], ['교토의 역사 유적', 'none'], ['고창·화순·강화 고인돌 유적', 'none'],
      ['캐나다 로키 산맥 공원군', 'none'],
    ],
  },
  'events-cultural': {
    maxM: 111,
    questions: ['겨울에 가 볼 만한 축제는?', '가족과 함께 가기 좋은 지역 축제는?', '밤에 볼거리가 많은 행사 추천해 줘'],
    names: [
      ['화천 산천어축제', 'exists'], ['진해군항제', 'exists'], ['부산국제영화제', 'exists'], ['전주국제영화제', 'exists'],
      ['평창 송어축제', 'exists'], ['부산불꽃축제', 'exists'], ['삿포로 눈축제', 'exists'], ['서울 빛초롱 축제', 'none'],
      ['Oktoberfest in Munich', 'none'], ['해운대 빛축제', 'none'], ['서울윈터페스티벌', 'none'],
      ['서울라이트 광화문', 'none'], ['여좌천', 'none'], ['라 토마티나', 'redirect', '토마티나'],
    ],
  },
  'events-gaming': {
    maxM: 123,
    questions: ['게임을 좋아하는 사람이 가 볼 만한 행사는?', '인디 게임을 직접 해 볼 수 있는 행사는?', '해외에서 열리는 게임 전시회 추천해 줘'],
    names: [
      ['지스타', 'exists'], ['AGF', 'disambiguation'], ['gamescom', 'exists'], ['일러스타 페스', 'exists'],
      ['코믹월드', 'exists'], ['LCK', 'disambiguation'], ['PlayX4', 'none'], ['Tokyo Game Show', 'none'],
      ['Taipei Game Show', 'none'], ['PAX East', 'none'], ['PAX West', 'none'], ['BitSummit', 'none'],
      ['방구석 인디게임쇼', 'none'], ['보드게임콘', 'none'], ['M8 월드 챔피언십', 'none'],
    ],
  },
  'content-film-japanese': {
    maxM: 151,
    questions: ['겨울에 보기 좋은 일본 영화는?', '잔잔한 분위기의 일본 영화는?', '일본 공포 영화 추천해 줘'],
    names: [
      ['러브레터', 'exists'], ['카모메 식당', 'exists'], ['센과 치히로의 행방불명', 'exists'], ['동경 이야기', 'exists'],
      ['바닷마을 다이어리', 'exists'], ['어느 가족', 'exists'], ['링', 'disambiguation'], ['노로이', 'none'],
      ['리틀 포레스트 여름과 가을', 'none'], ['리틀 포레스트 겨울과 봄', 'none'], ['나는 내일 어제의 너와 만난다', 'none'],
      ['사유리', 'disambiguation'],
    ],
  },
  'content-film-european': {
    maxM: 159,
    questions: ['유럽 영화를 처음 볼 때 고를 만한 작품은?', '프랑스 누벨바그를 알 수 있는 영화는?', '여행 가기 전에 볼 유럽 영화 추천해 줘'],
    names: [
      ['아멜리에', 'exists'], ['네 멋대로 해라', 'disambiguation'], ['시네마 천국', 'exists'], ['400번의 구타', 'exists'],
      ['게임의 규칙', 'exists'], ['잔느 딜망', 'exists'], ['인투치블', 'none'], ['달려라 로라', 'none'],
      ['라 돌체 비타', 'none'], ['비포 3부작', 'none'], ['줄 앤 짐', 'none'],
    ],
  },
  'content-film-chinese': {
    maxM: 130,
    questions: ['중국어권 영화를 처음 볼 때 고를 만한 작품은?', '풋풋한 첫사랑을 다룬 중국어권 영화는?', '무협 영화 추천해 줘'],
    names: [
      ['중경삼림', 'exists'], ['패왕별희', 'disambiguation'], ['화양연화', 'exists'], ['영웅본색', 'exists'],
      ['나의 소녀시대', 'exists'], ['와호장룡', 'exists'], ['무간도', 'exists'], ['청설', 'disambiguation'],
      ['일주일간 친구 (중국 영화)', 'none'], ['나타지마동요해 (콘텐츠)', 'none'], ['나의 청춘은 너의 것', 'none'],
      ['붉은 수수밭 (Red Sorghum, 1987)', 'none'], ['홍등 (Raise the Red Lantern, 1991)', 'none'], ['터치 오브 젠', 'none'],
    ],
  },
  'animals-wildlife': {
    maxM: 82,
    questions: ['멸종 위기에 놓인 야생 동물은?', '한국에서 보호하는 야생 동물은?', '아이에게 알려 줄 희귀 동물 추천해 줘'],
    names: [
      ['바키타', 'exists'], ['자바 코뿔소', 'none'], ['북부흰코뿔소', 'exists'], ['수원청개구리', 'exists'],
      ['수마트라코뿔소', 'exists'], ['수마트라오랑우탄', 'exists'], ['테민크 천산갑', 'none'], ['사올라', 'exists'],
      ['아무르표범', 'exists'], ['사향노루', 'exists'], ['카오비트 긴팔원숭이', 'none'], ['구름표범', 'exists'],
      ['반달가슴곰', 'exists'],
    ],
  },
};

const pad = (n) => String(n).padStart(2, '0');

function mentionsFor(maxM, index, length, blank) {
  // 이웃한 두 값의 차이가 잔차(0~2)보다 커서 목록 순서대로 줄어든다.
  const value = Math.round(maxM * (1 - index / length)) + (index * 2) % 3;
  return blank ? Math.max(value, MIN_BLANK_M) : value;
}

// blankRank: 같은 분야의 빈 문서 가운데 M 순서(0부터).
function buildSources(name, index, blankRank) {
  if (blankRank > READY_BLANKS) return [];
  // 공식 사이트로 둔 도메인은 후보에서 빠지므로 미리 피한다.
  const pool = SOURCE_DOMAINS.filter((d) => d !== registrableDomain(name.site_host ?? ''));
  const domainCount = blankRank === READY_BLANKS ? 1 : 2 + (index % 2);
  const sourceCount = blankRank === READY_BLANKS ? 1 : 3 + (blankRank % 2);
  const results = Array.from({ length: sourceCount }, (_, n) => ({
    question: name.questions[n % name.questions.length],
    week_start: WEEK,
    responses: [{
      entities: [{ id: name.id, slug: name.slug, name: name.label }],
      citations: [{
        url: `https://${pool[n % domainCount]}/fx/${name.category_key}/${name.slug}/${n + 1}`,
        title: `${name.label} — 예시 출처 ${n + 1}`,
        type: SOURCE_TYPES[n % SOURCE_TYPES.length],
      }],
    }],
  }));
  return buildSourceCandidates(results, name.site_host);
}

function buildField(field, fieldIndex) {
  const seed = SEED[field.key];
  const questions = seed.questions.map((text, n) => ({ slug: `fx-q-${field.key}-${n + 1}`, text }));

  const names = seed.names.map(([label, status, wikiTitle, otherLang], index) => {
    const blank = isBlankStatus(status);
    const mentions = mentionsFor(seed.maxM, index, seed.names.length, blank);
    return {
      id: `fx:${field.key}:${pad(index)}`,
      slug: `fx-${field.key}-${pad(index)}`,
      label,
      category_key: field.key,
      category_keys: [field.key],
      site_host: SITE_HOSTS[(index + fieldIndex) % SITE_HOSTS.length],
      mentions_4w: mentions,
      trials_4w: Math.max(mentions + 12, 48),
      partial_surface: false,
      wiki: {
        status,
        wiki_title: blank ? null : wikiTitle ?? label,
        other_lang: otherLang ?? null,
        backlinks: status === 'exists' ? 1 + (index % 4) : 0,
        checked_at: CHECKED_AT,
        checked_by_hand: true,
        first_blank_at: blank ? WEEK : null,
      },
      questions: questions.slice(0, 2 + (index % 2)),
      sources: [],
      neighbors: [],
      new_this_week: false,
    };
  });

  const ordered = pickTopByM(names.map((n) => ({ name: n.label, mentions: n.mentions_4w, ref: n }))).map((r) => r.ref);
  const blanks = ordered.filter((n) => isBlankStatus(n.wiki.status));
  const existing = names.filter((n) => n.wiki.status === 'exists');

  blanks.forEach((name, rank) => {
    name.sources = buildSources(name, names.indexOf(name), rank);
    name.new_this_week = rank < 1 + (fieldIndex % 2);
  });
  names.forEach((name) => {
    name.sources_checked = true;
    name.official_site_known = Boolean(name.site_host);
    name.source_domains = [...new Set(name.sources.map((s) => s.domain))].sort();
    name.source_domain_count = name.source_domains.length;
  });
  names.forEach((name, index) => {
    const others = existing.filter((n) => n !== name);
    const size = Math.min(2 + (index % 3), others.length);
    name.neighbors = Array.from({ length: size }, (_, n) => others[(index + n) % others.length])
      .map((n) => ({ label: n.label, wiki_title: n.wiki.wiki_title, status: 'exists' }));
  });

  return {
    names,
    newIds: blanks.filter((n) => n.new_this_week).map((n) => n.id),
    questions: questions.map((q) => ({
      ...q,
      category_key: field.key,
      category_name: field.name,
      blank_slugs: blanks.filter((n) => n.questions.some((x) => x.slug === q.slug)).map((n) => n.slug),
      week_start: WEEK,
    })),
    category: {
      key: field.key,
      name: field.name,
      question_count: questions.length,
      wiki_cited_answers: fieldIndex % 2 === 0 ? 12 + fieldIndex * 3 : null,
      wiki_cited_week: WEEK,
      name_ids: ordered.map((n) => n.id),
    },
  };
}

export function buildSnapshot() {
  const fields = FIELDS.map(buildField);
  return {
    schema_version: 1,
    mode: 'fixture',
    edition: {
      week_start: WEEK,
      previous_week: PREVIOUS_WEEK,
      methodology_version: '7.3',
      state: 'live',
      run_completed_at: '2026-12-21T01:40:00Z',
      published_at: '2026-12-22T00:30:00Z',
      stale_at: null,
    },
    meta: {
      generated_at: CHECKED_AT,
      generator: 'build-fixture',
      fixture: true,
      wiki_checked_at: CHECKED_AT,
      genrank_refresh: {
        status: 'fixture',
        last_error: null,
        last_code: null,
        quota_day_remaining: null,
        quota_month_remaining: null,
        last_attempt_at: null,
      },
    },
    categories: fields.map((f) => f.category),
    names: Object.fromEntries(fields.flatMap((f) => f.names).map((n) => [n.id, n])),
    questions: Object.fromEntries(fields.flatMap((f) => f.questions).map((q) => [q.slug, q])),
    new_name_ids: fields.flatMap((f) => f.newIds),
    filled_name_ids: [],
  };
}

export const serializeSnapshot = () => `${JSON.stringify(buildSnapshot(), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUTPUT, serializeSnapshot());
  console.log(`저장: ${OUTPUT}`);
}
