import { Minus, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { vibrate } from '@/lib/haptics';

interface Props {
  /** Untuk pembaca layar, mis. "Nasi Goreng". */
  label: string;
  value: number;
  onStep: (delta: -1 | 1) => void;
  min?: number;
  /** Tampilkan ikon hapus saat pengurangan berikutnya menghapus barisnya. */
  removesAtOne?: boolean;
}

export function Stepper({ label, value, onStep, min = 0, removesAtOne }: Props) {
  const step = (delta: -1 | 1) => {
    vibrate();
    onStep(delta);
  };
  const button = 'grid size-12 place-items-center rounded-xl disabled:opacity-30';
  const MinusIcon = removesAtOne && value === 1 ? Trash2 : Minus;
  return (
    <div className="flex items-center">
      <button
        type="button"
        aria-label={`Kurangi ${label}`}
        disabled={value <= min}
        onClick={() => step(-1)}
        className={cn(button, 'bg-sunken')}
      >
        <MinusIcon className="size-5" aria-hidden />
      </button>
      <span aria-live="polite" className="min-w-11 text-center text-lg font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Tambah ${label}`}
        onClick={() => step(1)}
        className={cn(button, 'bg-primary text-on-primary')}
      >
        <Plus className="size-5" aria-hidden />
      </button>
    </div>
  );
}
