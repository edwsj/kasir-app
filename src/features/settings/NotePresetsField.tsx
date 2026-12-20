import { X } from 'lucide-react';
import { useState } from 'react';
import { Button, Input } from '@/components/ui';
import { cleanText, nameKey } from '@/lib/text';

interface Props {
  value: string[];
  onChange: (value: string[]) => void;
}

export function NotePresetsField({ value, onChange }: Props) {
  const [text, setText] = useState('');
  // Koma dipakai sebagai pemisah antar catatan.
  const name = cleanText(text.replace(/,/g, ' '));
  const exists = value.some((v) => nameKey(v) === nameKey(name));

  return (
    <div className="space-y-4">
      <p className="text-muted">Pilihan cepat saat memberi catatan pada item pesanan.</p>
      <ul className="flex flex-wrap gap-2">
        {value.map((preset) => (
          <li
            key={preset}
            className="flex items-center rounded-full border border-line bg-surface pl-4"
          >
            {preset}
            <button
              type="button"
              aria-label={`Hapus preset ${preset}`}
              onClick={() => onChange(value.filter((v) => v !== preset))}
              className="grid size-12 place-items-center text-muted"
            >
              <X className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex items-start gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name || exists) return;
          onChange([...value, name]);
          setText('');
        }}
      >
        <Input
          label="Preset baru"
          placeholder="Contoh: Tanpa bawang"
          className="flex-1"
          value={text}
          error={exists ? 'Preset ini sudah ada.' : undefined}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" variant="secondary" className="mt-6" disabled={!name || exists}>
          Tambah
        </Button>
      </form>
    </div>
  );
}
