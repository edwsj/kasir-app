import { ReceiptText } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { EmptyState } from '@/components/ui';

export function TransactionsPage() {
  return (
    <Page title="Transaksi">
      <EmptyState
        icon={ReceiptText}
        title="Belum ada transaksi"
        description="Riwayat pesanan dan pembayaran akan tampil di sini."
      />
    </Page>
  );
}
