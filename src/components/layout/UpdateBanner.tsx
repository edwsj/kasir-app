import { usePwaStore } from '@/lib/pwa';

export function UpdateBanner() {
  const updateReady = usePwaStore((s) => s.updateReady);
  if (!updateReady) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 bg-primary pt-[env(safe-area-inset-top)] pl-4 text-on-primary"
    >
      <p className="font-medium">Versi baru tersedia</p>
      <button
        type="button"
        className="min-h-12 px-4 font-bold underline underline-offset-4"
        onClick={() => window.location.reload()}
      >
        Muat ulang
      </button>
    </div>
  );
}
