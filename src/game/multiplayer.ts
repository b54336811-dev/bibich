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

export interface RoomSnapshot {
  selfId: string;
  roomCode: string;
  hostId: string;
  worldId: WorldId;
  levelNumber: number;
  status: 'LOBBY' | 'RACING';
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

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionallyClosed = false;
  private lastJoinPayload: {
    roomCode?: string;
    create?: boolean;
    name: string;
    outfit: OutfitId;
  } | null = null;

  private onEvent: (ev: ServerEvent) => void;
  private onConnectionChange: (connected: boolean) => void;

  constructor(
    onEvent: (ev: ServerEvent) => void,
    onConnectionChange: (connected: boolean) => void
  ) {
    this.onEvent = onEvent;
    this.onConnectionChange = onConnectionChange;
  }

  connectAndJoin(payload: {
    roomCode?: string;
    create?: boolean;
    name: string;
    outfit: OutfitId;
  }) {
    this.intentionallyClosed = false;
    this.lastJoinPayload = payload;
    this.openSocket();
  }

  private openSocket() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && this.lastJoinPayload) {
        this.send({ type: 'room:join', ...this.lastJoinPayload });
      }
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/game`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.reconnectAttempts = 0;
      this.onConnectionChange(true);
      if (this.lastJoinPayload) {
        this.send({ type: 'room:join', ...this.lastJoinPayload });
        // After creating a room, future reconnects should rejoin by room code rather than creating a second room
        if (this.lastJoinPayload.create) {
          this.lastJoinPayload = { ...this.lastJoinPayload, create: false };
        }
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ServerEvent;
        if (parsed.type === 'room:state' && this.lastJoinPayload) {
          this.lastJoinPayload = {
            ...this.lastJoinPayload,
            create: false,
            roomCode: parsed.roomCode,
          };
        }
        this.onEvent(parsed);
      } catch {
        // Ignore malformed server payload.
      }
    });

    ws.addEventListener('close', () => {
      this.onConnectionChange(false);
      this.ws = null;
      if (!this.intentionallyClosed && this.reconnectAttempts < 5 && this.lastJoinPayload) {
        const delay = Math.min(4000, 600 * Math.pow(1.6, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => {
          this.openSocket();
        }, delay);
      }
    });
  }

  send(payload: Record<string, unknown>) {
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
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onConnectionChange(false);
  }
}
