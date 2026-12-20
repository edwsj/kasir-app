import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronUp, EllipsisVertical, SearchX } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { EmptyState, showToast } from '@/components/ui';
import { db, type MenuItem, type OrderLine } from '@/db';
import { PrinterStatusButton } from '@/features/printer/PrinterStatusButton';
import { useAutoPrintKitchen } from '@/features/printer/useAutoPrintKitchen';
import { loadCatalog } from '@/features/settings/menu/menuRepo';
import { runAfterClose } from '@/lib/backStack';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { vibrate } from '@/lib/haptics';
import { useSetting } from '@/lib/useSetting';
import { CartSheet } from './CartSheet';
import { countChanges, kitchenChanges } from './kitchen';
import { ManualItemSheet } from './ManualItemSheet';
import { MenuPicker } from './MenuPicker';
import { OrderActions, type ActionView } from './OrderActions';
import { countItems, type NewItem } from './orderLines';
import { addToOrder, findOpenOrder, type OrderRef } from './orderRepo';

/** /meja/:tableId untuk makan di tempat, /order/:orderId untuk take away. */
export function OrderPage() {
  const { tableId, orderId } = useParams();
  const orderRef = useMemo<OrderRef>(
    () => (tableId ? { tableId: Number(tableId) } : { orderId: Number(orderId) }),
    [tableId, orderId],
  );
  // key: pindah meja memulai halaman dari keadaan bersih
  return <OrderScreen key={`${tableId}-${orderId}`} orderRef={orderRef} />;
}

type Sheet =
  | { kind: 'cart'; noteLine?: OrderLine; reprint?: boolean }
  | { kind: 'manual' }
  | { kind: 'actions'; view: ActionView };

function OrderScreen({ orderRef }: { orderRef: OrderRef }) {
  const navigate = useNavigate();
  const { key } = useLocation();
  const catalog = useLiveQuery(loadCatalog);
  const notePresets = useSetting('notePresets');
  const data = useLiveQuery(async () => {
    const [order, table] = await Promise.all([
      findOpenOrder(orderRef),
      'tableId' in orderRef ? db.diningTables.get(orderRef.tableId) : undefined,
    ]);
    return { order, table };
  }, [orderRef]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  const order = data?.order;
  const lines = useMemo(() => order?.items ?? [], [order]);
  const close = () => setSheet(null);

  const add = useCallback(
    async (item: NewItem) => {
      vibrate();
      const saved = await addToOrder(orderRef, item);
      const qty = saved.items
        .filter((l) => l.menuItemId === item.menuItemId && l.name === item.name)
        .reduce((sum, l) => sum + l.qty, 0);
      setLastAdded(`${item.name} ×${qty}`);
    },
    [orderRef],
  );

  const categories = catalog?.categories;
  const addMenu = useCallback(
    (m: MenuItem) => {
      const printTarget = categories?.find((c) => c.id === m.categoryId)?.printTarget ?? 'kitchen';
      add({ menuItemId: m.id, name: m.name, price: m.price, qty: 1, note: '', printTarget }).catch(
        (e: unknown) => showToast(errorMessage(e), 'error'),
      );
    },
    [add, categories],
  );
  const noteMenu = useCallback(
    (m: MenuItem) => {
      const own = lines.filter((l) => l.menuItemId === m.id);
      // Baris tanpa catatan didahulukan: itulah yang baru saja ditambahkan.
      const noteLine = own.find((l) => !l.note) ?? own.at(-1);
      if (noteLine) setSheet({ kind: 'cart', noteLine });
    },
    [lines],
  );

  useAutoPrintKitchen(order, sheet !== null);

  const leave = () => {
    close();
    runAfterClose(() => (key === 'default' ? navigate('/meja', { replace: true }) : navigate(-1)));
  };

  if (!data || !catalog || !notePresets) return null;
  if ('tableId' in orderRef ? !data.table : !order) {
    return (
      <Page title="Order" backTo="/meja">
        <EmptyState
          icon={SearchX}
          title="Order tidak ditemukan"
          description="Order ini sudah ditutup atau mejanya dihapus."
        />
      </Page>
    );
  }

  const title = data.table?.name ?? (order?.customerName || 'Take Away');
  const count = countItems(lines);
  const toKitchen = order ? countChanges(kitchenChanges(lines, order.kitchenSent)) : 0;
  const subtitle = [
    order?.orderNo ?? 'Order baru',
    order?.guestCount && `${order.guestCount} tamu`,
    data.table ? order?.customerName : 'Take Away',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <Page
        title={title}
        subtitle={subtitle}
        backTo="/meja"
        plain
        actions={
          <>
            <PrinterStatusButton />
            <button
              type="button"
              aria-label="Aksi order"
              onClick={() => setSheet({ kind: 'actions', view: 'menu' })}
              className="grid size-12 place-items-center rounded-full"
            >
              <EllipsisVertical className="size-6" aria-hidden />
            </button>
          </>
        }
      >
        <MenuPicker
          catalog={catalog}
          lines={lines}
          onAdd={addMenu}
          onNote={noteMenu}
          onManual={() => setSheet({ kind: 'manual' })}
        />
      </Page>

      {order && (count > 0 || toKitchen > 0) && (
        <div className="shrink-0 bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setSheet({ kind: 'cart' })}
            className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-primary px-4 text-left text-on-primary active:scale-[0.99]"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-bold tabular-nums">
                {count} item · {formatRupiah(order.grandTotal)}
              </span>
              <span aria-live="polite" className="block truncate text-sm">
                {lastAdded ?? 'Lihat pesanan'}
              </span>
            </span>
            <ChevronUp className="size-7 shrink-0" aria-hidden />
          </button>
        </div>
      )}

      {sheet?.kind === 'cart' && (
        <CartSheet
          orderRef={orderRef}
          order={order}
          title={title}
          notePresets={notePresets}
          noteLine={sheet.noteLine}
          reprint={sheet.reprint}
          onPay={() => {
            close();
            if (order) runAfterClose(() => navigate(`/bayar/${order.id}`));
          }}
          onClose={close}
        />
      )}
      {sheet?.kind === 'manual' && <ManualItemSheet onAdd={add} onClose={close} />}
      {sheet?.kind === 'actions' && (
        <OrderActions
          view={sheet.view}
          onView={(view) => setSheet({ kind: 'actions', view })}
          orderRef={orderRef}
          order={order}
          onClose={close}
          onMoved={(table) => {
            close();
            runAfterClose(() => navigate(`/meja/${table.id}`, { replace: true }));
          }}
          onReprint={() => setSheet({ kind: 'cart', reprint: true })}
          onVoided={leave}
        />
      )}
    </>
  );
}
