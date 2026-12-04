/* ==========================================================================
   「숭e」 우리 동네 치안 소식지 — 화면 렌더링
   data/site-data.json 하나만 고치면 모든 화면이 함께 바뀝니다.
   ========================================================================== */
(function () {
  'use strict';

  var PREVIEW_KEY = 'sunge_preview_draft';
  var params = new URLSearchParams(window.location.search);
  var isPreview = params.get('preview') === '1' || /(^|#)preview/.test(window.location.hash);

  /* ---------- GA4 맞춤 이벤트 ----------
     gtag가 없는 환경(미리보기·광고 차단 등)에서도 화면은 그대로 동작합니다. */
  function track(name, params) {
    if (isPreview) return;
    if (typeof window.gtag !== 'function') return;
    try {
      window.gtag('event', name, params || {});
    } catch (e) { /* 측정 실패가 화면 동작을 막지 않도록 무시 */ }
  }

  function posterLabel(item, index) {
    return (item && item.title) || ('홍보 포스터 ' + (index + 1));
  }

  /* ---------- 작은 도우미 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }

  var SVG = {
    left: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    right: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    play: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2c0-.9 1-1.5 1.8-1L19 11c.8.5.8 1.6 0 2.1L9.8 19.9c-.8.5-1.8-.1-1.8-1V5.2z"/></svg>',
    chev: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    external: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-8.5 8.5"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.2-1.2"/></svg>',
    megaphone: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/></svg>'
  };

  /* ---------- 데이터 불러오기 ---------- */
  function readDraft() {
    try {
      var raw = localStorage.getItem(PREVIEW_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data && typeof data === 'object') return data;
    } catch (e) { /* 무시 */ }
    return null;
  }

  function showPreviewFlag() {
    var flag = $('#previewFlag');
    if (flag) flag.hidden = false;
  }

  function showLoadError(err) {
    var host = $('[data-page]');
    if (!host) return;
    var box = document.createElement('div');
    box.className = 'load-fail';
    box.innerHTML = '소식지 내용을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.<br>' +
      '<span style="opacity:.72">(data/site-data.json 파일을 확인해 주세요.)</span>';
    host.innerHTML = '';
    host.appendChild(box);
    if (window.console) console.error('[숭e] 데이터 로드 실패', err);
  }

  function loadData() {
    if (isPreview) {
      var draft = readDraft();
      if (draft) { showPreviewFlag(); return Promise.resolve(draft); }
    }
    return fetch('data/site-data.json', { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch(function (err) {
        if (window.SUNGE_FALLBACK) {
          if (window.console) console.warn('[숭e] JSON 대신 내장 사본을 사용합니다.', err);
          return window.SUNGE_FALLBACK;
        }
        throw err;
      });
  }

  /* ---------- 썸네일 (유튜브 → 로컬 사본 순서로 시도) ---------- */
  function youtubeThumb(video, size) {
    if (size === 'hq') return 'https://i.ytimg.com/vi/' + encodeURIComponent(video.youtubeId) + '/hqdefault.jpg';
    return 'https://i.ytimg.com/vi/' + encodeURIComponent(video.youtubeId) + '/maxresdefault.jpg';
  }

  function markThumb(img, video) {
    img.addEventListener('error', function handler() {
      var step = img.getAttribute('data-step') || '0';
      if (step === '0' && video.thumb) {
        img.setAttribute('data-step', '1');
        img.src = video.thumb;
        return;
      }
      if (step !== '2') {
        img.setAttribute('data-step', '2');
        img.src = youtubeThumb(video, 'hq');
        return;
      }
      img.removeEventListener('error', handler);
      img.style.display = 'none';
      var holder = img.parentElement;
      if (holder) holder.style.background = 'linear-gradient(150deg,#1D5DB0,#0F356B)';
    });
  }

  /* ---------- 포스터 캐러셀 ---------- */
  function PosterGallery(root, posters) {
    this.root = root;
    this.items = Array.isArray(posters) ? posters.filter(function (p) { return p && p.src; }) : [];
    this.index = 0;
    this.build();
  }

  PosterGallery.prototype.build = function () {
    var self = this;
    var frame = document.createElement('button');
    frame.type = 'button';
    frame.className = 'poster-frame';
    frame.setAttribute('aria-haspopup', 'dialog');

    var stage = $('.poster-stage', this.root);
    var foot = $('.poster-foot', this.root);
    var dots = $('.poster-dots', this.root);
    var hint = $('.poster-hint', this.root);

    if (!this.items.length) {
      frame.classList.add('is-empty');
      frame.type = 'button';
      frame.disabled = true;
      frame.innerHTML = '아직 등록된 홍보 포스터가 없습니다.<br><span style="font-size:11.5px;color:#93A3B8">관리 페이지에서 사진을 추가해 주세요.</span>';
      stage.appendChild(frame);
      if (foot) foot.hidden = true;
      if (dots) dots.hidden = true;
      if (hint) hint.hidden = true;
      return;
    }

    var img = document.createElement('img');
    img.decoding = 'async';
    img.src = this.items[0].src;
    img.alt = this.items[0].alt || this.items[0].title || ('홍보 포스터 ' + 1);
    frame.appendChild(img);
    frame.setAttribute('aria-label', '홍보 포스터 크게 보기');

    var prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'nav-btn prev';
    prev.innerHTML = SVG.left;
    prev.setAttribute('aria-label', '이전 포스터');

    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'nav-btn next';
    next.innerHTML = SVG.right;
    next.setAttribute('aria-label', '다음 포스터');

    if (this.items.length < 2) {
      prev.hidden = true;
      next.hidden = true;
    }

    prev.addEventListener('click', function (e) { e.stopPropagation(); self.go(-1); self.trackSlide('prev'); });
    next.addEventListener('click', function (e) { e.stopPropagation(); self.go(1); self.trackSlide('next'); });

    stage.appendChild(frame);
    stage.appendChild(prev);
    stage.appendChild(next);

    this.img = img;
    this.prevBtn = prev;
    this.nextBtn = next;

    // 스와이프
    var startX = 0, startY = 0, moved = false, tracking = false;
    frame.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      tracking = true; moved = false;
      startX = e.clientX; startY = e.clientY;
    });
    frame.addEventListener('pointermove', function (e) {
      if (!tracking) return;
      if (Math.abs(e.clientX - startX) > 8) moved = true;
    });
    frame.addEventListener('pointerup', function (e) {
      if (!tracking) return;
      tracking = false;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        self.go(dx < 0 ? 1 : -1);
        moved = true;
      }
    });
    frame.addEventListener('pointercancel', function () { tracking = false; });
    frame.addEventListener('click', function () {
      if (moved) { moved = false; return; }
      self.openLightbox();
    });

    // 캡션 · 카운터 · 점
    this.captionEl = $('.poster-caption', this.root);
    this.counterEl = $('.poster-counter', this.root);

    if (dots && this.items.length > 1) {
      this.items.forEach(function (item, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', (i + 1) + '번째 포스터 보기');
        b.addEventListener('click', function () { self.set(i); self.trackSlide('dot'); });
        dots.appendChild(b);
      });
    } else if (dots) {
      dots.hidden = true;
    }

    this.update();
  };

  PosterGallery.prototype.set = function (i) {
    var n = this.items.length;
    if (!n) return;
    this.index = ((i % n) + n) % n;
    var item = this.items[this.index];
    var img = this.img;
    img.classList.add('fade');
    var self = this;
    var nextSrc = item.src;
    var pre = new Image();
    pre.onload = pre.onerror = function () {
      img.src = nextSrc;
      img.alt = item.alt || item.title || ('홍보 포스터 ' + (self.index + 1));
      requestAnimationFrame(function () { img.classList.remove('fade'); });
    };
    pre.src = nextSrc;
    this.update();
  };

  PosterGallery.prototype.go = function (dir) { this.set(this.index + dir); };

  /* 화면에 새로 보이게 된 포스터를 기준으로 기록합니다. */
  PosterGallery.prototype.trackSlide = function (actionType) {
    var item = this.items[this.index];
    if (!item) return;
    track('poster_slide', {
      item_name: posterLabel(item, this.index),
      poster_index: this.index + 1,
      action_type: actionType
    });
  };

  PosterGallery.prototype.update = function () {
    var n = this.items.length;
    var item = this.items[this.index];
    if (this.captionEl) this.captionEl.textContent = item.title || '';
    if (this.counterEl) this.counterEl.textContent = (this.index + 1) + ' / ' + n;
    var dots = $$('.poster-dots button', this.root);
    dots.forEach(function (b, i) { b.classList.toggle('on', i === this.index); }, this);
    var live = $('.poster-live', this.root);
    if (live) live.textContent = (this.index + 1) + '번째 포스터' + (item.title ? ': ' + item.title : '') + ' (총 ' + n + '장)';
  };

  /* ---------- 라이트박스 ---------- */
  var lightbox = null;

  function ensureLightbox() {
    if (lightbox) return lightbox;
    var box = document.createElement('div');
    box.className = 'lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', '홍보 포스터 크게 보기');
    box.hidden = true;
    box.innerHTML =
      '<div class="lb-bar"><span class="lb-count"></span>' +
      '<button type="button" class="lb-close" aria-label="닫기">' + SVG.close + '</button></div>' +
      '<div class="lb-stage"><img alt=""><button type="button" class="lb-nav prev" aria-label="이전 포스터">' + SVG.left + '</button>' +
      '<button type="button" class="lb-nav next" aria-label="다음 포스터">' + SVG.right + '</button></div>' +
      '<p class="lb-caption"></p>';
    document.body.appendChild(box);
    lightbox = box;
    return box;
  }

  PosterGallery.prototype.openLightbox = function () {
    var self = this;
    var opened = this.items[this.index];
    if (opened) {
      track('poster_zoom', {
        item_name: posterLabel(opened, this.index),
        poster_index: this.index + 1
      });
    }
    var box = ensureLightbox();
    var img = $('img', box);
    var count = $('.lb-count', box);
    var cap = $('.lb-caption', box);
    var prev = $('.lb-nav.prev', box);
    var next = $('.lb-nav.next', box);
    var closeBtn = $('.lb-close', box);
    var n = this.items.length;

    function paint() {
      var item = self.items[self.index];
      img.src = item.src;
      img.alt = item.alt || item.title || ('홍보 포스터 ' + (self.index + 1));
      count.textContent = (self.index + 1) + ' / ' + n;
      cap.textContent = item.title || '';
      prev.disabled = n < 2;
      next.disabled = n < 2;
    }

    box.hidden = false;
    document.body.style.overflow = 'hidden';
    paint();
    closeBtn.focus();

    function step(dir) {
      self.index = ((self.index + dir) % n + n) % n;
      paint();
      self.trackSlide(dir < 0 ? 'prev' : 'next');
      var dots = $$('.poster-dots button', self.root);
      dots.forEach(function (b, i) { b.classList.toggle('on', i === self.index); });
      if (self.captionEl) self.captionEl.textContent = self.items[self.index].title || '';
      if (self.counterEl) self.counterEl.textContent = (self.index + 1) + ' / ' + n;
      self.img.src = self.items[self.index].src;
      self.img.alt = self.items[self.index].alt || '';
    }

    function close() {
      box.hidden = true;
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      box.removeEventListener('click', onBackdrop);
      self.root.querySelector('.poster-frame').focus();
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowLeft') { step(-1); }
      else if (e.key === 'ArrowRight') { step(1); }
    }

    function onBackdrop(e) {
      if (e.target === box || e.target.classList.contains('lb-stage')) close();
    }

    closeBtn.addEventListener('click', close);
    prev.addEventListener('click', function () { step(-1); });
    next.addEventListener('click', function () { step(1); });
    document.addEventListener('keydown', onKey);
    box.addEventListener('click', onBackdrop);

    var sx = 0;
    var stage = $('.lb-stage', box);
    stage.addEventListener('pointerdown', function (e) { sx = e.clientX; });
    stage.addEventListener('pointerup', function (e) {
      var dx = e.clientX - sx;
      if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
    });
  };

  /* ---------- 렌더러 ---------- */
  function renderVideos(list, data) {
    var order = list.slice();
    order.sort(function (a, b) {
      var am = a.showOnMain ? 0 : 1;
      var bm = b.showOnMain ? 0 : 1;
      return am - bm;
    });
    var frag = document.createDocumentFragment();
    order.forEach(function (v) {
      var url = safeUrl(v.url);
      if (!url) return;
      var a = document.createElement('a');
      a.className = 'video-card';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', (v.showOnMain ? '' : '') + (v.title || '영상') + ' — 유튜브에서 새 창으로 열기');
      a.innerHTML =
        '<img src="' + esc(youtubeThumb(v)) + '" alt="' + esc((v.title || '영상') + ' 썸네일') + '" loading="lazy">' +
        '<span class="play" aria-hidden="true"><span>' + SVG.play + '</span></span>';
      var img = $('img', a);
      markThumb(img, v);
      a.addEventListener('click', function () {
        track('video_click', { item_name: v.title || '영상', page_location_type: 'main' });
      });
      frag.appendChild(a);
    });
    return frag;
  }

  function renderVideoList(target, list) {
    var order = list.slice();
    order.sort(function (a, b) {
      var am = a.showOnMain ? 0 : 1;
      var bm = b.showOnMain ? 0 : 1;
      return am - bm;
    });
    target.innerHTML = '';
    if (!order.length) {
      target.innerHTML = '<div class="empty-state">아직 등록된 영상이 없습니다.<br>영상 링크를 추가하면 여기에 표시됩니다.</div>';
      return;
    }
    order.forEach(function (v) {
      var url = safeUrl(v.url);
      if (!url) return;
      var row = document.createElement('a');
      row.className = 'vrow';
      row.href = url;
      row.target = '_blank';
      row.rel = 'noopener noreferrer';
      row.innerHTML =
        '<div class="thumb"><img src="' + esc(youtubeThumb(v)) + '" alt="' + esc((v.title || '영상') + ' 썸네일') + '" loading="lazy">' +
        '<span class="play" aria-hidden="true"><span>' + SVG.play + '</span></span></div>' +
        '<div class="body"><div class="meta">' +
        '<span>' + esc(v.channel || 'YouTube') + '</span></div>' +
        '<div class="t">' + esc(v.title || '영상') + '</div>' +
        '<span class="open">유튜브에서 보기 ' + SVG.external + '</span></div>';
      var img = $('img', row);
      markThumb(img, v);
      row.addEventListener('click', function () {
        track('video_click', { item_name: v.title || '영상', page_location_type: 'videos' });
      });
      target.appendChild(row);
    });
  }

  function renderSupport(target, list) {
    target.innerHTML = '';
    var items = list.filter(function (s) { return s && safeUrl(s.url); });
    if (!items.length) {
      target.innerHTML = '<div class="empty-state">아직 등록된 지원 제도가 없습니다.</div>';
      return;
    }
    items.forEach(function (s) {
      var a = document.createElement('a');
      a.className = 'support-item';
      a.href = safeUrl(s.url);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.innerHTML =
        '<span class="txt"><span class="t">' + esc(s.title || '지원 제도') + '</span>' +
        (s.description ? '<span class="d">' + esc(s.description) + '</span>' : '') + '</span>' +
        '<span class="chev" aria-hidden="true">' + SVG.chev + '</span>';
      a.addEventListener('click', function () {
        track('support_click', { item_name: s.title || '지원 제도', page_location_type: 'main' });
      });
      target.appendChild(a);
    });
  }

  function renderSupportPage(target, list) {
    target.innerHTML = '';
    var items = list.filter(function (s) { return s && safeUrl(s.url); });
    if (!items.length) {
      target.innerHTML = '<div class="empty-state">아직 등록된 지원 제도가 없습니다.</div>';
      return;
    }
    items.forEach(function (s) {
      var url = safeUrl(s.url);
      var card = document.createElement('article');
      card.className = 'srow';
      card.innerHTML =
        '<h2 class="t">' + SVG.link + '<span>' + esc(s.title || '지원 제도') + '</span></h2>' +
        (s.description ? '<p class="d">' + esc(s.description) + '</p>' : '') +
        '<p class="url">' + esc(url.replace(/^https?:\/\//, '')) + '</p>' +
        '<a class="go" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">자세히 보기 ' + SVG.external + '</a>';
      var go = $('.go', card);
      if (go) {
        go.addEventListener('click', function () {
          track('support_click', { item_name: s.title || '지원 제도', page_location_type: 'support' });
        });
      }
      target.appendChild(card);
    });
  }

  function applySurvey(data) {
    var box = $('[data-survey]');
    if (!box) return;
    var s = data.survey || {};
    var url = safeUrl(s.url);
    if (!url) { box.hidden = true; return; }
    box.hidden = false;
    var h = $('[data-survey-title]', box);
    var p = $('[data-survey-sub]', box);
    var btn = $('[data-survey-btn]', box);
    if (h) h.textContent = s.title || '우리 동네 치안, 어떠신가요?';
    if (p) p.textContent = s.subtitle || '';
    if (btn) {
      btn.href = url;
      btn.innerHTML = '<span>' + esc(s.buttonLabel || '치안만족도 투표하기') + '</span>' +
        '<span class="arrow" aria-hidden="true">' + SVG.right + '</span>';
      btn.addEventListener('click', function () {
        track('survey_click', { item_name: s.title || s.buttonLabel || '치안만족도 조사' });
      });
    }
  }

  function applySiteText(data) {
    var site = data.site || {};
    $$('[data-site-agency]').forEach(function (el) { el.textContent = site.agency || '인천미추홀경찰서 숭의지구대'; });
    $$('[data-site-subtitle]').forEach(function (el) { el.textContent = site.subtitle || '우리 동네 치안 소식지'; });
    $$('[data-site-footer]').forEach(function (el) { el.textContent = site.footerNote || ''; });
  }

  /* ---------- 공통 버튼 측정 (더보기 · 긴급 신고 112) ---------- */
  function bindStaticEvents() {
    $$('[data-more]').forEach(function (el) {
      el.addEventListener('click', function () {
        track('more_click', { section: el.getAttribute('data-more') });
      });
    });
    $$('[data-emergency-112]').forEach(function (el) {
      el.addEventListener('click', function () { track('emergency_112_click', {}); });
    });
  }

  /* ---------- 페이지 부트스트랩 ---------- */
  function boot() {
    var page = document.body.getAttribute('data-page');
    bindStaticEvents();
    loadData().then(function (data) {
      applySiteText(data);

      if (page === 'index') {
        var galleryRoot = $('[data-posters]');
        if (galleryRoot) new PosterGallery(galleryRoot, data.posters || []);

        var vGrid = $('[data-videos]');
        if (vGrid) {
          var mains = (data.videos || []).filter(function (v) { return v.showOnMain; });
          var show = mains.length ? mains : (data.videos || []).slice(0, 2);
          if (show.length) vGrid.appendChild(renderVideos(show, data));
          else vGrid.innerHTML = '<div class="video-empty">아직 등록된 영상이 없습니다.</div>';
        }

        var sList = $('[data-support]');
        if (sList) {
          var smain = (data.support || []).filter(function (s) { return s.showOnMain; });
          var sShow = smain.length ? smain : (data.support || []).slice(0, 2);
          renderSupport(sList, sShow);
        }

        applySurvey(data);
      }

      if (page === 'videos') {
        renderVideoList($('[data-video-list]'), data.videos || []);
      }

      if (page === 'support') {
        renderSupportPage($('[data-support-list]'), data.support || []);
      }

      document.body.classList.add('ready');
    }).catch(showLoadError);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.SungeApp = { esc: esc, safeUrl: safeUrl, SVG: SVG, track: track };
})();
