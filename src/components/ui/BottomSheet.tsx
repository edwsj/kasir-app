import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { openLayer } from '@/lib/backStack';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  /** Aksi utama; selalu menempel di bawah, dalam jangkauan jempol. */
  footer?: ReactNode;
}

export function BottomSheet({ open, ...rest }: Props) {
  return open ? createPortal(<Sheet {...rest} />, document.body) : null;
}

function Sheet({ onClose, title, children, footer }: Omit<Props, 'open'>) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const root = document.getElementById('root');
    const closeLayer = openLayer(() => onCloseRef.current());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    // Jangan rebut fokus dari input autoFocus di dalam sheet.
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    root?.setAttribute('inert', '');
    document.addEventListener('keydown', onKey);
    return () => {
      closeLayer();
      root?.removeAttribute('inert');
      document.removeEventListener('keydown', onKey);
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="absolute inset-0 animate-fade bg-black/50" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative mx-auto flex max-h-[88dvh] w-full max-w-lg animate-sheet flex-col rounded-t-3xl bg-surface outline-none"
      >
        <header className="flex items-center justify-between gap-2 py-2 pr-2 pl-5">
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="grid size-12 place-items-center rounded-full text-muted"
          >
            <X className="size-6" aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
          {children}
        </div>
        <footer className="px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</footer>
      </div>
    </div>
  );
}
