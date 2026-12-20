import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState, type ReactNode } from 'react';
import { Page } from '@/components/layout/Page';
import { ChoiceGroup, Input, showToast, Switch, Textarea } from '@/components/ui';
import { getSettings, setSetting, type SettingKey, type SettingsMap } from '@/db';
import { repriceOpenOrders } from '@/features/order/orderRepo';
import { errorMessage } from '@/lib/errors';
import { NotePresetsField } from './NotePresetsField';
import { QrisField } from './QrisField';

export function StorePage() {
  const settings = useLiveQuery(getSettings);
  return (
    <Page title="Pengaturan toko" backTo="/lainnya">
      {settings && <StoreForm initial={settings} />}
    </Page>
  );
}

/** Mengubah salah satunya ikut mengubah total order yang masih terbuka. */
const PRICING_KEYS = new Set<SettingKey>([
  'taxEnabled',
  'taxRate',
  'taxInclusive',
  'serviceEnabled',
  'serviceRate',
  'roundingStep',
  'roundingMode',
]);

/** Setiap perubahan langsung disimpan, jadi tidak ada yang hilang saat kasir menekan back. */
function StoreForm({ initial }: { initial: SettingsMap }) {
  const [form, setForm] = useState(initial);
  const set = <K extends SettingKey>(key: K, value: SettingsMap[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setSetting(key, value)
      .then(() => (PRICING_KEYS.has(key) ? repriceOpenOrders() : undefined))
      .catch((e: unknown) => showToast(errorMessage(e), 'error'));
  };

  return (
    <div className="divide-y divide-line">
      <Section title="Info toko">
        <Input
          label="Nama toko"
          value={form.storeName}
          onChange={(e) => set('storeName', e.target.value)}
        />
        <Textarea
          label="Alamat"
          value={form.storeAddress}
          onChange={(e) => set('storeAddress', e.target.value)}
        />
        <Input
          label="Nomor telepon"
          type="tel"
          value={form.storePhone}
          onChange={(e) => set('storePhone', e.target.value)}
        />
        <Textarea
          label="Catatan kaki struk"
          value={form.receiptFooter}
          onChange={(e) => set('receiptFooter', e.target.value)}
        />
      </Section>

      <Section title="Pajak & service">
        <Switch
          label="Pajak (PB1/PPN)"
          checked={form.taxEnabled}
          onChange={(v) => set('taxEnabled', v)}
        />
        {form.taxEnabled && (
          <>
            <PercentInput
              label="Tarif pajak (%)"
              value={form.taxRate}
              onChange={(v) => set('taxRate', v)}
            />
            <Switch
              label="Harga menu sudah termasuk pajak"
              checked={form.taxInclusive}
              onChange={(v) => set('taxInclusive', v)}
            />
          </>
        )}
        <Switch
          label="Service charge"
          checked={form.serviceEnabled}
          onChange={(v) => set('serviceEnabled', v)}
        />
        {form.serviceEnabled && (
          <PercentInput
            label="Tarif service (%)"
            value={form.serviceRate}
            onChange={(v) => set('serviceRate', v)}
          />
        )}
      </Section>

      <Section title="Pembulatan total">
        <ChoiceGroup
          label="Kelipatan"
          value={form.roundingStep}
          onChange={(v) => set('roundingStep', v)}
          options={[
            { value: 0, label: 'Tidak ada' },
            { value: 100, label: 'Rp 100' },
            { value: 500, label: 'Rp 500' },
            { value: 1000, label: 'Rp 1.000' },
          ]}
        />
        {form.roundingStep > 0 && (
          <ChoiceGroup
            label="Arah"
            value={form.roundingMode}
            onChange={(v) => set('roundingMode', v)}
            options={[
              { value: 'nearest', label: 'Terdekat' },
              { value: 'up', label: 'Selalu ke atas' },
            ]}
          />
        )}
      </Section>

      <Section title="Tiket pesanan">
        <Switch
          label="Pisahkan tiket Dapur dan Bar"
          description={
            form.splitOrderTickets
              ? 'Tujuan tiap kategori diatur di halaman Kategori.'
              : 'Makanan dan minuman dicetak dalam satu tiket.'
          }
          checked={form.splitOrderTickets}
          onChange={(v) => set('splitOrderTickets', v)}
        />
      </Section>

      <Section title="Preset catatan">
        <NotePresetsField value={form.notePresets} onChange={(v) => set('notePresets', v)} />
      </Section>

      <Section title="Gambar QRIS">
        <QrisField />
      </Section>

      <p className="px-4 py-6 text-center text-sm text-muted">Perubahan tersimpan otomatis.</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4 px-4 py-5">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function PercentInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value).replace('.', ','));
  const parse = (t: string) =>
    /^\d{1,3}([.,]\d{1,2})?$/.test(t.trim()) ? Number(t.replace(',', '.')) : NaN;
  const valid = parse(text) <= 100;
  return (
    <Input
      label={label}
      inputMode="decimal"
      value={text}
      error={valid ? undefined : `Isi angka 0 sampai 100. Yang dipakai tetap ${value}%.`}
      onChange={(e) => {
        setText(e.target.value);
        const next = parse(e.target.value);
        if (next <= 100) onChange(next);
      }}
    />
  );
}
