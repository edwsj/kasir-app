import { cleanText, nameKey } from '@/lib/text';

/** Pisahkan catatan tersimpan menjadi preset yang terpilih dan teks bebas. */
export function splitNote(note: string, presets: string[]) {
  const parts = note.split(',').map(cleanText).filter(Boolean);
  const known = new Set(presets.map(nameKey));
  const keys = new Set(parts.map(nameKey));
  return {
    selected: presets.filter((p) => keys.has(nameKey(p))),
    text: parts.filter((p) => !known.has(nameKey(p))).join(', '),
  };
}

export const joinNote = (selected: string[], text: string) =>
  [...selected, cleanText(text)].filter(Boolean).join(', ');
