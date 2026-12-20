import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BluetoothClassicPlugin, BluetoothState } from './bluetoothClassic';
import { listPaired, NativeBluetoothAdapter, scanBle } from './nativeBluetooth';

const READY: BluetoothState = {
  supported: true,
  enabled: true,
  permission: 'granted',
  scanNeedsLocation: false,
};
const classicPrinter = {
  id: 'AA:01',
  name: 'RPP02N',
  channel: null,
  transport: 'classic',
} as const;
const blePrinter = { id: 'BB:02', name: 'BLE58', channel: null, transport: 'ble' } as const;
const bytesOf = (text: string) => [...atob(text)].map((c) => c.charCodeAt(0));
const uuid = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

function fakeClassic(state: Partial<BluetoothState> = {}) {
  const received: number[] = [];
  let drop: (event: { address: string }) => void = () => {};
  const plugin = {
    getState: vi.fn(() => Promise.resolve({ ...READY, ...state })),
    addListener: vi.fn((_: string, listener: typeof drop) => {
      drop = listener;
      return Promise.resolve({ remove: () => Promise.resolve() });
    }),
    connect: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(() => Promise.resolve()),
    write: vi.fn(({ data }: { data: string }) => {
      received.push(...bytesOf(data));
      return Promise.resolve();
    }),
    listPaired: vi.fn(() =>
      Promise.resolve({
        devices: [
          { address: '1', name: 'Headset', isPrinter: false },
          { address: '2', name: 'Printer', isPrinter: true },
        ],
      }),
    ),
  };
  return {
    plugin: plugin as unknown as BluetoothClassicPlugin,
    calls: plugin,
    received,
    drop: (address: string) => drop({ address }),
  };
}

function fakeBle(mtu = 100) {
  const received: number[] = [];
  const chunks: number[] = [];
  const service = (id: string, characteristic: string, writeWithoutResponse: boolean) => ({
    uuid: uuid(id),
    characteristics: [
      { uuid: uuid(characteristic), properties: { write: true, writeWithoutResponse } },
    ],
  });
  const send = vi.fn((_d: string, _s: string, _c: string, value: DataView) => {
    const part = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    received.push(...part);
    chunks.push(part.length);
    return Promise.resolve();
  });
  const client = {
    initialize: vi.fn(() => Promise.resolve()),
    connect: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(() => Promise.resolve()),
    getMtu: vi.fn(() => Promise.resolve(mtu)),
    getServices: vi.fn(() =>
      Promise.resolve([service('1800', '2a00', true), service('18f0', '2af1', false)]),
    ),
    write: send,
    writeWithoutResponse: send,
    isLocationEnabled: vi.fn(() => Promise.resolve(false)),
    requestLEScan: vi.fn(() => Promise.resolve()),
    stopLEScan: vi.fn(() => Promise.resolve()),
  };
  type Ble = NonNullable<ConstructorParameters<typeof NativeBluetoothAdapter>[2]>;
  return { client: client as unknown as Ble, calls: client, received, chunks };
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));

describe('Bluetooth Classic', () => {
  it('mengirim byte apa adanya, termasuk di atas 127', async () => {
    const { plugin, calls, received } = fakeClassic();
    const adapter = new NativeBluetoothAdapter(undefined, plugin, fakeBle().client);
    adapter.pick(classicPrinter);
    await adapter.connect();
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    await adapter.write(all);
    expect(calls.connect).toHaveBeenCalledWith({ address: 'AA:01' });
    expect(received).toEqual([...all]);
    expect(adapter.current).toEqual(classicPrinter);
  });

  it('melaporkan putus sekali, dan tidak untuk printer lain atau pemutusan sendiri', async () => {
    const { plugin, drop } = fakeClassic();
    const onDisconnect = vi.fn();
    const adapter = new NativeBluetoothAdapter(onDisconnect, plugin, fakeBle().client);
    adapter.config.saved = classicPrinter;
    await adapter.connect();
    drop('ZZ:99');
    expect(adapter.isConnected()).toBe(true);
    drop('AA:01');
    drop('AA:01');
    expect(adapter.isConnected()).toBe(false);
    expect(onDisconnect).toHaveBeenCalledOnce();

    await adapter.connect();
    await adapter.disconnect();
    drop('AA:01');
    expect(onDisconnect).toHaveBeenCalledOnce();
  });

  it('gagal mengirim dianggap putus', async () => {
    const { plugin, calls } = fakeClassic();
    const onDisconnect = vi.fn();
    const adapter = new NativeBluetoothAdapter(onDisconnect, plugin, fakeBle().client);
    adapter.pick(classicPrinter);
    await adapter.connect();
    calls.write.mockRejectedValueOnce({ code: 'UNREACHABLE' });
    await expect(adapter.write(Uint8Array.of(1))).rejects.toMatchObject({ code: 'unreachable' });
    expect(adapter.isConnected()).toBe(false);
    expect(onDisconnect).toHaveBeenCalledOnce();
  });

  it('memutus saat masih menyambung membatalkan sambungan itu', async () => {
    const { plugin, calls } = fakeClassic();
    let finish = () => {};
    calls.connect.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    const adapter = new NativeBluetoothAdapter(undefined, plugin, fakeBle().client);
    adapter.pick(classicPrinter);
    const connecting = adapter.connect();
    await vi.waitFor(() => expect(calls.connect).toHaveBeenCalled());
    await adapter.disconnect();
    finish();
    await expect(connecting).rejects.toMatchObject({ code: 'unreachable' });
    expect(adapter.isConnected()).toBe(false);
  });

  it('tidak menyentuh printer sebelum izin ada dan Bluetooth menyala', async () => {
    for (const state of [{ permission: 'prompt' as const }, { enabled: false }]) {
      const { plugin, calls } = fakeClassic(state);
      const adapter = new NativeBluetoothAdapter(undefined, plugin, fakeBle().client);
      adapter.pick(classicPrinter);
      await expect(adapter.connect()).rejects.toMatchObject({ code: 'not_ready' });
      expect(calls.connect).not.toHaveBeenCalled();
    }
  });

  it('printer pilihan browser harus dipilih ulang', async () => {
    const adapter = new NativeBluetoothAdapter(undefined, fakeClassic().plugin, fakeBle().client);
    adapter.config.saved = { id: 'acak==', name: 'X', channel: null };
    expect(await adapter.restore()).toBe(false);
    await expect(adapter.connect()).rejects.toMatchObject({ code: 'needs_choice' });
  });

  it('perangkat yang mengaku printer tampil lebih dulu', async () => {
    const devices = await listPaired(fakeClassic().plugin);
    expect(devices.map((d) => d.name)).toEqual(['Printer', 'Headset']);
  });
});

describe('BLE di APK', () => {
  it('menulis ke jalur cetak, bukan ke nama perangkat, dan tidak melebihi MTU', async () => {
    const { client, calls, received, chunks } = fakeBle(60);
    const adapter = new NativeBluetoothAdapter(undefined, fakeClassic().plugin, client);
    adapter.pick(blePrinter);
    await adapter.connect();
    const data = Uint8Array.from({ length: 150 }, (_, i) => i);
    await adapter.write(data);
    expect(received).toEqual([...data]);
    expect(Math.max(...chunks)).toBe(57);
    expect(calls.write.mock.calls[0]?.slice(0, 3)).toEqual(['BB:02', uuid('18f0'), uuid('2af1')]);
    expect(adapter.current?.channel?.characteristicUuid).toBe(uuid('2af1'));
  });

  it('Android lama: meminta Lokasi dinyalakan sebelum mencari', async () => {
    const { client, calls } = fakeBle();
    await expect(scanBle(true, () => {}, client)).rejects.toMatchObject({ code: 'not_ready' });
    expect(calls.requestLEScan).not.toHaveBeenCalled();
    await scanBle(false, () => {}, client);
    expect(calls.requestLEScan).toHaveBeenCalledOnce();
  });
});
