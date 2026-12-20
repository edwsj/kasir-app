import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import { Button, confirmAction, showToast } from '@/components/ui';
import { formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { restartApp } from '@/lib/restart';
import { applyRestore, countData, type PreparedRestore } from './backup';
import { BackupButtons } from './BackupButtons';

interface Props {
  prepared: PreparedRestore;
  onClose: () => void;
}

const day = (at: number) => formatDateTime(at).slice(0, 10);

export function RestorePreview({ prepared, onClose }: Props) {
  const { summary: s } = prepared;
  const current = useLiveQuery(countData);
  const [busy, setBusy] = useState(false);

  const restore = async () => {
    const ok = await confirmAction({
      title: 'Ganti semua data di HP ini?',
      message: 'Menu, transaksi, dan pengaturan sekarang akan diganti dengan isi file.',
      confirmLabel: 'Ganti semua',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await applyRestore(prepared);
      restartApp('Data dipulihkan');
    } catch (e) {
      showToast(errorMessage(e), 'error');
      setBusy(false);
    }
  };

  const rows: [label: string, value: string][] = [
    ['Nama toko', s.storeName],
    ['Dibuat', formatDateTime(s.exportedAt)],
    ['Menu', `${formatNumber(s.menus)} menu, ${s.categories} kategori`],
    ['Meja', String(s.tables)],
    ['Transaksi', formatNumber(s.orders)],
    [
      'Tanggal transaksi',
      s.period ? [...new Set([day(s.period.first), day(s.period.last)])].join(' - ') : '-',
    ],
    ['Gambar QRIS', s.hasQris ? 'Ada' : 'Tidak ada'],
  ];

  return (
    <Page
      title="Isi file backup"
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Batal
          </Button>
          <Button
            variant="danger"
            size="lg"
            className="flex-1 px-3!"
            disabled={busy || !current}
            onClick={() => void restore()}
          >
            Pulihkan data ini
          </Button>
        </>
      }
    >
      <div className="divide-y divide-line">
        <dl className="px-4 py-3">
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-h-11 items-center justify-between gap-4">
              <dt className="shrink-0 text-muted">{label}</dt>
              <dd className="text-right font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {current && (
          <section className="space-y-3 px-4 py-5">
            <h2 className="text-lg font-bold">Yang akan diganti di HP ini</h2>
            <p>
              {formatNumber(current.menus)} menu dan {formatNumber(current.orders)} transaksi
              {current.openOrders > 0 &&
                `, termasuk ${current.openOrders} order yang belum dibayar`}
              .
            </p>
            {current.orders > 0 && <BackupButtons variant="secondary" />}
          </section>
        )}
      </div>
    </Page>
  );
}
