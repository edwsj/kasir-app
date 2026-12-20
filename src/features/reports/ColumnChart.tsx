import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatRupiah } from '@/lib/format';
import { compactRupiah, niceMax } from './scale';

export interface Column {
  key: number;
  /** Label lengkap untuk angka terpilih dan tabel, mis. "Sab 20/12". */
  label: string;
  /** Label pendek di sumbu; kosong = tidak ditulis. */
  tick: string;
  value: number;
}

interface Props {
  label: string;
  columns: Column[];
}

/** Satu seri batang. Ketuk batang untuk melihat angkanya; awalnya menunjuk yang tertinggi. */
export function ColumnChart({ label, columns }: Props) {
  const [picked, setPicked] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const peak = columns.reduce((a, b) => (b.value > a.value ? b : a), columns[0]!);
  const selected = columns.find((c) => c.key === picked) ?? peak;
  const max = niceMax(peak.value);

  // Rentang panjang bisa digeser; yang terbaru terlihat lebih dulu.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [columns.length]);

  return (
    <figure aria-label={label}>
      <p aria-live="polite" className="mb-3">
        <span className="text-2xl font-bold">{formatRupiah(selected.value)}</span>{' '}
        <span className="text-muted">
          {selected.label}
          {selected === peak && ', tertinggi'}
        </span>
      </p>
      <div className="flex gap-2">
        <div
          aria-hidden
          className="flex h-40 shrink-0 flex-col justify-between text-right text-xs text-muted tabular-nums"
        >
          {[max, max / 2, 0].map((v) => (
            <span key={v} className="-my-2 leading-4">
              {compactRupiah(v)}
            </span>
          ))}
        </div>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto pb-1">
          <div className="relative min-w-full" style={{ width: columns.length * 10 + 24 }}>
            <div
              aria-hidden
              className="absolute inset-x-0 top-0 flex h-40 flex-col justify-between"
            >
              <span className="h-px bg-line" />
              <span className="h-px bg-line" />
              <span className="h-px bg-line" />
            </div>
            {/* Ruang di tepi untuk label tanggal yang lebih lebar dari batangnya. */}
            <div className="relative flex px-3">
              {columns.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-label={`${c.label}: ${formatRupiah(c.value)}`}
                  aria-pressed={c === selected}
                  onClick={() => setPicked(c.key)}
                  className="min-w-0 flex-1 px-px"
                >
                  <span className="flex h-40 items-end justify-center">
                    <span
                      className={cn(
                        'w-full max-w-6 rounded-t',
                        c === selected ? 'bg-ink' : 'bg-chart',
                      )}
                      style={{
                        height: `${(c.value / max) * 100}%`,
                        minHeight: c.value > 0 ? 2 : 0,
                      }}
                    />
                  </span>
                  <span className="relative block h-5 text-xs text-muted tabular-nums">
                    <span className="absolute top-1 left-1/2 -translate-x-1/2">{c.tick}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <details className="mt-1">
        <summary className="flex min-h-12 items-center font-medium text-primary">
          Lihat semua angka
        </summary>
        <dl className="tabular-nums">
          {columns
            .filter((c) => c.value > 0)
            .map((c) => (
              <div key={c.key} className="flex justify-between py-1">
                <dt className="text-muted">{c.label}</dt>
                <dd>{formatRupiah(c.value)}</dd>
              </div>
            ))}
        </dl>
      </details>
    </figure>
  );
}
