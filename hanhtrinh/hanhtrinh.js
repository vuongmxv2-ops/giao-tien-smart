/* HÀNH TRÌNH SỬA LỖI – trang dành cho học sinh. Mở bằng mã riêng (?m=MÃ), không cần tài khoản. Máy chủ chấm điểm. */
(function () {
  'use strict';
  var CFG = window.GTS_CONFIG || {};
  var root = document.getElementById('ht');
  var KEY = 'ht_code';
  var code = '', state = null;

  function h(tag, attrs) {
    var el = document.createElement(tag);
    for (var k in (attrs || {})) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid == null || kid === false || kid === '') return;
    if (Array.isArray(kid)) { kid.forEach(function (x) { add(el, x); }); return; }
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  var tick = null;
  function show() { if (tick) { clearInterval(tick); tick = null; } root.replaceChildren(); for (var i = 0; i < arguments.length; i++) add(root, arguments[i]); window.scrollTo(0, 0); }
  function fmtDT(iso) { if (!iso) return ''; var s = String(iso); return s.substr(11, 5) + ' ngày ' + s.substr(8, 2) + '/' + s.substr(5, 2); }
  function codeText(c) { return String(c || '').replace(/^(.{4})(.{4})$/, '$1-$2'); }

  function api(action, payload) {
    var body = JSON.stringify({ action: action, token: '', payload: payload || {} });
    var p;
    if (window.GAS_MOCK && CFG.MOCK) p = new Promise(function (r) { setTimeout(function () { r(window.GAS_MOCK.call(body)); }, 150); });
    else if (!CFG.API_URL) return Promise.reject(new Error('Chưa cấu hình máy chủ.'));
    else p = fetch(CFG.API_URL, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('Máy chủ phản hồi lỗi ' + r.status + '.'); return r.text(); },
        function () { throw new Error('Không kết nối được máy chủ. Em kiểm tra mạng rồi thử lại nhé.'); });
    return p.then(function (t) {
      var j; try { j = JSON.parse(t); } catch (e) { throw new Error('Phản hồi từ máy chủ không hợp lệ.'); }
      if (!j.ok) { var err = new Error(j.error && j.error.message || 'Có lỗi xảy ra.'); err.code = j.error && j.error.code; throw err; }
      return j.data;
    });
  }
  /** Máy chủ bận (nhiều người gửi cùng lúc) → tự gửi lại. */
  function apiRetry(action, payload, n) {
    return api(action, payload).catch(function (e) {
      if (e.code === 'BUSY' && (n || 0) < 3) return new Promise(function (r) { setTimeout(r, 2000 + Math.random() * 1500); }).then(function () { return apiRetry(action, payload, (n || 0) + 1); });
      throw e;
    });
  }

  function loadingView(text) { show(h('div', { class: 'ht-loading' }, text || 'Đang tải…')); }
  function errorView(e, retry) {
    show(h('div', { class: 'card' }, h('div', { class: 'notice err' }, e.message || String(e)),
      h('div', { class: 'row' }, retry ? h('button', { class: 'btn primary', onclick: retry }, 'Thử lại') : '', h('button', { class: 'btn', onclick: askCode }, 'Nhập mã khác'))));
  }

  // ---------- Nhập mã ----------
  function askCode(msg) {
    var inp = h('input', { type: 'text', class: 'code', maxlength: 9, placeholder: 'XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', 'aria-label': 'Mã hành trình' });
    var go = function () { var c = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 8) { inp.focus(); return; } code = c; openJourney(); };
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    show(h('div', { class: 'card hero' }, h('h1', {}, 'Hành trình sửa lỗi'), h('p', { class: 'muted' }, 'Trường THCS Giao Tiến')),
      h('div', { class: 'card' }, typeof msg === 'string' ? h('div', { class: 'notice warn' }, msg) : '',
        h('p', {}, 'Em nhập mã hành trình (8 ký tự) in trên phiếu thầy cô phát:'), inp, h('div', { style: 'height:10px' }),
        h('button', { class: 'btn primary block', onclick: go }, 'Bắt đầu')));
    setTimeout(function () { inp.focus(); }, 50);
  }

  // ---------- Trang chính ----------
  function openJourney() {
    loadingView('Đang mở hành trình…');
    apiRetry('journey.open', { code: code }).then(function (d) {
      state = d;
      try { localStorage.setItem(KEY, code); } catch (e) { /* bỏ qua */ }
      if (location.search.indexOf('m=') < 0) try { history.replaceState(null, '', '?m=' + code); } catch (e) { /* bỏ qua */ }
      home();
    }, function (e) {
      if (e.code === 'NOT_FOUND') { try { localStorage.removeItem(KEY); } catch (x) { /* bỏ qua */ } askCode(e.message); }
      else errorView(e, openJourney);
    });
  }

  function home() {
    var d = state, pct = Math.round(d.done_count / d.lessons.length * 100);
    var head = h('div', { class: 'card hero' },
      h('div', { class: 'muted small' }, 'Hành trình sửa lỗi – ' + d.track),
      h('h1', {}, 'Chào em ' + d.student_name + '!'),
      h('div', { class: 'muted' }, 'Lớp ' + d.class_name + ' · Đã hoàn thành ' + d.done_count + '/' + d.lessons.length + ' bài'),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + pct + '%' })));
    var top = [];
    if (d.status === 'HOAN_THANH') top.push(h('div', { class: 'card center' }, h('div', { class: 'big' }, '🏅'), h('h2', {}, 'Em đã hoàn thành hành trình!'),
      h('p', {}, 'Chúc mừng em. Thầy cô tin em và tự hào về em. Hãy giữ thói quen tốt này và giúp các bạn khác nhé.')));
    else if (d.status === 'KEO_DAI') top.push(h('div', { class: 'notice warn' }, 'Trong lúc đi hành trình, em có thêm một lần vi phạm ' + (d.noun || 'trang phục') + '. Đừng buồn: em làm lại hành trình 9 và hành trình 10 để hoàn thành nhé.'));
    if (d.next && d.status !== 'HOAN_THANH') {
      var L = d.lessons[d.next - 1];
      if (d.open_at) {
        var left = Date.parse(d.open_at) - Date.now(), cd = null;
        // Chờ ngắn (làm lại sau vài phút) → hiện đồng hồ đếm ngược, hết giờ tự mở lại bài
        if (left > 0 && left <= 3600000) cd = h('b', {}, '');
        top.push(h('div', { class: 'notice' }, '⏰ ' + (d.wait_reason || 'Bài tiếp theo chưa mở.') + ' ',
          cd ? ['Còn ', cd, ' nữa.'] : 'Em quay lại lúc ' + fmtDT(d.open_at) + ' nhé.'));
      }
      else top.push(h('div', { class: 'card' }, h('div', { class: 'small muted' }, 'Hôm nay · ' + L.stage), h('h2', {}, 'Hành trình ' + L.no + '. ' + L.title),
        h('p', { class: 'muted small' }, 'Khoảng 15 phút: đọc, trả lời ' + (L.total || 10) + ' câu, viết nhật ký.'),
        h('button', { class: 'btn primary block', onclick: function () { lesson(L.no); } }, 'Bắt đầu hành trình ' + L.no)));
    }
    var list = [], lastStage = '';
    d.lessons.forEach(function (l) {
      if (l.stage !== lastStage) { lastStage = l.stage; list.push(h('div', { class: 'stage' }, 'Chặng: ' + l.stage)); }
      var now = l.no === d.next && !d.open_at && d.status !== 'HOAN_THANH';
      var cls = l.passed ? 'done' : now ? 'now' : 'lock';
      var sub = l.passed ? 'Đạt ' + l.score + '/' + (l.total || 10) + (l.teacher_comment ? ' · 💬 có lời nhắn của thầy cô' : '') : now ? 'Đang mở – bấm để học' : l.no === d.next ? 'Mở lúc ' + fmtDT(d.open_at) : 'Chưa mở';
      list.push(h('div', { class: 'lesson ' + cls, onclick: l.passed ? function () { review(l); } : now ? function () { lesson(l.no); } : null },
        h('div', { class: 'ic' }, l.passed ? '✅' : now ? '👉' : '🔒'),
        h('div', { class: 'tt' }, h('b', {}, 'Hành trình ' + l.no + '. ' + l.title), h('span', { class: 'small muted' }, sub))));
    });
    show(head, top, h('div', {}, list),
      h('p', { class: 'small muted center', style: 'margin-top:18px' }, 'Mã của em: ' + codeText(code) + ' · Giữ mã cẩn thận, không đưa cho bạn khác.'));
    if (cd) {
      var at = Date.parse(d.open_at);
      var upd = function () {
        var s = Math.ceil((at - Date.now()) / 1000);
        if (s <= 0) { clearInterval(tick); tick = null; openJourney(); return; }
        cd.textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2);
      };
      upd(); tick = setInterval(upd, 1000);
    }
  }

  // ---------- Xem lại bài đã đạt ----------
  function review(l) {
    loadingView();
    apiRetry('journey.lesson', { code: code, no: l.no }).then(function (L) {
      show(h('button', { class: 'back', onclick: home }, '← Về hành trình'),
        h('div', { class: 'small muted' }, 'Hành trình ' + L.no + ' · ' + L.stage), h('h2', {}, L.title),
        h('div', { class: 'card reading' }, L.reading),
        h('div', { class: 'card' }, h('b', {}, 'Nhật ký của em'), h('p', { style: 'white-space:pre-wrap;margin-top:6px' }, l.journal || ''),
          l.teacher_comment ? h('div', { class: 'teacher' }, h('b', {}, '💬 Thầy cô nhắn: '), l.teacher_comment) : h('p', { class: 'small muted' }, 'Thầy cô sẽ đọc và nhắn lại cho em.')),
        h('button', { class: 'btn block', onclick: home }, 'Về hành trình'));
    }, function (e) { errorView(e, function () { review(l); }); });
  }

  // ---------- Làm bài ----------
  function lesson(no) {
    loadingView('Đang mở bài…');
    apiRetry('journey.lesson', { code: code, no: no }).then(function (L) {
      if (L.open_at) { state.open_at = L.open_at; state.wait_reason = L.wait_reason; home(); return; }
      var answers = {};
      var qs = L.questions.map(function (q, qi) {
        if (q.fill) {
          var inp = h('input', { type: 'text', placeholder: 'Em điền từ còn thiếu', autocomplete: 'off' });
          inp.addEventListener('input', function () { answers[q.i] = inp.value; });
          return h('div', { class: 'q' }, h('b', {}, 'Câu ' + (qi + 1) + '. ' + q.t), inp);
        }
        var opts = q.options.map(function (o, oi) {
          var r = h('input', { type: 'radio', name: 'q' + q.i, value: o.k });
          var lab = h('label', { class: 'opt' }, r, h('span', {}, 'ABCD'.charAt(oi) + '. ' + o.text));
          r.addEventListener('change', function () { answers[q.i] = o.k; lab.parentNode.querySelectorAll('.opt').forEach(function (x) { x.classList.remove('sel'); }); lab.classList.add('sel'); });
          return lab;
        });
        return h('div', { class: 'q' }, h('b', {}, 'Câu ' + (qi + 1) + '. ' + q.t), h('div', {}, opts));
      });
      var journal = h('textarea', { placeholder: 'Em viết 1–2 câu thật lòng…' });
      var err = h('div', { class: 'notice err', hidden: true });
      var btn = h('button', { class: 'btn primary block' }, 'Nộp bài');
      btn.addEventListener('click', function () {
        var miss = L.questions.filter(function (q) { var a = answers[q.i]; return a == null || String(a).trim() === ''; }).length;
        if (miss) { err.hidden = false; err.textContent = 'Em còn ' + miss + ' câu chưa trả lời.'; return; }
        if (journal.value.trim().length < L.min_journal) { err.hidden = false; err.textContent = 'Em viết nhật ký ít nhất một câu nhé.'; journal.focus(); return; }
        err.hidden = true; btn.disabled = true; btn.textContent = 'Đang chấm…';
        apiRetry('journey.submit', { code: code, no: no, answers: answers, journal: journal.value.trim() }).then(function (r) { state = r.journey; result(L, r); },
          function (e) { btn.disabled = false; btn.textContent = 'Nộp bài'; err.hidden = false; err.textContent = e.message; });
      });
      show(h('button', { class: 'back', onclick: home }, '← Về hành trình'),
        h('div', { class: 'small muted' }, 'Hành trình ' + L.no + ' · Chặng ' + L.stage), h('h2', {}, L.title),
        h('h3', {}, '1. Đọc'), h('div', { class: 'card reading' }, L.reading),
        h('h3', {}, '2. Trả lời'), h('p', { class: 'small muted' }, 'Đúng từ ' + L.pass + '/' + L.total + ' câu là đạt. Câu điền khuyết em gõ có dấu hoặc không dấu đều được.'),
        h('div', { class: 'card' }, qs),
        h('h3', {}, '3. Nhật ký sửa lỗi'), h('div', { class: 'card' }, h('p', {}, h('b', {}, L.journal_prompt)), journal),
        err, btn);
    }, function (e) { if (e.code === 'LOCKED') { openJourney(); } else errorView(e, function () { lesson(no); }); });
  }

  function result(L, r) {
    var rows = r.result.map(function (x, i) {
      return h('div', { class: 'res ' + (x.ok ? 'ok' : 'no') }, h('b', {}, (x.ok ? '✔ ' : '✘ ') + 'Câu ' + (i + 1) + ': '),
        x.ok ? '' : h('span', {}, 'Đáp án đúng: ' + x.correct + '. '), h('span', {}, x.explain));
    });
    var head;
    if (r.finished) head = h('div', { class: 'card center' }, h('div', { class: 'big' }, '🏅'), h('h2', {}, 'Em đã hoàn thành cả hành trình!'), h('div', { class: 'cheer' }, r.cheer));
    else if (r.passed) head = h('div', { class: 'card center' }, h('div', { class: 'big' }, r.score + '/' + r.total), h('h2', {}, '🎉 Em đã vượt qua hành trình ' + L.no + '!'),
      h('div', { class: 'cheer' }, r.cheer), h('p', { class: 'small muted' }, r.journey.open_at ? 'Bài tiếp theo mở lúc ' + fmtDT(r.journey.open_at) + '. Hẹn gặp lại em!' : 'Em có thể học tiếp bài sau.'));
    else head = h('div', { class: 'card center' }, h('div', { class: 'big' }, r.score + '/' + r.total), h('h2', {}, 'Gần đạt rồi!'),
      h('p', {}, 'Em cần đúng từ ' + r.pass + '/' + r.total + ' câu. Em đọc lời giải thích bên dưới' + (r.retry_seconds ? ', rồi ' + r.retry_text + ' nữa làm lại nhé.' : ' rồi làm lại nhé.')));
    show(head, h('div', { class: 'card' }, h('b', {}, 'Lời giải thích'), h('div', { style: 'margin-top:8px' }, rows)),
      h('button', { class: 'btn primary block', onclick: home }, 'Về hành trình'));
  }

  // ---------- Khởi động ----------
  var m = /[?&]m=([A-Za-z0-9-]+)/.exec(location.search);
  var saved = ''; try { saved = localStorage.getItem(KEY) || ''; } catch (e) { /* bỏ qua */ }
  code = (m ? m[1] : (window.HT_TEST_CODE || saved)).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length === 8) openJourney(); else askCode();
})();
