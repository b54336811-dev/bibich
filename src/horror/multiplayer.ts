import type { HorrorClientMessage, HorrorServerEvent } from './types';

export class HorrorMultiplayerClient {
  private ws: WebSocket | null = null;
  private onEvent: (ev: HorrorServerEvent) => void;
  private onStatusChange: (connected: boolean) => void;
  private pendingMessages: HorrorClientMessage[] = [];
  private manualClose = false;

  constructor(
    onEvent: (ev: HorrorServerEvent) => void,
    onStatusChange: (connected: boolean) => void
  ) {
    this.onEvent = onEvent;
    this.onStatusChange = onStatusChange;
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/game`;
  }

  connectAndJoin(joinPayload: Extract<HorrorClientMessage, { type: 'horror:join' }>) {
    this.manualClose = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send(joinPayload);
      return;
    }

    this.pendingMessages = [joinPayload];
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }

    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.onStatusChange(true);
      const queued = [...this.pendingMessages];
      this.pendingMessages = [];
      for (const msg of queued) {
        this.send(msg);
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as HorrorServerEvent;
        this.onEvent(parsed);
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      this.onStatusChange(false);
      this.ws = null;
      if (!this.manualClose) {
        this.onEvent({
          type: 'error',
          message: 'انقطع الاتصال بغرفة الرعب، أعد الانضمام بالرمز.',
        });
      }
    };
  }

  send(msg: HorrorClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.pendingMessages.push(msg);
    }
  }

  disconnect() {
    this.manualClose = true;
    this.pendingMessages = [];
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStatusChange(false);
  }
}
