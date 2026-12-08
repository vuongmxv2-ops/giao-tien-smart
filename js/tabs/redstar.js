import { h, options, field, loading, errorBox, table, badge, fmtDateTime, fmtDate, signed, modal, download } from '../ui.js';
import { viewEvidence } from './record.js';

const PAGE = 500;       // máy chủ trả tối đa 500 bản ghi một lần
const SENT = ['CHO_DUYET', 'YEU_CAU_BO_SUNG', 'DA_DUYET', 'BAC_BO', 'DA_GOP']; // không tính nháp và bản tự hủy
const ROLES = [{ value: 'RED_STAR', label: 'Sao đỏ' }, { value: 'YOUTH_COMMAND', label: 'BCH Liên đội' }];

/** ĐIỂM HOẠT ĐỘNG: trực được tính nặng hơn ghi lỗi; ghi sai bị trừ. */
const PTS = { duty: 5, miss: -5, ok: 2, okCapWeek: 10, bad: -2 };
/** Mốc sao gợi ý (thầy duyệt mới lên; 5 sao do thầy chọn cuối năm trong số các em 4 sao). */
const LEVELS = [
  { star: 4, pts: 400, weeks: 0, acc: 90, miss: 0 },
  { star: 3, pts: 250, weeks: 8, acc: 90, miss: 1 },
  { star: 2, pts: 100, weeks: 4, acc: 80, miss: Infinity }
];

/** TAB 13 – HOẠT ĐỘNG SAO ĐỎ / BCH LIÊN ĐỘI: ghi nhận, trực, điểm hoạt động và sao gợi ý (chỉ đọc). */
export async function render(el, app) {
  const b = app.boot;
  const cur = b.current_week;
  const sems = [...new Set(b.weeks.map(w => String(w.semester || '')).filter(Boolean))].sort();
  const periods = [...sems.map(s => ({ value: 'HK' + s, label: 'Học kỳ ' + s })), { value: '', label: 'Cả năm học' }, ...b.weeks.map(w => ({ value: w.week_id, label: app.weekLabel(w) }))];
  const fWeek = h('select', {}, options(periods, { selected: cur?.semester ? 'HK' + cur.semester : '' }));
  const fRole = h('select', {}, options(ROLES));
  const fCampus = h('select', {}, options(b.campuses, { value: 'campus_id', label: 'name', empty: 'Toàn trường' }));
  const fShow = h('select', {}, options([{ value: '', label: 'Tất cả' }, { value: 'on', label: 'Đã làm việc' }, { value: 'off', label: 'Chưa làm việc' }, { value: 'star', label: 'Đủ điều kiện từ 2 sao' }]));
  const fName = h('input', { type: 'search', placeholder: 'Tên hoặc lớp, ví dụ: 6A1' });
  const body = h('div');
  el.append(h('div', { class: 'filters' }, field('Kỳ', fWeek), field('Đối tượng', fRole), field('Khu', fCampus), field('Xem', fShow), field('Tìm', fName)), body);
  let rows = [], seq = 0, users = null;

  fWeek.addEventListener('change', load);
  fRole.addEventListener('change', load);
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

  /** Các tuần thuộc kỳ đang chọn. */
  function periodWeeks() {
    const v = fWeek.value;
    if (!v) return b.weeks;
    if (v.startsWith('HK')) return b.weeks.filter(w => String(w.semester) === v.slice(2));
    return b.weeks.filter(w => w.week_id === v);
  }
  const roleLabel = () => ROLES.find(r => r.value === fRole.value).label;
  const isWeek = () => !!fWeek.value && !fWeek.value.startsWith('HK');

  async function load() {
    const my = ++seq;
    loading(body);
    try {
      const ws = periodWeeks();
      const ids = new Set(ws.map(w => w.week_id));
      const from = ws.length ? ws.map(w => w.start_date).sort()[0] : '';
      const to = ws.length ? ws.map(w => w.end_date).sort().pop() : '';
      const [us, incs, duties] = await Promise.all([
        users || app.call('admin.users'),
        allIncidents(isWeek() ? fWeek.value : ''),
        app.call('duty.list', fWeek.value ? { from, to } : {})
      ]);
      if (my !== seq) return; // đã chọn kỳ khác trong lúc chờ
      users = us;
      const weekOf = d => (b.weeks.find(w => d >= w.start_date && d <= w.end_date) || {}).week_id || '';
      const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
      const acc = new Map(us.filter(u => u.role === fRole.value).map(u => [u.user_id,
        { user: u, name: u.full_name, campuses: campusesOf(u), incs: [], duties: [], sent: 0, ok: 0, bad: 0, wait: 0, assigned: 0, done: 0, miss: 0, last: '', okWeek: {}, weeks: new Set() }]));
      incs.forEach(i => {
        const r = acc.get(i.submitted_by);
        if (!r || !SENT.includes(i.status)) return;
        if (fWeek.value && !ids.has(i.week_id)) return;
        r.incs.push(i); r.sent++; if (i.week_id) r.weeks.add(i.week_id);
        if (i.status === 'DA_DUYET') { r.ok++; r.okWeek[i.week_id] = (r.okWeek[i.week_id] || 0) + 1; }
        else if (i.status === 'BAC_BO') r.bad++; else if (i.status !== 'DA_GOP') r.wait++;
        const at = String(i.submitted_at || i.created_at || '');
        if (at > r.last) r.last = at;
      });
      duties.forEach(d => {
        const r = acc.get(d.user_id); if (!r) return;
        r.duties.push(d); r.assigned++;
        if (d.status === 'HOAN_THANH') { r.done++; r.weeks.add(weekOf(d.duty_date)); }
        else if (d.duty_date < today) { r.miss++; d.missed = true; } // đã qua ngày mà chưa hoàn thành = bỏ trực
      });
      acc.forEach(score);
      // Tài khoản đã khóa chỉ hiện khi trong kỳ có hoạt động
      rows = [...acc.values()].filter(r => r.user.status === 'ACTIVE' || worked(r))
        .sort((x, y) => y.points - x.points || y.done - x.done || x.name.localeCompare(y.name, 'vi'));
      draw();
    } catch (e) { if (my === seq) errorBox(body, e, load); }
  }

  /** Tính điểm hoạt động, tỉ lệ ghi chính xác và sao gợi ý của một người. */
  function score(r) {
    r.weeks.delete('');
    r.okPts = Object.values(r.okWeek).reduce((s, n) => s + Math.min(n * PTS.ok, PTS.okCapWeek), 0);
    r.points = r.done * PTS.duty + r.miss * PTS.miss + r.okPts + r.bad * PTS.bad;
    r.acc = r.ok + r.bad ? Math.round(r.ok * 100 / (r.ok + r.bad)) : null;
    const L = LEVELS.find(l => r.points >= l.pts && r.weeks.size >= l.weeks && (r.acc ?? 100) >= l.acc && r.miss <= l.miss);
    r.star = L ? L.star : 1;
    r.next = nextGoal(r);
  }

  /** Còn thiếu gì để lên sao tiếp theo. */
  function nextGoal(r) {
    const l = [...LEVELS].reverse().find(x => x.star === r.star + 1);
    if (!l) return r.star >= 4 ? 'Chờ thầy xét 5 sao cuối năm' : '';
    const need = [];
    if (r.points < l.pts) need.push(`thêm ${l.pts - r.points} điểm`);
    if (r.weeks.size < l.weeks) need.push(`thêm ${l.weeks - r.weeks.size} tuần làm việc`);
    if ((r.acc ?? 100) < l.acc) need.push(`ghi chính xác từ ${l.acc}%`);
    if (r.miss > l.miss) need.push(l.miss ? `bỏ trực không quá ${l.miss} lần` : 'không bỏ trực buổi nào');
    return `${l.star} sao: ` + need.join(', ');
  }

  const worked = r => r.sent > 0 || r.done > 0;
  const stars = n => '⭐'.repeat(n);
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
    const q = plain(fName.value.trim()), s = fShow.value;
    return inCampus().filter(r => (!s || (s === 'star' ? r.star >= 2 : (s === 'on') === worked(r))) && (!q || plain(r.name).includes(q)));
  }

  function draw() {
    const list = visible(), all = inCampus(), n = all.filter(worked).length;
    const stat = (v, l, c) => h('div', { class: 'stat ' + c }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));
    const up = all.filter(r => r.star >= 2).length;
    body.replaceChildren(
      h('div', { class: 'grid k4', style: 'margin-bottom:12px' }, stat(`${n}/${all.length}`, roleLabel() + ' đã làm việc', 'green'), stat(all.length - n, 'Chưa làm việc', 'red'),
        stat(all.reduce((s, r) => s + r.done, 0), 'Buổi trực hoàn thành', ''), stat(up, 'Đủ điều kiện từ 2 sao', 'green')),
      h('div', { class: 'card', style: 'margin-bottom:10px;padding:10px 12px' },
        h('div', { class: 'small' }, h('b', {}, 'Cách tính điểm: '), `trực hoàn thành +${PTS.duty}; bỏ trực ${PTS.miss}; bản ghi được duyệt +${PTS.ok} (tối đa +${PTS.okCapWeek} mỗi tuần); bản ghi bị bác bỏ ${PTS.bad}.`),
        h('div', { class: 'small' }, h('b', {}, 'Mốc sao gợi ý: '), '2 sao: từ 100 điểm, 4 tuần làm việc, ghi chính xác từ 80% · 3 sao: từ 250 điểm, 8 tuần, chính xác từ 90%, bỏ trực tối đa 1 lần · 4 sao: từ 400 điểm, chính xác từ 90%, không bỏ trực · 5 sao: thầy xét cuối năm.'),
        h('div', { class: 'small muted' }, isWeek() ? 'Đang xem một tuần: sao gợi ý chỉ có ý nghĩa khi xem theo học kỳ.' : 'Đây là gợi ý; thầy duyệt mới lên sao.')),
      h('div', { class: 'actions', style: 'margin-bottom:10px' }, h('span', { class: 'small muted' }, 'Bấm vào một dòng để xem chi tiết. "Đã làm việc" = có gửi bản ghi hoặc hoàn thành buổi trực.'),
        h('button', { class: 'btn sm', onclick: csv }, '⬇ Tải danh sách (CSV)')),
      table([{ label: roleLabel(), key: 'name' }, { label: 'Khu', render: r => campusText(r) },
        { label: 'Điểm', render: r => h('b', {}, String(r.points)), num: true }, { label: 'Sao gợi ý', render: r => stars(r.star) },
        { label: 'Tuần làm việc', render: r => String(r.weeks.size), num: true },
        { label: 'Trực', render: r => r.assigned ? `${r.done}/${r.assigned}` + (r.miss ? ` (bỏ ${r.miss})` : '') : '—', num: true },
        { label: 'Đã gửi', key: 'sent', num: true }, { label: 'Đã duyệt', key: 'ok', num: true }, { label: 'Bác bỏ', key: 'bad', num: true },
        { label: 'Chính xác', render: r => r.acc == null ? '—' : r.acc + '%', num: true },
        { label: 'Để lên sao tiếp', render: r => h('span', { class: 'small' }, r.next) },
        { label: 'Đăng nhập gần nhất', render: r => fmtDateTime(r.user.last_login_at) || 'Chưa đăng nhập' },
        { label: '', render: r => worked(r) ? '' : h('span', { class: 'badge red' }, 'Chưa làm việc') }], list, { empty: 'Không có ai phù hợp.', onRow: detail }));
  }

  function detail(r) {
    modal({ title: r.name, wide: true, body: h('div', {},
      h('div', { class: 'small muted', style: 'margin-bottom:8px' }, fWeek.selectedOptions[0].textContent),
      h('p', {}, h('b', {}, `${r.points} điểm · ${stars(r.star)}`), ` = trực ${r.done}×${PTS.duty}` + (r.miss ? ` − bỏ trực ${r.miss}×${-PTS.miss}` : '') + ` + được duyệt ${r.okPts}` + (r.bad ? ` − bác bỏ ${r.bad}×${-PTS.bad}` : '')
        + (r.ok * PTS.ok > r.okPts ? ` (được duyệt ${r.ok} bản, tính tối đa +${PTS.okCapWeek} mỗi tuần)` : '') + '.'),
      r.next ? h('p', { class: 'small muted' }, 'Để lên sao tiếp: ' + r.next) : '',
      h('h3', {}, `Bản ghi đã gửi (${r.sent})`),
      table([{ label: 'Lúc gửi', render: i => fmtDateTime(i.submitted_at || i.created_at) }, { label: 'Lớp', key: 'class_name' }, { label: 'Nội dung', key: 'type_name' }, { label: 'Học sinh', render: i => i.student_name || '—' },
        { label: 'Điểm', render: i => i.approved_points !== '' && i.approved_points != null ? signed(i.approved_points) : '—', num: true }, { label: 'Trạng thái', render: i => badge(i.status) },
        { label: 'Lý do xử lý', render: i => i.review_reason || '' },
        { label: 'Ảnh', render: i => i.evidence.length ? h('button', { class: 'btn sm', onclick: () => viewEvidence(app, i) }, `Xem ${i.evidence.length}`) : '—' }], r.incs, { empty: 'Chưa gửi bản ghi nào.' }),
      h('h3', {}, `Buổi trực (hoàn thành ${r.done}/${r.assigned}` + (r.miss ? `, bỏ ${r.miss}` : '') + ')'),
      table([{ label: 'Ngày', render: d => fmtDate(d.duty_date) }, { label: 'Nhiệm vụ', key: 'task_name' }, { label: 'Cơ sở', render: d => app.campusName(d.campus_id) },
        { label: 'Trạng thái', render: d => d.missed ? h('span', { class: 'badge red' }, 'Bỏ trực') : badge(d.status) }], r.duties, { empty: 'Không được phân công trực.' })),
      actions: [{ label: 'Đóng' }] });
  }

  function csv() {
    // Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức → thêm dấu nháy
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const out = [[roleLabel(), 'Khu', 'Điểm', 'Sao gợi ý', 'Tuần làm việc', 'Trực hoàn thành', 'Trực được phân công', 'Bỏ trực', 'Đã gửi', 'Đã duyệt', 'Bác bỏ', 'Đang chờ', 'Chính xác (%)', 'Để lên sao tiếp', 'Gửi gần nhất', 'Đăng nhập gần nhất']]
      .concat(visible().map(r => [r.name, campusText(r), r.points, r.star, r.weeks.size, r.done, r.assigned, r.miss, r.sent, r.ok, r.bad, r.wait, r.acc ?? '', r.next, fmtDateTime(r.last), fmtDateTime(r.user.last_login_at)]));
    download(new Blob([String.fromCharCode(0xFEFF) + out.map(x => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      `DIEM_${fRole.value === 'RED_STAR' ? 'SAO_DO' : 'BCH_LIEN_DOI'}_${fWeek.value || 'CA_NAM'}.csv`);
  }

  await load();
}
