// 아직 없는 문서 — 브라우저에서 준비지의 재확인·뼈대 복사·준비 중 목록을 맡는다.
// 서버 응답과 같은 규칙으로 위키 문법 뼈대를 만든다(core/skeleton.mjs와 같은 형식).
(function () {
  'use strict';

  var PREP_KEY = 'nyw:prep:v1';
  var LAST_FIELD_KEY = 'nyw:lastField:v1';
  var TRACKING = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'gclid', 'fbclid', 'igshid', 'mc_cid', 'mc_eid', 'yclid', '_hsenc', '_hsmi', 'srsltid',
  ];
  var FULLWIDTH = { '[': '［', ']': '］', '{': '｛', '}': '｝', '|': '｜', '<': '〈', '>': '〉' };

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
  function normalizeUrl(raw) {
    try {
      var u = new URL(raw);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      u.hash = '';
      TRACKING.forEach(function (k) { u.searchParams.delete(k); });
      var pathname = u.pathname;
      if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
      if (!pathname) pathname = '/';
      var search = u.searchParams.toString();
      var port = u.port;
      if ((u.protocol === 'http:' && port === '80') || (u.protocol === 'https:' && port === '443')) port = '';
      return u.protocol + '//' + u.hostname.toLowerCase() + (port ? ':' + port : '') + pathname + (search ? '?' + search : '');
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

  function readSkeletonConfig() {
    var el = document.getElementById('skeleton-data');
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (err) { return null; }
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
  function redirectToLastField() {
    if (location.pathname !== '/' || location.search) return;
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
    var config = readSkeletonConfig();
    var textEl = document.getElementById('skeleton-text');
    var copyBtn = document.getElementById('copy-skeleton');
    var status = document.getElementById('copy-status');
    var fallback = document.getElementById('copy-fallback');
    var fallbackHint = document.getElementById('copy-fallback-hint');

    function currentSkeleton() {
      if (!config) return '';
      return buildSkeleton(config, checkedSources());
    }
    function refreshPreview() {
      if (textEl && config) textEl.textContent = currentSkeleton();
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
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markDone).catch(function () { showFallback(text); });
        } else {
          showFallback(text);
        }
      });
    }
    function showFallback(text) {
      if (fallback) {
        fallback.value = text;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
      }
      if (fallbackHint) fallbackHint.hidden = false;
      if (status) status.textContent = '복사 권한이 없어 글상자에 펼쳤다. 길게 눌러 전체를 복사한다.';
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
    recheck.textContent = '위키백과를 다시 확인하는 중';
    recheck.className = 'recheck';
    recheck.setAttribute('data-state', 'pending');
    if (extra) { extra.hidden = true; extra.textContent = ''; }

    recheckTimer = setTimeout(function () {
      recheck.textContent = '위키백과 응답이 늦다. ' + lastWhen + '에는 문서가 없었다.';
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
      if (fallbackNode()) fallbackNode().hidden = true;
    }
    function fallbackNode() { return document.getElementById('copy-fallback'); }

    fetch('/api/wiki-check/' + encodeURIComponent(slug), { headers: { Accept: 'application/json' } })
      .then(function (res) { return res.json().then(function (data) { return { res: res, data: data }; }); })
      .then(function (r) {
        clearTimeout(recheckTimer);
        var data = r.data || {};
        if (data.ok && data.status === 'none') {
          recheck.textContent = '지금도 문서가 없다 · ' + kstHHMM(data.checkedAt) + ' 확인';
          recheck.className = 'recheck recheck-ok';
          recheck.setAttribute('data-state', 'ok');
          showDirectLink(data.wikiUrl, '위키백과에서 직접 확인');
        } else if (data.ok && (data.status === 'exists' || data.status === 'redirect')) {
          recheck.textContent = data.status === 'redirect'
            ? '그사이 ' + label + ' 문서가 생겼다 (넘겨주기: ' + (data.wikiTitle || '') + ')'
            : '그사이 ' + label + ' 문서가 생겼다';
          recheck.className = 'recheck state-filled';
          recheck.setAttribute('data-state', 'filled');
          showDirectLink(data.wikiUrl, label + ' 문서 보기');
          hidePrepActions();
        } else if (data.ok && data.status === 'disambiguation') {
          recheck.textContent = '동음이의 문서가 있다. 직접 확인한다.';
          recheck.className = 'recheck state-caution';
          recheck.setAttribute('data-state', 'caution');
          showDirectLink(data.wikiUrl, '동음이의 문서 보기');
          showRetry();
        } else {
          recheck.textContent = '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.';
          recheck.className = 'recheck state-caution';
          recheck.setAttribute('data-state', 'error');
          showDirectLink(data.searchUrl || data.wikiUrl, '위키백과에서 직접 확인');
          showRetry();
        }
      })
      .catch(function () {
        clearTimeout(recheckTimer);
        recheck.textContent = '위키백과를 확인하지 못했다. 쓰기 전에 직접 확인한다.';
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
          if (findKey(input.value).length >= 2) showMessage('찾기 목록을 받지 못했다. 분야 칩을 눌러 본다.', 'error');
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
        showMessage('찾는 이름이 없다. 다른 이름으로 찾거나 분야 칩을 눌러 본다.', 'empty');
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
    initPrep();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
