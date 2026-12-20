import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface Props {
  title: string;
  subtitle: string;
  onBack: () => void;
  footer: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Langkah di dalam halaman Bayar: tombol kembali menuju ringkasan, bukan halaman sebelumnya. */
export function MethodPage({ title, subtitle, onBack, footer, children, className }: Props) {
  return (
    <div className={cn('flex min-h-0 flex-1 flex-col', className)}>
      <header className="flex min-h-14 shrink-0 items-center px-4 pt-[env(safe-area-inset-top)]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          className="-ml-3 grid size-12 place-items-center rounded-full"
        >
          <ArrowLeft className="size-6" aria-hidden />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold">{title}</h1>
          <p className="truncate text-sm opacity-70">{subtitle}</p>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</main>
      <div className="shrink-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {footer}
      </div>
    </div>
  );
}
