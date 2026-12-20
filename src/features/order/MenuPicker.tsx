import { NotebookPen, Plus, Search, SearchX, X } from 'lucide-react';
import { memo, useMemo, useRef, useState } from 'react';
import { Button, Chip, EmptyState } from '@/components/ui';
import type { MenuItem, OrderLine } from '@/db';
import { availabilityOf } from '@/features/settings/menu/availability';
import { sortMenu, type Catalog } from '@/features/settings/menu/menuRepo';
import { cn } from '@/lib/cn';
import { useToday } from '@/lib/date';
import { formatRupiah } from '@/lib/format';
import { searchMenu } from './menuSearch';
import { loadBestSellers } from './orderRepo';

type Filter = 'favorite' | 'best' | 'all' | number;

interface Props {
  catalog: Catalog;
  lines: OrderLine[];
  onAdd: (item: MenuItem) => void;
  onNote: (item: MenuItem) => void;
  onManual: () => void;
}

export function MenuPicker({ catalog, lines, onAdd, onNote, onManual }: Props) {
  const today = useToday();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>(() =>
    catalog.menuItems.some((m) => m.isFavorite && m.active) ? 'favorite' : 'all',
  );
  const [subId, setSubId] = useState<number | null>(null);
  const [bestIds, setBestIds] = useState<number[] | null>(null);

  // Menu nonaktif (tidak dijual lagi) disembunyikan; yang habis hari ini tampil abu-abu.
  const menu = useMemo(() => sortMenu(catalog).filter((m) => m.active), [catalog]);
  const searching = query.trim() !== '';

  const items = useMemo(() => {
    if (searching) return searchMenu(menu, query);
    if (filter === 'favorite') return menu.filter((m) => m.isFavorite);
    if (filter === 'best') {
      const byId = new Map(menu.map((m) => [m.id, m]));
      return (bestIds ?? []).flatMap((id) => byId.get(id) ?? []);
    }
    if (filter === 'all') return menu;
    return menu.filter(
      (m) => m.categoryId === filter && (subId === null || m.subcategoryId === subId),
    );
  }, [menu, searching, query, filter, subId, bestIds]);

  const qtyById = new Map<number, number>();
  for (const { menuItemId, qty } of lines) {
    if (menuItemId !== null) qtyById.set(menuItemId, (qtyById.get(menuItemId) ?? 0) + qty);
  }

  const choose = (next: Filter) => {
    setFilter(next);
    setSubId(null);
    if (next === 'best') void loadBestSellers().then(setBestIds);
  };
  const add = (item: MenuItem) => {
    onAdd(item);
    // Ketikan berikutnya langsung menggantikan pencarian lama.
    if (searching) searchRef.current?.select();
  };
  const isSoldOut = (m: MenuItem) => availabilityOf(m, today) === 'soldout';
  const subs =
    typeof filter === 'number' ? catalog.subcategories.filter((s) => s.categoryId === filter) : [];

  return (
    <>
      <div className="shrink-0 border-b border-line">
        <form
          role="search"
          className="relative px-4 pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            const first = items.find((m) => !isSoldOut(m));
            if (searching && first) add(first);
          }}
        >
          <Search
            className="pointer-events-none absolute top-3 left-7 size-6 text-muted"
            aria-hidden
          />
          <input
            ref={searchRef}
            type="text"
            inputMode="search"
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Cari menu"
            placeholder="Cari: ngs, nasi gor, MKN001"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-line bg-surface px-12 text-base placeholder:text-muted"
          />
          {query && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setQuery('')}
              className="absolute top-0 right-4 grid size-12 place-items-center text-muted"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </form>
        {!searching && (
          <div className="flex gap-2 overflow-x-auto px-4 pb-3">
            <Chip selected={filter === 'favorite'} onClick={() => choose('favorite')}>
              ★ Favorit
            </Chip>
            <Chip selected={filter === 'best'} onClick={() => choose('best')}>
              Terlaris
            </Chip>
            <Chip selected={filter === 'all'} onClick={() => choose('all')}>
              Semua
            </Chip>
            {catalog.categories.map((c) => (
              <Chip key={c.id} selected={filter === c.id} onClick={() => choose(c.id)}>
                {c.name}
              </Chip>
            ))}
          </div>
        )}
        {!searching && subs.length > 1 && (
          <div className="flex gap-2 overflow-x-auto px-4 pb-3">
            <Chip selected={subId === null} onClick={() => setSubId(null)}>
              Semua
            </Chip>
            {subs.map((s) => (
              <Chip key={s.id} selected={subId === s.id} onClick={() => setSubId(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {/* key: daftar baru selalu mulai dari atas */}
      <main
        key={searching ? `q:${query}` : `f:${filter}:${subId}`}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <ul className="divide-y divide-line">
          {items.map((m) => (
            <MenuRow
              key={m.id}
              item={m}
              qty={qtyById.get(m.id) ?? 0}
              soldOut={isSoldOut(m)}
              onAdd={add}
              onNote={onNote}
            />
          ))}
        </ul>
        {items.length === 0 && !(filter === 'best' && !searching && bestIds === null) && (
          <EmptyState icon={SearchX} {...emptyText(searching, filter)} />
        )}
        <div className="p-4">
          <Button variant="secondary" block onClick={onManual}>
            <Plus className="size-5" aria-hidden />
            Item manual
          </Button>
        </div>
      </main>
    </>
  );
}

function emptyText(searching: boolean, filter: Filter) {
  if (searching) {
    return { title: 'Tidak ada menu yang cocok', description: 'Coba awal kata atau inisialnya.' };
  }
  if (filter === 'favorite') {
    return {
      title: 'Belum ada favorit',
      description: 'Ketuk bintang di Lainnya → Daftar menu.',
    };
  }
  if (filter === 'best') {
    return {
      title: 'Belum ada data penjualan',
      description: 'Terisi dari pesanan 30 hari terakhir.',
    };
  }
  return { title: 'Belum ada menu di sini' };
}

interface MenuRowProps {
  item: MenuItem;
  qty: number;
  soldOut: boolean;
  onAdd: (item: MenuItem) => void;
  onNote: (item: MenuItem) => void;
}

const MenuRow = memo(function MenuRow({ item, qty, soldOut, onAdd, onNote }: MenuRowProps) {
  return (
    <li className={cn('flex', qty > 0 && 'bg-primary-soft')}>
      <button
        type="button"
        disabled={soldOut}
        // Fokus tetap di kolom cari, jadi keyboard tidak naik-turun saat mengetuk hasil.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onAdd(item)}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left active:bg-sunken"
      >
        {qty > 0 && (
          <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-full bg-primary px-2 font-bold text-on-primary tabular-nums">
            {qty}
          </span>
        )}
        <span className={cn('min-w-0 flex-1 font-medium', soldOut && 'text-muted line-through')}>
          {item.name}
        </span>
        <span
          className={cn(
            'shrink-0 text-lg font-bold tabular-nums',
            soldOut && 'text-base font-semibold text-muted',
          )}
        >
          {soldOut ? 'Habis' : formatRupiah(item.price)}
        </span>
      </button>
      {qty > 0 && (
        <button
          type="button"
          aria-label={`Catatan ${item.name}`}
          onClick={() => onNote(item)}
          className="grid w-14 shrink-0 place-items-center border-l border-line text-primary"
        >
          <NotebookPen className="size-6" aria-hidden />
        </button>
      )}
    </li>
  );
});
