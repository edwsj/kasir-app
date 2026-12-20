import { useLiveQuery } from 'dexie-react-hooks';
import { Page } from '@/components/layout/Page';
import { db, SCHEMA_VERSION } from '@/db';
import { useDeviceStore } from '@/lib/device';
import { isNative } from '@/lib/platform';
import { usePwaStore } from '@/lib/pwa';

/** Status perangkat, supaya kesiapan offline bisa dicek langsung di HP. */
export function AboutPage() {
  const offlineReady = usePwaStore((s) => s.offlineReady);
  const { storagePersisted, wakeLockActive } = useDeviceStore();
  const counts = useLiveQuery(async () => {
    const [menu, categories, tables] = await Promise.all([
      db.menuItems.count(),
      db.categories.count(),
      db.diningTables.count(),
    ]);
    return { menu, categories, tables };
  });

  const rows: [label: string, value: string][] = [
    ['Siap dipakai offline', offlineReady ? 'Ya' : 'Belum'],
    ['Jenis', isNative ? 'APK Android' : 'Web (PWA)'],
    [
      'Penyimpanan permanen',
      isNative ? 'Di dalam aplikasi' : storagePersisted ? 'Aktif' : 'Belum diizinkan browser',
    ],
    ['Layar tetap menyala', wakeLockActive ? 'Aktif' : 'Tidak aktif'],
    ['Menu', counts ? `${counts.menu} menu, ${counts.categories} kategori` : ''],
    ['Meja', counts ? `${counts.tables} meja` : ''],
    ['Versi', __APP_VERSION__],
    ['Versi data', String(SCHEMA_VERSION)],
    ['Dibuat', new Date(__BUILD_TIME__).toLocaleString('id-ID')],
  ];

  return (
    <Page title="Tentang aplikasi" backTo="/lainnya">
      <dl className="divide-y divide-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </Page>
  );
}
