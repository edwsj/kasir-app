import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

interface Props {
  title: string;
  /** Halaman induk. Bila diisi, header menampilkan tombol kembali. */
  backTo?: string;
  /** Baris di bawah judul yang ikut menempel, mis. filter. */
  toolbar?: ReactNode;
  /** Aksi utama, menempel di bawah dalam jangkauan jempol. */
  footer?: ReactNode;
  children: ReactNode;
}

export function Page({ title, backTo, toolbar, footer, children }: Props) {
  const navigate = useNavigate();
  const { key } = useLocation();

  const goBack = () => {
    // key "default" = halaman ini dibuka langsung, tidak ada riwayat di dalam aplikasi
    if (key === 'default' && backTo) navigate(backTo, { replace: true });
    else navigate(-1);
  };

  return (
    <>
      <header className="shrink-0 border-b border-line bg-bg pt-[env(safe-area-inset-top)]">
        <div className="flex min-h-14 items-center px-4">
          {backTo && (
            <button
              type="button"
              onClick={goBack}
              aria-label="Kembali"
              className="-ml-3 grid size-12 place-items-center rounded-full"
            >
              <ArrowLeft className="size-6" aria-hidden />
            </button>
          )}
          <h1 className="truncate text-xl font-bold">{title}</h1>
        </div>
        {toolbar}
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</main>
      {footer && (
        <div className="flex shrink-0 gap-3 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      )}
    </>
  );
}
