import { Button } from '@/components/ui';
import { clearPrintQueue, retryPrinting, usePrinterStore } from './printerService';
import { reportPrinterError } from './reportPrinterError';

/** Muncul di bawah layar saat cetakan gagal, tanpa menghalangi input pesanan. */
export function PrintBanner() {
  const { error, waiting } = usePrinterStore((s) => s.queue);
  const connecting = usePrinterStore((s) => s.status === 'connecting');
  if (error === null) return null;

  return (
    <div
      role="alert"
      className="shrink-0 border-t-4 border-danger bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <p className="font-bold">
        {waiting[0]} belum tercetak
        {waiting.length > 1 && ` (+${waiting.length - 1} lainnya)`}
      </p>
      <p className="text-sm text-muted">{error}</p>
      <div className="mt-2 flex gap-3">
        <Button variant="secondary" onClick={clearPrintQueue}>
          Lewati
        </Button>
        <Button
          className="flex-1 px-2"
          disabled={connecting}
          onClick={() => void retryPrinting().catch(reportPrinterError)}
        >
          {connecting ? 'Menyambungkan…' : 'Sambungkan & cetak ulang'}
        </Button>
      </div>
    </div>
  );
}
