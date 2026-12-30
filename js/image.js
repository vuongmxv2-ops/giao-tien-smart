/**
 * Xử lý ảnh trên máy: giữ nguyên tệp gốc (gửi nguyên byte), tính SHA-256,
 * tạo ảnh xem trước 1280px và ảnh nhỏ 320px đúng chiều (theo EXIF), đúng tỷ lệ.
 */
import { blobToB64 } from './ui.js';

export async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeMime(file) {
  const t = (file.type || '').toLowerCase();
  if (t) return t === 'image/jpg' ? 'image/jpeg' : t;
  const n = (file.name || '').toLowerCase();
  if (/\.(jpe?g)$/.test(n)) return 'image/jpeg';
  if (/\.png$/.test(n)) return 'image/png';
  if (/\.webp$/.test(n)) return 'image/webp';
  if (/\.hei[cf]$/.test(n)) return 'image/heic';
  return 'application/octet-stream';
}

/** Giải mã ảnh, áp dụng chiều xoay EXIF. */
export async function decode(blob) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { /* dùng cách dự phòng */ }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.style.imageOrientation = 'from-image';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Trình duyệt không đọc được ảnh này.')); img.src = url; });
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

const dims = src => ({ w: src.naturalWidth || src.width, h: src.naturalHeight || src.height });

export function resizeTo(src, maxSide, quality = 0.82) {
  const { w, h } = dims(src);
  const s = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);
  g.drawImage(src, 0, 0, cw, ch);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', quality));
}

export async function processImage(file) {
  let blob = file, mime = normalizeMime(file), name = file.name || ('anh_' + Date.now() + '.jpg');
  let width = '', height = '', preview = null, thumb = null, warning = '';
  try {
    const src = await decode(file);
    ({ w: width, h: height } = dims(src));
    // Ảnh điện thoại 3–8 MB: nén về cạnh dài 1600 px (chữ trong sổ vẫn đọc rõ) để gửi nhanh cả khi mạng yếu.
    // Bản này vừa là ảnh lưu trữ vừa là ảnh xem trước nên máy chủ chỉ phải lưu 2 tệp. Ảnh vốn đã nhẹ thì giữ nguyên.
    if (file.size > MAX_UPLOAD_BYTES || Math.max(width, height) > MAX_SIDE || !/^image\/(jpeg|png|webp)$/.test(mime)) {
      let small = await resizeTo(src, MAX_SIDE, 0.75);
      if (small.size > MAX_UPLOAD_BYTES) small = await resizeTo(src, MAX_SIDE, 0.6);
      const s = Math.min(1, MAX_SIDE / Math.max(width, height));
      if (small.size < file.size || !/^image\/(jpeg|png|webp)$/.test(mime)) {
        blob = small; mime = 'image/jpeg'; name = name.replace(/\.\w+$/, '') + '.jpg';
        width = Math.round(width * s); height = Math.round(height * s);
      }
    }
    thumb = await resizeTo(src, 320, 0.7);
    if (src.close) src.close();
  } catch (e) {
    warning = 'Không tạo được ảnh thu nhỏ (' + e.message + '). Ảnh gốc vẫn được gửi.';
  }
  const checksum = await sha256Hex(await blob.arrayBuffer());
  return { name, mime, size: blob.size, originalSize: file.size, blob, checksum, width, height, preview, thumb, warning };
}

/** Ảnh lớn hơn ngưỡng này sẽ được nén trước khi gửi. */
const MAX_UPLOAD_BYTES = 500 * 1024;
const MAX_SIDE = 1600;

/** Đóng gói 1 ảnh để gửi máy chủ. */
async function pack(img) {
  return { base64: await blobToB64(img.blob), checksum: img.checksum, mime_type: img.mime, filename: img.name, width: img.width, height: img.height,
    preview_base64: img.preview ? await blobToB64(img.preview) : '', thumb_base64: img.thumb ? await blobToB64(img.thumb) : '' };
}

/** Gửi ảnh và mọi dòng trong MỘT yêu cầu; đường truyền treo thì tự gửi lại, tối đa 3 lần (máy chủ không lưu trùng). */
export async function sendAllInOne(call, { lines, images, from }, onRetry = () => {}) {
  const payload = { lines: lines.map(({ label, ...l }) => l), images: await Promise.all(images.map(pack)), from_incident_id: from || '' };
  const mb = payload.images.reduce((s, i) => s + i.base64.length, 0) / 1048576;
  const timeout = Math.round(60000 + mb * 60000 + lines.length * 1500);
  for (let i = 1; ; i++) {
    try { return await call('incident.send', payload, { timeout }); }
    catch (e) { if (!e.isNetwork || i >= 3 || !navigator.onLine) throw e; }
    onRetry(i + 1);
    await new Promise(r => setTimeout(r, 1500));
  }
}

/**
 * Gửi 1 ảnh minh chứng. Đường truyền bị treo thì tự ngắt và gửi lại (tối đa 3 lần), không bắt người dùng chờ nhiều phút.
 * Gửi lại an toàn: máy chủ nhận ra ảnh đã có nhờ mã kiểm tra nên không lưu trùng.
 * say(chữ): báo dung lượng, số giây đã chờ và lần gửi lại.
 */
export async function sendEvidence(call, incidentId, img, say = () => {}) {
  const payload = { incident_id: incidentId, ...await pack(img) };
  const mb = payload.base64.length / 1048576, size = Math.max(1, Math.round(img.blob.size / 1024)) + ' KB';
  const timeout = Math.round(45000 + mb * 60000); // ảnh đã nén: khoảng 1 phút; ảnh không nén được thì chờ lâu hơn
  for (let i = 1; ; i++) {
    const t0 = Date.now(), show = () => say(`(${size}) · ${Math.round((Date.now() - t0) / 1000)} giây` + (i > 1 ? ` · mạng chậm, gửi lại lần ${i}` : ''));
    show();
    const timer = setInterval(show, 1000);
    try { return await call('incident.addEvidence', payload, { timeout }); }
    catch (e) { if (!e.isNetwork || i >= 3) throw e; }
    finally { clearInterval(timer); }
    await new Promise(r => setTimeout(r, 1500));
  }
}
