import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import type { EscPosBuilder, Row } from './escpos';

/** Tiruan kertas struk: huruf monospace, jumlah karakter per baris sama dengan printer. */
export function PaperPreview({ doc }: { doc: EscPosBuilder }) {
  return (
    <div className="rounded-sm bg-white px-3 py-4 text-black shadow-md ring-1 ring-black/10">
      <div className="@container">
        <div
          className="font-mono"
          // 1 karakter monospace kira-kira 0,6em; dilonggarkan supaya tidak melebihi kertas.
          style={{ fontSize: `min(1rem, calc(100cqw / ${doc.width * 0.62}))`, lineHeight: 1.35 }}
        >
          <div className="mx-auto" style={{ width: `${doc.width}ch` }}>
            {doc.rows.map((row, i) => (
              <PaperRow key={i} row={row} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function PaperRow({ row }: { row: Row }) {
  if (row.kind === 'feed') return <div style={{ height: `${row.lines * 1.35}em` }} />;
  if (row.kind === 'cut') {
    return <div className="my-2 border-t-2 border-dashed border-gray-400" />;
  }
  const style: CSSProperties = { textAlign: row.align };
  if (row.size === 'big') style.fontSize = '2em';
  if (row.size === 'tall') style.height = '2.7em';
  return (
    <div className={cn('whitespace-pre', row.bold && 'font-bold')} style={style}>
      {row.size === 'tall' ? <div className="origin-top scale-y-200">{row.text}</div> : row.text}
    </div>
  );
}
