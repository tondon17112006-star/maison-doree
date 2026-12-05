import ExcelJS from 'exceljs';
import type { RevenueReport } from './revenue.service.js';

const moneyFormat = '#,##0" ₫";[Red](#,##0" ₫");0" ₫"';
export function excelText(value: string) {
  const clean = [...value].filter(c => !/\p{Cc}/u.test(c) || ['\n', '\r', '\t'].includes(c)).join('').slice(0, 32000);
  return /^[\s\uFEFF]*[=+\-@]/u.test(clean) ? `'${clean}` : clean;
}
// Excel retains only 15 decimal digits. Larger integers remain exact text, never rounded doubles.
function amountCell(cell: ExcelJS.Cell, amount: string) {
  cell.value = BigInt(amount) > 999999999999999n || BigInt(amount) < -999999999999999n ? amount : Number(amount);
  cell.numFmt = typeof cell.value === 'string' ? '@' : moneyFormat;
  cell.alignment = { horizontal: 'right', vertical: 'middle' };
}
function sheet(book: ExcelJS.Workbook, name: string, title: string, widths: number[]) {
  const s = book.addWorksheet(name, { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: .25, right: .25, top: .25, bottom: .25, header: 0, footer: 0 } } });
  s.columns = [{ width: 2 }, ...widths.map(width => ({ width }))];
  s.getCell('B2').value = title; s.getCell('B3').value = name;
  for (let c = 2; c <= widths.length + 1; c++) s.getCell(2, c).border = { bottom: { style: 'thin', color: { argb: 'FFC6A667' } } };
  return s;
}
function header(s: ExcelJS.Worksheet, row: number, labels: string[]) {
  labels.forEach((label, i) => { const c = s.getCell(row, i + 2); c.value = label; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
  s.getRow(row).height = 28;
}
export async function buildRevenueXlsx(report: RevenueReport) {
  const book = new ExcelJS.Workbook(); book.creator = 'Maison Dorée'; book.created = new Date(report.generatedAt);
  book.calcProperties.fullCalcOnLoad = true;
  const summary = sheet(book, 'Tong hop', 'Maison Dorée — Doanh thu', [46, 30, 27, 27, 27]);
  summary.getCell('B5').value = 'Kỳ báo cáo (Asia/Ho_Chi_Minh)'; summary.getCell('C5').value = `${report.filter.from} / ${report.filter.to}`;
  summary.getCell('B6').value = 'Thời điểm lấy dữ liệu'; summary.getCell('C6').value = new Date(report.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const metrics = [['Tiền đã thu', report.summary.collected], ['Tiền hoàn thành công', report.summary.refunded], ['Doanh thu thuần', report.summary.netRevenue]];
  metrics.forEach(([label, amount], i) => { summary.getCell(i + 8, 2).value = label!; amountCell(summary.getCell(i + 8, 3), amount!); });
  [['Số đơn có thu', report.summary.orderCount], ['Giao dịch thu thành công', report.summary.transactionCount], ['Giao dịch hoàn thành công', report.summary.refundCount]].forEach(([label, value], i) => { summary.getCell(i + 11, 2).value = label!; summary.getCell(i + 11, 3).value = value!; summary.getCell(i + 11, 3).numFmt = '#,##0'; });
  summary.getCell('B15').value = 'Thu theo paidAt; hoàn theo verifiedAt. REFUNDED giữ khoản thu gốc.';
  summary.getCell('B15').alignment = { wrapText: true }; summary.getRow(15).height = 42;
  summary.getCell('B16').value = 'Số tiền >15 chữ số lưu dạng văn bản để giữ chính xác.'; summary.getCell('B16').alignment = { wrapText: true }; summary.getRow(16).height = 28;
  header(summary, 18, ['Kỳ', 'Tiền thu (VND)', 'Tiền hoàn (VND)', 'Thuần (VND)']);
  report.series.forEach((r, i) => { summary.getCell(i + 19, 2).value = r.period; amountCell(summary.getCell(i + 19, 3), r.collected); amountCell(summary.getCell(i + 19, 4), r.refunded); amountCell(summary.getCell(i + 19, 5), r.netRevenue); });
  const top = 21 + report.series.length;
  header(summary, top, ['Món bán chạy', 'Số phần', 'Số đơn', 'Thành tiền món (VND)']);
  report.topItems.forEach((r, i) => { const row = top + 1 + i; summary.getCell(row, 2).value = excelText(r.name); summary.getCell(row, 2).alignment = { wrapText: true }; summary.getRow(row).height = 28; summary.getCell(row, 3).value = Number(r.quantity); summary.getCell(row, 4).value = r.orderCount; amountCell(summary.getCell(row, 5), r.itemTotal); });
  const noteRow = top + report.topItems.length + 2;
  summary.getCell(noteRow, 2).value = 'TOP: món của đơn có thu trong kỳ, đếm một lần/đơn; chưa phân bổ hoàn tiền theo món.';
  summary.getCell(noteRow, 2).alignment = { wrapText: true }; summary.getRow(noteRow).height = 42;
  const detail = sheet(book, 'Chi tiet', 'Maison Dorée — Chi tiết thu và hoàn', [15, 40, 40, 20, 24, 28]);
  detail.getCell('B5').value = 'Nguồn: MaisonDoreeDB / Payments và Refunds. Thời gian Việt Nam (UTC+07:00).';
  detail.getCell('B5').alignment = { wrapText: false }; detail.getRow(5).height = 14;
  header(detail, 7, ['Loại', 'Mã giao dịch', 'Mã đơn', 'Phương thức', 'Thời điểm (VN)', 'Số tiền (VND)']);
  report.transactions.forEach((r, i) => {
    const row = detail.getRow(i + 8);
    row.getCell(2).value = r.kind === 'PAYMENT' ? 'Thu tiền' : 'Hoàn tiền'; row.getCell(3).value = excelText(r.id); row.getCell(4).value = excelText(r.orderCode); row.getCell(5).value = excelText(r.method);
    // A typed Excel date representing the local wall clock; no locale-dependent date string.
    row.getCell(6).value = new Date(Date.parse(r.occurredAt) + 420 * 60000); row.getCell(6).numFmt = 'dd/mm/yyyy hh:mm:ss'; amountCell(row.getCell(7), r.amount);
  });
  detail.views = [{ state: 'frozen', xSplit: 2, ySplit: 7, showGridLines: false }];
  detail.autoFilter = { from: 'B7', to: `G${Math.max(7, report.transactions.length + 7)}` }; detail.pageSetup.printTitlesRow = '1:7';
  for (const s of [summary, detail]) {
    s.eachRow(row => {
      if (!row.height) row.height = 14;
      row.eachCell(cell => { cell.font = { name: 'Helvetica Neue', size: row.number === 2 ? 14 : 10, color: { argb: 'FF38261F' }, bold: row.number === 2 || (s === summary && row.number === 10) }; cell.alignment = { ...cell.alignment, vertical: 'middle' }; });
    });
    s.pageSetup.printArea = `B2:${s === summary ? 'F' : 'G'}${s.rowCount}`;
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
