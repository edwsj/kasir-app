import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function Chip({ selected = false, className, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'min-h-12 shrink-0 rounded-full border px-5 text-base font-medium whitespace-nowrap select-none',
        selected ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface text-ink',
        className,
      )}
      {...rest}
    />
  );
}
