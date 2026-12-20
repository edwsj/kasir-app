import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Plus, Tags } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import {
  Button,
  ChoiceGroup,
  confirmAction,
  EmptyState,
  FormSheet,
  Input,
  Select,
  showToast,
  SortableRow,
  Switch,
} from '@/components/ui';
import type { Category, Subcategory } from '@/db';
import { errorMessage } from '@/lib/errors';
import { useSetting } from '@/lib/useSetting';
import { CATEGORY_COLORS, colorForIndex, PRINT_TARGETS, printTargetLabel } from './categoryStyle';
import {
  deleteCategory,
  deleteSubcategory,
  loadCatalog,
  moveCategory,
  moveSubcategory,
  saveCategory,
  saveSubcategory,
  type CategoryInput,
  type SubcategoryInput,
} from './menuRepo';

type Sheet =
  | { kind: 'category'; value: CategoryInput }
  | { kind: 'sub'; value: SubcategoryInput }
  | { kind: 'move-category'; value: Category; count: number }
  | { kind: 'move-sub'; value: Subcategory; count: number };

export function CategoriesPage() {
  const catalog = useLiveQuery(loadCatalog);
  const split = useSetting('splitOrderTickets') ?? false;
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const close = () => setSheet(null);

  const categories = catalog?.categories ?? [];
  const subsOf = (id: number) => catalog?.subcategories.filter((s) => s.categoryId === id) ?? [];
  const countIn = (key: 'categoryId' | 'subcategoryId', id: number) =>
    catalog?.menuItems.filter((m) => m[key] === id).length ?? 0;

  const confirmRemove = async (name: string, action: () => Promise<void>) => {
    close();
    const ok = await confirmAction({ title: `Hapus ${name}?`, confirmLabel: 'Hapus' });
    if (!ok) return;
    try {
      await action();
      showToast(`${name} dihapus`);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    }
  };

  const removeCategory = (id: number) => {
    const value = categories.find((c) => c.id === id);
    if (!value) return;
    const count = countIn('categoryId', id);
    if (count > 0) setSheet({ kind: 'move-category', value, count });
    else void confirmRemove(value.name, () => deleteCategory(id));
  };

  const removeSub = (id: number) => {
    const value = catalog?.subcategories.find((s) => s.id === id);
    if (!value) return;
    const count = countIn('subcategoryId', id);
    if (count > 0) setSheet({ kind: 'move-sub', value, count });
    else void confirmRemove(value.name, () => deleteSubcategory(id));
  };

  const firstCategory = categories[0];

  return (
    <Page
      title="Kategori"
      backTo="/lainnya"
      footer={
        <>
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() =>
              setSheet({
                kind: 'category',
                value: {
                  name: '',
                  color: colorForIndex(categories.length),
                  printTarget: 'kitchen',
                },
              })
            }
          >
            <Plus className="size-5" aria-hidden />
            Kategori
          </Button>
          <Button
            className="flex-1 px-3"
            disabled={!firstCategory}
            onClick={() =>
              firstCategory &&
              setSheet({ kind: 'sub', value: { name: '', categoryId: firstCategory.id } })
            }
          >
            <Plus className="size-5" aria-hidden />
            Sub kategori
          </Button>
        </>
      }
    >
      {catalog && categories.length === 0 && (
        <EmptyState
          icon={Tags}
          title="Belum ada kategori"
          description="Tambah kategori pertama, misalnya Makanan, atau impor menu dari CSV."
        />
      )}
      {categories.map((category, i) => {
        const subs = subsOf(category.id);
        return (
          <section key={category.id} aria-label={category.name}>
            <SortableRow
              heading
              name={category.name}
              detail={[
                `${countIn('categoryId', category.id)} menu`,
                printTargetLabel(category.printTarget, split),
              ]
                .filter(Boolean)
                .join(', ')}
              leading={
                <span
                  aria-hidden
                  className="size-5 shrink-0 rounded-full"
                  style={{ backgroundColor: category.color }}
                />
              }
              first={i === 0}
              last={i === categories.length - 1}
              onEdit={() => setSheet({ kind: 'category', value: category })}
              onMove={(delta) => void moveCategory(category.id, delta)}
            />
            <ul className="divide-y divide-line">
              {subs.map((sub, j) => (
                <li key={sub.id}>
                  <SortableRow
                    name={sub.name}
                    detail={`${countIn('subcategoryId', sub.id)} menu`}
                    first={j === 0}
                    last={j === subs.length - 1}
                    onEdit={() => setSheet({ kind: 'sub', value: sub })}
                    onMove={(delta) => void moveSubcategory(sub.id, category.id, delta)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {sheet?.kind === 'category' && (
        <CategorySheet initial={sheet.value} onClose={close} onDelete={removeCategory} />
      )}
      {sheet?.kind === 'sub' && (
        <SubcategorySheet
          initial={sheet.value}
          categories={categories}
          onClose={close}
          onDelete={removeSub}
        />
      )}
      {sheet?.kind === 'move-category' && (
        <MoveSheet
          key="move-category"
          name={sheet.value.name}
          count={sheet.count}
          targets={categories.filter((c) => c.id !== sheet.value.id)}
          emptyHint="Ini satu-satunya kategori. Buat kategori lain dulu sebagai tujuan."
          onClose={close}
          onMove={(target) => deleteCategory(sheet.value.id, target ?? undefined)}
        />
      )}
      {sheet?.kind === 'move-sub' && (
        <MoveSheet
          key="move-sub"
          name={sheet.value.name}
          count={sheet.count}
          targets={subsOf(sheet.value.categoryId).filter((s) => s.id !== sheet.value.id)}
          noneLabel="Tanpa sub kategori"
          onClose={close}
          onMove={(target) => deleteSubcategory(sheet.value.id, target)}
        />
      )}
    </Page>
  );
}

interface EditSheetProps<T> {
  initial: T;
  onClose: () => void;
  onDelete: (id: number) => void;
}

function CategorySheet({ initial, onClose, onDelete }: EditSheetProps<CategoryInput>) {
  const { id } = initial;
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  const [printTarget, setPrintTarget] = useState(initial.printTarget);
  const split = useSetting('splitOrderTickets') ?? false;
  return (
    <FormSheet
      title={id ? 'Ubah kategori' : 'Tambah kategori'}
      onClose={onClose}
      onSave={() => saveCategory({ id, name, color, printTarget })}
      onDelete={id ? () => onDelete(id) : undefined}
    >
      <Input
        label="Nama kategori"
        placeholder="Contoh: Makanan"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div role="group" aria-label="Warna">
        <p className="mb-1 text-sm font-medium text-muted">Warna</p>
        <div className="grid grid-cols-8 gap-1">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-label={c.name}
              aria-pressed={c.value === color}
              onClick={() => setColor(c.value)}
              className="grid min-h-12 place-items-center"
            >
              <span
                className="grid size-9 place-items-center rounded-full text-white"
                style={{ backgroundColor: c.value }}
              >
                {c.value === color && <Check className="size-5" strokeWidth={3} aria-hidden />}
              </span>
            </button>
          ))}
        </div>
      </div>
      {split ? (
        <ChoiceGroup
          label="Tujuan cetak pesanan"
          options={PRINT_TARGETS}
          value={printTarget}
          onChange={setPrintTarget}
        />
      ) : (
        <Switch
          label="Cetak di tiket pesanan"
          checked={printTarget !== 'none'}
          // Tujuan Dapur/Bar yang lama dipertahankan, siapa tahu tiket dipisah lagi nanti.
          onChange={(on) =>
            setPrintTarget(
              !on ? 'none' : initial.printTarget !== 'none' ? initial.printTarget : 'kitchen',
            )
          }
        />
      )}
    </FormSheet>
  );
}

function SubcategorySheet({
  initial,
  categories,
  onClose,
  onDelete,
}: EditSheetProps<SubcategoryInput> & { categories: Category[] }) {
  const { id } = initial;
  const [name, setName] = useState(initial.name);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  return (
    <FormSheet
      title={id ? 'Ubah sub kategori' : 'Tambah sub kategori'}
      onClose={onClose}
      onSave={() => saveSubcategory({ id, categoryId, name })}
      onDelete={id ? () => onDelete(id) : undefined}
    >
      {!id && (
        <Select
          label="Kategori"
          value={categoryId}
          onChange={(e) => setCategoryId(Number(e.target.value))}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      )}
      <Input
        label="Nama sub kategori"
        placeholder="Contoh: Nasi"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </FormSheet>
  );
}

interface MoveSheetProps {
  name: string;
  count: number;
  targets: { id: number; name: string }[];
  /** Bila diisi, menu boleh dilepas tanpa tujuan (nilai null). */
  noneLabel?: string;
  emptyHint?: string;
  onClose: () => void;
  onMove: (target: number | null) => Promise<void>;
}

/** Kategori/sub kategori masih berisi menu: pindahkan isinya dulu, baru hapus. */
function MoveSheet({
  name,
  count,
  targets,
  noneLabel,
  emptyHint,
  onClose,
  onMove,
}: MoveSheetProps) {
  const [target, setTarget] = useState(targets[0]?.id ?? null);
  const title = `Hapus ${name}`;

  if (targets.length === 0 && !noneLabel) {
    return (
      <FormSheet
        title={title}
        onClose={onClose}
        onSave={() => Promise.resolve()}
        submitLabel="Mengerti"
      >
        <p className="text-muted">
          Masih ada {count} menu di {name}. {emptyHint}
        </p>
      </FormSheet>
    );
  }
  return (
    <FormSheet
      title={title}
      onClose={onClose}
      submitLabel="Pindahkan & hapus"
      submitVariant="danger"
      onSave={async () => {
        await onMove(target);
        showToast(`${count} menu dipindahkan`);
      }}
    >
      <p className="text-muted">
        Masih ada {count} menu di {name}. Pilih tempat barunya sebelum dihapus.
      </p>
      <Select
        label="Pindahkan menu ke"
        value={target ?? ''}
        onChange={(e) => setTarget(e.target.value ? Number(e.target.value) : null)}
      >
        {targets.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
        {noneLabel && <option value="">{noneLabel}</option>}
      </Select>
    </FormSheet>
  );
}
