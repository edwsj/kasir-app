import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { Field, type FieldProps } from './Field';

type Props<T> = FieldProps & Omit<T, 'id' | 'className'>;

export function Input({
  label,
  hint,
  error,
  className,
  ...rest
}: Props<InputHTMLAttributes<HTMLInputElement>>) {
  return (
    <Field {...{ label, hint, error, className }}>
      {(control) => <input autoComplete="off" {...control} {...rest} />}
    </Field>
  );
}

export function Textarea({
  label,
  hint,
  error,
  className,
  ...rest
}: Props<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return (
    <Field {...{ label, hint, error, className }}>
      {(control) => (
        <textarea rows={2} {...control} {...rest} className={cn(control.className, 'py-3')} />
      )}
    </Field>
  );
}

export function Select({
  label,
  hint,
  error,
  className,
  ...rest
}: Props<SelectHTMLAttributes<HTMLSelectElement>>) {
  return (
    <Field {...{ label, hint, error, className }}>
      {(control) => <select {...control} {...rest} />}
    </Field>
  );
}

interface RupiahInputProps extends FieldProps {
  value: number;
  onChange: (value: number) => void;
}

/** Input uang: hanya menerima angka, titik ribuan ditambahkan sambil mengetik. */
export function RupiahInput({ value, onChange, ...field }: RupiahInputProps) {
  return (
    <Input
      {...field}
      inputMode="numeric"
      placeholder="0"
      value={value ? formatNumber(value) : ''}
      onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 9)))}
    />
  );
}
