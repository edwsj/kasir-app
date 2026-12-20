import { useLiveQuery } from 'dexie-react-hooks';
import { Armchair } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import { BottomSheet, Button, Chip, EmptyState } from '@/components/ui';
import { db, type DiningTable } from '@/db';

/** Fase 1: hanya menampilkan meja dari database. Pemesanan menyusul. */
export function TablesPage() {
  const data = useLiveQuery(async () => {
    const [areas, tables] = await Promise.all([
      db.areas.orderBy('sortOrder').toArray(),
      db.diningTables.orderBy('sortOrder').toArray(),
    ]);
    return { areas, tables: tables.filter((t) => t.active) };
  });
  const [areaId, setAreaId] = useState<number | null>(null);
  const [selected, setSelected] = useState<DiningTable | null>(null);

  const tables = data?.tables.filter((t) => areaId === null || t.areaId === areaId);
  const areaName = data?.areas.find((a) => a.id === selected?.areaId)?.name;

  return (
    <Page
      title="Meja"
      toolbar={
        <div className="flex gap-2 overflow-x-auto px-4 pb-3">
          <Chip selected={areaId === null} onClick={() => setAreaId(null)}>
            Semua
          </Chip>
          {data?.areas.map((area) => (
            <Chip key={area.id} selected={areaId === area.id} onClick={() => setAreaId(area.id)}>
              {area.name}
            </Chip>
          ))}
        </div>
      }
    >
      {tables?.length === 0 && (
        <EmptyState
          icon={Armchair}
          title="Belum ada meja"
          description="Tidak ada meja di area ini."
        />
      )}
      <ul className="grid grid-cols-2 gap-3 p-4">
        {tables?.map((table) => (
          <li key={table.id}>
            <button
              type="button"
              onClick={() => setSelected(table)}
              className="flex min-h-24 w-full flex-col items-start justify-between rounded-2xl border border-line bg-surface p-4 text-left active:bg-sunken"
            >
              <span className="text-lg font-bold">{table.name}</span>
              <span className="text-sm text-muted">Kosong</span>
            </button>
          </li>
        ))}
      </ul>

      <BottomSheet
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ''}
        footer={
          <Button block size="lg" onClick={() => setSelected(null)}>
            Tutup
          </Button>
        }
      >
        <p className="text-muted">
          Area {areaName}. Pemesanan dari meja belum tersedia di versi ini.
        </p>
      </BottomSheet>
    </Page>
  );
}
