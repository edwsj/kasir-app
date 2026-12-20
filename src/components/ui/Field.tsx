import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
}

interface ControlProps {
  id: string;
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
  className: string;
}

/** Label + pesan untuk satu kontrol form. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: FieldProps & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const message = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-muted">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': !!error,
        'aria-describedby': message ? `${id}-msg` : undefined,
        // text-base (16px) mencegah zoom otomatis saat fokus
        className: cn(
          'min-h-12 w-full rounded-xl border bg-surface px-4 text-base placeholder:text-muted',
          error ? 'border-danger' : 'border-line',
        ),
      })}
      {message && (
        <p id={`${id}-msg`} className={cn('mt-1 text-sm', error ? 'text-danger' : 'text-muted')}>
          {message}
        </p>
      )}
    </div>
  );
}
