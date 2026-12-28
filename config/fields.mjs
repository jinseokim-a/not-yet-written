// 대상 분야 12개. key는 2026-12-27 공개 사이트에서 확인한 GenRank key다.
export const FIELDS = [
  { key: 'products-baby-boardgames', name: '보드게임 및 퍼즐', sections: ['게임 방법', '구성물', '출판', '변형'] },
  { key: 'places-travel-mountains', name: '산 및 등산로', sections: ['위치와 지형', '등산로', '교통', '주변 명소'] },
  { key: 'content-film-korean', name: '한국 영화', sections: ['줄거리', '제작', '반응'] },
  { key: 'places-travel-parks', name: '국립공원', sections: ['위치', '지형', '생태', '시설'] },
  { key: 'places-travel-attractions', name: '관광 명소', sections: ['위치', '볼거리', '교통'] },
  { key: 'places-travel-unesco', name: '유네스코 유산', sections: ['위치', '등재 정보', '역사'] },
  { key: 'events-cultural', name: '문화 이벤트', sections: ['개요', '일정', '장소'] },
  { key: 'events-gaming', name: '게임 이벤트', sections: ['개요', '일정', '행사 내용'] },
  { key: 'content-film-japanese', name: '일본 영화', sections: ['줄거리', '제작', '출연', '반응'] },
  { key: 'content-film-european', name: '유럽 영화', sections: ['줄거리', '제작', '반응'] },
  { key: 'content-film-chinese', name: '중국 영화', sections: ['줄거리', '제작', '출연'] },
  { key: 'animals-wildlife', name: '야생 동물', sections: ['생태', '분포', '보전 상태'] },
];

export const FIELD_BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
export const DEFAULT_FIELD_KEY = FIELDS[0].key;
export const ALL_FIELD_KEYS = FIELDS.map((f) => f.key);
