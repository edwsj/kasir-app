import { Printer, PrinterCheck, PrinterX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { showToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { reconnectPrinter, usePrinterStore } from './printerService';
import { reportPrinterError } from './reportPrinterError';

const VIEW = {
  unsupported: { label: 'Printer tidak didukung', icon: PrinterX, className: 'text-muted' },
  none: { label: 'Printer belum diatur', icon: Printer, className: 'text-muted' },
  disconnected: {
    label: 'Printer terputus, ketuk untuk menyambungkan',
    icon: PrinterX,
    className: 'text-danger',
  },
  connecting: {
    label: 'Menyambungkan printer',
    icon: Printer,
    className: 'animate-pulse text-primary',
  },
  ready: { label: 'Printer tersambung', icon: PrinterCheck, className: 'text-primary' },
};

/** Indikator di header. Ketuk saat terputus = sambungkan lagi; selain itu membuka halaman Printer. */
export function PrinterStatusButton() {
  const navigate = useNavigate();
  const status = usePrinterStore((s) => s.status);
  const { label, icon: Icon, className } = VIEW[status];

  const tap = () => {
    if (status !== 'disconnected') navigate('/lainnya/printer');
    else {
      reconnectPrinter()
        .then(() => showToast('Printer tersambung'))
        .catch(reportPrinterError);
    }
  };

  return (
    <button
      type="button"
      aria-label={label}
      onClick={tap}
      className={cn('grid size-12 place-items-center rounded-full', className)}
    >
      <Icon className="size-6" aria-hidden />
    </button>
  );
}
