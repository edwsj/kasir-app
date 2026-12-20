import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Plus, Search, SearchX, Star, UtensilsCrossed, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Page } from '@/components/layout/Page';
import {
  BottomSheet,
  Button,
  Chip,
  confirmAction,
  EmptyState,
  FormSheet,
  Input,
  NumberKeypad,
  RupiahInput,
  Select,
  showToast,
  Switch,
} from '@/components/ui';
import { db, type MenuItem } from '@/db';
import { cn } from '@/lib/cn';
import { dateStamp, useToday } from '@/lib/date';
import { formatRupiah } from '@/lib/format';
import { vibrate } from '@/lib/haptics';
import { nameKey } from '@/lib/text';
import { availabilityOf } from './availability';
import { loadCatalog, saveMenuItem, sortMenu, type Catalog, type MenuItemInput } from './menuRepo';

type Filter = 'all' | 'favorite' | 'soldout' | 'inactive' | number;

export function MenuPage() {
  const catalog = useLiveQuery(loadCatalog);
  const today = useToday();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<MenuItemInput | null>(null);
  const [pricing, setPricing] = useState<MenuItem | null>(null);

  const sorted = useMemo(() => (catalog ? sortMenu(catalog) : []), [catalog]);
  const words = nameKey(query).split(' ');
  const items = sorted.filter((m) => {
    if (filter === 'favorite' && !m.isFavorite) return false;
    if ((filter === 'soldout' || filter === 'inactive') && availabilityOf(m, today) !== filter) {
      return false;
    }
    if (typeof filter === 'number' && m.categoryId !== filter) return false;
    const text = `${m.name} ${m.code}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });

  const categoryName = new Map(catalog?.categories.map((c) => [c.id, c.name]));
  const subName = new Map(catalog?.subcategories.map((s) => [s.id, s.name]));
  const placeOf = (m: MenuItem) =>
    [categoryName.get(m.categoryId), m.subcategoryId && subName.get(m.subcategoryId)]
      .filter(Boolean)
      .join(' · ');

  const addNew = () => {
    const categoryId = typeof filter === 'number' ? filter : catalog?.categories[0]?.id;
    if (!categoryId) {
      showToast('Buat kategori dulu di halaman Kategori', 'error');
      return;
    }
    setEditing({
      code: '',
      name: '',
      categoryId,
      subcategoryId: catalog?.subcategories.find((s) => s.categoryId === categoryId)?.id ?? null,
      price: 0,
      active: true,
      isFavorite: false,
      soldOutDate: null,
    });
  };

  const remove = async (id: number, name: string) => {
    setEditing(null);
    const ok = await confirmAction({
      title: `Hapus ${name}?`,
      message: 'Transaksi lama tidak berubah. Bila hanya kosong hari ini, cukup tandai Habis.',
      confirmLabel: 'Hapus',
    });
    if (!ok) return;
    await db.menuItems.delete(id);
    showToast(`${name} dihapus`);
  };

  const chips: { value: Filter; label: string }[] = [
    { value: 'all', label: 'Semua' },
    { value: 'favorite', label: 'Favorit' },
    { value: 'soldout', label: 'Habis' },
    ...(catalog?.categories.map((c) => ({ value: c.id, label: c.name })) ?? []),
    { value: 'inactive', label: 'Nonaktif' },
  ];

  return (
    <Page
      title="Daftar menu"
      backTo="/lainnya"
      toolbar={
        <>
          <div className="relative px-4 pb-3">
            <Search
              className="pointer-events-none absolute top-3 left-7 size-6 text-muted"
              aria-hidden
            />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              aria-label="Cari menu"
              placeholder="Cari nama atau kode"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-12 text-base placeholder:text-muted"
            />
            {query && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setQuery('')}
                className="absolute top-0 right-4 grid size-12 place-items-center text-muted"
              >
                <X className="size-5" aria-hidden />
              </button>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto px-4 pb-3">
            {chips.map((c) => (
              <Chip key={c.value} selected={filter === c.value} onClick={() => setFilter(c.value)}>
                {c.label}
              </Chip>
            ))}
          </div>
        </>
      }
      footer={
        <Button block onClick={addNew}>
          <Plus className="size-5" aria-hidden />
          Tambah menu
        </Button>
      }
    >
      {catalog && items.length === 0 && (
        <EmptyState
          icon={sorted.length === 0 ? UtensilsCrossed : SearchX}
          title={sorted.length === 0 ? 'Belum ada menu' : 'Tidak ada menu yang cocok'}
          description={
            sorted.length === 0
              ? 'Tambah satu per satu, atau impor sekaligus dari CSV.'
              : 'Ubah kata pencarian atau pilih kategori lain.'
          }
        />
      )}
      <ul className="divide-y divide-line">
        {items.map((m) => (
          <li key={m.id} className="px-4 pt-3 pb-2">
            <div className="flex items-start">
              <button
                type="button"
                onClick={() => setEditing(m)}
                className="min-h-12 min-w-0 flex-1 text-left"
              >
                <span
                  className={cn(
                    'block font-semibold',
                    availabilityOf(m, today) !== 'available' && 'text-muted',
                  )}
                >
                  {m.name}
                </span>
                <span className="block text-sm text-muted">{placeOf(m)}</span>
              </button>
              <button
                type="button"
                aria-label={`Favorit ${m.name}`}
                aria-pressed={m.isFavorite}
                onClick={() => {
                  vibrate();
                  void db.menuItems.update(m.id, { isFavorite: !m.isFavorite });
                }}
                className="-mt-2 -mr-3 grid size-12 shrink-0 place-items-center"
              >
                <Star
                  aria-hidden
                  className={cn(
                    'size-6',
                    m.isFavorite ? 'fill-amber-500 text-amber-500' : 'text-muted',
                  )}
                />
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                aria-label={`Ubah harga ${m.name}, sekarang ${formatRupiah(m.price)}`}
                onClick={() => setPricing(m)}
                className="-ml-2 flex min-h-12 items-center gap-2 rounded-xl px-2 text-lg font-bold text-primary active:bg-sunken"
              >
                {formatRupiah(m.price)}
                <Pencil className="size-4" aria-hidden />
              </button>
              <AvailabilityButton item={m} today={today} onEdit={() => setEditing(m)} />
            </div>
          </li>
        ))}
      </ul>

      {editing && catalog && (
        <MenuItemSheet
          initial={editing}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onDelete={(id) => void remove(id, editing.name)}
        />
      )}
      {pricing && <PriceSheet item={pricing} onClose={() => setPricing(null)} />}
    </Page>
  );
}

/** Tandai habis untuk hari ini; besok otomatis tersedia lagi. */
function AvailabilityButton({
  item,
  today,
  onEdit,
}: {
  item: MenuItem;
  today: string;
  onEdit: () => void;
}) {
  const status = availabilityOf(item, today);
  const base = 'min-h-12 min-w-28 rounded-xl border px-4 font-semibold';
  if (status === 'inactive') {
    return (
      <button
        type="button"
        aria-label={`${item.name} nonaktif, ubah`}
        onClick={onEdit}
        className={cn(base, 'border-dashed border-muted text-muted')}
      >
        Nonaktif
      </button>
    );
  }
  const soldOut = status === 'soldout';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!soldOut}
      aria-label={`${item.name} tersedia`}
      onClick={() => {
        vibrate();
        void db.menuItems.update(item.id, { soldOutDate: soldOut ? null : dateStamp() });
        if (!soldOut) showToast(`${item.name} habis, besok tersedia lagi`);
      }}
      className={cn(
        base,
        soldOut ? 'border-danger bg-danger text-on-danger' : 'border-line text-muted',
      )}
    >
      {soldOut ? 'Habis' : 'Tersedia'}
    </button>
  );
}

/** Ganti harga cepat: ketukan pertama langsung mengganti harga lama. */
function PriceSheet({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const save = () => {
    if (draft !== null && draft !== item.price) {
      void db.menuItems.update(item.id, { price: draft });
      showToast(`${item.name}: ${formatRupiah(draft)}`);
    }
    onClose();
  };
  return (
    <BottomSheet
      open
      onClose={onClose}
      title={item.name}
      footer={
        <Button block size="lg" disabled={draft === null} onClick={save}>
          Simpan harga
        </Button>
      }
    >
      <p className="text-muted">Harga sekarang {formatRupiah(item.price)}</p>
      <p
        aria-live="polite"
        className={cn('py-3 text-4xl font-bold tabular-nums', draft === null && 'text-muted')}
      >
        {formatRupiah(draft ?? item.price)}
      </p>
      <NumberKeypad value={draft ?? 0} onChange={setDraft} />
    </BottomSheet>
  );
}

interface MenuItemSheetProps {
  initial: MenuItemInput;
  catalog: Catalog;
  onClose: () => void;
  onDelete: (id: number) => void;
}

function MenuItemSheet({ initial, catalog, onClose, onDelete }: MenuItemSheetProps) {
  const { id } = initial;
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<MenuItemInput>) => setForm((f) => ({ ...f, ...patch }));
  const subs = catalog.subcategories.filter((s) => s.categoryId === form.categoryId);

  return (
    <FormSheet
      title={id ? 'Ubah menu' : 'Tambah menu'}
      onClose={onClose}
      onSave={() => saveMenuItem(form)}
      onDelete={id ? () => onDelete(id) : undefined}
    >
      <Input
        label="Nama menu"
        placeholder="Contoh: Nasi Goreng"
        value={form.name}
        onChange={(e) => set({ name: e.target.value })}
      />
      <RupiahInput label="Harga (Rp)" value={form.price} onChange={(price) => set({ price })} />
      <div className="grid grid-cols-2 gap-3">
        <Select
          label="Kategori"
          value={form.categoryId}
          onChange={(e) => {
            const categoryId = Number(e.target.value);
            const first = catalog.subcategories.find((s) => s.categoryId === categoryId);
            set({ categoryId, subcategoryId: first?.id ?? null });
          }}
        >
          {catalog.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          label="Sub kategori"
          value={form.subcategoryId ?? ''}
          onChange={(e) => set({ subcategoryId: e.target.value ? Number(e.target.value) : null })}
        >
          {subs.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value="">Tanpa sub kategori</option>
        </Select>
      </div>
      <Input
        label="Kode"
        placeholder="Otomatis"
        hint="Dipakai untuk mencocokkan menu saat import."
        autoCapitalize="characters"
        value={form.code}
        onChange={(e) => set({ code: e.target.value })}
      />
      <div>
        <Switch
          label="Dijual"
          description="Matikan bila menu ini tidak dijual lagi."
          checked={form.active}
          onChange={(active) => set({ active })}
        />
        <Switch
          label="Favorit"
          checked={form.isFavorite}
          onChange={(isFavorite) => set({ isFavorite })}
        />
      </div>
    </FormSheet>
  );
}
