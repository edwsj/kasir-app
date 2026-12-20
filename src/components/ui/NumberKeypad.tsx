import { Delete } from 'lucide-react';
import { cn } from '@/lib/cn';
import { vibrate } from '@/lib/haptics';

interface Props {
  value: number;
  onChange: (value: number) => void;
  /** Nilai terbesar yang bisa diketik. */
  max?: number;
  className?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0'];

/** Keypad angka bulat (uang, jumlah). Menampilkan nilainya adalah tugas pemanggil. */
export function NumberKeypad({ value, onChange, max = 999_999_999, className }: Props) {
  const press = (key: string) => {
    const next = Number(`${value}${key}`);
    if (next > max) return;
    vibrate();
    onChange(next);
  };
  const keyClass =
    'grid min-h-14 place-items-center rounded-xl bg-sunken text-2xl font-semibold select-none active:bg-line';

  return (
    <div className={cn('grid grid-cols-3 gap-2', className)}>
      {KEYS.map((key) => (
        <button key={key} type="button" className={keyClass} onClick={() => press(key)}>
          {key}
        </button>
      ))}
      <button
        type="button"
        aria-label="Hapus satu angka"
        className={keyClass}
        onClick={() => {
          vibrate();
          onChange(Math.floor(value / 10));
        }}
      >
        <Delete className="size-7" aria-hidden />
      </button>
    </div>
  );
}
