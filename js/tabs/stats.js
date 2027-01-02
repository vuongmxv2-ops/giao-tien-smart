import { h, campusOptions, monthOptions, options, field, toast, loading, errorBox, table, fmtDate, fmtDateTime, signed, modal, lib, download, devNote, fold } from '../ui.js';
import { chart } from '../charts.js';

/** TAB 9 – THỐNG KÊ – BÁO CÁO AI */
export async function render(el, app) {
  const b = app.boot;
  const fRange = h('select', {}, options([{ value: 'week', label: 'Tuần' }, { value: 'month', label: 'Tháng' }, { value: 'semester', label: 'Học kỳ' }, { value: 'year', label: 'Năm học' }]));
  const fWeek = h('select', {}, options(b.weeks, { value: 'week_id', label: w => app.weekLabel(w), selected: b.current_week?.week_id }));
  const fMonth = h('select', {}, monthOptions(app));
  const fSem = h('select', {}, options([{ value: 1, label: 'Học kỳ I' }, { value: 2, label: 'Học kỳ II' }]));
  const fCampus = h('select', {}, campusOptions(app));
  const fGrade = h('select', {}, options([6, 7, 8, 9].map(g => ({ value: g, label: 'Khối ' + g })), { empty: 'Tất cả khối' }));
  const wF = field('Tuần', fWeek), mF = field('Tháng', fMonth), sF = field('Học kỳ', fSem);
  el.append(h('div', { class: 'filters' }, field('Khoảng', fRange), wF, mF, sF, field('Cơ sở', fCampus), field('Khối', fGrade)));

  // Nhận xét tuần
  const mode = h('select', {}, options([{ value: 'RULES', label: 'Theo quy tắc từ dữ liệu đã duyệt (đang hoạt động)' }, { value: 'AI', label: 'AI viết nhận xét – Đang phát triển' }]));
  const out = h('div');
  el.append(h('div', { class: 'card' }, h('h2', {}, '🤖 Nhận xét tuần'),
    h('div', { class: 'grid c2' }, field('Cách tạo', mode), h('div', { style: 'align-self:end' }, h('button', { class: 'btn primary block', onclick: comment }, 'TẠO NHẬN XÉT TUẦN BẰNG AI'))),
    h('div', { class: 'small muted' }, 'Giai đoạn 1 tạo nhận xét theo quy tắc, chỉ dùng số liệu đã duyệt, xưng hô "các bạn", không gửi dữ liệu ra ngoài và không đưa ra kết luận kỷ luật.'), out));

  const body = h('div'); el.append(body);
  const sync = () => { wF.hidden = fRange.value !== 'week'; mF.hidden = fRange.value !== 'month'; sF.hidden = fRange.value !== 'semester'; };
  [fRange, fWeek, fMonth, fSem, fCampus, fGrade].forEach(x => x.addEventListener('change', () => { sync(); load(); }));
  sync();

  async function comment() {
    if (mode.value === 'AI') {
      out.replaceChildren(h('div', { class: 'notice yellow' }, devNote(), ' Kết nối dịch vụ AI chưa được bật. Khi bật, quản trị viên phải phê duyệt mục đích xử lý và hệ thống chỉ gửi số liệu tổng hợp (không gửi ảnh, không gửi tên học sinh). Hãy dùng chế độ "Theo quy tắc".'));
      return;
    }
    loading(out, 'Đang tổng hợp…');
    try {
      const r = await app.call('report.weeklyComment', { week_id: fWeek.value, campus_id: fCampus.value, grade: fGrade.value });
      const ta = h('textarea', { style: 'min-height:360px', 'aria-label': 'Nội dung nhận xét' }, r.text);
      out.replaceChildren(ta, h('div', { class: 'actions', style: 'margin-top:8px' },
        h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(ta.value); toast('Đã chép', 'ok'); } catch { ta.select(); document.execCommand('copy'); } } }, '📋 Chép nội dung'),
        h('button', { class: 'btn', onclick: () => download(new Blob(['﻿' + ta.value], { type: 'text/plain;charset=utf-8' }), `Nhan_xet_tuan_${r.week.week_no}.txt`) }, '⬇ Tải tệp .txt'),
        h('span', { class: 'small muted' }, 'Bạn có thể sửa nội dung trước khi dùng.')));
    } catch (e) { errorBox(out, e, comment); }
  }

  let seq = 0, stQuery = '';
  async function load() {
    const my = ++seq;
    loading(body);
    try {
      const d = await app.call('stats.get', { range: fRange.value, date: fRange.value === 'month' ? fMonth.value + '-01' : '', week_id: fWeek.value, semester: fSem.value, campus_id: fCampus.value, grade: fGrade.value });
      if (my !== seq) return; // đã đổi bộ lọc trong lúc chờ
      body.replaceChildren();
      body.append(h('div', { class: 'small muted', style: 'margin-bottom:8px' }, `Từ ${fmtDate(d.range.from)} đến ${fmtDate(d.range.to)} · ${d.total} bản ghi đã duyệt.`));
      if (d.progress) body.append(h('div', { class: 'stat green', style: 'margin-bottom:12px' }, h('div', { class: 'v' }, d.progress.rate + '%'), h('div', { class: 'l' }, `Tỷ lệ lớp tiến bộ tuần ${d.progress.week_no} so với tuần trước (${d.progress.improved}/${d.progress.total} lớp)`)));
      const g = h('div', { class: 'grid c2' }); body.append(g);
      const box = (title, fn) => { const c = h('div', { class: 'card' }, h('h2', {}, title)); g.append(c); fn(c); };
      box('Vi phạm theo lớp', c => chart(c, { labels: d.by_class.map(x => x.label), datasets: [{ label: 'Lượt vi phạm', data: d.by_class.map(x => x.count), color: '#c62828' }] }));
      box('Vi phạm theo loại', c => chart(c, { type: 'pie', labels: d.by_type.map(x => x.label), datasets: [{ label: 'Lượt', data: d.by_type.map(x => x.count) }] }));
      box('Vi phạm theo ngày', c => chart(c, { type: 'line', labels: d.by_day.map(x => x.label.substr(0, 5)), datasets: [{ label: 'Lượt vi phạm', data: d.by_day.map(x => x.count) }] }));
      box('Vi phạm theo tuần', c => chart(c, { type: 'line', labels: d.by_week.map(x => x.label), datasets: [{ label: 'Lượt vi phạm', data: d.by_week.map(x => x.count) }, { label: 'Điểm cộng', data: d.by_week.map(x => x.bonus), color: '#2e7d32' }] }));
      box('Theo khối', c => chart(c, { labels: d.by_grade.map(x => x.label), datasets: [{ label: 'Lượt vi phạm', data: d.by_grade.map(x => x.count) }] }));
      box('Theo cơ sở', c => chart(c, { labels: d.by_campus.map(x => x.label), datasets: [{ label: 'Lượt vi phạm', data: d.by_campus.map(x => x.count) }, { label: 'Điểm trừ', data: d.by_campus.map(x => x.deduct), color: '#f9a825' }] }));
      body.append(h('div', { class: 'card' }, h('h2', {}, 'Bảng số liệu theo lớp'),
        table([{ label: 'Lớp', key: 'label' }, { label: 'Lượt vi phạm', key: 'count', num: true }, { label: 'Điểm trừ', key: 'deduct', num: true }, { label: 'Điểm cộng', key: 'bonus', num: true }], d.by_class)));
      const st = h('div'); body.append(st);
      students(st, d.range, my);
    } catch (e) { errorBox(body, e, load); }
  }

  /** Bảng học sinh vi phạm / được tuyên dương: đếm các bản ghi ĐÃ DUYỆT có ghi tên học sinh, theo đúng bộ lọc đang chọn. */
  async function students(box, range, my) {
    loading(box, 'Đang đếm học sinh…');
    try {
      const incs = [];
      for (;;) {
        const r = await app.call('incident.list', { status: 'DA_DUYET', from: range.from, to: range.to, campus_id: fCampus.value, grade: fGrade.value, limit: 500, offset: incs.length });
        incs.push(...r.items);
        if (!r.items.length || incs.length >= r.total) break;
      }
      if (my !== seq) return;
      const group = praise => {
        const m = new Map();
        incs.filter(i => i.student_id && (Number(i.approved_points) > 0 || (Number(i.approved_points) === 0 && i.type_kind === 'CONG')) === praise).forEach(i => {
          const s = m.get(i.student_id) || { name: i.student_name || i.student_id, cls: i.class_name, n: 0, pts: 0, types: {}, last: '', items: [] };
          s.n++; s.pts += Number(i.approved_points) || 0; s.types[i.type_name] = (s.types[i.type_name] || 0) + 1; s.items.push(i);
          if (String(i.occurred_at) > s.last) { s.last = String(i.occurred_at); s.cls = i.class_name; } // lớp mới nhất
          m.set(i.student_id, s);
        });
        return [...m.values()].map(s => ({ ...s, pts: Math.round(s.pts * 100) / 100, what: Object.entries(s.types).sort((a, b) => b[1] - a[1]).map(([t, c]) => c > 1 ? `${t} (${c} lần)` : t).join('; ') }))
          .sort((a, b) => b.n - a.n || (praise ? b.pts - a.pts : a.pts - b.pts) || a.cls.localeCompare(b.cls, 'vi', { numeric: true }) || a.name.localeCompare(b.name, 'vi'));
      };
      const bad = group(false), good = group(true);
      const noName = incs.filter(i => !i.student_id).length;
      const scope = `Từ ${fmtDate(range.from)} đến ${fmtDate(range.to)}` + (fCampus.value ? ' · ' + app.campusName(fCampus.value) : ' · Toàn trường') + (fGrade.value ? ' · Khối ' + fGrade.value : '');
      const cols = [{ label: 'STT', render: (r, k) => k + 1, num: true }, { label: 'Họ và tên', key: 'name' }, { label: 'Lớp', key: 'cls' }, { label: 'Số lần', key: 'n', num: true },
        { label: 'Tổng điểm', render: r => signed(r.pts), num: true }, { label: 'Nội dung', key: 'what' }, { label: 'Lần gần nhất', render: r => fmtDate(r.last) }];
      const card = (title, rows, all, empty) => h('div', { class: 'card' }, h('h2', {}, `${title} (${rows.length === all.length ? rows.length : rows.length + '/' + all.length})`), table(cols, rows, { empty, onRow: detail }));
      // Tra cứu học sinh: gõ tên (có dấu hoặc không dấu) hoặc lớp; lọc ngay cả hai bảng
      const q = h('input', { type: 'search', placeholder: '🔍 Tra cứu học sinh: gõ tên hoặc lớp (không dấu cũng được)…', value: stQuery, 'aria-label': 'Tra cứu học sinh', style: 'flex:1 1 280px;min-width:220px' });
      const found = h('span', { class: 'small muted' });
      const lists = h('div');
      const show = () => {
        stQuery = q.value; const t = fold(q.value.trim()).split(/\s+/).filter(Boolean);
        const hit = s => { const txt = fold(s.name + ' ' + s.cls); return t.every(w => txt.includes(w)); };
        const b2 = t.length ? bad.filter(hit) : bad, g2 = t.length ? good.filter(hit) : good;
        found.textContent = t.length ? `Tìm thấy ${new Set([...b2, ...g2].map(s => s.items[0].student_id)).size} học sinh` : '';
        lists.replaceChildren(
          card('⚠️ Học sinh vi phạm', b2, bad, t.length ? 'Không có học sinh vi phạm khớp với từ tìm.' : 'Không có học sinh vi phạm trong khoảng này.'),
          card('🌟 Học sinh được tuyên dương', g2, good, t.length ? 'Không có học sinh được tuyên dương khớp với từ tìm.' : 'Không có học sinh được tuyên dương trong khoảng này.'));
      };
      q.addEventListener('input', show);
      box.replaceChildren(
        h('div', { class: 'actions', style: 'margin:4px 0 8px' }, h('span', { class: 'small muted' }, scope + '. Chỉ tính bản ghi đã duyệt có ghi tên học sinh' + (noName ? ` (${noName} bản ghi tập thể / không ghi tên không tính)` : '') + '. Bấm vào một dòng để xem chi tiết.'),
          h('button', { class: 'btn sm green', onclick: () => excel(bad, good, scope) }, '⬇ Xuất Excel')),
        h('div', { class: 'actions', style: 'margin:0 0 10px;align-items:center' }, q, found),
        lists);
      show();
    } catch (e) { if (my === seq) errorBox(box, e, () => students(box, range, my)); }
  }

  function detail(s) {
    modal({ title: `${s.name} – ${s.cls}`, wide: true, body: table([{ label: 'Ngày giờ', render: i => fmtDateTime(i.occurred_at) }, { label: 'Lớp', key: 'class_name' }, { label: 'Nội dung', key: 'type_name' },
      { label: 'Điểm', render: i => signed(Number(i.approved_points) || 0), num: true }, { label: 'Người ghi nhận', key: 'submitted_by_name' }, { label: 'Ghi chú', render: i => i.note || '' }],
      [...s.items].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)))), actions: [{ label: 'Đóng' }] });
  }

  async function excel(bad, good, scope) {
    try {
      const X = await lib('XLSX');
      const sheet = (title, rows) => {
        const ws = X.utils.aoa_to_sheet([[title], [scope], [], ['STT', 'Họ và tên', 'Lớp', 'Số lần', 'Tổng điểm', 'Nội dung', 'Lần gần nhất'],
          ...rows.map((r, k) => [k + 1, r.name, r.cls, r.n, r.pts, r.what, fmtDate(r.last)])]);
        ws['!cols'] = [{ wch: 5 }, { wch: 28 }, { wch: 7 }, { wch: 8 }, { wch: 10 }, { wch: 60 }, { wch: 13 }];
        ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } }];
        return ws;
      };
      const wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, sheet('DANH SÁCH HỌC SINH VI PHẠM', bad), 'HS vi pham');
      X.utils.book_append_sheet(wb, sheet('DANH SÁCH HỌC SINH ĐƯỢC TUYÊN DƯƠNG', good), 'HS tuyen duong');
      X.writeFile(wb, `HOC_SINH_VI_PHAM_TUYEN_DUONG_${fRange.value}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) { toast(e.message, 'err'); }
  }

  await load();
}
