import { UserError } from './errors';

const MAX_PNG_BYTES = 400 * 1024;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob gagal'))), type, quality),
  );

/**
 * Perkecil gambar sampai sisi terpanjang `maxSize` px. PNG dipilih dulu karena garis QR tetap
 * tajam; foto yang terlalu besar sebagai PNG disimpan sebagai JPEG.
 */
export async function compressImage(file: Blob, maxSize = 800): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UserError('File ini bukan gambar yang bisa dibaca.');
  }
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas tidak tersedia');
  ctx.fillStyle = '#fff'; // latar transparan menjadi putih supaya QR terbaca di dark mode
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const png = await toBlob(canvas, 'image/png');
  return png.size <= MAX_PNG_BYTES ? png : toBlob(canvas, 'image/jpeg', 0.9);
}
