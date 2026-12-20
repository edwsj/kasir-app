import { ChartColumn } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { EmptyState } from '@/components/ui';

export function ReportsPage() {
  return (
    <Page title="Laporan">
      <EmptyState
        icon={ChartColumn}
        title="Belum ada laporan"
        description="Omzet harian dan menu terlaris akan tampil setelah ada transaksi."
      />
    </Page>
  );
}
