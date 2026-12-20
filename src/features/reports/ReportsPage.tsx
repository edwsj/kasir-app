import { useLiveQuery } from 'dexie-react-hooks';
import { ChartColumn, Download, Printer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { Page } from '@/components/layout/Page';
import { Button, Chip, EmptyState, RangeChips } from '@/components/ui';
import { PrintPreviewSheet } from '@/features/printer/PrintPreviewSheet';
import { useToday } from '@/lib/date';
import { describeRange, resolveRange, TODAY, type RangeChoice } from '@/lib/dateRange';
import { downloadText } from '@/lib/download';
import { formatNumber, formatRupiah } from '@/lib/format';
import { ColumnChart, type Column } from './ColumnChart';
import { byCount, loadReport, share, type NamedTally, type Report } from './report';
import { loadRecapDoc, printRecap, reportCsv, reportFilename, summaryRows } from './reportExport';

/** Rentang bertahan saat berpindah tab. */
const useReportRange = create<{ range: RangeChoice }>(() => ({ range: TODAY }));

export function ReportsPage() {
  const range = useReportRange((s) => s.range);
  const { start, end } = resolveRange(range, useToday());
  const report = useLiveQuery(() => loadReport({ start, end }), [start, end]);
  const [printing, setPrinting] = useState(false);
  const isEmpty = report && report.summary.orders + report.voids.count === 0;

  return (
    <Page
      title="Laporan"
      subtitle={describeRange({ start, end })}
      toolbar={
        <div className="flex gap-2 overflow-x-auto px-4 pb-3">
          <RangeChips
            options={['today', 'yesterday', '7d', 'month', 'lastMonth', 'custom']}
            value={range}
            onChange={(next) => useReportRange.setState({ range: next })}
          />
        </div>
      }
      footer={
        report &&
        !isEmpty && (
          <>
            <Button
              variant="secondary"
              className="flex-1 px-2!"
              onClick={() =>
                downloadText(
                  reportFilename(report.range),
                  reportCsv(report),
                  'text/csv;charset=utf-8',
                )
              }
            >
              <Download className="size-5" aria-hidden />
              Export CSV
            </Button>
            <Button className="flex-1 px-2!" onClick={() => setPrinting(true)}>
              <Printer className="size-5" aria-hidden />
              Cetak rekap
            </Button>
          </>
        )
      }
    >
      {isEmpty && (
        <EmptyState
          icon={ChartColumn}
          title="Belum ada penjualan"
          description="Tidak ada transaksi selesai di tanggal ini."
        />
      )}
      {report && !isEmpty && <ReportBody report={report} />}
      {printing && (
        <PrintPreviewSheet
          title="Rekap penjualan"
          load={() => loadRecapDoc({ start, end })}
          onPrint={() => printRecap({ start, end })}
          onClose={() => setPrinting(false)}
        />
      )}
    </Page>
  );
}

function ReportBody({ report }: { report: Report }) {
  const { types, voids, manual, days } = report;
  const hasSales = report.summary.orders > 0;
  return (
    <div className="divide-y divide-line">
      {hasSales && (
        <>
          <SummarySection report={report} />
          <MethodSection report={report} />
          {days.length > 1 && (
            <Section title="Penjualan per hari">
              <ColumnChart
                key={`${report.range.start}-${report.range.end}`}
                label="Penjualan per hari"
                columns={dayColumns(days)}
              />
            </Section>
          )}
          <Section title="Jam sibuk" note="Menurut jam pembayaran.">
            <ColumnChart label="Penjualan per jam" columns={hourColumns(report.hours)} />
          </Section>
          <BestSellerSection report={report} />
          <CategorySection report={report} />
          <Section title="Dine-in dan take away">
            <BarList
              unit="transaksi"
              rows={[
                { name: 'Dine-in', ...types.dine_in },
                { name: 'Take away', ...types.take_away },
              ]}
            />
          </Section>
        </>
      )}
      <Section title="Transaksi batal">
        {voids.count === 0 ? (
          <p className="text-muted">Tidak ada.</p>
        ) : (
          <>
            <Rows
              rows={[
                [`${formatNumber(voids.count)} transaksi`, formatRupiah(voids.amount)],
                ...(voids.afterPaid.count > 0
                  ? [
                      [
                        `${voids.afterPaid.count} di antaranya setelah lunas`,
                        formatRupiah(voids.afterPaid.amount),
                      ] as const,
                    ]
                  : []),
              ]}
            />
            <h3 className="mt-3 mb-1 font-semibold">Alasan</h3>
            <Rows rows={voids.reasons.map((r) => [r.name, `${r.count}×`])} />
          </>
        )}
      </Section>
      {manual.length > 0 && (
        <Section
          title="Item manual"
          note="Yang sering muncul sebaiknya ditambahkan ke daftar menu."
        >
          <Rows
            rows={[
              ...manual.map((m) => [`${m.count} × ${m.name}`, formatRupiah(m.amount)] as const),
              ['Total', formatRupiah(manual.reduce((sum, m) => sum + m.amount, 0))],
            ]}
          />
        </Section>
      )}
    </div>
  );
}

function Section(props: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={props.title} className="px-4 py-5">
      <h2 className="text-lg font-bold">{props.title}</h2>
      {props.note && <p className="text-sm text-muted">{props.note}</p>}
      <div className="mt-3">{props.children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: (readonly [label: string, value: string])[] }) {
  return (
    <dl className="space-y-1 tabular-nums">
      {rows.map(([label, value], i) => (
        <div key={i} className="flex justify-between gap-4">
          <dt className="min-w-0 text-muted">{label}</dt>
          <dd className="shrink-0 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SummarySection({ report }: { report: Report }) {
  const { summary: s } = report;
  const { deductions, additions } = summaryRows(report);
  const money = (rows: [string, number][]) =>
    rows.filter(([, n]) => n !== 0).map(([label, n]) => [label, formatRupiah(n)] as const);
  return (
    <section aria-label="Ringkasan" className="px-4 py-5">
      <p className="text-muted">Omzet bersih</p>
      <p className="text-5xl font-bold tracking-tight">{formatRupiah(s.net)}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
        <Stat label="Transaksi" value={formatNumber(s.orders)} />
        <Stat label="Rata-rata per transaksi" value={formatRupiah(s.averagePerOrder)} />
        {s.guests > 0 && (
          <>
            <Stat label="Tamu" value={formatNumber(s.guests)} />
            <Stat label="Rata-rata per tamu" value={formatRupiah(s.averagePerGuest)} />
          </>
        )}
      </dl>
      <div className="mt-5">
        <Rows
          rows={[
            ['Omzet kotor', formatRupiah(s.gross)],
            ...money(deductions),
            ['Omzet bersih', formatRupiah(s.net)],
            ...money(additions),
          ]}
        />
        <p className="mt-2 flex justify-between border-t border-line pt-2 text-lg font-bold tabular-nums">
          <span>Total diterima</span>
          <span>{formatRupiah(s.total)}</span>
        </p>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-semibold">{value}</dd>
    </div>
  );
}

function MethodSection({ report: { methods, partial } }: { report: Report }) {
  const partialText = [
    partial.cash > 0 && `cash ${formatRupiah(partial.cash)}`,
    partial.qris > 0 && `QRIS ${formatRupiah(partial.qris)}`,
  ]
    .filter(Boolean)
    .join(' dan ');
  return (
    <Section title="Pembayaran" note="Cocokkan cash dengan uang di laci, di luar modal awal.">
      <dl className="grid grid-cols-2 gap-4">
        {(['cash', 'qris'] as const).map((m) => (
          <div key={m}>
            <dt className="text-muted">{m === 'cash' ? 'Cash' : 'QRIS'}</dt>
            <dd>
              <span className="block text-2xl font-bold">{formatRupiah(methods[m].amount)}</span>
              <span className="text-sm text-muted">{formatNumber(methods[m].count)} transaksi</span>
            </dd>
          </div>
        ))}
      </dl>
      {partialText && (
        <p className="mt-3 rounded-xl bg-billed px-4 py-3 text-on-billed">
          Belum termasuk {partialText} dari order yang baru dibayar sebagian.
        </p>
      )}
    </Section>
  );
}

const TOP = 10;

function BestSellerSection({ report: { items, unsold } }: { report: Report }) {
  const [by, setBy] = useState<'count' | 'amount'>('count');
  const top = (by === 'count' ? [...items].sort(byCount) : items).slice(0, TOP);
  return (
    <Section title="Menu terlaris">
      <div role="group" aria-label="Urutkan menurut" className="mb-3 flex gap-2">
        <Chip selected={by === 'count'} onClick={() => setBy('count')}>
          Porsi
        </Chip>
        <Chip selected={by === 'amount'} onClick={() => setBy('amount')}>
          Omzet
        </Chip>
      </div>
      <BarList rows={top} by={by} unit="porsi" />
      {unsold.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-12 items-center font-medium text-primary">
            {unsold.length} menu tidak terjual
          </summary>
          <ul className="columns-2 gap-4 text-muted">
            {unsold.map((name, i) => (
              <li key={i} className="break-inside-avoid py-1">
                {name}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function CategorySection({ report: { categories } }: { report: Report }) {
  const total = categories.reduce((sum, c) => sum + c.amount, 0);
  return (
    <Section title="Kategori" note="Sebelum diskon total, service, dan pajak.">
      <ul className="space-y-5">
        {categories.map((c) => (
          <li key={c.name}>
            <Bar
              name={c.name}
              value={formatRupiah(c.amount)}
              percent={share(c.amount, total)}
              strong
            >
              {share(c.amount, total)}%
            </Bar>
            {(c.subcategories.length > 1 || c.subcategories[0]?.name !== 'Tanpa sub kategori') && (
              <dl className="mt-2 space-y-1 pl-4 text-sm tabular-nums">
                {c.subcategories.map((s) => (
                  <div key={s.name} className="flex justify-between gap-3">
                    <dt className="min-w-0 text-muted">{s.name}</dt>
                    <dd className="shrink-0">
                      {formatRupiah(s.amount)}
                      <span className="inline-block w-12 text-right text-muted">
                        {share(s.amount, total)}%
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

interface BarListProps {
  rows: NamedTally[];
  by?: 'count' | 'amount';
  unit: string;
}

/** Batang mendatar: angka yang diurutkan di kanan nama, angka lainnya di bawahnya. */
function BarList({ rows, by = 'amount', unit }: BarListProps) {
  const max = Math.max(1, ...rows.map((r) => r[by]));
  return (
    <ol className="space-y-3">
      {rows.map((r, i) => {
        const count = `${formatNumber(r.count)} ${unit}`;
        const amount = formatRupiah(r.amount);
        return (
          <li key={i}>
            <Bar
              name={r.name}
              value={by === 'count' ? count : amount}
              percent={(r[by] / max) * 100}
            >
              {by === 'count' ? amount : count}
            </Bar>
          </li>
        );
      })}
    </ol>
  );
}

interface BarProps {
  name: string;
  value: string;
  percent: number;
  strong?: boolean;
  children: ReactNode;
}

function Bar({ name, value, percent, strong, children }: BarProps) {
  return (
    <>
      <p className="flex justify-between gap-3">
        <span className={strong ? 'min-w-0 font-bold' : 'min-w-0'}>{name}</span>
        <span className="shrink-0 font-semibold tabular-nums">{value}</span>
      </p>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div
            className="h-2 rounded-r bg-chart"
            style={{ width: `${percent}%`, minWidth: percent > 0 ? 2 : 0 }}
          />
        </div>
        <span className="shrink-0 text-right text-sm text-muted tabular-nums">{children}</span>
      </div>
    </>
  );
}

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function dayColumns(days: Report['days']): Column[] {
  // Paling banyak sekitar 7 label per layar (31 hari).
  const every = days.length <= 8 ? 1 : 5;
  return days.map(({ start, amount }, i) => {
    const d = new Date(start);
    const date = `${d.getDate()}/${d.getMonth() + 1}`;
    return {
      key: start,
      label: `${DAY_NAMES[d.getDay()]} ${date}`,
      tick: (days.length - 1 - i) % every === 0 ? date : '',
      value: amount,
    };
  });
}

/** Hanya dari jam pertama sampai jam terakhir yang ada penjualannya. */
function hourColumns(hours: number[]): Column[] {
  const active = hours.flatMap((v, h) => (v > 0 ? [h] : []));
  // Sediakan beberapa jam supaya satu transaksi tidak menjadi satu batang selebar layar.
  const first = Math.max(0, Math.min(active[0] ?? 8, 16));
  const last = Math.min(23, Math.max(active.at(-1) ?? 0, first + 7));
  const two = (h: number) => String(h).padStart(2, '0');
  const every = last - first > 12 ? 3 : 2;
  return hours.slice(first, last + 1).map((value, i) => ({
    key: first + i,
    label: `${two(first + i)}.00–${two(first + i)}.59`,
    tick: i % every === 0 ? two(first + i) : '',
    value,
  }));
}
