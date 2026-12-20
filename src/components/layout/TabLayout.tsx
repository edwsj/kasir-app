import { ChartColumn, LayoutGrid, Menu, ReceiptText } from 'lucide-react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BackupReminder } from '@/features/data/BackupReminder';
import { cn } from '@/lib/cn';

const HOME = '/meja';
const TABS = [
  { to: HOME, label: 'Meja', icon: LayoutGrid },
  { to: '/transaksi', label: 'Transaksi', icon: ReceiptText },
  { to: '/laporan', label: 'Laporan', icon: ChartColumn },
  { to: '/lainnya', label: 'Lainnya', icon: Menu },
];

/**
 * Tab lain selalu berada satu langkah di atas Meja, jadi tombol back dari tab mana pun kembali ke
 * Meja, dan back dari Meja keluar aplikasi. Berpindah-pindah tab tidak menumpuk riwayat.
 */
export function TabLayout() {
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const aboveHome = (state as { aboveHome?: boolean } | null)?.aboveHome ?? false;

  const go = (to: string) => {
    if (to === pathname) return;
    if (to === HOME && aboveHome) navigate(-1);
    else if (pathname === HOME) navigate(to, { state: { aboveHome: true } });
    else navigate(to, { replace: true, state: { aboveHome: aboveHome && to !== HOME } });
  };

  return (
    <>
      <Outlet />
      <BackupReminder />
      <nav
        aria-label="Navigasi utama"
        className="grid shrink-0 grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        {TABS.map(({ to, label, icon: Icon }) => {
          const active = pathname === to;
          return (
            <button
              key={to}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => go(to)}
              className={cn(
                'flex min-h-16 flex-col items-center justify-center gap-1 text-sm select-none',
                active ? 'font-bold text-primary' : 'font-medium text-muted',
              )}
            >
              <span className={cn('rounded-full px-5 py-1', active && 'bg-primary-soft')}>
                <Icon className="size-6" aria-hidden />
              </span>
              {label}
            </button>
          );
        })}
      </nav>
    </>
  );
}
