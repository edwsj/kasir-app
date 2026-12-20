import { useState } from 'react';
import { Button, NumberKeypad } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatNumber, formatRupiah } from '@/lib/format';
import { vibrate } from '@/lib/haptics';
import { suggestCash } from './cash';
import { MethodPage } from './MethodPage';

interface Props {
  title: string;
  amount: number;
  onBack: () => void;
  onPay: (received: number) => void;
}

export function CashView({ title, amount, onBack, onPay }: Props) {
  const [received, setReceived] = useState(0);
  /** Nilai dari tombol cepat: angka yang diketik berikutnya menggantikannya, bukan menyambung. */
  const [picked, setPicked] = useState(false);
  const change = received - amount;
  const enough = change >= 0;

  const pick = (value: number) => {
    vibrate();
    setReceived(value);
    setPicked(true);
  };

  return (
    <MethodPage
      title="Cash"
      subtitle={title}
      onBack={onBack}
      footer={
        <Button size="lg" block disabled={!enough} onClick={() => onPay(received)}>
          Bayar
        </Button>
      }
    >
      <div className="flex min-h-full flex-col justify-between gap-3 px-4 py-3">
        <div className="tabular-nums">
          <Amount label="Total" value={amount} className="text-xl" />
          <Amount label="Uang diterima" value={received} className="text-3xl" />
          <p
            aria-live="polite"
            className={cn(
              'mt-2 flex items-baseline justify-between rounded-xl px-4 py-3 font-bold',
              enough ? 'bg-free text-on-free' : 'bg-sunken text-muted',
            )}
          >
            <span>{enough ? 'Kembalian' : 'Kurang'}</span>
            <span className="text-4xl">{formatRupiah(Math.abs(change))}</span>
          </p>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Quick selected={received === amount && picked} onClick={() => pick(amount)}>
              UANG PAS
            </Quick>
            {suggestCash(amount).map((value) => (
              <Quick
                key={value}
                selected={received === value && picked}
                onClick={() => pick(value)}
              >
                {formatNumber(value)}
              </Quick>
            ))}
          </div>
          <NumberKeypad
            value={picked ? 0 : received}
            max={99_999_999}
            onChange={(value) => {
              setReceived(value);
              setPicked(false);
            }}
          />
        </div>
      </div>
    </MethodPage>
  );
}

function Amount(props: { label: string; value: number; className: string }) {
  return (
    <p className="flex items-baseline justify-between">
      <span className="text-muted">{props.label}</span>
      <span className={cn('font-bold', props.className)}>{formatRupiah(props.value)}</span>
    </p>
  );
}

interface QuickProps {
  selected: boolean;
  onClick: () => void;
  children: string;
}

function Quick({ selected, onClick, children }: QuickProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'min-h-12 rounded-xl border-2 font-bold tabular-nums select-none',
        selected ? 'border-primary bg-primary text-on-primary' : 'border-primary text-primary',
      )}
    >
      {children}
    </button>
  );
}
