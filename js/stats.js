/* ==========================================================================
   「숭e」 자동 현황 바 — 요청 접수(구글 폼 응답 수) · 누적 방문(GA4 세션 수)
   인천미추홀경찰서 숭의지구대
   --------------------------------------------------------------------------
   · index.html 의 <div data-stats-strip> 은 hidden 상태로 시작합니다.
   · 아래 STATS_API_URL 에 Apps Script 웹 앱 주소(.../exec)를 넣으면
     숫자 2개를 받아 "요청 접수 ○건 | 누적 방문 ○회" 를 표시합니다.
   · 주소가 비어 있거나, 오류·15초 시간 초과가 나면 숨김을 그대로 유지합니다.
     (0건 같은 가짜 숫자가 남지 않게 하기 위해서입니다.)
   · 받은 숫자는 5분 동안 localStorage 에 캐시해 Apps Script 호출 한도를 아낍니다.
   · 응답에는 숫자 2개와 갱신 시각만 들어 있으며 응답 내용·개인정보는 없습니다.
   ========================================================================== */
(function () {
  'use strict';

  /* ▼▼ 여기에 Apps Script 배포 후 받은 웹 앱 URL 을 붙여넣으세요 (끝이 /exec) ▼▼ */
  var STATS_API_URL = 'https://script.google.com/macros/s/AKfycbxSwoVePfaLF-Hs7-EpABD08QY65QbRjD4CjASwOEkOQ3kNJG-XX3NuFnKdrvDmcWHkWg/exec';
  /* ▲▲ 예: https://script.google.com/macros/s/AKfycb.../exec ▲▲ */

  var CACHE_KEY = 'sunge_stats_cache_v1';
  var CACHE_TTL_MS = 5 * 60 * 1000; /* 5분 */
  var TIMEOUT_MS = 15000;           /* 15초 (Apps Script 첫 응답이 느릴 때를 대비) */

  function toCount(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return (isFinite(n) && n >= 0) ? Math.floor(n) : null;
  }

  function isValid(d) {
    return !!d && typeof d === 'object' &&
      toCount(d.requests) !== null && toCount(d.visits) !== null;
  }

  function fmt(n) {
    try { return Number(n).toLocaleString('ko-KR'); }
    catch (e) { return String(n); }
  }

  function endpointFor(el) {
    var attr = el.getAttribute('data-stats-endpoint');
    return (attr && attr.trim()) || String(STATS_API_URL || '').trim();
  }

  function readCache(url) {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || c.url !== url) return null;
      if (!(Date.now() - c.at <= CACHE_TTL_MS)) return null;
      if (!isValid(c.data)) return null;
      return c.data;
    } catch (e) { return null; }
  }

  function writeCache(url, data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ url: url, at: Date.now(), data: data }));
    } catch (e) { /* 저장 공간 부족·차단 시 무시 */ }
  }

  function render(el, data) {
    var req = el.querySelector('[data-stats-requests]');
    var vis = el.querySelector('[data-stats-visits]');
    if (req) req.textContent = fmt(toCount(data.requests));
    if (vis) vis.textContent = fmt(toCount(data.visits));
    el.hidden = false;
  }

  function fetchStats(url) {
    if (typeof fetch !== 'function') return Promise.reject(new Error('fetch unavailable'));
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = null;
    var opts = { method: 'GET', cache: 'no-store', redirect: 'follow' };
    if (ctrl) {
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
    }
    return fetch(url, opts)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (timer) clearTimeout(timer);
        if (!isValid(data)) throw new Error('invalid payload');
        return { requests: toCount(data.requests), visits: toCount(data.visits) };
      }, function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  function init() {
    var el = document.querySelector('[data-stats-strip]');
    if (!el) return;
    var url = endpointFor(el);
    if (!url) return; /* 주소 미설정 → 숨김 유지 */
    var cached = readCache(url);
    if (cached) { render(el, cached); return; }
    fetchStats(url).then(function (data) {
      writeCache(url, data);
      render(el, data);
    }).catch(function () {
      /* 오류·시간 초과 → 숨김 유지 (가짜 0건 표시 안 함) */
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
