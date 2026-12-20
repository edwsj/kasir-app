/** Printer BLE tiruan untuk tes: cukup meniru bagian Web Bluetooth yang dipakai adapter. */
export interface FakeCharacteristic {
  service: string;
  uuid: string;
  write?: boolean;
  writeWithoutResponse?: boolean;
}

export class FakePrinter extends EventTarget {
  bytes: number[] = [];
  chunks: number[] = [];
  /** Potongan lebih besar dari ini ditolak, seperti printer dengan MTU kecil. */
  maxChunk = 512;
  /** false = mati atau di luar jangkauan. */
  reachable = true;
  /** Putus setelah menerima sekian potongan. */
  dropAfter = Infinity;
  readonly gatt: BluetoothRemoteGATTServer;

  constructor(
    readonly id: string,
    readonly name: string,
    private readonly characteristics: FakeCharacteristic[],
  ) {
    super();
    const server = {
      connected: false,
      connect: () => {
        if (!this.reachable) return Promise.reject(new DOMException('jauh', 'NetworkError'));
        server.connected = true;
        return Promise.resolve(server);
      },
      disconnect: () => this.drop(),
      getPrimaryServices: () => {
        const uuids = [...new Set(this.characteristics.map((c) => c.service))];
        if (uuids.length === 0) return Promise.reject(new DOMException('', 'NotFoundError'));
        return Promise.resolve(uuids.map((uuid) => this.service(uuid)));
      },
    };
    this.gatt = server as unknown as BluetoothRemoteGATTServer;
  }

  drop() {
    if (!this.gatt.connected) return;
    (this.gatt as { connected: boolean }).connected = false;
    this.dispatchEvent(new Event('gattserverdisconnected'));
  }

  private service(uuid: string) {
    const service = {
      uuid,
      getCharacteristics: () =>
        Promise.resolve(
          this.characteristics
            .filter((c) => c.service === uuid)
            .map((c) => ({
              uuid: c.uuid,
              service,
              properties: { write: !!c.write, writeWithoutResponse: !!c.writeWithoutResponse },
              writeValueWithResponse: this.receive,
              writeValueWithoutResponse: this.receive,
            })),
        ),
    };
    return service;
  }

  private receive = (chunk: Uint8Array) => {
    if (this.chunks.length >= this.dropAfter) this.drop();
    if (!this.gatt.connected) return Promise.reject(new DOMException('', 'NetworkError'));
    if (chunk.length > this.maxChunk) return Promise.reject(new DOMException('', 'NotSupported'));
    this.chunks.push(chunk.length);
    this.bytes.push(...chunk);
    return Promise.resolve();
  };
}
