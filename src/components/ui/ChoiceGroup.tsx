import { useId } from 'react';
import { Chip } from './Chip';

interface Props<T> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Pilih satu dari beberapa opsi pendek. */
export function ChoiceGroup<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: Props<T>) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-1 text-sm font-medium text-muted">
        {label}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Chip key={o.value} selected={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}
