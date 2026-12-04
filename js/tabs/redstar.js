import { h, options, field, loading, errorBox, table, badge, fmtDateTime, fmtDate, signed, modal, download } from '../ui.js';
import { viewEvidence } from './record.js';

const PAGE = 500;       // máy chủ trả tối đa 500 bản ghi một lần
const SENT = ['CHO_DUYET', 'YEU_CAU_BO_SUNG', 'DA_DUYET', 'BAC_BO', 'DA_GOP']; // không tính nháp và bản tự hủy

/** TAB 13 – HOẠT ĐỘNG SAO ĐỎ: mỗi bạn ghi nhận bao nhiêu, được duyệt bao nhiêu, trực mấy buổi (chỉ đọc). */
export async function render(el, app) {
  const b = app.boot;
  const fWeek = h('select', {}, options(b.weeks, { value: 'week_id', label: w => app.weekLabel(w), selected: b.current_week?.week_id, empty: 'Cả năm học' }));
  const fCampus = h('select', {}, options(b.campuses, { value: 'campus_id', label: 'name', empty: 'Toàn trường' }));
  const fShow = h('select', {}, options([{ value: '', label: 'Tất cả Sao đỏ' }, { value: 'on', label: 'Đã làm việc' }, { value: 'off', label: 'Chưa làm việc' }]));
  const fName = h('input', { type: 'search', placeholder: 'Tên hoặc lớp, ví dụ: 6A1' });
  const body = h('div');
  el.append(h('div', { class: 'filters' }, field('Tuần', fWeek), field('Khu', fCampus), field('Xem', fShow), field('Tìm', fName)), body);
  let rows = [], seq = 0, users = null;

  fWeek.addEventListener('change', load);
  fCampus.addEventListener('change', draw);
  fShow.addEventListener('change', draw);
  fName.addEventListener('input', draw);

  async function allIncidents(week_id) {
    const out = [];
    for (;;) {
      const r = await app.call('incident.list', { week_id, limit: PAGE, offset: out.length });
      out.push(...r.items);
      if (!r.items.length || out.length >= r.total) return out;
    }
  }

  async function load() {
    const my = ++seq;
    loading(body);
    try {
      const w = b.weeks.find(x => x.week_id === fWeek.value);
      const [us, incs, duties] = await Promise.all([
        users || app.call('admin.users'),
        allIncidents(fWeek.value),
        app.call('duty.list', w ? { from: w.start_date, to: w.end_date } : {})
      ]);
      if (my !== seq) return; // đã chọn tuần khác trong lúc chờ
      users = us;
      const acc = new Map(us.filter(u => u.role === 'RED_STAR').map(u => [u.user_id,
        { user: u, name: u.full_name, campuses: campusesOf(u), incs: [], duties: [], sent: 0, ok: 0, bad: 0, wait: 0, assigned: 0, done: 0, last: '' }]));
      incs.forEach(i => {
        const r = acc.get(i.submitted_by);
        if (!r || !SENT.includes(i.status)) return;
        r.incs.push(i); r.sent++;
        if (i.status === 'DA_DUYET') r.ok++; else if (i.status === 'BAC_BO') r.bad++; else if (i.status !== 'DA_GOP') r.wait++;
        const at = String(i.submitted_at || i.created_at || '');
        if (at > r.last) r.last = at;
      });
      duties.forEach(d => {
        const r = acc.get(d.user_id); if (!r) return;
        r.duties.push(d); r.assigned++; if (d.status === 'HOAN_THANH') r.done++;
      });
      // Tài khoản đã khóa chỉ hiện khi trong kỳ có hoạt động
      rows = [...acc.values()].filter(r => r.user.status === 'ACTIVE' || worked(r))
        .sort((x, y) => y.sent - x.sent || y.done - x.done || x.name.localeCompare(y.name, 'vi'));
      draw();
    } catch (e) { if (my === seq) errorBox(body, e, load); }
  }

  const worked = r => r.sent > 0 || r.done > 0;
  const plain = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

  /** Khu của Sao đỏ: theo lớp ghi sau tên "Họ tên (6A1)"; không có thì theo cơ sở / lớp được phân công. */
  function campusesOf(u) {
    const m = /\(([^()]+)\)\s*$/.exec(u.full_name || '');
    const own = m && b.classes.find(c => c.name.toLowerCase() === m[1].trim().toLowerCase());
    if (own) return [own.campus_id];
    return (u.scopes || []).map(s => s.scope_type === 'CAMPUS' ? s.scope_value : s.scope_type === 'CLASS' ? app.classById(s.scope_value)?.campus_id : '').filter(Boolean);
  }
  const campusText = r => [...new Set(r.campuses)].map(id => app.campusName(id)).join(', ') || '—';
  const inCampus = () => rows.filter(r => !fCampus.value || r.campuses.includes(fCampus.value));

  function visible() {
    const q = plain(fName.value.trim());
    return inCampus().filter(r => (!fShow.value || (fShow.value === 'on') === worked(r)) && (!q || plain(r.name).includes(q)));
  }

  function draw() {
    const list = visible(), all = inCampus(), n = all.filter(worked).length;
    const sum = k => all.reduce((s, r) => s + r[k], 0);
    const stat = (v, l, c) => h('div', { class: 'stat ' + c }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));
    body.replaceChildren(
      h('div', { class: 'grid k4', style: 'margin-bottom:12px' }, stat(`${n}/${all.length}`, 'Sao đỏ đã làm việc', 'green'), stat(all.length - n, 'Chưa làm việc', 'red'),
        stat(sum('sent'), 'Bản ghi đã gửi', ''), stat(sum('ok'), 'Đã duyệt', 'green')),
      h('div', { class: 'actions', style: 'margin-bottom:10px' }, h('span', { class: 'small muted' }, 'Bấm vào một dòng để xem chi tiết. "Đã làm việc" = có gửi bản ghi hoặc hoàn thành buổi trực.'),
        h('button', { class: 'btn sm', onclick: csv }, '⬇ Tải danh sách (CSV)')),
      table([{ label: 'Sao đỏ', key: 'name' }, { label: 'Khu', render: r => campusText(r) }, { label: 'Đã gửi', key: 'sent', num: true }, { label: 'Đã duyệt', key: 'ok', num: true }, { label: 'Bác bỏ', key: 'bad', num: true },
        { label: 'Đang chờ', key: 'wait', num: true }, { label: 'Buổi trực', render: r => r.assigned ? `${r.done}/${r.assigned}` : '—', num: true },
        { label: 'Gửi gần nhất', render: r => fmtDateTime(r.last) || '—' }, { label: 'Đăng nhập gần nhất', render: r => fmtDateTime(r.user.last_login_at) || 'Chưa đăng nhập' },
        { label: '', render: r => worked(r) ? '' : h('span', { class: 'badge red' }, 'Chưa làm việc') }], list, { empty: 'Không có Sao đỏ nào phù hợp.', onRow: detail }));
  }

  function detail(r) {
    modal({ title: r.name, wide: true, body: h('div', {},
      h('div', { class: 'small muted', style: 'margin-bottom:8px' }, fWeek.selectedOptions[0].textContent),
      h('h3', {}, `Bản ghi đã gửi (${r.sent})`),
      table([{ label: 'Lúc gửi', render: i => fmtDateTime(i.submitted_at || i.created_at) }, { label: 'Lớp', key: 'class_name' }, { label: 'Nội dung', key: 'type_name' }, { label: 'Học sinh', render: i => i.student_name || '—' },
        { label: 'Điểm', render: i => i.approved_points !== '' && i.approved_points != null ? signed(i.approved_points) : '—', num: true }, { label: 'Trạng thái', render: i => badge(i.status) },
        { label: 'Lý do xử lý', render: i => i.review_reason || '' },
        { label: 'Ảnh', render: i => i.evidence.length ? h('button', { class: 'btn sm', onclick: () => viewEvidence(app, i) }, `Xem ${i.evidence.length}`) : '—' }], r.incs, { empty: 'Chưa gửi bản ghi nào.' }),
      h('h3', {}, `Buổi trực (hoàn thành ${r.done}/${r.assigned})`),
      table([{ label: 'Ngày', render: d => fmtDate(d.duty_date) }, { label: 'Nhiệm vụ', key: 'task_name' }, { label: 'Cơ sở', render: d => app.campusName(d.campus_id) }, { label: 'Trạng thái', render: d => badge(d.status) }], r.duties, { empty: 'Không được phân công trực.' })),
      actions: [{ label: 'Đóng' }] });
  }

  function csv() {
    // Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức → thêm dấu nháy
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const out = [['Sao đỏ', 'Khu', 'Đã gửi', 'Đã duyệt', 'Bác bỏ', 'Đang chờ', 'Trực hoàn thành', 'Trực được phân công', 'Gửi gần nhất', 'Đăng nhập gần nhất']]
      .concat(visible().map(r => [r.name, campusText(r), r.sent, r.ok, r.bad, r.wait, r.done, r.assigned, fmtDateTime(r.last), fmtDateTime(r.user.last_login_at)]));
    download(new Blob([String.fromCharCode(0xFEFF) + out.map(x => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `HOAT_DONG_SAO_DO_${fWeek.value || 'CA_NAM'}.csv`);
  }

  await load();
}
