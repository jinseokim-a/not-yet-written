// 아직 없는 문서 — 브라우저에서 준비지의 재확인·뼈대와 첫 문단 초안·편집 수첩·빈칸 스튜디오를 맡는다.
// 서버 응답과 같은 규칙으로 위키 문법 뼈대를 만든다(core/skeleton.mjs와 같은 형식).
(function () {
  'use strict';

  var PREP_KEY = 'nyw:prep:v1';
  var LAST_FIELD_KEY = 'nyw:lastField:v1';
  var CHECK_KEY = 'nyw:check:v1';
  var FIELDS_KEY = 'nyw:fields:v1';
  var VISIT_KEY = 'nyw:visit:v1';
  var CHECK_STEPS = ['verify', 'read', 'copy', 'edit'];
  var DAY_MS = 24 * 3600 * 1000;
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var TRACKING = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'gclid', 'fbclid', 'igshid', 'mc_cid', 'mc_eid', 'yclid', '_hsenc', '_hsmi', 'srsltid',
  ];
  var FULLWIDTH = { '[': '［', ']': '］', '{': '｛', '}': '｝', '|': '｜', '<': '〈', '>': '〉' };

  function each(nodes, fn) { Array.prototype.forEach.call(nodes, fn); }
  function readJson(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (err) { return null; }
  }
  function readStore(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (err) { return null; }
  }
  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (err) { /* 저장 불가 */ }
  }

  // ── 기다림·빈 결과·실패 문구: 서버가 #state-data에 넣어 준 값을 쓰고, 없으면 여기 적은 문장을 쓴다 ──
  var stateData = null;
  function getStateData() {
    if (!stateData) stateData = readJson('state-data') || {};
    return stateData;
  }
  function ST(key, fallback) {
    var v = getStateData()[key];
    return typeof v === 'string' ? v : fallback;
  }

  function normalizeTitle(s) {
    return String(s == null ? '' : s).normalize('NFC').trim().replace(/\s+/g, ' ');
  }
  function escapeWiki(s, maxLen) {
    var t = normalizeTitle(s).replace(/[\[\]{}|<>]/g, function (c) { return FULLWIDTH[c]; });
    return Array.from(t).slice(0, maxLen).join('').trim();
  }
  function escapeWikiUrl(url) {
    return url.replace(/[\[\]{}|<>"']/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }
  // core/sources.mjs의 normalizeUrl과 같은 규칙. 남는 쿼리의 인코딩은 바꾸지 않는다.
  function normalizeUrl(raw) {
    try {
      var u = new URL(String(raw).trim());
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      var kept = u.search.slice(1).split('&').filter(function (part) {
        return part !== '' && TRACKING.indexOf(part.split('=')[0].toLowerCase()) < 0;
      });
      return u.protocol + '//' + u.host + (u.pathname.replace(/\/+$/, '') || '/') + (kept.length ? '?' + kept.join('&') : '');
    } catch (err) {
      return null;
    }
  }
  function buildSkeleton(config, sources) {
    var head = "'''" + escapeWiki(config.title, 120) + "'''\n\n";
    var body = (config.sections || []).map(function (s) { return '== ' + escapeWiki(s, 120) + ' ==\n\n'; }).join('');
    var refs = (sources || []).map(function (source) {
      var normalized = normalizeUrl(source.url);
      if (!normalized) return '';
      var url = escapeWikiUrl(normalized);
      var title = escapeWiki(source.title, 160) || url;
      return '* [' + url + ' ' + title + '] (확인일: ' + (config.date || 'YYYY-MM-DD') + ')\n';
    }).join('');
    return head + body + '== 각주 ==\n{{각주}}\n\n== 참고 자료 ==\n' + refs;
  }

  function validSources(sources) {
    return (sources || []).filter(function (source) { return normalizeUrl(source.url); });
  }
  // 첫 문단 자리와 각주(core/skeleton.mjs의 buildWikiDraft와 같은 결과). 정의 문장은 사람이 쓴다.
  function buildDraft(config, sources) {
    var refs = validSources(sources).map(function (source, idx) {
      var url = escapeWikiUrl(normalizeUrl(source.url));
      return '<ref name="src-' + (idx + 1) + '">{{웹 인용 |url=' + url
        + ' |제목=' + (escapeWiki(source.title, 160) || url)
        + ' |확인날짜=' + (config.date || 'YYYY-MM-DD') + '}}</ref>';
    });
    if (!refs.length) return '';
    return "'''" + escapeWiki(config.title, 120) + "'''은/는 〔첫 문장을 직접 쓴다〕." + refs.join('')
      + '\n\n== 각주 ==\n{{각주}}\n';
  }

  function checkedSources() {
    var boxes = document.querySelectorAll('.src-cb');
    var out = [];
    Array.prototype.forEach.call(boxes, function (cb) {
      if (cb.checked) out.push({ url: cb.getAttribute('data-url') || '', title: cb.getAttribute('data-title') || '' });
    });
    return out;
  }

  // ── 준비 중 목록(localStorage에만 저장) ──
  function readPrep() {
    try {
      var a = JSON.parse(localStorage.getItem(PREP_KEY) || '[]');
      return Array.isArray(a) ? a.filter(function (x) { return x && x.slug; }) : [];
    } catch (err) { return []; }
  }
  function writePrep(list) {
    try { localStorage.setItem(PREP_KEY, JSON.stringify(list.slice(0, 30))); } catch (err) { /* 저장 불가 */ }
  }
  function formatShortDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var kst = new Date(d.getTime() + 9 * 3600 * 1000);
    var mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
    var dd = String(kst.getUTCDate()).padStart(2, '0');
    return mm + '-' + dd;
  }
  // 첫 화면의 '이어 쓰기' 링크. 준비 중 목록이 비면 감춘다.
  function renderResumePrep(list) {
    var resume = document.getElementById('resume-prep');
    if (!resume) return;
    resume.textContent = '';
    resume.hidden = !list.length;
    if (!list.length) return;
    var a = document.createElement('a');
    a.href = '/n/' + encodeURIComponent(list[0].slug);
    a.textContent = '내 준비 목록 이어 쓰기 — ' + (list[0].label || list[0].slug);
    resume.appendChild(document.createTextNode(' · '));
    resume.appendChild(a);
  }
  function renderPrepNav() {
    var list = readPrep();
    renderResumePrep(list);
    var nav = document.getElementById('prep-nav');
    var panel = document.getElementById('prep-panel');
    var count = document.getElementById('prep-count');
    if (!nav || !panel || !count) return;
    if (!list.length) {
      nav.hidden = true;
      panel.hidden = true;
      panel.textContent = '';
      return;
    }
    nav.hidden = false;
    count.textContent = String(list.length);
    panel.textContent = '';
    var title = document.createElement('p');
    title.className = 'prep-panel-title';
    title.textContent = '준비하던 문서 ' + list.length + '개';
    panel.appendChild(title);
    var ul = document.createElement('ul');
    ul.className = 'prep-list';
    list.forEach(function (item) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '/n/' + encodeURIComponent(item.slug);
      a.textContent = item.label || item.slug;
      li.appendChild(a);
      var when = document.createElement('span');
      when.className = 'muted';
      when.textContent = ' ' + formatShortDate(item.savedAt);
      li.appendChild(when);
      ul.appendChild(li);
    });
    panel.appendChild(ul);
    var clear = document.createElement('button');
    clear.type = 'button';
    clear.id = 'prep-clear';
    clear.className = 'secondary link-button';
    clear.textContent = '한 번에 지우기';
    clear.addEventListener('click', function () {
      try { localStorage.removeItem(PREP_KEY); } catch (err) { /* 무시 */ }
      renderPrepNav();
    });
    panel.appendChild(clear);
  }
  function savePrep() {
    var prep = document.getElementById('prep');
    if (!prep) return;
    var slug = prep.getAttribute('data-slug');
    var label = prep.getAttribute('data-label') || slug;
    if (!slug) return;
    var list = readPrep();
    if (!list.some(function (x) { return x.slug === slug; })) {
      list.unshift({ slug: slug, label: label, savedAt: new Date().toISOString() });
      writePrep(list);
    }
    renderPrepNav();
  }

  function bindPrepNav() {
    var toggle = document.getElementById('prep-toggle');
    var panel = document.getElementById('prep-panel');
    if (!toggle || !panel) return;
    toggle.addEventListener('click', function () {
      var open = panel.hidden;
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    renderPrepNav();
  }

  // ── 마지막 분야 기억 ──
  function rememberField() {
    var active = document.querySelector('.chips a[aria-current="page"]');
    if (!active) return;
    var m = /^\/f\/([^/?#]+)$/.exec(active.getAttribute('href') || '');
    if (!m) return;
    try { localStorage.setItem(LAST_FIELD_KEY, decodeURIComponent(m[1])); } catch (err) { /* 무시 */ }
  }
  // 지난 방문 기록이 있으면 첫 화면에 머문다. 옮기면 '지난 방문 이후' 요약을 볼 수 없다.
  function redirectToLastField() {
    if (location.pathname !== '/' || location.search) return;
    if (readVisit()) return;
    var key;
    try { key = localStorage.getItem(LAST_FIELD_KEY); } catch (err) { return; }
    if (!key) return;
    var chips = document.querySelectorAll('.chips a[href]');
    var match = null;
    Array.prototype.forEach.call(chips, function (a) {
      if (a.getAttribute('href') === '/f/' + encodeURIComponent(key) || a.getAttribute('href') === '/f/' + key) match = a;
    });
    if (match) location.replace(match.getAttribute('href'));
  }

  // ── 준비지: 체크 → 뼈대 미리보기 → 복사 → 저장 ──
  function initPrep() {
    var prep = document.getElementById('prep');
    if (!prep) return;
    var config = readJson('skeleton-data');
    var textEl = document.getElementById('skeleton-text');
    var copyBtn = document.getElementById('copy-skeleton');
    var status = document.getElementById('copy-status');
    var fallback = document.getElementById('copy-fallback');
    var fallbackHint = document.getElementById('copy-fallback-hint');

    function currentSkeleton() {
      if (!config) return '';
      return buildSkeleton(config, checkedSources());
    }
    var refreshDraft = initDraftBuilder(config, showFallback);
    function refreshPreview() {
      if (textEl && config) textEl.textContent = currentSkeleton();
      refreshDraft();
    }
    Array.prototype.forEach.call(document.querySelectorAll('.src-cb'), function (cb) {
      cb.addEventListener('change', refreshPreview);
    });
    refreshPreview();

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var sources = checkedSources();
        var text = currentSkeleton();
        var doneText = sources.length
          ? '복사했다. 출처 ' + sources.length + '개 포함'
          : '복사했다. 출처는 비어 있다';
        function markDone() {
          copyBtn.textContent = doneText;
          copyBtn.classList.add('done');
          if (status) status.textContent = doneText;
          savePrep();
          autoCheckStep('copy');
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markDone, function () { showFallback(text, status); });
        } else {
          showFallback(text, status);
        }
      });
    }
    function showFallback(text, statusEl) {
      if (fallback) {
        fallback.value = text;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
      if (fallbackHint) fallbackHint.hidden = false;
      if (statusEl) statusEl.textContent = '복사 권한이 없어 글상자에 펼쳤다. 길게 눌러 전체를 복사한다.';
      savePrep();
    }

    var shareBtn = document.getElementById('share-name');
    if (shareBtn) {
      shareBtn.addEventListener('click', function () {
        var url = shareBtn.getAttribute('data-url') || location.href;
        var label = prep.getAttribute('data-label') || document.title;
        if (navigator.share) {
          navigator.share({ title: label + ' — 아직 없는 문서', url: url }).then(function () {
            shareBtn.textContent = '공유 창을 열었다';
          }).catch(function () { /* 취소 */ });
          return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            shareBtn.textContent = '주소를 복사했다';
          }).catch(function () { shareBtn.textContent = url; });
        } else {
          shareBtn.textContent = url;
        }
      });
    }

    runRecheck();
  }

  // ── 첫 문단·각주 초안: 체크한 출처로만 조립한다. 체크가 바뀔 때 부를 함수를 돌려준다 ──
  function initDraftBuilder(config, showFallback) {
    var preview = document.getElementById('draft-preview');
    var count = document.getElementById('draft-status');
    var copyBtn = document.getElementById('copy-draft');
    var status = document.getElementById('draft-copy-status');
    if (!config || !preview || !copyBtn) return function () {};
    var label = copyBtn.textContent;
    var timer = 0;

    copyBtn.addEventListener('click', function () {
      var n = validSources(checkedSources()).length;
      if (!n) {
        if (status) status.textContent = '먼저 출처를 하나 이상 체크한다.';
        return;
      }
      var draft = buildDraft(config, checkedSources());
      if (!navigator.clipboard || !navigator.clipboard.writeText) { showFallback(draft, status); return; }
      navigator.clipboard.writeText(draft).then(function () {
        clearTimeout(timer);
        copyBtn.textContent = '복사했다 · 각주 ' + n + '개';
        timer = setTimeout(function () { copyBtn.textContent = label; }, 1500);
        if (status) status.textContent = '첫 문단·각주 초안을 복사했다. 출처 ' + n + '개.';
        savePrep();
        autoCheckStep('copy');
      }, function () { showFallback(draft, status); });
    });

    return function refreshDraft() {
      var n = validSources(checkedSources()).length;
      if (count) count.textContent = '체크한 출처 ' + n + '개 · 각주 ' + n + '개';
      preview.textContent = n
        ? buildDraft(config, checkedSources())
        : ST('draftEmpty', '출처를 하나 이상 체크하면 첫 문단에 각주가 붙는다.');
      preview.setAttribute('data-state', n ? 'ready' : 'empty');
    };
  }

  // ── 내 편집 수첩: 체크리스트·관심 분야·지난 방문. 이 브라우저에만 저장한다 ──
  function readChecks() {
    var saved = readStore(CHECK_KEY);
    var out = {};
    // 깨진 값은 버린다.
    Object.keys(saved && typeof saved === 'object' ? saved : {}).forEach(function (slug) {
      if (countSteps(saved[slug])) out[slug] = saved[slug];
    });
    return out;
  }
  function countSteps(entry) {
    return CHECK_STEPS.filter(function (step) { return entry && entry[step] === true; }).length;
  }
  function checkBoxes(box) { return box.querySelectorAll('input[data-step]'); }
  function showProgress(box) {
    var done = 0;
    each(checkBoxes(box), function (input) { if (input.checked) done += 1; });
    var text = done + '/' + CHECK_STEPS.length + ' · ' + Math.round((done / CHECK_STEPS.length) * 100) + '%';
    var bar = document.getElementById('checklist-progress');
    var line = document.getElementById('checklist-progress-text');
    if (bar) { bar.value = done; bar.setAttribute('aria-valuetext', text); }
    if (line) line.textContent = text;
  }
  function saveChecklist(box) {
    var slug = box.getAttribute('data-slug');
    var entry = { label: box.getAttribute('data-label') || slug };
    each(checkBoxes(box), function (input) { entry[input.getAttribute('data-step')] = input.checked; });
    entry.updatedAt = new Date().toISOString();
    var all = readChecks();
    // 체크를 모두 풀면 준비 중인 이름으로 세지 않는다.
    if (countSteps(entry)) all[slug] = entry;
    else delete all[slug];
    writeStore(CHECK_KEY, all);
    showProgress(box);
  }
  function initChecklist() {
    var box = document.getElementById('edit-checklist');
    if (!box) return;
    var saved = readChecks()[box.getAttribute('data-slug')] || {};
    each(checkBoxes(box), function (input) {
      input.checked = saved[input.getAttribute('data-step')] === true;
      input.addEventListener('change', function () { saveChecklist(box); });
    });
    showProgress(box);
  }
  function autoCheckStep(step) {
    var box = document.getElementById('edit-checklist');
    var input = box && box.querySelector('input[data-step="' + step + '"]');
    if (!input) return;
    input.checked = true;
    saveChecklist(box);
  }

  function readInterests() {
    var saved = readStore(FIELDS_KEY);
    return Array.isArray(saved) ? saved.filter(function (key) { return typeof key === 'string'; }) : [];
  }
  function renderMyFields(keys) {
    var section = document.getElementById('my-fields');
    var list = document.getElementById('my-fields-list');
    var fields = readJson('fields-data');
    if (!section || !list || !Array.isArray(fields)) return;
    var mine = fields.filter(function (f) { return keys.indexOf(f.key) >= 0; });
    list.textContent = '';
    mine.forEach(function (f) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '/f/' + encodeURIComponent(f.key);
      a.textContent = f.name;
      li.appendChild(a);
      list.appendChild(li);
    });
    section.hidden = !mine.length;
  }
  function initInterests() {
    var buttons = document.querySelectorAll('.interest-toggle');
    function draw() {
      var keys = readInterests();
      each(buttons, function (btn) {
        var on = keys.indexOf(btn.getAttribute('data-field')) >= 0;
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.textContent = on ? '관심 분야에서 빼기' : btn.getAttribute('data-label-off');
      });
      renderMyFields(keys);
    }
    each(buttons, function (btn) {
      btn.setAttribute('data-label-off', btn.textContent);
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-field');
        var keys = readInterests();
        var next = keys.filter(function (k) { return k !== key; });
        if (next.length === keys.length) next.push(key);
        writeStore(FIELDS_KEY, next);
        draw();
      });
    });
    draw();
  }

  function readVisit() {
    var visit = readStore(VISIT_KEY);
    return visit && formatShortDate(visit.at) ? visit : null;
  }
  function nameLink(slug, text) {
    var a = document.createElement('a');
    a.href = '/n/' + encodeURIComponent(slug);
    a.textContent = text;
    return a;
  }
  function renderRevisit(prev, data) {
    var section = document.getElementById('revisit');
    var line = document.getElementById('revisit-text');
    if (!section || !line) return;
    var seen = Array.isArray(prev.seenNew) ? prev.seenNew : [];
    var fresh = data.newNames.filter(function (n) { return seen.indexOf(n.slug) < 0; });
    // 목록은 60개까지만 오므로, 주가 바뀌었으면 목록 밖의 새 이름도 더해 센다.
    var beyond = prev.week === data.week ? 0 : Math.max(0, (data.totalNew || 0) - data.newNames.length);
    var checks = readChecks();
    var slugs = Object.keys(checks).sort(function (a, b) {
      return String(checks[b].updatedAt || '').localeCompare(String(checks[a].updatedAt || ''));
    });
    var done = slugs.reduce(function (sum, slug) { return sum + countSteps(checks[slug]); }, 0);
    var work = slugs.length
      ? '준비 중 ' + slugs.length + '개(체크 ' + done + '/' + slugs.length * CHECK_STEPS.length + ')'
      : '체크한 편집 없음';

    line.textContent = '지난 방문 ' + formatShortDate(prev.at) + ' · ' + work + ' · 그 뒤 새 이름 ' + (fresh.length + beyond) + '개';
    if (slugs.length) {
      line.appendChild(document.createTextNode(' '));
      line.appendChild(nameLink(slugs[0], '이어서 준비하기 — ' + (checks[slugs[0]].label || slugs[0])));
    }
    if (fresh.length) {
      line.appendChild(document.createTextNode(' · '));
      line.appendChild(nameLink(fresh[0].slug, fresh[0].label));
      line.appendChild(document.createTextNode(' 새로 뜬 이름 보기'));
    }
    section.hidden = false;
  }
  function initRevisit() {
    var data = readJson('revisit-data');
    if (!data || !Array.isArray(data.newNames)) return;
    var prev = readVisit();
    if (prev) renderRevisit(prev, data);
    writeStore(VISIT_KEY, {
      at: new Date().toISOString(),
      week: data.week,
      seenNew: data.newNames.map(function (n) { return n.slug; }),
    });
  }

  // ── 다음 측정: 저장된 화면을 며칠 뒤에 열어도 남은 날이 맞도록 지금 시각으로 다시 센다 ──
  function initCountdown() {
    var line = document.getElementById('next-measure');
    var when = document.getElementById('next-measure-when');
    if (!line || !when) return;
    var next = Date.parse(line.getAttribute('data-next') || '');
    if (isNaN(next)) return;
    var now = Date.now();
    while (now - next >= DAY_MS) next += 7 * DAY_MS;
    var started = now >= next;
    var days = started ? 0 : Math.ceil((next - now) / DAY_MS);
    var kst = new Date(next + 9 * 3600 * 1000);
    line.firstChild.textContent = '다음 측정 시작까지 ' + days + '일';
    when.textContent = started
      ? ' · 오늘 새 측정이 시작된다'
      : ' · ' + (kst.getUTCMonth() + 1) + '월 ' + kst.getUTCDate() + '일 (' + WEEKDAYS[kst.getUTCDay()] + ') 00:00 KST';
  }

  // ── 주소 복사: 복사할 수 없으면 골라 쓸 수 있게 주소를 그대로 보여 준다 ──
  function initCopyText() {
    each(document.querySelectorAll('[data-copy-text]'), function (btn) {
      var label = btn.textContent;
      var value = btn.getAttribute('data-copy-text') || '';
      var timer = 0;
      function showValue() { clearTimeout(timer); btn.textContent = value; }
      btn.addEventListener('click', function () {
        if (!navigator.clipboard || !navigator.clipboard.writeText) { showValue(); return; }
        navigator.clipboard.writeText(value).then(function () {
          clearTimeout(timer);
          btn.textContent = '복사했다';
          timer = setTimeout(function () { btn.textContent = label; }, 1500);
        }, showValue);
      });
    });
  }

  // ── 빈칸 스튜디오: 분야·최소 답변·정렬로 거르고, 고른 이름의 카드·인용·링크를 바꾼다 ──
  function initStudio() {
    var data = readJson('studio-data');
    var list = document.getElementById('studio-list');
    if (!data || !list || !Array.isArray(data.items) || !data.items.length) return;
    var items = data.items;
    var field = 'all';
    var sort = 'mentions';
    var min = 1;
    var selected = items[0].slug;
    var $ = function (id) { return document.getElementById(id); };
    var chips = document.querySelectorAll('.studio-chip');

    function byLabel(a, b) { return a.label.localeCompare(b.label, 'ko'); }
    var ORDER = {
      mentions: function (a, b) { return b.mentions - a.mentions || (b.domains || 0) - (a.domains || 0) || byLabel(a, b); },
      domains: function (a, b) { return (b.domains || 0) - (a.domains || 0) || b.mentions - a.mentions || byLabel(a, b); },
      label: byLabel,
    };
    function facts(it) { return 'AI 답변 ' + it.mentions + '번 · ' + (it.domains == null ? '인용 도메인 확인 전' : '인용 도메인 ' + it.domains + '곳'); }
    function span(cls, text) {
      var el = document.createElement('span');
      el.className = cls;
      el.textContent = text;
      return el;
    }
    function row(it) {
      var li = document.createElement('li');
      li.className = 'studio-row';
      li.setAttribute('data-slug', it.slug);
      li.setAttribute('data-field', it.fieldKey);
      li.setAttribute('data-mentions', it.mentions);
      li.setAttribute('data-domains', it.domains == null ? '' : it.domains);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-pick';
      btn.setAttribute('data-slug', it.slug);
      btn.appendChild(span('studio-name', it.label));
      btn.appendChild(span('studio-meta', facts(it) + ' · ' + it.fieldName));
      li.appendChild(btn);
      return li;
    }
    function markPicked() {
      each(list.querySelectorAll('.studio-pick'), function (btn) {
        btn.setAttribute('aria-pressed', btn.getAttribute('data-slug') === selected ? 'true' : 'false');
      });
    }
    function selectStudio(slug) {
      var it = items.filter(function (x) { return x.slug === slug; })[0];
      selected = it ? it.slug : null;
      $('studio-preview').hidden = !it;
      markPicked();
      if (!it) return;
      var card = '/card/' + encodeURIComponent(it.slug) + '.svg';
      $('studio-card-img').src = card;
      $('studio-card-img').alt = it.label + ' 빈칸 카드 — ' + facts(it) + ' · 한국어 위키백과 문서 없음';
      $('studio-quote').textContent = it.quote;
      $('studio-copy').setAttribute('data-quote', it.quote);
      $('studio-download').href = card;
      $('studio-download').setAttribute('download', it.label + '-빈칸카드.svg');
      $('studio-open').href = '/n/' + encodeURIComponent(it.slug);
      $('studio-genrank').href = it.source;
      $('studio-field').href = '/f/' + encodeURIComponent(it.fieldKey);
      $('studio-field').textContent = it.fieldName + ' 분야';
    }
    function drawStudio() {
      var shown = items.filter(function (it) {
        return (field === 'all' || it.fieldKey === field) && it.mentions >= min;
      }).sort(ORDER[sort] || ORDER.mentions);
      list.textContent = '';
      shown.forEach(function (it) { list.appendChild(row(it)); });
      list.scrollTop = 0;
      $('studio-count').textContent = '조건에 맞는 빈 문서 ' + shown.length + '개 · 전체 ' + items.length + '개';
      $('studio-empty').hidden = shown.length > 0;
      if (shown.some(function (it) { return it.slug === selected; })) markPicked();
      else selectStudio(shown.length ? shown[0].slug : null);
    }

    list.addEventListener('click', function (e) {
      var btn = e.target.closest('.studio-pick');
      if (btn) selectStudio(btn.getAttribute('data-slug'));
    });
    each(chips, function (chip) {
      chip.addEventListener('click', function () {
        field = chip.getAttribute('data-field');
        each(chips, function (c) { c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'); });
        drawStudio();
      });
    });
    function readSelects() {
      sort = $('studio-sort').value;
      min = Number($('studio-min').value) || 1;
    }
    each([$('studio-sort'), $('studio-min')], function (select) {
      select.addEventListener('change', function () { readSelects(); drawStudio(); });
    });
    // 뒤로 가기로 돌아와 브라우저가 고른 값을 되살렸으면 목록도 맞춘다.
    readSelects();
    if (sort !== 'mentions' || min !== 1) drawStudio();
  }

  // ── 준비 시점 위키백과 재확인 ──
  var recheckTimer = null;
  function runRecheck() {
    var prep = document.getElementById('prep');
    var recheck = document.getElementById('recheck');
    var extra = document.getElementById('recheck-extra');
    var last = document.getElementById('recheck-last');
    if (!prep || !recheck) return;
    var slug = prep.getAttribute('data-slug');
    var label = prep.getAttribute('data-label') || slug;
    var lastWhen = last ? last.textContent.replace(/에 마지막으로 확인했다\.?$/, '').trim() : '';
    if (recheckTimer) clearTimeout(recheckTimer);
    recheck.textContent = ST('rechecking', '위키백과를 다시 확인하는 중');
    recheck.className = 'recheck';
    recheck.setAttribute('data-state', 'pending');
    if (extra) { extra.hidden = true; extra.textContent = ''; }

    recheckTimer = setTimeout(function () {
      recheck.textContent = ST('recheckSlow', '위키백과 응답이 늦다. {when}에는 문서가 없었다.').replace('{when}', lastWhen);
      recheck.className = 'recheck state-caution';
      recheck.setAttribute('data-state', 'slow');
    }, 1200);

    function kstHHMM(iso) {
      var d = new Date(iso);
      if (isNaN(d.getTime())) d = new Date();
      var kst = new Date(d.getTime() + 9 * 3600 * 1000);
      return String(kst.getUTCHours()).padStart(2, '0') + ':' + String(kst.getUTCMinutes()).padStart(2, '0');
    }
    function showDirectLink(url, text) {
      if (!extra) return;
      extra.hidden = false;
      extra.textContent = '';
      if (url) {
        var a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = text || '위키백과에서 직접 확인';
        extra.appendChild(a);
      }
    }
    function showRetry() {
      if (!extra) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secondary link-button';
      btn.id = 'recheck-retry';
      btn.textContent = '다시 확인';
      btn.addEventListener('click', runRecheck);
      extra.appendChild(document.createTextNode(' '));
      extra.appendChild(btn);
    }
    function hidePrepActions() {
      var actions = document.getElementById('prep-actions');
      if (actions) actions.hidden = true;
      var bar = document.getElementById('copy-bar');
      if (bar) bar.hidden = true;
      var sk = document.querySelector('.skeleton-view');
      if (sk) sk.hidden = true;
      var draft = document.getElementById('draft-builder');
      if (draft) draft.hidden = true;
      if (fallbackNode()) fallbackNode().hidden = true;
    }
    function fallbackNode() { return document.getElementById('copy-fallback'); }

    fetch('/api/wiki-check/' + encodeURIComponent(slug), { headers: { Accept: 'application/json' } })
      .then(function (res) { return res.json().then(function (data) { return { res: res, data: data }; }); })
      .then(function (r) {
        clearTimeout(recheckTimer);
        var data = r.data || {};
        if (data.ok && data.status === 'none') {
          recheck.textContent = ST('recheckOk', '지금도 문서가 없다') + ' · ' + kstHHMM(data.checkedAt) + ' 확인';
          recheck.className = 'recheck recheck-ok';
          recheck.setAttribute('data-state', 'ok');
          showDirectLink(data.wikiUrl, '위키백과에서 직접 확인');
        } else if (data.ok && (data.status === 'exists' || data.status === 'redirect')) {
          recheck.textContent = ST('recheckExists', '그사이 {label} 문서가 생겼다')
            .replace('{label}', function () { return label; })
            + (data.status === 'redirect' ? ' (넘겨주기: ' + (data.wikiTitle || '') + ')' : '');
          recheck.className = 'recheck state-filled';
          recheck.setAttribute('data-state', 'filled');
          showDirectLink(data.wikiUrl, label + ' 문서 보기');
          hidePrepActions();
        } else if (data.ok && data.status === 'disambiguation') {
          recheck.textContent = ST('recheckCaution', '동음이의 문서가 있다. 직접 확인한다.');
          recheck.className = 'recheck state-caution';
          recheck.setAttribute('data-state', 'caution');
          showDirectLink(data.wikiUrl, '동음이의 문서 보기');
          showRetry();
        } else {
          recheck.textContent = ST('recheckFailed', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.');
          recheck.className = 'recheck state-caution';
          recheck.setAttribute('data-state', 'error');
          showDirectLink(data.searchUrl || data.wikiUrl, '위키백과에서 직접 확인');
          showRetry();
        }
      })
      .catch(function () {
        clearTimeout(recheckTimer);
        recheck.textContent = ST('recheckFailed', '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.');
        recheck.className = 'recheck state-caution';
        recheck.setAttribute('data-state', 'error');
        showRetry();
      });
  }

  // ── 이름·질문 찾기: 색인은 처음 입력할 때 한 번 받고, 넣은 글자는 서버로 보내지 않는다 ──
  function findKey(s) {
    return String(s == null ? '' : s).normalize('NFC').toLowerCase().trim();
  }
  function initFind() {
    var input = document.getElementById('find-q');
    var list = document.getElementById('find-results');
    if (!input || !list || !input.form) return;
    var index = null;
    var loading = null;

    function loadIndex() {
      if (loading) return;
      loading = fetch('/data/search.json', { headers: { Accept: 'application/json' } })
        .then(function (res) {
          if (!res.ok) throw new Error('search index ' + res.status);
          return res.json();
        })
        .then(function (data) {
          index = { names: data.names || [], questions: data.questions || [] };
          draw();
        })
        .catch(function () {
          loading = null; // 다음 입력 때 다시 받는다
          if (findKey(input.value).length >= 2) showMessage(ST('findError', '찾기 목록을 받지 못했다. 분야 칩을 눌러 본다.'), 'error');
        });
    }
    function showMessage(text, state) {
      list.textContent = '';
      var li = document.createElement('li');
      li.className = 'find-empty';
      li.textContent = text;
      list.appendChild(li);
      list.setAttribute('data-state', state);
      list.hidden = false;
    }
    function addHit(href, text, meta) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      var small = document.createElement('span');
      small.className = 'find-hit-meta';
      small.textContent = meta;
      a.appendChild(document.createTextNode(' '));
      a.appendChild(small);
      li.appendChild(a);
      list.appendChild(li);
    }
    function matching(items, field, key, max) {
      return items.filter(function (x) { return findKey(x[field]).indexOf(key) >= 0; }).slice(0, max);
    }
    function nameMeta(n) {
      var state = n.blank ? '문서 없음' : (n.unsure ? '문서 유무 확인 필요' : '문서 있음');
      return [n.field, n.mentions == null ? '' : 'AI 답변 ' + n.mentions + '번', state].filter(Boolean).join(' · ');
    }
    function draw() {
      var key = findKey(input.value);
      if (key.length < 2) {
        list.hidden = true;
        list.setAttribute('data-state', 'hidden');
        list.textContent = '';
        return;
      }
      if (!index) return;
      var names = matching(index.names, 'label', key, 8);
      var questions = matching(index.questions, 'text', key, 4);
      if (!names.length && !questions.length) {
        showMessage(ST('findEmpty', '찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다.'), 'empty');
        return;
      }
      list.textContent = '';
      names.forEach(function (n) { addHit('/n/' + encodeURIComponent(n.slug), n.label, nameMeta(n)); });
      questions.forEach(function (q) {
        addHit('/q/' + encodeURIComponent(q.slug), q.text, '문서 없는 이름 ' + q.blankCount + '개');
      });
      list.setAttribute('data-state', 'hits');
      list.hidden = false;
    }

    input.addEventListener('input', function () { loadIndex(); draw(); });
    input.form.addEventListener('submit', function (e) {
      var first = list.hidden ? null : list.querySelector('a');
      // 결과가 있으면 첫 결과로 초점을 옮긴다. 색인을 받는 중이면 결과가 그려질 때까지 머문다.
      if (first) { e.preventDefault(); first.focus(); }
      else if (loading && !index && findKey(input.value).length >= 2) e.preventDefault();
    });
    // 뒤로 가기로 돌아와 글자가 남아 있으면 결과도 되살린다.
    if (input.value) { loadIndex(); draw(); }
  }

  // ── 한 줄 복사: 복사할 수 없으면 같은 문장을 골라 준다 ──
  function initCopyQuote() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-copy-quote]'), bindCopyQuote);
  }
  function bindCopyQuote(btn) {
    var label = btn.textContent;
    var share = btn.closest('.sheet-share');
    var timer = 0;
    function findQuote() {
      if (!share) {
        var box = btn.closest('section') || document;
        return box.querySelector('.share-quote') || document.querySelector('.share-quote');
      }
      // 원고면에는 문장이 보이지 않으므로 공유 줄 아래에 한 번만 적는다.
      var line = share.nextElementSibling;
      if (!line || !line.classList.contains('share-quote')) {
        line = document.createElement('p');
        line.className = 'share-quote';
        line.textContent = btn.getAttribute('data-quote') || '';
        share.parentNode.insertBefore(line, share.nextSibling);
      }
      return line;
    }
    function selectQuote() {
      var quote = findQuote();
      var selection = window.getSelection ? window.getSelection() : null;
      if (!quote || !selection) return;
      selection.removeAllRanges();
      var range = document.createRange();
      range.selectNodeContents(quote);
      selection.addRange(range);
      clearTimeout(timer);
      btn.textContent = share ? '길게 눌러 복사' : '인용문을 골랐다 — 길게 눌러 복사';
    }
    function showCopied() {
      clearTimeout(timer);
      btn.textContent = '복사했다';
      timer = setTimeout(function () { btn.textContent = label; }, 1500);
    }
    btn.addEventListener('click', function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) { selectQuote(); return; }
      navigator.clipboard.writeText(btn.getAttribute('data-quote') || '').then(showCopied).catch(selectQuote);
    });
  }

  function boot() {
    bindPrepNav();
    initCopyQuote();
    initFind();
    rememberField();
    redirectToLastField();
    initChecklist();
    initPrep();
    initInterests();
    initRevisit();
    initCountdown();
    initCopyText();
    initStudio();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
