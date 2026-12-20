import { useState } from 'react';
import { errorMessage } from './errors';

/** Jalankan penyimpanan form: panggil onDone bila berhasil, tampilkan pesannya bila gagal. */
export function useSubmit(onDone: () => void) {
  const [error, setError] = useState<string>();
  const submit = async (save: () => Promise<unknown>) => {
    try {
      await save();
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return { error, submit };
}
