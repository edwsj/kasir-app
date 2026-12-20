import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { vibrate } from '@/lib/haptics';

interface Props {
  name: string;
  detail?: ReactNode;
  leading?: ReactNode;
  /** Baris induk (area, kategori) ditulis lebih menonjol. */
  heading?: boolean;
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onMove: (delta: -1 | 1) => void;
}

/** Baris yang bisa diketuk untuk diubah, dengan tombol naik/turun. */
export function SortableRow({
  name,
  detail,
  leading,
  heading,
  first,
  last,
  onEdit,
  onMove,
}: Props) {
  const move = (delta: -1 | 1) => {
    vibrate();
    onMove(delta);
  };
  const arrow = 'grid size-12 place-items-center text-muted active:bg-sunken disabled:opacity-25';
  return (
    <div className={cn('flex items-center', heading && 'bg-sunken')}>
      <button
        type="button"
        onClick={onEdit}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left"
      >
        {leading}
        <span className="min-w-0">
          <span className={cn('block truncate', heading ? 'text-lg font-bold' : 'font-medium')}>
            {name}
          </span>
          {detail && <span className="block text-sm text-muted">{detail}</span>}
        </span>
      </button>
      <button
        type="button"
        className={arrow}
        disabled={first}
        aria-label={`Naikkan ${name}`}
        onClick={() => move(-1)}
      >
        <ChevronUp className="size-6" aria-hidden />
      </button>
      <button
        type="button"
        className={arrow}
        disabled={last}
        aria-label={`Turunkan ${name}`}
        onClick={() => move(1)}
      >
        <ChevronDown className="size-6" aria-hidden />
      </button>
    </div>
  );
}
