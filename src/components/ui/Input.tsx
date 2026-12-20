import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Input({ label, hint, error, className, id, ...rest }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const message = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-muted">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={!!error}
        aria-describedby={message ? `${inputId}-msg` : undefined}
        // text-base (16px) mencegah zoom otomatis saat fokus
        className={cn(
          'min-h-12 w-full rounded-xl border bg-surface px-4 text-base placeholder:text-muted',
          error ? 'border-danger' : 'border-line',
        )}
        {...rest}
      />
      {message && (
        <p
          id={`${inputId}-msg`}
          className={cn('mt-1 text-sm', error ? 'text-danger' : 'text-muted')}
        >
          {message}
        </p>
      )}
    </div>
  );
}
