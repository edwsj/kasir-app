import { CircleCheckBig } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import type { Order, Payment } from '@/db';
import { countChanges, kitchenChanges } from '@/features/order/kitchen';
import { PrintPreviewSheet } from '@/features/printer/PrintPreviewSheet';
import { canPrint, usePrinterStore } from '@/features/printer/printerService';
import { loadReceiptDoc, printKitchen, printReceipt } from '@/features/printer/printJobs';
import { formatRupiah } from '@/lib/format';

interface Props {
  order: Order;
  place: string;
  payment: Payment;
  isLast: boolean;
  /** Ke halaman Meja bila lunas, ke bagian berikutnya bila belum. */
  onNext: () => void;
}

export function DoneView({ order, place, payment, isLast, onNext }: Props) {
  const hasPrinter = usePrinterStore((s) => canPrint(s.status));
  const [preview, setPreview] = useState(false);
  const toKitchen = countChanges(kitchenChanges(order.items, order.kitchenSent));
  const remaining = order.grandTotal - order.paidAmount;

  return (
    <div className="flex min-h-0 flex-1 flex-col pt-[env(safe-area-inset-top)]">
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-y-auto px-4 text-center">
        <CircleCheckBig className="size-20 text-primary" aria-hidden />
        <h1 className="text-3xl font-bold">
          {isLast ? `${place} lunas` : `${payment.splitLabel} dibayar`}
        </h1>
        <p className="text-lg text-muted tabular-nums">
          {payment.method === 'cash' ? 'Cash' : 'QRIS'} {formatRupiah(payment.amount)}
        </p>
        {payment.method === 'cash' && (
          <div className="mt-4 w-full rounded-2xl bg-free px-4 py-5 text-on-free tabular-nums">
            <p className="text-lg font-medium">Kembalian</p>
            <p className="text-5xl font-bold">{formatRupiah(payment.change)}</p>
            <p className="mt-1">dari {formatRupiah(payment.cashReceived ?? 0)}</p>
          </div>
        )}
        {!isLast && (
          <p className="mt-4 text-xl font-semibold tabular-nums">Sisa {formatRupiah(remaining)}</p>
        )}
      </main>
      <div className="shrink-0 space-y-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {isLast && toKitchen > 0 && hasPrinter && (
          <Button size="lg" block variant="secondary" onClick={() => printKitchen(order)}>
            Cetak Dapur ({toKitchen})
          </Button>
        )}
        {isLast && (
          <Button
            size="lg"
            block
            variant="secondary"
            onClick={() => (hasPrinter ? printReceipt(order) : setPreview(true))}
          >
            {hasPrinter ? 'Cetak struk' : 'Lihat struk'}
          </Button>
        )}
        <Button size="lg" block onClick={onNext}>
          {isLast ? 'Selesai' : 'Bagian berikutnya'}
        </Button>
      </div>
      {preview && (
        <PrintPreviewSheet
          title="Struk"
          load={() => loadReceiptDoc(order.id)}
          onPrint={() => printReceipt(order)}
          onClose={() => setPreview(false)}
        />
      )}
    </div>
  );
}
