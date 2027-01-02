import { h, esc, options, field, loading, errorBox, table, fmtDate, fmtDateTime, modal, toast, askReason, lib, addDays, todayKey } from '../ui.js';

const ST = { DANG_LAM: ['Đang làm', 'blue'], KEO_DAI: ['Kéo dài (tái phạm)', 'yellow'], HOAN_THANH: ['Hoàn thành', 'green'], DA_HUY: ['Đã hủy', ''] };
const stBadge = s => h('span', { class: 'badge ' + (ST[s] || ['', ''])[1] }, (ST[s] || [s])[0]);
// Loại đầu tiên là mặc định khi mở mục
const TRACKS = [{ id: 'DANH_NHAU', name: 'Đánh nhau, bắt nạt' }, { id: 'MU_DONG_PHUC', name: 'Mũ và đồng phục' },{ id: 'HUT_THUOC', name: 'Hút thuốc lá' }];
const codeText = c => String(c || '').replace(/^(.{4})(.{4})$/, '$1-$2');

/** Địa chỉ trang học sinh: cùng thư mục với ứng dụng, /hanhtrinh/?m=MÃ */
function studentUrl(code) {
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  return base + 'hanhtrinh/' + (code ? '?m=' + code : '');
}

async function qrDataUrl(text) {
  const QR = await lib('QRCode');
  const box = h('div', { style: 'position:fixed;left:-9999px;top:0' });
  document.body.append(box);
  try {
    new QR(box, { text, width: 220, height: 220, correctLevel: QR.CorrectLevel.M });
    const c = box.querySelector('canvas');
    return c ? c.toDataURL('image/png') : (box.querySelector('img')?.src || '');
  } finally { box.remove(); }
}

/** TAB 14 – HÀNH TRÌNH SỬA LỖI: giao hành trình cho học sinh vi phạm trang phục, theo dõi tiến độ, đọc và nhận xét nhật ký. */
export async function render(el, app) {
  const b = app.boot;
  const myClasses = b.classes.filter(c => app.user.allScope || app.user.perms.includes('*') || app.user.classIds.includes(c.class_id) || app.user.campusIds.includes(c.campus_id));
  const fClass = h('select', {}, options(myClasses, { value: 'class_id', label: 'name', empty: myClasses.length > 1 ? 'Tất cả lớp' : undefined }));
  const fStatus = h('select', {}, options([{ value: 'run', label: 'Đang đi hành trình' }, { value: 'HOAN_THANH', label: 'Đã hoàn thành' }, { value: 'DA_HUY', label: 'Đã hủy' }, { value: '', label: 'Tất cả' }]));
  const fName = h('input', { type: 'search', placeholder: 'Tên học sinh' });
  // Loại hành trình (theo loại lỗi); danh sách đầy đủ lấy từ máy chủ sau lần tải đầu
  const fTrack = h('select', {}, options(TRACKS, { value: 'id', label: 'name' }));
  const trackName = () => (data?.tracks || TRACKS).find(t => t.id === fTrack.value)?.name || '';
  const body = h('div');
  el.append(h('div', { class: 'filters' }, field('Loại lỗi', fTrack), myClasses.length > 1 ? field('Lớp', fClass) : '', field('Hành trình', fStatus), field('Tìm', fName),
    h('div', { class: 'f', style: 'align-self:end' }, h('button', { class: 'btn sm', onclick: preview }, '📖 Xem nội dung 10 bài'))), body);
  let data = null, seq = 0;
  fTrack.addEventListener('change', load);
  fClass.addEventListener('change', load);
  fStatus.addEventListener('change', draw);
  fName.addEventListener('input', draw);

  async function load() {
    const my = ++seq;
    loading(body);
    try {
      const r = await app.call('journey.list', { class_id: fClass.value, track: fTrack.value });
      if (my !== seq) return;
      data = r;
      // Máy chủ có thêm loại hành trình mới → cập nhật ô chọn
      if (r.tracks && r.tracks.length !== fTrack.options.length) {
        const cur = fTrack.value;
        const pos = t => { const i = TRACKS.findIndex(x => x.id === t.id); return i < 0 ? TRACKS.length : i; };
        fTrack.replaceChildren(...options([...r.tracks].sort((x, y) => pos(x) - pos(y)),{ value: 'id', label: 'name' }));
        fTrack.value = cur;
      }
      draw();
    } catch (e) { if (my === seq) errorBox(body, e, load); }
  }

  const plain = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

  function draw() {
    const q = plain(fName.value.trim());
    const match = x => !q || plain(x.student_name).includes(q);
    const js = data.journeys.filter(j => match(j) && (fStatus.value === 'run' ? (j.status === 'DANG_LAM' || j.status === 'KEO_DAI') : !fStatus.value || j.status === fStatus.value));
    const all = data.journeys, cnt = s => all.filter(j => s.includes(j.status)).length;
    const stat = (v, l, c) => h('div', { class: 'stat ' + c }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));
    const cands = data.candidates.filter(match);
    body.replaceChildren(
      h('div', { class: 'grid k4', style: 'margin-bottom:12px' }, stat(data.candidates.length, 'Chờ giao hành trình', data.candidates.length ? 'red' : ''),
        stat(cnt(['DANG_LAM', 'KEO_DAI']), 'Đang đi hành trình', 'blue'), stat(cnt(['KEO_DAI']), 'Tái phạm, đang kéo dài', 'yellow'), stat(cnt(['HOAN_THANH']), 'Đã hoàn thành', 'green')),
      candidateBox(cands),
      h('div', { class: 'card' },
        h('div', { class: 'actions', style: 'margin-bottom:10px;justify-content:space-between' }, h('h3', { style: 'margin:0' }, 'Học sinh đi hành trình'),
          js.some(j => j.status === 'DANG_LAM' || j.status === 'KEO_DAI') ? h('button', { class: 'btn sm', onclick: () => printSlips(js.filter(j => j.status === 'DANG_LAM' || j.status === 'KEO_DAI')) }, '🖨 In phiếu mã cho học sinh') : ''),
        table([{ label: 'Học sinh', key: 'student_name' }, { label: 'Lớp', key: 'class_name' },
          { label: 'Tiến độ', render: j => h('div', { style: 'min-width:110px' }, h('div', { class: 'small' }, `${j.done}/${j.total} bài`), h('div', { class: 'progress' }, h('i', { style: `width:${Math.round(j.done / j.total * 100)}%` }))) },
          { label: 'Trạng thái', render: j => stBadge(j.status) }, { label: 'Bắt đầu', render: j => fmtDate(j.start_date) },
          { label: 'Làm bài gần nhất', render: j => fmtDateTime(j.last_lesson_at) || 'Chưa làm' },
          { label: 'Nhật ký chưa nhận xét', render: j => j.unread ? h('span', { class: 'badge red' }, j.unread) : '—', num: true },
          { label: 'Mã', render: j => h('code', {}, codeText(j.access_code)) }], js, { empty: 'Chưa có học sinh nào trong mục này.', onRow: j => detail(j.journey_id) }),
        h('p', { class: 'small muted', style: 'margin:8px 0 0' }, `Học sinh mở ${studentUrl()} và nhập mã (hoặc quét mã QR trên phiếu). ${data.per_day ? `Mỗi ngày làm tối đa ${data.per_day} bài` : 'Không giới hạn số bài mỗi ngày'}, mỗi bài ${data.total || 10} câu, đạt khi đúng từ ${data.pass || 8}/${data.total || 10} câu và có viết nhật ký` +
          (data.retry_seconds ? `; chưa đạt thì làm lại sau ${data.retry_text}.` : '.') + ` Có vi phạm ${data.noun || 'trang phục'} mới trong lúc đi hành trình → tự kéo dài, làm lại hành trình 9–10.`)));
  }

  function candidateBox(cands) {
    if (!data.candidates.length) return h('div', { class: 'notice green', style: 'margin-bottom:12px' }, `Không có học sinh vi phạm ${data.noun || 'trang phục'} nào đang chờ giao hành trình.`);
    // Chọn sẵn các em vi phạm trong 14 ngày gần đây; vi phạm cũ hơn để thầy cô tự cân nhắc
    const since = addDays(todayKey(), -14);
    const picks = new Set(data.can_manage ? cands.filter(c => c.last >= since).map(c => c.student_id) : []);
    const btn = h('button', { class: 'btn primary', disabled: !picks.size, onclick: () => assign(cands.filter(c => picks.has(c.student_id))) });
    const upd = () => { btn.textContent = `🧭 Giao hành trình cho ${picks.size} em`; btn.disabled = !picks.size; };
    upd();
    const cols = [];
    if (data.can_manage) cols.push({ label: '', render: c => { const cb = h('input', { type: 'checkbox', checked: picks.has(c.student_id) }); cb.addEventListener('change', () => { cb.checked ? picks.add(c.student_id) : picks.delete(c.student_id); upd(); }); return cb; } });
    cols.push({ label: 'Học sinh', key: 'student_name' }, { label: 'Lớp', key: 'class_name' },
      { label: 'Vi phạm (đã duyệt)', render: c => c.incidents.map(i => `${i.type_name} (${fmtDate(i.occurred_date)})`).join('; ') },
      { label: 'Số lần', render: c => c.incidents.length, num: true });
    return h('div', { class: 'card' },
      h('h3', { style: 'margin-top:0' }, `Chờ giao hành trình (${data.candidates.length})`),
      h('p', { class: 'small muted' }, `Học sinh có vi phạm ${data.desc || 'mũ, phù hiệu, đồng phục'} đã được duyệt nhưng chưa đi hành trình này. Đã chọn sẵn các em vi phạm trong 14 ngày gần đây; thầy cô chọn thêm hoặc bỏ chọn tùy từng em.`),
      table(cols, cands, { empty: 'Không có học sinh phù hợp.' }),
      data.can_manage ? h('div', { class: 'actions', style: 'margin-top:10px' }, btn) : h('p', { class: 'small muted' }, 'GVCN của lớp sẽ giao hành trình.'));
  }

  async function assign(list) {
    const ids = list.flatMap(c => c.incidents.map(i => i.incident_id));
    try {
      const r = await app.call('journey.create', { incident_ids: ids, track: data.track_id || fTrack.value });
      toast(`Đã giao hành trình cho ${r.created.length} em` + (r.merged ? `, gộp ${r.merged} em vào hành trình đang đi` : '') + '.', 'ok');
      await load();
      if (r.created.length) {
        const made = data.journeys.filter(j => r.created.some(c => c.journey_id === j.journey_id));
        modal({ title: 'Đã tạo mã hành trình', body: h('div', {},
          h('p', {}, 'In phiếu và phát cho từng em. Mỗi em một mã riêng, không đưa mã của em này cho em khác.'),
          table([{ label: 'Học sinh', key: 'student_name' }, { label: 'Lớp', key: 'class_name' }, { label: 'Mã', render: c => h('b', {}, codeText(c.access_code)) }], r.created)),
          actions: [{ label: 'Để sau' }, { label: '🖨 In phiếu', kind: 'primary', onClick: () => printSlips(made) }] });
      }
    } catch (e) { toast(e.message, 'err'); }
  }

  async function printSlips(list, track) {
    const title = ('Hành trình sửa lỗi – ' + (track || data.track || trackName())).toUpperCase();
    const w = window.open('', '_blank');
    if (!w) { toast('Trình duyệt chặn cửa sổ in. Cho phép cửa sổ bật lên rồi thử lại.', 'warn'); return; }
    w.document.write('<p style="font-family:sans-serif">Đang tạo phiếu…</p>');
    try {
      const slips = [];
      for (const j of list) {
        const url = studentUrl(j.access_code);
        slips.push(`<div class="slip"><img src="${await qrDataUrl(url)}" alt="QR"><div><div class="t">${esc(title)}</div>
          <div><b>${esc(j.student_name)}</b> – Lớp ${esc(j.class_name)}</div><div class="code">Mã: <b>${codeText(j.access_code)}</b></div>
          <div class="s">Quét mã QR hoặc mở <b>${esc(studentUrl())}</b> rồi nhập mã.<br>Mỗi bài khoảng 15 phút${data.per_day ? `, mỗi ngày học tối đa ${data.per_day} bài` : ''}. Thầy cô tin em!</div></div></div>`);
      }
      w.document.open();
      w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu hành trình</title><style>
        body{font-family:"Times New Roman",serif;margin:10mm}.slip{display:flex;gap:14px;align-items:center;border:1px dashed #555;padding:10px 12px;margin-bottom:8mm;page-break-inside:avoid}
        .slip img{width:32mm;height:32mm}.t{font-weight:bold;font-size:15pt}.code{font-size:16pt;margin:4px 0}.s{font-size:12pt}
        @media print{.noprint{display:none}}</style></head><body><p class="noprint"><button onclick="print()">In phiếu</button></p>${slips.join('')}</body></html>`);
      w.document.close();
      setTimeout(() => w.print(), 400);
    } catch (e) { w.close(); toast(e.message, 'err'); }
  }

  async function detail(id) {
    const box = h('div');
    loading(box);
    const m = modal({ title: 'Hành trình sửa lỗi', wide: true, body: box, actions: [{ label: 'Đóng' }], onClose: () => load() });
    try {
      const d = await app.call('journey.detail', { journey_id: id });
      const run = d.status === 'DANG_LAM' || d.status === 'KEO_DAI';
      m.el.querySelector('header h3').textContent = `${d.student_name} – ${d.class_name}`;
      const url = studentUrl(d.access_code), qr = h('img', { style: 'width:120px;height:120px', alt: 'Mã QR' });
      qrDataUrl(url).then(s => { qr.src = s; }).catch(() => qr.remove());
      const copy = h('button', { class: 'btn sm', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Đã chép đường dẫn.', 'ok'); } catch { toast(url); } } }, '📋 Chép đường dẫn');
      const lessonsRow = h('div', { style: 'display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:8px 0' }, d.lessons.map(l =>
        h('div', { class: 'stat ' + (l.passed ? 'green' : l.no === d.next ? 'blue' : ''), style: 'padding:8px' },
          h('div', { class: 'small' }, `Hành trình ${l.no} · ${l.stage}`), h('div', { style: 'font-weight:600;font-size:13px' }, l.title),
          h('div', { class: 'small muted' }, l.passed ? `Đạt ${l.score}/${l.total || 10}` : l.no === d.next && d.open_at ? `Mở lúc ${fmtDateTime(d.open_at)}` + (l.attempts ? ` · đã làm ${l.attempts} lần` : '')
            : l.attempts ? `Đã làm ${l.attempts} lần` : l.no === d.next ? 'Đang mở' : 'Chưa mở'))));
      const logs = d.logs.map(l => {
        const ta = h('textarea', { rows: 2, placeholder: 'Lời nhận xét, động viên của thầy cô (học sinh sẽ thấy)…' }, l.teacher_comment || '');
        ta.value = l.teacher_comment || '';
        const save = h('button', { class: 'btn sm primary', onclick: async () => {
          save.disabled = true;
          try { await app.call('journey.comment', { log_id: l.log_id, comment: ta.value.trim() }); toast('Đã lưu nhận xét.', 'ok'); } catch (e) { toast(e.message, 'err'); } finally { save.disabled = false; }
        } }, 'Lưu nhận xét');
        return h('div', { class: 'card', style: 'padding:10px;margin-bottom:8px' },
          h('div', { class: 'small' }, h('b', {}, `Hành trình ${l.lesson_no}. ${l.title}`), ` · lần ${l.attempt} · ${fmtDateTime(l.created_at)} · `,
            h('span', { class: 'badge ' + (l.passed ? 'green' : 'red') }, `${l.score}/${l.total || 10} ${l.passed ? 'Đạt' : 'Chưa đạt'}`)),
          h('div', { style: 'margin:6px 0;white-space:pre-wrap' }, '📝 ', l.journal || '(không có nhật ký)'),
          l.passed && data.can_manage ? h('div', {}, ta, h('div', { class: 'actions', style: 'margin-top:4px' }, save)) : (l.teacher_comment ? h('div', { class: 'small' }, '💬 ', l.teacher_comment) : ''));
      });
      box.replaceChildren(
        h('div', { style: 'display:flex;gap:14px;align-items:center;flex-wrap:wrap' }, qr, h('div', {},
          h('div', {}, stBadge(d.status), ' ', h('span', { class: 'small muted' }, `Bắt đầu ${fmtDate(d.start_date)}` + (d.extended_at ? ` · kéo dài từ ${fmtDate(d.extended_at)}` : '') + (d.completed_at ? ` · hoàn thành ${fmtDateTime(d.completed_at)}` : ''))),
          h('div', { style: 'font-size:20px;margin:4px 0' }, 'Mã: ', h('b', {}, codeText(d.access_code))),
          h('div', { class: 'small muted', style: 'word-break:break-all' }, url), h('div', { class: 'actions', style: 'margin-top:6px' }, copy,
            data.can_manage && run ? h('button', { class: 'btn sm', onclick: () => printSlips([{ ...d }], d.track) }, '🖨 In phiếu') : '',
            data.can_manage && run ? h('button', { class: 'btn sm red', onclick: () => cancel(d, m) }, 'Hủy hành trình') : ''))),
        d.status === 'KEO_DAI' ? h('div', { class: 'notice yellow', style: 'margin-top:8px' }, `Em có vi phạm ${d.noun || 'trang phục'} mới trong lúc đi hành trình nên phải làm lại hành trình 9–10 (từ ${fmtDate(d.extended_at)}).`) : '',
        h('div', { class: 'small', style: 'margin-top:8px' }, 'Vi phạm gắn với hành trình: ', d.incidents.map(i => `${i.type_name} (${fmtDate(i.occurred_date)})`).join('; ') || '—'),
        lessonsRow,
        h('h3', {}, `Bài làm và nhật ký (${d.logs.length})`), d.logs.length ? h('div', {}, logs) : h('div', { class: 'empty' }, 'Em chưa làm bài nào.'));
    } catch (e) { errorBox(box, e, () => detail(id)); }
  }

  async function cancel(d, m) {
    const reason = await askReason(`Hủy hành trình của ${d.student_name}?`, { label: 'Lý do hủy', okLabel: 'Hủy hành trình', kind: 'red' });
    if (!reason) return;
    try { await app.call('journey.cancel', { journey_id: d.journey_id, reason }); toast('Đã hủy hành trình.', 'ok'); m.close(); } catch (e) { toast(e.message, 'err'); }
  }

  async function preview() {
    const box = h('div'); loading(box);
    modal({ title: 'Nội dung 10 bài – ' + trackName(), wide: true, body: box, actions: [{ label: 'Đóng' }] });
    try {
      const r = await app.call('journey.lessons', { track: fTrack.value });
      box.replaceChildren(...r.lessons.map((l, i) => h('details', { style: 'margin-bottom:8px' },
        h('summary', {}, h('b', {}, `Hành trình ${i + 1}. ${l.title}`), h('span', { class: 'small muted' }, ` · ${r.stages[i]}`)),
        h('p', {}, l.reading),
        h('ol', {}, l.q.map(q => h('li', {}, q.t, q.o ? h('div', { class: 'small' }, q.o.map((o, k) => `${'ABCD'[k]}. ${o}`).join('   ')) : '',
          h('div', { class: 'small', style: 'color:#15803d' }, `Đáp án: ${q.a}. ${q.e}`)))),
        h('p', {}, h('b', {}, 'Nhật ký: '), l.journal), h('p', { class: 'small muted' }, l.cheer))));
    } catch (e) { errorBox(box, e, preview); }
  }

  await load();
}
