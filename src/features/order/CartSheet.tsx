import { NotebookPen, ShoppingBasket, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BottomSheet, Button, EmptyState, showToast, Stepper } from '@/components/ui';
import type { Order, OrderLine } from '@/db';
import { lineTotal } from '@/lib/calc';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { useBackLayer } from '@/lib/useBackLayer';
import { BillView } from './BillView';
import { NoteEditor, type NoteDraft } from './NoteEditor';
import { changeLineNote, changeLineQty, markBillGiven, type OrderRef } from './orderRepo';

interface Props {
  orderRef: OrderRef;
  order: Order | undefined;
  title: string;
  notePresets: string[];
  /** Langsung buka catatan baris ini (dari tombol catatan di daftar menu). */
  noteLine?: OrderLine;
  onClose: () => void;
}

type View = { kind: 'list' } | { kind: 'bill' } | { kind: 'note'; draft: NoteDraft };

const draftOf = (line: OrderLine): NoteDraft => ({
  lineId: line.lineId,
  name: line.name,
  qty: line.qty,
  note: line.note,
  portions: line.qty,
});

const report = (e: unknown) => showToast(errorMessage(e), 'error');
const printerSoon = () => showToast('Cetak ke dapur tersedia setelah fase printer');
const paymentSoon = () => showToast('Pembayaran tersedia di fase berikutnya');

export function CartSheet({ orderRef, order, title, notePresets, noteLine, onClose }: Props) {
  const [view, setView] = useState<View>(
    noteLine ? { kind: 'note', draft: draftOf(noteLine) } : { kind: 'list' },
  );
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
  useBackLayer(view.kind !== 'list' && !noteLine, leaveView);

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
      <BottomSheet
        open
        onClose={close}
        title={`Tagihan ${title}`}
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" size="lg" onClick={back}>
              Kembali
            </Button>
            <Button
              size="lg"
              className="flex-1 px-3"
              disabled={order.billPrintedAt !== null}
              onClick={() => {
                markBillGiven(orderRef)
                  .then(() => showToast('Meja ditandai menunggu bayar'))
                  .catch(report);
                onClose();
              }}
            >
              {order.billPrintedAt === null ? 'Tandai sudah ditagih' : 'Sudah ditagih'}
            </Button>
          </div>
        }
      >
        <BillView order={order} />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      open
      onClose={close}
      title={title}
      footer={
        order &&
        lines.length > 0 && (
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
                className="px-1 text-base"
                onClick={printerSoon}
              >
                Cetak Dapur
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="px-1 text-base"
                onClick={() => setView({ kind: 'bill' })}
              >
                Tagihan
              </Button>
              <Button size="lg" className="px-1" onClick={paymentSoon}>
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
