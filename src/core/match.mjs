// 문서 유무 판정(PRD 7.3). 위에서부터 처음 맞는 규칙을 적용한다.
// 문서가 있는데 없다고 말하는 오류를 줄이는 쪽으로 기운다.
import { normalizeTitle, removeSpaces } from './text.mjs';

export const SOLID_WIKI_STATUS = Object.freeze({
  none: true,
  redirect: true,
  disambiguation: true,
  exists: true,
  other_lang_only: true,
  needs_check: true,
});

export function isBlankStatus(status) {
  return status === 'none' || status === 'other_lang_only';
}

export function compareTitle(a, b) {
  const x = normalizeTitle(a);
  const y = normalizeTitle(b);
  if (!x || !y) return false;
  return x === y || removeSpaces(x) === removeSpaces(y);
}

const result = (status, reason, { wikiTitle = null, otherLang = null } = {}) => (
  { status, wikiTitle, otherLang, reason }
);

const isReadable = (wiki) => Boolean(wiki) && (
  typeof wiki.missing === 'boolean' || wiki.disambiguation === true || wiki.redirected === true
);

// wikidata 항목의 label은 검색에서 일치한 이름(matchKind가 alias면 그 별칭)이다.
export function classifyWikiMatch({ title, queryOk, wiki, wikidataOk, wikidata }) {
  // 1. 조회 실패
  if (queryOk !== true || !isReadable(wiki)) return result('needs_check', 'lookup_failed');
  // 2~4. 제목 조회 결과
  if (wiki.disambiguation === true) {
    return result('disambiguation', 'title_disambiguation', { wikiTitle: wiki.title ?? null });
  }
  if (wiki.redirected === true) {
    return result('redirect', 'title_redirect', { wikiTitle: wiki.redirectTarget || wiki.title || null });
  }
  if (wiki.missing === false) return result('exists', 'title_exists', { wikiTitle: wiki.title ?? null });

  if (wikidataOk === undefined && wikidata === undefined) return result('none', 'no_wikidata');
  if (wikidataOk === false || !Array.isArray(wikidata)) return result('needs_check', 'lookup_failed');

  const exact = wikidata.filter((item) => compareTitle(item.label, title));
  // 5. 한국어판 문서를 가진 항목이 있으면 항목 수와 종류를 따지지 않는다.
  const withKowiki = exact.find((item) => item.sitelinks?.kowiki);
  if (withKowiki) return result('exists', 'wikidata_kowiki', { wikiTitle: withKowiki.sitelinks.kowiki });
  // 6. 하나로 정할 수 없거나 대상이 아닌 종류
  if (exact.length > 1) return result('needs_check', 'ambiguous');
  if (exact.length === 1) {
    const [item] = exact;
    if (item.entityType === 'person' || item.entityType === 'company') {
      return result('needs_check', 'excluded_type');
    }
    // 7. 다른 언어판만 있음
    const other = item.sitelinks?.other ?? [];
    if (other.length > 0) {
      return result('other_lang_only', 'other_language', { otherLang: other.includes('en') ? 'en' : other[0] });
    }
    // 9. 항목은 있으나 문서가 없음
    return result('none', 'no_article');
  }
  // 8. 비슷한 후보만 있음
  if (wikidata.length > 0) return result('needs_check', 'similar_only');
  // 9. 후보 없음
  return result('none', 'no_candidate');
}
