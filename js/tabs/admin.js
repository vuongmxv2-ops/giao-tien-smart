import { h, esc, lib, options, field, toast, loading, errorBox, table, badge, fmtDate, fmtDateTime, askReason, modal, readSheetFile, mapColumns, devNote, confirmBox, fold, searchSelect } from '../ui.js';
import { tieLabel } from './scores.js';

const ROLES = [{ value: 'ADMIN', label: 'Tổng phụ trách Đội (ADMIN)' }, { value: 'SCHOOL_LEADER', label: 'Ban giám hiệu' }, { value: 'YOUTH_COMMAND', label: 'Ban chỉ huy Liên đội' },
  { value: 'RED_STAR', label: 'Sao đỏ' }, { value: 'HOMEROOM_TEACHER', label: 'Giáo viên chủ nhiệm' }];
const EXTRA_PERMS = [['incident.review', 'Duyệt minh chứng'], ['incident.adjustTime', 'Điều chỉnh ngày giờ ghi nhận'], ['duty.manage', 'Phân công lịch trực'], ['notify.manage', 'Gửi thông báo'],
  ['appeal.manage', 'Xử lý phản hồi'], ['export.create', 'Xuất báo cáo'], ['score.lock', 'Khóa/mở khóa tuần']];
const RULE_COLS = { code: ['Mã lỗi', 'code'], name: ['Nội dung lỗi', 'Nội dung', 'name'], kind: ['Loại', 'Cộng/Trừ', 'kind'], points: ['Điểm', 'points'], scope_type: ['Phạm vi', 'scope_type'],
  scope_value: ['Giá trị phạm vi', 'scope_value'], effective_from: ['Hiệu lực từ', 'effective_from'], effective_to: ['Hiệu lực đến', 'effective_to'], note: ['Ghi chú', 'note'] };
const USER_COLS = { email: ['Email', 'email'], full_name: ['Họ và tên', 'Họ tên', 'Sao đỏ', 'full_name'], role: ['Vai trò', 'role'], campus_code: ['Cơ sở', 'campus_code'],
  username: ['Tên đăng nhập', 'username'], password: ['Mật khẩu', 'password'], class_name: ['Lớp', 'class_name'] };

/** TAB 12 – QUẢN TRỊ – CÀI ĐẶT */
export async function render(el, app) {
  const b = app.boot;
  let S;
  try { S = await app.call('admin.settings'); } catch (e) { return errorBox(el, e); }
  const sec = (title, fn, open) => { const body = h('div'); const d = h('details', { class: 'acc', open }, h('summary', {}, title), body); d.addEventListener('toggle', () => { if (d.open && !body.dataset.done) { body.dataset.done = 1; fn(body); } }); if (open) { body.dataset.done = 1; fn(body); } el.append(d); };

  sec('🎯 Điểm đầu kỳ, xếp loại, xếp hạng', scoreSettings, !S.starting_points || !S.tie_rule);
  sec('📚 Danh mục lỗi', typesSection);
  sec('📜 Nội quy – điểm cộng, điểm trừ (có phiên bản)', rulesSection);
  sec('👤 Tài khoản & phân quyền', usersSection);
  sec('👥 Sao đỏ, BCH Liên đội, GVCN – họ tên & phân công', membersSection);
  if (app.user.role === 'ADMIN') sec('🔳 Quản lý mã QR đăng nhập', qrSection);
  sec('🏫 Cơ sở trường', campusSection);
  sec('📅 Năm học, học kỳ, tuần thi đua', yearSection);
  sec('⚙️ Cài đặt khác', otherSettings);
  sec('📁 Google Drive & cơ sở dữ liệu', driveSection);
  sec('💾 Sao lưu – Phục hồi', backupSection);
  sec('🧾 Nhật ký chỉnh sửa', auditSection);
  sec('🤖 Cấu hình AI', aiSection);

  async function saveSettings(values) {
    const reason = await askReason('Lưu thay đổi cấu hình', { label: 'Lý do thay đổi (ghi vào nhật ký)' });
    if (!reason) return false;
    S = await app.call('admin.saveSettings', { values, reason });
    await app.reloadBoot(); toast('Đã lưu cấu hình', 'ok'); return true;
  }

  function scoreSettings(body) {
    const sp = h('input', { type: 'number', step: '0.5', value: S.starting_points, placeholder: 'Ví dụ theo mẫu tuần 7: 100' });
    const th = h('input', { type: 'text', value: S.grade_thresholds });
    const tie = h('select', {}, options([{ value: 'COMPETITION', label: tieLabel('COMPETITION') }, { value: 'DENSE', label: tieLabel('DENSE') }, { value: 'FEWER_VIOLATIONS', label: tieLabel('FEWER_VIOLATIONS') }], { selected: S.tie_rule, empty: '— Chưa chọn —' }));
    const top = h('input', { type: 'number', value: S.commend_top_n, min: 1 });
    const days = h('input', { type: 'text', value: S.school_days });
    const byCampus = h('input', { type: 'number', value: S.rank_by_campus_from_week ?? '', min: 0 });
    body.append(
      !S.starting_points || !S.tie_rule ? h('div', { class: 'notice red' }, 'Bắt buộc cấu hình Điểm đầu kỳ và Quy tắc đồng hạng trước khi tính điểm. Hệ thống không tự đặt số điểm.') : '',
      field('Điểm đầu kỳ (mỗi tuần)', sp), field('Ngưỡng xếp loại (Nhãn:điểm tối thiểu; …; nhãn cuối không có điểm)', th, 'Mặc định lấy theo tệp mẫu tuần 7: A ≥ 100, B ≥ 95, C ≥ 80, còn lại D.'),
      field('Quy tắc xử lý đồng hạng', tie), field('Số lớp đề xuất tuyên dương', top), field('Ngày học trong tuần (5=T6, 1=T2…; theo thứ tự cột)', days),
      field('Xếp thứ chung tất cả các lớp trong từng khu từ tuần', byCampus, 'Từ tuần này trở đi không chia nhóm thi đua (lớp chọn/đại trà); các tuần trước giữ cách xếp cũ. Nhập 0 để luôn xếp theo nhóm. Xếp loại A, B, C, D vẫn tính để tham khảo.'),
      h('button', { class: 'btn primary', onclick: () => saveSettings({ starting_points: sp.value, grade_thresholds: th.value, tie_rule: tie.value, commend_top_n: top.value, school_days: days.value, rank_by_campus_from_week: byCampus.value }) }, 'Lưu'));
  }

  function typesSection(body) {
    // Chọn nhanh: ô tìm (không dấu cũng được) + lọc Trừ/Cộng/Chưa có điểm + lọc nhóm
    let q = '', kf = '';
    const search = h('input', { type: 'search', placeholder: '🔎 Tìm nhanh theo tên hoặc mã, ví dụ: so vin, giai nhat' });
    const groupSel = h('select');
    const seg = h('div', { class: 'seg' });
    const kinds = [['', 'Tất cả'], ['TRU', 'Trừ'], ['CONG', 'Cộng'], ['NONE', 'Chưa có điểm']];
    const segBtns = kinds.map(([k, l]) => { const bt = h('button', { type: 'button', onclick: () => { kf = k; drawList(); } }, l); bt.dataset.k = k; seg.append(bt); return bt; });
    const listBox = h('div');
    search.addEventListener('input', () => { q = search.value; drawList(); });
    groupSel.addEventListener('change', drawList);
    body.append(h('div', { class: 'type-tools' }, search, h('button', { class: 'btn sm primary', onclick: () => editType() }, '＋ Thêm loại lỗi')),
      h('div', { class: 'type-tools' }, seg, groupSel), listBox,
      h('div', { class: 'small muted' }, 'Bấm vào một dòng để sửa tên, đổi điểm cộng/trừ hoặc xóa. Đổi điểm tạo phiên bản quy định mới từ ngày hiệu lực; các bản ghi đã duyệt giữ nguyên điểm cũ.'));
    function drawList() {
      const types = app.boot.types;
      const groups = [...new Set(types.map(t => t.group_name).filter(Boolean))];
      const gv = groupSel.value;
      groupSel.replaceChildren(...options(groups.map(g => ({ value: g, label: g })), { empty: 'Tất cả nhóm', selected: gv }));
      segBtns.forEach(bt => bt.classList.toggle('on', bt.dataset.k === kf));
      const words = fold(q).trim().split(/\s+/).filter(Boolean);
      const rows = types.filter(t => (!kf || (kf === 'NONE' ? t.points == null : t.kind === kf)) && (!groupSel.value || t.group_name === groupSel.value)
        && words.every(w => fold(t.name + ' ' + t.code + ' ' + (t.group_name || '')).includes(w)));
      listBox.replaceChildren(h('div', { class: 'small muted', style: 'margin-bottom:4px' }, `${rows.length}/${types.length} loại`),
        table([{ label: 'Mã', key: 'code' }, { label: 'Tên', key: 'name' }, { label: 'Nhóm', key: 'group_name' },
          { label: 'Loại', render: t => t.kind === 'CONG' ? h('span', { class: 'badge green' }, 'Cộng') : h('span', { class: 'badge red' }, 'Trừ') },
          { label: 'Điểm hiện hành', render: t => t.points == null ? h('span', { class: 'neg' }, 'Chưa có') : signedPts(t.points), num: true },
          { label: '', render: t => h('button', { class: 'btn sm', onclick: e => { e.stopPropagation(); editType(t); } }, '✎ Sửa') }], rows, { onRow: editType, empty: 'Không tìm thấy loại nào.' }));
    }
    const signedPts = p => (p > 0 ? '+' : '') + p;
    function editType(t = {}) {
      const isNew = !t.type_id;
      const code = h('input', { type: 'text', value: t.code || '', disabled: !isNew, placeholder: 'Ví dụ: SO_VIN' }), name = h('input', { type: 'text', value: t.name || '' });
      const kind = h('select', {}, options([{ value: 'TRU', label: 'Trừ điểm (vi phạm)' }, { value: 'CONG', label: 'Cộng điểm (tuyên dương)' }], { selected: t.kind }));
      const group = h('input', { type: 'text', value: t.group_name || '', list: 'type-groups' });
      const groupList = h('datalist', { id: 'type-groups' }, [...new Set(app.boot.types.map(x => x.group_name).filter(Boolean))].map(g => h('option', { value: g })));
      const curPts = t.points == null ? '' : Math.abs(t.points);
      const pts = h('input', { type: 'number', step: '0.5', min: 0, value: curPts, placeholder: 'Để trống = người duyệt nhập điểm' });
      const from = h('input', { type: 'date', value: app.boot.today || new Date().toISOString().slice(0, 10) });
      const status = h('select', {}, options([{ value: 'ACTIVE', label: 'Đang dùng' }, { value: 'INACTIVE', label: 'Ngừng dùng (ẩn khỏi danh sách ghi nhận)' }]));
      const reason = h('input', { type: 'text', placeholder: 'Ví dụ: Áp dụng cho giai đoạn thi đua tháng 11' });
      const fromBox = field('Điểm mới áp dụng từ ngày', from, 'Bản ghi ghi nhận từ ngày này dùng điểm mới. Bản ghi đã duyệt trước đó giữ nguyên điểm.');
      const syncFrom = () => { fromBox.hidden = pts.value === '' || Number(pts.value) === Number(curPts); };
      pts.addEventListener('input', syncFrom); syncFrom();
      modal({ title: isNew ? 'Thêm loại lỗi / nội dung tuyên dương' : 'Sửa: ' + t.name, body: h('div', {},
        field('Mã', code), field('Tên', name), h('div', { class: 'grid c2' }, field('Loại', kind), field('Số điểm (không dấu; dấu theo loại)', pts)), fromBox,
        field('Nhóm', group, 'Ví dụ: Cá nhân – nhẹ, Tập thể – nhẹ, Cộng – nề nếp'), groupList, field('Trạng thái', status), field('Căn cứ / ghi chú đổi điểm', reason)),
        actions: [...(isNew ? [] : [{ label: '🗑 Xóa', kind: 'red', onClick: () => removeType(t) }]), { label: 'Hủy' }, { label: 'Lưu', kind: 'primary', onClick: async () => {
          if (!name.value.trim()) { toast('Nhập tên.', 'err'); return false; }
          if (pts.value !== '' && (isNaN(Number(pts.value)) || Number(pts.value) < 0)) { toast('Số điểm phải là số không âm.', 'err'); return false; }
          const saved = await app.call('type.save', { type_id: t.type_id, code: code.value, name: name.value.trim(), kind: kind.value, group_name: group.value.trim(),
            sort_order: t.sort_order, status: status.value });
          // Điểm lưu không dấu, dấu theo loại → đổi Trừ/Cộng không cần phiên bản điểm mới
          if (pts.value !== '' && (isNew || Number(pts.value) !== Number(curPts))) {
            await app.call('rule.save', { type_id: saved.type_id || t.type_id, points: Number(pts.value), scope_type: 'ALL', scope_value: '', effective_from: from.value, note: reason.value || 'Sửa trong Danh mục lỗi' });
          }
          await app.reloadBoot(); drawList();
          toast(status.value === 'INACTIVE' ? 'Đã ngừng dùng loại này' : 'Đã lưu', 'ok');
        } }] });
    }
    /** Xóa khỏi danh mục = chuyển INACTIVE: bản ghi, điểm và báo cáo các tuần cũ vẫn tra được loại này. */
    async function removeType(t) {
      if (!await confirmBox('Xóa: ' + t.name, 'Loại này sẽ không còn trong danh mục và không chọn được khi ghi nhận nữa. Các bản ghi và điểm đã có vẫn giữ nguyên.', 'Xóa', 'red')) return false;
      await app.call('type.save', { type_id: t.type_id, name: t.name, kind: t.kind, status: 'INACTIVE' });
      await app.reloadBoot(); drawList();
      toast('Đã xóa: ' + t.name, 'ok');
    }
    drawList();
  }

  async function rulesSection(body) {
    const inp = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', hidden: true });
    inp.addEventListener('change', async () => {
      const f = inp.files[0]; inp.value = ''; if (!f) return;
      try {
        const rows = mapColumns(await readSheetFile(f), RULE_COLS);
        if (!rows.length) return toast('Không đọc được dòng nào. Kiểm tra tiêu đề theo mẫu.', 'err');
        modal({ title: `Nhập ${rows.length} quy định từ ${f.name}`, wide: true, body: table(Object.keys(RULE_COLS).map(k => ({ label: k, key: k })), rows.slice(0, 12)),
          actions: [{ label: 'Hủy' }, { label: 'Nhập', kind: 'primary', onClick: async () => { const r = await app.call('rule.import', { rows }); toast(`Đã nhập ${r.created} quy định` + (r.errors.length ? `, ${r.errors.length} lỗi` : ''), r.errors.length ? 'warn' : 'ok', 8000); if (r.errors.length) modal({ title: 'Lỗi nhập', body: h('pre', { class: 'text' }, r.errors.join('\n')) }); await app.reloadBoot(); load(); } }] });
      } catch (e) { toast(e.message, 'err'); }
    });
    const load = async () => {
      loading(body);
      try {
        const rules = await app.call('rule.list');
        body.replaceChildren(h('div', { class: 'actions', style: 'margin-bottom:8px' }, h('button', { class: 'btn sm primary', onclick: () => inp.click() }, 'Nhập nội quy từ Excel'),
          h('a', { class: 'btn sm ghost', href: 'templates/mau_noi_quy.xlsx', download: '' }, 'Tải mẫu nội quy'), h('button', { class: 'btn sm', onclick: newRule }, '＋ Quy định mới / đổi điểm'), inp),
          h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Đổi điểm không sửa đè: hệ thống tạo phiên bản mới có ngày hiệu lực; tuần cũ giữ quy định tại thời điểm tính.'),
          table([{ label: 'Lỗi', key: 'type_name' }, { label: 'Loại', key: 'kind' }, { label: 'Điểm', key: 'points', num: true }, { label: 'Phạm vi', render: r => r.scope_type + (r.scope_value ? ': ' + r.scope_value : '') },
            { label: 'Hiệu lực', render: r => fmtDate(r.effective_from) + ' → ' + (r.effective_to ? fmtDate(r.effective_to) : 'nay') }, { label: 'PB', key: 'version', num: true }, { label: 'Trạng thái', render: r => badge(r.status) }, { label: 'Ghi chú', key: 'note' }], rules, { empty: 'Chưa có quy định điểm nào. Hãy nhập nội quy chính thức của nhà trường.' }));
      } catch (e) { errorBox(body, e, load); }
    };
    function newRule() {
      const t = searchSelect({ placeholder: 'Gõ để tìm nhanh loại lỗi', items: app.boot.types.map(x => ({ value: x.type_id, label: (x.kind === 'CONG' ? '🌟 ' : '') + x.name, sub: x.group_name || '' })) });
      const p = h('input', { type: 'number', step: '0.5', min: 0 }), from = h('input', { type: 'date' }), note = h('input', { type: 'text' });
      const scope = h('select', {}, options([{ value: 'ALL', label: 'Toàn trường' }, { value: 'CAMPUS', label: 'Theo cơ sở' }, { value: 'GRADE', label: 'Theo khối' }]));
      const sv = h('input', { type: 'text', placeholder: 'Mã cơ sở (CS-GT/CS-HS) hoặc khối (6–9)' });
      modal({ title: 'Quy định điểm mới', body: h('div', {}, field('Loại lỗi', t), field('Số điểm (không dấu; dấu theo loại Cộng/Trừ)', p), field('Phạm vi', scope), field('Giá trị phạm vi', sv), field('Hiệu lực từ ngày', from), field('Căn cứ / ghi chú', note)),
        actions: [{ label: 'Hủy' }, { label: 'Lưu', kind: 'primary', onClick: async () => { await app.call('rule.save', { type_id: t.value, points: p.value, scope_type: scope.value, scope_value: sv.value, effective_from: from.value, note: note.value }); await app.reloadBoot(); load(); toast('Đã lưu phiên bản quy định mới', 'ok'); } }] });
    }
    load();
  }

  async function usersSection(body) {
    const inp = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', hidden: true });
    inp.addEventListener('change', async () => {
      const f = inp.files[0]; inp.value = ''; if (!f) return;
      try { const rows = mapColumns(await readSheetFile(f), USER_COLS); const r = await app.call('admin.importUsers', { rows }); toast(`Tạo ${r.created} tài khoản` + (r.errors.length ? `, ${r.errors.length} lỗi` : ''), 'ok'); if (r.errors.length) modal({ title: 'Lỗi nhập', body: h('pre', { class: 'text' }, r.errors.join('\n')) }); load(); }
      catch (e) { toast(e.message, 'err'); }
    });
    const load = async () => {
      loading(body);
      try {
        const users = await app.call('admin.users');
        body.replaceChildren(h('div', { class: 'actions', style: 'margin-bottom:8px' }, h('button', { class: 'btn sm primary', onclick: () => edit() }, '＋ Thêm tài khoản'), h('button', { class: 'btn sm', onclick: () => inp.click() }, 'Nhập từ Excel'),
          h('a', { class: 'btn sm ghost', href: 'templates/mau_tai_khoan.xlsx', download: '' }, 'Tải mẫu'), inp),
          h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Thầy cô, BCH đăng nhập bằng tài khoản Google (email trong danh sách). Sao đỏ đăng nhập bằng Tên đăng nhập + mật khẩu: mật khẩu ban đầu 123456, bắt buộc đổi sang 6 chữ số ở lần đăng nhập đầu. Nhập từ Excel: tệp có cột Lớp, Sao đỏ (họ tên), Tên đăng nhập.'),
          table([{ label: 'Họ tên', key: 'full_name' }, { label: 'Email / Tên đăng nhập', render: u => u.email || (u.username ? h('span', {}, '👤 ' + u.username, u.must_change_pw ? h('span', { class: 'badge yellow', style: 'margin-left:6px' }, 'chưa đổi MK') : '') : '—') }, { label: 'Vai trò', key: 'role_label' },
            { label: 'Phạm vi', render: u => u.scopes.map(s => s.scope_type === 'PERM' ? '+' + s.scope_value : s.scope_type + ':' + s.scope_value).join(', ') || '—' },
            { label: 'Đăng nhập gần nhất', render: u => fmtDateTime(u.last_login_at) }, { label: 'Trạng thái', render: u => badge(u.status) },
            { label: '', render: u => u.username ? h('button', { class: 'btn sm', onclick: e => { e.stopPropagation(); resetPw(u); } }, '🔑 Đặt lại MK') : '' },
            { label: '', render: u => h('button', { class: 'btn sm', onclick: async e => { e.stopPropagation(); const why = await askReason(u.status === 'ACTIVE' ? 'Khóa tài khoản ' + (u.email || u.username) : 'Mở khóa ' + (u.email || u.username), { kind: u.status === 'ACTIVE' ? 'red' : 'primary' }); if (!why) return; try { await app.call('admin.setUserStatus', { user_id: u.user_id, status: u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE', reason: why }); load(); } catch (er) { toast(er.message, 'err'); } } }, u.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa') }], users, { onRow: edit }));
      } catch (e) { errorBox(body, e, load); }
    };
    async function resetPw(u) {
      if (!await confirmBox('Đặt lại mật khẩu', `Đặt lại mật khẩu của ${u.full_name} (${u.username}) về 123456? Lần đăng nhập tới sẽ bắt buộc đổi mật khẩu mới.`, 'Đặt lại')) return;
      try { await app.call('admin.resetPassword', { user_id: u.user_id }); toast(`Đã đặt lại: ${u.username} / 123456`, 'ok', 6000); load(); }
      catch (er) { toast(er.message, 'err'); }
    }
    function edit(u = { scopes: [] }) {
      const email = h('input', { type: 'email', value: u.email || '' }), name = h('input', { type: 'text', value: u.full_name || '' });
      const uname = h('input', { type: 'text', value: u.username || '', placeholder: 'Ví dụ: sd6a1 (để trống nếu đăng nhập Google)', autocapitalize: 'none' });
      const role = h('select', {}, options(ROLES, { selected: u.role || 'RED_STAR' }));
      const campusBoxes = app.boot.campuses.map(c => h('label', { style: 'display:block' }, h('input', { type: 'checkbox', value: c.campus_id, checked: u.scopes.some(s => s.scope_type === 'CAMPUS' && s.scope_value === c.campus_id) }), ' ' + c.name));
      const classSel = h('select', { multiple: true, style: 'min-height:120px' }, app.boot.classes.map(c => h('option', { value: c.class_id, selected: u.scopes.some(s => s.scope_type === 'CLASS' && s.scope_value === c.class_id) }, c.name)));
      const permBoxes = EXTRA_PERMS.map(([p, l]) => h('label', { style: 'display:block' }, h('input', { type: 'checkbox', value: p, checked: u.scopes.some(s => s.scope_type === 'PERM' && s.scope_value === p) }), ' ' + l));
      modal({ title: u.user_id ? 'Sửa tài khoản' : 'Thêm tài khoản', body: h('div', {}, field('Email Google', email), field('Tên đăng nhập (tài khoản mật khẩu – Sao đỏ)', uname, 'Tài khoản mới có tên đăng nhập được cấp mật khẩu ban đầu 123456, bắt đổi khi đăng nhập lần đầu.'), field('Họ và tên', name), field('Vai trò', role),
        field('Cơ sở được phân công (Sao đỏ/BCH: ghi nhận mọi lớp của cơ sở)', h('div', {}, campusBoxes)), field('Lớp phụ trách (GVCN) / lớp theo dõi (Sao đỏ) – giữ Ctrl để chọn nhiều', classSel, 'Sao đỏ theo dõi chéo: chỉ chọn lớp được theo dõi và bỏ tích cơ sở ở trên.'), field('Quyền bổ sung', h('div', {}, permBoxes))),
        actions: [{ label: 'Hủy' }, { label: 'Lưu', kind: 'primary', onClick: async () => {
          const scopes = [...campusBoxes.map(l => l.firstChild).filter(c => c.checked).map(c => ({ scope_type: 'CAMPUS', scope_value: c.value })),
            ...[...classSel.selectedOptions].map(o => ({ scope_type: 'CLASS', scope_value: o.value })),
            ...permBoxes.map(l => l.firstChild).filter(c => c.checked).map(c => ({ scope_type: 'PERM', scope_value: c.value }))];
          await app.call('admin.saveUser', { user_id: u.user_id, email: email.value, username: uname.value, full_name: name.value, role: role.value, scopes }); toast('Đã lưu tài khoản', 'ok'); load();
        } }] });
    }
    load();
  }

  /** Sao đỏ, BCH Liên đội, GVCN: sửa họ tên, lớp, phạm vi (lớp theo dõi / chủ nhiệm / cơ sở), đặt lại mật khẩu. */
  function membersSection(body) {
    const ROLE_UI = {
      RED_STAR: { tab: '🚩 Sao đỏ', who: 'Sao đỏ', col: 'Lớp theo dõi', campus: false, ownEdit: false,
        help: 'Mỗi Sao đỏ chỉ ghi nhận được các lớp ở cột "Lớp theo dõi" (chọn được nhiều lớp, không chọn lớp của chính mình). Khi thay bạn Sao đỏ khác: sửa họ tên, giữ nguyên tên đăng nhập và bấm "Đặt lại MK".' },
      YOUTH_COMMAND: { tab: '🎖️ BCH Liên đội', who: 'BCH', col: 'Phạm vi ghi nhận', campus: true, ownEdit: true,
        help: 'BCH Liên đội ghi nhận được ở các khu và/hoặc các lớp được chọn ở cột "Phạm vi ghi nhận". Cột "Lớp" là lớp đang học của em (đổi được khi em lên lớp hoặc chuyển lớp).' },
      HOMEROOM_TEACHER: { tab: '👩‍🏫 GVCN', who: 'GVCN', col: 'Lớp chủ nhiệm', campus: false, ownEdit: false,
        help: 'GVCN chỉ xem được dữ liệu của lớp ở cột "Lớp chủ nhiệm". Khi đổi GVCN: sửa họ tên (tên GVCN trong danh sách lớp cũng được cập nhật), giữ nguyên tên đăng nhập và bấm "Đặt lại MK".' }
    };
    let role = 'RED_STAR', rows = [];
    const dirty = new Map();
    const nat = (a, b) => String(a).localeCompare(String(b), 'vi', { numeric: true });
    const classes = [...app.boot.classes].sort((a, b) => nat(a.name, b.name));
    const cname = id => app.classById(id)?.name || id;
    const campName = id => app.campusName(id) || id;
    const same = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
    const seg = h('div', { class: 'seg', style: 'margin-bottom:10px' });
    const helpBox = h('div', { class: 'small muted', style: 'margin-bottom:8px' });
    const saveBtn = h('button', { class: 'btn primary', disabled: true, onclick: save }, 'Lưu thay đổi');
    const autoBtn = h('button', { class: 'btn', onclick: auto }, '⚡ Tự phân công chéo theo khối');
    const q = h('input', { type: 'search', placeholder: '🔎 Tìm theo lớp, họ tên, tên đăng nhập' });
    const listBox = h('div');
    q.addEventListener('input', draw);
    const segBtns = Object.keys(ROLE_UI).map(k => { const b = h('button', { type: 'button', onclick: () => switchRole(k) }, ROLE_UI[k].tab); b.dataset.k = k; seg.append(b); return b; });
    body.append(seg, helpBox, h('div', { class: 'type-tools' }, q, saveBtn, autoBtn), listBox);
    switchRole('RED_STAR');

    async function switchRole(k) {
      if (dirty.size && k !== role && !await confirmBox('Bỏ thay đổi chưa lưu?', `Có ${dirty.size} thay đổi chưa lưu ở nhóm ${ROLE_UI[role].who}.`, 'Bỏ thay đổi', 'red')) return;
      role = k; dirty.clear(); refreshBtn();
      segBtns.forEach(b => b.classList.toggle('on', b.dataset.k === k));
      helpBox.textContent = ROLE_UI[k].help;
      autoBtn.hidden = k !== 'RED_STAR';
      load();
    }
    function cur(r) { return dirty.get(r.user_id) || { name: r.name, own_class_id: r.own_class_id, class_ids: r.class_ids, campus_ids: r.campus_ids }; }
    function refreshBtn() { saveBtn.disabled = !dirty.size; saveBtn.textContent = dirty.size ? `💾 Lưu thay đổi (${dirty.size})` : 'Lưu thay đổi'; }
    function mark(r, patch) {
      const c = { ...cur(r), ...patch };
      if (c.name === r.name && c.own_class_id === r.own_class_id && same(c.class_ids, r.class_ids) && same(c.campus_ids, r.campus_ids)) dirty.delete(r.user_id); else dirty.set(r.user_id, c);
      refreshBtn();
    }
    async function load() {
      loading(listBox);
      const want = role;
      try {
        const data = await app.call('admin.members', { role: want });
        if (want !== role) return; rows = data; dirty.clear(); refreshBtn(); draw();
      } catch (e) { errorBox(listBox, e, load); }
    }
    function scopeText(c) {
      const parts = [...(c.campus_ids || []).map(campName), ...c.class_ids.map(cname).sort(nat)];
      return parts.join(', ');
    }
    function draw() {
      const ui = ROLE_UI[role];
      const words = fold(q.value).trim().split(/\s+/).filter(Boolean);
      const vis = rows.filter(r => words.every(w => fold(`${cname(cur(r).own_class_id)} ${cur(r).name} ${r.username} ${r.email}`).includes(w)));
      const unassigned = rows.filter(r => !cur(r).class_ids.length && !(cur(r).campus_ids || []).length).length;
      listBox.replaceChildren(
        h('div', { class: 'small muted', style: 'margin-bottom:4px' }, `${rows.length} ${ui.who}` + (unassigned ? ` · ⚠ ${unassigned} chưa phân công` : '')),
        table([
          { label: 'Lớp', render: r => {
            if (!ui.ownEdit || r.own_fixed) return h('b', {}, r.own_class_name || '—');
            const s = h('select', { style: 'min-width:80px' }, options(classes, { value: 'class_id', label: 'name', empty: '—', selected: cur(r).own_class_id }));
            s.addEventListener('change', () => mark(r, { own_class_id: s.value }));
            return s;
          } },
          { label: 'Họ và tên', render: r => { const i = h('input', { type: 'text', value: cur(r).name, style: 'min-width:170px' }); i.addEventListener('input', () => mark(r, { name: i.value.trim() })); return i; } },
          { label: 'Tên đăng nhập', render: r => h('span', {}, r.username || r.email, r.must_change_pw ? h('span', { class: 'badge yellow', style: 'margin-left:6px' }, 'chưa đổi MK') : '', r.status !== 'ACTIVE' ? h('span', { class: 'badge red', style: 'margin-left:6px' }, 'đã khóa') : '') },
          { label: ui.col, render: r => { const t = scopeText(cur(r)); return h('button', { class: 'btn sm' + (t ? '' : ' red'), onclick: () => pick(r) }, t ? '✎ ' + t : '⚠ Chưa phân công'); } },
          { label: '', render: r => h('span', { style: 'white-space:nowrap' },
            r.username ? h('button', { class: 'btn sm ghost', onclick: () => reset(r) }, '🔑 Đặt lại MK') : '') }
        ], vis, { empty: `Chưa có tài khoản ${ui.who}.` }));
    }
    function pick(r) {
      const ui = ROLE_UI[role], c = cur(r);
      const sel = new Set(c.class_ids), camps = new Set(c.campus_ids || []);
      const ownId = role === 'RED_STAR' ? c.own_class_id : '';
      const groups = {};
      classes.forEach(x => { const k = (String(x.name).match(/^\d+/) || ['Khác'])[0]; (groups[k] = groups[k] || []).push(x); });
      const chk = (checked, disabled, onChange, text, title) => {
        const cb = h('input', { type: 'checkbox', checked, disabled });
        cb.addEventListener('change', () => onChange(cb.checked));
        return h('label', { style: 'display:inline-flex;align-items:center;gap:4px;min-width:64px' + (disabled ? ';opacity:.45' : ''), title: title || '' }, cb, text);
      };
      const parts = [];
      if (ui.campus) parts.push(h('div', { style: 'margin-bottom:12px' }, h('div', { class: 'small muted', style: 'margin-bottom:4px' }, 'Toàn bộ khu (mọi lớp của khu)'),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px 16px' }, app.boot.campuses.map(cs => chk(camps.has(cs.campus_id), false, v => v ? camps.add(cs.campus_id) : camps.delete(cs.campus_id), cs.name)))));
      Object.keys(groups).sort(nat).forEach(k => parts.push(h('div', { style: 'margin-bottom:10px' },
        h('div', { class: 'small muted', style: 'margin-bottom:4px' }, 'Khối ' + k),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px 16px' }, groups[k].map(x => chk(sel.has(x.class_id), x.class_id === ownId, v => v ? sel.add(x.class_id) : sel.delete(x.class_id), x.name, x.class_id === ownId ? 'Lớp của chính Sao đỏ này' : ''))))));
      modal({ title: `${ui.col} – ${c.name}${cname(c.own_class_id) && c.own_class_id ? ' (' + cname(c.own_class_id) + ')' : ''}`, body: h('div', {}, ...parts),
        actions: [{ label: 'Hủy' }, { label: 'Chọn xong', kind: 'primary', onClick: () => { mark(r, { class_ids: [...sel], campus_ids: [...camps] }); draw(); } }] });
    }
    async function save() {
      for (const [, v] of dirty) if (v.name.length < 2) return toast('Họ và tên không được để trống.', 'err');
      saveBtn.disabled = true;
      try {
        rows = await app.call('admin.saveMembers', { role, items: [...dirty].map(([user_id, v]) => ({ user_id, name: v.name, own_class_id: v.own_class_id, class_ids: v.class_ids, campus_ids: v.campus_ids })) });
        dirty.clear(); refreshBtn(); draw(); toast(`Đã lưu ${ROLE_UI[role].who}`, 'ok');
        if (role === 'HOMEROOM_TEACHER') app.reloadBoot().catch(() => {});
      } catch (e) { toast(e.message, 'err'); refreshBtn(); }
    }
    async function auto() {
      if (dirty.size && !await confirmBox('Bỏ thay đổi chưa lưu?', 'Có thay đổi chưa lưu sẽ bị bỏ khi tự phân công.', 'Tiếp tục', 'red')) return;
      if (!await confirmBox('Tự phân công chéo theo khối', 'Mỗi Sao đỏ sẽ theo dõi 1 lớp kế tiếp cùng khối, cùng khu: 6A1→6A2 … 6A6→6A1; 6B1→6B2→6B3→6B1; các khối khác tương tự. Phân công hiện tại sẽ bị thay thế.', 'Phân công')) return;
      try {
        const r = await app.call('admin.crossAssignRedStars');
        rows = r.items; dirty.clear(); refreshBtn(); draw();
        toast(`Đã phân công ${r.done.length} Sao đỏ` + (r.errors.length ? `, ${r.errors.length} không xác định được lớp` : ''), r.errors.length ? 'warn' : 'ok', 6000);
        if (r.errors.length) modal({ title: 'Không phân công được', body: h('pre', { class: 'text' }, r.errors.join('\n')) });
      } catch (e) { toast(e.message, 'err'); }
    }
    async function reset(r) {
      if (!await confirmBox('Đặt lại mật khẩu', `Đặt lại mật khẩu của ${cur(r).name} (${r.username}) về 123456? Lần đăng nhập tới sẽ bắt buộc đổi mật khẩu mới.`, 'Đặt lại')) return;
      try { await app.call('admin.resetPassword', { user_id: r.user_id }); toast(`Đã đặt lại: ${r.username} / 123456`, 'ok', 6000); r.must_change_pw = true; draw(); }
      catch (e) { toast(e.message, 'err'); }
    }
  }

  /** Quản lý mã QR đăng nhập (BCH Liên đội): tạo & in, in lại, khóa / mở khóa, thu hồi – từng bạn hoặc tất cả. */
  function qrSection(body) {
    const ROLE = 'YOUTH_COMMAND';
    const q = h('input', { type: 'search', placeholder: '🔎 Tìm theo tên, lớp, tên đăng nhập' });
    const summary = h('div', { class: 'small muted', style: 'margin:8px 0' });
    const listBox = h('div');
    let rows = [];
    body.append(
      h('div', { class: 'small muted', style: 'margin-bottom:8px' },
        'Quét mã là vào thẳng ứng dụng, không cần mật khẩu – phát tận tay từng em. Bấm vào tên bạn để xem lại mã QR. ',
        'Khóa: tạm chặn (máy đang dùng bị đăng xuất ngay), mở khóa dùng lại thẻ cũ. Thu hồi: xóa hẳn mã.'),
      h('div', { class: 'type-tools' }, q,
        h('button', { class: 'btn primary', onclick: () => makeQr(rows.filter(r => r.status === 'ACTIVE' && !r.qr), 'các bạn chưa có mã') }, '🔳 Tạo & in mã cho bạn chưa có'),
        h('button', { class: 'btn', onclick: () => makeQr(rows.filter(r => r.status === 'ACTIVE'), 'TẤT CẢ các bạn BCH (mã cũ hết hiệu lực)') }, '🖨 Tạo lại & in tất cả'),
        h('button', { class: 'btn', onclick: () => setLock(null, true) }, '🔒 Khóa tất cả'),
        h('button', { class: 'btn', onclick: () => setLock(null, false) }, '🔓 Mở khóa tất cả')),
      summary, listBox);
    q.addEventListener('input', () => draw());
    load();

    async function load() {
      loading(listBox);
      try {
        const [mem, st] = await Promise.all([app.call('admin.members', { role: ROLE }), app.call('admin.qrStatus')]);
        rows = mem.map(r => ({ ...r, qr: st[r.user_id] ? (typeof st[r.user_id] === 'object' ? st[r.user_id] : {}) : null }));
        draw();
      } catch (e) { errorBox(listBox, e, load); }
    }
    function draw() {
      const words = fold(q.value).trim().split(/\s+/).filter(Boolean);
      const vis = rows.filter(r => words.every(w => fold(`${r.full_name} ${r.own_class_name} ${r.username}`).includes(w)));
      const has = rows.filter(r => r.qr), nLock = has.filter(r => r.qr.locked).length, nNo = rows.filter(r => !r.qr && r.status === 'ACTIVE').length;
      summary.textContent = `${rows.length} bạn BCH · ${has.length - nLock} mã đang dùng được · ${nLock} mã đang khóa · ${nNo} bạn chưa có mã`;
      listBox.replaceChildren(table([
        { label: 'Lớp', render: r => h('b', {}, r.own_class_name || '—') },
        { label: 'Họ và tên', render: r => r.qr
          ? h('button', { class: 'btn sm ghost', style: 'font-weight:700;text-decoration:underline;text-align:left', title: 'Bấm để xem mã QR', onclick: () => showQr(r) }, '🔳 ' + (r.full_name || r.name))
          : (r.full_name || r.name) },
        { label: 'Tên đăng nhập', key: 'username' },
        { label: 'Mã QR', render: r => r.status !== 'ACTIVE' ? h('span', { class: 'badge' }, 'Tài khoản khóa')
          : !r.qr ? h('span', { class: 'badge yellow' }, 'Chưa có mã')
          : r.qr.locked ? h('span', { class: 'badge red' }, '🔒 Đang khóa') : h('span', { class: 'badge green' }, 'Dùng được') },
        { label: 'Tạo lúc', render: r => r.qr && r.qr.created_at ? fmtDateTime(r.qr.created_at) : '—' },
        { label: 'Quét gần nhất', render: r => !r.qr ? '—' : r.qr.last_used_at ? fmtDateTime(r.qr.last_used_at) : 'Chưa dùng' },
        { label: '', render: r => r.status !== 'ACTIVE' ? '' : h('span', { style: 'white-space:nowrap' },
          !r.qr ? h('button', { class: 'btn sm primary', onclick: () => makeQr([r]) }, '🔳 Tạo & in') : [
            h('button', { class: 'btn sm ghost', title: 'Tạo mã mới (thẻ cũ hết hiệu lực)', onclick: () => makeQr([r]) }, '🔄 Cấp mã mới'), ' ',
            r.qr.locked ? h('button', { class: 'btn sm', onclick: () => setLock(r, false) }, '🔓 Mở khóa') : h('button', { class: 'btn sm red', onclick: () => setLock(r, true) }, '🔒 Khóa'), ' ',
            h('button', { class: 'btn sm ghost', onclick: () => revoke(r) }, '🗑 Thu hồi')]) }
      ], vis, { empty: rows.length ? 'Không tìm thấy.' : 'Chưa có tài khoản BCH Liên đội.' }));
    }
    async function makeQr(list, label) {
      if (!list.length) return toast(label ? 'Không có bạn nào ' + label.replace(/^các bạn /, '') + '.' : 'Không có tài khoản nào.', 'warn');
      const r = list.length === 1 && !label ? list[0] : null;
      const who = r ? `${r.full_name || r.name}${r.username ? ' (' + r.username + ')' : ''}` : `${list.length} bạn – ${label}`;
      if (!await confirmBox('Tạo & in mã QR', `Tạo mã QR mới cho ${who}. Phát tận tay từng em, dặn không cho người khác chụp. Mã cũ (nếu có) sẽ hết hiệu lực.`, 'Tạo và in')) return;
      const w = window.open('', '_blank');
      if (!w) return toast('Trình duyệt chặn cửa sổ in. Cho phép cửa sổ bật lên rồi thử lại.', 'warn');
      w.document.write('<p style="font-family:sans-serif">Đang tạo mã QR…</p>');
      try {
        const made = await app.call('admin.qrCreate', { role: ROLE, user_ids: list.map(x => x.user_id) });
        await writeCards(w, made);
        setTimeout(() => w.print(), 400);
        toast(`Đã tạo ${made.length} mã QR.`, 'ok');
        load();
      } catch (e) { w.close(); toast(e.message, 'err'); }
    }
    /** Ảnh QR (data URL) cho một mã. */
    const imgCache = new Map();
    function qrImg(key, size = 300) {
      const ck = size + ':' + key;
      if (!imgCache.has(ck)) imgCache.set(ck, makeImg(key, size));
      return imgCache.get(ck);
    }
    async function makeImg(key, size) {
      const QR = await lib('QRCode');
      const box = h('div', { style: 'position:fixed;left:-9999px;top:0' }); document.body.append(box);
      new QR(box, { text: location.origin + location.pathname + '#qr=' + key, width: size, height: size, correctLevel: QR.CorrectLevel.M });
      const c = box.querySelector('canvas'); const src = c ? c.toDataURL('image/png') : (box.querySelector('img')?.src || ''); box.remove();
      return src;
    }
    /** Viết trang thẻ QR để in vào cửa sổ w. items: [{user_id, full_name, username, key}] */
    async function writeCards(w, items) {
      const cards = [];
      for (const m of items) {
        const src = await qrImg(m.key);
        const row = rows.find(x => x.user_id === m.user_id);
        cards.push(`<div class="card"><div class="t">GIAO TIẾN SMART</div><img src="${src}" alt="QR"><div class="n">${esc(m.full_name)}</div>
          <div class="s">${row && row.own_class_name ? 'Lớp ' + esc(row.own_class_name) + ' · ' : ''}BCH Liên đội${m.username ? ' · ' + esc(m.username) : ''}</div>
          <div class="g">Mở ứng dụng → "📷 Quét mã QR đăng nhập" (hoặc camera điện thoại) để vào.<br><b>Mã riêng của em – không cho người khác xem, chụp.</b></div></div>`);
      }
      w.document.open();
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Mã QR đăng nhập BCH</title><style>
        body{font-family:"Times New Roman",serif;margin:8mm}.wrap{display:flex;flex-wrap:wrap;gap:6mm}
        .card{width:58mm;border:1px dashed #555;padding:4mm;text-align:center;page-break-inside:avoid}
        .card img{width:42mm;height:42mm}.t{font-weight:bold;font-size:12pt;color:#0d47a1}.n{font-weight:bold;font-size:14pt;margin-top:2mm}
        .s{font-size:11pt}.g{font-size:9.5pt;margin-top:2mm}@media print{.noprint{display:none}}</style></head>
        <body><p class="noprint"><button onclick="print()">In mã QR</button> – Cắt theo đường kẻ, phát tận tay từng em.</p><div class="wrap">${cards.join('')}</div></body></html>`);
      w.document.close();
    }
    /** Bấm tên → xem mã QR đang dùng của bạn đó (in lại đúng mã, không đổi mã). */
    async function showQr(r) {
      const box = h('div', { style: 'text-align:center' });
      loading(box, 'Đang lấy mã QR…');
      let data = null;
      const m = modal({ title: '🔳 Mã QR – ' + (r.full_name || r.name), body: box, actions: [
        { label: '🖨 In thẻ này', kind: 'primary', onClick: () => {
          if (!data) return false;
          const w = window.open('', '_blank');
          if (!w) { toast('Trình duyệt chặn cửa sổ in. Cho phép cửa sổ bật lên rồi thử lại.', 'warn'); return false; }
          return writeCards(w, [data]).then(() => { setTimeout(() => w.print(), 400); return false; });
        } },
        { label: 'Đóng' }] });
      try {
        data = await app.call('admin.qrShow', { user_id: r.user_id });
        const src = await qrImg(data.key, 360);
        box.replaceChildren(
          h('img', { src, alt: 'Mã QR', style: 'width:min(260px,70vw);height:auto;image-rendering:pixelated;border:8px solid #fff;box-shadow:0 0 0 1px #e2e8f0;border-radius:8px' }),
          h('div', { style: 'font-weight:700;font-size:18px;margin-top:8px' }, data.full_name),
          h('div', { class: 'muted small' }, [r.own_class_name ? 'Lớp ' + r.own_class_name : '', 'BCH Liên đội', data.username].filter(Boolean).join(' · ')),
          r.qr && r.qr.locked ? h('div', { class: 'notice red', style: 'margin-top:8px' }, '🔒 Mã này đang bị khóa – quét sẽ không vào được.') : '',
          h('div', { class: 'small muted', style: 'margin-top:8px' }, 'Cho em quét trực tiếp trên màn hình này, hoặc bấm In thẻ này.'));
      } catch (e) { box.replaceChildren(h('div', { class: 'notice red' }, e.message), h('button', { class: 'btn', style: 'margin-top:8px', onclick: () => { m.close(); makeQr([r]); } }, '🔄 Cấp mã mới')); }
    }
    async function setLock(r, locked) {
      const who = r ? `${r.full_name || r.name}${r.username ? ' (' + r.username + ')' : ''}` : 'TẤT CẢ mã QR';
      if (!await confirmBox(locked ? 'Khóa mã QR' : 'Mở khóa mã QR',
        locked ? `Khóa mã QR của ${who}? Máy đang đăng nhập bằng mã này sẽ bị đăng xuất ngay.` : `Mở khóa mã QR của ${who}? Thẻ QR đã in dùng lại được.`,
        locked ? 'Khóa' : 'Mở khóa', locked ? 'red' : 'primary')) return;
      try {
        const res = await app.call('admin.qrLock', r ? { user_ids: [r.user_id], locked } : { role: ROLE, locked });
        toast(`${locked ? 'Đã khóa' : 'Đã mở khóa'} ${res.changed} mã QR.`, 'ok'); load();
      } catch (e) { toast(e.message, 'err'); }
    }
    async function revoke(r) {
      if (!await confirmBox('Thu hồi mã QR', `Thu hồi hẳn mã QR của ${r.full_name || r.name}? Thẻ đã in sẽ không dùng được nữa, muốn dùng phải tạo mã mới.`, 'Thu hồi', 'red')) return;
      try { await app.call('admin.qrRevoke', { user_ids: [r.user_id] }); toast('Đã thu hồi mã QR.', 'ok'); load(); }
      catch (e) { toast(e.message, 'err'); }
    }
  }

  function campusSection(body) {
    body.append(table([{ label: 'Mã', key: 'code' }, { label: 'Tên', key: 'name' }], app.boot.campuses, { onRow: edit }), h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: () => edit() }, '＋ Thêm cơ sở'));
    function edit(c = {}) {
      const code = h('input', { type: 'text', value: c.code || '' }), name = h('input', { type: 'text', value: c.name || '' });
      modal({ title: 'Cơ sở', body: h('div', {}, field('Mã', code), field('Tên', name)), actions: [{ label: 'Hủy' }, { label: 'Lưu', kind: 'primary', onClick: async () => { await app.call('campus.save', { campus_id: c.campus_id, code: code.value, name: name.value }); await app.reloadBoot(); toast('Đã lưu', 'ok'); } }] });
    }
  }

  function yearSection(body) {
    const y = app.boot.year || {};
    const name = h('input', { type: 'text', value: y.name || '' }), s = h('input', { type: 'date', value: y.start_date || '' }), e = h('input', { type: 'date', value: y.end_date || '' }), s1 = h('input', { type: 'date', value: y.semester1_end || '' });
    const ff = h('input', { type: 'date', value: app.boot.weeks[0]?.start_date || '' }), cnt = h('input', { type: 'number', value: app.boot.weeks.length || 35 }), sem = h('input', { type: 'number', value: app.boot.weeks.filter(w => String(w.semester) === '1').length || 18 });
    body.append(h('div', { class: 'grid c2' }, field('Năm học', name), field('Ngày bắt đầu', s), field('Kết thúc HK I', s1), field('Ngày kết thúc', e)),
      h('button', { class: 'btn sm primary', onclick: async () => { try { await app.call('year.save', { name: name.value, start_date: s.value, end_date: e.value, semester1_end: s1.value, make_current: true }); await app.reloadBoot(); toast('Đã lưu năm học', 'ok'); } catch (er) { toast(er.message, 'err'); } } }, 'Lưu năm học (đặt làm hiện tại)'),
      h('h3', {}, 'Tuần thi đua (thứ Sáu → thứ Năm)'),
      h('div', { class: 'grid c3' }, field('Thứ Sáu đầu tiên của tuần 1', ff), field('Số tuần', cnt), field('Số tuần học kỳ I', sem)),
      h('button', { class: 'btn sm', onclick: async () => { try { await app.call('week.generate', { first_friday: ff.value, count: cnt.value, semester1_weeks: sem.value }); await app.reloadBoot(); toast('Đã tạo danh sách tuần', 'ok'); } catch (er) { toast(er.message, 'err'); } } }, 'Tạo / cập nhật danh sách tuần'),
      table([{ label: 'Tuần', key: 'week_no', num: true }, { label: 'HK', key: 'semester', num: true }, { label: 'Từ (T6)', render: w => fmtDate(w.start_date) }, { label: 'Đến (T5)', render: w => fmtDate(w.end_date) }, { label: 'Trạng thái', render: w => badge(w.status) }], app.boot.weeks));
  }

  function otherSettings(body) {
    const sel = (k, opts) => h('select', { 'data-k': k }, options(opts, { selected: S[k] }));
    const yn = [{ value: '1', label: 'Có' }, { value: '0', label: 'Không' }];
    const ctrls = [
      ['Bắt buộc có ảnh minh chứng', sel('require_evidence', yn)],
      ['Khoảng thời gian phát hiện nghi trùng (phút)', h('input', { type: 'number', 'data-k': 'dup_window_minutes', value: S.dup_window_minutes })],
      ['Cho phép ghi nhận offline gửi trễ tối đa (giờ)', h('input', { type: 'number', 'data-k': 'offline_max_hours', value: S.offline_max_hours })],
      ['GVCN được xem bản ghi đang chờ duyệt của lớp', sel('homeroom_sees_pending', yn)],
      ['Ghi tên học sinh trong ghi chú Excel', sel('export_show_student_names', yn)],
      ['Tên trường', h('input', { type: 'text', 'data-k': 'school_name', value: S.school_name })],
      ['Họ tên Tổng phụ trách Đội (in ở phần ký báo cáo)', h('input', { type: 'text', 'data-k': 'tpt_name', value: S.tpt_name || '' })]];
    body.append(...ctrls.map(([l, c]) => field(l, c)), h('button', { class: 'btn primary', onclick: () => saveSettings(Object.fromEntries(ctrls.map(([, c]) => [c.dataset.k, c.value]))) }, 'Lưu'));
  }

  function driveSection(body) {
    body.append(h('p', {}, 'Toàn bộ dữ liệu nằm trong Google Drive của tài khoản đã triển khai Apps Script. Thư mục không chia sẻ công khai; ảnh chỉ được trả qua API sau khi kiểm tra quyền.'),
      h('div', { class: 'actions' }, h('a', { class: 'btn sm', href: S._root_folder_url, target: '_blank', rel: 'noopener' }, 'Mở thư mục GIAO_TIEN_SMART'), h('a', { class: 'btn sm', href: S._spreadsheet_url, target: '_blank', rel: 'noopener' }, 'Mở Google Sheets CSDL')),
      h('div', { class: 'small muted', style: 'margin-top:8px' }, 'Đổi thư mục gốc: sửa SETUP.ROOT_FOLDER_ID trong Setup.gs rồi chạy lại setup(). GOOGLE_CLIENT_ID: ' + (S._client_id_set ? 'đã cấu hình' : 'CHƯA cấu hình')));
  }

  function backupSection(body) {
    const hour = h('select', {}, options([{ value: '', label: 'Tắt sao lưu tự động' }, ...[...Array(24).keys()].map(x => ({ value: x, label: `Hằng ngày lúc ${x}h` }))], { selected: S.backup_hour }));
    const list = h('div');
    const load = async () => { loading(list); try { const rows = await app.call('backup.list'); list.replaceChildren(table([{ label: 'Bản sao lưu', key: 'name' }, { label: 'Tạo lúc', render: r => fmtDateTime(r.created) }, { label: '', render: r => h('button', { class: 'btn sm red', onclick: () => restore(r) }, 'Phục hồi') }], rows, { empty: 'Chưa có bản sao lưu.' })); } catch (e) { errorBox(list, e, load); } };
    body.append(h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: async () => { try { const r = await app.call('backup.run', {}, { timeout: 180000 }); toast('Đã sao lưu: ' + r.name, 'ok'); load(); } catch (e) { toast(e.message, 'err'); } } }, 'Sao lưu ngay')),
      field('Lịch sao lưu tự động', hour), h('button', { class: 'btn sm', onclick: async () => { try { toast(await app.call('backup.schedule', { hour: hour.value }), 'ok'); } catch (e) { toast(e.message, 'err'); } } }, 'Lưu lịch'), list);
    async function restore(r) {
      const ok = await confirmBox('Phục hồi dữ liệu', `Toàn bộ dữ liệu hiện tại (trừ nhật ký) sẽ được thay bằng bản "${r.name}". Hệ thống tự sao lưu hiện trạng trước khi phục hồi.`, 'Tiếp tục', 'red');
      if (!ok) return;
      const reason = await askReason('Lý do phục hồi', { min: 5, kind: 'red' }); if (!reason) return;
      const confirm = prompt('Gõ PHUC HOI để xác nhận');
      try { const x = await app.call('backup.restore', { file_id: r.file_id, reason, confirm }, { timeout: 300000 }); toast('Đã phục hồi: ' + x.restored.length + ' bảng', 'ok', 8000); await app.reloadBoot(); } catch (e) { toast(e.message, 'err'); }
    }
    load();
  }

  function auditSection(body) {
    const q = h('input', { type: 'search', placeholder: 'Lọc theo thao tác, ví dụ: incident.approve' });
    const list = h('div');
    const load = async () => { loading(list); try { const r = await app.call('admin.audit', { action: q.value.trim(), limit: 150 }); list.replaceChildren(h('div', { class: 'small muted' }, r.total + ' mục'), table([{ label: 'Lúc', render: l => fmtDateTime(l.at) }, { label: 'Người', key: 'user_name' }, { label: 'Thao tác', key: 'action' }, { label: 'Đối tượng', render: l => l.entity + ' ' + l.entity_id }, { label: 'Lý do', key: 'reason' }], r.items, { onRow: l => modal({ title: l.action, wide: true, body: h('div', {}, h('h3', {}, 'Trước'), h('pre', { class: 'text' }, l.before_json || '—'), h('h3', {}, 'Sau'), h('pre', { class: 'text' }, l.after_json || '—')) }) })); } catch (e) { errorBox(list, e, load); } };
    q.addEventListener('change', load);
    body.append(q, list); load();
  }

  function aiSection(body) {
    const en = h('select', {}, options([{ value: '0', label: 'Tắt (mặc định)' }, { value: '1', label: 'Bật' }], { selected: S.ai_enabled }));
    const purpose = h('textarea', { placeholder: 'Mục đích xử lý dữ liệu, phạm vi dữ liệu được gửi, người phê duyệt…' }, S.ai_purpose || '');
    body.append(h('div', { class: 'notice yellow' }, h('b', {}, 'Camera AI đọc sổ trực: '), 'khi bật, ảnh trang sổ (có tên học sinh) được gửi tới dịch vụ AI Claude để chép lại chữ. Chỉ bật khi nhà trường đã đồng ý. Khóa AI: ', h('b', {}, S._ai_key_set ? 'đã đặt' : 'CHƯA đặt'), ' (đặt ở Script Properties, tên ANTHROPIC_API_KEY).'),
      field('Trạng thái', en), field('Mục đích & phê duyệt', purpose), h('button', { class: 'btn', onclick: () => saveSettings({ ai_enabled: en.value, ai_purpose: purpose.value }) }, 'Lưu'));
  }
}
