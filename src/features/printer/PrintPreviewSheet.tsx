import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomSheet, Button } from '@/components/ui';
import { runAfterClose } from '@/lib/backStack';
import type { EscPosBuilder } from './escpos';
import { PaperPreview } from './PaperPreview';
import { canPrint, usePrinterStore } from './printerService';

interface Props {
  title: string;
  /** Disusun sekali saat sheet dibuka; null = tidak ada yang perlu dicetak. */
  load: () => Promise<EscPosBuilder | null>;
  onPrint: () => void;
  onClose: () => void;
  /** Tombol tambahan di kiri tombol cetak. */
  secondary?: ReactNode;
  /** Sudah di halaman Printer: jangan tawarkan pindah ke sana. */
  onPrinterPage?: boolean;
}

export function PrintPreviewSheet(props: Props) {
  const { title, load, onPrint, onClose, secondary, onPrinterPage } = props;
  const navigate = useNavigate();
  const hasPrinter = usePrinterStore((s) => canPrint(s.status));
  const [doc, setDoc] = useState<EscPosBuilder | null>();
  const [loadOnce] = useState(() => load);

  useEffect(() => {
    let active = true;
    void loadOnce().then((d) => active && setDoc(d));
    return () => {
      active = false;
    };
  }, [loadOnce]);

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-3 pt-3">
          {secondary}
          <Button
            size="lg"
            className="flex-1 px-3"
            disabled={hasPrinter ? !doc : onPrinterPage}
            onClick={() => {
              onClose();
              if (hasPrinter) onPrint();
              else runAfterClose(() => navigate('/lainnya/printer'));
            }}
          >
            {hasPrinter || onPrinterPage ? 'Cetak' : 'Atur printer'}
          </Button>
        </div>
      }
    >
      {doc && <PaperPreview doc={doc} />}
      {doc === null && <p className="py-6 text-center text-muted">Tidak ada yang perlu dicetak.</p>}
    </BottomSheet>
  );
}
