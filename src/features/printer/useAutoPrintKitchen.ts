import { useEffect } from 'react';
import type { Order } from '@/db';
import { countChanges, kitchenChanges } from '@/features/order/kitchen';
import { useSetting } from '@/lib/useSetting';
import { canPrint, usePrinterStore } from './printerService';
import { printKitchen } from './printJobs';

const DELAY = 4_000;
/** Per order dan di luar komponen, jadi tetap jalan walau kasir sudah pindah halaman. */
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function hold(orderId: number) {
  clearTimeout(timers.get(orderId));
  timers.delete(orderId);
}

/**
 * Bila dinyalakan, tiket dapur dicetak sendiri beberapa detik setelah perubahan terakhir, supaya
 * beberapa item menjadi satu tiket. Ditahan selama sheet terbuka (mis. sedang menulis catatan).
 */
export function useAutoPrintKitchen(order: Order | undefined, busy: boolean) {
  const enabled = useSetting('autoPrintKitchen');
  const hasPrinter = usePrinterStore((s) => canPrint(s.status));
  useEffect(() => {
    if (!order) return;
    hold(order.id);
    if (!enabled || !hasPrinter || busy) return;
    if (countChanges(kitchenChanges(order.items, order.kitchenSent)) === 0) return;
    const { id } = order;
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);
        printKitchen(order);
      }, DELAY),
    );
  }, [order, enabled, hasPrinter, busy]);
}
