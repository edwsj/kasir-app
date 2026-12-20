import { useState } from 'react';
import { describeRange, isoDate, RANGE_LABEL, resolveRange, TODAY } from '@/lib/dateRange';
import type { RangeChoice, RangeKey } from '@/lib/dateRange';
import { UserError } from '@/lib/errors';
import { useToday } from '@/lib/date';
import { Chip } from './Chip';
import { FormSheet } from './FormSheet';
import { Input } from './Input';

interface Props {
  options: RangeKey[];
  value: RangeChoice;
  onChange: (value: RangeChoice) => void;
}

/** Chip rentang tanggal; "Pilih tanggal" membuka sheet berisi dua tanggal. */
export function RangeChips({ options, value, onChange }: Props) {
  const today = useToday();
  const [picking, setPicking] = useState(false);
  return (
    <>
      {options.map((key) => (
        <Chip
          key={key}
          selected={value.key === key}
          onClick={() => (key === 'custom' ? setPicking(true) : onChange({ ...value, key }))}
        >
          {key === 'custom' && value.key === 'custom'
            ? describeRange(resolveRange(value, today))
            : RANGE_LABEL[key]}
        </Chip>
      ))}
      {picking && (
        <CustomRangeSheet value={value} onChange={onChange} onClose={() => setPicking(false)} />
      )}
    </>
  );
}

function CustomRangeSheet({
  value,
  onChange,
  onClose,
}: Omit<Props, 'options'> & { onClose: () => void }) {
  const max = isoDate(resolveRange(TODAY, useToday()).start);
  const [from, setFrom] = useState(value.from || max);
  const [to, setTo] = useState(value.to || max);
  return (
    <FormSheet
      title="Pilih tanggal"
      submitLabel="Tampilkan"
      onClose={onClose}
      onSave={() => {
        if (!from || !to) return Promise.reject(new UserError('Isi kedua tanggalnya.'));
        onChange({ key: 'custom', from, to });
        return Promise.resolve();
      }}
    >
      <Input
        label="Dari"
        type="date"
        max={max}
        value={from}
        onChange={(e) => setFrom(e.target.value)}
      />
      <Input
        label="Sampai"
        type="date"
        max={max}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      />
    </FormSheet>
  );
}
