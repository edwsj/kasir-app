import { useLiveQuery } from 'dexie-react-hooks';
import { ReceiptText, Search, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Page } from '@/components/layout/Page';
import { Chip, EmptyState, RangeChips } from '@/components/ui';
import type { Order, PaymentMethod } from '@/db';
import { cn } from '@/lib/cn';
import { formatDateTime, useToday } from '@/lib/date';
import { resolveRange, TODAY, type RangeChoice } from '@/lib/dateRange';
import { formatRupiah } from '@/lib/format';
import { TransactionSheet } from './TransactionSheet';
import {
  countByStatus,
  filterTransactions,
  loadTransactions,
  METHOD_LABEL,
  orderPlace,
  orderTime,
  statusLabel,
  type StatusFilter,
  type Transaction,
} from './transactions';

interface FilterState {
  status: StatusFilter;
  range: RangeChoice;
  method: PaymentMethod | null;
  query: string;
}

/** Filter bertahan saat kasir membuka order lalu kembali. */
const useFilters = create<FilterState>(() => ({
  status: 'all',
  range: TODAY,
  method: null,
  query: '',
}));

const TABS: { value: StatusFilter; label: string }[] = [
  { value: 'open', label: 'Berjalan' },
  { value: 'paid', label: 'Selesai' },
  { value: 'void', label: 'Batal' },
  { value: 'all', label: 'Semua' },
];

const PAGE_SIZE = 40;

export function TransactionsPage() {
  const { status, range, method, query } = useFilters();
  const set = useFilters.setState;
  const today = useToday();
  const { start, end } = resolveRange(range, today);
  const rows = useLiveQuery(() => loadTransactions({ start, end }), [start, end]);
  const [selected, setSelected] = useState<number | null>(null);

  const matched = useMemo(
    () => rows && filterTransactions(rows, { query, method }),
    [rows, query, method],
  );
  const counts = matched && countByStatus(matched);
  const visible = useMemo(
    () => matched?.filter((t) => status === 'all' || t.order.status === status),
    [matched, status],
  );

  return (
    <Page
      title="Transaksi"
      toolbar={
        <>
          <div className="relative px-4 pb-3">
            <Search
              className="pointer-events-none absolute top-3 left-7 size-6 text-muted"
              aria-hidden
            />
            <input
              type="text"
              inputMode="search"
              autoComplete="off"
              aria-label="Cari transaksi"
              placeholder="No order, meja, atau nama"
              value={query}
              onChange={(e) => set({ query: e.target.value })}
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-12 text-base placeholder:text-muted"
            />
            {query && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => set({ query: '' })}
                className="absolute top-0 right-4 grid size-12 place-items-center text-muted"
              >
                <X className="size-5" aria-hidden />
              </button>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto px-4 pb-2">
            <RangeChips
              options={['today', 'yesterday', '7d', 'custom']}
              value={range}
              onChange={(next) => set({ range: next })}
            />
            <span aria-hidden className="my-2 w-px shrink-0 bg-line" />
            {(['cash', 'qris'] as const).map((m) => (
              <Chip
                key={m}
                selected={method === m}
                onClick={() => set({ method: method === m ? null : m })}
              >
                {METHOD_LABEL[m]}
              </Chip>
            ))}
          </div>
          <div role="group" aria-label="Status transaksi" className="grid grid-cols-4">
            {TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                aria-pressed={status === tab.value}
                onClick={() => set({ status: tab.value })}
                className={cn(
                  'flex min-h-13 flex-col items-center justify-center border-b-3 text-sm select-none',
                  status === tab.value
                    ? 'border-primary font-bold text-primary'
                    : 'border-transparent font-medium text-muted',
                )}
              >
                {tab.label}
                <span className="text-base font-bold tabular-nums">
                  {counts?.[tab.value] ?? '–'}
                </span>
              </button>
            ))}
          </div>
        </>
      }
    >
      {visible?.length === 0 && (
        <EmptyState
          icon={ReceiptText}
          title="Tidak ada transaksi"
          description={
            query || method || status !== 'all'
              ? 'Tidak ada yang cocok dengan filter ini.'
              : 'Belum ada transaksi di tanggal ini.'
          }
        />
      )}
      {visible && (
        <TransactionList
          // Filter baru mulai lagi dari atas.
          key={`${start}-${end}-${status}-${method}-${query}`}
          rows={visible}
          today={today}
          onSelect={setSelected}
        />
      )}
      {selected !== null && (
        <TransactionSheet orderId={selected} onClose={() => setSelected(null)} />
      )}
    </Page>
  );
}

interface ListProps {
  rows: Transaction[];
  today: string;
  onSelect: (orderId: number) => void;
}

/** Kartu ditambahkan sedikit demi sedikit saat digulir, jadi ribuan transaksi tetap ringan. */
function TransactionList({ rows, today, onSelect }: ListProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const endRef = useRef<HTMLDivElement>(null);
  const hasMore = limit < rows.length;

  useEffect(() => {
    if (!hasMore || !endRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE_SIZE);
      },
      { rootMargin: '800px' },
    );
    observer.observe(endRef.current);
    return () => observer.disconnect();
    // limit: pengamat dipasang ulang supaya batas yang masih terlihat memuat halaman berikutnya
  }, [hasMore, limit]);

  return (
    <>
      <ul className="divide-y divide-line">
        {rows.slice(0, limit).map((t) => (
          <TransactionCard key={t.order.id} transaction={t} today={today} onSelect={onSelect} />
        ))}
      </ul>
      {hasMore && <div ref={endRef} className="h-px" />}
    </>
  );
}

const STATUS_CLASS: Record<Order['status'], string> = {
  open: 'bg-billed text-on-billed',
  paid: 'bg-free text-on-free',
  void: 'border border-danger text-danger',
};

interface CardProps {
  transaction: Transaction;
  today: string;
  onSelect: (orderId: number) => void;
}

const TransactionCard = memo(function TransactionCard({
  transaction: { order, methods },
  today,
  onSelect,
}: CardProps) {
  const [date = '', time = ''] = formatDateTime(orderTime(order)).split(' ');
  const isToday = date.split('/').reverse().join('') === today;
  return (
    <li className="[contain-intrinsic-size:auto_5.5rem] [content-visibility:auto]">
      <button
        type="button"
        onClick={() => onSelect(order.id)}
        className="flex min-h-22 w-full items-center gap-3 px-4 py-3 text-left active:bg-sunken"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-bold">{orderPlace(order)}</span>
          <span className="block text-sm text-muted tabular-nums">{order.orderNo}</span>
          <span className="block text-sm text-muted tabular-nums">
            {[
              isToday ? time : `${date.slice(0, 5)} ${time}`,
              ...methods.map((m) => METHOD_LABEL[m]),
            ].join(' · ')}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span
            className={cn(
              'text-lg font-bold tabular-nums',
              order.status === 'void' && 'text-muted line-through',
            )}
          >
            {formatRupiah(order.grandTotal)}
          </span>
          <span
            className={cn(
              'max-w-32 rounded-lg px-2 py-0.5 text-right text-sm font-medium',
              STATUS_CLASS[order.status],
            )}
          >
            {statusLabel(order)}
          </span>
        </span>
      </button>
    </li>
  );
});
