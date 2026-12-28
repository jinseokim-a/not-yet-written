// 출처 후보: URL 정규화, 등록 도메인 계산, 제외 규칙.
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { cleanExternalText, isSuspiciousText } from './text.mjs';

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid',
  'igshid', 'mc_cid', 'mc_eid', 'yclid', '_hsenc', '_hsmi', 'srsltid',
]);

const SECOND_LEVEL_SUFFIXES = new Set((
  'co.kr or.kr go.kr ac.kr re.kr ne.kr ms.kr pe.kr esc.kr hs.kr kg.kr mil.kr sch.kr seoul.kr busan.kr '
  + 'co.jp ne.jp or.jp ac.jp go.jp com.cn net.cn org.cn com.au co.uk org.uk ac.uk co.nz'
).split(' '));

const WIKIMEDIA_DOMAINS = ['wikipedia.org', 'wikimedia.org', 'wikidata.org'];

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function parseHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

export function normalizeUrl(raw) {
  // URL 파서가 호스트를 소문자로 바꾸고 기본 포트를 지운다.
  const u = parseHttpUrl(raw);
  if (!u) return null;
  // 남는 쿼리의 인코딩이 바뀌지 않도록 원문을 나눠서 거른다.
  const kept = u.search.slice(1).split('&')
    .filter((part) => part !== '' && !TRACKING_PARAMS.has(part.split('=')[0].toLowerCase()));
  const path = u.pathname.replace(/\/+$/, '') || '/';
  return `${u.protocol}//${u.host}${path}${kept.length ? `?${kept.join('&')}` : ''}`;
}

function hostnameOf(hostOrUrl) {
  if (typeof hostOrUrl !== 'string' || hostOrUrl.trim() === '') return '';
  const text = hostOrUrl.trim();
  // 대괄호 없는 IPv6 주소는 포트 구분과 헷갈리므로 그대로 둔다.
  if (/^[0-9a-f:]*:[0-9a-f:]*:[0-9a-f:.]*$/i.test(text)) return text.toLowerCase();
  const u = parseHttpUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`);
  return u ? u.hostname.replace(/\.$/, '') : '';
}

export function registrableDomain(hostOrUrl) {
  const host = hostnameOf(hostOrUrl);
  if (host.includes(':') || /^\d+(\.\d+){3}$/.test(host)) return host;
  const labels = host.replace(/^www\.(?=.*\.)/, '').split('.');
  if (labels.length <= 2) return labels.join('.');
  const size = SECOND_LEVEL_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;
  return labels.slice(-size).join('.');
}

export function domainOf(url) {
  const normalized = normalizeUrl(url);
  return normalized ? registrableDomain(new URL(normalized).hostname) : '';
}

export function isWikipediaOrWikidata(url) {
  return WIKIMEDIA_DOMAINS.includes(domainOf(url));
}

export function normalizeOfficialHost(host) {
  return hostnameOf(host).replace(/^www\.(?=.*\.)/, '') || null;
}

export function isOfficialSite(url, officialHost) {
  const official = normalizeOfficialHost(officialHost);
  return official !== null && domainOf(url) === registrableDomain(official);
}

// 받은 답변을 모두 쓴다. 한 이름이 나온 답변만 거르는 일은 호출하는 쪽이 한다.
export function buildSourceCandidates(questionResults, officialHost) {
  const byUrl = new Map();
  const rejected = new Set();
  for (const { question, responses } of questionResults ?? []) {
    for (const response of responses ?? []) {
      for (const citation of response.citations ?? []) {
        const url = normalizeUrl(citation.url);
        if (!url || isWikipediaOrWikidata(url) || isOfficialSite(url, officialHost)) continue;
        // 자르기 전의 제목 전체로, 제목이 비면 화면에 대신 나갈 주소로 판단한다. 한 번이라도 의심되면 그 URL을 버린다.
        if (isSuspiciousText(cleanExternalText(citation.title, Infinity) || citation.url)) {
          rejected.add(url);
          continue;
        }
        if (byUrl.has(url)) continue;
        byUrl.set(url, {
          url,
          domain: domainOf(url),
          title: cleanExternalText(citation.title, THRESHOLDS.SOURCE_TITLE_MAX)
            || cleanExternalText(url, THRESHOLDS.SOURCE_TITLE_MAX),
          type: citation.type ?? null,
          question_slug: question?.slug ?? null,
          question_text: question?.text ?? null,
        });
      }
    }
  }
  return [...byUrl.values()]
    .filter((s) => !rejected.has(s.url))
    .sort((a, b) => byText(a.domain, b.domain) || byText(a.url, b.url));
}

export function summarizeSources(sources) {
  const domains = [...new Set(sources.map((s) => s.domain))].sort(byText);
  return { sources, domains, D: domains.length };
}
