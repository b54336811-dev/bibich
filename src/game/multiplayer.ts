import { auth } from '../firebase/config';
import { CloudBunnyRoomSession } from '../firebase/cloudRooms';
import type { OutfitId, WorldId } from './types';

export interface OnlinePlayer {
  id: string;
  name: string;
  outfit: OutfitId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  walkPhase: number;
  carrots: number;
  gold: number;
  finished: boolean;
  finishRank: number | null;
}

export interface PublicBunnyRoom {
  code: string;
  serverName?: string;
  persistent?: boolean;
  hostName: string;
  worldId: WorldId;
  levelNumber: number;
  status: 'LOBBY' | 'RACING';
  playerCount: number;
  maxPlayers: number;
}

export interface RoomSnapshot {
  selfId: string;
  roomCode: string;
  serverName?: string;
  persistent?: boolean;
  hostId: string;
  worldId: WorldId;
  levelNumber: number;
  status: 'LOBBY' | 'RACING';
  isPublic?: boolean;
  collectedIds: string[];
  players: OnlinePlayer[];
}

export interface ChatMessage {
  id: string;
  playerId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export type ServerEvent =
  | { type: 'rooms:listed'; bunnyRooms: PublicBunnyRoom[]; horrorRooms: unknown[] }
  | ({ type: 'room:state' } & RoomSnapshot)
  | {
      type: 'room:started';
      worldId: WorldId;
      levelNumber: number;
      players: OnlinePlayer[];
    }
  | { type: 'player:joined'; player: OnlinePlayer }
  | { type: 'player:left'; playerId: string; hostId: string }
  | {
      type: 'player:moved';
      playerId: string;
      x: number;
      y: number;
      vx: number;
      vy: number;
      facing: 1 | -1;
      onGround: boolean;
      walkPhase: number;
    }
  | { type: 'player:outfit_changed'; playerId: string; outfit: OutfitId }
  | {
      type: 'item:collected';
      itemId: string;
      itemType: 'carrot' | 'gold';
      playerId: string;
      carrots: number;
      gold: number;
    }
  | { type: 'player:finished'; playerId: string; rank: number }
  | { type: 'player:emoted'; playerId: string; emote: string }
  | ({ type: 'chat:message' } & ChatMessage)
  | { type: 'voice:speaking_changed'; playerId: string; speaking: boolean }
  | {
      type: 'rtc:signal';
      fromId: string;
      signalType: 'offer' | 'answer' | 'ice';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }
  | { type: 'error'; message: string };

export interface BunnyJoinPayload {
  roomCode?: string;
  create?: boolean;
  quickMatch?: boolean;
  isPublic?: boolean;
  worldId?: WorldId;
  levelNumber?: number;
  name: string;
  outfit: OutfitId;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private wsWatchdogTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionallyClosed = false;
  private lastJoinPayload: BunnyJoinPayload | null = null;

  // HTTPS Long-Poll & Firestore Cloud Fallback state
  private transport: 'none' | 'cloud' | 'ws' | 'http' = 'none';
  private cloudSession: CloudBunnyRoomSession | null = null;
  private httpClientId: string | null = null;
  private httpConnecting = false;
  private pollAbort: AbortController | null = null;
  private lastHttpMoveSentAt = 0;
  private pendingHttpMove: Record<string, unknown> | null = null;
  private httpMoveFlushTimer: number | null = null;
  private unloadHandler: (() => void) | null = null;

  private onEvent: (ev: ServerEvent) => void;
  private onConnectionChange: (connected: boolean) => void;

  constructor(
    onEvent: (ev: ServerEvent) => void,
    onConnectionChange: (connected: boolean) => void
  ) {
    this.onEvent = onEvent;
    this.onConnectionChange = onConnectionChange;
  }

  connectLobbyDirectory() {
    this.intentionallyClosed = false;
    if (auth.currentUser?.emailVerified) {
      this.transport = 'cloud';
      if (!this.cloudSession) {
        this.cloudSession = new CloudBunnyRoomSession(this.onEvent, this.onConnectionChange);
      }
      this.cloudSession.watchDirectory();
      return;
    }
    this.ensureConnected();
  }

  connectAndJoin(payload: BunnyJoinPayload) {
    this.intentionallyClosed = false;
    this.lastJoinPayload = payload;
    if (auth.currentUser?.emailVerified) {
      this.transport = 'cloud';
      if (!this.cloudSession) {
        this.cloudSession = new CloudBunnyRoomSession(this.onEvent, this.onConnectionChange);
      }
      void this.cloudSession.join(payload);
      return;
    }
    this.ensureConnected();
  }

  private ensureConnected() {
    if (this.transport === 'http' && this.httpClientId) {
      if (this.lastJoinPayload) {
        this.send({ type: 'room:join', ...this.lastJoinPayload });
      } else {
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
      if (this.ws.readyState === WebSocket.OPEN) {
        if (this.lastJoinPayload) {
          this.send({ type: 'room:join', ...this.lastJoinPayload });
        } else {
          this.send({ type: 'rooms:list' });
        }
      }
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/game`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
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
    // If WebSocket handshake stalls behind a proxy, switch automatically to HTTPS transport
    this.wsWatchdogTimer = window.setTimeout(() => {
      if (!this.intentionallyClosed && ws.readyState !== WebSocket.OPEN) {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        this.ws = null;
        void this.activateHttpFallback();
      }
    }, 2200);

    ws.addEventListener('open', () => {
      openedOnce = true;
      if (this.wsWatchdogTimer !== null) {
        window.clearTimeout(this.wsWatchdogTimer);
        this.wsWatchdogTimer = null;
      }
      this.reconnectAttempts = 0;
      this.onConnectionChange(true);
      if (this.lastJoinPayload) {
        this.send({ type: 'room:join', ...this.lastJoinPayload });
        if (this.lastJoinPayload.create || this.lastJoinPayload.quickMatch) {
          this.lastJoinPayload = { ...this.lastJoinPayload, create: false, quickMatch: false };
        }
      } else {
        this.send({ type: 'rooms:list' });
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ServerEvent;
        this.dispatchServerEvent(parsed);
      } catch {
        // Ignore malformed server payload.
      }
    });

    ws.addEventListener('close', () => {
      if (this.wsWatchdogTimer !== null) {
        window.clearTimeout(this.wsWatchdogTimer);
        this.wsWatchdogTimer = null;
      }
      if (this.ws === ws) {
        this.ws = null;
      }
      if (this.intentionallyClosed || this.transport === 'http') return;

      this.onConnectionChange(false);

      // Immediately fall back to HTTPS if WebSocket never opened or dropped repeatedly
      if (!openedOnce || this.reconnectAttempts >= 1) {
        void this.activateHttpFallback();
        return;
      }

      const delay = Math.min(2500, 600 * Math.pow(1.5, this.reconnectAttempts));
      this.reconnectAttempts += 1;
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.intentionallyClosed) {
          this.openSocket();
        }
      }, delay);
    });
  }

  private async activateHttpFallback() {
    if (this.intentionallyClosed || this.httpConnecting) return;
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
        rooms?: ServerEvent;
      };
      if (!data.ok || !data.clientId || this.intentionallyClosed) {
        throw new Error('Invalid session');
      }

      this.transport = 'http';
      this.httpClientId = data.clientId;
      this.onConnectionChange(true);

      this.attachUnloadBeacon();

      if (data.rooms) {
        this.dispatchServerEvent(data.rooms);
      }

      if (this.lastJoinPayload) {
        const joinCopy = { ...this.lastJoinPayload };
        if (this.lastJoinPayload.create || this.lastJoinPayload.quickMatch) {
          this.lastJoinPayload = { ...this.lastJoinPayload, create: false, quickMatch: false };
        }
        await this.postHttpMessage({ type: 'room:join', ...joinCopy });
      }

      void this.runHttpPollLoop();
    } catch {
      this.transport = 'none';
      this.onConnectionChange(false);
      this.onEvent({
        type: 'error',
        message: 'تعذر الاتصال بالسيرفر الآن — تحقق من الإنترنت ثم اضغط تحديث.',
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

  private async postHttpMessage(payload: Record<string, unknown>) {
    if (!this.httpClientId || this.intentionallyClosed) return;
    try {
      const res = await fetch('/api/mp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: this.httpClientId, message: payload }),
      });
      if (res.status === 404) {
        this.httpClientId = null;
        this.transport = 'none';
        this.onConnectionChange(false);
        void this.activateHttpFallback();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; events?: ServerEvent[] };
      if (Array.isArray(data.events)) {
        for (const ev of data.events) {
          this.dispatchServerEvent(ev);
        }
      }
    } catch {
      // Transient HTTP send error
    }
  }

  private async runHttpPollLoop() {
    while (!this.intentionallyClosed && this.transport === 'http' && this.httpClientId) {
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
          this.onConnectionChange(false);
          if (!this.intentionallyClosed) {
            void this.activateHttpFallback();
          }
          break;
        }
        if (res.ok) {
          const data = (await res.json()) as { ok: boolean; events?: ServerEvent[] };
          if (Array.isArray(data.events)) {
            for (const ev of data.events) {
              this.dispatchServerEvent(ev);
            }
          }
        }
      } catch {
        if (this.intentionallyClosed) break;
        await new Promise((r) => window.setTimeout(r, 700));
      } finally {
        this.pollAbort = null;
      }
    }
  }

  private dispatchServerEvent(parsed: ServerEvent) {
    if (parsed.type === 'room:state' && this.lastJoinPayload) {
      this.lastJoinPayload = {
        ...this.lastJoinPayload,
        create: false,
        quickMatch: false,
        roomCode: parsed.roomCode,
      };
    }
    this.onEvent(parsed);
  }

  send(payload: Record<string, unknown>) {
    if (this.transport === 'cloud' && this.cloudSession) {
      this.cloudSession.send(payload);
      return;
    }
    if (this.transport === 'http' && this.httpClientId) {
      if (payload.type === 'player:move') {
        const now = performance.now();
        if (now - this.lastHttpMoveSentAt < 85) {
          this.pendingHttpMove = payload;
          if (this.httpMoveFlushTimer === null) {
            this.httpMoveFlushTimer = window.setTimeout(() => {
              this.httpMoveFlushTimer = null;
              if (this.pendingHttpMove) {
                const next = this.pendingHttpMove;
                this.pendingHttpMove = null;
                this.lastHttpMoveSentAt = performance.now();
                void this.postHttpMessage(next);
              }
            }, 85);
          }
          return;
        }
        this.lastHttpMoveSentAt = now;
        this.pendingHttpMove = null;
      }
      void this.postHttpMessage(payload);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  disconnect() {
    this.intentionallyClosed = true;
    this.lastJoinPayload = null;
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
    this.onConnectionChange(false);
  }
}
