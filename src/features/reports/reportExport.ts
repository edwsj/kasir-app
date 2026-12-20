import { getSettings } from '@/db';
import { addPrintJob } from '@/features/printer/printerService';
import { finish, newDoc, storeHeader, type PrintSettings } from '@/features/printer/templates';
import { plainText, toCsv } from '@/lib/csv';
import { formatDateTime } from '@/lib/date';
import { daysOf, describeRange, isoDate, type DateRange } from '@/lib/dateRange';
import { formatNumber, formatRupiah } from '@/lib/format';
import { byCount, loadReport, share, type Report } from './report';

type Row = [label: string, amount: number];

/** Dari omzet kotor sampai uang yang diterima; dipakai di layar, CSV, dan cetakan. */
export function summaryRows({ summary: s }: Report) {
  const deductions: Row[] = [
    ['Diskon', -s.discount],
    ['Pajak di dalam harga', -s.includedTax],
  ];
  const additions: Row[] = [
    ['Service', s.service],
    ['Pajak', s.tax],
    ['Pembulatan', s.rounding],
  ];
  return { deductions, additions };
}

// ---------- CSV ----------

export function reportCsv(report: Report): string {
  const { summary: s, methods, types, voids } = report;
  const { deductions, additions } = summaryRows(report);
  return toCsv([
    ['Laporan penjualan', describeRange(report.range)],
    [],
    ['ringkasan', 'nilai'],
    ['Omzet kotor', s.gross],
    ...deductions,
    ['Omzet bersih', s.net],
    ...additions,
    ['Total diterima', s.total],
    ['Jumlah transaksi', s.orders],
    ['Rata-rata per transaksi', s.averagePerOrder],
    ['Jumlah tamu', s.guests],
    ['Rata-rata per tamu', s.averagePerGuest],
    ['Cash', methods.cash.amount],
    ['Transaksi cash', methods.cash.count],
    ['QRIS', methods.qris.amount],
    ['Transaksi QRIS', methods.qris.count],
    ['Dine-in', types.dine_in.amount],
    ['Transaksi dine-in', types.dine_in.count],
    ['Take away', types.take_away.amount],
    ['Transaksi take away', types.take_away.count],
    ['Transaksi batal', voids.count],
    ['Nominal batal', voids.amount],
    [],
    ['kategori', 'sub_kategori', 'nama_menu', 'qty', 'nominal'],
    ...report.items.map((i) => [
      plainText(i.category),
      plainText(i.subcategory),
      plainText(i.name),
      i.count,
      i.amount,
    ]),
  ]);
}

/** "laporan-2026-12-20.csv" atau "laporan-2026-12-01_2026-12-20.csv" */
export function reportFilename({ start, end }: DateRange): string {
  const [from, to] = [isoDate(start), isoDate(end - 1)];
  return `laporan-${from === to ? from : `${from}_${to}`}.csv`;
}

// ---------- Rekap thermal ----------

const TOP = 10;

export function recapDoc(report: Report, s: PrintSettings, now = Date.now()) {
  const doc = newDoc(s);
  const { summary, methods, partial, types, voids, manual } = report;
  const { deductions, additions } = summaryRows(report);
  const rows = (list: Row[]) => {
    for (const [label, amount] of list) if (amount) doc.columns(label, formatNumber(amount));
  };
  const heading = (text: string) => doc.line().bold().text(text).bold(false);

  storeHeader(doc, s);
  doc.align('center').bold().size('tall');
  doc.text(daysOf(report.range).length > 1 ? 'REKAP PENJUALAN' : 'REKAP HARIAN').reset();
  doc.align('center').text(describeRange(report.range)).reset();
  doc.columns('Dicetak', formatDateTime(now)).line();

  doc.columns('Omzet kotor', formatNumber(summary.gross));
  rows(deductions);
  doc.columns('Omzet bersih', formatNumber(summary.net));
  rows(additions);
  doc.bold().size('tall').columns('TOTAL', formatRupiah(summary.total)).reset();
  doc.columns('Transaksi', formatNumber(summary.orders));
  doc.columns('Rata-rata', formatNumber(summary.averagePerOrder));
  if (summary.guests) doc.columns('Tamu', formatNumber(summary.guests));

  heading('PEMBAYARAN');
  doc.columns(`Cash (${methods.cash.count})`, formatNumber(methods.cash.amount));
  doc.columns(`QRIS (${methods.qris.count})`, formatNumber(methods.qris.amount));
  if (partial.cash + partial.qris > 0) {
    doc.text('Order belum lunas, di luar total:');
    rows([
      ['  Cash', partial.cash],
      ['  QRIS', partial.qris],
    ]);
  }

  heading('JENIS PESANAN');
  doc.columns(`Dine-in (${types.dine_in.count})`, formatNumber(types.dine_in.amount));
  doc.columns(`Take away (${types.take_away.count})`, formatNumber(types.take_away.amount));

  if (report.items.length > 0) {
    heading('KATEGORI');
    const total = report.categories.reduce((sum, c) => sum + c.amount, 0);
    for (const c of report.categories) {
      doc.columns(`${c.name} ${share(c.amount, total)}%`, formatNumber(c.amount));
    }
    heading('MENU TERLARIS');
    for (const item of [...report.items].sort(byCount).slice(0, TOP)) {
      doc.columns(item.name, `${item.count}x`);
    }
  }
  if (manual.length > 0) {
    heading('ITEM MANUAL');
    for (const item of manual) {
      doc.columns(`${item.count}x ${item.name}`, formatNumber(item.amount));
    }
  }
  if (voids.count > 0) {
    heading('BATAL');
    doc.columns(`Transaksi (${voids.count})`, formatNumber(voids.amount));
    if (voids.afterPaid.count > 0) {
      doc.columns(`Setelah lunas (${voids.afterPaid.count})`, formatNumber(voids.afterPaid.amount));
    }
    for (const r of voids.reasons) doc.columns(`  ${r.name}`, `${r.count}x`);
  }
  doc.line();
  return finish(doc, s);
}

export async function loadRecapDoc(range: DateRange) {
  const [report, settings] = await Promise.all([loadReport(range), getSettings()]);
  return recapDoc(report, settings);
}

export const printRecap = (range: DateRange) =>
  addPrintJob({
    key: `recap:${range.start}:${range.end}`,
    label: 'Rekap penjualan',
    build: async () => ({ bytes: (await loadRecapDoc(range)).build() }),
  });
