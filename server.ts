import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_WORLDS = new Set(['forest', 'city', 'ocean', 'space', 'lava']);
const VALID_OUTFITS = new Set(['classic', 'explorer', 'pirate', 'astronaut', 'inferno']);
const VALID_EMOTES = new Set(['wave', 'carrot', 'trophy', 'fast']);

interface RoomPlayer {
  id: string;
  name: string;
  outfit: string;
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

interface RoomState {
  code: string;
  hostId: string;
  worldId: string;
  levelNumber: number;
  status: 'LOBBY' | 'RACING';
  players: Map<string, RoomPlayer>;
  collectedIds: Set<string>;
  finishOrder: string[];
}

interface ClientMeta {
  id: string;
  roomCode: string | null;
  isAlive: boolean;
  lastChatAt: number;
}

const rooms = new Map<string, RoomState>();
const socketsById = new Map<string, WebSocket>();
const metaBySocket = new Map<WebSocket, ClientMeta>();

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'أرنب سريع';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'أرنب سريع';
}

function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return code.length >= 4 ? code : null;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function serializeRoom(room: RoomState, selfId: string) {
  return {
    type: 'room:state',
    selfId,
    roomCode: room.code,
    hostId: room.hostId,
    worldId: room.worldId,
    levelNumber: room.levelNumber,
    status: room.status,
    collectedIds: Array.from(room.collectedIds),
    players: Array.from(room.players.values()),
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: RoomState, payload: unknown, excludeId?: string) {
  const raw = JSON.stringify(payload);
  for (const playerId of room.players.keys()) {
    if (excludeId && playerId === excludeId) continue;
    const sock = socketsById.get(playerId);
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(raw);
    }
  }
}

function removePlayerFromCurrentRoom(ws: WebSocket) {
  const meta = metaBySocket.get(ws);
  if (!meta || !meta.roomCode) return;

  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  room.players.delete(meta.id);
  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === meta.id) {
    const nextHost = room.players.keys().next().value;
    if (nextHost) {
      room.hostId = nextHost;
    }
  }

  broadcastRoom(room, {
    type: 'player:left',
    playerId: meta.id,
    hostId: room.hostId,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    let onlinePlayers = 0;
    for (const room of rooms.values()) {
      onlinePlayers += room.players.size;
    }
    res.json({
      ok: true,
      activeRooms: rooms.size,
      onlinePlayers,
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws/game',
    maxPayload: 32768,
  });

  wss.on('connection', (ws) => {
    const playerId = crypto.randomUUID();
    socketsById.set(playerId, ws);
    metaBySocket.set(ws, { id: playerId, roomCode: null, isAlive: true, lastChatAt: 0 });

    ws.on('pong', () => {
      const meta = metaBySocket.get(ws);
      if (meta) meta.isAlive = true;
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const meta = metaBySocket.get(ws);
      if (!meta || typeof msg.type !== 'string') return;

      if (msg.type === 'room:join') {
        removePlayerFromCurrentRoom(ws);

        const wantsCreate = msg.create === true;
        const requestedCode = sanitizeRoomCode(msg.roomCode);
        const targetCode = wantsCreate
          ? generateRoomCode()
          : requestedCode ?? 'PUBLIC';

        let room = rooms.get(targetCode);
        if (!room) {
          if (!wantsCreate && targetCode !== 'PUBLIC') {
            sendJson(ws, {
              type: 'error',
              message: 'لم يتم العثور على غرفة بهذا الرمز.',
            });
            return;
          }
          room = {
            code: targetCode,
            hostId: playerId,
            worldId: 'forest',
            levelNumber: 1,
            status: 'LOBBY',
            players: new Map(),
            collectedIds: new Set(),
            finishOrder: [],
          };
          rooms.set(targetCode, room);
        }

        if (room.players.size >= 16) {
          sendJson(ws, {
            type: 'error',
            message: 'الغرفة ممتلئة حالياً، جرّب إنشاء غرفة جديدة.',
          });
          return;
        }

        const outfit =
          typeof msg.outfit === 'string' && VALID_OUTFITS.has(msg.outfit)
            ? msg.outfit
            : 'classic';

        const player: RoomPlayer = {
          id: playerId,
          name: sanitizeName(msg.name),
          outfit,
          x: 95,
          y: 371,
          vx: 0,
          vy: 0,
          facing: 1,
          onGround: true,
          walkPhase: 0,
          carrots: 0,
          gold: 0,
          finished: false,
          finishRank: null,
        };

        room.players.set(playerId, player);
        meta.roomCode = room.code;

        sendJson(ws, serializeRoom(room, playerId));
        broadcastRoom(room, { type: 'player:joined', player }, playerId);
        return;
      }

      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.id);
      if (!player) return;

      if (msg.type === 'room:update_stage') {
        if (room.hostId !== meta.id) return;
        const worldId =
          typeof msg.worldId === 'string' && VALID_WORLDS.has(msg.worldId)
            ? msg.worldId
            : room.worldId;
        const levelNumber = Math.round(clampFinite(msg.levelNumber, 1, 10, room.levelNumber));
        room.worldId = worldId;
        room.levelNumber = levelNumber;

        for (const p of room.players.values()) {
          const targetSocket = socketsById.get(p.id);
          if (targetSocket) {
            sendJson(targetSocket, serializeRoom(room, p.id));
          }
        }
        return;
      }

      if (msg.type === 'room:start') {
        if (room.hostId !== meta.id) return;
        room.status = 'RACING';
        room.collectedIds.clear();
        room.finishOrder = [];

        for (const p of room.players.values()) {
          p.x = 95;
          p.y = 371;
          p.vx = 0;
          p.vy = 0;
          p.facing = 1;
          p.carrots = 0;
          p.gold = 0;
          p.finished = false;
          p.finishRank = null;
        }

        broadcastRoom(room, {
          type: 'room:started',
          worldId: room.worldId,
          levelNumber: room.levelNumber,
          players: Array.from(room.players.values()),
        });
        return;
      }

      if (msg.type === 'room:back_to_lobby') {
        if (room.hostId !== meta.id) return;
        room.status = 'LOBBY';
        room.collectedIds.clear();
        room.finishOrder = [];
        for (const p of room.players.values()) {
          p.finished = false;
          p.finishRank = null;
          const targetSocket = socketsById.get(p.id);
          if (targetSocket) {
            sendJson(targetSocket, serializeRoom(room, p.id));
          }
        }
        return;
      }

      if (msg.type === 'player:move') {
        player.x = clampFinite(msg.x, -50, 6000, player.x);
        player.y = clampFinite(msg.y, -200, 900, player.y);
        player.vx = clampFinite(msg.vx, -30, 30, 0);
        player.vy = clampFinite(msg.vy, -30, 30, 0);
        player.facing = msg.facing === -1 ? -1 : 1;
        player.onGround = Boolean(msg.onGround);
        player.walkPhase = clampFinite(msg.walkPhase, 0, 100000, 0);

        broadcastRoom(
          room,
          {
            type: 'player:moved',
            playerId: player.id,
            x: player.x,
            y: player.y,
            vx: player.vx,
            vy: player.vy,
            facing: player.facing,
            onGround: player.onGround,
            walkPhase: player.walkPhase,
          },
          player.id
        );
        return;
      }

      if (msg.type === 'player:outfit') {
        if (typeof msg.outfit === 'string' && VALID_OUTFITS.has(msg.outfit)) {
          player.outfit = msg.outfit;
          broadcastRoom(room, {
            type: 'player:outfit_changed',
            playerId: player.id,
            outfit: player.outfit,
          });
        }
        return;
      }

      if (msg.type === 'item:collect') {
        if (room.status !== 'RACING') return;
        if (typeof msg.itemId !== 'string' || msg.itemId.length > 48) return;
        if (room.collectedIds.has(msg.itemId)) return;

        const itemType = msg.itemType === 'gold' ? 'gold' : 'carrot';
        room.collectedIds.add(msg.itemId);
        if (itemType === 'carrot') {
          player.carrots += 1;
        } else {
          player.gold += 1;
        }

        broadcastRoom(room, {
          type: 'item:collected',
          itemId: msg.itemId,
          itemType,
          playerId: player.id,
          carrots: player.carrots,
          gold: player.gold,
        });
        return;
      }

      if (msg.type === 'player:finish') {
        if (room.status !== 'RACING' || player.finished) return;
        player.finished = true;
        room.finishOrder.push(player.id);
        player.finishRank = room.finishOrder.length;

        broadcastRoom(room, {
          type: 'player:finished',
          playerId: player.id,
          rank: player.finishRank,
        });
        return;
      }

      if (msg.type === 'player:emote') {
        if (typeof msg.emote === 'string' && VALID_EMOTES.has(msg.emote)) {
          broadcastRoom(room, {
            type: 'player:emoted',
            playerId: player.id,
            emote: msg.emote,
          });
        }
        return;
      }

      if (msg.type === 'chat:send') {
        const now = Date.now();
        if (now - meta.lastChatAt < 350) return;
        if (typeof msg.text !== 'string') return;
        const cleanText = msg.text.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 120);
        if (!cleanText) return;
        meta.lastChatAt = now;

        broadcastRoom(room, {
          type: 'chat:message',
          id: crypto.randomUUID(),
          playerId: player.id,
          senderName: player.name,
          text: cleanText,
          timestamp: now,
        });
        return;
      }

      if (msg.type === 'voice:speaking') {
        broadcastRoom(
          room,
          {
            type: 'voice:speaking_changed',
            playerId: player.id,
            speaking: Boolean(msg.speaking),
          },
          player.id
        );
        return;
      }

      if (msg.type === 'rtc:signal') {
        if (typeof msg.targetId !== 'string' || !room.players.has(msg.targetId)) return;
        if (msg.targetId === player.id) return;
        const targetSock = socketsById.get(msg.targetId);
        if (!targetSock) return;

        sendJson(targetSock, {
          type: 'rtc:signal',
          fromId: player.id,
          signalType: msg.signalType,
          sdp: msg.sdp,
          candidate: msg.candidate,
        });
      }
    });

    ws.on('close', () => {
      removePlayerFromCurrentRoom(ws);
      const meta = metaBySocket.get(ws);
      if (meta) {
        socketsById.delete(meta.id);
      }
      metaBySocket.delete(ws);
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      const meta = metaBySocket.get(ws);
      if (!meta) continue;
      if (!meta.isAlive) {
        ws.terminate();
        continue;
      }
      meta.isAlive = false;
      ws.ping();
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
