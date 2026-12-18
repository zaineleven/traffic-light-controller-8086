/**
 * Web Serial Reader for the 8086 Assembly Controller (via DOSBox-X + com0com)
 *
 * Reads single ASCII characters at 9600 baud 8N1 using TextDecoderStream.
 * Never throws unhandled errors; all failures are reported via callbacks.
 */

export interface SerialPortLike {
  open(options: SerialOptions): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  addEventListener?(type: string, listener: EventListener): void;
  removeEventListener?(type: string, listener: EventListener): void;
}

export interface SerialOptions {
  baudRate: number;
  dataBits?: 7 | 8;
  parity?: 'none' | 'even' | 'odd';
  stopBits?: 1 | 2;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export interface AssemblyLinkCallbacks {
  onByte: (char: string) => void;
  onLog: (message: string) => void;
  onDisconnect: (reason?: string) => void;
}

export class AssemblyLink {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private pipeDone: Promise<void> | null = null;
  private closing = false;
  private disconnectListener: EventListener | null = null;

  async connect(callbacks: AssemblyLinkCallbacks): Promise<boolean> {
    if (!isWebSerialSupported()) {
      callbacks.onLog('Web Serial API not available (use Chrome or Edge).');
      return false;
    }

    try {
      const serial = (navigator as unknown as { serial: { requestPort(): Promise<SerialPortLike> } }).serial;
      const port = await serial.requestPort();
      await port.open({
        baudRate: 9600,
        dataBits: 8,
        parity: 'none',
        stopBits: 1,
      });

      this.port = port;
      this.closing = false;

      this.disconnectListener = () => {
        if (!this.closing) {
          callbacks.onLog('Assembly port disconnected.');
          void this.disconnect();
          callbacks.onDisconnect('Port disconnected');
        }
      };
      port.addEventListener?.('disconnect', this.disconnectListener);

      callbacks.onLog('Assembly COM port opened at 9600 baud (8N1).');
      void this.readLoop(port, callbacks);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('no port selected') || msg.toLowerCase().includes('aborted')) {
        callbacks.onLog('Assembly port selection cancelled.');
      } else {
        callbacks.onLog(`Assembly link error: ${msg}`);
      }
      return false;
    }
  }

  private async readLoop(port: SerialPortLike, callbacks: AssemblyLinkCallbacks): Promise<void> {
    if (!port.readable) {
      callbacks.onLog('Assembly port has no readable stream.');
      callbacks.onDisconnect('No readable stream');
      return;
    }

    try {
      const decoder = new TextDecoderStream();
      this.pipeDone = port.readable
        .pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>)
        .catch(() => {
          // Expected when cancelling reader on disconnect
        });
      const reader = decoder.readable.getReader();
      this.reader = reader;

      while (!this.closing) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;

        for (const ch of value) {
          const trimmed = ch.trim();
          if (trimmed.length > 0) {
            callbacks.onByte(trimmed.toUpperCase());
          }
        }
      }
    } catch (err) {
      if (!this.closing) {
        const msg = err instanceof Error ? err.message : String(err);
        callbacks.onLog(`Assembly read error: ${msg}`);
      }
    } finally {
      if (!this.closing) {
        await this.disconnect();
        callbacks.onDisconnect('Stream ended');
      }
    }
  }

  async disconnect(): Promise<void> {
    this.closing = true;
    try {
      if (this.reader) {
        await this.reader.cancel().catch(() => {});
        this.reader.releaseLock();
        this.reader = null;
      }
      if (this.pipeDone) {
        await this.pipeDone.catch(() => {});
        this.pipeDone = null;
      }
      if (this.port) {
        if (this.disconnectListener) {
          this.port.removeEventListener?.('disconnect', this.disconnectListener);
          this.disconnectListener = null;
        }
        await this.port.close().catch(() => {});
        this.port = null;
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
