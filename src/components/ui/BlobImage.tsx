import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

interface Props {
  blob: Blob;
  alt: string;
  className?: string;
}

/** Gambar dari database. Latar putih supaya QR tetap terbaca di dark mode. */
export function BlobImage({ blob, alt, className }: Props) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={ref} alt={alt} className={cn('bg-white object-contain', className)} />;
}
