// 주소마다 다른 제목·설명·공유 그림·대표 주소·구조화 데이터를 한 곳에서 만든다. 모두 순수 함수다.
// render.mjs의 화면 함수가 pageMeta()를 부르고, renderLayout이 그 값을 <head>에 적는다.
import { FIELDS, FIELD_BY_KEY, DEFAULT_FIELD_KEY } from '../../config/fields.mjs';
import { LOGLINE, SITE_NAME, TAGLINE } from '../core/copy.mjs';
import { summarizeCategoryNames } from '../core/count.mjs';
import { sourceDomainCount } from '../core/evidence.mjs';
import { buildFacts } from '../core/insights.mjs';
import { isBlankStatus } from '../core/match.mjs';
import { fieldHref, nameHref, namesForField, questionHref, selectFirstScreenName } from '../core/pages.mjs';
import { GENRANK_HOME_URL, genrankEntityUrl, genrankQuestionUrl } from '../core/skeleton.mjs';
import { studioItems } from '../core/studio.mjs';
import { eun } from '../core/text.mjs';

export const INSIGHTS_HEADING = '이 데이터로만 알 수 있는 3가지';

const SCHEMA = 'https://schema.org';
const SOURCE = '출처: GenRank.com';
const websitePart = (siteUrl) => ({ '@type': 'WebSite', name: SITE_NAME, url: siteUrl });

function breadcrumb(items) {
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem', position: i + 1, name: it.name, item: it.url,
    })),
  };
}

const knownFieldKey = (key) => (FIELD_BY_KEY[key] ? key : DEFAULT_FIELD_KEY);

// 각 함수는 그 주소의 경로·제목·설명·그림·구조화 데이터를 만든다. ctx는 pageMeta가 채운다.
const BUILDERS = {
  home({ snapshot, siteUrl, name }) {
    const first = name === undefined
      ? selectFirstScreenName(snapshot, DEFAULT_FIELD_KEY)?.name
      : name;
    return {
      path: '/',
      title: `${SITE_NAME} — ${TAGLINE}`,
      description: `${LOGLINE} ${SOURCE}`,
      image: first ? `/og/n/${encodeURIComponent(first.slug)}.svg` : `/og/f/${DEFAULT_FIELD_KEY}.svg`,
      imageAlt: first ? `${first.label} — 아직 없는 문서` : `${FIELD_BY_KEY[DEFAULT_FIELD_KEY].name}에서 아직 문서가 없는 이름`,
      jsonLd: () => ({
        '@context': SCHEMA, '@type': 'WebSite', name: SITE_NAME, url: siteUrl, description: LOGLINE, inLanguage: 'ko',
      }),
    };
  },

  allFields({ siteUrl, week }) {
    return {
      path: '/f',
      title: `분야 ${FIELDS.length}개 — ${SITE_NAME}`,
      description: `${FIELDS.length}개 분야에서 한국어 위키백과에 문서가 없는 이름을 찾는다. ${week} 주 측정. ${SOURCE}`,
      image: '/og/f.svg',
      imageAlt: `분야 ${FIELDS.length}개의 문서 없는 이름 수`,
      jsonLd: ({ title, canonical }) => ({
        '@context': SCHEMA, '@type': 'CollectionPage', name: title, url: canonical, isPartOf: websitePart(siteUrl),
      }),
    };
  },

  field({ snapshot, siteUrl, week, fieldKey }) {
    const field = FIELD_BY_KEY[fieldKey];
    const names = namesForField(snapshot, fieldKey);
    return {
      path: fieldHref(fieldKey),
      title: `${field.name}에서 아직 문서가 없는 이름 — ${SITE_NAME}`,
      description: `${field.name}의 이름 ${names.length}개를 한국어 위키백과와 대조했다. 문서가 없는 이름은 ${summarizeCategoryNames(names).blank}개다. ${week} 주 측정. ${SOURCE}`,
      image: `/og/f/${encodeURIComponent(fieldKey)}.svg`,
      imageAlt: `${field.name}에서 아직 문서가 없는 이름`,
      jsonLd: ({ title, description, canonical }) => [
        {
          '@context': SCHEMA, '@type': 'CollectionPage', name: title, description, url: canonical, isPartOf: websitePart(siteUrl),
        },
        breadcrumb([{ name: SITE_NAME, url: `${siteUrl}/` }, { name: field.name, url: canonical }]),
      ],
    };
  },

  name({ snapshot, siteUrl, week, name }) {
    const { label } = name;
    const status = name.wiki?.status;
    const fieldKey = knownFieldKey(name.category_key);
    const subject = `${label}${eun(label)}`;
    let description;
    if (isBlankStatus(status)) {
      description = `${subject} 최근 4주 AI 답변에 ${name.mentions_4w}번 나왔지만 한국어 위키백과에는 문서가 없다. 출처 후보 ${sourceDomainCount(name)}곳과 문단 뼈대를 준비했다. ${SOURCE}`;
    } else if (status === 'exists' || status === 'redirect' || status === 'disambiguation') {
      description = `${subject} 최근 4주 AI 답변에 ${name.mentions_4w}번 나왔다. 한국어 위키백과에 문서가 있다. ${SOURCE}`;
    } else {
      description = `${subject} 최근 4주 AI 답변에 ${name.mentions_4w}번 나왔다. 한국어 위키백과 문서 유무를 확인 중이다. ${SOURCE}`;
    }
    return {
      path: nameHref(name.slug),
      title: `${label} — ${SITE_NAME}`,
      description,
      image: `/og/n/${encodeURIComponent(name.slug)}.svg`,
      imageAlt: `${label} — 아직 없는 문서`,
      jsonLd: ({ title, canonical }) => [
        {
          '@context': SCHEMA,
          '@type': 'WebPage',
          name: title,
          description,
          url: canonical,
          inLanguage: 'ko',
          about: { '@type': 'Thing', name: label },
          isBasedOn: genrankEntityUrl(name.slug),
          dateModified: snapshot.edition?.published_at || week,
        },
        breadcrumb([
          { name: SITE_NAME, url: `${siteUrl}/` },
          { name: FIELD_BY_KEY[fieldKey].name, url: `${siteUrl}${fieldHref(fieldKey)}` },
          { name: label, url: canonical },
        ]),
      ],
    };
  },

  question({ siteUrl, question }) {
    const fieldKey = knownFieldKey(question.category_key);
    return {
      path: questionHref(question.slug),
      title: `"${question.text}"의 답에 나온, 문서 없는 이름`,
      description: `이 질문의 AI 답변에 나온 이름 가운데 한국어 위키백과에 문서가 없는 것과, 그 답변이 인용한 페이지를 모았다. ${SOURCE}`,
      image: `/og/q/${encodeURIComponent(question.slug)}.svg`,
      imageAlt: `${question.text}의 답에 나온, 문서 없는 이름`,
      jsonLd: ({ title, description, canonical }) => [
        {
          '@context': SCHEMA,
          '@type': 'WebPage',
          name: title,
          description,
          url: canonical,
          inLanguage: 'ko',
          about: question.text,
          isBasedOn: genrankQuestionUrl(question.slug),
        },
        breadcrumb([
          { name: SITE_NAME, url: `${siteUrl}/` },
          { name: FIELD_BY_KEY[fieldKey].name, url: `${siteUrl}${fieldHref(fieldKey)}` },
          { name: question.text, url: canonical },
        ]),
      ],
    };
  },

  insights({ snapshot, week }) {
    const facts = buildFacts(snapshot);
    const measuredAt = snapshot.edition?.published_at || week;
    return {
      path: '/insights',
      title: `${INSIGHTS_HEADING} — ${SITE_NAME}`,
      description: `${facts[0].headline} ${facts[2].headline} ${week} 주 측정. ${SOURCE}`,
      image: '/og/insights.svg',
      imageAlt: `${INSIGHTS_HEADING} — ${facts[0].headline}`,
      jsonLd: ({ title, description, canonical }) => ({
        '@context': SCHEMA,
        '@type': 'Article',
        headline: title,
        description,
        url: canonical,
        inLanguage: 'ko',
        datePublished: measuredAt,
        dateModified: measuredAt,
        isBasedOn: GENRANK_HOME_URL,
      }),
    };
  },

  studio({ snapshot, siteUrl, week }) {
    const count = studioItems(snapshot).length;
    return {
      path: '/studio',
      title: `빈칸 스튜디오 — ${SITE_NAME}`,
      description: `AI 답변에는 나오는데 한국어 위키백과에는 문서가 없는 이름${count ? ` ${count}개에서` : '을'} 골라 빈칸 카드와 한 줄 인용을 만든다. ${week} 주 측정. ${SOURCE}`,
      image: '/og/studio.svg',
      imageAlt: '빈칸 스튜디오 — 빈 문서를 골라 카드로 만든다',
      jsonLd: ({ title, description, canonical }) => [
        {
          '@context': SCHEMA,
          '@type': 'CollectionPage',
          name: title,
          description,
          url: canonical,
          inLanguage: 'ko',
          isPartOf: websitePart(siteUrl),
          isBasedOn: GENRANK_HOME_URL,
        },
        breadcrumb([{ name: SITE_NAME, url: `${siteUrl}/` }, { name: '빈칸 스튜디오', url: canonical }]),
      ],
    };
  },

  about() {
    return {
      path: '/about',
      title: `이 서비스에 대하여 — ${SITE_NAME}`,
      description: `아직 없는 문서가 이름과 횟수를 계산하는 방법, 문서 유무 판정 규칙, 출처와 개인정보 처리. ${SOURCE}`,
      image: '/og/about.svg',
      imageAlt: '이 서비스에 대하여 — 계산 방법과 판정 규칙',
      jsonLd: ({ title, canonical }) => ({ '@context': SCHEMA, '@type': 'AboutPage', name: title, url: canonical }),
    };
  },

  status({ siteUrl }) {
    return {
      path: '/status',
      title: `상태 — ${SITE_NAME}`,
      description: `아직 없는 문서의 측정 주, 마지막 갱신, 위키백과 대조 시각을 공개한다. ${SOURCE}`,
      image: '/og/status.svg',
      imageAlt: '상태 — 측정 주와 문서 없는 이름 수',
      jsonLd: ({ title, description, canonical }) => ({
        '@context': SCHEMA, '@type': 'WebPage', name: title, description, url: canonical, inLanguage: 'ko', isPartOf: websitePart(siteUrl),
      }),
    };
  },
};

// kind: home · allFields · field · name · question · insights · studio · about · status
// options: siteUrl과, 그 주소에 필요한 값(field는 fieldKey, name은 name, question은 question).
export function pageMeta(kind, snapshot, options = {}) {
  const build = BUILDERS[kind];
  if (!build) throw new Error(`모르는 화면 종류: ${kind}`);
  const week = snapshot.edition?.week_start || '';
  const siteUrl = (options.siteUrl || '').replace(/\/+$/, '');
  const page = build({ ...options, snapshot, siteUrl, week });
  const canonical = `${siteUrl}${page.path}`;
  const { title, description } = page;
  return {
    title,
    description,
    canonical,
    ogTitle: title,
    ogImage: `${siteUrl}${page.image}?v=${week}`,
    ogImageAlt: page.imageAlt,
    ogType: 'website',
    jsonLd: page.jsonLd({ title, description, canonical }),
  };
}
