import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserError } from '@/lib/errors';
import { FakePrinter } from './fakeBluetooth';
import { normalizeUuid, PRINTER_SERVICES } from './ble';
import { createPrintQueue, type PrintJob, type QueueState } from './printQueue';
import { WebBluetoothAdapter } from './webBluetooth';

const [F18, , ISSC, FF00] = PRINTER_SERVICES as [string, string, string, string];
const uuid = (short: string) => normalizeUuid(short)!;
const data = (length: number) => Uint8Array.from({ length }, (_, i) => i % 256);

function useBluetooth(printer: FakePrinter, remembered = false) {
  const requestDevice = vi.fn(() => Promise.resolve(printer));
  vi.stubGlobal('navigator', {
    bluetooth: {
      requestDevice,
      ...(remembered && { getDevices: () => Promise.resolve([printer]) }),
    },
  });
  return requestDevice;
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('normalizeUuid menerima bentuk pendek dan lengkap', () => {
  expect(normalizeUuid(' 0xFF00 ')).toBe(FF00);
  expect(normalizeUuid(FF00.toUpperCase())).toBe(FF00);
  expect(normalizeUuid('FF0')).toBeNull();
});

describe('WebBluetoothAdapter', () => {
  const simple = () =>
    new FakePrinter('p1', 'RPP02N', [{ service: F18, uuid: uuid('2af1'), write: true }]);

  it('meminta semua perangkat beserta layanan bawaan dan tambahan', async () => {
    const request = useBluetooth(simple());
    const adapter = new WebBluetoothAdapter();
    adapter.config.extraServices = [uuid('abcd')];
    await adapter.choose();
    expect(request).toHaveBeenCalledWith({
      acceptAllDevices: true,
      optionalServices: [...PRINTER_SERVICES, uuid('abcd')],
    });
    await adapter.choose('RPP02N');
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ filters: [{ name: 'RPP02N' }] }),
    );
  });

  it('mengirim semua byte berurutan dalam potongan kecil', async () => {
    const printer = simple();
    useBluetooth(printer);
    const adapter = new WebBluetoothAdapter();
    await adapter.choose();
    await adapter.connect();
    await adapter.write(data(500));
    expect(printer.bytes).toEqual([...data(500)]);
    expect(Math.max(...printer.chunks)).toBeLessThanOrEqual(180);
  });

  it('memperkecil potongan bila printer menolak', async () => {
    const printer = simple();
    printer.maxChunk = 20;
    useBluetooth(printer);
    const adapter = new WebBluetoothAdapter();
    await adapter.choose();
    await adapter.connect();
    await adapter.write(data(90));
    expect(printer.bytes).toEqual([...data(90)]);
  });

  it('memilih jalur tulis yang dikenal, atau pilihan yang tersimpan', async () => {
    const other = uuid('1234');
    const known = '49535343-8841-43f4-a8d4-ecbe34729bb3';
    const printer = new FakePrinter('p2', 'X', [
      { service: ISSC, uuid: other, writeWithoutResponse: true },
      { service: ISSC, uuid: known, write: true },
      { service: ISSC, uuid: uuid('9999') },
    ]);
    useBluetooth(printer);
    const adapter = new WebBluetoothAdapter();
    await adapter.choose();
    await adapter.connect();
    expect(adapter.channels).toHaveLength(2);
    expect(adapter.current?.channel?.characteristicUuid).toBe(known);

    const channel = { serviceUuid: ISSC, characteristicUuid: other };
    adapter.config.saved = { id: 'p2', name: 'X', channel };
    await adapter.disconnect();
    await adapter.connect();
    expect(adapter.current?.channel).toEqual(channel);
  });

  it('kembali ke printer terakhir tanpa jendela pilihan bila browser mengingatnya', async () => {
    const request = useBluetooth(simple(), true);
    const adapter = new WebBluetoothAdapter();
    adapter.config.saved = { id: 'p1', name: 'RPP02N', channel: null };
    await adapter.connect();
    expect(adapter.isConnected()).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it('membedakan sebab kegagalan', async () => {
    const adapter = new WebBluetoothAdapter();
    vi.stubGlobal('navigator', {});
    await expect(adapter.choose()).rejects.toMatchObject({ code: 'unsupported' });
    await expect(adapter.connect()).rejects.toMatchObject({ code: 'needs_choice' });

    useBluetooth(new FakePrinter('c', 'Classic', []));
    await adapter.choose();
    await expect(adapter.connect()).rejects.toMatchObject({ code: 'no_channel' });

    const off = simple();
    off.reachable = false;
    useBluetooth(off);
    await adapter.choose();
    await expect(adapter.connect()).rejects.toMatchObject({ code: 'unreachable' });

    const cancel = new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
    useBluetooth(off).mockRejectedValueOnce(cancel);
    await expect(adapter.choose()).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('putus di tengah cetakan dilaporkan', async () => {
    const printer = simple();
    printer.dropAfter = 2;
    useBluetooth(printer);
    const onDisconnect = vi.fn();
    const adapter = new WebBluetoothAdapter(onDisconnect);
    await adapter.choose();
    await adapter.connect();
    await expect(adapter.write(data(500))).rejects.toMatchObject({ code: 'unreachable' });
    expect(onDisconnect).toHaveBeenCalledOnce();
    expect(adapter.isConnected()).toBe(false);
  });
});

describe('antrian cetak', () => {
  function setup() {
    const sent: number[] = [];
    const state: { last?: QueueState; offline: boolean } = { offline: false };
    const queue = createPrintQueue({
      send: (bytes) => {
        if (state.offline) return Promise.reject(new UserError('Printer terputus'));
        sent.push(...bytes);
        return Promise.resolve();
      },
      onChange: (s) => (state.last = s),
      onPrinted: () => {},
    });
    const job = (key: string, value: number, commit = vi.fn(() => Promise.resolve())) => {
      const job: PrintJob = {
        key,
        label: key,
        build: () => Promise.resolve({ bytes: Uint8Array.of(value), commit }),
      };
      return { job, commit };
    };
    return { queue, sent, state, job };
  }

  it('berhenti saat gagal, lalu melanjutkan semua tanpa mencatat yang belum tercetak', async () => {
    const { queue, sent, state, job } = setup();
    state.offline = true;
    const a = job('a', 1);
    const b = job('b', 2);
    await queue.add(a.job);
    await queue.add(b.job);
    expect(state.last).toEqual({ waiting: ['a', 'b'], printing: false, error: 'Printer terputus' });
    expect(a.commit).not.toHaveBeenCalled();

    state.offline = false;
    await queue.retry();
    expect(sent).toEqual([1, 2]);
    expect(a.commit).toHaveBeenCalledOnce();
    expect(state.last).toEqual({ waiting: [], printing: false, error: null });
  });

  it('pekerjaan yang sama tidak digandakan selagi menunggu', async () => {
    const { queue, sent, state, job } = setup();
    state.offline = true;
    await queue.add(job('a', 1).job);
    await queue.add(job('a', 1).job);
    expect(state.last?.waiting).toEqual(['a']);
    queue.clear();
    state.offline = false;
    await queue.add(job('c', 3).job);
    expect(sent).toEqual([3]);
  });

  it('tidak mengirim apa pun bila ternyata tidak ada yang perlu dicetak', async () => {
    const { queue, sent, state } = setup();
    await queue.add({ key: 'x', label: 'x', build: () => Promise.resolve(null) });
    expect(sent).toEqual([]);
    expect(state.last?.waiting).toEqual([]);
  });
});
