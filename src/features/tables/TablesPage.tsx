import { useLiveQuery } from 'dexie-react-hooks';
import { Armchair, Plus, ShoppingBag } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Page } from '@/components/layout/Page';
import { Chip, EmptyState, FormSheet, Input } from '@/components/ui';
import { db, type DiningTable, type Order } from '@/db';
import { countItems } from '@/features/order/orderLines';
import { createTakeAway, discardEmptyOrders } from '@/features/order/orderRepo';
import { PrinterStatusButton } from '@/features/printer/PrinterStatusButton';
import { runAfterClose } from '@/lib/backStack';
import { cn } from '@/lib/cn';
import { formatRupiah } from '@/lib/format';
import { formatDuration, useNow } from '@/lib/useNow';
import { loadAreasWithTables } from './tablesRepo';

type Filter = 'all' | 'take_away' | number;

export function TablesPage() {
  const navigate = useNavigate();
  const now = useNow();
  const data = useLiveQuery(async () => {
    const [areas, orders] = await Promise.all([
      loadAreasWithTables(),
      db.orders.where('status').equals('open').toArray(),
    ]);
    return {
      areas: areas.map((a) => ({ ...a, tables: a.tables.filter((t) => t.active) })),
      byTable: new Map(orders.map((o) => [o.tableId, o])),
      takeAways: orders.filter((o) => o.type === 'take_away'),
    };
  });
  const [filter, setFilter] = useState<Filter>('all');
  const [addingTakeAway, setAddingTakeAway] = useState(false);

  useEffect(() => {
    void discardEmptyOrders();
  }, []);

  const tables = data?.areas.flatMap((a) => a.tables) ?? [];
  const busy = tables.filter((t) => data?.byTable.has(t.id)).length;
  const areas = data?.areas.filter(
    (a) => a.tables.length > 0 && (filter === 'all' || filter === a.id),
  );
  const takeAways = filter === 'all' || filter === 'take_away' ? (data?.takeAways ?? []) : [];
  const nothing = data && areas?.length === 0 && takeAways.length === 0;

  return (
    <Page
      title="Meja"
      actions={<PrinterStatusButton />}
      subtitle={data && `${busy} terisi · ${tables.length - busy} kosong`}
      toolbar={
        <div className="flex gap-2 overflow-x-auto px-4 pb-3">
          <Chip selected={filter === 'all'} onClick={() => setFilter('all')}>
            Semua
          </Chip>
          {data?.areas.map((a) => (
            <Chip key={a.id} selected={filter === a.id} onClick={() => setFilter(a.id)}>
              {a.name}
            </Chip>
          ))}
          <Chip selected={filter === 'take_away'} onClick={() => setFilter('take_away')}>
            Take Away{data?.takeAways.length ? ` (${data.takeAways.length})` : ''}
          </Chip>
        </div>
      }
      floating={
        <button
          type="button"
          onClick={() => setAddingTakeAway(true)}
          className="flex min-h-14 items-center gap-2 rounded-full bg-primary px-6 text-lg font-bold text-on-primary shadow-lg active:scale-[0.98]"
        >
          <Plus className="size-6" aria-hidden />
          Take Away
        </button>
      }
    >
      {nothing && filter === 'take_away' && (
        <EmptyState
          icon={ShoppingBag}
          title="Belum ada take away"
          description="Ketuk + Take Away untuk pesanan yang dibawa pulang."
        />
      )}
      {nothing && filter !== 'take_away' && (
        <EmptyState
          icon={Armchair}
          title="Belum ada meja"
          description="Tambah meja di Lainnya → Meja & area."
        />
      )}

      {takeAways.length > 0 && (
        <Group title="Take Away">
          {takeAways.map((order) => (
            <OrderCard
              key={order.id}
              name={takeAwayName(order)}
              order={order}
              now={now}
              onClick={() => navigate(`/order/${order.id}`)}
            />
          ))}
        </Group>
      )}
      {areas?.map((area) => (
        <Group key={area.id} title={area.name}>
          {area.tables.map((table) => (
            <TableCard
              key={table.id}
              table={table}
              order={data?.byTable.get(table.id)}
              now={now}
              onClick={() => navigate(`/meja/${table.id}`)}
            />
          ))}
        </Group>
      ))}

      {addingTakeAway && <TakeAwaySheet onClose={() => setAddingTakeAway(false)} />}
    </Page>
  );
}

const takeAwayName = (order: Order) => order.customerName || `No. ${order.orderNo.slice(-3)}`;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="px-4 pt-4">
      <h2 className="mb-2 font-bold text-muted">{title}</h2>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </section>
  );
}

const CARD =
  'flex min-h-28 flex-col justify-between rounded-2xl p-4 text-left select-none active:scale-[0.98]';

interface TableCardProps {
  table: DiningTable;
  order: Order | undefined;
  now: number;
  onClick: () => void;
}

function TableCard({ table, order, now, onClick }: TableCardProps) {
  if (order) return <OrderCard name={table.name} order={order} now={now} onClick={onClick} />;
  return (
    <button type="button" onClick={onClick} className={cn(CARD, 'bg-free text-on-free')}>
      <span className="text-lg font-bold">{table.name}</span>
      <span>Kosong</span>
    </button>
  );
}

interface OrderCardProps {
  name: string;
  order: Order;
  now: number;
  onClick: () => void;
}

function OrderCard({ name, order, now, onClick }: OrderCardProps) {
  const partlyPaid = order.paidAmount > 0;
  const billed = partlyPaid || order.billPrintedAt !== null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(CARD, billed ? 'bg-billed text-on-billed' : 'bg-busy text-on-busy')}
    >
      <span className="w-full">
        <span className="block truncate text-lg font-bold">{name}</span>
        <span className="block text-sm">
          {partlyPaid ? 'Dibayar sebagian' : billed ? 'Menunggu bayar' : 'Terisi'}
        </span>
      </span>
      <span className="w-full">
        <span className="block text-xl font-bold tabular-nums">
          {formatRupiah(order.grandTotal)}
        </span>
        <span className="block text-sm">
          {countItems(order.items)} item · {formatDuration(now - order.createdAt)}
        </span>
      </span>
    </button>
  );
}

function TakeAwaySheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  return (
    <FormSheet
      title="Take Away baru"
      submitLabel="Mulai pesanan"
      onClose={onClose}
      onSave={async () => {
        const order = await createTakeAway(name);
        runAfterClose(() => navigate(`/order/${order.id}`));
      }}
    >
      <Input
        label="Nama pelanggan"
        placeholder="Boleh dikosongkan"
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </FormSheet>
  );
}
