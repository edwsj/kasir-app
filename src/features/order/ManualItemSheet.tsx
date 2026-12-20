import { useState } from 'react';
import { ChoiceGroup, FormSheet, Input, NumberKeypad, Stepper, Switch } from '@/components/ui';
import type { PrintTarget } from '@/db';
import { PRINT_TARGETS } from '@/features/settings/menu/categoryStyle';
import { cn } from '@/lib/cn';
import { UserError } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { useSetting } from '@/lib/useSetting';
import type { NewItem } from './orderLines';

interface Props {
  onAdd: (item: NewItem) => Promise<unknown>;
  onClose: () => void;
}

export function ManualItemSheet({ onAdd, onClose }: Props) {
  const split = useSetting('splitOrderTickets') ?? false;
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [printTarget, setPrintTarget] = useState<PrintTarget>('kitchen');

  const save = async () => {
    if (price === 0) throw new UserError('Isi harganya dulu.');
    await onAdd({ menuItemId: null, name, price, qty, note, printTarget });
  };

  return (
    <FormSheet title="Item manual" submitLabel="Tambah" onClose={onClose} onSave={save}>
      <Input
        label="Nama item"
        placeholder="Contoh: Ekstra telur"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted">Harga</p>
          <p
            aria-live="polite"
            className={cn('text-3xl font-bold tabular-nums', price === 0 && 'text-muted')}
          >
            {formatRupiah(price)}
          </p>
        </div>
        <Stepper
          label="jumlah"
          value={qty}
          min={1}
          onStep={(delta) => setQty((q) => Math.max(1, q + delta))}
        />
      </div>
      <NumberKeypad value={price} onChange={setPrice} />
      <Input
        label="Catatan"
        placeholder="Boleh dikosongkan"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {split ? (
        <ChoiceGroup
          label="Tujuan cetak"
          options={PRINT_TARGETS}
          value={printTarget}
          onChange={setPrintTarget}
        />
      ) : (
        <Switch
          label="Cetak di tiket pesanan"
          checked={printTarget !== 'none'}
          onChange={(on) => setPrintTarget(on ? 'kitchen' : 'none')}
        />
      )}
    </FormSheet>
  );
}
