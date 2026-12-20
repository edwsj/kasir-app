import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: Props) {
  return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <Icon className="mb-4 size-10 text-muted" strokeWidth={1.5} aria-hidden />
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="mt-1 text-muted">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
