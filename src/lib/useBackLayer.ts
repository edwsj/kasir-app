import { useEffect, useRef } from 'react';
import { openLayer } from './backStack';

/** Selama `active`, tombol back memanggil `onBack` dan tidak meninggalkan halaman. */
export function useBackLayer(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });
  useEffect(() => (active ? openLayer(() => onBackRef.current()) : undefined), [active]);
}
