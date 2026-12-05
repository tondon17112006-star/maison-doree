import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { revenueBounds, revenueQuery } from './revenue.validators.js';
import { subtractMoney } from './revenue.repository.js';
import { buildRevenueXlsx, excelText } from './revenue.xlsx.js';
import type { RevenueReport } from './revenue.service.js';

describe('revenue dates and exact amounts', () => {
  it('uses inclusive Vietnam dates and an exclusive UTC end', () => {
    expect(revenueBounds({ from: '2026-11-30', to: '2026-11-30' })).toEqual({ start: new Date('2026-11-29T17:00:00Z'), end: new Date('2026-11-30T17:00:00Z') });
  });
  it.each([{ from: '2026-02-30', to: '2026-03-01' }, { from: '2026-03-02', to: '2026-03-01' }, { from: '2026-01-01', to: '2027-01-02' }, { from: '2026-01-01', to: '2026-01-02', timezone: 'UTC' }, { from: '2026-01-01', to: '2026-01-02', page: 0 }, { from: '2026-01-01', to: '2026-01-02', pageSize: 101 }, { from: "2026-01-01';DROP TABLE Payments;--", to: '2026-01-02' }])('rejects invalid or injected input %#', raw => { expect(revenueQuery.safeParse(raw).success).toBe(false); });
  it('accepts leap days and 366-day bounded reports', () => { expect(revenueQuery.safeParse({ from: '2028-01-01', to: '2028-12-31' }).success).toBe(true); });
  it('subtracts without rounding 38-digit totals or clamping negative periods', () => {
    expect(subtractMoney('99999999999999999999999999999999999999', '1')).toBe('99999999999999999999999999999999999998'); expect(subtractMoney('0', '50000')).toBe('-50000');
  });
});
describe('revenue XLSX', () => {
  it.each(['=HYPERLINK("https://invalid")', '+1+1', '-CMD', '@SUM(A1)', ' \t=1+1'])('neutralizes untrusted Excel text %s', value => { expect(excelText(value).startsWith("'")).toBe(true); });
  it('round-trips summary/detail, numeric VND, dates, precision and no formulas', async () => {
    const report: RevenueReport = { filter: { from: '2026-11-30', to: '2026-11-30', groupBy: 'day', page: 1, pageSize: 20, timezone: 'Asia/Ho_Chi_Minh', startUtc: '2026-11-29T17:00:00Z', endUtcExclusive: '2026-11-30T17:00:00Z' }, page: 1, pageSize: 20, generatedAt: '2026-12-03T06:00:00Z', summary: { collected: '999999999999999997', refunded: '776000', netRevenue: '999999999999223997', orderCount: 2, transactionCount: 2, refundCount: 1 }, series: [{ period: '2026-11-30', collected: '999999999999999997', refunded: '776000', netRevenue: '999999999999223997' }], topItems: [{ menuItemId: 'id', name: '=CMD()', quantity: '2', orderCount: 1, itemTotal: '776000' }], total: 2, transactions: [{ id: 'one', orderId: 'id', orderCode: '=HYPERLINK("https://invalid")', method: 'CASH', kind: 'PAYMENT', occurredAt: '2026-11-30T14:31:04.018Z', amount: '776000' }, { id: 'two', orderId: 'id', orderCode: 'MD-O-2', method: 'CASH', kind: 'PAYMENT', occurredAt: '2026-11-30T01:00:00Z', amount: '999999999999999997' }] };
    const book = new ExcelJS.Workbook(); await book.xlsx.load(Uint8Array.from(await buildRevenueXlsx(report)).buffer);
    expect(book.worksheets.map(s => s.name)).toEqual(['Tong hop', 'Chi tiet']);
    const summary = book.getWorksheet('Tong hop')!, detail = book.getWorksheet('Chi tiet')!;
    expect(summary.getCell('C8').value).toBe(report.summary.collected); expect(summary.getCell('C9').value).toBe(776000); expect(summary.getCell('C10').value).toBe(report.summary.netRevenue);
    expect(detail.getCell('G8').value).toBe(776000); expect(detail.getCell('G8').numFmt).toContain('₫'); expect(detail.getCell('G9').value).toBe('999999999999999997'); expect(detail.getCell('G9').numFmt).toBe('@');
    expect(detail.getCell('F8').value).toEqual(new Date('2026-11-30T21:31:04.018Z')); expect(detail.getCell('D8').value).toBe("'" + report.transactions[0]!.orderCode);
    for (const sheet of book.worksheets) sheet.eachRow(row => row.eachCell(cell => expect(cell.type).not.toBe(ExcelJS.ValueType.Formula)));
    expect(detail.autoFilter).toBeDefined(); expect(detail.views[0]).toMatchObject({ state: 'frozen', ySplit: 7 });
  });
});
