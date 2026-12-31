import { call, callSWR, clearSWR, setToken, hasToken, setAuthLostHandler, isMock, setLocalHooks, LOCAL_SKIP, setTokenPending } from './api.js';
import * as fb from './fbmode.js';
import { $, h, toast, loading, errorBox, modal, confirmBox, lib } from './ui.js';
import * as outbox from './queue.js';

const CFG = window.GTS_CONFIG || {};

/** 12 tab chức năng. perms: chỉ để ẩn/hiện; quyền thật được kiểm tra ở backend. */
export const TABS = [
  { id: 'tong-quan', n: 1, title: 'Tổng quan', ic: '🏠', mod: 'overview', perms: ['dashboard.view', 'dashboard.own', 'dashboard.class', 'incident.review'] },
  { id: 'ghi-nhan', n: 2, title: 'Ghi nhận vi phạm – Tuyên dương', short: 'Ghi nhận', ic: '📷', mod: 'record', perms: ['incident.create'] },
  { id: 'kiem-tra', n: 3, title: 'Kiểm tra nề nếp', short: 'Kiểm tra', ic: '✅', mod: 'checks', perms: ['check.create', 'check.view'] },
  { id: 'lich-truc', n: 4, title: 'Lịch trực ban', ic: '🗓️', mod: 'duty', perms: ['duty.view', 'duty.view.own', 'duty.manage'] },
  { id: 'duyet', n: 5, title: 'Duyệt minh chứng', ic: '🛡️', mod: 'review', perms: ['incident.review'] },
  { id: 'bang-diem', n: 6, title: 'Bảng điểm thi đua', short: 'Thi đua', ic: '📊', mod: 'scores', perms: ['score.view', 'score.view.class', 'incident.review'] },
  { id: 'xep-hang', n: 7, title: 'Xếp hạng – Khen thưởng', ic: '🏆', mod: 'ranking', perms: ['rank.view', 'score.view'] },
  { id: 'ho-so', n: 8, title: 'Hồ sơ lớp – Học sinh', ic: '👥', mod: 'profiles', perms: ['student.view', 'student.view.class', 'admin.data'] },
  { id: 'thong-ke', n: 9, title: 'Thống kê – Báo cáo AI', ic: '📈', mod: 'stats', perms: ['stats.view', 'incident.review'] },
  { id: 'thong-bao', n: 10, title: 'Thông báo – Phản hồi', ic: '🔔', mod: 'notices', perms: ['notify.view'] },
  { id: 'xuat', n: 11, title: 'Xuất báo cáo Excel', ic: '📤', mod: 'export', perms: ['export.create'] },
  { id: 'quan-tri', n: 12, title: 'Quản trị – Cài đặt', ic: '⚙️', mod: 'admin', perms: ['admin.config', 'admin.users'] },
  { id: 'sao-do', n: 13, title: 'Hoạt động Sao đỏ', ic: '🚩', mod: 'redstar', perms: ['admin.users'] },
  { id: 'hanh-trinh', n: 14, title: 'Hành trình sửa lỗi', short: 'Hành trình', ic: '🧭', mod: 'journey', perms: ['incident.review', 'incident.view', 'incident.view.class'] }
];

export const app = {
  boot: null, user: null, params: {},
  can(p) { const u = this.user; if (!u) return false; if (u.perms.includes('*')) return true; return (Array.isArray(p) ? p : [p]).some(x => u.perms.includes(x)); },
  call, callSWR,
  nav(id, params = {}) { this.params = params; if (location.hash !== '#/' + id) location.hash = '#/' + id; else render(); },
  classById(id) { return this.boot.classes.find(c => c.class_id === id); },
  typeById(id) { return this.boot.types.find(t => t.type_id === id); },
  campusName(id) { const c = this.boot.campuses.find(x => x.campus_id === id); return c ? c.name : ''; },
  weekLabel(w) { return w ? `Tuần ${w.week_no} (${w.start_date.substr(8, 2)}/${w.start_date.substr(5, 2)} – ${w.end_date.substr(8, 2)}/${w.end_date.substr(5, 2)})` : ''; },
  async reloadBoot() {
    let b;
    for (let i = 0; ; i++) {
      try { b = await call('app.bootstrap'); if (!validBoot(b)) throw Object.assign(new Error('Máy chủ trả dữ liệu chưa đầy đủ. Hãy thử lại.'), { code: 'BAD_RESPONSE' }); break; }
      catch (e) { if (e.code !== 'BAD_RESPONSE' || i >= 2) throw e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
    }
    this.boot = b; this.user = b.user; saveBoot(b); return b;
  },
  visibleTabs() { return TABS.filter(t => this.can(t.perms)); },
  /** Các nhóm thi đua (ví dụ: Lớp chọn, Đại trà) theo thứ tự xuất hiện trong danh sách lớp. */
  groups() { return [...new Set((this.boot?.classes || []).map(c => c.comp_group).filter(Boolean))]; }
};
window.GTS_APP = app;

const root = $('#app');

/* Dữ liệu khởi động (lớp, lỗi, tuần…) được lưu trên máy để lần sau mở ứng dụng hiện ngay, rồi cập nhật ngầm từ máy chủ. */
const BOOT_KEY = 'gts_boot';
/** Dữ liệu khởi động phải có người dùng, danh sách lớp và cài đặt; thiếu thì bỏ, tải lại từ máy chủ. */
function validBoot(b) { return !!(b && b.user && b.user.role && Array.isArray(b.classes) && b.settings); }
function saveBoot(b) { try { localStorage.setItem(BOOT_KEY, JSON.stringify({ at: Date.now(), boot: b })); } catch { /* bỏ qua */ } }
function loadBoot() { try { const x = JSON.parse(localStorage.getItem(BOOT_KEY) || 'null'); return x && Date.now() - x.at < 60 * 864e5 && validBoot(x.boot) ? x.boot : null; } catch { return null; } }
function clearBoot() { try { localStorage.removeItem(BOOT_KEY); } catch { /* bỏ qua */ } clearSWR(); }

/* ---------- Cài ứng dụng lên màn hình chính (chạy toàn màn hình như ứng dụng thường) ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; document.querySelectorAll('.install-btn').forEach(b => { b.hidden = false; }); });
addEventListener('appinstalled', () => { installEvt = null; document.querySelectorAll('.install-btn').forEach(b => { b.hidden = true; }); toast('✔ Đã cài ứng dụng. Lần sau mở bằng biểu tượng Giao Tiến Smart trên màn hình chính.', 'ok', 6000); });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMobile = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || isIOS();

async function installApp() {
  if (installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    installEvt = null;
    if (r && r.outcome === 'accepted') return;
  }
  const steps = isIOS()
    ? ['Mở trang này bằng Safari (không dùng Zalo/Facebook).', 'Bấm nút Chia sẻ ⬆️ ở thanh dưới cùng.', 'Chọn "Thêm vào MH chính" (Add to Home Screen).', 'Bấm "Thêm". Biểu tượng Giao Tiến Smart sẽ xuất hiện trên màn hình chính.']
    : ['Mở trang này bằng Chrome (không dùng Zalo/Facebook).', 'Bấm nút ⋮ ở góc trên bên phải.', 'Chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính".', 'Bấm "Cài đặt". Biểu tượng Giao Tiến Smart sẽ xuất hiện trên màn hình chính.'];
  modal({ title: '📲 Cài Giao Tiến Smart lên điện thoại', body: h('div', {},
    h('ol', {}, steps.map(s => h('li', { style: 'margin-bottom:6px' }, s))),
    h('div', { class: 'notice green' }, 'Sau khi cài: bấm biểu tượng là vào thẳng, không phải gõ địa chỉ và không phải đăng nhập lại (phiên đăng nhập tự gia hạn khi dùng thường xuyên).')),
    actions: [{ label: 'Đã hiểu', kind: 'primary' }] });
}
function installBtn(cls) {
  return h('button', { class: 'install-btn ' + (cls || ''), hidden: isStandalone() || (!installEvt && !isMobile()), onclick: installApp }, h('span', { class: 'ic' }, '📲'), 'Cài ứng dụng');
}
/** Gợi ý cài ứng dụng một lần trên điện thoại (chưa cài, chưa từng bấm "Để sau"). */
function maybeSuggestInstall() {
  if (isStandalone() || !isMobile()) return;
  try { if (localStorage.getItem('gts_install_later')) return; } catch { return; }
  if (document.querySelector('.install-bar')) return;
  const bar = h('div', { class: 'update-bar install-bar', style: 'white-space:normal;flex-wrap:wrap;justify-content:center;text-align:center;width:calc(100% - 24px);max-width:520px;border-radius:16px;padding:10px 12px' },
    h('span', { style: 'flex-basis:100%' }, '📲 Cài Giao Tiến Smart lên màn hình chính để mở nhanh như ứng dụng.'),
    h('button', { class: 'btn sm primary', onclick: () => { bar.remove(); installApp(); } }, 'Cài ngay'),
    h('button', { class: 'btn sm ghost', onclick: () => { bar.remove(); try { localStorage.setItem('gts_install_later', '1'); } catch { /* bỏ qua */ } } }, 'Để sau'));
  document.body.append(bar);
}

async function logoutAll() {
  if (!await confirmBox('Đăng xuất khỏi mọi thiết bị?', 'Tất cả điện thoại, máy tính đang đăng nhập tài khoản này (kể cả máy này) sẽ phải đăng nhập lại. Dùng khi bị mất điện thoại hoặc nghi lộ tài khoản.', 'Đăng xuất tất cả', 'red')) return;
  try { await call('auth.logoutAll'); } catch (e) { if (e.code !== 'AUTH_REQUIRED') return toast(e.message, 'err'); }
  setToken(''); clearBoot(); fb.logout();
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  toast('Đã đăng xuất khỏi mọi thiết bị.', 'ok');
  showLogin();
}

async function start() {
  setAuthLostHandler(() => { clearBoot(); fb.logout(); toast('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'warn'); showLogin(); });
  // Chế độ Firestore (thử nghiệm song song): bật riêng máy này bằng ?fb=1, tắt bằng ?fb=0
  if (!isMock() && fb.isEnabled()) {
    fb.init();
    setLocalHooks(async (a, p) => { const r = await fb.tryLocal(a, p); return r === fb.SKIP ? LOCAL_SKIP : r; }, fb.noteRemote);
    if (fb.justEnabled()) {
      setToken(''); clearBoot(); history.replaceState(null, '', location.pathname + location.hash);
      toast('Đã bật chế độ Firestore (thử nghiệm). Vui lòng đăng nhập lại một lần.', 'ok', 6000);
    }
  }
  if ('serviceWorker' in navigator && !isMock() && location.protocol === 'https:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    // Có phiên bản giao diện mới: mời tải lại (không tự tải lại để không mất dữ liệu đang nhập)
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) showUpdateBar(); });
  }
  window.onhashchange = () => qrFromHash();
  if (qrFromHash()) return;
  if (!hasToken()) return showLogin();
  const cached = loadBoot();
  if (cached) {
    // Mở ngay bằng dữ liệu đã lưu; quyền thật vẫn do máy chủ kiểm tra ở mỗi thao tác
    app.boot = cached; app.user = cached.user;
    try { renderShell(); }
    catch (e) { console.error('Dữ liệu đã lưu không dùng được – tải lại:', e); clearBoot(); app.boot = null; app.user = null; return start2(); }
    const before = JSON.stringify(cached.user), tb = performance.now();
    app.reloadBoot().then(b => {
      fb.noteTiming('Mở ứng dụng – cập nhật dữ liệu khởi động', performance.now() - tb);
      if (JSON.stringify(b.user) !== before) renderShell(); // đổi quyền/phạm vi → dựng lại menu
      else refreshTopbar();
    }).catch(e => { if (e.code !== 'AUTH_REQUIRED') toast('Đang dùng dữ liệu đã lưu trên máy – chưa cập nhật được từ máy chủ.', 'warn', 4000); });
    return;
  }
  return start2();
}

/** Chưa có (hoặc đã bỏ) dữ liệu lưu trên máy: chờ máy chủ rồi mới dựng giao diện. */
async function start2() {
  loading(root, 'Đang kết nối máy chủ…');
  try { await app.reloadBoot(); renderShell(); }
  catch (e) {
    if (e.code === 'AUTH_REQUIRED') return;
    errorBox(root, e, () => start2());
  }
}

function showUpdateBar() {
  if (document.querySelector('.update-bar')) return;
  document.body.append(h('div', { class: 'update-bar' }, '✨ Đã có phiên bản mới của ứng dụng.',
    h('button', { class: 'btn sm primary', onclick: () => location.reload() }, 'Cập nhật ngay')));
}

function refreshTopbar() {
  const y = document.querySelector('.topbar .year'), b = app.boot;
  if (y) y.textContent = 'Năm học ' + (b.year ? b.year.name : '—') + (b.current_week ? ' · ' + app.weekLabel(b.current_week) : '');
}

/** Tải sẵn mã các trang khi máy rảnh để chuyển trang không phải chờ. */
function prefetchTabs() {
  const go = () => app.visibleTabs().forEach(t => import(`./tabs/${t.mod}.js`).catch(() => {}));
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
}

function showLogin(message) {
  app.user = null;
  const msg = h('div', { class: 'notice red', hidden: !message }, message || '');
  const btnBox = h('div', { id: 'gbtn', style: 'display:flex;justify-content:center;min-height:44px' });
  // Đăng nhập bằng tên đăng nhập + mật khẩu (Sao đỏ: sd6a1, sd6a2…)
  const uname = h('input', { type: 'text', placeholder: 'Tên đăng nhập, ví dụ: sd6a1, gv6a1', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const pw = h('input', { type: 'password', placeholder: 'Mật khẩu (6 chữ số)', autocomplete: 'current-password', inputmode: 'numeric', maxlength: 20 });
  const pwForm = h('form', { class: 'pw-login', onsubmit: e => { e.preventDefault(); doPasswordLogin(uname.value, pw.value, msg); } },
    uname, pw, h('button', { class: 'btn primary block', type: 'submit' }, 'Đăng nhập'));
  const card = h('div', { class: 'login' }, h('div', { class: 'card' },
    h('img', { src: 'icons/icon.svg', width: 72, height: 72, alt: '' }),
    h('div', { class: 'muted small' }, 'TRƯỜNG THCS GIAO TIẾN'),
    h('h1', {}, 'GIAO TIẾN SMART'),
    h('div', { class: 'muted' }, 'Hệ thống quản lý nề nếp Liên đội'),
    msg,
    h('button', { class: 'btn primary block qr-scan-btn', style: 'margin-top:16px', type: 'button', onclick: () => scanQrLogin(msg) }, '📷 Quét mã QR đăng nhập'),
    h('div', { class: 'or-line small muted' }, 'hoặc'),
    h('p', { class: 'small muted' }, 'Sao đỏ, giáo viên chủ nhiệm: đăng nhập bằng tên đăng nhập và mật khẩu được cấp.'),
    pwForm,
    h('div', { class: 'or-line small muted' }, 'hoặc – đăng nhập bằng tài khoản Google đã được cấp quyền'),
    btnBox));
  root.replaceChildren(card);
  if (isMock()) return mockLogin(btnBox, msg);
  if (!CFG.GOOGLE_CLIENT_ID) { msg.hidden = false; msg.textContent = 'Chưa cấu hình GOOGLE_CLIENT_ID trong config.js.'; return; }
  const init = () => {
    google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: r => doLogin(r.credential, msg), auto_select: true, ux_mode: 'popup', use_fedcm_for_prompt: true });
    google.accounts.id.renderButton(btnBox, { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill', locale: 'vi' });
    google.accounts.id.prompt();
  };
  if (window.google?.accounts?.id) init();
  else { let n = 0; const t = setInterval(() => { if (window.google?.accounts?.id) { clearInterval(t); init(); } else if (++n > 50) { clearInterval(t); msg.hidden = false; msg.textContent = 'Không tải được dịch vụ đăng nhập Google. Kiểm tra mạng.'; } }, 200); }
}

/** Quét mã QR đăng nhập bằng camera ngay trong ứng dụng (dùng được cả khi đã cài lên màn hình chính).
 *  Ưu tiên BarcodeDetector có sẵn của trình duyệt; không có thì tải jsQR. */
async function scanQrLogin(msg) {
  if (!navigator.mediaDevices?.getUserMedia) return toast('Máy này không mở được camera. Hãy dùng ứng dụng camera của điện thoại để quét.', 'warn');
  const video = h('video', { playsinline: '', muted: '', autoplay: '', style: 'width:100%;border-radius:14px;background:#000;aspect-ratio:1/1;object-fit:cover' });
  video.muted = true; video.setAttribute('playsinline', '');
  const note = h('div', { class: 'small muted', style: 'text-align:center;margin-top:8px' }, 'Đưa mã QR vào giữa khung hình');
  let stream = null, timer = 0, done = false;
  const stop = () => { done = true; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); };
  const m = modal({ title: 'Quét mã QR', body: h('div', {}, video, note), actions: [{ label: 'Đóng' }], onClose: stop });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    if (done) return stop();
    video.srcObject = stream; await video.play();
  } catch (e) {
    m.close();
    return toast(e && e.name === 'NotAllowedError' ? 'Chưa cho phép dùng camera. Bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép rồi thử lại.' : 'Không mở được camera.', 'err');
  }
  let detect;
  if ('BarcodeDetector' in window) {
    try { const bd = new window.BarcodeDetector({ formats: ['qr_code'] }); detect = async () => ((await bd.detect(video))[0] || {}).rawValue; } catch (e) { detect = null; }
  }
  if (!detect) {
    try {
      const jsQR = await lib('jsQR');
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      detect = async () => {
        const w = video.videoWidth, hh = video.videoHeight; if (!w) return null;
        const s = Math.min(1, 640 / Math.max(w, hh)); cv.width = w * s | 0; cv.height = hh * s | 0;
        cx.drawImage(video, 0, 0, cv.width, cv.height);
        const r = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
        return r && r.data;
      };
    } catch (e) { m.close(); return toast(e.message, 'err'); }
  }
  const tick = async () => {
    if (done) return;
    let text = null; try { text = await detect(); } catch (e) { /* khung hình chưa sẵn sàng */ }
    const key = text && (String(text).match(/[#&?]qr=([0-9a-f]{64})/i) || String(text).match(/^([0-9a-f]{64})$/i) || [])[1];
    if (key) { if (navigator.vibrate) navigator.vibrate(80); m.close(); doQrLogin(key); return; }
    if (text) note.textContent = 'Đây không phải mã đăng nhập GIAO TIẾN SMART.';
    timer = setTimeout(tick, 250);
  };
  tick();
}

/** Đăng nhập thử nghiệm: chỉ có khi chạy mô phỏng trên localhost. */
function mockLogin(box, msg) {
  const sel = h('select', {}, (window.GTS_MOCK_USERS || []).map(u => h('option', { value: u.email }, `${u.label} – ${u.email}`)));
  box.replaceChildren(h('div', { style: 'width:100%' }, h('div', { class: 'notice yellow' }, 'CHẾ ĐỘ KIỂM THỬ CỤC BỘ (backend mô phỏng)'), sel,
    h('button', { class: 'btn primary block', style: 'margin-top:8px', onclick: () => doLogin(window.GAS_MOCK.token(sel.value, sel.selectedOptions[0].textContent.split(' – ')[0]), msg) }, 'Đăng nhập thử')));
}

/**
 * Đăng nhập: máy chủ cũ (Apps Script, ~3–5 giây) và Firebase (~1 giây) CHẠY SONG SONG.
 * Chế độ Firestore đã sẵn sàng → vào ứng dụng ngay; đăng nhập máy chủ cũ hoàn tất ở nền
 * (lệnh gửi máy chủ cũ tự chờ – api.setTokenPending). Máy chủ cũ từ chối → đăng xuất, báo lỗi như cũ.
 */
async function login(action, payload, fbCred, msg) {
  loading(msg); msg.hidden = false; msg.className = 'notice';
  const t0 = performance.now(), fbP = fb.afterLogin(fbCred);
  const oldP = call(action, payload).then(r => { fb.noteTiming('Đăng nhập máy chủ cũ', performance.now() - t0); setToken(r.token); return r; });
  await fbP;
  if (fb.isActive()) {
    setTokenPending(oldP);
    oldP.catch(e => { setToken(''); clearBoot(); fb.logout(); showLogin(e.message); });
    const t1 = performance.now(); await app.reloadBoot(); fb.noteTiming('Dữ liệu khởi động', performance.now() - t1);
    fb.noteTiming('Vào ứng dụng (tổng)', performance.now() - t0);
    return;
  }
  try { await oldP; } catch (e) { fb.logout(); throw e; }
  const t1 = performance.now(); await app.reloadBoot(); fb.noteTiming('Dữ liệu khởi động', performance.now() - t1);
}

async function doLogin(idToken, msg) {
  try {
    await login('auth.login', { idToken }, { googleIdToken: idToken }, msg);
    renderShell();
    toast('Xin chào ' + app.user.full_name, 'ok');
  } catch (e) { msg.className = 'notice red'; msg.textContent = e.message; }
}

/** Đăng nhập nhanh bằng mã QR: địa chỉ dạng …/#qr=<mã 64 ký tự>. Có mã → xóa khỏi thanh địa chỉ rồi đăng nhập, trả true. */
function qrFromHash() {
  const qr = (location.hash.match(/[#&]qr=([0-9a-f]{64})/i) || [])[1];
  if (!qr) return false;
  history.replaceState(null, '', location.pathname + location.search);
  doQrLogin(qr);
  return true;
}

async function doQrLogin(key) {
  const msg = h('div', { class: 'notice' });
  root.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'card' },
    h('img', { src: 'icons/icon.svg', width: 72, height: 72, alt: '' }), h('h1', {}, 'GIAO TIẾN SMART'), msg)));
  setToken(''); clearBoot();
  try {
    await login('auth.qrLogin', { key }, {}, msg);
    renderShell();
    toast('Xin chào ' + app.user.full_name, 'ok');
  } catch (e) { showLogin(e.message); }
}

async function doPasswordLogin(username, password, msg) {
  if (!username.trim() || !password) { msg.hidden = false; msg.className = 'notice red'; msg.textContent = 'Nhập tên đăng nhập và mật khẩu.'; return; }
  try {
    await login('auth.passwordLogin', { username: username.trim(), password }, { username: username.trim(), password }, msg);
    renderShell();
    if (!app.user.must_change_pw) toast('Xin chào ' + app.user.full_name, 'ok');
  } catch (e) { msg.className = 'notice red'; msg.textContent = e.message; }
}

/** Đổi mật khẩu (6 chữ số). forced = lần đăng nhập đầu: không dùng được chức năng nào cho tới khi đổi xong. */
function changePasswordForm(forced, onDone) {
  const msg = h('div', { class: 'notice red', hidden: true });
  const mk = ph => h('input', { type: 'password', inputmode: 'numeric', maxlength: 6, pattern: '\\d{6}', placeholder: ph, autocomplete: 'new-password' });
  const oldPw = mk(forced ? 'Mật khẩu hiện tại (123456)' : 'Mật khẩu hiện tại'), p1 = mk('Mật khẩu mới – 6 chữ số'), p2 = mk('Nhập lại mật khẩu mới');
  oldPw.autocomplete = 'current-password';
  const err = t => { msg.hidden = false; msg.className = 'notice red'; msg.textContent = t; };
  const form = h('form', { class: 'pw-login', onsubmit: async e => {
    e.preventDefault();
    if (!/^\d{6}$/.test(p1.value)) return err('Mật khẩu mới phải gồm đúng 6 chữ số.');
    if (p1.value === '123456') return err('Không được dùng lại mật khẩu ban đầu 123456.');
    if (p1.value !== p2.value) return err('Hai lần nhập mật khẩu mới không giống nhau.');
    try {
      loading(msg); msg.hidden = false; msg.className = 'notice';
      await call('auth.changePassword', { old_password: oldPw.value, new_password: p1.value });
      toast('Đã đổi mật khẩu. Hãy ghi nhớ mật khẩu mới.', 'ok', 5000);
      onDone();
    } catch (er) { err(er.message); }
  } }, msg, oldPw, p1, p2, h('button', { class: 'btn primary block', type: 'submit' }, 'Đổi mật khẩu'));
  return form;
}

function showForceChangePassword() {
  const u = app.user;
  root.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'card' },
    h('img', { src: 'icons/icon.svg', width: 56, height: 56, alt: '' }),
    h('h1', {}, 'Đổi mật khẩu'),
    h('div', { class: 'muted' }, `${u.full_name} · ${u.username}`),
    h('p', { class: 'small muted' }, 'Đây là lần đăng nhập đầu tiên. Hãy đặt mật khẩu mới gồm 6 chữ số (khác 123456) và ghi nhớ để dùng cho các lần sau.'),
    changePasswordForm(true, async () => { await app.reloadBoot(); renderShell(); toast('Xin chào ' + app.user.full_name, 'ok'); }),
    h('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: logout }, '↩ Đăng xuất'))));
}

function openChangePassword() {
  const m = modal({ title: '🔑 Đổi mật khẩu', body: changePasswordForm(false, () => m.close()) });
}

export async function logout() {
  try { await call('auth.logout'); } catch { /* bỏ qua */ }
  setToken(''); clearBoot(); fb.logout();
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
  showLogin();
}

function renderShell() {
  const b = app.boot, u = app.user;
  if (u.must_change_pw) return showForceChangePassword();
  const net = h('span', { class: 'netbadge' + (navigator.onLine ? '' : ' off') }, navigator.onLine ? 'Trực tuyến' : 'Mất mạng');
  addEventListener('online', () => { net.className = 'netbadge'; net.textContent = 'Trực tuyến'; });
  addEventListener('offline', () => { net.className = 'netbadge off'; net.textContent = 'Mất mạng'; });
  const top = h('header', { class: 'topbar' },
    h('div', { class: 'logo' }, h('img', { src: 'icons/icon.svg', alt: '' })),
    h('div', { class: 'titles' }, h('div', { class: 'school' }, b.settings.school_name || 'TRƯỜNG THCS GIAO TIẾN'),
      h('div', { class: 'system' }, b.settings.system_name || 'HỆ THỐNG QUẢN LÝ NỀ NẾP LIÊN ĐỘI'),
      h('div', { class: 'year' }, 'Năm học ' + (b.year ? b.year.name : '—') + (b.current_week ? ' · ' + app.weekLabel(b.current_week) : ''))),
    h('div', { class: 'who' }, h('b', {}, u.full_name), u.role_label, h('br'), net, isMock() ? h('span', { class: 'netbadge', style: 'background:#f9a825;color:#000' }, 'THỬ NGHIỆM') : ''));
  const side = h('nav', { class: 'sidebar', 'aria-label': 'Menu chính' },
    app.visibleTabs().map(t => h('button', { 'data-tab': t.id, onclick: () => app.nav(t.id) }, h('span', { class: 'ic' }, t.ic), `${t.n}. ${t.title}`)),
    installBtn(),
    u.has_password ? h('button', { onclick: openChangePassword }, h('span', { class: 'ic' }, '🔑'), 'Đổi mật khẩu') : '',
    h('button', { onclick: logout }, h('span', { class: 'ic' }, '↩'), 'Đăng xuất'),
    u.role === 'ADMIN' ? h('button', { onclick: logoutAll }, h('span', { class: 'ic' }, '📵'), 'Đăng xuất mọi thiết bị') : '');
  const main = h('main', { id: 'view' });
  // Thanh dưới chỉ hiện nút của chức năng người dùng được phép (Sao đỏ: chỉ Ghi nhận + Menu)
  const vis = id => app.visibleTabs().some(t => t.id === id);
  const bottom = h('nav', { class: 'bottomnav', 'aria-label': 'Menu nhanh' },
    vis('tong-quan') ? navBtn('tong-quan', '🏠', 'Tổng quan') : '',
    app.can('incident.create') ? navBtn('ghi-nhan', '📷', 'Ghi nhận', true) : vis('duyet') ? navBtn('duyet', '🛡️', 'Duyệt')
      : u.role === 'HOMEROOM_TEACHER' && vis('thong-bao') ? navBtn('thong-bao', '📋', 'Vi phạm lớp') : '',
    vis('kiem-tra') ? navBtn('kiem-tra', '✅', 'Kiểm tra') : '',
    vis('bang-diem') ? navBtn('bang-diem', '📊', 'Thi đua') : '',
    h('button', { onclick: openMenu }, h('span', { class: 'ic' }, '☰'), 'Menu'));
  root.replaceChildren(top, h('div', { class: 'layout' }, side, main), bottom);
  window.onhashchange = () => { if (!qrFromHash()) render(); };
  if (!location.hash) location.hash = '#/' + (app.visibleTabs()[0]?.id || 'tong-quan');
  render();
  prefetchTabs();
  outbox.cleanup().catch(() => {});
  if (navigator.onLine) outbox.sendAll().catch(() => {});
  setTimeout(maybeSuggestInstall, 2500);
}

function navBtn(id, ic, label, fab) {
  return h('button', { 'data-tab': id, class: fab ? 'fab' : '', onclick: () => app.nav(id) }, h('span', { class: 'ic' }, ic), label);
}

function openMenu() {
  const grid = h('div', { class: 'menu-grid' }, app.visibleTabs().map(t => h('button', { onclick: () => { m.close(); app.nav(t.id); } }, h('span', { class: 'ic' }, t.ic), `${t.n}. ${t.short || t.title}`)),
    (() => { const b = installBtn(); b.addEventListener('click', () => m.close()); return b; })(),
    app.user.has_password ? h('button', { onclick: () => { m.close(); openChangePassword(); } }, h('span', { class: 'ic' }, '🔑'), 'Đổi mật khẩu') : '',
    h('button', { onclick: () => { m.close(); logout(); } }, h('span', { class: 'ic' }, '↩'), 'Đăng xuất'),
    app.user.role === 'ADMIN' ? h('button', { onclick: () => { m.close(); logoutAll(); } }, h('span', { class: 'ic' }, '📵'), 'Đăng xuất mọi thiết bị') : '');
  const m = modal({ title: 'Tất cả chức năng', body: grid });
}

let renderSeq = 0;
async function render() {
  const view = $('#view'); if (!view) return;
  const id = (location.hash.match(/^#\/([\w-]+)/) || [])[1] || 'tong-quan';
  let tab = TABS.find(t => t.id === id) || TABS[0];
  // Mở vào chức năng không được phép (ví dụ Sao đỏ mở #/tong-quan) → chuyển sang chức năng đầu tiên được phép
  if (!app.can(tab.perms) && app.visibleTabs().length) { const first = app.visibleTabs()[0]; if (location.hash !== '#/' + first.id) { location.replace(location.pathname + location.search + '#/' + first.id); return; } tab = first; }
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab.id));
  if (!app.can(tab.perms)) { view.replaceChildren(h('div', { class: 'notice red' }, 'Bạn không có quyền truy cập chức năng này.')); return; }
  const seq = ++renderSeq;
  loading(view);
  try {
    const mod = await import(`./tabs/${tab.mod}.js`);
    if (seq !== renderSeq) return;
    view.replaceChildren(h('div', { class: 'page-title' }, h('h1', {}, `${tab.ic} ${tab.title}`)));
    const body = h('div');
    view.append(body);
    await mod.render(body, app, app.params || {});
    app.params = {};
  } catch (e) {
    if (seq === renderSeq) errorBox(view, e, render);
  }
  document.title = tab.title + ' – GIAO TIẾN SMART';
}

start();
