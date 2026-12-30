/**
 * Hộp thư đi (IndexedDB): lưu bản ghi + ảnh trên máy cho tới khi máy chủ xác nhận đã lưu.
 * Mỗi bản ghi có client_request_id cố định nên gửi lại bao nhiêu lần cũng không tạo bản trùng / trừ điểm hai lần.
 */
import { call } from './api.js';
import { sendAllInOne } from './image.js';

const DB = 'gts_outbox', STORE = 'items';
let dbp = null;
const listeners = new Set();
let running = false;

function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Không ghi được bộ nhớ máy (có thể đã đầy).'));
  });
}

export const put = rec => tx('readwrite', s => s.put(rec));
export const remove = id => tx('readwrite', s => s.delete(id));
export const get = id => tx('readonly', s => s.get(id));
export async function list() { const all = await tx('readonly', s => s.getAll()); return (all || []).sort((a, b) => b.created_at.localeCompare(a.created_at)); }

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(rec) { listeners.forEach(fn => { try { fn(rec); } catch { /* bỏ qua */ } }); }

const inFlight = new Map();
/** Gửi một mục trong hộp thư đi. Mục đang gửi dở thì chờ chung kết quả, không gửi chồng. */
export function send(id) {
  if (!inFlight.has(id)) inFlight.set(id, send1(id).finally(() => inFlight.delete(id)));
  return inFlight.get(id);
}

/**
 * Gửi cả ảnh và mọi dòng trong MỘT yêu cầu (incident.send).
 * rec.lines: nhiều dòng (sổ trực, tuyên dương nhiều lớp); không có thì rec.form là một bản ghi thường.
 * Dòng máy chủ từ chối được giữ lại trên máy kèm lý do, các dòng khác vẫn được lưu.
 */
async function send1(id) {
  const rec = await get(id);
  if (!rec || rec.state === 'done') return rec;
  rec.state = 'sending'; rec.error = ''; rec.attempts = (rec.attempts || 0) + 1; rec.stage = ''; await put(rec); emit(rec);
  try {
    const lines = rec.lines || [{ ...rec.form, client_request_id: rec.id }];
    const r = await sendAllInOne(call, { lines, images: rec.images, from: rec.from_incident_id }, n => { rec.stage = `Mạng chậm, đang gửi lại lần ${n}`; emit(rec); });
    const ok = r.results.filter(x => x.ok), bad = r.results.filter(x => !x.ok), lineOf = x => lines.find(l => l.client_request_id === x.client_request_id);
    if (ok.length) { rec.uploaded = rec.images.map(i => i.checksum); rec.from_incident_id = ok[0].incident_id; }
    rec.dup = (Number(rec.dup) || 0) + ok.filter(x => x.dup).length;
    if (bad.length) {
      if (rec.lines) rec.lines = bad.map(lineOf); // lần sau chỉ gửi lại dòng lỗi
      const e = new Error((ok.length ? `Đã lưu ${ok.length} dòng, còn ${bad.length} dòng lỗi. ` : '') + bad.map(x => (lineOf(x)?.label ? lineOf(x).label + ': ' : '') + x.message).join(' · '));
      e.code = bad[0].code; throw e;
    }
    rec.state = 'done'; rec.stage = ''; rec.done_at = new Date().toISOString();
    rec.images = rec.images.map(i => ({ name: i.name, checksum: i.checksum })); // giải phóng bộ nhớ máy sau khi máy chủ đã lưu
    await put(rec); emit(rec);
    return rec;
  } catch (e) {
    rec.state = 'error'; rec.error = e.message; rec.error_code = e.code || ''; rec.stage = '';
    await put(rec); emit(rec);
    if (retryable(e)) scheduleRetry();
    throw e;
  }
}

let retryTimer = null;
const retryable = e => e && (e.isNetwork || e.code === 'BUSY');

export async function sendAll() {
  if (running) return;
  running = true;
  let again = false;
  try {
    for (const r of await list()) {
      if (r.state === 'done') continue;
      try { await send(r.id); } catch (e) { if (retryable(e)) { again = true; break; } }
    }
  } finally { running = false; }
  if (again) scheduleRetry();
}

/** Còn bản chưa gửi do mạng yếu / máy chủ bận: tự thử lại sau 30 giây khi ứng dụng còn mở. */
function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => { retryTimer = null; if (navigator.onLine) sendAll().catch(() => {}); }, 30000);
}

/** Xóa các bản đã gửi xong quá 3 ngày. */
export async function cleanup() {
  const lim = Date.now() - 3 * 864e5;
  for (const r of await list()) if (r.state === 'done' && Date.parse(r.done_at || r.created_at) < lim) await remove(r.id);
}

window.addEventListener('online', () => sendAll());
