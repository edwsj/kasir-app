import { cn } from '@/lib/cn';
import { vibrate } from '@/lib/haptics';

interface Props {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, description, checked, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        vibrate();
        onChange(!checked);
      }}
      className="flex min-h-14 w-full items-center justify-between gap-4 py-2 text-left"
    >
      <span>
        <span className="block font-medium">{label}</span>
        {description && <span className="block text-sm text-muted">{description}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          'flex h-8 w-14 shrink-0 items-center rounded-full border p-0.5 transition-colors',
          checked ? 'justify-end border-primary bg-primary' : 'border-muted bg-sunken',
        )}
      >
        <span className={cn('size-6 rounded-full', checked ? 'bg-on-primary' : 'bg-muted')} />
      </span>
    </button>
  );
}
