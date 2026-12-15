import type { HorrorClientMessage, HorrorServerEvent } from './types';

type HorrorJoinMessage = Extract<HorrorClientMessage, { type: 'horror:join' }>;

export class HorrorMultiplayerClient {
  private ws: WebSocket | null = null;
  private onEvent: (ev: HorrorServerEvent) => void;
  private onStatusChange: (connected: boolean) => void;
  private pendingMessages: HorrorClientMessage[] = [];
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private lastJoinPayload: HorrorJoinMessage | null = null;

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

  connectLobbyDirectory() {
    this.manualClose = false;
    this.openSocket();
  }

  connectAndJoin(joinPayload: HorrorJoinMessage) {
    this.manualClose = false;
    this.lastJoinPayload = joinPayload;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send(joinPayload);
      return;
    }

    this.pendingMessages = [joinPayload];
    this.openSocket();
  }

  private openSocket() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && !this.lastJoinPayload) {
        this.send({ type: 'rooms:list' });
      }
      return;
    }

    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.onStatusChange(true);
      if (this.pendingMessages.length > 0) {
        const queued = [...this.pendingMessages];
        this.pendingMessages = [];
        for (const msg of queued) {
          this.send(msg);
        }
      } else if (this.lastJoinPayload) {
        this.send(this.lastJoinPayload);
      } else {
        this.send({ type: 'rooms:list' });
      }
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as HorrorServerEvent;
        if (parsed.type === 'horror:room_state' && this.lastJoinPayload) {
          this.lastJoinPayload = {
            ...this.lastJoinPayload,
            create: false,
            quickMatch: false,
            roomCode: parsed.roomCode,
          };
        }
        this.onEvent(parsed);
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      this.onStatusChange(false);
      this.ws = null;
      if (!this.manualClose && this.reconnectAttempts < 6) {
        const delay = Math.min(4000, 600 * Math.pow(1.5, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => {
          this.openSocket();
        }, delay);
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
    this.lastJoinPayload = null;
    this.pendingMessages = [];
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStatusChange(false);
  }
}
