import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRightLeft, Combine, Printer, Trash2, Users, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  BottomSheet,
  Button,
  Chip,
  EmptyState,
  FormSheet,
  Input,
  showToast,
  Stepper,
} from '@/components/ui';
import { db, type DiningTable, type Order } from '@/db';
import { printKitchen } from '@/features/printer/printJobs';
import { loadAreasWithTables } from '@/features/tables/tablesRepo';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { countItems } from './orderLines';
import { mergeOrder, moveOrder, updateOrderInfo, voidOrder, type OrderRef } from './orderRepo';

export type ActionView = 'menu' | 'info' | 'move' | 'merge' | 'void';

interface Props {
  view: ActionView;
  onView: (view: ActionView) => void;
  orderRef: OrderRef;
  order: Order | undefined;
  onClose: () => void;
  /** Order ini sekarang ada di meja lain. */
  onMoved: (table: DiningTable) => void;
  onVoided: () => void;
  /** Buka pratinjau tiket dapur berisi semua item. */
  onReprint: () => void;
}

/** Semua aksi dari menu titik tiga. Isinya berganti di sheet yang sama, tidak bertumpuk. */
export function OrderActions(props: Props) {
  const { view, order, onClose } = props;
  if (view === 'info') return <InfoSheet {...props} />;
  if (view === 'void' && order) return <VoidSheet {...props} order={order} />;
  if ((view === 'move' || view === 'merge') && order) {
    return <TablePicker key={view} {...props} order={order} mode={view} />;
  }
  return (
    <BottomSheet open onClose={onClose} title="Aksi order">
      <ActionList {...props} />
    </BottomSheet>
  );
}

function ActionList({ order, onView, onReprint }: Props) {
  const isTable = order ? order.type === 'dine_in' : true;
  return (
    <ul className="-mx-5 divide-y divide-line">
      <Action icon={Users} onClick={() => onView('info')}>
        {isTable ? 'Jumlah tamu & nama' : 'Nama pelanggan'}
      </Action>
      {isTable && (
        <>
          <Action icon={ArrowRightLeft} disabled={!order} onClick={() => onView('move')}>
            Pindah meja
          </Action>
          <Action icon={Combine} disabled={!order} onClick={() => onView('merge')}>
            Gabung ke meja lain
          </Action>
        </>
      )}
      <Action icon={Printer} disabled={!order?.items.length} onClick={onReprint}>
        Cetak ulang semua ke dapur
      </Action>
      <Action icon={Trash2} danger disabled={!order} onClick={() => onView('void')}>
        Batalkan order
      </Action>
    </ul>
  );
}

interface ActionProps {
  icon: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Action({ icon: Icon, danger, disabled, onClick, children }: ActionProps) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'flex min-h-14 w-full items-center gap-4 px-5 text-left text-lg font-medium active:bg-sunken disabled:opacity-40',
          danger && 'text-danger',
        )}
      >
        <Icon className="size-6" aria-hidden />
        {children}
      </button>
    </li>
  );
}

function InfoSheet({ orderRef, order, onClose }: Props) {
  const [guests, setGuests] = useState(order?.guestCount ?? 0);
  const [customerName, setCustomerName] = useState(order?.customerName ?? '');
  const isTable = 'tableId' in orderRef;
  return (
    <FormSheet
      title="Info order"
      onClose={onClose}
      onSave={() => updateOrderInfo(orderRef, { guestCount: guests || null, customerName })}
    >
      {isTable && (
        <div className="flex items-center justify-between">
          <span className="font-medium">Jumlah tamu</span>
          <Stepper
            label="tamu"
            value={guests}
            onStep={(delta) => setGuests((g) => Math.max(0, g + delta))}
          />
        </div>
      )}
      <Input
        label="Nama pelanggan"
        placeholder="Boleh dikosongkan"
        value={customerName}
        onChange={(e) => setCustomerName(e.target.value)}
      />
    </FormSheet>
  );
}

function TablePicker({
  order,
  mode,
  onClose,
  onMoved,
}: Props & { order: Order; mode: 'move' | 'merge' }) {
  const [target, setTarget] = useState<DiningTable | null>(null);
  const areas = useLiveQuery(async () => {
    const [all, open] = await Promise.all([
      loadAreasWithTables(),
      db.orders.where('status').equals('open').toArray(),
    ]);
    const byTable = new Map(open.map((o) => [o.tableId, o]));
    return all
      .map((area) => ({
        ...area,
        tables: area.tables
          .filter((t) => t.active && t.id !== order.tableId)
          .filter((t) => byTable.has(t.id) === (mode === 'merge'))
          .map((t) => ({ table: t, total: byTable.get(t.id)?.grandTotal })),
      }))
      .filter((area) => area.tables.length > 0);
  }, [mode, order.tableId]);

  const run = async (table: DiningTable) => {
    try {
      if (mode === 'move') await moveOrder(order.id, table.id);
      else await mergeOrder(order.id, table.id);
      const verb = mode === 'move' ? 'dipindah' : 'digabung';
      showToast(`${order.tableNameSnapshot} ${verb} ke ${table.name}`);
      onMoved(table);
    } catch (e) {
      setTarget(null);
      showToast(errorMessage(e), 'error');
    }
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={mode === 'move' ? 'Pindah ke meja mana?' : 'Gabung ke meja mana?'}
      footer={
        mode === 'merge' &&
        target && (
          <>
            <p className="pb-3 text-muted">
              {countItems(order.items)} item dari {order.tableNameSnapshot} masuk ke {target.name}.
              Ini tidak bisa dibatalkan.
            </p>
            <Button block size="lg" onClick={() => void run(target)}>
              Gabung ke {target.name}
            </Button>
          </>
        )
      }
    >
      {areas?.length === 0 && (
        <EmptyState
          icon={mode === 'move' ? ArrowRightLeft : Combine}
          title={mode === 'move' ? 'Tidak ada meja kosong' : 'Tidak ada meja lain yang terisi'}
        />
      )}
      {areas?.map((area) => (
        <section key={area.id} aria-label={area.name} className="pb-4">
          <h3 className="mb-2 font-bold text-muted">{area.name}</h3>
          <div className="grid grid-cols-3 gap-2">
            {area.tables.map(({ table, total }) => (
              <button
                key={table.id}
                type="button"
                aria-pressed={mode === 'merge' ? target?.id === table.id : undefined}
                onClick={() => (mode === 'move' ? void run(table) : setTarget(table))}
                className={cn(
                  'min-h-16 rounded-xl p-2 font-bold',
                  mode === 'move' ? 'bg-free text-on-free' : 'bg-busy text-on-busy',
                  target?.id === table.id && 'outline-4 outline-offset-2 outline-primary',
                )}
              >
                <span className="block truncate">{table.name}</span>
                {total !== undefined && (
                  <span className="block text-sm font-normal tabular-nums">
                    {formatRupiah(total)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      ))}
    </BottomSheet>
  );
}

const VOID_REASONS = ['Salah input', 'Pelanggan batal', 'Menu habis'];

function VoidSheet({ order, onClose, onVoided }: Props & { order: Order }) {
  const [reason, setReason] = useState('');
  return (
    <FormSheet
      title="Batalkan order?"
      submitLabel="Batalkan order"
      submitVariant="danger"
      onClose={onClose}
      onSave={async () => {
        await voidOrder(order.id, reason);
        // Dapur sudah memegang tiketnya, jadi harus diberi tahu.
        if (order.kitchenSent.length > 0) printKitchen(order);
        showToast('Order dibatalkan');
        onVoided();
      }}
    >
      <p className="text-muted">
        {countItems(order.items)} item senilai {formatRupiah(order.grandTotal)} dibatalkan. Order
        tetap tercatat beserta alasannya.
      </p>
      <div role="group" aria-label="Alasan cepat" className="flex flex-wrap gap-2">
        {VOID_REASONS.map((r) => (
          <Chip key={r} selected={reason === r} onClick={() => setReason(r)}>
            {r}
          </Chip>
        ))}
      </div>
      <Input label="Alasan" value={reason} onChange={(e) => setReason(e.target.value)} />
    </FormSheet>
  );
}
