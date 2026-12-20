import { Banknote, BadgePercent, QrCode } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import { Button, ChoiceGroup, confirmAction, showToast, Stepper } from '@/components/ui';
import type { Order, OrderLine, Payment, PaymentMethod } from '@/db';
import { setDiscount } from '@/features/order/orderRepo';
import { discountLabel, formatRate } from '@/features/printer/templates';
import { equalShares, lineTotal, unpaidPortions } from '@/lib/calc';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { DiscountSheet } from './DiscountSheet';
import { cancelPayment, paidPortions, type Share, type ShareInfo } from './paymentRepo';

export interface SplitDraft {
  mode: Share['mode'];
  parts: number;
  /** Porsi yang dipilih untuk pembayaran ini, per lineId. */
  selected: Record<string, number>;
}

interface Props {
  order: Order;
  payments: Payment[];
  place: string;
  split: SplitDraft;
  onSplit: (split: SplitDraft) => void;
  info: ShareInfo;
  canPay: boolean;
  onMethod: (method: PaymentMethod) => void;
}

const MAX_PARTS = 20;

export function SummaryView(props: Props) {
  const { order, payments, place, split, onSplit, info, canPay, onMethod } = props;
  const [discounting, setDiscounting] = useState<{ line?: OrderLine } | null>(null);
  const locked = order.paidAmount > 0 || payments.length > 0;
  const unpaid = new Map(
    unpaidPortions(order.items, paidPortions(payments)).map((p) => [p.lineId, p.qty]),
  );

  return (
    <Page
      title={`Bayar ${place}`}
      subtitle={order.orderNo}
      backTo="/meja"
      footer={
        <div className="w-full">
          <p className="flex items-baseline justify-between pb-3">
            <span className="text-muted">{info.label || 'Total bayar'}</span>
            <span className="text-4xl font-bold tabular-nums">{formatRupiah(info.amount)}</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" disabled={!canPay} onClick={() => onMethod('cash')}>
              <Banknote className="size-6" aria-hidden />
              Cash
            </Button>
            <Button size="lg" disabled={!canPay} onClick={() => onMethod('qris')}>
              <QrCode className="size-6" aria-hidden />
              QRIS
            </Button>
          </div>
        </div>
      }
    >
      <div className="divide-y divide-line">
        {payments.length > 0 && <PaidParts payments={payments} />}

        {(!locked || split.mode === 'items') && (
          <div className="space-y-4 px-4 py-4">
            {!locked && (
              <ChoiceGroup
                label="Pembagian tagihan"
                value={split.mode}
                onChange={(mode) => onSplit({ ...split, mode, selected: {} })}
                options={[
                  { value: 'full', label: 'Penuh' },
                  { value: 'equal', label: 'Bagi rata' },
                  { value: 'items', label: 'Per item' },
                ]}
              />
            )}
            {split.mode === 'equal' && !locked && (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">Jumlah orang</p>
                  <p className="text-sm text-muted tabular-nums">
                    {describeShares(
                      equalShares(order.grandTotal, split.parts, order.rounding.step),
                    )}
                  </p>
                </div>
                <Stepper
                  label="orang"
                  value={split.parts}
                  min={2}
                  onStep={(d) =>
                    onSplit({ ...split, parts: Math.min(MAX_PARTS, Math.max(2, split.parts + d)) })
                  }
                />
              </div>
            )}
            {split.mode === 'items' && (
              <div className="flex items-center justify-between gap-3">
                <p className="text-muted">Pilih item untuk {info.label.toLowerCase()}.</p>
                <Button
                  variant="secondary"
                  onClick={() => onSplit({ ...split, selected: Object.fromEntries(unpaid) })}
                >
                  Pilih semua
                </Button>
              </div>
            )}
          </div>
        )}

        <ul className="divide-y divide-line px-4">
          {order.items.map((line) =>
            split.mode === 'items' ? (
              <SelectableLine
                key={line.lineId}
                line={line}
                left={unpaid.get(line.lineId) ?? 0}
                selected={split.selected[line.lineId] ?? 0}
                onSelect={(qty) =>
                  onSplit({ ...split, selected: { ...split.selected, [line.lineId]: qty } })
                }
              />
            ) : (
              <Line
                key={line.lineId}
                line={line}
                onDiscount={locked ? undefined : () => setDiscounting({ line })}
              />
            ),
          )}
        </ul>

        <Totals order={order} onDiscount={locked ? undefined : () => setDiscounting({})} />
      </div>

      {discounting && (
        <DiscountSheet
          title={discounting.line ? `Diskon ${discounting.line.name}` : 'Diskon total'}
          base={discounting.line ? discounting.line.price * discounting.line.qty : order.subtotal}
          value={discounting.line ? discounting.line.lineDiscount : order.discount}
          onSave={(d) => setDiscount({ orderId: order.id }, d, discounting.line?.lineId)}
          onClose={() => setDiscounting(null)}
        />
      )}
    </Page>
  );
}

/** "3 × Rp 29.000" atau "1 × Rp 33.400, 2 × Rp 33.300" */
function describeShares(shares: number[]): string {
  const counts = new Map<number, number>();
  for (const s of shares) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts].map(([amount, n]) => `${n} × ${formatRupiah(amount)}`).join(', ');
}

function PaidParts({ payments }: { payments: Payment[] }) {
  const cancel = async (payment: Payment) => {
    const ok = await confirmAction({
      title: `Batalkan ${payment.splitLabel || 'pembayaran'}?`,
      message: `${formatRupiah(payment.amount)} dianggap belum dibayar. Kembalikan uangnya ke pelanggan.`,
      confirmLabel: 'Batalkan pembayaran',
    });
    if (!ok) return;
    cancelPayment(payment.id).catch((e: unknown) => showToast(errorMessage(e), 'error'));
  };
  return (
    <section aria-label="Sudah dibayar" className="px-4 py-3">
      <h2 className="font-bold">Sudah dibayar</h2>
      <ul>
        {payments.map((p) => (
          <li key={p.id} className="flex min-h-12 items-center justify-between gap-3">
            <span className="min-w-0">
              {p.splitLabel} · {p.method === 'cash' ? 'Cash' : 'QRIS'} ·{' '}
              <span className="font-semibold tabular-nums">{formatRupiah(p.amount)}</span>
            </span>
            <button
              type="button"
              onClick={() => void cancel(p)}
              className="min-h-12 shrink-0 px-2 font-medium text-danger"
            >
              Batalkan
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LineText({ line }: { line: OrderLine }) {
  const discount = line.price * line.qty - lineTotal(line);
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-medium">
        {line.qty} × {line.name}
      </span>
      {discount > 0 && (
        <span className="block text-sm text-primary tabular-nums">
          {discountLabel(line.lineDiscount)} −{formatRupiah(discount)}
        </span>
      )}
    </span>
  );
}

function Line({ line, onDiscount }: { line: OrderLine; onDiscount?: () => void }) {
  return (
    <li className="flex min-h-14 items-center gap-2">
      <LineText line={line} />
      <span className="shrink-0 font-semibold tabular-nums">{formatRupiah(lineTotal(line))}</span>
      {onDiscount && (
        <button
          type="button"
          aria-label={`Diskon ${line.name}`}
          onClick={onDiscount}
          className="-mr-3 grid size-12 shrink-0 place-items-center text-primary"
        >
          <BadgePercent className="size-6" aria-hidden />
        </button>
      )}
    </li>
  );
}

interface SelectableLineProps {
  line: OrderLine;
  left: number;
  selected: number;
  onSelect: (qty: number) => void;
}

function SelectableLine({ line, left, selected, onSelect }: SelectableLineProps) {
  return (
    <li className="flex min-h-16 items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{line.name}</span>
        <span className="block text-sm text-muted tabular-nums">
          {left === 0
            ? 'Sudah dibayar'
            : `Sisa ${left} · ${formatRupiah(Math.round((lineTotal(line) * left) / line.qty))}`}
        </span>
      </span>
      {left > 0 && (
        <Stepper
          label={line.name}
          value={selected}
          onStep={(d) => onSelect(Math.min(left, Math.max(0, selected + d)))}
        />
      )}
    </li>
  );
}

function Totals({ order, onDiscount }: { order: Order; onDiscount?: () => void }) {
  const tax = order.taxInclusive ? 'Termasuk pajak' : 'Pajak';
  const rows: [label: string, amount: number][] = [
    [`Service ${formatRate(order.serviceRate)}`, order.serviceTotal],
    [`${tax} ${formatRate(order.taxRate)}`, order.taxTotal],
    ['Pembulatan', order.roundingTotal],
  ];
  return (
    <section aria-label="Rincian total" className="space-y-1 px-4 py-3 tabular-nums">
      <Row label="Subtotal" amount={order.subtotal} />
      {order.discountTotal > 0 && (
        <Row label={discountLabel(order.discount)} amount={-order.discountTotal} />
      )}
      {rows.map(([label, amount]) => amount !== 0 && <Row key={label} {...{ label, amount }} />)}
      <p className="flex justify-between pt-1 text-lg font-bold">
        <span>Total</span>
        <span>{formatRupiah(order.grandTotal)}</span>
      </p>
      {onDiscount && (
        <Button variant="secondary" block className="mt-2" onClick={onDiscount}>
          <BadgePercent className="size-5" aria-hidden />
          {order.discount ? 'Ubah diskon total' : 'Diskon total'}
        </Button>
      )}
    </section>
  );
}

function Row({ label, amount }: { label: string; amount: number }) {
  return (
    <p className="flex justify-between text-muted">
      <span>{label}</span>
      <span>{formatRupiah(amount)}</span>
    </p>
  );
}
