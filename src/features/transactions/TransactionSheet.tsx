import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomSheet, Button } from '@/components/ui';
import { db, type Order, type OrderAction, type OrderLine, type Payment } from '@/db';
import { VoidSheet } from '@/features/order/VoidSheet';
import { PrintPreviewSheet } from '@/features/printer/PrintPreviewSheet';
import { loadBillDoc, loadReceiptDoc, printBill, printReceipt } from '@/features/printer/printJobs';
import { discountLabel, formatRate } from '@/features/printer/templates';
import { runAfterClose } from '@/lib/backStack';
import { lineTotal } from '@/lib/calc';
import { formatDateTime } from '@/lib/date';
import { formatRupiah } from '@/lib/format';
import { useBackLayer } from '@/lib/useBackLayer';
import { isMerged, METHOD_LABEL, orderPlace, statusLabel } from './transactions';

type View = 'detail' | 'print' | 'void';

interface Props {
  orderId: number;
  onClose: () => void;
}

export function TransactionSheet({ orderId, onClose }: Props) {
  const navigate = useNavigate();
  const [view, setView] = useState<View>('detail');
  const data = useLiveQuery(async () => {
    const [order, payments, logs] = await Promise.all([
      db.orders.get(orderId),
      db.payments.where('orderId').equals(orderId).toArray(),
      db.orderLogs.where('orderId').equals(orderId).sortBy('at'),
    ]);
    return order && { order, payments, logs };
  }, [orderId]);
  const toDetail = () => setView('detail');
  useBackLayer(view !== 'detail', toDetail);

  if (!data) return null;
  const { order, payments, logs } = data;
  const isOpen = order.status === 'open';

  if (view === 'print') {
    return (
      <PrintPreviewSheet
        title={isOpen ? 'Tagihan' : 'Struk'}
        load={() => (isOpen ? loadBillDoc(orderId) : loadReceiptDoc(orderId))}
        onPrint={() => (isOpen ? printBill(order) : printReceipt(order))}
        onClose={onClose}
      />
    );
  }
  if (view === 'void') return <VoidSheet order={order} onClose={onClose} />;

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={orderPlace(order)}
      footer={
        order.status !== 'void' && (
          <div className="space-y-3 pt-3">
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="secondary"
                className="px-2! text-danger!"
                onClick={() => setView('void')}
              >
                Batalkan
              </Button>
              <Button
                variant={isOpen ? 'secondary' : 'primary'}
                className="px-2!"
                disabled={order.items.length === 0}
                onClick={() => setView('print')}
              >
                {isOpen ? 'Cetak tagihan' : 'Cetak ulang struk'}
              </Button>
            </div>
            {isOpen && (
              <Button
                size="lg"
                block
                onClick={() => {
                  onClose();
                  runAfterClose(() =>
                    navigate(
                      order.tableId === null ? `/order/${order.id}` : `/meja/${order.tableId}`,
                    ),
                  );
                }}
              >
                Buka order
              </Button>
            )}
          </div>
        )
      }
    >
      <div className="divide-y divide-line">
        <Header order={order} />
        {order.items.length > 0 && (
          <Section title="Item">
            <ul className="space-y-2">
              {order.items.map((line) => (
                <Item key={line.lineId} line={line} />
              ))}
            </ul>
            <Totals order={order} />
          </Section>
        )}
        {payments.length > 0 && (
          <Section title="Pembayaran">
            <ul className="space-y-2">
              {payments.map((p) => (
                <PaymentRow key={p.id} payment={p} />
              ))}
            </ul>
          </Section>
        )}
        <Section title="Riwayat">
          <ol className="space-y-2">
            {logs.map((log) => (
              <li key={log.id} className="flex gap-3">
                <span className="shrink-0 text-muted tabular-nums">
                  {formatDateTime(log.at).slice(-5)}
                </span>
                <span className="min-w-0">
                  <span className="font-medium">{LOG_LABEL[log.action]}</span>
                  {log.detail && <span className="block break-words text-muted">{log.detail}</span>}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </BottomSheet>
  );
}

const LOG_LABEL: Record<OrderAction, string> = {
  create: 'Order dibuat',
  add_item: 'Item ditambah',
  remove_item: 'Item dikurangi',
  move_table: 'Pindah meja',
  merge: 'Gabung meja',
  print_kitchen: 'Cetak dapur',
  print_bill: 'Tagihan diberikan',
  print_receipt: 'Cetak struk',
  discount: 'Diskon',
  pay: 'Dibayar',
  cancel_pay: 'Pembayaran dibatalkan',
  void: 'Dibatalkan',
};

function Header({ order }: { order: Order }) {
  const rows: [label: string, value: string | null][] = [
    ['No', order.orderNo],
    ['Status', statusLabel(order)],
    [isMerged(order) ? 'Keterangan' : 'Alasan', order.voidReason],
    ['Nama', order.customerName],
    ['Tamu', order.guestCount ? String(order.guestCount) : null],
    ['Dibuka', formatDateTime(order.createdAt)],
    ['Lunas', order.paidAt && formatDateTime(order.paidAt)],
    ['Dibatalkan', order.voidedAt && !isMerged(order) ? formatDateTime(order.voidedAt) : null],
  ].map(([label, value]) => [label as string, value ? String(value) : null]);
  return (
    <dl className="space-y-1 pb-3 tabular-nums">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="py-4">
      <h3 className="mb-2 font-bold">{title}</h3>
      {children}
    </section>
  );
}

function Item({ line }: { line: OrderLine }) {
  const discount = line.price * line.qty - lineTotal(line);
  return (
    <li className="flex justify-between gap-3">
      <span className="min-w-0">
        {line.qty} × {line.name}
        {line.isManual && <span className="text-muted"> (manual)</span>}
        {line.note && <span className="block text-sm text-muted">{line.note}</span>}
        {discount > 0 && (
          <span className="block text-sm text-muted tabular-nums">
            {discountLabel(line.lineDiscount)} −{formatRupiah(discount)}
            {line.lineDiscount?.reason && ` (${line.lineDiscount.reason})`}
          </span>
        )}
      </span>
      <span className="shrink-0 tabular-nums">{formatRupiah(lineTotal(line))}</span>
    </li>
  );
}

function Totals({ order }: { order: Order }) {
  const reason = order.discount?.reason;
  const rows: [label: string, amount: number][] = [
    [discountLabel(order.discount) + (reason ? ` (${reason})` : ''), -order.discountTotal],
    [`Service ${formatRate(order.serviceRate)}`, order.serviceTotal],
    [
      `${order.taxInclusive ? 'Termasuk pajak' : 'Pajak'} ${formatRate(order.taxRate)}`,
      order.taxTotal,
    ],
    ['Pembulatan', order.roundingTotal],
  ];
  return (
    <dl className="mt-3 space-y-1 border-t border-line pt-3 tabular-nums">
      <TotalRow label="Subtotal" amount={order.subtotal} />
      {rows.map(
        ([label, amount]) => amount !== 0 && <TotalRow key={label} {...{ label, amount }} />,
      )}
      <div className="flex items-baseline justify-between text-xl font-bold">
        <dt>Total</dt>
        <dd>{formatRupiah(order.grandTotal)}</dd>
      </div>
    </dl>
  );
}

function TotalRow({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between gap-3 text-muted">
      <dt>{label}</dt>
      <dd>{formatRupiah(amount)}</dd>
    </div>
  );
}

function PaymentRow({ payment: p }: { payment: Payment }) {
  return (
    <li className="flex justify-between gap-3 tabular-nums">
      <span>
        {[p.splitLabel, METHOD_LABEL[p.method]].filter(Boolean).join(' · ')}
        {p.cashReceived !== null && (
          <span className="block text-sm text-muted">
            Diterima {formatRupiah(p.cashReceived)}, kembali {formatRupiah(p.change)}
          </span>
        )}
      </span>
      <span className="shrink-0 font-medium">{formatRupiah(p.amount)}</span>
    </li>
  );
}
