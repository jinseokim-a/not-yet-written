// 위키 문법 뼈대와 외부 링크. 본문 서술 문장은 넣지 않는다.
import { normalizeTitle } from './text.mjs';
import { normalizeUrl } from './sources.mjs';

const FULLWIDTH = { '[': '［', ']': '］', '{': '｛', '}': '｝', '|': '｜', '<': '〈', '>': '〉' };

function escapeWiki(s, maxLen) {
  const text = normalizeTitle(s).replace(/[[\]{}|<>]/g, (c) => FULLWIDTH[c]);
  return [...text].slice(0, maxLen).join('').trim();
}

export const escapeWikiTitle = (s) => escapeWiki(s, 120);
export const escapeWikiText = (s) => escapeWiki(s, 160);

// 주소 안의 위키 문법 글자가 링크를 끊지 않도록 퍼센트 인코딩한다.
const escapeWikiUrl = (url) => url.replace(/[[\]{}|<>"']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// sources에는 이용자가 체크한 출처만 넘긴다.
export function buildWikiSkeleton({ title, sections = [], sources = [], date }) {
  const head = `'''${escapeWikiTitle(title)}'''\n\n`;
  const body = sections.map((s) => `== ${escapeWikiTitle(s)} ==\n\n`).join('');
  const refs = sources.map((source) => {
    const normalized = normalizeUrl(source.url);
    if (!normalized) return '';
    const url = escapeWikiUrl(normalized);
    return `* [${url} ${escapeWikiText(source.title) || url}] (확인일: ${date || 'YYYY-MM-DD'})\n`;
  }).join('');
  return `${head}${body}== 각주 ==\n{{각주}}\n\n== 참고 자료 ==\n${refs}`;
}

// 첫 문단 자리와 각주. 정의 문장은 사람이 쓰도록 자리만 두고, 읽을 수 있는 주소가 없으면 만들지 않는다.
// 브라우저의 buildDraft(client/app.js)와 같은 결과를 낸다.
export function buildWikiDraft({ title, sources = [], date }) {
  const refs = sources
    .map((source) => ({ title: source.title, url: normalizeUrl(source.url) }))
    .filter((source) => source.url)
    .map((source, idx) => {
      const url = escapeWikiUrl(source.url);
      return `<ref name="src-${idx + 1}">{{웹 인용 |url=${url} |제목=${escapeWikiText(source.title) || url} |확인날짜=${date || 'YYYY-MM-DD'}}}</ref>`;
    });
  if (!refs.length) return '';
  return `'''${escapeWikiTitle(title)}'''은/는 〔첫 문장을 직접 쓴다〕.${refs.join('')}\n\n== 각주 ==\n{{각주}}\n`;
}

const WIKI = 'https://ko.wikipedia.org';
export const GENRANK_HOME_URL = 'https://www.genrank.com/ko-kr';
const wikiPath = (title) => encodeURIComponent(title.replace(/ /g, '_'));

export const wikiEditUrl = (title) => `${WIKI}/w/index.php?title=${encodeURIComponent(title)}&action=edit&redlink=1`;
export const wikiPageUrl = (title) => `${WIKI}/wiki/${wikiPath(title)}`;
export const wikiBacklinksUrl = (title) => `${WIKI}/wiki/Special:WhatLinksHere/${wikiPath(title)}`;
export const wikiSearchUrl = (title) => `${WIKI}/w/index.php?search=${encodeURIComponent(title)}`;
export const genrankEntityUrl = (slug) => `${GENRANK_HOME_URL}/e/${encodeURIComponent(slug)}`;
export const genrankCategoryUrl = (key) => `${GENRANK_HOME_URL}/c/${encodeURIComponent(key)}`;
export const genrankQuestionUrl = (slug) => `${GENRANK_HOME_URL}/q/${encodeURIComponent(slug)}`;
