/**
 * Thống kê tuyên dương – vi phạm theo lớp (gửi GVCN).
 * Tự ghi tệp .xlsx (JSZip) để có khung, chữ đậm, màu tiêu đề và khổ in ngang – thư viện đọc Excel không ghi được định dạng.
 */
// Tổng bề rộng ~148 ký tự = vừa khổ A4 ngang ở cỡ chữ thật (rộng hơn thì khi in Excel phải thu nhỏ chữ)
const COLS = [
  { t: 'STT', w: 4.5 }, { t: 'Lớp', w: 5.5 }, { t: 'Họ và tên', w: 19 }, { t: 'Tuyên dương', w: 19 }, { t: 'Điểm cộng tuyên dương', w: 8 },
  { t: 'Ngày tuyên dương', w: 11 }, { t: 'Vi phạm', w: 20 }, { t: 'Điểm trừ vi phạm', w: 8 }, { t: 'Ngày vi phạm', w: 11 }, { t: 'Người ghi nhận', w: 12 },
  { t: 'Ghi chú', w: 15 }, { t: 'Tổng điểm cộng trừ', w: 8 }, { t: 'Xếp thứ', w: 6.5 }
];
// Chỉ số kiểu ô (cellXfs) trong styles.xml bên dưới
const S = { title: 1, sub: 2, head: 3, text: 4, center: 5, plus: 6, minus: 7, totalLabel: 8, totalNum: 9, foot: 10, footBold: 11, rank: 12, totalPlus: 13, totalMinus: 14, rankSmall: 15 };

// Chức danh viết tắt cho gọn cột Người ghi nhận
const SHORT_ROLE = { 'Ban chỉ huy Liên đội': 'BCHLĐ', 'Tổng phụ trách Đội': 'TPT' };

/** "Tuần 16" hoặc "Tuần 14 đến 17": các tuần học có ngày nằm trong khoảng báo cáo; không có tuần nào → trống. */
export function weekLabel(weeks, from, to) {
  const nos = (weeks || []).filter(w => w.start_date <= to && w.end_date >= from).map(w => Number(w.week_no)).sort((a, b) => a - b);
  if (!nos.length) return '';
  return nos.length === 1 ? `Tuần ${nos[0]}` : `Tuần ${nos[0]} đến ${nos[nos.length - 1]}`;
}

const vnDate = k => (k ? k.split('-').reverse().join('/') : '');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colL = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** Ghi chú hiển thị: bỏ tiền tố [Sổ trực] do hệ thống thêm, ghi rõ nguồn sổ trực. */
function noteOf(it) {
  const n = String(it.note || '').replace(/^\[Sổ trực\]\s*/, '').trim();
  return [it.logbook ? 'Theo sổ trực' : '', n].filter(Boolean).join('; ');
}

/** Dựng dữ liệu một lớp: mỗi bản ghi một dòng; tuyên dương điền 3 cột tuyên dương, vi phạm điền 3 cột vi phạm. */
export function classRows(cls, items) {
  const rows = items.filter(i => i.class_id === cls.class_id).map((it, k) => {
    const praise = it.kind === 'CONG' || it.points > 0;
    const who = it.student_name || (it.collective ? '(Tập thể lớp)' : '');
    return { stt: k + 1, lop: cls.name, who, praise, name: it.type_name, points: it.points, date: vnDate(it.date), by: SHORT_ROLE[it.recorder] || it.recorder || '', note: noteOf(it) };
  });
  const sumPlus = rows.filter(r => r.praise).reduce((s, r) => s + Number(r.points || 0), 0);
  const sumMinus = rows.filter(r => !r.praise).reduce((s, r) => s + Number(r.points || 0), 0);
  return { rows, nPlus: rows.filter(r => r.praise).length, nMinus: rows.filter(r => !r.praise).length, sumPlus, sumMinus };
}

function cell(ref, v, s) {
  if (typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
  if (v === '' || v == null) return `<c r="${ref}" s="${s}"/>`;
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

const r2 = x => Math.round(x * 100) / 100;
const last = COLS.length - 1;

/** Khung chung của một trang tính: 5 dòng đầu (trường, tiêu đề, tuần – ngày, dòng trống, tiêu đề cột) + bộ thêm dòng / gộp ô. */
function startSheet(title, meta, extra) {
  const rows = [], merges = [];
  const row = (cells, ht) => { const n = rows.length + 1; rows.push(`<row r="${n}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells.map(([c, v, s]) => cell(colL(c) + n, v, s)).join('')}</row>`); return n; };
  const span = (r, c1, c2) => merges.push(`${colL(c1)}${r}:${colL(c2)}${r}`);
  span(row([[0, 'LIÊN ĐỘI ' + (meta.school || 'TRƯỜNG THCS GIAO TIẾN').toUpperCase(), S.sub]]), 0, last);
  span(row([[0, title, S.title]], 24), 0, last);
  span(row([[0, `${meta.week ? meta.week + ' – ' : ''}Từ ngày ${vnDate(meta.from)} đến ngày ${vnDate(meta.to)}${extra || ''}`, S.sub]]), 0, last);
  row([]);
  row(COLS.map((c, i) => [i, c.t, S.head]), 62);
  return { rows, merges, row, span };
}

const itemCells = r => [[0, r.stt, S.center], [1, r.lop, S.center], [2, r.who, S.text],
  [3, r.praise ? r.name : '', S.text], [4, r.praise ? r.points : '', S.plus], [5, r.praise ? r.date : '', S.center],
  [6, r.praise ? '' : r.name, S.text], [7, r.praise ? '' : r.points, S.minus], [8, r.praise ? '' : r.date, S.center],
  [9, r.by, S.center], [10, r.note, S.text], [11, '', S.center], [12, '', S.center]];

const totalCells = (label, d, rank, rankStyle) => [[0, label, S.totalLabel], [1, '', S.totalLabel], [2, '', S.totalLabel],
  [3, `${d.nPlus} lượt`, S.totalNum], [4, r2(d.sumPlus), S.totalPlus], [5, '', S.totalNum],
  [6, `${d.nMinus} lượt`, S.totalNum], [7, r2(d.sumMinus), S.totalMinus], [8, '', S.totalNum], [9, '', S.totalNum], [10, '', S.totalNum],
  [11, r2(d.sumPlus + d.sumMinus), S.totalNum], [12, rank || '', rank ? rankStyle : S.totalNum]];

const signDate = () => { const d = new Date(); return `Giao Tiến, ngày ${d.getDate()} tháng ${d.getMonth() + 1} năm ${d.getFullYear()}`; };

/** Thứ tự lớp: 6A1, 6A2 … 6B1 … 7A1 … 9B3. */
export const byClassName = (a, b) => String(a.name).localeCompare(String(b.name), 'vi', { numeric: true });

/** Trang tổng hợp nhiều lớp: đủ mọi lượt tuyên dương, vi phạm theo thứ tự lớp; cuối mỗi lớp là dòng cộng điểm và xếp thứ. */
function summaryXml(title, classes, items, meta, extra) {
  const { rows, merges, row, span } = startSheet(title, meta, extra);
  const sum = { nPlus: 0, nMinus: 0, sumPlus: 0, sumMinus: 0 };
  let stt = 0;
  for (const c of classes) {
    const d = classRows(c, items);
    for (const r of d.rows) row(itemCells({ ...r, stt: ++stt }));
    span(row(totalCells('Cộng lớp ' + c.name, d, c.rank, S.rankSmall), 20), 0, 2);
    for (const k of Object.keys(sum)) sum[k] += d[k];
  }
  span(row(totalCells(`Tổng cộng ${classes.length} lớp`, sum), 27), 0, 2);
  row([]);
  span(row([[7, signDate(), S.foot]]), 7, last);
  span(row([[7, 'TỔNG PHỤ TRÁCH ĐỘI', S.footBold]]), 7, last);
  for (let i = 0; i < 4; i++) row([]);
  span(row([[7, meta.tpt || '', S.footBold]]), 7, last);
  return sheetDoc(rows, merges);
}

/** Các trang tổng hợp đặt đầu tệp: từng khu, rồi tất cả các lớp (chỉ khi có từ hai khu trở lên). */
function summarySheets(classes, data, meta) {
  const list = (data.campuses || []).map((c, i) => ({ label: /phân hiệu/i.test(c.name) ? 'Phân hiệu' : i === 0 ? 'Trụ sở chính' : c.name, classes: classes.filter(x => x.campus_id === c.campus_id) })).filter(g => g.classes.length);
  const out = list.map(g => ({ name: 'TH ' + g.label, xml: summaryXml(`TỔNG HỢP THI ĐUA CÁC LỚP ${g.label.toUpperCase()}`, g.classes, data.items, meta) }));
  if (list.length !== 1) out.push({ name: `TH ${classes.length} lớp`, xml: summaryXml(`TỔNG HỢP THI ĐUA ${classes.length} LỚP TOÀN TRƯỜNG`, classes, data.items, meta, list.length ? ' (mỗi khu xếp thứ riêng)' : '') });
  return out;
}

function sheetXml(cls, data, meta) {
  const { rows, merges, row, span } = startSheet(`THỐNG KÊ TUYÊN DƯƠNG – VI PHẠM LỚP ${cls.name}`, meta);
  if (!data.rows.length) {
    span(row([[0, 'Không có tuyên dương hay vi phạm nào đã duyệt trong thời gian này.', S.center], ...COLS.slice(1).map((_, i) => [i + 1, '', S.center])]), 0, last);
  }
  for (const r of data.rows) row(itemCells(r));
  span(row(totalCells('Tổng cộng', data, cls.rank, S.rank), 27), 0, 2);
  row([]);
  span(row([[7, signDate(), S.foot]]), 7, last);
  span(row([[1, 'GIÁO VIÊN CHỦ NHIỆM', S.footBold], [7, 'TỔNG PHỤ TRÁCH ĐỘI', S.footBold]]), 7, last);
  span(rows.length, 1, 3);
  for (let i = 0; i < 4; i++) row([]); // chừa chỗ ký
  span(row([[1, cls.homeroom_name || '', S.footBold], [7, meta.tpt || '', S.footBold]]), 7, last);
  span(rows.length, 1, 3);
  return sheetDoc(rows, merges);
}

function sheetDoc(rows, merges) {
  const cols = COLS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData>${rows.join('')}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="8">
<font><sz val="11"/><name val="Times New Roman"/></font>
<font><b/><sz val="14"/><color rgb="FF0D47A1"/><name val="Times New Roman"/></font>
<font><i/><sz val="11"/><name val="Times New Roman"/></font>
<font><b/><sz val="11"/><name val="Times New Roman"/></font>
<font><b/><sz val="11"/><color rgb="FF1B5E20"/><name val="Times New Roman"/></font>
<font><b/><sz val="11"/><color rgb="FFB71C1C"/><name val="Times New Roman"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
<font><b/><sz val="18"/><color rgb="FFB71C1C"/><name val="Times New Roman"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8EFFF"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFEB3B"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="3">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FF94A3B8"/></left><right style="thin"><color rgb="FF94A3B8"/></right><top style="thin"><color rgb="FF94A3B8"/></top><bottom style="thin"><color rgb="FF94A3B8"/></bottom><diagonal/></border>
<border><left style="medium"><color rgb="FFB71C1C"/></left><right style="medium"><color rgb="FFB71C1C"/></right><top style="medium"><color rgb="FFB71C1C"/></top><bottom style="medium"><color rgb="FFB71C1C"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="16">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="6" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Tên trang tính hợp lệ (≤ 31 ký tự, không chứa []:*?/\) và không trùng. */
function sheetName(name, used) {
  let base = String(name).replace(/[[\]:*?/\\]/g, '-').slice(0, 31) || 'Lop', s = base, k = 2;
  while (used.has(s.toLowerCase())) s = base.slice(0, 28) + '_' + k++;
  used.add(s.toLowerCase());
  return s;
}

/** Tạo tệp .xlsx gồm một trang tính cho mỗi lớp trong danh sách; summary = true: thêm các trang tổng hợp ở đầu tệp. */
export async function buildClassWorkbook(classes, data, { summary = false } = {}) {
  const zip = new window.JSZip();
  const used = new Set();
  const meta = { school: data.school_name, from: data.from, to: data.to, tpt: data.tpt_name, week: weekLabel(data.weeks, data.from, data.to) };
  const list = summary ? [...classes].sort(byClassName) : classes;
  const sheets = [...(summary ? summarySheets(list, data, meta) : []), ...list.map(c => ({ name: c.name, xml: sheetXml(c, classRows(c, data.items), meta) }))]
    .map((s, i) => ({ xml: s.xml, name: sheetName(s.name, used), file: `sheet${i + 1}.xml` }));
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets.map(s => `<Override PartName="/xl/worksheets/${s.file}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
<definedNames>${sheets.map((s, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(s.name).replace(/'/g, "''")}'!$5:$5</definedName>`).join('')}</definedNames>
</workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${s.file}"/>`).join('')}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  zip.file('xl/styles.xml', STYLES);
  for (const s of sheets) zip.file('xl/worksheets/' + s.file, s.xml);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
}
