import { errorMessage } from '@/lib/errors';

export interface PrintJob {
  /** Pekerjaan dengan kunci sama yang masih menunggu tidak digandakan. */
  key: string;
  /** Untuk kasir, mis. "Tiket dapur Meja 1". */
  label: string;
  /**
   * Disusun tepat sebelum dikirim, jadi isinya selalu data terbaru. null = ternyata tidak ada yang
   * perlu dicetak. `commit` dijalankan hanya bila semua byte sudah terkirim.
   */
  build: () => Promise<{ bytes: Uint8Array; commit?: () => Promise<unknown> } | null>;
}

export interface QueueState {
  waiting: string[];
  printing: boolean;
  /** Terisi = antrian berhenti sampai retry() atau clear(). */
  error: string | null;
}

interface Options {
  send: (bytes: Uint8Array) => Promise<void>;
  onChange: (state: QueueState) => void;
  onPrinted: (label: string) => void;
}

/** Antrian di memori: satu pekerjaan pada satu waktu, berhenti di yang gagal. */
export function createPrintQueue({ send, onChange, onPrinted }: Options) {
  let jobs: PrintJob[] = [];
  let printing = false;
  let error: string | null = null;
  const notify = () => onChange({ waiting: jobs.map((j) => j.label), printing, error });

  async function run() {
    if (printing || error !== null) return;
    printing = true;
    for (let job = jobs[0]; job; job = jobs[0]) {
      notify();
      const current = job;
      try {
        const built = await job.build();
        if (built) {
          await send(built.bytes);
          await built.commit?.();
          onPrinted(job.label);
        }
        jobs = jobs.filter((j) => j !== current);
      } catch (e) {
        // Antrian bisa saja dikosongkan selagi pekerjaan ini berjalan.
        if (jobs.includes(current)) {
          error = errorMessage(e);
          break;
        }
      }
    }
    printing = false;
    notify();
  }

  return {
    add(job: PrintJob) {
      // Yang sedang dicetak sudah terlanjur disusun, jadi permintaan baru tetap masuk antrian.
      const replaceable = printing ? jobs.slice(1) : jobs;
      const same = replaceable.find((j) => j.key === job.key);
      jobs = same ? jobs.map((j) => (j === same ? job : j)) : [...jobs, job];
      notify();
      return run();
    },
    retry() {
      error = null;
      return run();
    },
    clear() {
      jobs = [];
      error = null;
      notify();
    },
  };
}
