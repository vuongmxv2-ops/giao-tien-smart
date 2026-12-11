import { h, options, field, loading, errorBox, table, badge, fmtDateTime, fmtDate, signed, modal, download, toast, confirmBox } from '../ui.js';
import { viewEvidence } from './record.js';

const PAGE = 500;       // máy chủ trả tối đa 500 bản ghi một lần
const SENT = ['CHO_DUYET', 'YEU_CAU_BO_SUNG', 'DA_DUYET', 'BAC_BO', 'DA_GOP']; // không tính nháp và bản tự hủy
const ROLES = [{ value: 'RED_STAR', label: 'Sao đỏ' }, { value: 'YOUTH_COMMAND', label: 'BCH Liên đội' }];
export const stars = n => '⭐'.repeat(Math.max(1, n || 1));

/** Mô tả mốc sao từ quy tắc máy chủ gửi về. */
export function levelText(rules) {
  const L = [...rules.levels].sort((a, b) => a.star - b.star).map(l => `${l.star} sao: từ ${l.pts} điểm` + (l.weeks ? `, ${l.weeks} tuần làm việc` : '') +
    `, ghi chính xác từ ${l.acc}%` + (l.miss == null ? '' : l.miss ? `, bỏ trực tối đa ${l.miss} lần` : ', không bỏ trực'));
  return L.join(' · ') + ' · 5 sao: thầy xét cuối năm.';
}
export function pointText(rules) {
  const p = rules.pts;
  return `trực hoàn thành +${p.duty}; bỏ trực ${p.miss}; bản ghi được duyệt +${p.ok} (tối đa +${p.okCapWeek} mỗi tuần); bản ghi bị bác bỏ ${p.bad}; thầy cộng/trừ thêm (mỗi tuần trong khoảng −${p.bonusCapWeek}…+${p.bonusCapWeek}).`;
}

/** TAB 13 – HOẠT ĐỘNG SAO ĐỎ / BCH LIÊN ĐỘI: ghi nhận, trực, điểm hoạt động, sao gợi ý, duyệt sao, cộng/trừ điểm. */
export async function render(el, app) {
  const b = app.boot;
  const cur = b.current_week;
  const sems = [...new Set(b.weeks.map(w => String(w.semester || '')).filter(Boolean))].sort();
  const periods = [...sems.map(s => ({ value: 'HK' + s, label: 'Học kỳ ' + s })), { value: 'NAM', label: 'Cả năm học' }, ...b.weeks.map(w => ({ value: w.week_id, label: app.weekLabel(w) }))];
  const fWeek = h('select', {}, options(periods, { selected: cur?.semester ? 'HK' + cur.semester : 'NAM' }));
  const fRole = h('select', {}, options(ROLES));
  const fCampus = h('select', {}, options(b.campuses, { value: 'campus_id', label: 'name', empty: 'Toàn trường' }));
  const fShow = h('select', {}, options([{ value: '', label: 'Tất cả' }, { value: 'on', label: 'Đã làm việc' }, { value: 'off', label: 'Chưa làm việc' },
    { value: 'up', label: 'Đề xuất lên sao (gợi ý cao hơn sao đã duyệt)' }]));
  const fName = h('input', { type: 'search', placeholder: 'Tên hoặc lớp, ví dụ: 6A1' });
  const body = h('div');
  el.append(h('div', { class: 'filters' }, field('Kỳ', fWeek), field('Đối tượng', fRole), field('Khu', fCampus), field('Xem', fShow), field('Tìm', fName)), body);
  let rows = [], rules = null, seq = 0, users = null;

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
    if (v === 'NAM') return b.weeks;
    if (v.startsWith('HK')) return b.weeks.filter(w => String(w.semester) === v.slice(2));
    return b.weeks.filter(w => w.week_id === v);
  }
  const roleLabel = () => ROLES.find(r => r.value === fRole.value).label;
  const isWeek = () => fWeek.value !== 'NAM' && !fWeek.value.startsWith('HK');
  const approvedStar = r => r.approved ? r.approved.star : 1;

  async function load() {
    const my = ++seq;
    loading(body);
    try {
      const ws = periodWeeks();
      const ids = new Set(ws.map(w => w.week_id));
      const from = ws.length ? ws.map(w => w.start_date).sort()[0] : '';
      const to = ws.length ? ws.map(w => w.end_date).sort().pop() : '';
      // Tuần hiện tại đã nằm trong danh sách tải về (cả kỳ hoặc đúng tuần đó) thì không tải lại
      const curIn = cur && (!isWeek() || fWeek.value === cur.week_id) && ids.has(cur.week_id);
      const cFrom = [from, cur?.start_date].filter(Boolean).sort()[0] || '', cTo = [to, cur?.end_date].filter(Boolean).sort().pop() || '';
      const [us, sum, incs, duties, curIncs, cleans] = await Promise.all([
        users || app.call('admin.users'),
        app.call('star.summary', { role: fRole.value, period: fWeek.value }),
        allIncidents(isWeek() ? fWeek.value : ''),
        app.call('duty.list', from ? { from, to } : {}),
        cur && !curIn ? allIncidents(cur.week_id) : null,
        app.call('check.list', { item_code: 'KHONG_LOI', from: cFrom, to: cTo }).catch(() => [])
      ]);
      if (my !== seq) return; // đã chọn kỳ khác trong lúc chờ
      users = us; rules = sum.rules;
      const byId = new Map(us.map(u => [u.user_id, u]));
      const today = b.today || new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
      const acc = new Map(sum.rows.map(s => [s.user_id, { ...s, user: byId.get(s.user_id) || { status: 'ACTIVE' }, name: s.full_name, campuses: campusesOf(byId.get(s.user_id) || {}), incs: [], duties: [], last: '' }]));
      acc.forEach(r => { r.cw = 0; r.cwLast = ''; r.cleans = []; r.cleanCur = 0; r.cleanBadCur = 0; });
      // Báo "tuần n lớp không có lỗi": nghi báo sai khi cùng lớp, cùng tuần lại có bản ghi vi phạm (bản cũ theo buổi: cùng ngày, cùng buổi)
      const vio = new Set();
      [...incs, ...(curIncs || [])].forEach(i => {
        if (!SENT.includes(i.status) || i.status === 'BAC_BO' || app.typeById(i.type_id)?.kind === 'CONG') return;
        vio.add(i.class_id_at_time + '|' + i.occurred_date + '|' + sesOf(i.occurred_at));
        vio.add(i.class_id_at_time + '|W|' + i.week_id);
      });
      cleans.filter(c => c.result === 'DAT').forEach(c => {
        const r = acc.get(c.checked_by); if (!r) return;
        const x = { ...c, bad: vio.has(c.session === 'TUAN' ? c.class_id + '|W|' + c.note : c.class_id + '|' + c.check_date + '|' + c.session) };
        if (cur && c.check_date >= cur.start_date && c.check_date <= cur.end_date) {
          r.cleanCur++; if (x.bad) r.cleanBadCur++;
          if (String(c.checked_at) > r.cwLast) r.cwLast = String(c.checked_at);
        }
        if (c.check_date >= from && c.check_date <= to) r.cleans.push(x);
      });
      const sk = c => c.check_date + (c.session === 'CHIEU' ? '2' : '1');   // mới nhất trước: chiều sau sáng
      acc.forEach(r => r.cleans.sort((p, q) => sk(q).localeCompare(sk(p))));
      (curIncs || incs).forEach(i => {   // bản ghi tuần hiện tại → khối "Nhập dữ liệu tuần này"
        const r = acc.get(i.submitted_by);
        if (!r || !cur || i.week_id !== cur.week_id || !SENT.includes(i.status)) return;
        r.cw++;
        const at = String(i.submitted_at || i.created_at || '');
        if (at > r.cwLast) r.cwLast = at;
      });
      incs.forEach(i => {
        const r = acc.get(i.submitted_by);
        if (!r || !SENT.includes(i.status) || !ids.has(i.week_id)) return;
        r.incs.push(i);
        const at = String(i.submitted_at || i.created_at || '');
        if (at > r.last) r.last = at;
      });
      duties.forEach(d => {
        const r = acc.get(d.user_id); if (!r) return;
        r.duties.push({ ...d, missed: d.status !== 'HOAN_THANH' && d.duty_date < today });
      });
      // Tài khoản đã khóa chỉ hiện khi trong kỳ có hoạt động
      rows = [...acc.values()].filter(r => r.user.status === 'ACTIVE' || worked(r))
        .sort((x, y) => y.points - x.points || y.done - x.done || x.name.localeCompare(y.name, 'vi'));
      draw();
    } catch (e) { if (my === seq) errorBox(body, e, load); }
  }

  const worked = r => r.sent > 0 || r.done > 0 || r.cleans?.length > 0;
  /** Buổi của một thời điểm (giờ Việt Nam): trước 12 giờ là SANG. */
  const sesOf = iso => { const d = new Date(iso); return isNaN(d) ? '' : new Date(d.getTime() + 7 * 36e5).getUTCHours() < 12 ? 'SANG' : 'CHIEU'; };
  const sesText = s => s === 'SANG' ? 'sáng' : 'chiều';
  const canUp = r => r.star > approvedStar(r);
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
    return inCampus().filter(r => (!s || (s === 'up' ? canUp(r) : (s === 'on') === worked(r))) && (!q || plain(r.name).includes(q)));
  }

  function draw() {
    const list = visible(), all = inCampus(), n = all.filter(worked).length;
    const stat = (v, l, c) => h('div', { class: 'stat ' + c }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));
    body.replaceChildren(
      weekBox(),
      h('div', { class: 'grid k4', style: 'margin-bottom:12px' }, stat(`${n}/${all.length}`, roleLabel() + ' đã làm việc', 'green'), stat(all.length - n, 'Chưa làm việc', 'red'),
        stat(all.reduce((s, r) => s + r.done, 0), 'Buổi trực hoàn thành', ''), stat(all.filter(canUp).length, 'Đề xuất lên sao', 'green')),
      h('div', { class: 'card', style: 'margin-bottom:10px;padding:10px 12px' },
        h('div', { class: 'small' }, h('b', {}, 'Cách tính điểm: '), pointText(rules)),
        h('div', { class: 'small' }, h('b', {}, 'Mốc sao gợi ý: '), levelText(rules)),
        h('div', { class: 'small muted' }, isWeek() ? 'Đang xem một tuần: sao gợi ý chỉ có ý nghĩa khi xem theo học kỳ.' : 'Sao gợi ý là đề xuất; bấm vào tên một em để duyệt sao hoặc cộng/trừ điểm.')),
      h('div', { class: 'actions', style: 'margin-bottom:10px' }, h('span', { class: 'small muted' }, 'Bấm vào một dòng để xem chi tiết, duyệt sao, cộng/trừ điểm. "Đã làm việc" = có gửi bản ghi hoặc hoàn thành buổi trực.'),
        h('button', { class: 'btn sm', onclick: csv }, '⬇ Tải danh sách (CSV)')),
      table([{ label: roleLabel(), key: 'name' }, { label: 'Khu', render: r => campusText(r) },
        { label: 'Điểm', render: r => h('b', {}, String(r.points)), num: true },
        { label: 'Sao đã duyệt', render: r => r.approved ? stars(r.approved.star) : h('span', { class: 'muted' }, '⭐ (chưa duyệt)') },
        { label: 'Sao gợi ý', render: r => canUp(r) ? h('span', { class: 'badge green' }, stars(r.star) + ' ⬆') : stars(r.star) },
        { label: 'Tuần làm việc', render: r => String(r.weeks_count), num: true },
        { label: 'Trực', render: r => r.assigned ? `${r.done}/${r.assigned}` + (r.miss ? ` (bỏ ${r.miss})` : '') : '—', num: true },
        { label: 'Đã gửi', key: 'sent', num: true }, { label: 'Đã duyệt', key: 'ok', num: true }, { label: 'Bác bỏ', key: 'bad', num: true },
        { label: 'Chính xác', render: r => r.acc == null ? '—' : r.acc + '%', num: true },
        { label: 'Cộng/trừ', render: r => r.bonus ? signed(r.bonus) : '—', num: true },
        { label: 'Để lên sao tiếp', render: r => h('span', { class: 'small' }, r.next) },
        { label: 'Đăng nhập gần nhất', render: r => fmtDateTime(r.user.last_login_at) || 'Chưa đăng nhập' },
        { label: '', render: r => worked(r) ? '' : h('span', { class: 'badge red' }, 'Chưa làm việc') }], list, { empty: 'Không có ai phù hợp.', onRow: detail }));
  }

  /** Khối "Nhập dữ liệu tuần này": luôn theo tuần hiện tại (không phụ thuộc ô Kỳ), theo ô Khu và Đối tượng. */
  function weekBox() {
    if (!cur) return '';
    const all = inCampus().filter(r => r.user.status === 'ACTIVE');
    const yes = all.filter(r => r.cw > 0 || r.cleanCur > 0).sort((x, y) => (y.cw + y.cleanCur) - (x.cw + x.cleanCur) || x.name.localeCompare(y.name, 'vi'));
    const no = all.filter(r => !r.cw && !r.cleanCur).sort((x, y) => x.name.localeCompare(y.name, 'vi'));
    const item = (r, right) => h('li', { style: 'display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid #eef2f7;cursor:pointer', onclick: () => detail(r) },
      h('span', {}, r.name), h('span', { class: 'small muted', style: 'text-align:right' }, right));
    const col = (title, cls, list, right, extra) => h('div', { class: 'card', style: 'padding:10px 12px' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px' },
        h('b', {}, title, ' ', h('span', { class: 'badge ' + cls }, String(list.length))), extra || ''),
      list.length ? h('ul', { style: 'list-style:none;margin:0;padding:0;max-height:320px;overflow:auto' }, list.map(r => item(r, right(r))))
        : h('div', { class: 'small muted' }, 'Không có ai.'));
    const copy = h('button', { class: 'btn sm', onclick: async () => {
      const txt = `${roleLabel()} chưa nhập dữ liệu ${app.weekLabel(cur)}` + (fCampus.value ? ` – ${app.campusName(fCampus.value)}` : '') + ':\n' + no.map((r, i) => `${i + 1}. ${r.name}`).join('\n');
      try { await navigator.clipboard.writeText(txt); toast('✔ Đã chép danh sách, dán vào Zalo để nhắc các em', 'ok'); } catch (e) { toast('Không chép được: ' + e.message, 'err'); }
    } }, '📋 Chép để nhắc');
    return h('div', { style: 'margin-bottom:12px' },
      h('h3', { style: 'margin:0 0 8px' }, `📝 Nhập dữ liệu ${app.weekLabel(cur)}`),
      h('div', { class: 'grid c2' },
        col('✅ Đã nhập dữ liệu', 'green', yes, r => h('span', {}, [r.cw ? `${r.cw} bản ghi` : '', r.cleanCur ? `${r.cleanCur} lần báo không lỗi` : ''].filter(Boolean).join(' · ')
          + ` · gần nhất ${fmtDateTime(r.cwLast)}`, r.cleanBadCur ? h('span', { class: 'badge red', style: 'margin-left:4px' }, `⚠ ${r.cleanBadCur} báo sai?`) : '')),
        col('⏳ Chưa nhập dữ liệu', 'red', no, r => 'Đăng nhập: ' + (fmtDateTime(r.user.last_login_at) || 'chưa'), no.length ? copy : '')),
      h('div', { class: 'small muted', style: 'margin-top:4px' }, '"Đã nhập dữ liệu" = trong tuần này có gửi bản ghi vi phạm/tuyên dương (không tính bản nháp, bản tự hủy) hoặc báo "lớp không có lỗi". "Báo sai?" = báo "tuần này lớp không có lỗi" nhưng trong tuần lớp đó lại có bản ghi vi phạm. Bấm vào tên để xem chi tiết.'));
  }

  function breakdown(r) {
    const p = rules.pts;
    return ` = trực ${r.done}×${p.duty}` + (r.miss ? ` − bỏ trực ${r.miss}×${-p.miss}` : '') + ` + được duyệt ${r.okPts}` + (r.bad ? ` − bác bỏ ${r.bad}×${-p.bad}` : '')
      + (r.bonus ? ` ${r.bonus > 0 ? '+' : '−'} thầy cộng/trừ ${Math.abs(r.bonus)}` : '')
      + (r.ok * p.ok > r.okPts ? ` (được duyệt ${r.ok} bản, tính tối đa +${p.okCapWeek} mỗi tuần)` : '') + '.';
  }
  const weekNo = id => b.weeks.find(w => w.week_id === id)?.week_no ?? id;

  function detail(r) {
    const done = () => { load(); };
    const m = modal({ title: r.name, wide: true, body: h('div', {},
      h('div', { class: 'small muted', style: 'margin-bottom:8px' }, fWeek.selectedOptions[0].textContent),
      h('p', {}, h('b', {}, `${r.points} điểm · gợi ý ${stars(r.star)}`), breakdown(r)),
      r.next ? h('p', { class: 'small muted' }, 'Để lên sao tiếp: ' + r.next) : '',
      h('div', { class: 'notice' + (canUp(r) ? ' green' : '') },
        h('b', {}, 'Sao đã duyệt: '), r.approved ? `${stars(r.approved.star)} (${r.approved.star} sao) – ${fmtDate(r.approved.at)}${r.approved.by ? ', ' + r.approved.by : ''}${r.approved.note ? ' – ' + r.approved.note : ''}` : 'chưa duyệt (đang là 1 sao)',
        canUp(r) ? h('div', {}, `Đủ điều kiện gợi ý ${r.star} sao.`) : '', ' ',
        h('div', { class: 'actions', style: 'margin-top:6px' },
          h('button', { class: 'btn sm primary', onclick: () => approveDlg(r, done) }, '⭐ Duyệt sao'),
          h('button', { class: 'btn sm', onclick: () => bonusDlg(r, done) }, '± Cộng/trừ điểm'))),
      h('h3', {}, `Thầy cộng/trừ điểm (${r.bonuses.length})`),
      table([{ label: 'Tuần', render: x => 'Tuần ' + weekNo(x.week_id) }, { label: 'Điểm', render: x => signed(x.points), num: true }, { label: 'Lý do', key: 'reason' },
        { label: 'Người ghi', key: 'by' }, { label: 'Lúc', render: x => fmtDateTime(x.created_at) },
        { label: '', render: x => h('button', { class: 'btn sm ghost', onclick: e => { e.stopPropagation(); removeBonus(x, done); } }, 'Xóa') }], r.bonuses, { empty: 'Chưa cộng/trừ điểm thủ công.' }),
      h('h3', {}, `Bản ghi đã gửi (${r.sent})`),
      table([{ label: 'Lúc gửi', render: i => fmtDateTime(i.submitted_at || i.created_at) }, { label: 'Lớp', key: 'class_name' }, { label: 'Nội dung', key: 'type_name' }, { label: 'Học sinh', render: i => i.student_name || '—' },
        { label: 'Điểm', render: i => i.approved_points !== '' && i.approved_points != null ? signed(i.approved_points) : '—', num: true }, { label: 'Trạng thái', render: i => badge(i.status) },
        { label: 'Lý do xử lý', render: i => i.review_reason || '' },
        { label: 'Ảnh', render: i => i.evidence.length ? h('button', { class: 'btn sm', onclick: () => viewEvidence(app, i) }, `Xem ${i.evidence.length}`) : '—' }], r.incs, { empty: 'Chưa gửi bản ghi nào.' }),
      h('h3', {}, `Báo lớp không có lỗi (${r.cleans.length})`),
      table([{ label: 'Tuần / buổi', render: c => c.session === 'TUAN' ? 'Tuần ' + weekNo(c.note) : `${sesText(c.session)} ${fmtDate(c.check_date)}` }, { label: 'Lớp', render: c => app.classById(c.class_id)?.name || '' },
        { label: 'Lúc báo', render: c => fmtDateTime(c.checked_at) },
        { label: '', render: c => c.bad ? h('span', { class: 'badge red' }, c.session === 'TUAN' ? '⚠ Trong tuần lớp có bản ghi vi phạm' : '⚠ Cùng buổi có bản ghi vi phạm') : '' }], r.cleans, { empty: 'Chưa báo lần nào.' }),
      h('h3', {}, `Buổi trực (hoàn thành ${r.done}/${r.assigned}` + (r.miss ? `, bỏ ${r.miss}` : '') + ')'),
      table([{ label: 'Ngày', render: d => fmtDate(d.duty_date) }, { label: 'Nhiệm vụ', key: 'task_name' }, { label: 'Cơ sở', render: d => app.campusName(d.campus_id) },
        { label: 'Trạng thái', render: d => d.missed ? h('span', { class: 'badge red' }, 'Bỏ trực') : badge(d.status) }], r.duties, { empty: 'Không được phân công trực.' })),
      actions: [{ label: 'Đóng' }] });
    return m;
  }

  function closeAll() { document.querySelectorAll('.modal-bg').forEach(x => x.remove()); }

  function approveDlg(r, done) {
    const sel = h('select', {}, options([1, 2, 3, 4, 5].map(n => ({ value: n, label: `${stars(n)} ${n} sao` })), { selected: Math.max(r.star, approvedStar(r)) }));
    const note = h('input', { type: 'text', placeholder: 'Ví dụ: Tuyên dương dưới cờ tuần 15' });
    modal({ title: 'Duyệt sao – ' + r.name, body: h('div', {},
      h('p', { class: 'small' }, `Điểm ${fWeek.selectedOptions[0].textContent}: ${r.points} · gợi ý ${r.star} sao · đang là ${approvedStar(r)} sao.`),
      field('Sao chính thức', sel), field('Ghi chú', note)),
      actions: [{ label: 'Hủy' }, { label: 'Duyệt', kind: 'primary', onClick: async () => {
        await app.call('star.approve', { user_id: r.user_id, star: +sel.value, note: note.value, period: fWeek.value, points: r.points });
        toast(`✔ ${r.name}: ${sel.value} sao`, 'ok'); closeAll(); done();
      } }] });
  }

  function bonusDlg(r, done) {
    const cap = rules.pts.bonusCapWeek;
    const wk = h('select', {}, options(b.weeks, { value: 'week_id', label: w => app.weekLabel(w), selected: cur?.week_id }));
    const pts = h('input', { type: 'number', min: -cap, max: cap, step: 1, value: 2 });
    const why = h('input', { type: 'text', placeholder: 'Ví dụ: Trực đúng giờ cả tuần, nhắc bạn lễ phép' });
    modal({ title: 'Cộng/trừ điểm – ' + r.name, body: h('div', {},
      field('Tuần', wk), field(`Điểm (từ −${cap} đến +${cap}; số âm là trừ)`, pts), field('Lý do (em sẽ thấy lý do này)', why)),
      actions: [{ label: 'Hủy' }, { label: 'Lưu', kind: 'primary', onClick: async () => {
        await app.call('star.bonus', { user_id: r.user_id, week_id: wk.value, points: +pts.value, reason: why.value });
        toast('✔ Đã ghi điểm', 'ok'); closeAll(); done();
      } }] });
  }

  async function removeBonus(x, done) {
    if (!await confirmBox('Xóa điểm cộng/trừ', `Xóa ${signed(x.points)} điểm tuần ${weekNo(x.week_id)} (${x.reason})?`, 'Xóa', 'danger')) return;
    try { await app.call('star.bonusRemove', { bonus_id: x.bonus_id }); toast('✔ Đã xóa', 'ok'); closeAll(); done(); }
    catch (e) { toast(e.message, 'err'); }
  }

  function csv() {
    // Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức → thêm dấu nháy
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const out = [[roleLabel(), 'Khu', 'Điểm', 'Sao đã duyệt', 'Sao gợi ý', 'Tuần làm việc', 'Trực hoàn thành', 'Trực được phân công', 'Bỏ trực', 'Đã gửi', 'Đã duyệt', 'Bác bỏ', 'Đang chờ', 'Chính xác (%)', 'Cộng/trừ', 'Để lên sao tiếp', 'Gửi gần nhất', 'Đăng nhập gần nhất']]
      .concat(visible().map(r => [r.name, campusText(r), r.points, approvedStar(r), r.star, r.weeks_count, r.done, r.assigned, r.miss, r.sent, r.ok, r.bad, r.wait, r.acc ?? '', r.bonus, r.next, fmtDateTime(r.last), fmtDateTime(r.user.last_login_at)]));
    download(new Blob([String.fromCharCode(0xFEFF) + out.map(x => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      `DIEM_${fRole.value === 'RED_STAR' ? 'SAO_DO' : 'BCH_LIEN_DOI'}_${fWeek.value}.csv`);
  }

  await load();
}
