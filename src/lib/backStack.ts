/**
 * Membuat tombol back Android menutup bottom sheet dulu, baru pindah halaman.
 *
 * Setiap lapisan (sheet) yang terbuka diwakili satu entri history. Entri itu menyalin state milik
 * React Router dan menambah `layerDepth`, jadi router melihatnya sebagai halaman yang sama.
 * Penyelarasan ditunda satu tick supaya menutup satu sheet lalu langsung membuka sheet lain
 * (juga efek ganda StrictMode) tidak mengacaukan history.
 */
interface Layer {
  onBack: () => void;
}

const layers: Layer[] = [];
const afterClose: (() => void)[] = [];
let pushed = 0;
let skipNextPop = false;
let scheduled = false;

const depthOf = (state: unknown): number =>
  (state as { layerDepth?: number } | null)?.layerDepth ?? 0;

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    reconcile();
  }, 0);
}

function reconcile() {
  if (skipNextPop) return; // menunggu history.go() selesai; popstate akan memanggil lagi
  // Router sudah pindah halaman di atas entri sheet: jangan mundur, nanti navigasinya batal.
  if (depthOf(history.state) !== pushed) pushed = depthOf(history.state);

  while (pushed < layers.length) {
    pushed += 1;
    history.pushState({ ...history.state, layerDepth: pushed }, '');
  }
  if (pushed === 0 && layers.length === 0) {
    for (const action of afterClose.splice(0)) action();
  }
  if (pushed > layers.length) {
    const extra = pushed - layers.length;
    pushed = layers.length;
    skipNextPop = true;
    history.go(-extra);
  }
}

function onPopState(event: PopStateEvent) {
  if (skipNextPop) {
    skipNextPop = false;
    schedule();
    return;
  }
  const depth = depthOf(event.state);
  if (depth < pushed) {
    pushed = depth;
    for (const layer of layers.splice(depth).reverse()) layer.onBack();
  } else if (depth > layers.length) {
    // Mendarat di entri sheet yang sudah tidak ada; lewati.
    schedule();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', onPopState);
  // Halaman dimuat ulang saat sheet terbuka: buang entri sisa.
  if (depthOf(history.state) > 0) schedule();
}

/**
 * Jalankan setelah semua sheet tertutup dan entri history-nya bersih. Pakai ini untuk pindah
 * halaman dari dalam sheet, supaya tombol back tidak kembali ke halaman yang sudah basi.
 */
export function runAfterClose(action: () => void) {
  afterClose.push(action);
  schedule();
}

/** Daftarkan lapisan terbuka. Panggil fungsi kembaliannya saat lapisan ditutup. */
export function openLayer(onBack: () => void): () => void {
  const layer: Layer = { onBack };
  layers.push(layer);
  schedule();
  return () => {
    const index = layers.indexOf(layer);
    if (index >= 0) layers.splice(index, 1);
    schedule();
  };
}
