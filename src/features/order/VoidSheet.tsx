import { useState } from 'react';
import { Chip, FormSheet, Input, showToast, Switch } from '@/components/ui';
import type { Order } from '@/db';
import { printKitchen } from '@/features/printer/printJobs';
import { UserError } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { countItems } from './orderLines';
import { voidOrder } from './orderRepo';

const REASONS = ['Salah input', 'Pelanggan batal', 'Menu habis'];

interface Props {
  order: Order;
  onClose: () => void;
  onVoided?: () => void;
}

/** Batalkan order terbuka, atau transaksi lunas dengan konfirmasi tambahan. */
export function VoidSheet({ order, onClose, onVoided }: Props) {
  const [reason, setReason] = useState('');
  const [refunded, setRefunded] = useState(false);
  // Dikunci saat sheet dibuka: order yang dilunasi sementara itu tidak ikut terbatalkan.
  const [afterPaid] = useState(order.status === 'paid');
  const amount = formatRupiah(order.grandTotal);

  return (
    <FormSheet
      title={afterPaid ? 'Batalkan transaksi lunas?' : 'Batalkan order?'}
      submitLabel={afterPaid ? 'Batalkan transaksi' : 'Batalkan order'}
      submitVariant="danger"
      onClose={onClose}
      onSave={async () => {
        if (afterPaid && !refunded) {
          throw new UserError('Pastikan uangnya sudah dikembalikan, lalu nyalakan tombolnya.');
        }
        await voidOrder(order.id, reason, afterPaid);
        // Order terbuka: dapur sudah memegang tiketnya, jadi harus diberi tahu.
        if (!afterPaid && order.kitchenSent.length > 0) printKitchen(order);
        showToast(afterPaid ? 'Transaksi dibatalkan' : 'Order dibatalkan');
        onVoided?.();
      }}
    >
      <p className="text-muted">
        {afterPaid
          ? `${order.orderNo} senilai ${amount} akan dikeluarkan dari laporan penjualan. Ini tidak bisa dikembalikan.`
          : `${countItems(order.items)} item senilai ${amount} dibatalkan. Order tetap tercatat beserta alasannya.`}
      </p>
      <div role="group" aria-label="Alasan cepat" className="flex flex-wrap gap-2">
        {REASONS.map((r) => (
          <Chip key={r} selected={reason === r} onClick={() => setReason(r)}>
            {r}
          </Chip>
        ))}
      </div>
      <Input label="Alasan" value={reason} onChange={(e) => setReason(e.target.value)} />
      {afterPaid && (
        <Switch
          label={`Uang ${amount} sudah dikembalikan`}
          description="Wajib dinyalakan sebelum membatalkan."
          checked={refunded}
          onChange={setRefunded}
        />
      )}
    </FormSheet>
  );
}
