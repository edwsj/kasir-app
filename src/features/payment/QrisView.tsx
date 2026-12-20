import { BlobImage, Button } from '@/components/ui';
import { formatRupiah } from '@/lib/format';
import { MethodPage } from './MethodPage';

interface Props {
  title: string;
  amount: number;
  image: Blob | null;
  onBack: () => void;
  onPaid: () => void;
  onUpload: () => void;
}

/**
 * Layar untuk diperlihatkan ke pelanggan. Web tidak bisa mengatur kecerahan HP, jadi seluruh layar
 * dibuat putih supaya QR seterang mungkin, juga di dark mode.
 */
export function QrisView({ title, amount, image, onBack, onPaid, onUpload }: Props) {
  if (!image) {
    return (
      <MethodPage
        title="QRIS"
        subtitle={title}
        onBack={onBack}
        footer={
          <div className="space-y-3">
            <Button size="lg" block onClick={onUpload}>
              Unggah gambar QRIS
            </Button>
            <Button size="lg" block variant="secondary" onClick={onPaid}>
              Sudah dibayar lewat QRIS cetak
            </Button>
          </div>
        }
      >
        <div className="space-y-2 px-4 py-10 text-center">
          <p className="text-4xl font-bold tabular-nums">{formatRupiah(amount)}</p>
          <p className="text-lg font-semibold">Gambar QRIS belum ada</p>
          <p className="text-muted">Unggah sekali di Pengaturan toko, lalu kembali ke sini.</p>
        </div>
      </MethodPage>
    );
  }
  return (
    <MethodPage
      title="QRIS"
      subtitle={title}
      onBack={onBack}
      className="fixed inset-0 z-30 bg-white text-black"
      footer={
        <Button size="lg" block onClick={onPaid}>
          Sudah Dibayar
        </Button>
      }
    >
      <div className="flex h-full flex-col items-center gap-3 px-4">
        <p className="text-5xl font-bold tabular-nums">{formatRupiah(amount)}</p>
        <BlobImage blob={image} alt="Kode QRIS toko" className="min-h-0 w-full flex-1" />
      </div>
    </MethodPage>
  );
}
