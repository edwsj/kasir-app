import { create } from 'zustand';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
}

interface ConfirmState {
  request: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
}

export const useConfirmStore = create<ConfirmState>(() => ({ request: null }));

export function settleConfirm(ok: boolean) {
  useConfirmStore.getState().request?.resolve(ok);
  useConfirmStore.setState({ request: null });
}

/** Minta konfirmasi. Hanya untuk aksi destruktif (hapus, void, reset). */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  settleConfirm(false);
  return new Promise((resolve) => useConfirmStore.setState({ request: { ...options, resolve } }));
}
