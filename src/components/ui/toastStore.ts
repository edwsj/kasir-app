import { create } from 'zustand';

interface ToastState {
  toast: { id: number; message: string; tone: 'info' | 'error' } | null;
}

export const useToastStore = create<ToastState>(() => ({ toast: null }));

let nextId = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Toast singkat. Pesan baru langsung menggantikan yang lama agar tidak menumpuk. */
export function showToast(message: string, tone: 'info' | 'error' = 'info') {
  clearTimeout(timer);
  useToastStore.setState({ toast: { id: ++nextId, message, tone } });
  timer = setTimeout(() => useToastStore.setState({ toast: null }), tone === 'error' ? 4000 : 2000);
}
