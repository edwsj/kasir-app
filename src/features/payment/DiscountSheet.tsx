import { useState } from 'react';
import { ChoiceGroup, FormSheet, Input, NumberKeypad, showToast } from '@/components/ui';
import type { Discount } from '@/db';
import { discountOf } from '@/lib/calc';
import { errorMessage } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { cleanText } from '@/lib/text';

interface Props {
  title: string;
  /** Jumlah yang didiskon. */
  base: number;
  value: Discount | null;
  onSave: (discount: Discount | null) => Promise<unknown>;
  onClose: () => void;
}

export function DiscountSheet({ title, base, value, onSave, onClose }: Props) {
  const [type, setType] = useState<Discount['type']>(value?.type ?? 'percent');
  const [amount, setAmount] = useState(value?.value ?? 0);
  const [reason, setReason] = useState(value?.reason ?? '');
  const cut = discountOf(base, { type, value: amount });

  return (
    <FormSheet
      title={title}
      onClose={onClose}
      onSave={() => onSave({ type, value: amount, reason: cleanText(reason) })}
      onDelete={
        value
          ? () => {
              onSave(null).catch((e: unknown) => showToast(errorMessage(e), 'error'));
              onClose();
            }
          : undefined
      }
    >
      <div className="flex items-end justify-between gap-3">
        <ChoiceGroup
          label="Jenis"
          value={type}
          onChange={(next) => {
            setType(next);
            setAmount(0);
          }}
          options={[
            { value: 'percent', label: '%' },
            { value: 'amount', label: 'Rp' },
          ]}
        />
        <p aria-live="polite" className="text-right tabular-nums">
          <span className="block text-3xl font-bold">
            {type === 'percent' ? `${amount}%` : formatRupiah(amount)}
          </span>
          <span className="block text-sm text-muted">
            {formatRupiah(base)} → {formatRupiah(base - cut)}
          </span>
        </p>
      </div>
      <NumberKeypad
        value={amount}
        onChange={setAmount}
        max={type === 'percent' ? 100 : Math.max(base, 1)}
      />
      <Input
        label="Alasan"
        placeholder="Boleh dikosongkan"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </FormSheet>
  );
}
