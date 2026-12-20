import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { useToastStore } from './toastStore';

/** Dipasang sekali di root; tampilkan pesan lewat showToast(). */
export function ToastHost() {
  const toast = useToastStore((s) => s.toast);
  return createPortal(
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-50 flex justify-center px-4"
    >
      {toast && (
        <p
          key={toast.id}
          className={cn(
            'animate-fade rounded-xl px-4 py-3 font-medium shadow-lg',
            toast.tone === 'error' ? 'bg-danger text-on-danger' : 'bg-ink text-bg',
          )}
        >
          {toast.message}
        </p>
      )}
    </div>,
    document.body,
  );
}
