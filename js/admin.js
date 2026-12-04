/* ==========================================================================
   「숭e」 관리 페이지 동작
   - 사진·영상·지원 제도를 고치고
   - GitHub Contents API 로 data/site-data.json + 새 사진을 바로 커밋합니다.
   ========================================================================== */
(function () {
  'use strict';

  var TOKEN_KEY = 'sunge_admin_token';
  var REPO_KEY = 'sunge_admin_repo';
  var BRANCH_KEY = 'sunge_admin_branch';
  var DRAFT_KEY = 'sunge_preview_draft';
  var LAST_PUBLISH_KEY = 'sunge_admin_last_publish';

  var state = null;
  var originalJson = '';
  var token = localStorage.getItem(TOKEN_KEY) || '';
  var repo = localStorage.getItem(REPO_KEY) || 'SunguiPB/sunguipb.github.io';
  var branch = localStorage.getItem(BRANCH_KEY) || 'main';
  var verified = null;  // {login, repo, canPush}
  var busy = false;
  var posterSeq = 0;

  /* ---------- 도우미 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return (prefix || 'x') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function toast(msg, kind) {
    var el = $('#toast');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, kind === 'err' ? 6000 : 3600);
  }

  function setProgress(on, text) {
    var box = $('#progress');
    box.hidden = !on;
    if (text) $('#progressText').textContent = text;
  }

  function b64FromText(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function safeUrl(url) {
    var s = String(url || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }

  /* ---------- 저장소 ---------- */
  function headers(extra) {
    var h = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (extra) { for (var k in extra) h[k] = extra[k]; }
    return h;
  }

  function authHeaders(extra) {
    var h = headers(extra);
    h['Authorization'] = 'Bearer ' + token;
    return h;
  }

  function apiUrl(path) {
    return 'https://api.github.com/repos/' + repo + '/' + path;
  }

  function putFile(path, contentBase64, message) {
    var url = apiUrl('contents/' + path.split('/').map(encodeURIComponent).join('/'));

    // 캐시된 응답 때문에 이전 sha 를 받는 경우가 있어 매번 새로 확인한다.
    function readSha() {
      var bust = '?ref=' + encodeURIComponent(branch) + '&t=' + Date.now();
      return fetch(url + bust, { cache: 'no-store', headers: authHeaders({ 'Cache-Control': 'no-cache', 'If-None-Match': '' }) })
        .then(function (r) {
          if (r.status === 404) return null;
          if (!r.ok) return r.text().then(function (t) { throw new Error('파일 확인 실패 (' + r.status + ') ' + t.slice(0, 120)); });
          return r.json().then(function (j) { return j.sha; });
        });
    }

    function attempt(triesLeft, hintSha) {
      return readSha().then(function (sha) {
        var body = { message: message, content: contentBase64, branch: branch };
        var useSha = sha || hintSha;
        if (useSha) body.sha = useSha;
        return fetch(url, {
          method: 'PUT',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(body)
        }).then(function (r) {
          if (r.ok) return r.json();
          return r.text().then(function (t) {
            var parsed = null;
            try { parsed = JSON.parse(t); } catch (e) { /* 그대로 */ }
            var text = (parsed && parsed.message) || t;
            if (r.status === 409 || r.status === 422) {
              // GitHub 이 알려 준 현재 파일 번호로 한 번 더 시도한다.
              var m = /does not match ([0-9a-f]{40})/i.exec(text);
              if (triesLeft > 0) {
                return new Promise(function (resolve) { setTimeout(resolve, 400); })
                  .then(function () { return attempt(triesLeft - 1, m ? m[1] : (parsed && parsed.sha)); });
              }
            }
            throw new Error('저장 실패 (' + r.status + ') ' + text);
          });
        });
      });
    }
    return attempt(3);
  }

  /* ---------- 초기 데이터 ---------- */
  function loadServerData() {
    return fetch('data/site-data.json?ts=' + Date.now(), { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
  }

  function normalize(data) {
    data = data || {};
    data.site = data.site || {};
    data.posters = Array.isArray(data.posters) ? data.posters : [];
    data.videos = Array.isArray(data.videos) ? data.videos : [];
    data.support = Array.isArray(data.support) ? data.support : [];
    data.survey = data.survey || {};
    data.posters.forEach(function (p) { if (!p.id) p.id = uid('p'); });
    data.videos.forEach(function (v) { if (!v.id) v.id = uid('v'); });
    data.support.forEach(function (s) { if (!s.id) s.id = uid('s'); });
    return data;
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
    } catch (e) {
      toast('브라우저 저장 공간이 부족해 임시 저장을 하지 못했습니다.', 'err');
    }
  }

  function isDirty() {
    try { return JSON.stringify(state) !== originalJson; } catch (e) { return true; }
  }

  function touch() {
    saveDraft();
    updateBar();
  }

  function updateBar() {
    var el = $('#actionState');
    var btn = $('#publishBtn');
    if (!el) return;
    if (busy) { el.textContent = '반영 중…'; el.className = 'state'; return; }
    if (isDirty()) {
      el.textContent = '변경 사항이 있습니다 · 반영을 눌러 주세요';
      el.className = 'state dirty';
      btn.disabled = false;
    } else {
      var last = localStorage.getItem(LAST_PUBLISH_KEY);
      el.textContent = last ? '반영 완료 · ' + last : '변경 사항 없음';
      el.className = 'state ok';
      btn.disabled = true;
    }
  }

  /* ---------- 탭 ---------- */
  function setupTabs() {
    var tabs = $$('.tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { selectTab(tab.getAttribute('data-tab')); });
      tab.addEventListener('keydown', function (e) {
        var i = tabs.indexOf(tab);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          selectTab(next.getAttribute('data-tab'));
          next.focus();
        }
      });
    });
  }

  function selectTab(name) {
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    $$('.tabpanel').forEach(function (p) {
      p.hidden = p.id !== 'panel-' + name;
    });
  }

  /* ---------- 개수 표시 ---------- */
  function updateCounts() {
    $$('[data-count]').forEach(function (el) {
      var key = el.getAttribute('data-count');
      el.textContent = String((state[key] || []).length);
    });
  }

  /* ---------- 포스터 목록 ---------- */
  function renderPosters() {
    var list = $('#posterList');
    list.innerHTML = '';
    if (!state.posters.length) {
      list.innerHTML = '<li class="empty">아직 등록된 포스터가 없습니다. 위에서 사진을 올려 주세요.<br><span style="font-size:11px">사진이 없으면 첫 화면에는 안내 문구가 표시됩니다.</span></li>';
      updateCounts();
      return;
    }
    state.posters.forEach(function (p, i) {
      var li = document.createElement('li');
      li.className = 'item poster' + (p._newFile ? ' is-new' : '');
      li.setAttribute('data-id', p.id);
      var src = p.src || (p._newFile && p._newFile.dataUrl) || '';
      li.innerHTML =
        '<div class="thumb"><img src="' + esc(src) + '" alt=""></div>' +
        '<div class="fields">' +
        '<input type="text" data-field="title" value="' + esc(p.title || '') + '" placeholder="포스터 제목 (사진 아래에 표시됩니다)" aria-label="' + esc((p.title || '포스터') + ' 제목') + '">' +
        '<input type="text" data-field="alt" value="' + esc(p.alt || '') + '" placeholder="사진 설명 (선택 · 화면 낭독기용)" aria-label="' + esc((p.title || '포스터') + ' 사진 설명') + '">' +
        (p._newFile ? '<div class="mini" style="color:#B4690E">새로 올린 사진 · 반영할 때 함께 올라갑니다</div>' : '<div class="mini">' + esc(p.src || '') + '</div>') +
        '</div>' +
        '<div class="ops">' +
        '<button type="button" class="icon-btn" data-act="up" aria-label="위로 이동"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button type="button" class="icon-btn" data-act="down" aria-label="아래로 이동"' + (i === state.posters.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button type="button" class="icon-btn del" data-act="del" aria-label="삭제">✕</button>' +
        '</div>';
      list.appendChild(li);
    });
    updateCounts();
  }

  function posterRowChange(li, field, value) {
    var id = li.getAttribute('data-id');
    var p = state.posters.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    p[field] = value;
    if (field === 'title' && !p.alt) {
      // 설명을 비워 두면 제목으로 대신하도록 표시만 갱신
    }
    touch();
  }

  function moveItem(arr, id, dir) {
    var i = arr.findIndex(function (x) { return x.id === id; });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return false;
    var tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
    return true;
  }

  function bindPosterList() {
    var list = $('#posterList');
    list.addEventListener('input', function (e) {
      var input = e.target.closest('input[data-field]');
      if (!input) return;
      var li = input.closest('.item');
      posterRowChange(li, input.getAttribute('data-field'), input.value);
    });
    list.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var li = btn.closest('.item');
      var id = li.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'up' || act === 'down') {
        if (moveItem(state.posters, id, act === 'up' ? -1 : 1)) { renderPosters(); touch(); }
      } else if (act === 'del') {
        var p = state.posters.filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        if (!confirm('「' + (p.title || '이름 없는 포스터') + '」을(를) 목록에서 뺄까요?\n(사이트에 반영하면 첫 화면에서도 사라집니다.)')) return;
        state.posters = state.posters.filter(function (x) { return x.id !== id; });
        renderPosters(); touch();
        toast('포스터를 목록에서 뺐습니다.');
      }
    });
  }

  /* ---------- 사진 처리 ---------- */
  function fileToImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
        reject(new Error('JPG·PNG 사진만 올릴 수 있습니다: ' + file.name));
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var maxW = 1200, maxH = 1700;
          var w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) throw new Error('사진 크기를 읽지 못했습니다: ' + file.name);
          var scale = Math.min(1, maxW / w, maxH / h);
          var cw = Math.round(w * scale), ch = Math.round(h * scale);
          var canvas = document.createElement('canvas');
          canvas.width = cw; canvas.height = ch;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.86);
          URL.revokeObjectURL(url);
          resolve({ dataUrl: dataUrl });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('사진을 읽지 못했습니다(HEIC 형식은 JPG로 바꿔 주세요): ' + file.name));
      };
      img.src = url;
    });
  }

  function handlePosterFiles(files) {
    var arr = Array.prototype.slice.call(files || []);
    if (!arr.length) return;
    var msg = $('#posterUploadMsg');
    msg.textContent = '사진을 준비하는 중입니다… (' + arr.length + '장)';
    var done = 0;
    var failed = [];
    var chain = Promise.resolve();
    arr.forEach(function (file, idx) {
      chain = chain.then(function () {
        return fileToImage(file).then(function (res) {
          var stamp = new Date();
          var name = 'poster-' + stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) +
            '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '-' + (++posterSeq) + '.jpg';
          var base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          var item = {
            id: uid('p'),
            src: res.dataUrl,
            title: base || '홍보 포스터',
            alt: '',
            _newFile: { name: name, dataUrl: res.dataUrl }
          };
          state.posters.push(item);
          done += 1;
        }).catch(function (err) {
          failed.push(err.message);
        });
      });
    });
    chain.then(function () {
      renderPosters();
      touch();
      msg.textContent = done + '장을 목록에 추가했습니다. 맨 아래 [사이트에 바로 반영]을 눌러 주세요.' +
        (failed.length ? ' (' + failed.length + '장 실패: ' + failed.join(', ') + ')' : '');
      if (failed.length) toast(failed[0], 'err');
      else toast(done + '장의 사진을 추가했습니다.');
    });
    $('#posterInput').value = '';
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  /* ---------- 영상 ---------- */
  function parseYouTubeId(input) {
    var s = String(input || '').trim();
    if (!s) return '';
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    var patterns = [
      /youtu\.be\/([A-Za-z0-9_-]{11})/i,
      /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/i,
      /[?&]v=([A-Za-z0-9_-]{11})/i,
      /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/i,
      /youtube\.com\/live\/([A-Za-z0-9_-]{11})/i
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = s.match(patterns[i]);
      if (m) return m[1];
    }
    return '';
  }

  function updateVideoPreview() {
    var id = parseYouTubeId($('#videoUrlInput').value);
    var box = $('#videoPreview');
    if (!id) { box.hidden = true; return; }
    box.hidden = false;
    $('#videoPreviewId').textContent = '영상 번호: ' + id;
    var img = $('#videoPreviewImg');
    img.onerror = function () {
      img.removeAttribute('src');
      img.alt = '썸네일을 불러오지 못했습니다';
    };
    img.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
    img.alt = '영상 썸네일 미리보기';
  }

  function renderVideos() {
    var list = $('#videoList');
    list.innerHTML = '';
    if (!state.videos.length) {
      list.innerHTML = '<li class="empty">아직 등록된 영상이 없습니다.</li>';
      updateCounts();
      return;
    }
    state.videos.forEach(function (v, i) {
      var li = document.createElement('li');
      li.className = 'item video';
      li.setAttribute('data-id', v.id);
      var thumb = v.thumb && !/^https?:/i.test(v.thumb) ? v.thumb : '';
      var src = thumb || (v.youtubeId ? 'https://i.ytimg.com/vi/' + v.youtubeId + '/mqdefault.jpg' : '');
      li.innerHTML =
        '<div class="thumb"><img src="' + esc(src) + '" alt=""></div>' +
        '<div class="fields">' +
        '<input type="text" data-field="title" value="' + esc(v.title || '') + '" placeholder="영상 제목" aria-label="영상 제목">' +
        '<div class="mini">' + esc(v.youtubeId ? 'youtube.com / ' + v.youtubeId : v.url || '') + '</div>' +
        '<label class="chk"><input type="checkbox" data-field="showOnMain"' + (v.showOnMain ? ' checked' : '') + '> 첫 화면에 보이기</label>' +
        '</div>' +
        '<div class="ops">' +
        '<button type="button" class="icon-btn" data-act="up" aria-label="위로 이동"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button type="button" class="icon-btn" data-act="down" aria-label="아래로 이동"' + (i === state.videos.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button type="button" class="icon-btn del" data-act="del" aria-label="삭제">✕</button>' +
        '</div>';
      list.appendChild(li);
    });
    updateCounts();
  }

  function bindVideoList() {
    var list = $('#videoList');
    list.addEventListener('input', function (e) {
      var el = e.target;
      var li = el.closest('.item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var v = state.videos.filter(function (x) { return x.id === id; })[0];
      if (!v) return;
      if (el.getAttribute('data-field') === 'title') v.title = el.value;
      if (el.getAttribute('data-field') === 'showOnMain') v.showOnMain = el.checked;
      touch();
    });
    list.addEventListener('change', function (e) {
      var el = e.target;
      if (el.getAttribute('data-field') !== 'showOnMain') return;
      var li = el.closest('.item');
      var id = li.getAttribute('data-id');
      var v = state.videos.filter(function (x) { return x.id === id; })[0];
      if (v) { v.showOnMain = el.checked; touch(); }
    });
    list.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var li = btn.closest('.item');
      var id = li.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'up' || act === 'down') {
        if (moveItem(state.videos, id, act === 'up' ? -1 : 1)) { renderVideos(); touch(); }
      } else if (act === 'del') {
        var v = state.videos.filter(function (x) { return x.id === id; })[0];
        if (!confirm('「' + ((v && v.title) || '이름 없는 영상') + '」을(를) 목록에서 뺄까요?')) return;
        state.videos = state.videos.filter(function (x) { return x.id !== id; });
        renderVideos(); touch();
        toast('영상을 목록에서 뺐습니다.');
      }
    });
  }

  function addVideo() {
    var raw = $('#videoUrlInput').value.trim();
    var id = parseYouTubeId(raw);
    var msg = $('#videoAddMsg');
    if (!id) {
      msg.textContent = '유튜브 주소를 확인해 주세요. (예: https://youtube.com/shorts/abcdefghijk)';
      msg.style.color = '#C0392B';
      return;
    }
    var url = /^https?:\/\//i.test(raw) ? raw : 'https://youtu.be/' + id;
    state.videos.push({
      id: uid('v'),
      youtubeId: id,
      url: url,
      title: $('#videoTitleInput').value.trim(),
      channel: '',
      thumb: '',
      showOnMain: $('#videoMainCheck').checked
    });
    $('#videoUrlInput').value = '';
    $('#videoTitleInput').value = '';
    $('#videoMainCheck').checked = true;
    $('#videoPreview').hidden = true;
    msg.textContent = '목록에 추가했습니다. 맨 아래 [사이트에 바로 반영]을 눌러 주세요.';
    msg.style.color = '#0E6B4C';
    renderVideos(); touch();
    toast('영상을 추가했습니다.');
  }

  /* ---------- 지원 제도 ---------- */
  function renderSupport() {
    var list = $('#supportList');
    list.innerHTML = '';
    if (!state.support.length) {
      list.innerHTML = '<li class="empty">아직 등록된 지원 제도가 없습니다.</li>';
      updateCounts();
      return;
    }
    state.support.forEach(function (s, i) {
      var li = document.createElement('li');
      li.className = 'item';
      li.setAttribute('data-id', s.id);
      li.innerHTML =
        '<div class="fields">' +
        '<input type="text" data-field="title" value="' + esc(s.title || '') + '" placeholder="제목" aria-label="제도 제목">' +
        '<input type="text" data-field="description" value="' + esc(s.description || '') + '" placeholder="짧은 설명 (선택)" aria-label="짧은 설명">' +
        '<input type="url" data-field="url" value="' + esc(s.url || '') + '" placeholder="https://" aria-label="연결 주소" spellcheck="false">' +
        '<label class="chk"><input type="checkbox" data-field="showOnMain"' + (s.showOnMain ? ' checked' : '') + '> 첫 화면에 보이기</label>' +
        '</div>' +
        '<div class="ops">' +
        '<button type="button" class="icon-btn" data-act="up" aria-label="위로 이동"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button type="button" class="icon-btn" data-act="down" aria-label="아래로 이동"' + (i === state.support.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button type="button" class="icon-btn del" data-act="del" aria-label="삭제">✕</button>' +
        '</div>';
      list.appendChild(li);
    });
    updateCounts();
  }

  function bindSupportList() {
    var list = $('#supportList');
    list.addEventListener('input', function (e) {
      var el = e.target;
      var li = el.closest('.item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var s = state.support.filter(function (x) { return x.id === id; })[0];
      if (!s) return;
      var f = el.getAttribute('data-field');
      if (f === 'title' || f === 'description' || f === 'url') s[f] = el.value;
      if (f === 'showOnMain') s.showOnMain = el.checked;
      touch();
    });
    list.addEventListener('change', function (e) {
      var el = e.target;
      if (el.getAttribute('data-field') !== 'showOnMain') return;
      var li = el.closest('.item');
      var id = li.getAttribute('data-id');
      var s = state.support.filter(function (x) { return x.id === id; })[0];
      if (s) { s.showOnMain = el.checked; touch(); }
    });
    list.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var li = btn.closest('.item');
      var id = li.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'up' || act === 'down') {
        if (moveItem(state.support, id, act === 'up' ? -1 : 1)) { renderSupport(); touch(); }
      } else if (act === 'del') {
        var s = state.support.filter(function (x) { return x.id === id; })[0];
        if (!confirm('「' + ((s && s.title) || '이름 없는 항목') + '」을(를) 목록에서 뺄까요?')) return;
        state.support = state.support.filter(function (x) { return x.id !== id; });
        renderSupport(); touch();
        toast('지원 제도를 목록에서 뺐습니다.');
      }
    });
  }

  function addSupport() {
    var msg = $('#supportAddMsg');
    var title = $('#supportTitleInput').value.trim();
    var url = safeUrl($('#supportUrlInput').value.trim());
    if (!title) {
      msg.textContent = '제목을 적어 주세요.';
      msg.style.color = '#C0392B';
      return;
    }
    if (!url) {
      msg.textContent = '연결 주소는 http:// 또는 https:// 로 시작해야 합니다.';
      msg.style.color = '#C0392B';
      return;
    }
    state.support.push({
      id: uid('s'),
      title: title,
      description: $('#supportDescInput').value.trim(),
      url: url,
      showOnMain: $('#supportMainCheck').checked
    });
    $('#supportTitleInput').value = '';
    $('#supportDescInput').value = '';
    $('#supportUrlInput').value = '';
    $('#supportMainCheck').checked = true;
    msg.textContent = '목록에 추가했습니다. 맨 아래 [사이트에 바로 반영]을 눌러 주세요.';
    msg.style.color = '#0E6B4C';
    renderSupport(); touch();
    toast('지원 제도를 추가했습니다.');
  }

  /* ---------- GitHub 연결 ---------- */
  function setConnectStat(kind, text) {
    var el = $('#connectStat');
    el.className = 'stat' + (kind === 'on' ? ' on' : '');
    el.innerHTML = '<span class="dot" aria-hidden="true"></span>' + text;
  }

  function showConnectResult(text, ok) {
    var el = $('#connectResult');
    el.textContent = text;
    el.style.color = ok ? '#0E6B4C' : '#B4690E';
  }

  function verifyToken(silent) {
    if (!token) {
      setConnectStat('off', '연결 필요');
      return Promise.resolve(null);
    }
    setConnectStat('off', '확인 중…');
    return fetch('https://api.github.com/user', { headers: authHeaders() })
      .then(function (r) {
        if (r.status === 401) throw new Error('토큰이 올바르지 않거나 만료되었습니다. 새로 만들어 주세요.');
        if (!r.ok) throw new Error('GitHub에 연결하지 못했습니다 (' + r.status + ')');
        return r.json();
      })
      .then(function (user) {
        return fetch('https://api.github.com/repos/' + repo, { headers: authHeaders() })
          .then(function (r) {
            if (r.status === 404) throw new Error('저장소 「' + repo + '」를 찾을 수 없습니다. 저장소 주소와 토큰 권한(Contents)을 확인해 주세요.');
            if (!r.ok) throw new Error('저장소를 확인하지 못했습니다 (' + r.status + ')');
            return r.json();
          })
          .then(function (info) {
            verified = { login: user.login, repo: info.full_name, canPush: !!(info.permissions && info.permissions.push) };
            setConnectStat('on', verified.login + ' 연결됨');
            showConnectResult('연결되었습니다: ' + verified.login + ' · ' + info.full_name +
              (verified.canPush ? '' : ' (쓰기 권한이 없습니다. 토큰 권한을 Contents: Read and write 로 바꿔 주세요.)'), verified.canPush);
            $('#clearTokenBtn').classList.remove('hidden');
            updateBar();
            return verified;
          });
      })
      .catch(function (err) {
        verified = null;
        setConnectStat('off', '연결 실패');
        showConnectResult(err.message, false);
        if (!silent) toast(err.message, 'err');
        return null;
      });
  }

  function saveToken() {
    var value = $('#tokenInput').value.trim();
    if (!value) { toast('토큰을 붙여넣어 주세요.', 'err'); return; }
    token = value;
    repo = $('#repoInput').value.trim() || repo;
    branch = $('#branchInput').value.trim() || 'main';
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(REPO_KEY, repo);
    localStorage.setItem(BRANCH_KEY, branch);
    $('#tokenInput').value = '';
    verifyToken(false).then(function (v) {
      if (v) toast('GitHub 연결이 완료되었습니다.', 'ok');
    });
  }

  function clearToken() {
    if (!confirm('이 브라우저에 저장된 GitHub 토큰을 삭제할까요?\n(사이트에 반영하려면 다시 넣어야 합니다.)')) return;
    token = '';
    verified = null;
    localStorage.removeItem(TOKEN_KEY);
    setConnectStat('off', '연결 필요');
    showConnectResult('토큰을 삭제했습니다.', true);
    $('#clearTokenBtn').classList.add('hidden');
  }

  /* ---------- 발행 ---------- */
  function publish() {
    if (busy) return;
    if (!token) {
      toast('먼저 GitHub 연결(토큰)을 해 주세요. 위의 「GitHub 연결」을 열어 주세요.', 'err');
      $('#connectPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#connectBody').hidden = false;
      $('#connectHead').setAttribute('aria-expanded', 'true');
      return;
    }
    if (!isDirty()) { toast('반영할 변경 사항이 없습니다.'); return; }
    if (!confirm('지금 수정한 내용을 실제 홈페이지에 반영할까요?')) return;

    busy = true;
    updateBar();
    setProgress(true, '사진과 내용을 확인하는 중입니다…');

    var newPosters = state.posters.filter(function (p) { return p._newFile; });

    var chain = Promise.resolve();
    newPosters.forEach(function (p, i) {
      chain = chain.then(function () {
        setProgress(true, '사진을 올리는 중입니다… (' + (i + 1) + '/' + newPosters.length + ')');
        var base64 = p._newFile.dataUrl.split(',')[1];
        var path = 'images/posters/' + p._newFile.name;
        return putFile(path, base64, '숭e: 홍보 포스터 추가 (' + (p.title || p._newFile.name) + ')')
          .then(function () {
            p.src = path;
            delete p._newFile;
          });
      });
    });

    chain
      .then(function () {
        setProgress(true, '소식지 내용을 저장하는 중입니다…');
        var clean = JSON.parse(JSON.stringify(state));
        clean.updatedAt = new Date().toISOString();
        clean.version = (clean.version || 1) + 1;
        var jsonText = JSON.stringify(clean, null, 2) + '\n';
        return putFile('data/site-data.json', b64FromText(jsonText), '숭e: 소식지 내용 수정')
          .then(function () {
            state = normalize(clean);
            originalJson = JSON.stringify(state);
            var now = new Date();
            var label = now.getMonth() + 1 + '월 ' + now.getDate() + '일 ' +
              pad(now.getHours()) + ':' + pad(now.getMinutes()) + ' 반영';
            localStorage.setItem(LAST_PUBLISH_KEY, label);
            saveDraft();
            renderPosters(); renderVideos(); renderSupport();
          });
      })
      .then(function () {
        setProgress(false);
        busy = false;
        updateBar();
        toast('반영 완료! 1~2분 뒤 홈페이지에 나타납니다.', 'ok');
        $('#actionState').textContent = '반영 완료 · ' + localStorage.getItem(LAST_PUBLISH_KEY);
        $('#actionState').className = 'state ok';
      })
      .catch(function (err) {
        setProgress(false);
        busy = false;
        updateBar();
        toast('반영하지 못했습니다: ' + err.message, 'err');
      });
  }

  /* ---------- 미리보기 / 내려받기 ---------- */
  function preview() {
    saveDraft();
    var url = 'index.html?preview=1&t=' + Date.now();
    window.open(url, '_blank', 'noopener');
    toast('미리보기를 새 창으로 열었습니다. 실제 사이트에는 아직 반영되지 않았습니다.');
  }

  function download() {
    var missing = state.posters.filter(function (p) { return p._newFile; });
    if (missing.length) {
      if (!confirm('새로 올린 사진 ' + missing.length + '장은 내려받기 파일에 담기지 않습니다.\n(사진은 「사이트에 바로 반영」 때 함께 올라갑니다.)\n그래도 내려받을까요?')) return;
    }
    var clean = JSON.parse(JSON.stringify(state));
    clean.posters = clean.posters.filter(function (p) { return !p._newFile; });
    clean.updatedAt = new Date().toISOString();
    var blob = new Blob([JSON.stringify(clean, null, 2) + '\n'], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'site-data.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('site-data.json 파일을 내려받았습니다.');
  }

  /* ---------- 시작 ---------- */
  function boot() {
    $('#repoInput').value = repo;
    $('#branchInput').value = branch;
    if (token) $('#clearTokenBtn').classList.remove('hidden');

    setupTabs();

    $('#connectHead').addEventListener('click', function () {
      var body = $('#connectBody');
      var open = body.hidden;
      body.hidden = !open;
      $('#connectHead').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $('#connectHead').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.click(); }
    });

    $('#saveTokenBtn').addEventListener('click', saveToken);
    $('#clearTokenBtn').addEventListener('click', clearToken);
    $('#posterInput').addEventListener('change', function (e) { handlePosterFiles(e.target.files); });
    $('#videoUrlInput').addEventListener('input', updateVideoPreview);
    $('#addVideoBtn').addEventListener('click', addVideo);
    $('#addSupportBtn').addEventListener('click', addSupport);
    $('#publishBtn').addEventListener('click', publish);
    $('#previewBtn').addEventListener('click', preview);
    $('#downloadBtn').addEventListener('click', download);

    bindPosterList();
    bindVideoList();
    bindSupportList();

    loadServerData()
      .then(function (data) {
        state = normalize(data);
        originalJson = JSON.stringify(state);

        var draftRaw = localStorage.getItem(DRAFT_KEY);
        if (draftRaw) {
          try {
            var draft = normalize(JSON.parse(draftRaw));
            if (JSON.stringify(draft) !== originalJson) {
              if (confirm('이전에 저장하지 않은 작업 내용이 있습니다.\n이어서 불러올까요?\n\n(취소를 누르면 사이트에 있는 최신 내용으로 시작합니다.)')) {
                state = draft;
              }
            }
          } catch (e) { /* 깨진 초안은 무시 */ }
        }

        $('#bootMsg').hidden = true;
        $('#adminBody').hidden = false;
        renderPosters();
        renderVideos();
        renderSupport();
        updateBar();
        if (token) verifyToken(true);
      })
      .catch(function (err) {
        $('#bootMsg').innerHTML = '소식지 내용을 불러오지 못했습니다.<br>' +
          '<span style="font-size:11.5px">인터넷 주소(https://sunguipb.github.io/admin.html)로 열었는지 확인해 주세요.<br>' + esc(err.message) + '</span>';
        updateBar();
      });
  }

  /* ---------- 로그인 ---------- */
  var AUTH_KEY = 'sunge_admin_auth';
  var ID_HASH = '621c4428db61c11e0088df937cf57441b27d84a693b2fec62f32ed1b15ec7975';
  var PW_HASH = '259e428e31d48216a5002f6f2d73cf709c088e1cadc347c0227d1cef288c6c03';

  function sha256Hex(text) {
    if (!(window.crypto && window.crypto.subtle && window.crypto.subtle.digest)) {
      return Promise.reject(new Error('이 브라우저에서는 로그인을 지원하지 않습니다. 최신 브라우저로 열어 주세요.'));
    }
    var data = new TextEncoder().encode(String(text));
    return window.crypto.subtle.digest('SHA-256', data).then(function (buf) {
      var bytes = new Uint8Array(buf);
      var hex = '';
      for (var i = 0; i < bytes.length; i++) hex += ('0' + bytes[i].toString(16)).slice(-2);
      return hex;
    });
  }

  function isAuthed() {
    try { return sessionStorage.getItem(AUTH_KEY) === 'ok'; } catch (e) { return false; }
  }

  function setAuthed(on) {
    try {
      if (on) sessionStorage.setItem(AUTH_KEY, 'ok');
      else sessionStorage.removeItem(AUTH_KEY);
    } catch (e) { /* 저장이 막힌 브라우저는 이번 방문 동안만 유지 */ }
  }

  function showLogin() {
    $('#loginView').hidden = false;
    $('#adminView').hidden = true;
    $('#actionBar').hidden = true;
    $('#logoutBtn').hidden = true;
  }

  function showAdmin() {
    $('#loginView').hidden = true;
    $('#adminView').hidden = false;
    $('#actionBar').hidden = false;
    $('#logoutBtn').hidden = false;
  }

  function loginError(msg) {
    var el = $('#loginErr');
    el.textContent = msg;
    el.hidden = !msg;
  }

  function initLogin() {
    var form = $('#loginForm');
    var btn = $('#loginBtn');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (btn.disabled) return;

      var id = $('#loginId').value.trim();
      var pw = $('#loginPw').value;
      if (!id || !pw) { loginError('아이디와 비밀번호를 모두 입력해 주세요.'); return; }

      loginError('');
      btn.disabled = true;
      btn.textContent = '확인 중…';

      Promise.all([sha256Hex(id), sha256Hex(pw)]).then(function (h) {
        if (h[0] === ID_HASH && h[1] === PW_HASH) {
          setAuthed(true);
          $('#loginPw').value = '';
          showAdmin();
          boot();
        } else {
          loginError('아이디 또는 비밀번호가 맞지 않습니다.');
          $('#loginPw').value = '';
          $('#loginPw').focus();
        }
      }).catch(function (err) {
        loginError(err.message || '로그인 확인 중 문제가 생겼습니다.');
      }).then(function () {
        btn.disabled = false;
        btn.textContent = '로그인';
      });
    });

    $('#logoutBtn').addEventListener('click', function () {
      if (!confirm('로그아웃할까요?\n\n저장하지 않은 수정 내용이 있으면 사라집니다.')) return;
      setAuthed(false);
      location.reload();
    });

    if (isAuthed()) {
      showAdmin();
      boot();
    } else {
      showLogin();
      $('#loginId').focus();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initLogin);
  else initLogin();
})();
