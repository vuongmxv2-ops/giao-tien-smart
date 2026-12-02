/* Tab CHẤM BÀI (chỉ chạy trên máy tính).
 * <lớp>/de.json          : { de: [ { ten, y: [["TN",3],["1a",0.75]…], dapan } ] }
 * <lớp>/<mã>/cham.json   : { bai: [ { id, stt, trang: [tên ảnh], tt: ''|'cho'|'dang'|'nhap'|'duyet', de, diem: {ý: số}, nx, phe: { ảnh: { w, dau: [dòng] } }, an, ghichu } ] }
 * Dòng phê: S x y (tổng) | B x y rộng (lời phê) | C x y #ý hoặc C x y chữ | T x y (đúng) | X x y (sai) | U x1 x2 y (gạch) | N x y chữ
 * Không bao giờ xóa hay đổi tên ảnh quét. */
(() => {
'use strict';
const $ = s => document.querySelector(s), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vn = v => (Math.round(v * 100) / 100).toString().replace('.', ','), num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : 0; };
const ital = s => esc(s).replace(/@x@/g, 'x').replace(/(?<!\p{L})x(?!\p{L})/gu, '<tspan class="ix">x</tspan>');
const total = b => Object.values(b.diem || {}).reduce((s, v) => s + (+v || 0), 0);
const TT = { '': 'Chưa chấm', cho: 'Chờ chấm', dang: 'Đang chấm…', nhap: 'Đã chấm, chờ duyệt', duyet: 'Đã duyệt ✓' };
const rid = () => [...crypto.getRandomValues(new Uint8Array(5))].map(x => x.toString(16).padStart(2, '0')).join('');
let cls = '', list = [], de = [], cur = null, dirty = false, urls = new Map();

const root = $('#cham');
root.innerHTML = `
<div id="cList">
  <div class="card row"><label style="max-width:220px">Lớp <select id="cCls"></select></label>
    <button id="cLoad">Làm mới</button><button id="cDe">Đề và đáp án</button><button id="cXls">Xuất Excel</button><button id="cPrn">In bài đã phê</button></div>
  <div class="row"><p class="note" id="cTruc" style="flex:1"></p><label style="flex:none"><input type="checkbox" id="cPhone"> Cho điện thoại xem điểm</label></div><p class="note" id="cMsg"></p>
  <div class="card" id="cTabBox" hidden><div class="row" style="margin-bottom:8px"><button id="cAll">Chọn bài chưa chấm</button><button class="main" id="cAsk">Chấm ngay</button><label style="flex:none"><input type="checkbox" id="cHid"> Hiện bài đã ẩn</label></div>
    <table id="cTab"><thead><tr><th></th><th>STT</th><th>Đề</th><th>Số trang</th><th>Điểm</th><th>Trạng thái</th><th>Ghi chú</th><th></th></tr></thead><tbody></tbody></table></div>
</div>
<div id="cDeBox" class="card" hidden><h2>Đề và đáp án</h2><p class="note">Mỗi ý ghi “tên: điểm”, cách nhau bằng dấu chấm phẩy. Ví dụ: TN: 3; 1a: 0,75; 1b: 0,75</p><div id="cDeL"></div>
  <div class="row"><button id="cDeAdd">Thêm đề</button><button id="cDeBack">Quay lại</button><button class="main" id="cDeSave">Lưu đề</button></div></div>
<div id="cOne" hidden>
  <div class="card row"><button id="oBack">‹ Danh sách</button><button id="oPrev">Bài trước</button><button id="oNext">Bài sau</button><b id="oTtl" style="flex:1"></b><button id="oSave">Lưu</button><button class="main" id="oOk">Duyệt ✓</button></div>
  <div id="oGrid"><div id="oSide" class="card"></div><div id="oPages"></div></div>
</div>
<div id="cPrint"></div>`;

const ok = () => { const d = window.quetbai.dir; if (!d) { $('#cMsg').textContent = 'Thầy chọn thư mục ở tab Quét bài trước.'; $('#cTabBox').hidden = true; } return d; };
async function readJson(dir, name, def) {
  let f; try { f = await (await dir.getFileHandle(name)).getFile(); } catch (e) { if (e.name === 'NotFoundError') return def; throw e; }
  const t = await f.text(); try { return JSON.parse(t.replace(/^﻿/, '')); } catch (e) { throw new Error('Tệp ' + name + ' bị hỏng, em không ghi đè.'); }
}
async function writeJson(dir, name, v) { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(JSON.stringify(v, null, 1)); await w.close(); }
const fail = e => { $('#cMsg').textContent = 'Lỗi: ' + (e && e.message || e); alert('Chưa làm được: ' + (e && e.message || e)); };

/* ---------- đọc ---------- */
async function classes() {
  const d = ok(); if (!d) return;
  const a = []; for await (const [n, h] of d.entries()) if (h.kind === 'directory') a.push(n);
  a.sort((x, y) => x.localeCompare(y, 'vi', { numeric: true }));
  if (!a.includes(cls)) cls = a[0] || '';
  $('#cCls').innerHTML = a.map(n => `<option${n === cls ? ' selected' : ''}>${esc(n)}</option>`).join('');
  if (!cls) { $('#cMsg').textContent = 'Thư mục chưa có lớp nào.'; $('#cTabBox').hidden = true; return; }
  await load();
}
async function load() {
  const d = ok(); if (!d || !cls) return;
  const want = cls, cd = await d.getDirectoryHandle(want), dj = await readJson(cd, 'de.json', { de: [] }), out = [], bad = [];
  for await (const [n, h] of cd.entries()) {
    if (h.kind !== 'directory') continue;
    const imgs = []; for await (const k of h.keys()) if (/^trang-\d+\.jpe?g$/i.test(k)) imgs.push(k);
    if (!imgs.length) continue; imgs.sort();
    let j; try { j = await readJson(h, 'cham.json', { bai: [] }); } catch (e) { bad.push(n); continue; }
    const used = new Set();
    for (const b of j.bai) { b.trang.forEach(t => used.add(t)); out.push({ ma: n, dir: h, b, saved: true }); }
    const rest = imgs.filter(i => !used.has(i));
    // trang tới sau của bài chưa chấm: gộp vào chính bài đó, không tách thành bài mới
    const one = j.bai.length === 1 && !j.bai[0].an && (j.bai[0].tt === '' || j.bai[0].tt === 'cho') && !Object.keys(j.bai[0].diem || {}).length ? j.bai[0] : null;
    if (rest.length && one) { one.trang = one.trang.concat(rest).sort(); await writeJson(h, 'cham.json', j); }
    else if (rest.length) out.push({ ma: n, dir: h, saved: false, b: { id: rid(), stt: /^\d+$/.test(n) ? String(+n) : n, trang: rest, tt: '', de: '', diem: {}, nx: '', phe: {} } });
  }
  if (want !== cls) return;
  de = dj.de || []; out.sort((x, y) => String(x.b.stt).localeCompare(String(y.b.stt), 'vi', { numeric: true })); list = out; urls.forEach(u => URL.revokeObjectURL(u)); urls = new Map();
  table(bad);
}
function table(bad = []) {
  const hid = $('#cHid').checked, vis = list.filter(x => hid || !x.b.an), real = list.filter(x => !x.b.an), dup = new Set(), seen = new Set();
  real.forEach(x => { if (seen.has(x.b.stt)) dup.add(x.b.stt); seen.add(x.b.stt); });
  const n = t => real.filter(x => x.b.tt === t).length;
  $('#cMsg').textContent = `${real.length} bài: ${n('')} chưa chấm, ${n('cho')} chờ chấm, ${n('dang')} đang chấm, ${n('nhap')} chờ duyệt, ${n('duyet')} đã duyệt.` + (bad.length ? ' Không đọc được tệp điểm của mã: ' + bad.join(', ') + '.' : '');
  $('#cTabBox').hidden = false;
  $('#cTab tbody').innerHTML = vis.map(x => { const b = x.b, i = list.indexOf(x); return `<tr class="${b.an ? 'an' : ''}"><td><input type="checkbox" data-c="${i}" aria-label="Chọn bài ${esc(b.stt)}"></td><td>${esc(b.stt)}</td><td>${esc(b.de)}</td><td>${b.trang.length}</td><td><b>${b.tt === 'nhap' || b.tt === 'duyet' ? vn(total(b)) : ''}</b></td><td class="t-${b.tt}">${b.an ? 'Đã ẩn' : TT[b.tt]}</td><td>${dup.has(b.stt) && !b.an ? '<span class="warn">Trùng STT.</span> ' : ''}${esc(b.ghichu)}</td><td><button data-o="${i}">Mở</button></td></tr>`; }).join('');
}
// ghi một bài: đọc lại tệp rồi chỉ thay đúng bài đó
async function put(x, extra) {
  const j = await readJson(x.dir, 'cham.json', { bai: [] });
  for (const b of [x.b].concat(extra || [])) { const i = j.bai.findIndex(k => k.id === b.id); if (i < 0) j.bai.push(b); else j.bai[i] = b; }
  await writeJson(x.dir, 'cham.json', j); x.saved = true;
}

/* ---------- danh sách ---------- */
$('#cCls').onchange = () => { cls = $('#cCls').value; load().catch(fail); };
$('#cLoad').onclick = () => classes().catch(fail); $('#cHid').onchange = () => table();
$('#cAll').onclick = () => document.querySelectorAll('#cTab [data-c]').forEach(c => { const b = list[c.dataset.c].b; c.checked = b.tt === '' && !b.an; });
const picked = () => [...document.querySelectorAll('#cTab [data-c]:checked')].map(c => list[c.dataset.c]);
$('#cAsk').onclick = async () => {
  const p = picked().filter(x => !x.b.an); if (!p.length) return alert('Thầy chọn ít nhất một bài.');
  if (p.some(x => x.b.tt === 'dang') && !confirm('Có bài đang chấm. Gửi lệnh lại?')) return;
  const re = p.filter(x => x.b.tt === 'nhap' || x.b.tt === 'duyet'); if (re.length && !confirm(re.length + ' bài đã có điểm. Nhờ chấm lại các bài này?')) return;
  try { for (const x of p) { if (!x.saved) { for await (const k of x.dir.keys()) if (/^trang-\d+\.jpe?g$/i.test(k) && !x.b.trang.includes(k) && !list.some(y => y !== x && y.ma === x.ma && y.b.trang.includes(k))) x.b.trang.push(k); x.b.trang.sort(); } x.b.tt = 'cho'; await put(x); } table(); const on = await duty(); $('#cMsg').textContent = 'Đã gửi lệnh chấm ' + p.length + ' bài.' + (on ? ' Claude đang nhận, kết quả tự hiện ở đây.' : ' Claude chưa trực. Thầy mở Claude và nhắn: trực chấm bài.'); } catch (e) { fail(e); }
};
$('#cTab').onclick = e => { const i = e.target.dataset.o; if (i !== undefined) open(list[i]).catch(fail); };

/* ---------- đề ---------- */
const show = id => { for (const k of ['cList', 'cDeBox', 'cOne']) $('#' + k).hidden = k !== id; };
const parts = s => s.split(';').map(k => k.split(':')).filter(k => k.length === 2 && k[0].trim()).map(k => [k[0].trim(), num(k[1])]);
function deForm(d) { const b = document.createElement('div'); b.className = 'card deb'; b.innerHTML = `<label>Tên đề <input type="text" class="dT" value="${esc(d.ten)}"></label><label>Các ý và điểm <input type="text" class="dY" value="${esc((d.y || []).map(k => k[0] + ': ' + vn(k[1])).join('; '))}"></label><label>Đáp án, hướng dẫn chấm (hoặc tên tệp đáp án) <textarea class="dA" rows="6">${esc(d.dapan)}</textarea></label>`; b._d = d; $('#cDeL').append(b); }
$('#cDe').onclick = () => { if (!ok() || !cls) return; $('#cDeL').textContent = ''; (de.length ? de : [{ ten: 'Đề 1', y: [], dapan: '' }]).forEach(deForm); show('cDeBox'); };
$('#cDeAdd').onclick = () => deForm({ ten: 'Đề ' + (document.querySelectorAll('.deb').length + 1), y: [], dapan: '' }); $('#cDeBack').onclick = () => show('cList');
$('#cDeSave').onclick = async () => {
  try {
    const v = [...document.querySelectorAll('.deb')].map(b => Object.assign({}, b._d, { ten: b.querySelector('.dT').value.trim(), y: parts(b.querySelector('.dY').value), dapan: b.querySelector('.dA').value })).filter(d => d.ten);
    const cd = await window.quetbai.dir.getDirectoryHandle(cls), j = await readJson(cd, 'de.json', {}); j.de = v; await writeJson(cd, 'de.json', j); de = v; show('cList'); $('#cMsg').textContent = 'Đã lưu ' + v.length + ' đề. Tổng điểm: ' + v.map(d => d.ten + ' ' + vn(d.y.reduce((s, k) => s + k[1], 0))).join('; ');
  } catch (e) { fail(e); }
};

/* ---------- vẽ lời phê ---------- */
async function pic(x, f) {
  const k = x.ma + '/' + f; if (!urls.has(k)) urls.set(k, URL.createObjectURL(await (await x.dir.getFileHandle(f)).getFile()));
  const im = new Image(); im.src = urls.get(k); await im.decode(); return im;
}
function wrapTx(s, w, fs) { const o = []; let l = ''; for (const k of String(s || '').split(/\s+/)) { if (l && (l.length + k.length + 1) * fs * .55 > w) { o.push(l); l = k; } else l = l ? l + ' ' + k : k; } if (l) o.push(l); return o; }
function mark(b, line, i) {
  const a = line.split(' '), x = +a[1], y = +a[2], rest = a.slice(3).join(' '); let o = '';
  if (a[0] === 'T') o = `<path class="l" d="M${x} ${y} l14 16 l26 -42"/>`;
  else if (a[0] === 'X') o = `<path class="l" d="M${x} ${y - 18} l34 34 m0 -34 l-34 34"/>`;
  else if (a[0] === 'U') o = `<path class="l" d="M${x} ${+a[3]} L${y} ${+a[3]}"/>`;
  else if (a[0] === 'N') o = `<text x="${x}" y="${y}" font-size="33">${ital(rest)}</text>`;
  else if (a[0] === 'S') o = `<text x="${x}" y="${y}" font-size="66" text-anchor="middle">${vn(total(b))}</text>`;
  else if (a[0] === 'C') { const t = rest[0] === '#' ? vn(+(b.diem || {})[rest.slice(1)] || 0) : rest; o = `<ellipse class="l" cx="${x}" cy="${y}" rx="${26 + 9 * t.length}" ry="36"/><text x="${x}" y="${y + 13}" font-size="36" text-anchor="middle">${esc(t)}</text>`; }
  else if (a[0] === 'B') { const W = +rest || 950; let fs = 33, L = wrapTx(b.nx, W, fs), h = 53; if (L.length > 2) { fs = 26; L = wrapTx(b.nx, W, fs); h = 34; } o = L.slice(0, 4).map((t, k) => `<text x="${x}" y="${y + k * h - (L.length > 2 ? 12 : 0)}" font-size="${fs}">${ital(t)}</text>`).join(''); }
  return `<g class="mk" data-i="${i}">${o}</g>`;
}
async function svg(x, f) {
  const im = await pic(x, f), p = (x.b.phe || {})[f] || { w: 1624, dau: [] }, w = p.w || 1624, h = Math.round(w * im.naturalHeight / im.naturalWidth);
  return `<svg class="pg" data-f="${esc(f)}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><image href="${im.src}" width="${w}" height="${h}"/>${(p.dau || []).map((l, i) => mark(x.b, l, i)).join('')}</svg>`;
}

/* ---------- một bài ---------- */
async function open(x) {
  const c = JSON.parse(JSON.stringify(x.b)); cur = { ma: x.ma, dir: x.dir, b: c, org: x }; dirty = false; show('cOne'); side(); await draw(); scrollTo(0, 0);
}
function side() {
  const b = cur.b, d = de.find(k => k.ten === b.de), ys = d && d.y.length ? d.y : Object.keys(b.diem || {}).map(k => [k, null]);
  $('#oTtl').textContent = 'STT ' + b.stt + ' – ' + TT[b.tt];
  $('#oSide').innerHTML = `<label>STT <input type="text" id="sStt" value="${esc(b.stt)}"></label><label>Đề <select id="sDe"><option value="">(chưa rõ)</option>${[...new Set(de.map(k => k.ten).concat(b.de || []))].filter(Boolean).map(t => `<option${t === b.de ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
  <table id="sY">${ys.map(([k, m]) => `<tr><td>${esc(k)}</td><td><input type="text" inputmode="decimal" data-y="${esc(k)}" value="${b.diem && b.diem[k] != null ? vn(b.diem[k]) : ''}"></td><td>${m == null ? '' : '/ ' + vn(m)}</td></tr>`).join('')}<tr><td><b>Tổng</b></td><td colspan="2"><b id="sSum">${vn(total(b))}</b></td></tr></table>
  <label>Lời phê <textarea id="sNx" rows="4">${esc(b.nx)}</textarea></label><label>Ghi chú (không in) <input type="text" id="sGc" value="${esc(b.ghichu)}"></label>
  <p class="note">Kéo dấu đỏ để dời chỗ. Bấm đúp vào dấu để xóa.</p>
  <div class="row"><button id="sSplit">Tách bài…</button><button id="sHide">${b.an ? 'Hiện lại' : 'Ẩn bài trùng'}</button></div><p class="note">Ảnh gốc: mã ${esc(cur.ma)}, ${esc(b.trang.join(', '))}</p>`;
  $('#sStt').oninput = e => { b.stt = e.target.value.trim(); dirty = true; }; $('#sGc').oninput = e => { b.ghichu = e.target.value; dirty = true; };
  $('#sDe').onchange = e => { b.de = e.target.value; dirty = true; side(); };
  $('#sNx').oninput = e => { b.nx = e.target.value; dirty = true; remark(); };
  $('#oSide').querySelectorAll('[data-y]').forEach(el => el.oninput = () => {
    const m = ys.find(k => k[0] === el.dataset.y)[1], v = num(el.value), bad = v < 0 || (m != null && v > m); el.classList.toggle('bad', bad);
    if (!bad) { b.diem = b.diem || {}; b.diem[el.dataset.y] = v; dirty = true; $('#sSum').textContent = vn(total(b)); remark(); }
  });
  $('#sHide').onclick = async () => { b.an = !b.an; await save() && back(); };
  $('#sSplit').onclick = split;
}
async function draw() { const c = cur; let h = ''; for (const f of c.b.trang) h += await svg(c, f); if (c !== cur) return; $('#oPages').innerHTML = h; }
function remark() { document.querySelectorAll('#oPages svg').forEach(s => { const p = (cur.b.phe || {})[s.dataset.f]; s.querySelectorAll('.mk').forEach(g => g.remove()); if (p) s.insertAdjacentHTML('beforeend', ''), s.innerHTML += p.dau.map((l, i) => mark(cur.b, l, i)).join(''); }); }
// kéo dấu
let dr = null; const pt = (s, e) => { const r = s.getBoundingClientRect(), k = s.viewBox.baseVal.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
$('#oPages').addEventListener('pointerdown', e => { const g = e.target.closest('.mk'); if (!g) return; const s = g.closest('svg'); dr = { g, s, p: pt(s, e), d: [0, 0] }; s.setPointerCapture(e.pointerId); e.preventDefault(); });
$('#oPages').addEventListener('pointermove', e => { if (!dr) return; const p = pt(dr.s, e); dr.d = [Math.round(p[0] - dr.p[0]), Math.round(p[1] - dr.p[1])]; dr.g.setAttribute('transform', `translate(${dr.d})`); });
$('#oPages').addEventListener('pointerup', () => {
  if (!dr) return; const { g, s, d } = dr; dr = null; if (Math.abs(d[0]) + Math.abs(d[1]) < 4) { g.removeAttribute('transform'); tap(g, s); return; }
  const L = cur.b.phe[s.dataset.f].dau, i = +g.dataset.i, a = L[i].split(' ');
  if (a[0] === 'U') { a[1] = +a[1] + d[0]; a[2] = +a[2] + d[0]; a[3] = +a[3] + d[1]; } else { a[1] = +a[1] + d[0]; a[2] = +a[2] + d[1]; }
  L[i] = a.join(' '); dirty = true; remark();
});
$('#oPages').addEventListener('pointercancel', () => { dr = null; remark(); });
let lastTap = null; function tap(g, s) { const k = s.dataset.f + g.dataset.i, t = Date.now(); if (lastTap && lastTap.k === k && t - lastTap.t < 450) { lastTap = null; cur.b.phe[s.dataset.f].dau.splice(+g.dataset.i, 1); dirty = true; remark(); } else lastTap = { k, t }; }
async function save() {
  if (document.querySelector('#oSide .bad')) { alert('Có ô điểm vượt mức tối đa.'); return false; }
  try { await put(cur); cur.org.b = cur.b; cur.org.saved = true; dirty = false; cur.b = JSON.parse(JSON.stringify(cur.b)); $('#oTtl').textContent = 'STT ' + cur.b.stt + ' – ' + TT[cur.b.tt] + ' (đã lưu)'; return true; } catch (e) { fail(e); return false; }
}
async function back(force) { if (!force && dirty && !confirm('Bài này chưa lưu. Bỏ thay đổi?')) return; cur = null; dirty = false; show('cList'); await load().catch(fail); }
async function step(k) { if (dirty && !confirm('Bài này chưa lưu. Bỏ thay đổi?')) return; const v = list.filter(x => !x.b.an), i = v.indexOf(cur.org) + k; if (v[i]) await open(v[i]).catch(fail); }
$('#oBack').onclick = () => back(); $('#oPrev').onclick = () => step(-1); $('#oNext').onclick = () => step(1); $('#oSave').onclick = save;
$('#oOk').onclick = async () => { if (!Object.keys(cur.b.diem || {}).length) return alert('Bài này chưa có điểm.'); const o = cur.b.tt; cur.b.tt = 'duyet'; if (!await save()) cur.b.tt = o; };
async function split() {
  const b = cur.b; if (b.trang.length < 2) return alert('Bài chỉ có một trang, không tách được.');
  const s = prompt('Bài có ' + b.trang.length + ' trang. Bài mới gồm các trang nào? Ví dụ: 3,4'); if (!s) return;
  const n = [...new Set(s.split(/[,\s]+/).map(Number))].filter(k => k >= 1 && k <= b.trang.length); if (!n.length || n.length === b.trang.length) return alert('Số trang chưa đúng.');
  const st = prompt('STT của học sinh có các trang đó?'); if (!st) return;
  const t = n.map(k => b.trang[k - 1]), nb = { id: rid(), stt: st.trim(), trang: t, tt: '', de: '', diem: {}, nx: '', phe: {} };
  b.trang = b.trang.filter(f => !t.includes(f)); t.forEach(f => { if (b.phe) delete b.phe[f]; });
  try { await put(cur, [nb]); await back(true); } catch (e) { fail(e); }
}
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
// nhớ bài trên máy thay đổi (sau khi Claude chấm) khi thầy quay lại trang
addEventListener('focus', () => { if (!root.hidden && !$('#cList').hidden && window.quetbai.dir && !document.querySelector('#cTab [data-c]:checked')) load().catch(() => {}); });

/* ---------- Claude có đang trực không; tự làm mới khi đang chấm ---------- */
async function duty() {
  const d = window.quetbai.dir; if (!d) return false; let j = {}; try { j = await readJson(d, 'truc.json', {}); } catch (e) {}
  const age = Date.now() - (j.luc || 0), on = (j.tt === 'truc' && age < 90000) || (j.tt === 'dangcham' && age < 2700000);
  const el = $('#cTruc'); el.textContent = !on ? '○ Claude chưa trực. Mở Claude và nhắn: trực chấm bài' : j.tt === 'truc' ? '● Claude đang trực, bấm Chấm ngay là chấm' : '● Claude đang chấm…';
  el.style.color = on ? 'var(--ok)' : 'var(--warn)'; return on;
}
let ticking = false;
setInterval(async () => {
  if (ticking || root.hidden || $('#cList').hidden || document.hidden || !window.quetbai.dir) return; ticking = true;
  try { await duty(); if (list.some(x => x.b.tt === 'cho' || x.b.tt === 'dang') && !document.querySelector('#cTab [data-c]:checked')) await load(); } catch (e) {} ticking = false;
}, 6000);

/* ---------- in ---------- */
$('#cPrn').onclick = async () => {
  const pk = picked(), v = (pk.length ? pk : list).filter(x => !x.b.an && (x.b.tt === 'nhap' || x.b.tt === 'duyet')); if (!v.length) return alert('Chưa có bài nào được chấm.');
  const nd = v.filter(x => x.b.tt !== 'duyet').length; if (nd && !confirm('Có ' + nd + ' bài chưa duyệt. Vẫn in?')) return;
  $('#cMsg').textContent = 'Đang chuẩn bị ' + v.length + ' bài…';
  try { let h = ''; for (const x of v) for (const f of x.b.trang) h += await svg(x, f); $('#cPrint').innerHTML = h; await Promise.all([...$('#cPrint').querySelectorAll('image')].map(i => { const m = new Image(); m.src = i.getAttribute('href'); return m.decode(); })); if (!window.quetbai.noPrint) window.print(); table(); } catch (e) { fail(e); }
};
addEventListener('afterprint', () => { $('#cPrint').textContent = ''; });

/* ---------- cho điện thoại xem (chỉ đọc) ---------- */
const CSS = 'text{font-family:"Segoe Print",cursive;fill:#e01010;stroke:#fff;stroke-width:9px;paint-order:stroke;stroke-linejoin:round}.ix{font-family:"Times New Roman",serif;font-style:italic}.l{stroke:#e01010;fill:none;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}';
async function view(m) {
  const d = window.quetbai.dir; if (!d) throw new Error('dir');
  if (m.q === 'ds') {
    const cl = []; for await (const [n, h] of d.entries()) if (h.kind === 'directory') cl.push(n);
    cl.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })); const c = cl.includes(m.cls) ? m.cls : cl.includes(cls) ? cls : cl[0] || '', rows = [];
    if (c) {
      const cd = await d.getDirectoryHandle(c), dj = await readJson(cd, 'de.json', { de: [] });
      for await (const [n, h] of cd.entries()) {
        if (h.kind !== 'directory') continue; let j; try { j = await readJson(h, 'cham.json', { bai: [] }); } catch (e) { continue; }
        for (const b of j.bai) if (!b.an && (b.tt === 'nhap' || b.tt === 'duyet')) { const q = (dj.de || []).find(k => k.ten === b.de), ks = q && q.y.length ? q.y.map(k => k[0]) : Object.keys(b.diem || {}); rows.push({ ma: n, id: b.id, stt: String(b.stt), de: b.de || '', tt: b.tt, tong: total(b), nx: b.nx || '', y: ks.map(k => [k, +(b.diem || {})[k] || 0]), trang: b.trang }); }
      }
      rows.sort((a, b) => a.stt.localeCompare(b.stt, 'vi', { numeric: true }));
    }
    return new Blob([JSON.stringify({ classes: cl, cls: c, rows })]);
  }
  if (m.q !== 'trang' || !/^trang-\d+\.jpe?g$/i.test(m.f)) throw new Error('q');
  const h = await (await d.getDirectoryHandle(String(m.cls))).getDirectoryHandle(String(m.ma)), j = await readJson(h, 'cham.json', { bai: [] }), b = j.bai.find(k => k.id === m.bai && !k.an && (k.tt === 'nhap' || k.tt === 'duyet'));
  if (!b || !b.trang.includes(m.f)) throw new Error('bai');
  const file = await (await h.getFileHandle(m.f)).getFile(), u = URL.createObjectURL(file), im = new Image(); im.src = u;
  try {
    await im.decode(); const p = (b.phe || {})[m.f] || { w: 1624, dau: [] }, w = p.w || 1624, H = Math.round(w * im.naturalHeight / im.naturalWidth), c = document.createElement('canvas'); c.width = w; c.height = H;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, H);
    const su = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}" viewBox="0 0 ${w} ${H}"><style>${CSS}</style>${(p.dau || []).map((l, i) => mark(b, l, i)).join('')}</svg>`], { type: 'image/svg+xml' })), si = new Image(); si.src = su;
    try { await si.decode(); x.drawImage(si, 0, 0); } finally { URL.revokeObjectURL(su); }
    return await new Promise((ok, no) => c.toBlob(k => k ? ok(k) : no(new Error('jpg')), 'image/jpeg', .82));
  } finally { URL.revokeObjectURL(u); }
}

/* ---------- Excel (.xlsx tự tạo) ---------- */
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function zip(files) {
  const E = new TextEncoder(), out = [], cen = []; let off = 0;
  const hd = (sig, f) => { const d = new DataView(new ArrayBuffer(sig)); f(d); return new Uint8Array(d.buffer); };
  for (const [name, text] of files) {
    const n = E.encode(name), b = E.encode(text); let c = -1; for (const k of b) c = CRC[(c ^ k) & 255] ^ (c >>> 8); c = (c ^ -1) >>> 0;
    const L = hd(30, d => { d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(6, 0x800, true); d.setUint16(12, 0x21, true); d.setUint32(14, c, true); d.setUint32(18, b.length, true); d.setUint32(22, b.length, true); d.setUint16(26, n.length, true); });
    const K = hd(46, d => { d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 0x21, true); d.setUint32(16, c, true); d.setUint32(20, b.length, true); d.setUint32(24, b.length, true); d.setUint16(28, n.length, true); d.setUint32(42, off, true); });
    out.push(L, n, b); cen.push(K, n); off += 30 + n.length + b.length;
  }
  const cs = cen.reduce((s, k) => s + k.length, 0), end = hd(22, d => { d.setUint32(0, 0x06054b50, true); d.setUint16(8, files.length, true); d.setUint16(10, files.length, true); d.setUint32(12, cs, true); d.setUint32(16, off, true); });
  return new Blob(out.concat(cen, end), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const col = n => { let s = ''; for (n++; n; n = (n - 1) / 26 | 0) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
function xlsx() {
  const v = list.filter(x => !x.b.an && (x.b.tt === 'nhap' || x.b.tt === 'duyet')), keys = []; de.forEach(d => d.y.forEach(k => { if (!keys.includes(k[0])) keys.push(k[0]); })); v.forEach(x => Object.keys(x.b.diem).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
  const run = s => '<is>' + String(s || '').split(/((?<!\p{L})x(?!\p{L}))/u).filter(Boolean).map(t => `<r><rPr>${t === 'x' ? '<i/>' : ''}<sz val="13"/><rFont val="Times New Roman"/></rPr><t xml:space="preserve">${esc(t)}</t></r>`).join('') + '</is>';
  const T = (r, c, s, st) => s ? `<c r="${col(c)}${r}" s="${st}" t="inlineStr">${run(s)}</c>` : `<c r="${col(c)}${r}" s="${st}"/>`, N = (r, c, n) => `<c r="${col(c)}${r}" s="1"><v>${n}</v></c>`, n = keys.length;
  let rows = `<row r="1">${['STT', 'Đề'].concat(keys, ['Tổng', 'Trạng thái', 'Nhận xét']).map((h, c) => `<c r="${col(c)}1" s="3" t="inlineStr"><is><t>${esc(h)}</t></is></c>`).join('')}</row>`;
  v.forEach((x, i) => { const r = i + 2, b = x.b; rows += `<row r="${r}">${/^\d+$/.test(b.stt) ? N(r, 0, +b.stt) : T(r, 0, b.stt, 1)}${T(r, 1, b.de, 1)}${keys.map((k, c) => b.diem[k] == null ? `<c r="${col(c + 2)}${r}" s="1"/>` : N(r, c + 2, +b.diem[k])).join('')}<c r="${col(n + 2)}${r}" s="3"><f>SUM(C${r}:${col(n + 1)}${r})</f><v>${Math.round(total(b) * 100) / 100}</v></c>${T(r, n + 3, b.tt === 'duyet' ? 'Đã duyệt' : 'Chờ duyệt', 1)}${T(r, n + 4, b.nx, 2)}</row>`; });
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const bd = '<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border>', xf = (f, h, w) => `<xf numFmtId="0" fontId="${f}" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${w ? ' wrapText="1"' : ''}/></xf>`;
  return { v, blob: zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${esc(cls.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Diem')}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="13"/><name val="Times New Roman"/></font><font><b/><sz val="13"/><name val="Times New Roman"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(0, 'center')}${xf(0, 'left', 1)}${xf(1, 'center')}</cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="${n + 3}" width="8" customWidth="1"/><col min="${n + 4}" max="${n + 4}" width="14" customWidth="1"/><col min="${n + 5}" max="${n + 5}" width="60" customWidth="1"/></cols><sheetData>${rows}</sheetData><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`]]) };
}
$('#cXls').onclick = () => {
  const { v, blob } = xlsx(); if (!v.length) return alert('Chưa có bài nào được chấm.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Bang_diem_' + cls + '.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const nd = v.filter(x => x.b.tt !== 'duyet').length; $('#cMsg').textContent = 'Đã xuất ' + v.length + ' bài' + (nd ? ', trong đó ' + nd + ' bài chưa duyệt.' : '.');
};
window.quetbai.cham = { open: () => { duty(); classes().catch(fail); }, view, phoneOk: () => $('#cPhone').checked, xlsx };
})();
