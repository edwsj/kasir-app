import type { PaperWidth } from '@/db';

export type Align = 'left' | 'center' | 'right';
/** tall = tinggi 2x; big = tinggi dan lebar 2x (karakter per baris tinggal separuh). */
export type TextSize = 'normal' | 'tall' | 'big';

export type Row =
  | { kind: 'text'; text: string; align: Align; bold: boolean; size: TextSize }
  | { kind: 'feed'; lines: number }
  | { kind: 'cut' };

export const charsPerLine = (paper: PaperWidth) => (paper === 80 ? 48 : 32);

const REPLACEMENTS: Record<string, string> = {
  '×': 'x',
  '–': '-',
  '—': '-',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '…': '...',
  '•': '*',
  '·': '-',
  '→': '->',
  '½': '1/2',
  '¼': '1/4',
  '°': ' ',
};

/** Printer murah hanya andal dengan ASCII. Karakter kendali ikut dibuang. */
export function toAscii(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/gu, (c) => REPLACEMENTS[c] ?? c)
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/\s/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .replace(/[^\x20-\x7e]/gu, '?');
}

/** Potong per kata, spasi di depan dipertahankan; kata yang lebih panjang dari satu baris dipotong paksa. */
export function wrapText(text: string, width: number, indent = 0): string[] {
  const lines: string[] = [];
  const pad = ' '.repeat(indent);
  let line = /^ */.exec(text)?.[0].slice(0, width - 1) ?? '';
  let empty = true;
  for (let word of text.split(' ').filter(Boolean)) {
    if (!empty && line.length + 1 + word.length <= width) {
      line += ` ${word}`;
      continue;
    }
    if (!empty) {
      lines.push(line);
      line = pad;
    }
    while (line.length + word.length > width) {
      const room = width - line.length;
      lines.push(line + word.slice(0, room));
      word = word.slice(room);
      line = pad;
    }
    line += word;
    empty = false;
  }
  return [...lines, line];
}

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const ALIGN = { left: 0, center: 1, right: 2 };
const SIZE = { normal: 0x00, tall: 0x01, big: 0x11 };

/**
 * Menyusun dokumen cetak. Hasilnya bisa dijadikan byte ESC/POS (build) atau ditampilkan di layar
 * (rows), jadi pratinjau selalu sama dengan yang dicetak.
 */
export class EscPosBuilder {
  readonly rows: Row[] = [];
  private style: { align: Align; bold: boolean; size: TextSize } = {
    align: 'left',
    bold: false,
    size: 'normal',
  };

  /** @param width karakter per baris pada ukuran normal: 32 (58mm) atau 48 (80mm) */
  constructor(readonly width: number) {}

  align(align: Align) {
    this.style = { ...this.style, align };
    return this;
  }

  bold(bold = true) {
    this.style = { ...this.style, bold };
    return this;
  }

  size(size: TextSize) {
    this.style = { ...this.style, size };
    return this;
  }

  /** Kembali ke rata kiri, tidak tebal, ukuran normal. */
  reset() {
    return this.align('left').bold(false).size('normal');
  }

  private get lineWidth() {
    return this.style.size === 'big' ? Math.floor(this.width / 2) : this.width;
  }

  private push(text: string) {
    this.rows.push({ kind: 'text', text, ...this.style });
  }

  /** @param indent jarak baris lanjutan dari kiri */
  text(text: string, indent = 0) {
    for (const part of text.split('\n')) {
      for (const line of wrapText(toAscii(part), this.lineWidth, indent)) this.push(line);
    }
    return this;
  }

  /** Teks kiri dan kanan dalam satu baris. Teks kiri yang panjang turun ke baris berikutnya. */
  columns(left: string, right: string) {
    const width = this.lineWidth;
    const r = toAscii(right);
    const leftWidth = width - r.length - 1;
    if (leftWidth < 6) {
      for (const line of wrapText(toAscii(left), width)) this.push(line);
      for (const line of wrapText(r, width)) this.push(line.padStart(width));
      return this;
    }
    const [first = '', ...rest] = wrapText(toAscii(left), leftWidth);
    this.push(first.padEnd(leftWidth + 1) + r);
    for (const line of rest) this.push(line);
    return this;
  }

  line(char = '-') {
    this.push(char.repeat(this.lineWidth).slice(0, this.lineWidth));
    return this;
  }

  feed(lines = 1) {
    if (lines > 0) this.rows.push({ kind: 'feed', lines });
    return this;
  }

  cut() {
    this.rows.push({ kind: 'cut' });
    return this;
  }

  build(): Uint8Array<ArrayBuffer> {
    const out: number[] = [ESC, 0x40];
    let align: Align = 'left';
    let bold = false;
    let size: TextSize = 'normal';
    for (const row of this.rows) {
      if (row.kind === 'feed') {
        for (let i = 0; i < row.lines; i++) out.push(LF);
      } else if (row.kind === 'cut') {
        out.push(GS, 0x56, 0x01);
      } else {
        if (row.align !== align) {
          align = row.align;
          out.push(ESC, 0x61, ALIGN[align]);
        }
        if (row.bold !== bold) {
          bold = row.bold;
          out.push(ESC, 0x45, bold ? 1 : 0);
        }
        if (row.size !== size) {
          size = row.size;
          out.push(GS, 0x21, SIZE[size]);
        }
        for (let i = 0; i < row.text.length; i++) out.push(row.text.charCodeAt(i));
        out.push(LF);
      }
    }
    return new Uint8Array(out);
  }
}
