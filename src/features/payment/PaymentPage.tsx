import { useLiveQuery } from 'dexie-react-hooks';
import { SearchX } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { EmptyState, showToast } from '@/components/ui';
import { db, getSettings, type Order, type Payment, type PaymentMethod } from '@/db';
import { canPrint, usePrinterStore } from '@/features/printer/printerService';
import { printReceipt } from '@/features/printer/printJobs';
import { runAfterClose } from '@/lib/backStack';
import { errorMessage } from '@/lib/errors';
import { vibrate } from '@/lib/haptics';
import { useBackLayer } from '@/lib/useBackLayer';
import { CashView } from './CashView';
import { DoneView } from './DoneView';
import { payOrder, shareInfo, type Share } from './paymentRepo';
import { QrisView } from './QrisView';
import { SummaryView, type SplitDraft } from './SummaryView';

/** /bayar/:orderId */
export function PaymentPage() {
  const id = Number(useParams().orderId);
  const data = useLiveQuery(async () => {
    const [order, payments, settings] = await Promise.all([
      db.orders.get(id),
      db.payments.where('orderId').equals(id).toArray(),
      getSettings(),
    ]);
    return { order, payments, settings };
  }, [id]);
  if (!data) return null;
  const { order, payments, settings } = data;
  if (!order || order.status === 'void' || order.items.length === 0) {
    return (
      <Page title="Bayar" backTo="/meja">
        <EmptyState
          icon={SearchX}
          title="Tidak ada yang perlu dibayar"
          description="Order ini kosong atau sudah dibatalkan."
        />
      </Page>
    );
  }
  return (
    <PaymentScreen
      key={id}
      order={order}
      payments={payments}
      qrisImage={settings.qrisImage}
      autoPrint={settings.autoPrintReceipt}
    />
  );
}

interface Props {
  order: Order;
  payments: Payment[];
  qrisImage: Blob | null;
  autoPrint: boolean;
}

function PaymentScreen({ order, payments, qrisImage, autoPrint }: Props) {
  const navigate = useNavigate();
  const hasPrinter = usePrinterStore((s) => canPrint(s.status));
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [result, setResult] = useState<{ payment: Payment; isLast: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [split, setSplit] = useState<SplitDraft>({
    mode: order.split?.mode ?? 'full',
    parts: order.split?.mode === 'equal' ? order.split.parts : Math.max(2, order.guestCount ?? 2),
    selected: {},
  });
  const busy = useRef(false);

  const share: Share =
    split.mode === 'items'
      ? {
          mode: 'items',
          portions: Object.entries(split.selected)
            .map(([lineId, qty]) => ({ lineId, qty }))
            .filter((p) => p.qty > 0),
        }
      : split.mode === 'equal'
        ? { mode: 'equal', parts: split.parts }
        : { mode: 'full' };
  const info = shareInfo(order, payments, share);

  // Halaman order yang sudah lunas dibuka lagi: perlihatkan pembayaran terakhirnya.
  const lastPayment = payments.at(-1);
  const done =
    result ??
    (order.status === 'paid' && lastPayment ? { payment: lastPayment, isLast: true } : null);

  const toTables = () => {
    setLeaving(true);
    runAfterClose(() => {
      // Lewati halaman order meja ini, supaya tombol back dari Meja tidak kembali ke sana.
      const { idx } = (window.history.state ?? {}) as { idx?: number };
      if (idx !== undefined && idx >= 2) navigate(-2);
      else navigate('/meja', { replace: true });
    });
  };
  const back = () => {
    if (done?.isLast) toTables();
    else {
      setResult(null);
      setMethod(null);
    }
  };
  useBackLayer((method !== null || done !== null) && !leaving, back);

  const pay = async (cashReceived?: number) => {
    if (!method || busy.current) return;
    busy.current = true;
    try {
      const paid = await payOrder({
        orderId: order.id,
        share,
        method,
        cashReceived,
        expected: { amount: info.amount, paidAmount: order.paidAmount },
      });
      vibrate();
      setResult(paid);
      setSplit((s) => ({ ...s, selected: {} }));
      if (paid.isLast && autoPrint && hasPrinter) printReceipt(order);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      busy.current = false;
    }
  };

  const place =
    order.type === 'dine_in' ? order.tableNameSnapshot : order.customerName || 'Take Away';

  if (done) {
    return <DoneView order={order} place={place} {...done} onNext={back} />;
  }
  if (method === 'cash') {
    return (
      <CashView
        title={[place, info.label].filter(Boolean).join(' · ')}
        amount={info.amount}
        onBack={back}
        onPay={(received) => void pay(received)}
      />
    );
  }
  if (method === 'qris') {
    return (
      <QrisView
        title={[place, info.label].filter(Boolean).join(' · ')}
        amount={info.amount}
        image={qrisImage}
        onBack={back}
        onPaid={() => void pay()}
        onUpload={() => {
          setMethod(null);
          runAfterClose(() => navigate('/lainnya/toko', { state: { focus: 'qris' } }));
        }}
      />
    );
  }
  return (
    <SummaryView
      order={order}
      payments={payments}
      place={place}
      split={split}
      onSplit={setSplit}
      info={info}
      canPay={share.mode !== 'items' || share.portions.length > 0}
      onMethod={setMethod}
    />
  );
}
