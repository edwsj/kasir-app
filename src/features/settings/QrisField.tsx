import { useLiveQuery } from 'dexie-react-hooks';
import { ImageUp, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button, confirmAction, showToast } from '@/components/ui';
import { db, setSetting } from '@/db';
import { errorMessage } from '@/lib/errors';
import { compressImage } from '@/lib/image';

export function QrisField() {
  const inputRef = useRef<HTMLInputElement>(null);
  const image = useLiveQuery(
    async () => (await db.settings.get('qrisImage'))?.value as Blob | null,
  );

  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      await setSetting('qrisImage', await compressImage(file));
      showToast('Gambar QRIS disimpan');
    } catch (e) {
      showToast(errorMessage(e), 'error');
    }
  };

  const remove = async () => {
    const ok = await confirmAction({
      title: 'Hapus gambar QRIS?',
      message: 'Pelanggan tidak bisa memindai QRIS sampai gambar baru diunggah.',
      confirmLabel: 'Hapus',
    });
    if (ok) await setSetting('qrisImage', null);
  };

  return (
    <div className="space-y-3">
      {image && <BlobImage blob={image} alt="Gambar QRIS toko" />}
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={() => inputRef.current?.click()}>
          <ImageUp className="size-5" aria-hidden />
          {image ? 'Ganti gambar' : 'Unggah gambar'}
        </Button>
        {image && (
          <Button variant="secondary" className="text-danger" onClick={() => void remove()}>
            <Trash2 className="size-5" aria-hidden />
            Hapus
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = ''; // supaya file yang sama bisa dipilih lagi
        }}
      />
    </div>
  );
}

function BlobImage({ blob, alt }: { blob: Blob; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return (
    <img
      ref={ref}
      alt={alt}
      className="mx-auto max-h-72 rounded-xl border border-line bg-white object-contain"
    />
  );
}
