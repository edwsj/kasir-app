import { ArrowRight, ChevronDown } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Page } from '@/components/layout/Page';
import { Button, ChoiceGroup, confirmAction, showToast } from '@/components/ui';
import type { Catalog } from '@/features/settings/menu/menuRepo';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { useSetting } from '@/lib/useSetting';
import type { ParsedMenu } from './menuCsv';
import {
  applyImport,
  blockedReason,
  buildImportPlan,
  countChanges,
  type ImportMode,
  type PlanEntry,
} from './menuImport';

const MODES: { value: ImportMode; label: string }[] = [
  { value: 'merge', label: 'Tambah & perbarui' },
  { value: 'replace', label: 'Ganti semua menu' },
];

interface Props {
  fileName: string;
  parsed: ParsedMenu;
  catalog: Catalog;
  onClose: () => void;
}

export function ImportPreview({ fileName, parsed, catalog, onClose }: Props) {
  const [mode, setMode] = useState<ImportMode>('merge');
  const split = useSetting('splitOrderTickets') ?? false;
  const [saving, setSaving] = useState(false);
  const plan = useMemo(() => buildImportPlan(parsed, catalog, mode), [parsed, catalog, mode]);
  const blocked = blockedReason(plan, mode);
  const changes = countChanges(plan);

  const save = async () => {
    if (plan.removed.length > 0) {
      const ok = await confirmAction({
        title: `Hapus ${plan.removed.length} menu?`,
        message: 'Menu yang tidak ada di file akan dihapus. Transaksi lama tidak berubah.',
        confirmLabel: 'Ganti semua',
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const done = await applyImport(parsed, mode);
      showToast(`${countChanges(done)} perubahan menu disimpan`);
      onClose();
    } catch (e) {
      showToast(errorMessage(e), 'error');
      setSaving(false);
    }
  };

  return (
    <Page
      title="Periksa perubahan"
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Batal
          </Button>
          <Button
            size="lg"
            className="flex-1 px-3"
            disabled={!!blocked || saving}
            onClick={() => void save()}
          >
            Simpan {changes} perubahan
          </Button>
        </>
      }
    >
      <div className="space-y-4 px-4 py-4">
        <p className="truncate text-sm text-muted">{fileName}</p>
        <ChoiceGroup label="Cara import" options={MODES} value={mode} onChange={setMode} />
        {mode === 'replace' && (
          <p className="text-sm text-muted">Menu yang tidak ada di file akan dihapus.</p>
        )}

        <dl className="grid grid-cols-2 gap-x-6">
          <Count label="Harga berubah" value={plan.priceChanged.length} />
          <Count label="Menu baru" value={plan.added.length} />
          <Count label="Data lain berubah" value={plan.otherChanged.length} />
          <Count label="Tidak berubah" value={plan.unchanged.length} />
          {mode === 'replace' && <Count label="Dihapus" value={plan.removed.length} danger />}
          <Count label="Baris error" value={plan.errors.length} danger />
        </dl>

        {blocked && (
          <p role="status" className="font-medium">
            {blocked}
          </p>
        )}
        {!blocked && plan.errors.length > 0 && (
          <p role="status" className="font-medium">
            Baris yang error dilewati, sisanya tetap disimpan.
          </p>
        )}
        {plan.newCategories.length > 0 && (
          <p className="text-sm text-muted">
            Kategori baru: {plan.newCategories.join(', ')}.
            {split && ' Cek tujuan cetaknya (Dapur/Bar) di halaman Kategori setelah disimpan.'}
          </p>
        )}
      </div>

      <Group title="Baris error" count={plan.errors.length} open>
        {plan.errors.map((e) => (
          <Row key={e.line} name={e.label} detail={`Baris ${e.line}: ${e.reason}`} danger />
        ))}
      </Group>
      <Group title="Dihapus" count={plan.removed.length} open>
        {plan.removed.map((m) => (
          <Row key={m.id} name={m.name} detail={m.code} side={formatRupiah(m.price)} />
        ))}
      </Group>
      <Group title="Harga berubah" count={plan.priceChanged.length} open>
        {plan.priceChanged.map((e) => (
          <Row
            key={e.row.line}
            name={e.row.name}
            detail={e.otherChanges.join('; ')}
            side={<PriceChange entry={e} />}
          />
        ))}
      </Group>
      <Group title="Menu baru" count={plan.added.length} open={plan.added.length <= 20}>
        {plan.added.map(({ row }) => (
          <Row
            key={row.line}
            name={row.name}
            detail={[row.category, row.subcategory].filter(Boolean).join(' · ')}
            side={formatRupiah(row.price)}
          />
        ))}
      </Group>
      <Group title="Data lain berubah" count={plan.otherChanged.length} open>
        {plan.otherChanged.map((e) => (
          <Row key={e.row.line} name={e.row.name} detail={e.otherChanges.join('; ')} />
        ))}
      </Group>
    </Page>
  );
}

function Count({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-line py-2">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={cn('text-xl font-bold tabular-nums', danger && value > 0 && 'text-danger')}>
        {value}
      </dd>
    </div>
  );
}

interface GroupProps {
  title: string;
  count: number;
  open: boolean;
  children: ReactNode;
}

function Group({ title, count, open, children }: GroupProps) {
  if (count === 0) return null;
  return (
    <details open={open} className="group">
      <summary className="flex min-h-12 items-center justify-between bg-sunken px-4 font-bold">
        <span>
          {title} ({count})
        </span>
        <ChevronDown className="size-5 text-muted group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="divide-y divide-line">{children}</ul>
    </details>
  );
}

interface RowProps {
  name: string;
  detail?: string;
  side?: ReactNode;
  danger?: boolean;
}

function Row({ name, detail, side, danger }: RowProps) {
  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="font-medium">{name}</p>
        {detail && <p className={cn('text-sm', danger ? 'text-danger' : 'text-muted')}>{detail}</p>}
      </div>
      {side && <div className="shrink-0 text-right font-semibold tabular-nums">{side}</div>}
    </li>
  );
}

function PriceChange({ entry }: { entry: PlanEntry }) {
  return (
    <>
      <span className="block text-sm font-normal text-muted line-through">
        {formatRupiah(entry.existing?.price ?? 0)}
      </span>
      <span className="flex items-center justify-end gap-1">
        <ArrowRight className="size-4 text-muted" aria-label="menjadi" />
        {formatRupiah(entry.row.price)}
      </span>
    </>
  );
}
