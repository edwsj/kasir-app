import { useState } from 'react';
import { Chip, ChoiceGroup, Input } from '@/components/ui';
import { vibrate } from '@/lib/haptics';
import { joinNote, splitNote } from './note';

export interface NoteDraft {
  lineId: string;
  name: string;
  qty: number;
  note: string;
  /** Berapa porsi yang diberi catatan ini. */
  portions: number;
}

interface Props {
  draft: NoteDraft;
  presets: string[];
  onChange: (draft: NoteDraft) => void;
}

export function NoteEditor({ draft, presets, onChange }: Props) {
  const [{ selected, text }, setParts] = useState(() => splitNote(draft.note, presets));

  const update = (nextSelected: string[], nextText: string) => {
    setParts({ selected: nextSelected, text: nextText });
    onChange({ ...draft, note: joinNote(nextSelected, nextText) });
  };
  const toggle = (preset: string) => {
    vibrate();
    // Urutan mengikuti preset, supaya pilihan yang sama selalu menghasilkan catatan yang sama.
    const on = !selected.includes(preset);
    update(
      presets.filter((p) => (p === preset ? on : selected.includes(p))),
      text,
    );
  };

  return (
    <div className="space-y-4">
      {draft.qty > 1 && (
        <ChoiceGroup
          label="Berlaku untuk"
          value={draft.portions}
          onChange={(portions) => onChange({ ...draft, portions })}
          options={[
            { value: draft.qty, label: `Semua (${draft.qty})` },
            ...Array.from({ length: Math.min(draft.qty - 1, 4) }, (_, i) => ({
              value: i + 1,
              label: `${i + 1} porsi`,
            })),
          ]}
        />
      )}
      <div role="group" aria-label="Catatan cepat" className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <Chip key={p} selected={selected.includes(p)} onClick={() => toggle(p)}>
            {p}
          </Chip>
        ))}
      </div>
      <Input
        label="Catatan lain"
        placeholder="Contoh: telur setengah matang"
        value={text}
        onChange={(e) => update(selected, e.target.value)}
      />
    </div>
  );
}
