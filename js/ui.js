/** Tiện ích giao diện dùng chung. */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Tạo phần tử: h('button', {class:'btn', onclick}, 'Nhãn') */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}

export function toast(msg, type = 'info', ms = 4000) {
  let box = $('.toasts');
  if (!box) { box = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: 'toast ' + (type === 'ok' ? 'ok' : type === 'err' ? 'err' : type === 'warn' ? 'warn' : '') }, msg);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

export function modal({ title, body, actions = [], wide = false, onClose }) {
  const bg = h('div', { class: 'modal-bg' });
  const close = () => { bg.remove(); onClose && onClose(); };
  const footer = h('footer');
  const m = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' },
    h('header', {}, h('h3', {}, title), h('button', { class: 'btn ghost sm', onclick: close, 'aria-label': 'Đóng' }, '✕')),
    body instanceof Node ? body : h('div', { html: body || '' }), footer);
  for (const a of actions) {
    const b = h('button', { class: 'btn ' + (a.kind || '') }, a.label);
    b.addEventListener('click', async () => {
      if (!a.onClick) return close();
      b.disabled = true;
      try { const r = await a.onClick(); if (r !== false) close(); }
      catch (e) { toast(e.message, 'err'); }
      finally { b.disabled = false; }
    });
    footer.append(b);
  }
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  bg.append(m); document.body.append(bg);
  return { close, el: m };
}

/** Hỏi lý do (bắt buộc với các thao tác quan trọng). Trả về chuỗi hoặc null nếu hủy. */
export function askReason(title, { label = 'Lý do', min = 3, placeholder = '', okLabel = 'Xác nhận', kind = 'primary', extra } = {}) {
  return new Promise(resolve => {
    const ta = h('textarea', { placeholder, 'aria-label': label });
    const err = h('div', { class: 'notice red', hidden: true });
    let done = false;
    const body = h('div', {}, extra || '', h('label', { class: 'f' }, h('span', {}, label), ta), err);
    modal({ title, body, onClose: () => { if (!done) resolve(null); }, actions: [
      { label: 'Hủy' },
      { label: okLabel, kind, onClick: () => {
        const v = ta.value.trim();
        if (v.length < min) { err.hidden = false; err.textContent = 'Cần nhập ít nhất ' + min + ' ký tự.'; return false; }
        done = true; resolve(v);
      } }] });
    setTimeout(() => ta.focus(), 50);
  });
}

export function confirmBox(title, text, okLabel = 'Đồng ý', kind = 'primary') {
  return new Promise(resolve => {
    let done = false;
    modal({ title, body: h('p', {}, text), onClose: () => { if (!done) resolve(false); },
      actions: [{ label: 'Hủy' }, { label: okLabel, kind, onClick: () => { done = true; resolve(true); } }] });
  });
}

export const fmtDate = k => { if (!k) return ''; const p = String(k).substr(0, 10).split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : k; };
export const fmtTime = iso => iso ? String(iso).substr(11, 5) : '';
export const fmtDateTime = iso => iso ? fmtDate(iso) + ' ' + fmtTime(iso) : '';
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WDL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
export const weekdayOf = k => { const p = k.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); };
export const wdShort = k => WD[weekdayOf(k)];
export const wdLabel = k => WDL[weekdayOf(k)];
export function addDays(k, n) { const p = k.split('-'); const d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 864e5); return d.toISOString().substr(0, 10); }
export function todayKey() { const d = new Date(Date.now() + 7 * 36e5); return d.toISOString().substr(0, 10); }
export function nowLocalInput() { const d = new Date(Date.now() + 7 * 36e5); return d.toISOString().substr(0, 16); }

/**
 * Ô chọn giờ kiểu 24 giờ (00–23 : 00–59), hiển thị giống nhau trên mọi máy
 * (ô time có sẵn của trình duyệt có thể hiện SA/CH tùy cài đặt điện thoại).
 * Dùng như một ô nhập: .value = 'HH:MM', .disabled, .hidden.
 */
export function time24(value) {
  const pad = n => String(n).padStart(2, '0');
  const sel = (label, n) => h('select', { 'aria-label': label, style: 'width:auto;min-width:78px' },
    ...Array.from({ length: n }, (_, i) => h('option', { value: pad(i) }, pad(i))));
  const hh = sel('Giờ', 24), mm = sel('Phút', 60);
  const el = h('span', {}, h('span', { style: 'display:inline-flex;gap:6px;align-items:center' }, hh, h('b', {}, ':'), mm, h('span', { class: 'small muted' }, '(24 giờ)')));
  Object.defineProperty(el, 'value', {
    get: () => hh.value + ':' + mm.value,
    set: v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); if (m) { hh.value = pad(+m[1] % 24); mm.value = m[2]; } } });
  Object.defineProperty(el, 'disabled', { get: () => hh.disabled, set: v => { hh.disabled = mm.disabled = !!v; } });
  el.value = value || '07:00';
  return el;
}

/** Ô ngày + giờ 24 giờ, .value = 'YYYY-MM-DDTHH:MM' (thay cho datetime-local). */
export function dateTime24(value) {
  const d = h('input', { type: 'date', style: 'width:auto' });
  const t = time24('07:00');
  const el = h('span', {}, h('span', { style: 'display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap' }, d, t));
  Object.defineProperty(el, 'value', {
    get: () => d.value ? d.value + 'T' + t.value : '',
    set: v => { const s = String(v || ''); d.value = s.slice(0, 10); if (s.length >= 16) t.value = s.slice(11, 16); } });
  Object.defineProperty(el, 'disabled', { get: () => d.disabled, set: v => { d.disabled = t.disabled = !!v; } });
  if (value) el.value = value;
  return el;
}
export const signed = v => (v > 0 ? '+' : '') + v;

export const STATUS = {
  NHAP: ['Nháp', ''], CHO_DUYET: ['Chờ duyệt', 'yellow'], DA_DUYET: ['Đã duyệt', 'green'], BAC_BO: ['Bác bỏ', 'red'],
  YEU_CAU_BO_SUNG: ['Cần bổ sung', 'yellow'], DA_GOP: ['Đã gộp', ''], DA_HUY: ['Đã hủy', ''],
  MOI: ['Mới', 'blue'], DANG_XU_LY: ['Đang xử lý', 'yellow'], DA_GIAI_QUYET: ['Đã giải quyết', 'green'], DA_DONG: ['Đã đóng', ''],
  OPEN: ['Đang mở', 'blue'], LOCKED: ['Đã khóa', 'green'], PHAN_CONG: ['Đã phân công', 'blue'], HOAN_THANH: ['Hoàn thành', 'green'], DOI_LICH: ['Đã đổi lịch', 'yellow'],
  ACTIVE: ['Hoạt động', 'green'], VOID: ['Đã hủy', 'red']
};
export function badge(status) { const s = STATUS[status] || [status, '']; return h('span', { class: 'badge ' + s[1] }, s[0]); }

/** Khung chờ dạng "xương" (skeleton) – cảm giác tải nhanh hơn vòng quay. */
export function loading(el, text = 'Đang tải dữ liệu…') {
  el.replaceChildren(h('div', { class: 'skel-wrap', 'aria-busy': 'true', 'aria-label': text },
    h('div', { class: 'skel-row' }, h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' })),
    h('div', { class: 'skel skel-card' }), h('div', { class: 'skel skel-line' }), h('div', { class: 'skel skel-line short' }),
    h('div', { class: 'loading small' }, h('span', { class: 'spinner sm' }), ' ', text)));
}

/** Thư viện nặng chỉ tải khi cần (không chặn lúc mở ứng dụng). */
const LIBS = {
  JSZip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  XLSX: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  Chart: 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  QRCode: 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  jsQR: 'https://cdnjs.cloudflare.com/ajax/libs/jsqr/1.4.0/jsQR.min.js'
};
const libLoads = {};
export function lib(name) {
  if (window[name]) return Promise.resolve(window[name]);
  return libLoads[name] || (libLoads[name] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = LIBS[name]; s.async = true;
    s.onload = () => window[name] ? resolve(window[name]) : reject(new Error('Không tải được thư viện ' + name));
    s.onerror = () => { delete libLoads[name]; reject(new Error('Không tải được thư viện ' + name + ' (kiểm tra mạng rồi thử lại).')); };
    document.head.append(s);
  }));
}
export function errorBox(el, err, retry) {
  el.replaceChildren(h('div', { class: 'notice red' }, err.message || String(err), ' ', retry ? h('button', { class: 'btn sm', onclick: retry }, 'Thử lại') : ''));
}

export function options(list, { value = 'value', label = 'label', selected, empty } = {}) {
  const out = [];
  if (empty !== undefined) out.push(h('option', { value: '' }, empty));
  for (const o of list) {
    const v = typeof o === 'object' ? o[value] : o, l = typeof o === 'object' ? (typeof label === 'function' ? label(o) : o[label]) : o;
    out.push(h('option', { value: v, selected: String(v) === String(selected) }, l));
  }
  return out;
}

/**
 * Ô chọn cơ sở: cơ sở chính lên đầu và là mặc định, "Toàn trường" xuống cuối.
 * Người chỉ phụ trách cơ sở khác thì mặc định là cơ sở của họ. selected: '' = Toàn trường, bỏ trống = mặc định.
 */
export function campusOptions(app, { all = 'Toàn trường', selected } = {}) {
  const b = app.boot, u = app.user, sub = c => /phân hiệu/i.test(c.name) ? 1 : 0;
  const list = [...b.campuses].sort((x, y) => sub(x) - sub(y));
  const mine = u.allScope || u.perms.includes('*') ? list
    : list.filter(c => u.campusIds.includes(c.campus_id) || b.classes.some(k => k.campus_id === c.campus_id && u.classIds.includes(k.class_id)));
  const def = selected ?? (mine[0] || list[0])?.campus_id;
  return options([...list, { campus_id: '', name: all }], { value: 'campus_id', label: 'name', selected: def });
}
/** Các tháng của năm học (giá trị 'YYYY-MM'), từ tháng đầu năm đến tháng hiện tại; future: đến hết năm học. Mặc định tháng hiện tại. */
export function monthOptions(app, { future = false, empty } = {}) {
  const now = (app.boot.today || todayKey()).slice(0, 7), ks = app.boot.weeks.flatMap(w => [w.start_date.slice(0, 7), w.end_date.slice(0, 7)]).sort();
  const last = future && ks.length && ks[ks.length - 1] > now ? ks[ks.length - 1] : now, list = [];
  for (let m = ks.length && ks[0] < now ? ks[0] : now; m <= last; m = addDays(m + '-01', 32).slice(0, 7)) list.push({ value: m, label: `Tháng ${+m.slice(5)}/${m.slice(0, 4)}` });
  return options(list, { selected: empty === undefined ? now : undefined, empty });
}
/** Ngày đầu và ngày cuối của tháng 'YYYY-MM'. */
export const monthRange = m => ({ from: m + '-01', to: addDays(addDays(m + '-01', 32).slice(0, 7) + '-01', -1) });
export function field(label, input, hint) { return h('label', { class: 'f' }, h('span', {}, label), input, hint ? h('div', { class: 'small muted' }, hint) : ''); }

/** Bảng dữ liệu. cols: [{label, key | render(row), num:true, cls}] */
export function table(cols, rows, { empty = 'Không có dữ liệu.', onRow } = {}) {
  if (!rows.length) return h('div', { class: 'empty' }, empty);
  const thead = h('thead', {}, h('tr', {}, cols.map(c => h('th', { class: c.num ? 'num' : '' }, c.label))));
  const tbody = h('tbody', {}, rows.map((r, i) => {
    const tr = h('tr', { class: onRow ? 'click' : '' }, cols.map(c => {
      const v = c.render ? c.render(r, i) : r[c.key];
      return h('td', { class: (c.num ? 'num ' : '') + (c.cls || '') }, v instanceof Node ? v : (v ?? ''));
    }));
    if (onRow) tr.addEventListener('click', () => onRow(r));
    return tr;
  }));
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, thead, tbody));
}

export function download(blob, filename) {
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function b64ToBlob(b64, mime) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: mime });
}

export function blobToB64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const a = crypto.getRandomValues(new Uint8Array(16)); return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Đọc tệp Excel/CSV bằng SheetJS, trả về mảng đối tượng theo dòng tiêu đề. */
/** raw: true → ô ngày trả về số ngày của Excel (không phụ thuộc định dạng hiển thị). */
export async function readSheetFile(file, { raw = false } = {}) {
  await lib('XLSX');
  // CSV/TXT: giữ nguyên chữ – nếu không thư viện hiểu "04/12/2026" theo kiểu Mỹ (tháng/ngày) thành 12/04/2026
  const text = /\.(csv|txt)$/i.test(file.name || '');
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false, raw: text });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return window.XLSX.utils.sheet_to_json(ws, { defval: '', raw });
}

/** Ánh xạ tiêu đề cột tiếng Việt/tiếng Anh sang khóa chuẩn. */
export function mapColumns(rows, map) {
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
  return rows.map(r => {
    const o = {};
    for (const [k, v] of Object.entries(r)) {
      const n = norm(k);
      for (const [key, aliases] of Object.entries(map)) if (aliases.some(a => norm(a) === n)) o[key] = typeof v === 'string' ? v.trim() : v;
    }
    return o;
  }).filter(o => Object.values(o).some(v => v !== '' && v != null));
}

export function devNote(text = 'Đang phát triển') { return h('span', { class: 'dev' }, text); }

/** Bỏ dấu tiếng Việt để tìm kiếm: "thieu mu" khớp "Thiếu mũ trắng". */
export const fold = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/**
 * Ô chọn có tìm nhanh: gõ vài chữ (có dấu hoặc không) để lọc danh sách rồi chạm chọn.
 * items: [{value, label, sub?}]. Phần tử trả về có thuộc tính .value và phát sự kiện 'change' như <select>.
 */
export function searchSelect({ items = [], placeholder = 'Gõ để tìm…', emptyLabel = '', maxShow = 60 } = {}) {
  let list = items, value = '';
  const input = h('input', { type: 'search', placeholder, autocomplete: 'off', class: 'ss-input', enterkeyhint: 'search' });
  const panel = h('div', { class: 'ss-panel', hidden: true });
  const wrap = h('div', { class: 'ss' }, input, panel);
  const labelOf = v => (list.find(i => i.value === v) || {}).label || '';
  const pick = it => { value = it ? it.value : ''; input.value = it ? it.label : ''; panel.hidden = true; input.blur(); wrap.dispatchEvent(new Event('change')); };
  const render = () => {
    const words = fold(input.value).trim().split(/\s+/).filter(Boolean);
    const match = list.filter(it => { const t = fold(it.label + ' ' + (it.sub || '')); return words.every(w => t.includes(w)); }).slice(0, maxShow);
    // preventDefault: ô nằm trong <label>, không để nhãn kéo con trỏ về ô nhập rồi mở lại danh sách
    const opt = (it, text, sub, cls) => h('div', { class: 'ss-opt ' + (cls || ''), onclick: e => { e.preventDefault(); pick(it); } }, h('div', {}, text), sub ? h('div', { class: 'small muted' }, sub) : '');
    panel.replaceChildren(
      ...(emptyLabel ? [opt(null, emptyLabel, '', 'muted')] : []),
      ...match.map(it => opt(it, it.label, it.sub, it.value === value ? 'on' : '')),
      ...(match.length ? [] : [h('div', { class: 'ss-opt muted' }, 'Không tìm thấy')]));
    panel.hidden = false;
  };
  input.addEventListener('focus', () => { input.select(); render(); });
  input.addEventListener('input', render);
  input.addEventListener('blur', () => setTimeout(() => { panel.hidden = true; input.value = labelOf(value); }, 250));
  Object.defineProperty(wrap, 'value', { get: () => value, set: v => { value = v || ''; input.value = labelOf(value); } });
  wrap.setItems = its => { list = its; if (!list.some(i => i.value === value)) value = ''; input.value = labelOf(value); };
  return wrap;
}
