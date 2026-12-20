import { useLiveQuery } from 'dexie-react-hooks';
import { Armchair, Plus } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import {
  Button,
  confirmAction,
  EmptyState,
  FormSheet,
  Input,
  Select,
  showToast,
  SortableRow,
  Switch,
} from '@/components/ui';
import type { Area } from '@/db';
import { errorMessage } from '@/lib/errors';
import {
  deleteArea,
  deleteTable,
  loadAreasWithTables,
  moveArea,
  moveTable,
  saveArea,
  saveTable,
  type AreaInput,
  type TableInput,
} from './tablesRepo';

type Editing = { kind: 'area'; value: AreaInput } | { kind: 'table'; value: TableInput } | null;

export function ManageTablesPage() {
  const areas = useLiveQuery(loadAreasWithTables);
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);
  const firstArea = areas?.[0];

  const remove = async (name: string, action: () => Promise<void>) => {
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

  return (
    <Page
      title="Meja & area"
      backTo="/lainnya"
      footer={
        <>
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setEditing({ kind: 'area', value: { name: '' } })}
          >
            <Plus className="size-5" aria-hidden />
            Area
          </Button>
          <Button
            className="flex-1"
            disabled={!firstArea}
            onClick={() =>
              firstArea &&
              setEditing({ kind: 'table', value: { name: '', areaId: firstArea.id, active: true } })
            }
          >
            <Plus className="size-5" aria-hidden />
            Meja
          </Button>
        </>
      }
    >
      {areas?.length === 0 && (
        <EmptyState
          icon={Armchair}
          title="Belum ada area"
          description="Tambah area dulu, misalnya Indoor, lalu isi mejanya."
        />
      )}
      {areas?.map((area, i) => (
        <section key={area.id} aria-label={area.name}>
          <SortableRow
            heading
            name={area.name}
            detail={`${area.tables.length} meja`}
            first={i === 0}
            last={i === areas.length - 1}
            onEdit={() => setEditing({ kind: 'area', value: area })}
            onMove={(delta) => void moveArea(area.id, delta)}
          />
          <ul className="divide-y divide-line">
            {area.tables.map((table, j) => (
              <li key={table.id}>
                <SortableRow
                  name={table.name}
                  detail={table.active ? undefined : 'Nonaktif'}
                  first={j === 0}
                  last={j === area.tables.length - 1}
                  onEdit={() => setEditing({ kind: 'table', value: table })}
                  onMove={(delta) => void moveTable(table.id, area.id, delta)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editing?.kind === 'area' && (
        <AreaSheet
          initial={editing.value}
          onClose={close}
          onDelete={({ id, name }) => id && void remove(`area ${name}`, () => deleteArea(id))}
        />
      )}
      {editing?.kind === 'table' && areas && (
        <TableSheet
          initial={editing.value}
          areas={areas}
          onClose={close}
          onDelete={({ id, name }) => id && void remove(name, () => deleteTable(id))}
        />
      )}
    </Page>
  );
}

interface SheetProps<T> {
  initial: T;
  onClose: () => void;
  onDelete: (initial: T) => void;
}

function AreaSheet({ initial, onClose, onDelete }: SheetProps<AreaInput>) {
  const [name, setName] = useState(initial.name);
  return (
    <FormSheet
      title={initial.id ? 'Ubah area' : 'Tambah area'}
      onClose={onClose}
      onSave={() => saveArea({ id: initial.id, name })}
      onDelete={initial.id ? () => onDelete(initial) : undefined}
    >
      <Input
        label="Nama area"
        placeholder="Contoh: Lantai 2"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
    </FormSheet>
  );
}

function TableSheet({
  initial,
  areas,
  onClose,
  onDelete,
}: SheetProps<TableInput> & { areas: Area[] }) {
  const [name, setName] = useState(initial.name);
  const [areaId, setAreaId] = useState(initial.areaId);
  const [active, setActive] = useState(initial.active);
  return (
    <FormSheet
      title={initial.id ? 'Ubah meja' : 'Tambah meja'}
      onClose={onClose}
      onSave={() => saveTable({ id: initial.id, name, areaId, active })}
      onDelete={initial.id ? () => onDelete(initial) : undefined}
    >
      <Input
        label="Nama meja"
        placeholder="Contoh: Meja 9"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Select label="Area" value={areaId} onChange={(e) => setAreaId(Number(e.target.value))}>
        {areas.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </Select>
      <Switch
        label="Aktif"
        description="Meja nonaktif tidak tampil di tab Meja."
        checked={active}
        onChange={setActive}
      />
    </FormSheet>
  );
}
