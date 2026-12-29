/**
 * ĐỌC LỖI BẰNG GIỌNG NÓI (Sổ trực → Nhập nhanh)
 * Trình duyệt chuyển giọng đọc thành chữ (dịch vụ của Google/Apple trên máy), tệp này sửa chữ nghe được
 * về đúng cách ghi sổ rồi xếp thành từng dòng để quicklog.js tách lỗi. Không tự gửi bản ghi nào.
 */
import { looksViolation, violationsIn, splitNameViol, COLLECTIVE } from './quicklog.js';

const NUM = { 'một': 1, 'hai': 2, 'ba': 3, 'bốn': 4, 'tư': 4, 'năm': 5, 'lăm': 5, 'sáu': 6, 'bảy': 7, 'bẩy': 7, 'tám': 8, 'chín': 9, 'mười': 10 };
const LETTER = { a: 'A', 'á': 'A', 'à': 'A', 'ây': 'A', b: 'B', 'bê': 'B', c: 'C', 'xê': 'C' };
const numOf = w => NUM[w.toLowerCase()] || +w;
const CLASS_SAID = new RegExp(`(^|[\\s,])(?:lớp\\s+)?([6-9]|sáu|bảy|bẩy|tám|chín)\\s*(${Object.keys(LETTER).join('|')})\\s*(\\d{1,2}|${Object.keys(NUM).join('|')})(?=[\\s,.:;]|$)`, 'gi');

/* Không dùng lookbehind để chạy được trên iPhone đời cũ. */
const sub = (t, words, to) => t.replace(new RegExp(`(^|[\\s,])(?:${words})(?=[\\s,.:;]|$)`, 'gi'), (_, p) => p + to);

/** Sửa chữ nghe được: lớp, dấu câu đọc thành lời, từ hay nghe nhầm, từ đệm. */
export function normalizeSpeech(raw) {
  let t = String(raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  t = t.replace(/[.?!]+(\s|$)/g, '\n');
  t = sub(t, 'xuống dòng|hết dòng|tiếp theo', '\n');
  t = sub(t, 'dấu hai chấm|hai chấm', ':');
  t = sub(t, 'dấu phẩy|phẩy', ',');
  t = t.replace(CLASS_SAID, (_, p, g, l, n) => `${p}${numOf(g)}${LETTER[l.toLowerCase()]}${numOf(n)}`);
  t = sub(t, 'xơ vin|sơ vinh|xơ vinh|sơ-vin|sô vin|sơ min|so vin', 'sơ vin');
  t = sub(t, 'khăn choàng|khăn quảng|khăn hoàng', 'khăn quàng');
  t = sub(t, 'phụ hiệu|phú hiệu|phủ hiệu', 'phù hiệu');
  t = sub(t, 'đi học trễ|đi trễ|đến muộn|đến trễ', 'đi muộn');
  t = sub(t, 'chửi thề', 'chửi bậy');
  t = sub(t, 'vi phạm lỗi|vi phạm|mắc lỗi|bị lỗi|phạm lỗi', '');
  // "bạn Nam", "hai bạn Nam và Hùng" → bỏ từ đệm; giữ "đánh bạn", "trêu bạn"
  t = t.replace(/(^|[\s,])((?:đánh|trêu|chửi|bắt nạt|với)\s+)?(?:(?:các|những|hai|ba|bốn|năm)\s+)?(?:bạn|em|học sinh)(?=\s)/gi, (all, p, keep) => keep ? all : p);
  t = sub(t, 'và', ',');
  return t.split('\n').map(l => l.replace(/\s+/g, ' ').replace(/\s*,[\s,]*/g, ', ').replace(/\s+:/g, ':').replace(/^[\s,:]+|[\s,:]+$/g, '')).filter(Boolean).join('\n');
}

const CLASS_RE = /(?:lớp\s+)?\b(\d{1,2}[A-Z]\d{1,2})\b/i;
const HEADER = /buổi|giờ|ra chơi|chào cờ|tuần |ngày|hoạt động|^sáng$|^chiều$|^thứ (hai|ba|tư|năm|sáu|bảy|\d)$/i;
const isClassLine = l => /^\d{1,2}[A-Z]\d{1,2}$/i.test(l);
/** Dòng mới có tên, còn chờ đọc lỗi. */
const isPending = l => !!l && !isClassLine(l) && !HEADER.test(l) && !looksViolation(l);

/** "nói chuyện Cao Bảo Hân, Hoàng Dũng" → "nói chuyện: Cao Bảo Hân, Hoàng Dũng" (tên riêng viết hoa). */
function violationFirst(line) {
  if (line.includes(':') || splitNameViol(line.split(',')[0]).name) return line;
  const w = line.split(' ');
  for (let i = 1; i < w.length; i++) {
    const head = w.slice(0, i).join(' '), rest = w.slice(i).join(' ');
    if (looksViolation(head) && !looksViolation(rest) && w[i] !== w[i].toLowerCase()) return head.replace(/,$/, '') + ': ' + rest;
  }
  return line;
}

/** Ghép một câu vừa đọc vào phần chữ đã có. Mỗi lần ngắt giọng là một câu. */
export function appendSpeech(text, said) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  const parts = normalizeSpeech(said).split('\n').filter(Boolean);
  for (let part of parts) {
    const last = lines[lines.length - 1];
    if (isPending(last) && !HEADER.test(part)) part = lines.pop() + ' ' + part;       // "Trần Văn A" … "không mũ"
    else if (last && looksViolation(last) && !CLASS_RE.test(part) && looksViolation(part) && !splitNameViol(part.split(',')[0]).name
      && violationFirst(part) === part && violationsIn(part).every(v => !COLLECTIVE.has(v.code)) && splitNameViol(last.split(/[,:]/)[0]).name) {
      lines[lines.length - 1] = last + ', ' + part; continue;                          // đọc thêm lỗi cho bạn vừa nêu
    }
    // Lớp đứng riêng một dòng để áp dụng cho các câu sau, tới khi đọc lớp khác
    let cur = '', cls = '';
    const flush = () => {
      const c = cur.replace(/\s+/g, ' ').replace(/^[\s,:]+|[\s,:]+$/g, '');
      if (cls && [...lines].reverse().find(isClassLine) !== cls) lines.push(cls);
      if (c) lines.push(violationFirst(c));
      cur = ''; cls = '';
    };
    let rest = part, m;
    while ((m = CLASS_RE.exec(rest))) {
      cur += rest.slice(0, m.index);
      if (cls || looksViolation(cur)) flush();
      cls = m[1].toUpperCase(); rest = rest.slice(m.index + m[0].length);
    }
    cur += rest; flush();
  }
  return lines.join('\n');
}

const ERR = {
  'not-allowed': 'Chưa cho phép dùng micro. Mở cài đặt trình duyệt, cho phép micro rồi thử lại.',
  'service-not-allowed': 'Máy này không cho ứng dụng nghe trực tiếp. Hãy bấm 🎤 trên bàn phím để đọc vào ô chữ.',
  'audio-capture': 'Không tìm thấy micro.',
  network: 'Mạng yếu, chưa nhận được giọng nói. Thử lại hoặc bấm 🎤 trên bàn phím.',
  'language-not-supported': 'Máy này chưa nghe được tiếng Việt. Hãy bấm 🎤 trên bàn phím.'
};

export const canListen = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

/**
 * Nghe liên tục tới khi dừng. on: {text(câu xong), live(chữ đang nghe), stop(thông báo lỗi hoặc '')}
 * Nghe từng câu rồi tự nghe tiếp (chế độ nghe liền của Android hay lặp chữ).
 */
export function listen(on, alive = () => true) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let active = true, rec = null, silent = 0, error = '', ended = false;
  const finish = () => { if (ended) return; ended = true; active = false; document.removeEventListener('visibilitychange', hide); on.stop(error); };
  const hide = () => { if (document.hidden) stop(); };
  function stop() { if (!active) return; active = false; try { rec.stop(); } catch { finish(); } setTimeout(finish, 2500); }
  function run() {
    let heard = '';
    rec = new SR(); rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onresult = e => {
      let s = '';
      for (const r of e.results) { const x = r[0].transcript.trim(); s = x.toLowerCase().startsWith(s.toLowerCase()) ? x : s + ' ' + x; }
      heard = s.trim(); if (!ended) on.live(heard);
    };
    rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') { error = ERR[e.error] || 'Không nghe được. Thử lại.'; active = false; } };
    rec.onend = () => {
      if (ended) return;
      if (heard) { silent = 0; on.text(heard); } else silent++;
      on.live('');
      if (!alive()) active = false;
      if (active && silent >= 4) active = false;   // im lặng lâu thì tự tắt micro
      if (active) setTimeout(() => { if (active) run(); else finish(); }, 150); else finish();
    };
    try { rec.start(); } catch { error = 'Không mở được micro. Thử lại.'; finish(); }
  }
  document.addEventListener('visibilitychange', hide);
  run();
  return { stop };
}
