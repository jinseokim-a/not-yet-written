// 주간 갱신(PRD 7.6). 게시 조건을 모두 채웠을 때만 latest를 바꾼다.
// 답변 원문, 순위, 점수는 저장하지 않는다. 순위 목록은 두 주의 id를 비교할 때만 쓴다.
import { join } from 'node:path';
import { ALL_FIELD_KEYS, FIELD_BY_KEY } from '../../config/fields.mjs';
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { computeFilled, computeNew } from '../core/change.mjs';
import { pickTopByM, rowCounts } from '../core/count.mjs';
import { classifyWikiMatch, isBlankStatus } from '../core/match.mjs';
import { addDays, isSundayKST } from '../core/quota.mjs';
import { buildSourceCandidates, normalizeOfficialHost, summarizeSources } from '../core/sources.mjs';
import { cleanExternalText, isSuspiciousText, slugify, titleCandidates } from '../core/text.mjs';
import { createGenRankClient, GenRankError } from './genrank.mjs';
import {
  createEtagStore, DEFAULT_STORE_DIR, loadLatestLive, loadSnapshot, saveBuilding, saveSnapshot,
} from './store.mjs';
import { createWikimediaClient } from './wikimedia.mjs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LABEL_MAX = 120;
const MAX_SOURCES = 30;
const WIKI_INTERVAL_MS = 2000; // 분당 30건
const MAX_WIKI_CALLS = 3000;
const WIKIPEDIA_KO = 'ko.wikipedia.org';

const list = (v) => (Array.isArray(v) ? v : []);
const hasCode = (err, ...codes) => err instanceof GenRankError && codes.includes(err.code);

function cleanLabel(text, maxLen = LABEL_MAX) {
  const full = cleanExternalText(text, Infinity);
  return isSuspiciousText(full) ? '' : cleanExternalText(full, maxLen);
}

function mostFrequent(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const byMentions = (names) => (
  pickTopByM(names.map((n) => ({ name: n.label, mentions: n.mentions_4w, ref: n }))).map((r) => r.ref)
);

// 상한을 넘으면 도메인마다 한 쪽씩 돌아가며 골라 도메인 수가 줄지 않게 한다.
function limitSources(sources) {
  const seen = new Map();
  const ranked = sources.map((source, index) => {
    const turn = seen.get(source.domain) ?? 0;
    seen.set(source.domain, turn + 1);
    return { source, index, turn };
  });
  return ranked.sort((a, b) => a.turn - b.turn || a.index - b.index).slice(0, MAX_SOURCES)
    .sort((a, b) => a.index - b.index)
    .map((r) => r.source);
}

function pickRuns(runs) {
  return list(runs)
    .filter((r) => (r.scope ?? 'national') === 'national' && (r.language ?? 'ko') === 'ko')
    .filter((r) => r.status === 'completed' && DATE_RE.test(r.week_start))
    .sort((a, b) => (a.week_start < b.week_start ? 1 : -1));
}

// 3단계: 분야별 matrix, rankings 두 주, citations.
async function fetchField(client, key, week, previousWeek) {
  try {
    const matrix = (await client.getMatrix(key)).body;
    const rankings = (await client.getRankings(key, { week })).body;
    let previous = null;
    try {
      previous = (await client.getRankings(key, { week: previousWeek })).body;
    } catch (err) {
      if (!hasCode(err, 'WEEK_NOT_MEASURED', 'NO_PREVIOUS') && err.status !== 404) throw err;
    }
    let wikiCited = null;
    try {
      const { domains } = (await client.getCitations(key, { week })).body;
      const found = list(domains).find((d) => d.domain === WIKIPEDIA_KO);
      wikiCited = Number.isFinite(found?.responses) ? found.responses : null;
    } catch (err) {
      // 인용 도메인이 없어도 게시할 수 있다. 한도, 인증, 요일 문제는 전체를 멈춘다.
      if (hasCode(err, 'QUOTA_EXCEEDED', 'QUOTA_RESERVE', 'MAX_CALLS', 'UNAUTHORIZED', 'FORBIDDEN', 'SUNDAY_QUIET_DAY')) {
        throw err;
      }
    }
    return { matrix, rankings, previous, wikiCited };
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

function collectNames(fields) {
  const names = new Map();
  for (const [key, { matrix }] of fields) {
    for (const row of list(matrix.rows)) {
      const { mentions, trials, partial } = rowCounts(row);
      const label = cleanLabel(row.name);
      if (row.id === undefined || row.id === null || !label || !(mentions >= 1)) continue;
      const id = String(row.id);
      if (names.has(id)) {
        // 이름 페이지는 하나다. 횟수는 더하지 않고 처음 나온 분야의 값을 둔다.
        const known = names.get(id);
        if (!known.category_keys.includes(key)) known.category_keys.push(key);
        continue;
      }
      names.set(id, {
        id,
        slug: row.slug ? String(row.slug) : slugify(label),
        label,
        category_key: key,
        category_keys: [key],
        site_host: null,
        mentions_4w: mentions,
        trials_4w: trials,
        partial_surface: partial,
        wiki: null,
        questions: [],
        sources: [],
        source_domains: [],
        source_domain_count: 0,
        sources_checked: false,
        neighbors: [],
        new_this_week: false,
        official_site_known: false,
        partial: [],
      });
    }
  }
  return names;
}

// 4단계: 이름 하나의 문서 유무. 후보 제목을 순서대로 보고 처음 찾은 문서를 쓴다.
async function judgeName(label, titles, lookup) {
  const results = titleCandidates(label).map((t) => titles.get(t) ?? { ok: false });
  const found = results.find((r) => r.ok && (r.disambiguation || r.redirected || !r.missing));
  if (found) return classifyWikiMatch({ title: label, queryOk: true, wiki: found });
  // 한 후보라도 조회하지 못했으면 없다고 말하지 않는다.
  if (results.some((r) => !r.ok)) return classifyWikiMatch({ title: label, queryOk: false });
  const res = await lookup(label);
  return classifyWikiMatch({
    title: label, queryOk: true, wiki: { missing: true }, wikidataOk: res.ok, wikidata: res.candidates,
  });
}

// 6단계: 답변에서 엔티티 id와 인용만 꺼낸다. 답변 원문은 읽지 않는다.
function readQuestionResult({ question, responses }) {
  return {
    categories: list(question?.categories),
    responses: list(responses).map(({ entities, citations }) => ({
      entityIds: list(entities).map((e) => String(e.id)),
      citations: list(citations).map(({ url, title, type }) => ({ url, title, type })),
    })),
  };
}

export async function runRefresh({
  apiKey = process.env.GENRANK_API_KEY,
  storeDir = DEFAULT_STORE_DIR,
  snapshotPath = null,
  fetchImpl = fetch,
  wikiFetchImpl = fetch,
  now = () => new Date(),
  sleep,
  log = () => {},
  maxCalls = 600, // GenRank 호출 상한
  maxWikiCalls = MAX_WIKI_CALLS,
  fieldKeys = null,
  requireAllFields = true,
  minFields = 1, // requireAllFields가 false일 때 필요한 분야 수
  dryRun = false,
  allowSunday = false,
  perMinute = THRESHOLDS.RATE_LIMIT_DEFAULT_PER_MIN,
  pace = false,
  wikiIntervalMs = WIKI_INTERVAL_MS,
  timeoutMs = THRESHOLDS.API_TIMEOUT_MS,
} = {}) {
  const out = {
    status: 'failed', week_start: null, previous_week: null, reason: null, calls: 0, names: 0, blank: 0, published: false, snapshotPath: null,
  };
  if (!allowSunday && isSundayKST(now())) return { ...out, status: 'skipped_sunday', reason: 'sunday_kst' };
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    return { ...out, status: 'no_key', reason: 'GENRANK_API_KEY missing' };
  }

  const etagStore = createEtagStore(join(storeDir, 'http-cache.json'));
  const client = createGenRankClient({
    apiKey, fetchImpl, now, log, etagStore, sleep, timeoutMs, allowSunday, perMinute, pace,
  });
  const wiki = createWikimediaClient({
    fetchImpl: wikiFetchImpl, now, sleep, timeoutMs, minIntervalMs: wikiIntervalMs,
  });
  const finish = (status, reason = null, extra = {}) => (
    { ...out, status, reason, calls: client.stats.calls, ...extra }
  );

  try {
    return await refresh();
  } catch (err) {
    if (hasCode(err, 'QUOTA_EXCEEDED', 'QUOTA_RESERVE')) return finish('quota_exhausted', err.code);
    if (hasCode(err, 'SUNDAY_QUIET_DAY')) return finish('skipped_sunday', 'sunday_kst');
    return finish('failed', err.code || err.message);
  } finally {
    out.calls = client.stats.calls;
    if (!dryRun) {
      try {
        etagStore.flush();
      } catch {
        log({ path: 'http-cache.json', status: 0, code: 'CACHE_WRITE_FAILED' });
      }
    }
  }

  async function refresh() {
    const loaded = snapshotPath ? loadSnapshot({ snapshotPath }) : null;
    const prev = snapshotPath
      ? (loaded.snapshot.mode === 'live' ? loaded.snapshot : null)
      : loadLatestLive({ storeDir });

    const callsLeft = () => client.stats.calls < maxCalls;
    const wikiLeft = () => wiki.stats.requests < maxWikiCalls;

    // 본문을 저장하지 않으므로 304를 받으면 같은 요청을 다시 보내야 한다.
    // 호출이 두 배가 되지 않도록 조건부 요청은 /runs에만 쓴다.
    const api = Object.fromEntries(['getMatrix', 'getRankings', 'getCitations', 'getOverview', 'getEntity', 'getQuestionResults']
      .map((method) => [method, (target, params = {}) => {
        if (!callsLeft()) throw new GenRankError('MAX_CALLS', '호출 상한에 닿았다');
        return client[method](target, { ...params, conditional: false });
      }]));

    // 1. 새 주 확인
    let runsRes = await client.getRuns({ weeks: 4 });
    if (runsRes.notModified) runsRes = await client.getRuns({ weeks: 4, conditional: false });
    const runs = pickRuns(runsRes.body.runs);
    const run = runs[0];
    if (!run) return finish('unchanged', 'no_completed_run');
    const week = run.week_start;
    if (prev && prev.edition.week_start >= week) return finish('unchanged', 'no_new_week', { week_start: week });
    const previousWeek = runs.find((r) => r.week_start < week)?.week_start
      ?? prev?.edition.previous_week ?? prev?.edition.week_start ?? addDays(week, -7);
    Object.assign(out, { week_start: week, previous_week: previousWeek });

    // 2~3. 분야
    const cats = new Map(list((await client.getCategories({ conditional: false })).body.categories).map((c) => [c.key, c]));
    const targetKeys = fieldKeys ?? ALL_FIELD_KEYS;
    const missingFields = targetKeys.filter((key) => !cats.has(key));
    if (requireAllFields && missingFields.length > 0) return finish('failed', `missing_fields:${missingFields.join(',')}`);

    const fields = new Map();
    for (const key of targetKeys.filter((k) => cats.has(k))) {
      const field = await fetchField(api, key, week, previousWeek);
      if (field) fields.set(key, field);
    }
    const fieldName = (key) => cleanExternalText(cats.get(key)?.name_ko) || FIELD_BY_KEY[key]?.name || key;

    // 4. 문서 유무
    const names = collectNames(fields);
    const allNames = () => [...names.values()];
    const titles = await wiki.queryTitles([...new Set(allNames().flatMap((n) => titleCandidates(n.label)))]);
    const lookup = (label) => (wikiLeft() ? wiki.lookupWikidata(label) : { ok: false });
    let checkedCount = 0;
    for (const name of allNames()) {
      const { status, wikiTitle, otherLang, reason } = await judgeName(name.label, titles, lookup);
      if (reason !== 'lookup_failed') checkedCount += 1;
      name.wiki = {
        status,
        wiki_title: wikiTitle,
        other_lang: otherLang,
        backlinks: null,
        checked_at: now().toISOString(),
        checked_by_hand: false,
        first_blank_at: isBlankStatus(status) ? prev?.names[name.id]?.wiki?.first_blank_at ?? week : null,
      };
    }
    const wikiCheckedAt = now().toISOString();
    const isBlank = (n) => isBlankStatus(n.wiki.status);
    const inField = (key) => allNames().filter((n) => n.category_keys.includes(key));

    // 5. 준비지 대상. 도중에 상한에 닿아도 모든 분야의 앞 이름이 남도록 분야를 돌아가며 받는다.
    const ranked = [...fields.keys()].map((key) => (
      byMentions(inField(key).filter(isBlank)).slice(0, THRESHOLDS.PREP_NAMES_PER_FIELD)
    ));
    const targets = [...new Set(
      Array.from({ length: THRESHOLDS.PREP_NAMES_PER_FIELD }, (_, i) => ranked.map((r) => r[i])).flat().filter(Boolean),
    )];
    const movedIds = new Map(); // 합쳐진 이름의 옛 id → 새 id
    const currentId = (id) => movedIds.get(String(id)) ?? String(id);
    const coMentions = new Map();

    async function readOverview(name) {
      let overview;
      try {
        overview = (await api.getOverview(name.id)).body;
      } catch (err) {
        if (!hasCode(err, 'REDIRECTED') || !err.redirectedTo) throw err;
        const oldId = name.id;
        overview = (await api.getOverview(err.redirectedTo)).body;
        names.delete(oldId);
        movedIds.set(oldId, err.redirectedTo);
        const existing = names.get(err.redirectedTo);
        if (existing) {
          // 합쳐진 쪽이 이미 목록에 있으면 그 이름만 남긴다.
          existing.category_keys = [...new Set([...existing.category_keys, ...name.category_keys])];
          return;
        }
        name.id = err.redirectedTo;
        if (overview.entity?.slug) name.slug = String(overview.entity.slug);
        names.set(name.id, name);
      }

      name.partial = list(overview.partial).filter((p) => typeof p === 'string');
      name.questions = list(overview.questions)
        .filter((q) => q.slug && q.status !== 'retired')
        .map((q) => ({ slug: String(q.slug), text: cleanLabel(q.text, 200) }))
        .filter((q) => q.text)
        .slice(0, THRESHOLDS.QUESTIONS_PER_NAME);
      coMentions.set(name, list(overview.co_mentions).slice(0, THRESHOLDS.NEIGHBOR_POOL)
        .map((c) => cleanLabel(c.name))
        .filter((label) => label && label !== name.label));

      let { entity } = overview;
      if (!entity || !('site' in entity)) entity = (await api.getEntity(name.id)).body.entity;
      name.site_host = normalizeOfficialHost(entity?.site?.host);
      name.official_site_known = name.site_host !== null;
    }

    for (const name of targets) {
      try {
        await readOverview(name);
      } catch (err) {
        if (hasCode(err, 'GONE')) names.delete(name.id);
        // 상한, 없는 이름, 거듭된 이동은 그 이름만 확인하지 못한 채로 둔다.
        else if (!hasCode(err, 'MAX_CALLS', 'REDIRECTED') && err.status !== 404) throw err;
      }
    }
    const liveTargets = targets.filter((n) => names.get(n.id) === n);

    // 6. 출처 후보. 값이 null이면 이번 주 결과가 없는 질문, 키가 없으면 상한 때문에 받지 못한 질문이다.
    const results = new Map();
    for (let i = 0; i < THRESHOLDS.QUESTIONS_PER_NAME * liveTargets.length; i += 1) {
      const slug = liveTargets[i % liveTargets.length].questions[Math.floor(i / liveTargets.length)]?.slug;
      if (!slug || results.has(slug)) continue;
      if (!callsLeft()) break;
      try {
        results.set(slug, readQuestionResult((await api.getQuestionResults(slug, { week })).body));
      } catch (err) {
        if (err.status !== 404 && !hasCode(err, 'GONE')) throw err;
        results.set(slug, null);
      }
    }
    for (const name of liveTargets) {
      const received = name.questions.filter((q) => results.get(q.slug));
      const answers = received.map((question) => ({
        question,
        week_start: week,
        responses: results.get(question.slug).responses
          .filter((r) => r.entityIds.some((id) => currentId(id) === name.id)),
      }));
      const { sources, domains, D } = summarizeSources(limitSources(buildSourceCandidates(answers, name.site_host)));
      const skipped = name.questions.some((q) => !results.has(q.slug));
      Object.assign(name, {
        sources,
        source_domains: domains,
        source_domain_count: D,
        sources_checked: received.length > 0 && (!skipped || D >= THRESHOLDS.MIN_SOURCE_DOMAINS),
      });
    }

    // 7. 이어 줄 문서와 역링크
    const neighborLabels = [...new Set(liveTargets.flatMap((n) => coMentions.get(n) ?? []))];
    const neighborPages = wikiLeft() ? await wiki.queryTitles(neighborLabels) : new Map();
    for (const name of liveTargets) {
      name.neighbors = (coMentions.get(name) ?? [])
        .map((label) => ({ label, page: neighborPages.get(label) }))
        .filter(({ page }) => page?.ok && !page.missing && !page.redirected && !page.disambiguation)
        .slice(0, THRESHOLDS.NEIGHBORS_PER_NAME)
        .map(({ label, page }) => ({ label, wiki_title: page.title, status: 'exists' }));
      if (wikiLeft()) name.wiki.backlinks = await wiki.backlinksCount(name.label);
    }

    // 주간 변화
    const newIds = new Set();
    for (const [key, { rankings, previous }] of fields) {
      const ids = (r) => list(r?.rankings).map((x) => currentId(x.id));
      const change = computeNew({
        currentIds: ids(rankings),
        previousIds: previous ? ids(previous) : null,
        blankIds: inField(key).filter(isBlank).map((n) => n.id),
        methodologyPrev: previous?.methodology_version,
        methodologyCur: rankings.methodology_version,
      });
      for (const id of change.newIds) newIds.add(id);
    }
    for (const id of newIds) names.get(id).new_this_week = true;
    const statuses = (all) => Object.fromEntries(all.map((n) => [n.id, n.wiki.status]));

    const questions = {};
    for (const name of liveTargets) {
      for (const { slug, text } of name.questions) {
        const own = results.get(slug)?.categories.find((key) => fields.has(key)) ?? name.category_key;
        questions[slug] ??= {
          slug, text, category_key: own, category_name: fieldName(own), blank_slugs: [], week_start: week,
        };
        questions[slug].blank_slugs.push(name.slug);
      }
    }
    const questionCount = (key) => {
      const { questions: q } = cats.get(key);
      if (Number.isFinite(q)) return q;
      return Array.isArray(q) ? q.length : Object.values(questions).filter((x) => x.category_key === key).length;
    };

    const finishedAt = now().toISOString();
    const { quota, calls, lastStaleAt } = client.stats;
    const snapshot = {
      schema_version: 1,
      mode: 'live',
      fixture: false,
      edition: {
        week_start: week,
        previous_week: previousWeek,
        methodology_version: mostFrequent([...fields.values()].map((f) => f.rankings.methodology_version).filter(Boolean)),
        state: 'live',
        run_completed_at: run.completed_at ?? null,
        published_at: finishedAt,
        stale_at: lastStaleAt,
      },
      meta: {
        generated_at: finishedAt,
        generator: 'refresh',
        fixture: false,
        wiki_checked_at: wikiCheckedAt,
        genrank_refresh: {
          status: 'ok',
          last_error: null,
          last_code: null,
          quota_day_remaining: quota.dayRemaining,
          quota_month_remaining: quota.monthRemaining,
          last_attempt_at: finishedAt,
          calls,
        },
      },
      categories: [...fields].map(([key, field]) => ({
        key,
        name: fieldName(key),
        question_count: questionCount(key),
        wiki_cited_answers: field.wikiCited,
        wiki_cited_week: week,
        name_ids: byMentions(inField(key)).map((n) => n.id),
      })),
      names: Object.fromEntries(names),
      questions,
      new_name_ids: [...newIds],
      filled_name_ids: computeFilled(statuses(Object.values(prev?.names ?? {})), statuses(allNames())),
    };
    const summary = { names: names.size, blank: allNames().filter(isBlank).length };

    // 8. 게시 조건. 대조율은 합쳐지거나 내려간 이름을 빼기 전의 전체 수로 센다.
    const judged = collectNames(fields).size;
    const unmet = [];
    const requiredFields = requireAllFields ? targetKeys.length : minFields;
    if (fields.size < requiredFields) unmet.push('fields_incomplete');
    if (judged === 0 || checkedCount / judged < THRESHOLDS.WIKI_CHECKED_RATIO) unmet.push('wiki_check_incomplete');
    if (!allNames().some((n) => isBlank(n) && n.source_domain_count >= THRESHOLDS.MIN_SOURCE_DOMAINS)) {
      unmet.push('no_ready_name');
    }
    // 오래된 응답이 섞였으면 보여 줄 이전 에디션이 있는 한 바꾸지 않는다.
    if (lastStaleAt && prev) unmet.push('stale_data');

    if (unmet.length > 0) {
      snapshot.edition.state = 'building';
      snapshot.edition.published_at = null;
      const path = dryRun ? null : saveBuilding(snapshot, { storeDir });
      return finish('partial', unmet.join(','), { ...summary, snapshotPath: path });
    }
    if (dryRun) return finish('updated', 'dry_run', summary);
    const { latestPath } = saveSnapshot(snapshot, { storeDir });
    return finish('updated', null, { ...summary, published: true, snapshotPath: latestPath });
  }
}
