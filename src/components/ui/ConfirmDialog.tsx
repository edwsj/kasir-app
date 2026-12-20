import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { settleConfirm, useConfirmStore } from './confirmStore';

/** Dipasang sekali di root; panggil lewat confirmAction(). */
export function ConfirmHost() {
  const request = useConfirmStore((s) => s.request);
  return (
    <BottomSheet
      open={!!request}
      onClose={() => settleConfirm(false)}
      title={request?.title ?? ''}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" size="lg" onClick={() => settleConfirm(false)}>
            Batal
          </Button>
          <Button variant="danger" size="lg" onClick={() => settleConfirm(true)}>
            {request?.confirmLabel}
          </Button>
        </div>
      }
    >
      {request?.message && <p className="text-muted">{request.message}</p>}
    </BottomSheet>
  );
}
