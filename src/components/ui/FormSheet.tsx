import { useId, type ReactNode } from 'react';
import { useSubmit } from '@/lib/useSubmit';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';

interface Props {
  title: string;
  onClose: () => void;
  onSave: () => Promise<unknown>;
  submitLabel?: string;
  submitVariant?: 'primary' | 'danger';
  /** Tampilkan tombol hapus di samping tombol simpan. */
  onDelete?: () => void;
  children: ReactNode;
}

/** Bottom sheet berisi form. Tertutup bila simpan berhasil, menampilkan pesan bila gagal. */
export function FormSheet({
  title,
  onClose,
  onSave,
  submitLabel = 'Simpan',
  submitVariant = 'primary',
  onDelete,
  children,
}: Props) {
  const formId = useId();
  const { error, submit } = useSubmit(onClose);
  return (
    <BottomSheet
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          {error && (
            <p role="alert" className="pb-3 font-medium text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            {onDelete && (
              <Button variant="secondary" size="lg" className="text-danger!" onClick={onDelete}>
                Hapus
              </Button>
            )}
            <Button
              type="submit"
              form={formId}
              variant={submitVariant}
              size="lg"
              className="flex-1"
            >
              {submitLabel}
            </Button>
          </div>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(onSave);
        }}
      >
        {children}
      </form>
    </BottomSheet>
  );
}
