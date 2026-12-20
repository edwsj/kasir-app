import { NotebookPen, ShoppingBasket, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BottomSheet, Button, EmptyState, showToast, Stepper } from '@/components/ui';
import type { Order, OrderLine } from '@/db';
import { lineTotal } from '@/lib/calc';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { useBackLayer } from '@/lib/useBackLayer';
import { PrintPreviewSheet } from '@/features/printer/PrintPreviewSheet';
import { canPrint, usePrinterStore } from '@/features/printer/printerService';
import { loadBillDoc, loadKitchenDoc, printBill, printKitchen } from '@/features/printer/printJobs';
import { countChanges, kitchenChanges } from './kitchen';
import { NoteEditor, type NoteDraft } from './NoteEditor';
import { changeLineNote, changeLineQty, markBillGiven, type OrderRef } from './orderRepo';

interface Props {
  orderRef: OrderRef;
  order: Order | undefined;
  title: string;
  notePresets: string[];
  /** Langsung buka catatan baris ini (dari tombol catatan di daftar menu). */
  noteLine?: OrderLine;
  /** Langsung buka pratinjau tiket dapur berisi semua item. */
  reprint?: boolean;
  onClose: () => void;
}

type View =
  | { kind: 'list' }
  | { kind: 'bill' }
  | { kind: 'kitchen'; all: boolean }
  | { kind: 'note'; draft: NoteDraft };

const draftOf = (line: OrderLine): NoteDraft => ({
  lineId: line.lineId,
  name: line.name,
  qty: line.qty,
  note: line.note,
  portions: line.qty,
});

const report = (e: unknown) => showToast(errorMessage(e), 'error');
const paymentSoon = () => showToast('Pembayaran tersedia di fase berikutnya');

export function CartSheet({
  orderRef,
  order,
  title,
  notePresets,
  noteLine,
  reprint,
  onClose,
}: Props) {
  const [view, setView] = useState<View>(
    noteLine
      ? { kind: 'note', draft: draftOf(noteLine) }
      : reprint
        ? { kind: 'kitchen', all: true }
        : { kind: 'list' },
  );
  const printerStatus = usePrinterStore((s) => s.status);
  const lines = order?.items ?? [];
  const back = () => setView({ kind: 'list' });

  // Catatan tersimpan dengan cara apa pun editor ditutup: tombol, back, atau ketuk di luar.
  const saveNote = () => {
    if (view.kind !== 'note') return;
    const { lineId, note, portions } = view.draft;
    changeLineNote(orderRef, lineId, note, portions).catch(report);
  };
  const close = () => {
    saveNote();
    onClose();
  };
  const leaveView = () => {
    saveNote();
    back();
  };
  useBackLayer(view.kind !== 'list' && !noteLine && !reprint, leaveView);

  if (view.kind === 'note') {
    return (
      <BottomSheet
        open
        onClose={close}
        title={view.draft.name}
        footer={
          <Button block size="lg" onClick={noteLine ? close : leaveView}>
            Selesai
          </Button>
        }
      >
        <NoteEditor
          draft={view.draft}
          presets={notePresets}
          onChange={(draft) => setView({ kind: 'note', draft })}
        />
      </BottomSheet>
    );
  }

  if (view.kind === 'bill' && order) {
    return (
      <PrintPreviewSheet
        title={`Tagihan ${title}`}
        load={() => loadBillDoc(order.id)}
        onPrint={() => printBill(order)}
        onClose={close}
        secondary={
          <Button
            variant="secondary"
            size="lg"
            className="px-3 text-base"
            disabled={order.billPrintedAt !== null}
            onClick={() => {
              markBillGiven(orderRef)
                .then(() => showToast('Meja ditandai menunggu bayar'))
                .catch(report);
              onClose();
            }}
          >
            {order.billPrintedAt === null ? 'Tandai ditagih' : 'Sudah ditagih'}
          </Button>
        }
      />
    );
  }

  if (view.kind === 'kitchen' && order) {
    const { all } = view;
    return (
      <PrintPreviewSheet
        title={all ? 'Cetak ulang semua' : `Tiket dapur ${title}`}
        load={() => loadKitchenDoc(order.id, all)}
        onPrint={() => printKitchen(order, all)}
        onClose={close}
      />
    );
  }

  const toKitchen = order ? countChanges(kitchenChanges(lines, order.kitchenSent)) : 0;
  const sendToKitchen = () => {
    if (!order) return;
    // Tanpa printer, atau tidak ada yang baru: perlihatkan tiketnya dulu.
    if (toKitchen === 0 || !canPrint(printerStatus)) {
      setView({ kind: 'kitchen', all: toKitchen === 0 });
      return;
    }
    printKitchen(order);
    onClose();
  };

  return (
    <BottomSheet
      open
      onClose={close}
      title={title}
      footer={
        order &&
        (lines.length > 0 || toKitchen > 0) && (
          <>
            <p className="flex items-baseline justify-between border-t border-line py-3">
              <span className="text-muted">Total</span>
              <span className="text-3xl font-bold tabular-nums">
                {formatRupiah(order.grandTotal)}
              </span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="secondary"
                size="lg"
                className="px-1! text-base! leading-tight"
                onClick={sendToKitchen}
              >
                {toKitchen > 0 ? `Cetak Dapur\u00a0(${toKitchen})` : 'Cetak Dapur'}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="px-1! text-base! leading-tight"
                disabled={lines.length === 0}
                onClick={() => setView({ kind: 'bill' })}
              >
                Cetak Tagihan
              </Button>
              <Button
                size="lg"
                className="px-1!"
                disabled={lines.length === 0}
                onClick={paymentSoon}
              >
                Bayar
              </Button>
            </div>
          </>
        )
      }
    >
      {lines.length === 0 && (
        <EmptyState
          icon={ShoppingBasket}
          title="Keranjang kosong"
          description="Ketuk menu untuk menambahkannya."
        />
      )}
      <ul className="divide-y divide-line">
        {lines.map((line) => (
          <li key={line.lineId} className="py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-semibold">{line.name}</p>
              <p className="shrink-0 font-bold tabular-nums">{formatRupiah(lineTotal(line))}</p>
            </div>
            <div className="mt-1 flex items-center gap-1">
              <button
                type="button"
                aria-label={`Catatan ${line.name}`}
                onClick={() => setView({ kind: 'note', draft: draftOf(line) })}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left text-primary"
              >
                <NotebookPen className="size-5 shrink-0" aria-hidden />
                <span className="line-clamp-2">{line.note || 'Catatan'}</span>
              </button>
              {line.qty > 1 && (
                <button
                  type="button"
                  aria-label={`Hapus ${line.name}`}
                  onClick={() => void changeLineQty(orderRef, line.lineId, -line.qty).catch(report)}
                  className="grid size-12 shrink-0 place-items-center text-muted"
                >
                  <Trash2 className="size-5" aria-hidden />
                </button>
              )}
              <Stepper
                label={line.name}
                value={line.qty}
                removesAtOne
                onStep={(delta) => void changeLineQty(orderRef, line.lineId, delta).catch(report)}
              />
            </div>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
