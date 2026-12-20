import type { Order } from '@/db';
import { lineTotal } from '@/lib/calc';
import { formatRupiah } from '@/lib/format';

/** Rincian tagihan sementara di layar. Versi cetaknya menyusul di fase printer. */
export function BillView({ order }: { order: Order }) {
  const rows: [label: string, amount: number][] = [
    ['Subtotal', order.subtotal],
    ['Diskon', -order.discountTotal],
    [`Service ${formatRate(order.serviceRate)}`, order.serviceTotal],
    [
      `${order.taxInclusive ? 'Termasuk pajak' : 'Pajak'} ${formatRate(order.taxRate)}`,
      order.taxTotal,
    ],
    ['Pembulatan', order.roundingTotal],
  ];
  return (
    <div className="tabular-nums">
      <ul className="space-y-2 border-b border-line pb-3">
        {order.items.map((line) => (
          <li key={line.lineId} className="flex justify-between gap-3">
            <span className="min-w-0">
              {line.qty} × {line.name}
            </span>
            <span className="shrink-0">{formatRupiah(lineTotal(line))}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-1 py-3">
        {rows.map(
          ([label, amount], i) =>
            (i === 0 || amount !== 0) && (
              <div key={label} className="flex justify-between text-muted">
                <dt>{label}</dt>
                <dd>{formatRupiah(amount)}</dd>
              </div>
            ),
        )}
      </dl>
      <p className="flex items-baseline justify-between border-t border-line pt-3">
        <span className="font-semibold">Total</span>
        <span className="text-3xl font-bold">{formatRupiah(order.grandTotal)}</span>
      </p>
    </div>
  );
}

const formatRate = (rate: number) => `${String(rate).replace('.', ',')}%`;
