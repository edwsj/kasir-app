import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';

interface Props {
  title: string;
  /** Keterangan kecil di bawah judul. */
  subtitle?: ReactNode;
  /** Tombol di kanan judul. */
  actions?: ReactNode;
  /** Halaman induk. Bila diisi, header menampilkan tombol kembali. */
  backTo?: string;
  /** Baris di bawah judul yang ikut menempel, mis. filter. */
  toolbar?: ReactNode;
  /** Aksi utama, menempel di bawah dalam jangkauan jempol. */
  footer?: ReactNode;
  /** Tombol mengambang di kanan bawah isi halaman. */
  floating?: ReactNode;
  /** Isi mengatur area gulirnya sendiri (tanpa <main> bawaan dan garis bawah header). */
  plain?: boolean;
  children: ReactNode;
}

export function Page({
  title,
  subtitle,
  actions,
  backTo,
  toolbar,
  footer,
  floating,
  plain,
  children,
}: Props) {
  const navigate = useNavigate();
  const { key } = useLocation();

  const goBack = () => {
    // key "default" = halaman ini dibuka langsung, tidak ada riwayat di dalam aplikasi
    if (key === 'default' && backTo) navigate(backTo, { replace: true });
    else navigate(-1);
  };

  return (
    <>
      <header
        className={cn(
          'shrink-0 bg-bg pt-[env(safe-area-inset-top)]',
          !plain && 'border-b border-line',
        )}
      >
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
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold">{title}</h1>
            {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="-mr-3 flex shrink-0">{actions}</div>}
        </div>
        {toolbar}
      </header>
      {plain ? (
        children
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <main
            className={cn(
              'min-h-0 flex-1 overflow-y-auto overscroll-contain',
              !!floating && 'pb-20',
            )}
          >
            {children}
          </main>
          {floating && <div className="absolute right-4 bottom-4">{floating}</div>}
        </div>
      )}
      {footer && (
        <div className="flex shrink-0 gap-3 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      )}
    </>
  );
}
