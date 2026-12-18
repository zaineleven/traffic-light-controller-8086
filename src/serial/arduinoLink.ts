/**
 * Web Serial Writer for the Arduino Uno
 *
 * Forwards every phase digit ('0'..'6') and mode char ('E', 'F', 'A', 'M')
 * at 9600 baud 8N1 in both Demo and Live modes.
 */

import { type SerialPortLike, isWebSerialSupported } from './assemblyLink';

export interface ArduinoLinkCallbacks {
  onLog: (message: string) => void;
  onDisconnect: (reason?: string) => void;
}

export class ArduinoLink {
  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private encoder = new TextEncoder();
  private closing = false;
  private disconnectListener: EventListener | null = null;

  get isConnected(): boolean {
    return this.port !== null && this.writer !== null;
  }

  async connect(callbacks: ArduinoLinkCallbacks): Promise<boolean> {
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

      if (!port.writable) {
        callbacks.onLog('Arduino port has no writable stream.');
        await port.close().catch(() => {});
        return false;
      }

      this.port = port;
      this.writer = port.writable.getWriter();
      this.closing = false;

      this.disconnectListener = () => {
        if (!this.closing) {
          callbacks.onLog('Arduino USB serial disconnected.');
          void this.disconnect();
          callbacks.onDisconnect('Port disconnected');
        }
      };
      port.addEventListener?.('disconnect', this.disconnectListener);

      callbacks.onLog('Arduino connected at 9600 baud (8N1).');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('no port selected') || msg.toLowerCase().includes('aborted')) {
        callbacks.onLog('Arduino port selection cancelled.');
      } else {
        callbacks.onLog(`Arduino link error: ${msg}`);
      }
      return false;
    }
  }

  async sendByte(ch: string, onLog?: (msg: string) => void): Promise<boolean> {
    if (!this.writer) return false;
    try {
      await this.writer.write(this.encoder.encode(ch));
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onLog?.(`Arduino write error: ${msg}`);
      return false;
    }
  }

  async disconnect(): Promise<void> {
    this.closing = true;
    try {
      if (this.writer) {
        await this.writer.close().catch(() => {});
        this.writer.releaseLock();
        this.writer = null;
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
