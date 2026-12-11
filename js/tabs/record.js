import { h, options, field, toast, loading, errorBox, badge, fmtDateTime, nowLocalInput, signed, uid, askReason, modal, b64ToBlob, searchSelect, dateTime24 } from '../ui.js';
import { processImage } from '../image.js';
import * as outbox from '../queue.js';

/** Thẻ "Sao của em": Sao đỏ / BCH tự xem sao đã được thầy duyệt, điểm học kỳ và còn thiếu gì để lên sao. Lỗi thì ẩn, không ảnh hưởng ghi nhận. */
function myStarCard(app) {
  const box = h('div');
  const st = n => '⭐'.repeat(Math.max(1, n || 1));
  app.call('star.me').then(d => {
    const r = d.me, p = d.rules.pts, star = r.approved ? r.approved.star : 1;
    const parts = [`trực ${r.done} buổi: +${r.done * p.duty}`];
    if (r.miss) parts.push(`bỏ trực ${r.miss} buổi: ${r.miss * p.miss}`);
    parts.push(`bản ghi được duyệt ${r.ok}: +${r.okPts}` + (r.ok * p.ok > r.okPts ? ` (tối đa +${p.okCapWeek} mỗi tuần)` : ''));
    if (r.bad) parts.push(`bị bác bỏ ${r.bad}: ${r.bad * p.bad}`);
    if (r.bonus) parts.push(`thầy cộng/trừ: ${signed(r.bonus)}`);
    box.replaceChildren(h('details', { class: 'notice green', style: 'margin-bottom:10px' },
      h('summary', { style: 'cursor:pointer' }, h('b', {}, `${st(star)} Em đang là ${star} sao`), ` · ${d.label}: ${r.points} điểm`,
        r.star > star ? ' · đã đủ điều kiện đề xuất ' + r.star + ' sao, chờ thầy duyệt' : (r.next ? ' · ' + r.next : '')),
      h('div', { class: 'small', style: 'margin-top:6px' }, 'Cách tính: ' + parts.join('; ') + '.'),
      r.acc != null ? h('div', { class: 'small' }, `Ghi chính xác: ${r.acc}% · Số tuần làm việc: ${r.weeks_count}`) : '',
      r.bonuses.length ? h('div', { class: 'small', style: 'margin-top:4px' }, h('b', {}, 'Thầy cộng/trừ: '),
        r.bonuses.map(x => `${signed(x.points)} (${x.reason})`).join('; ')) : '',
      h('div', { class: 'small muted', style: 'margin-top:4px' }, 'Trực xong nhớ bấm "Hoàn thành" ở Lịch trực, nếu không buổi đó bị tính là bỏ trực. Ghi đúng, có minh chứng rõ để không bị bác bỏ.')));
  }).catch(() => box.remove());
  return box;
}

/**
 * Thẻ "Lớp không có lỗi": Sao đỏ / BCH kiểm tra xong một lớp, một buổi mà không thấy vi phạm thì bấm báo.
 * Không tính điểm thi đua lớp, không cộng điểm Sao đỏ; chỉ để thầy biết em đã làm việc. Hủy được trong 7 ngày.
 */
function cleanCard(app, recordable) {
  const b = app.boot;
  const today = b.today || new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const minDay = new Date(Date.parse(today + 'T00:00:00Z') - 6 * 864e5).toISOString().slice(0, 10);
  const hourVN = new Date(Date.now() + 7 * 36e5).getUTCHours();
  const multi = new Set(recordable.map(c => c.campus_id)).size > 1;
  const fClass = h('select', {}, options(recordable, { value: 'class_id', label: c => multi ? `${c.name} – ${app.campusName(c.campus_id)}` : c.name,
    empty: recordable.length > 1 ? '— Chọn lớp —' : undefined, selected: recordable.length === 1 ? recordable[0].class_id : undefined }));
  const fDate = h('input', { type: 'date', value: today, max: today, min: minDay });
  const fSes = h('select', {}, options([{ value: 'SANG', label: 'Buổi sáng' }, { value: 'CHIEU', label: 'Buổi chiều' }], { selected: hourVN < 12 ? 'SANG' : 'CHIEU' }));
  const mineBox = h('div', { style: 'margin-top:8px' });
  const btn = h('button', { class: 'btn green block', type: 'button', style: 'min-height:48px;font-size:16px', onclick: send }, '✔ BÁO LỚP KHÔNG CÓ LỖI');
  const ses = s => s === 'SANG' ? 'sáng' : 'chiều';
  const dmy = d => d.split('-').reverse().join('/');

  async function send() {
    if (!fClass.value) return toast('Chọn lớp em đã kiểm tra.', 'err');
    btn.disabled = true;
    try {
      const r = await app.call('check.clean', { class_id: fClass.value, check_date: fDate.value, session: fSes.value, client_request_id: uid() });
      const name = app.classById(fClass.value)?.name || '';
      if (r.existed) toast(r.mine ? `Em đã báo lớp ${name} buổi này rồi.` : `Lớp ${name} buổi này đã được ${r.by || 'bạn khác'} báo không có lỗi.`, 'info', 5000);
      else toast(`✔ Đã báo: lớp ${name} không có lỗi buổi ${ses(fSes.value)} ${dmy(fDate.value)}.`, 'ok', 5000);
      loadMine();
    } catch (e) { toast(e.message, 'err', 7000); }
    finally { btn.disabled = false; }
  }

  async function loadMine() {
    try {
      const rows = await app.call('check.cleanMine');
      mineBox.replaceChildren(rows.length ? h('div', { class: 'small' }, h('b', {}, 'Em đã báo (7 ngày gần nhất): '),
        ...rows.map(r => h('span', { class: 'badge green', style: 'margin:2px 4px 2px 0;display:inline-flex;gap:6px;align-items:center' },
          `${r.class_name} · ${ses(r.session)} ${dmy(r.check_date)}`,
          h('button', { type: 'button', class: 'btn ghost sm', style: 'padding:0 6px;min-height:0', title: 'Hủy lần báo này', onclick: async () => {
            if (!confirm(`Hủy báo "không có lỗi" lớp ${r.class_name} buổi ${ses(r.session)} ${dmy(r.check_date)}?`)) return;
            try { await app.call('check.cleanUndo', { check_id: r.check_id }); toast('Đã hủy', 'ok'); loadMine(); } catch (e) { toast(e.message, 'err'); }
          } }, '✕')))) : '');
    } catch { mineBox.replaceChildren(); }
  }
  loadMine();

  return h('details', { class: 'card acc', style: 'margin-bottom:10px' },
    h('summary', { style: 'cursor:pointer;font-weight:700' }, '✔ Lớp không có lỗi? Bấm vào đây để báo'),
    h('div', { style: 'padding-top:8px' },
      h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Kiểm tra xong mà lớp không có vi phạm thì báo ở đây (không cần ảnh). Báo này không cộng, không trừ điểm; thầy dùng để biết em đã làm việc. Nếu sau đó lớp bị ghi vi phạm cùng buổi, thầy sẽ xem lại.'),
      h('div', { class: 'grid c2' }, field('Lớp', fClass), field('Ngày', fDate)), field('Buổi', fSes), btn, mineBox));
}

/** TAB 2 – GHI NHẬN VI PHẠM – MINH CHỨNG */
export async function render(el, app, params) {
  const b = app.boot, u = app.user;
  let images = [];       // ảnh đã xử lý, chờ gửi
  let busy = false;

  const recordable = b.classes.filter(c => u.allScope || u.perms.includes('*') || u.campusIds.includes(c.campus_id) || u.classIds.includes(c.class_id));
  const campuses = b.campuses.filter(cs => recordable.some(c => c.campus_id === cs.campus_id));
  if (!recordable.length) { el.append(h('div', { class: 'notice red' }, 'Tài khoản chưa được phân công cơ sở/lớp để ghi nhận. Liên hệ Tổng phụ trách.')); return; }
  if (u.role === 'RED_STAR' || u.role === 'YOUTH_COMMAND') el.append(myStarCard(app));
  if (u.role === 'RED_STAR' && !u.allScope && !u.campusIds.length) el.append(h('div', { class: 'notice' }, '📌 Lớp bạn được phân công theo dõi: ', h('b', {}, recordable.map(c => c.name).join(', '))));
  if (u.role === 'RED_STAR' || u.role === 'YOUTH_COMMAND') el.append(cleanCard(app, recordable));

  const camInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  const libInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const thumbs = h('div', { class: 'thumbs' });
  const fCampus = h('select', {}, options(campuses, { value: 'campus_id', label: 'name' }));
  const fClass = h('select');
  const fStudent = searchSelect({ placeholder: 'Gõ tên học sinh để tìm (có thể bỏ trống)', emptyLabel: '— Không xác định —' });
  const fType = searchSelect({ placeholder: 'Gõ để tìm lỗi, ví dụ: mu, muon, truy bai' });
  // Hai chế độ: ghi nhận vi phạm (loại TRU) hoặc ghi nhận tuyên dương (loại CONG)
  let mode = params.mode === 'tuyen-duong' ? 'CONG' : 'TRU';
  const typeItems = () => b.types.filter(t => (t.kind === 'CONG') === (mode === 'CONG')).map(t => ({
    value: t.type_id, label: `${t.name}${t.points != null ? ' (' + signed(t.points) + ')' : ''}`, sub: t.group_name || '' }));
  const pts = h('div', { class: 'small muted' });
  const fNote = h('textarea', { placeholder: 'Mô tả ngắn (không ghi thông tin cá nhân không cần thiết)', maxlength: 1000 });
  const timeShow = h('b', {}, 'Tự động theo giờ máy chủ khi gửi');
  const fTime = dateTime24(); fTime.hidden = true;
  let adjustReason = '';
  const canAdjust = app.can('incident.adjustTime');
  const status = h('div');

  const fillClasses = () => {
    const list = recordable.filter(c => c.campus_id === fCampus.value);
    // Chỉ được ghi nhận 1 lớp (Sao đỏ theo dõi chéo) → chọn sẵn lớp đó
    fClass.replaceChildren(...options(list, { value: 'class_id', label: 'name', empty: '— Chọn lớp —', selected: params.class_id || (list.length === 1 ? list[0].class_id : undefined) }));
    loadStudents();
  };
  async function loadStudents() {
    fStudent.setItems([]);
    if (!fClass.value || !app.can(['student.lookup', 'student.view', 'incident.review'])) return;
    try {
      const list = await app.call('student.search', { class_id: fClass.value });
      // Chỉ hiện họ tên; trùng tên trong lớp thì đánh số (1), (2) để phân biệt
      const count = {}, seen = {};
      list.forEach(s => { count[s.full_name] = (count[s.full_name] || 0) + 1; });
      fStudent.setItems(list.map(s => ({ value: s.student_id, label: count[s.full_name] > 1 ? `${s.full_name} (${seen[s.full_name] = (seen[s.full_name] || 0) + 1})` : s.full_name })));
    } catch { /* không bắt buộc */ }
  }
  fCampus.addEventListener('change', fillClasses);
  fClass.addEventListener('change', loadStudents);
  fType.addEventListener('change', () => {
    const t = app.typeById(fType.value);
    pts.textContent = !t ? '' : t.points == null ? '⚠ Chưa có quy định điểm cho lỗi này – Tổng phụ trách sẽ nhập điểm khi duyệt.' : `Điểm dự kiến: ${signed(t.points)} (điểm chính thức do người duyệt xác nhận)`;
  });
  if (params.class_id) { const c = app.classById(params.class_id); if (c) fCampus.value = c.campus_id; }
  fillClasses();

  async function addFiles(files) {
    for (const f of files) {
      if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|hei[cf])$/i.test(f.name)) { toast('Bỏ qua tệp không phải ảnh: ' + f.name, 'warn'); continue; }
      if (f.size > 15 * 1024 * 1024) { toast('Ảnh quá 15 MB: ' + f.name, 'err'); continue; }
      const ph = h('div', { class: 'thumb' }, h('span', { class: 'spinner' }));
      thumbs.append(ph);
      try {
        const img = await processImage(f);
        if (images.some(x => x.checksum === img.checksum)) { ph.remove(); toast('Ảnh này đã được chọn rồi.', 'warn'); continue; }
        if (img.warning) toast(img.warning, 'warn', 6000);
        images.push(img);
        const url = URL.createObjectURL(img.thumb || img.blob);
        ph.replaceChildren(h('img', { src: url, alt: 'Ảnh minh chứng' }), h('button', { class: 'x', type: 'button', 'aria-label': 'Bỏ ảnh', onclick: () => { images = images.filter(x => x !== img); ph.remove(); } }, '✕'));
      } catch (e) { ph.remove(); toast('Không đọc được ảnh: ' + e.message, 'err'); }
    }
  }
  /**
   * Android thu hồi quyền đọc ảnh ngay khi ô chọn tệp bị xóa, và có thể thu hồi khi gửi lại sau.
   * Vì vậy chép toàn bộ nội dung ảnh vào bộ nhớ TRƯỚC, rồi mới xóa ô chọn tệp.
   */
  async function takeFiles(input) {
    const picked = [...input.files], copies = [];
    for (const f of picked) {
      try { copies.push(new File([await f.arrayBuffer()], f.name || ('anh_' + Date.now() + '.jpg'), { type: f.type, lastModified: f.lastModified })); }
      catch (e) { toast('Không đọc được ảnh ' + (f.name || '') + '. Hãy chụp lại hoặc chọn ảnh khác.', 'err', 6000); }
    }
    input.value = '';
    await addFiles(copies);
  }
  camInput.addEventListener('change', () => takeFiles(camInput));
  libInput.addEventListener('change', () => takeFiles(libInput));

  const heroText = h('span');
  const hero = h('button', { class: 'btn btn-hero', type: 'button', onclick: () => camInput.click() }, h('span', { class: 'ic' }, '📷'), heroText);
  const lblClass = h('span'), lblStudent = h('span'), lblType = h('span');
  const tabTru = h('button', { type: 'button', class: 'seg-btn', onclick: () => setMode('TRU') }, '⚠️ Vi phạm');
  const tabCong = h('button', { type: 'button', class: 'seg-btn', onclick: () => setMode('CONG') }, '🌟 Tuyên dương');
  const tabSo = h('button', { type: 'button', class: 'seg-btn', onclick: () => setMode('SO') }, '📒 Sổ trực');
  const tabTdn = h('button', { type: 'button', class: 'seg-btn', onclick: () => setMode('TDN') }, '🏆 TD nhiều lớp');
  const logBox = h('div', { hidden: true }), praiseBox = h('div', { hidden: true });
  let logReady = false, praiseReady = false;
  function setMode(m) {
    // Chế độ "Sổ trực" / "Tuyên dương nhiều lớp": thay biểu mẫu một bản ghi bằng biểu mẫu nhiều dòng
    const batch = m === 'SO' || m === 'TDN';
    tabSo.classList.toggle('on', m === 'SO'); tabTdn.classList.toggle('on', m === 'TDN');
    if (formCard) formCard.hidden = batch;
    logBox.hidden = m !== 'SO'; praiseBox.hidden = m !== 'TDN';
    if (batch) {
      tabTru.classList.remove('on'); tabCong.classList.remove('on');
      if (m === 'SO' && !logReady) { logReady = true; import('./logbook.js').then(x => x.renderLogbook(logBox, app, { recordable, campuses })); }
      if (m === 'TDN' && !praiseReady) { praiseReady = true; import('./logbook.js').then(x => x.renderLogbook(praiseBox, app, { recordable, campuses, praise: true })); }
      return;
    }
    mode = m;
    const cong = m === 'CONG';
    tabTru.classList.toggle('on', !cong); tabCong.classList.toggle('on', cong);
    hero.classList.toggle('praise', cong);
    heroText.textContent = cong ? 'CHỤP ẢNH – GHI NHẬN TUYÊN DƯƠNG' : 'CHỤP ẢNH – GHI NHẬN VI PHẠM';
    lblClass.textContent = cong ? 'Lớp được tuyên dương' : 'Lớp vi phạm';
    lblStudent.textContent = cong ? 'Học sinh được tuyên dương (bỏ trống nếu là tập thể lớp)' : 'Học sinh (nếu xác định được)';
    lblType.textContent = cong ? 'Nội dung tuyên dương' : 'Loại vi phạm';
    fType.setItems(typeItems()); fType.value = ''; pts.textContent = '';
    fType.querySelector('input').placeholder = cong ? 'Gõ để tìm, ví dụ: viec tot, giai nhat' : 'Gõ để tìm lỗi, ví dụ: mu, muon, truy bai';
    submitBtn.textContent = cong ? '📤 GỬI TUYÊN DƯƠNG' : '📤 GỬI GHI NHẬN';
    submitBtn.style.background = cong ? '#ef6c00' : '';
  }
  const timeBox = h('div', { class: 'f' }, h('span', { class: 'small muted' }, 'Ngày giờ ghi nhận: '), timeShow,
    canAdjust ? h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
      const r = await askReason('Điều chỉnh ngày giờ ghi nhận', { label: 'Lý do điều chỉnh (bắt buộc)', min: 5 });
      if (!r) return; adjustReason = r; fTime.hidden = false; fTime.value = nowLocalInput(); timeShow.textContent = 'Điều chỉnh: ' + r;
    } }, 'Điều chỉnh') : '', fTime);
  const submitBtn = h('button', { class: 'btn green block', type: 'button', style: 'min-height:52px;font-size:17px', onclick: submit }, '📤 GỬI GHI NHẬN');

  el.append(h('div', { class: 'seg mode-seg' }, tabTru, tabCong, tabSo, tabTdn), logBox, praiseBox);
  const formCard = h('div', { class: 'card' },
    hero, camInput, libInput,
    h('div', { class: 'actions', style: 'margin:10px 0' }, h('button', { class: 'btn', type: 'button', onclick: () => libInput.click() }, '🖼️ Chọn ảnh từ thư viện (nhiều ảnh)')),
    thumbs,
    h('div', { class: 'grid c2', style: 'margin-top:12px' }, field('Cơ sở', fCampus), field(lblClass, fClass)),
    field(lblStudent, fStudent),
    field(lblType, fType, pts), field('Ghi chú', fNote), timeBox,
    h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Người ghi nhận: ', h('b', {}, u.full_name), ' – ', u.role_label),
    submitBtn, status);
  el.append(formCard);
  setMode(params.mode === 'so-truc' ? 'SO' : params.mode === 'tuyen-duong-nhieu-lop' ? 'TDN' : mode);

  // Hộp thư đi
  const outCard = h('div', { class: 'card' }, h('h2', {}, '📮 Trạng thái gửi trên máy này'));
  const outList = h('div', { class: 'list' });
  outCard.append(outList, h('div', { class: 'small muted' }, 'Bản ghi chỉ được coi là ĐÃ GỬI khi máy chủ xác nhận. Nếu mất mạng, dữ liệu được giữ trên máy và tự gửi lại khi có mạng.'));
  el.append(outCard);
  const mine = h('div', { class: 'card' }, h('h2', {}, '🗂️ Bản ghi của tôi (trên máy chủ)'));
  const mineBody = h('div');
  mine.append(mineBody); el.append(mine);

  const unsub = outbox.subscribe(() => drawOutbox());
  const obs = new MutationObserver(() => { if (!el.isConnected) { unsub(); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });
  await drawOutbox();
  loadMine();

  async function submit() {
    if (busy) return;
    if (!fClass.value) return toast(mode === 'CONG' ? 'Chọn lớp được tuyên dương.' : 'Chọn lớp vi phạm.', 'err');
    if (!fType.value) return toast(mode === 'CONG' ? 'Chọn nội dung tuyên dương.' : 'Chọn loại vi phạm.', 'err');
    if (b.settings.require_evidence === '1' && !images.length) return toast('Cần ít nhất 1 ảnh minh chứng.', 'err');
    busy = true; submitBtn.disabled = true;
    const offline = !navigator.onLine;
    const rec = {
      id: uid() + '-' + Date.now().toString(36), created_at: new Date().toISOString(), state: 'pending', uploaded: [], attempts: 0,
      label: `${mode === 'CONG' ? '🌟 ' : ''}${app.classById(fClass.value)?.name} – ${app.typeById(fType.value)?.name}`,
      form: { class_id: fClass.value, type_id: fType.value, student_id: fStudent.value, note: fNote.value.trim(),
        occurred_at: !fTime.hidden && fTime.value ? fTime.value + ':00+07:00' : new Date().toISOString(), offline: true, adjust_reason: !fTime.hidden ? adjustReason : '' },
      images: images.map(i => ({ name: i.name, mime: i.mime, blob: i.blob, checksum: i.checksum, width: i.width, height: i.height, preview: i.preview, thumb: i.thumb }))
    };
    try { await outbox.put(rec); }
    catch (e) { busy = false; submitBtn.disabled = false; return toast('Không lưu được trên máy: ' + e.message, 'err'); }
    // Đã lưu an toàn trên máy → làm mới biểu mẫu để ghi tiếp
    images = []; thumbs.replaceChildren(); fNote.value = ''; fStudent.value = ''; fTime.hidden = true; adjustReason = ''; timeShow.textContent = 'Tự động theo giờ máy chủ khi gửi';
    if (offline) {
      status.replaceChildren(h('div', { class: 'notice yellow' }, 'Đang mất mạng: bản ghi đã lưu trên máy, CHƯA gửi lên máy chủ. Hệ thống sẽ tự gửi khi có mạng.'));
      busy = false; submitBtn.disabled = false; return;
    }
    // Gửi ngầm: biểu mẫu sẵn sàng ngay cho lần ghi nhận tiếp theo. Chỉ báo "đã lưu" khi máy chủ xác nhận.
    busy = false; submitBtn.disabled = false;
    status.replaceChildren(h('div', { class: 'notice' }, h('span', { class: 'spinner' }), ` Đang gửi "${rec.label}" lên máy chủ… Bạn có thể ghi nhận tiếp, theo dõi ở mục "Trạng thái gửi" bên dưới.`));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    outbox.send(rec.id).then(r => {
      toast(`✔ Đã lưu: ${rec.label} (${r.images.length} ảnh) – CHỜ DUYỆT` + (r.dup ? ' – nghi trùng' : ''), 'ok', 5000);
      if (el.isConnected) { status.replaceChildren(h('div', { class: 'notice green' }, `✔ Máy chủ đã lưu "${rec.label}" và ${r.images.length} ảnh. Trạng thái: CHỜ DUYỆT.`)); loadMine(); }
    }).catch(e => {
      toast(`✖ Chưa gửi được "${rec.label}": ${e.message}. Dữ liệu vẫn giữ trên máy.`, 'err', 8000);
      if (el.isConnected) status.replaceChildren(h('div', { class: 'notice red' }, `✖ Chưa gửi được "${rec.label}": ${e.message} – Dữ liệu vẫn được giữ trên máy, bấm "Gửi lại" bên dưới.`));
    });
  }

  async function drawOutbox() {
    const items = await outbox.list();
    outList.replaceChildren();
    if (!items.length) { outList.append(h('div', { class: 'empty' }, 'Không có bản ghi nào đang chờ trên máy.')); return; }
    for (const r of items.slice(0, 30)) {
      const st = r.state === 'done' ? h('span', { class: 'badge green' }, 'Đã lưu trên máy chủ') : r.state === 'sending' ? h('span', { class: 'badge blue' }, 'Đang gửi')
        : r.state === 'error' ? h('span', { class: 'badge red' }, 'Gửi lỗi') : h('span', { class: 'badge yellow' }, 'Chờ gửi');
      const acts = h('div', { class: 'actions' });
      if (r.state === 'error' || r.state === 'pending') {
        acts.append(h('button', { class: 'btn sm primary', onclick: async () => { try { await outbox.send(r.id); toast('Đã gửi thành công', 'ok'); loadMine(); } catch (e) { toast(e.message, 'err'); } } }, 'Gửi lại'));
        acts.append(h('button', { class: 'btn sm', onclick: async () => {
          const why = await askReason('Bỏ bản ghi chưa gửi?', { label: 'Lý do (ví dụ: chọn sai lớp)', okLabel: 'Bỏ bản ghi', kind: 'red' });
          if (!why) return;
          if (r.incident_id) { try { await app.call('incident.cancel', { incident_id: r.incident_id, reason: why }); } catch (e) { return toast(e.message, 'err'); } }
          await outbox.remove(r.id); drawOutbox();
        } }, 'Bỏ'));
      }
      outList.append(h('div', { class: 'item' }, h('div', { class: 'grow' }, h('b', {}, r.label), h('div', { class: 'small muted' },
        new Date(r.created_at).toLocaleString('vi-VN'), ' · ', `${r.uploaded.length}/${r.images.length} ảnh`, r.stage ? ' · ' + r.stage : '', r.error ? h('div', { class: 'neg' }, r.error) : '')), st, acts));
    }
  }

  async function loadMine() {
    loading(mineBody);
    try {
      const res = await app.call('incident.list', { mine: true, limit: 30 });
      mineBody.replaceChildren(res.items.length ? h('div', { class: 'list' }, res.items.map(i => h('div', { class: 'item' },
        h('div', { class: 'grow' }, h('b', {}, `${i.class_name} – ${i.type_name}`), h('div', { class: 'small muted' }, fmtDateTime(i.occurred_at), ' · ', i.evidence.length + ' ảnh',
          i.approved_points !== '' ? ' · Điểm: ' + signed(i.approved_points) : i.proposed_points !== '' ? ' · Dự kiến: ' + signed(i.proposed_points) : ''),
          i.status === 'YEU_CAU_BO_SUNG' ? h('div', { class: 'notice yellow' }, 'Yêu cầu bổ sung: ' + i.review_reason, ' ', h('button', { class: 'btn sm', onclick: () => supplement(i) }, 'Bổ sung ảnh')) : '',
          i.status === 'BAC_BO' ? h('div', { class: 'small neg' }, 'Lý do: ' + i.review_reason) : ''),
        badge(i.status),
        i.evidence.length ? h('button', { class: 'btn sm', onclick: () => viewEvidence(app, i) }, 'Ảnh') : '')))
        : h('div', { class: 'empty' }, 'Bạn chưa có bản ghi nào.'));
    } catch (e) { errorBox(mineBody, e, loadMine); }
  }

  /** Bổ sung ảnh cho bản ghi bị yêu cầu bổ sung: tải ảnh rồi gửi lại để chờ duyệt. */
  function supplement(inc) {
    const inp = h('input', { type: 'file', accept: 'image/*', multiple: true });
    const info = h('div', { class: 'small muted' });
    modal({ title: 'Bổ sung minh chứng – ' + inc.class_name, body: h('div', {}, inp, info), actions: [{ label: 'Hủy' }, { label: 'Gửi bổ sung', kind: 'green', onClick: async () => {
      if (!inp.files.length) { toast('Chọn ít nhất 1 ảnh', 'err'); return false; }
      for (const f of inp.files) {
        const img = await processImage(f);
        info.textContent = 'Đang gửi ' + f.name + '…';
        const { blobToB64 } = await import('../ui.js');
        await app.call('incident.addEvidence', { incident_id: inc.incident_id, base64: await blobToB64(img.blob), checksum: img.checksum, mime_type: img.mime, filename: img.name,
          width: img.width, height: img.height, preview_base64: img.preview ? await blobToB64(img.preview) : '', thumb_base64: img.thumb ? await blobToB64(img.thumb) : '' }, { timeout: 240000 });
      }
      await app.call('incident.submit', { incident_id: inc.incident_id });
      toast('Đã bổ sung, bản ghi chuyển về CHỜ DUYỆT', 'ok'); loadMine();
    } }] });
  }
}

/** Xem ảnh minh chứng (backend kiểm tra quyền trước khi trả ảnh). */
export async function viewEvidence(app, inc, size = 'preview') {
  const box = h('div', { class: 'viewer' });
  modal({ title: `${inc.class_name} – ${inc.type_name}`, body: box, wide: true });
  for (const ev of inc.evidence) {
    const slot = h('div', { style: 'margin-bottom:12px' }, h('div', { class: 'loading' }, h('span', { class: 'spinner' })));
    box.append(slot);
    try {
      const r = await app.call('evidence.get', { evidence_id: ev.evidence_id, size }, { timeout: 120000 });
      const url = URL.createObjectURL(b64ToBlob(r.base64, r.mime));
      slot.replaceChildren(h('img', { src: url, alt: 'Minh chứng' }), h('div', { class: 'small muted center' }, `${ev.filename} · ${ev.width || '?'}×${ev.height || '?'} · ${ev.evidence_id}`,
        size !== 'full' ? h('button', { class: 'btn ghost sm', onclick: async () => {
          const f = await app.call('evidence.get', { evidence_id: ev.evidence_id, size: 'full' }, { timeout: 180000 });
          slot.querySelector('img').src = URL.createObjectURL(b64ToBlob(f.base64, f.mime));
        } }, 'Xem ảnh gốc') : ''));
    } catch (e) { slot.replaceChildren(h('div', { class: 'notice red' }, e.message)); }
  }
}
