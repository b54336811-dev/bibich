import { auth } from '../firebase/config';
import { CloudHorrorRoomSession } from '../firebase/cloudRooms';
import type { HorrorClientMessage, HorrorServerEvent } from './types';

type HorrorJoinMessage = Extract<HorrorClientMessage, { type: 'horror:join' }>;

export class HorrorMultiplayerClient {
  private ws: WebSocket | null = null;
  private onEvent: (ev: HorrorServerEvent) => void;
  private onStatusChange: (connected: boolean) => void;
  private pendingMessages: HorrorClientMessage[] = [];
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private wsWatchdogTimer: number | null = null;
  private reconnectAttempts = 0;
  private lastJoinPayload: HorrorJoinMessage | null = null;

  // HTTPS Long-Poll & Firestore Cloud Fallback state
  private transport: 'none' | 'cloud' | 'ws' | 'http' = 'none';
  private cloudSession: CloudHorrorRoomSession | null = null;
  private httpClientId: string | null = null;
  private httpConnecting = false;
  private pollAbort: AbortController | null = null;
  private lastHttpMoveAt = 0;
  private pendingHttpMove: HorrorClientMessage | null = null;
  private httpMoveFlushTimer: number | null = null;
  private lastHttpMonsterAt = 0;
  private pendingHttpMonster: HorrorClientMessage | null = null;
  private httpMonsterFlushTimer: number | null = null;
  private unloadHandler: (() => void) | null = null;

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
    if (auth.currentUser?.emailVerified) {
      this.transport = 'cloud';
      if (!this.cloudSession) {
        this.cloudSession = new CloudHorrorRoomSession(this.onEvent, this.onStatusChange);
      }
      this.cloudSession.watchDirectory();
      return;
    }
    this.ensureConnected();
  }

  connectAndJoin(joinPayload: HorrorJoinMessage) {
    this.manualClose = false;
    this.lastJoinPayload = joinPayload;

    if (auth.currentUser?.emailVerified) {
      this.transport = 'cloud';
      if (!this.cloudSession) {
        this.cloudSession = new CloudHorrorRoomSession(this.onEvent, this.onStatusChange);
      }
      void this.cloudSession.join(joinPayload);
      return;
    }

    if (this.transport === 'http' && this.httpClientId) {
      this.send(joinPayload);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send(joinPayload);
      return;
    }

    this.pendingMessages = [joinPayload];
    this.ensureConnected();
  }

  private ensureConnected() {
    if (this.transport === 'http' && this.httpClientId) {
      if (!this.lastJoinPayload) {
        this.send({ type: 'rooms:list' });
      }
      return;
    }
    if (this.httpConnecting) return;
    this.openSocket();
  }

  private openSocket() {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      if (this.ws.readyState === WebSocket.OPEN && !this.lastJoinPayload) {
        this.send({ type: 'rooms:list' });
      }
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.getWsUrl());
    } catch {
      void this.activateHttpFallback();
      return;
    }

    this.ws = ws;
    this.transport = 'ws';
    let openedOnce = false;

    if (this.wsWatchdogTimer !== null) {
      window.clearTimeout(this.wsWatchdogTimer);
    }
    this.wsWatchdogTimer = window.setTimeout(() => {
      if (!this.manualClose && ws.readyState !== WebSocket.OPEN) {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        this.ws = null;
        void this.activateHttpFallback();
      }
    }, 2200);

    ws.onopen = () => {
      openedOnce = true;
      if (this.wsWatchdogTimer !== null) {
        window.clearTimeout(this.wsWatchdogTimer);
        this.wsWatchdogTimer = null;
      }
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
        this.dispatchServerEvent(parsed);
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      if (this.wsWatchdogTimer !== null) {
        window.clearTimeout(this.wsWatchdogTimer);
        this.wsWatchdogTimer = null;
      }
      if (this.ws === ws) {
        this.ws = null;
      }
      if (this.manualClose || this.transport === 'http') return;

      this.onStatusChange(false);

      if (!openedOnce || this.reconnectAttempts >= 1) {
        void this.activateHttpFallback();
        return;
      }

      const delay = Math.min(2500, 600 * Math.pow(1.5, this.reconnectAttempts));
      this.reconnectAttempts += 1;
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.manualClose) {
          this.openSocket();
        }
      }, delay);
    };
  }

  private async activateHttpFallback() {
    if (this.manualClose || this.httpConnecting) return;
    if (this.transport === 'http' && this.httpClientId) return;

    this.httpConnecting = true;
    try {
      const res = await fetch('/api/mp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw new Error('HTTP connect failed');
      const data = (await res.json()) as {
        ok: boolean;
        clientId?: string;
        rooms?: HorrorServerEvent;
      };
      if (!data.ok || !data.clientId || this.manualClose) {
        throw new Error('Invalid session');
      }

      this.transport = 'http';
      this.httpClientId = data.clientId;
      this.onStatusChange(true);
      this.attachUnloadBeacon();

      if (data.rooms) {
        this.dispatchServerEvent(data.rooms);
      }

      if (this.pendingMessages.length > 0) {
        const queued = [...this.pendingMessages];
        this.pendingMessages = [];
        for (const m of queued) {
          await this.postHttpMessage(m);
        }
      } else if (this.lastJoinPayload) {
        await this.postHttpMessage(this.lastJoinPayload);
      }

      void this.runHttpPollLoop();
    } catch {
      this.transport = 'none';
      this.onStatusChange(false);
      this.onEvent({
        type: 'error',
        message: 'تعذر الاتصال بسيرفر الرعب الآن — تأكد من الإنترنت ثم اضغط تحديث.',
      });
    } finally {
      this.httpConnecting = false;
    }
  }

  private attachUnloadBeacon() {
    if (this.unloadHandler) return;
    this.unloadHandler = () => {
      if (this.httpClientId && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify({ clientId: this.httpClientId })], {
          type: 'application/json',
        });
        navigator.sendBeacon('/api/mp/disconnect', blob);
      }
    };
    window.addEventListener('pagehide', this.unloadHandler);
  }

  private async postHttpMessage(msg: HorrorClientMessage) {
    if (!this.httpClientId || this.manualClose) return;
    try {
      const res = await fetch('/api/mp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: this.httpClientId, message: msg }),
      });
      if (res.status === 404) {
        this.httpClientId = null;
        this.transport = 'none';
        this.onStatusChange(false);
        void this.activateHttpFallback();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; events?: HorrorServerEvent[] };
      if (Array.isArray(data.events)) {
        for (const ev of data.events) {
          this.dispatchServerEvent(ev);
        }
      }
    } catch {
      // Transient HTTP send failure
    }
  }

  private async runHttpPollLoop() {
    while (!this.manualClose && this.transport === 'http' && this.httpClientId) {
      const controller = new AbortController();
      this.pollAbort = controller;
      try {
        const res = await fetch(
          `/api/mp/poll?clientId=${encodeURIComponent(this.httpClientId)}`,
          { signal: controller.signal }
        );
        if (res.status === 404) {
          this.httpClientId = null;
          this.transport = 'none';
          this.onStatusChange(false);
          if (!this.manualClose) {
            void this.activateHttpFallback();
          }
          break;
        }
        if (res.ok) {
          const data = (await res.json()) as { ok: boolean; events?: HorrorServerEvent[] };
          if (Array.isArray(data.events)) {
            for (const ev of data.events) {
              this.dispatchServerEvent(ev);
            }
          }
        }
      } catch {
        if (this.manualClose) break;
        await new Promise((r) => window.setTimeout(r, 700));
      } finally {
        this.pollAbort = null;
      }
    }
  }

  private dispatchServerEvent(parsed: HorrorServerEvent) {
    if (parsed.type === 'horror:room_state' && this.lastJoinPayload) {
      this.lastJoinPayload = {
        ...this.lastJoinPayload,
        create: false,
        quickMatch: false,
        roomCode: parsed.roomCode,
      };
    }
    this.onEvent(parsed);
  }

  send(msg: HorrorClientMessage) {
    if (this.transport === 'cloud' && this.cloudSession) {
      this.cloudSession.send(msg);
      return;
    }
    if (this.transport === 'http' && this.httpClientId) {
      if (msg.type === 'horror:move') {
        const now = performance.now();
        if (now - this.lastHttpMoveAt < 85) {
          this.pendingHttpMove = msg;
          if (this.httpMoveFlushTimer === null) {
            this.httpMoveFlushTimer = window.setTimeout(() => {
              this.httpMoveFlushTimer = null;
              if (this.pendingHttpMove) {
                const next = this.pendingHttpMove;
                this.pendingHttpMove = null;
                this.lastHttpMoveAt = performance.now();
                void this.postHttpMessage(next);
              }
            }, 85);
          }
          return;
        }
        this.lastHttpMoveAt = now;
        this.pendingHttpMove = null;
      } else if (msg.type === 'horror:monster_sync') {
        const now = performance.now();
        if (now - this.lastHttpMonsterAt < 95) {
          this.pendingHttpMonster = msg;
          if (this.httpMonsterFlushTimer === null) {
            this.httpMonsterFlushTimer = window.setTimeout(() => {
              this.httpMonsterFlushTimer = null;
              if (this.pendingHttpMonster) {
                const next = this.pendingHttpMonster;
                this.pendingHttpMonster = null;
                this.lastHttpMonsterAt = performance.now();
                void this.postHttpMessage(next);
              }
            }, 95);
          }
          return;
        }
        this.lastHttpMonsterAt = now;
        this.pendingHttpMonster = null;
      }

      void this.postHttpMessage(msg);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      if (msg.type !== 'horror:move' && msg.type !== 'horror:monster_sync') {
        this.pendingMessages.push(msg);
      }
    } else if (!this.manualClose) {
      if (msg.type !== 'horror:move' && msg.type !== 'horror:monster_sync') {
        this.pendingMessages.push(msg);
      }
      this.ensureConnected();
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
    if (this.wsWatchdogTimer !== null) {
      window.clearTimeout(this.wsWatchdogTimer);
      this.wsWatchdogTimer = null;
    }
    if (this.httpMoveFlushTimer !== null) {
      window.clearTimeout(this.httpMoveFlushTimer);
      this.httpMoveFlushTimer = null;
    }
    if (this.httpMonsterFlushTimer !== null) {
      window.clearTimeout(this.httpMonsterFlushTimer);
      this.httpMonsterFlushTimer = null;
    }
    if (this.pollAbort) {
      this.pollAbort.abort();
      this.pollAbort = null;
    }
    if (this.unloadHandler) {
      window.removeEventListener('pagehide', this.unloadHandler);
      this.unloadHandler = null;
    }
    if (this.httpClientId) {
      const cid = this.httpClientId;
      this.httpClientId = null;
      void fetch('/api/mp/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: cid }),
      }).catch(() => {});
    }
    if (this.cloudSession) {
      this.cloudSession.disconnect();
      this.cloudSession = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.transport = 'none';
    this.onStatusChange(false);
  }
}
