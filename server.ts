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
const VALID_HORROR_MODES = new Set([
  'easy',
  'normal',
  'slightly_hard',
  'extreme',
  'no_monster',
]);
const VALID_HORROR_AI_STATES = new Set([
  'PATROL',
  'SEARCH',
  'CHASE',
  'PAUSED_STALK',
  'AMBUSH_VANISHED',
]);
const HORROR_COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#f43f5e'];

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
  serverName?: string;
  persistent?: boolean;
  defaultWorldId?: string;
  defaultLevelNumber?: number;
  hostId: string;
  worldId: string;
  levelNumber: number;
  status: 'LOBBY' | 'RACING';
  isPublic: boolean;
  players: Map<string, RoomPlayer>;
  collectedIds: Set<string>;
  finishOrder: string[];
}

interface HorrorOnlinePlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hiding: boolean;
  flashlightOn: boolean;
  alive: boolean;
  escaped: boolean;
}

interface HorrorRoomState {
  code: string;
  serverName?: string;
  persistent?: boolean;
  defaultDifficulty?: string;
  hostId: string;
  difficulty: string;
  status: 'LOBBY' | 'PLAYING';
  isPublic: boolean;
  players: Map<string, HorrorOnlinePlayer>;
  collectedIds: Set<string>;
  unlockedDoors: Set<string>;
  generatorOn: boolean;
  labOpened: boolean;
  exitActivated: boolean;
  exitTimerEnd: number | null;
}

interface ClientSession {
  id: string;
  transport: 'ws' | 'http';
  ws?: WebSocket;
  roomKind: 'bunny' | 'horror' | null;
  roomCode: string | null;
  isAlive: boolean;
  lastSeenAt: number;
  lastChatAt: number;
  queue: string[];
  waiters: Array<(events: string[]) => void>;
}

const rooms = new Map<string, RoomState>();
const horrorRooms = new Map<string, HorrorRoomState>();
const sessionsById = new Map<string, ClientSession>();

function seedPersistentServers() {
  const bunnyServers: Array<{
    code: string;
    serverName: string;
    worldId: string;
    levelNumber: number;
  }> = [
    { code: 'SRV1', serverName: 'سيرفر الغابة العام #1', worldId: 'forest', levelNumber: 1 },
    { code: 'SRV2', serverName: 'سيرفر المدينة السريع #2', worldId: 'city', levelNumber: 1 },
    { code: 'SRV3', serverName: 'سيرفر المحيط والمغامرة #3', worldId: 'ocean', levelNumber: 1 },
    { code: 'SRV4', serverName: 'سيرفر الفضاء والحمم #4', worldId: 'space', levelNumber: 1 },
  ];

  for (const srv of bunnyServers) {
    if (!rooms.has(srv.code)) {
      rooms.set(srv.code, {
        code: srv.code,
        serverName: srv.serverName,
        persistent: true,
        defaultWorldId: srv.worldId,
        defaultLevelNumber: srv.levelNumber,
        hostId: '',
        worldId: srv.worldId,
        levelNumber: srv.levelNumber,
        status: 'LOBBY',
        isPublic: true,
        players: new Map(),
        collectedIds: new Set(),
        finishOrder: [],
      });
    }
  }

  const horrorServers: Array<{
    code: string;
    serverName: string;
    difficulty: string;
  }> = [
    { code: 'HRS1', serverName: 'سيرفر المستشفى العام #1', difficulty: 'normal' },
    { code: 'HRS2', serverName: 'سيرفر الناجين السهل #2', difficulty: 'easy' },
    { code: 'HRS3', serverName: 'سيرفر الكابوس الصعب #3', difficulty: 'slightly_hard' },
    { code: 'HRS4', serverName: 'سيرفر الجحيم الأقصى #4', difficulty: 'extreme' },
  ];

  for (const hSrv of horrorServers) {
    if (!horrorRooms.has(hSrv.code)) {
      horrorRooms.set(hSrv.code, {
        code: hSrv.code,
        serverName: hSrv.serverName,
        persistent: true,
        defaultDifficulty: hSrv.difficulty,
        hostId: '',
        difficulty: hSrv.difficulty,
        status: 'LOBBY',
        isPublic: true,
        players: new Map(),
        collectedIds: new Set(),
        unlockedDoors: new Set(),
        generatorOn: false,
        labOpened: false,
        exitActivated: false,
        exitTimerEnd: null,
      });
    }
  }
}

seedPersistentServers();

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
  return rooms.has(code) || horrorRooms.has(code) ? generateRoomCode() : code;
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function getPublicRoomsPayload() {
  const bunnyRooms = Array.from(rooms.values())
    .filter((r) => r.isPublic && (r.persistent || r.players.size > 0) && r.players.size < 16)
    .sort((a, b) => b.players.size - a.players.size || Number(Boolean(b.persistent)) - Number(Boolean(a.persistent)))
    .map((r) => ({
      code: r.code,
      serverName: r.serverName ?? r.players.get(r.hostId)?.name ?? `غرفة #${r.code}`,
      persistent: Boolean(r.persistent),
      hostName: r.players.get(r.hostId)?.name ?? (r.persistent ? 'سيرفر دائم' : 'مضيف'),
      worldId: r.worldId,
      levelNumber: r.levelNumber,
      status: r.status,
      playerCount: r.players.size,
      maxPlayers: 16,
    }));

  const horrorRoomsList = Array.from(horrorRooms.values())
    .filter((r) => r.isPublic && (r.persistent || r.players.size > 0) && r.players.size < 4)
    .sort((a, b) => b.players.size - a.players.size || Number(Boolean(b.persistent)) - Number(Boolean(a.persistent)))
    .map((r) => ({
      code: r.code,
      serverName: r.serverName ?? r.players.get(r.hostId)?.name ?? `غرفة #${r.code}`,
      persistent: Boolean(r.persistent),
      hostName: r.players.get(r.hostId)?.name ?? (r.persistent ? 'سيرفر دائم' : 'مضيف'),
      difficulty: r.difficulty,
      status: r.status,
      playerCount: r.players.size,
      maxPlayers: 4,
    }));

  return {
    type: 'rooms:listed',
    bunnyRooms,
    horrorRooms: horrorRoomsList,
  };
}

function enqueueHttpEvent(session: ClientSession, raw: string) {
  if (session.queue.length >= 120) {
    // Drop oldest high-frequency telemetry frame if full so reliable events stay intact
    const moveIdx = session.queue.findIndex(
      (item) =>
        item.includes('"player:moved"') ||
        item.includes('"horror:player_moved"') ||
        item.includes('"horror:monster_synced"')
    );
    if (moveIdx >= 0) {
      session.queue.splice(moveIdx, 1);
    } else {
      session.queue.shift();
    }
  }
  session.queue.push(raw);

  if (session.waiters.length > 0) {
    const drained = session.queue.splice(0, session.queue.length);
    const resolve = session.waiters.shift();
    resolve?.(drained);
  }
}

function sendRawToSession(session: ClientSession, raw: string) {
  if (session.transport === 'ws') {
    if (session.ws && session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(raw);
    }
    return;
  }
  enqueueHttpEvent(session, raw);
}

function sendJsonToSession(session: ClientSession, payload: unknown) {
  sendRawToSession(session, JSON.stringify(payload));
}

function broadcastRoomsDirectory() {
  const raw = JSON.stringify(getPublicRoomsPayload());
  for (const session of sessionsById.values()) {
    if (!session.roomCode) {
      sendRawToSession(session, raw);
    }
  }
}

function serializeRoom(room: RoomState, selfId: string) {
  return {
    type: 'room:state',
    selfId,
    roomCode: room.code,
    serverName: room.serverName,
    persistent: Boolean(room.persistent),
    hostId: room.hostId,
    worldId: room.worldId,
    levelNumber: room.levelNumber,
    status: room.status,
    isPublic: room.isPublic,
    collectedIds: Array.from(room.collectedIds),
    players: Array.from(room.players.values()),
  };
}

function serializeHorrorRoom(room: HorrorRoomState, selfId: string) {
  return {
    type: 'horror:room_state',
    selfId,
    roomCode: room.code,
    serverName: room.serverName,
    persistent: Boolean(room.persistent),
    hostId: room.hostId,
    difficulty: room.difficulty,
    status: room.status,
    isPublic: room.isPublic,
    players: Array.from(room.players.values()),
    collectedIds: Array.from(room.collectedIds),
    unlockedDoors: Array.from(room.unlockedDoors),
    generatorOn: room.generatorOn,
    labOpened: room.labOpened,
    exitActivated: room.exitActivated,
    exitTimerEnd: room.exitTimerEnd,
  };
}

function broadcastRoom(
  room: { players: Map<string, unknown> },
  payload: unknown,
  excludeId?: string
) {
  const raw = JSON.stringify(payload);
  for (const playerId of room.players.keys()) {
    if (excludeId && playerId === excludeId) continue;
    const target = sessionsById.get(playerId);
    if (target) {
      sendRawToSession(target, raw);
    }
  }
}

function resetPersistentHorrorRoom(hRoom: HorrorRoomState) {
  hRoom.status = 'LOBBY';
  hRoom.hostId = '';
  hRoom.difficulty = hRoom.defaultDifficulty ?? hRoom.difficulty;
  hRoom.collectedIds.clear();
  hRoom.unlockedDoors.clear();
  hRoom.generatorOn = false;
  hRoom.labOpened = false;
  hRoom.exitActivated = false;
  hRoom.exitTimerEnd = null;
}

function resetPersistentBunnyRoom(room: RoomState) {
  room.status = 'LOBBY';
  room.hostId = '';
  room.worldId = room.defaultWorldId ?? room.worldId;
  room.levelNumber = room.defaultLevelNumber ?? 1;
  room.collectedIds.clear();
  room.finishOrder = [];
}

function removePlayerFromCurrentRoom(session: ClientSession) {
  if (!session.roomCode) return;

  if (session.roomKind === 'horror') {
    const hRoom = horrorRooms.get(session.roomCode);
    session.roomCode = null;
    session.roomKind = null;
    if (!hRoom) return;

    hRoom.players.delete(session.id);
    if (hRoom.players.size === 0) {
      if (hRoom.persistent) {
        resetPersistentHorrorRoom(hRoom);
      } else {
        horrorRooms.delete(hRoom.code);
      }
      broadcastRoomsDirectory();
      return;
    }

    if (hRoom.hostId === session.id || !hRoom.players.has(hRoom.hostId)) {
      const nextHost = hRoom.players.keys().next().value;
      if (nextHost) hRoom.hostId = nextHost;
    }

    broadcastRoom(hRoom, {
      type: 'horror:player_left',
      playerId: session.id,
      hostId: hRoom.hostId,
    });
    broadcastRoomsDirectory();
    return;
  }

  const room = rooms.get(session.roomCode);
  session.roomCode = null;
  session.roomKind = null;
  if (!room) return;

  room.players.delete(session.id);
  if (room.players.size === 0) {
    if (room.persistent) {
      resetPersistentBunnyRoom(room);
    } else {
      rooms.delete(room.code);
    }
    broadcastRoomsDirectory();
    return;
  }

  if (room.hostId === session.id || !room.players.has(room.hostId)) {
    const nextHost = room.players.keys().next().value;
    if (nextHost) {
      room.hostId = nextHost;
    }
  }

  broadcastRoom(room, {
    type: 'player:left',
    playerId: session.id,
    hostId: room.hostId,
  });
  broadcastRoomsDirectory();
}

function handleClientMessage(session: ClientSession, msg: Record<string, unknown>) {
  if (typeof msg.type !== 'string') return;
  const playerId = session.id;
  session.lastSeenAt = Date.now();

  if (msg.type === 'rooms:list') {
    sendJsonToSession(session, getPublicRoomsPayload());
    return;
  }

  if (msg.type === 'horror:join') {
    removePlayerFromCurrentRoom(session);

    let wantsCreate = msg.create === true;
    const quickMatch = msg.quickMatch === true;
    const requestedCode = sanitizeRoomCode(msg.roomCode);

    let targetCode: string;
    if (quickMatch) {
      const openRoom =
        // Prefer populated LOBBY rooms first so players meet each other immediately
        Array.from(horrorRooms.values()).find(
          (r) => r.isPublic && r.status === 'LOBBY' && r.players.size > 0 && r.players.size < 4
        ) ??
        Array.from(horrorRooms.values()).find(
          (r) => r.isPublic && r.players.size > 0 && r.players.size < 4
        ) ??
        Array.from(horrorRooms.values()).find(
          (r) => r.isPublic && r.persistent && r.players.size < 4
        );
      if (openRoom) {
        targetCode = openRoom.code;
        wantsCreate = false;
      } else {
        targetCode = generateRoomCode();
        wantsCreate = true;
      }
    } else {
      if (!wantsCreate && !requestedCode) {
        sendJsonToSession(session, {
          type: 'error',
          message: 'أدخل رمز الغرفة الصحيح المكون من 4 أحرف.',
        });
        return;
      }
      targetCode = wantsCreate ? generateRoomCode() : (requestedCode as string);
    }

    let hRoom = horrorRooms.get(targetCode);
    if (!hRoom) {
      if (!wantsCreate) {
        sendJsonToSession(session, {
          type: 'error',
          message: 'لم يتم العثور على غرفة رعب بهذا الرمز.',
        });
        return;
      }
      const initialDiff =
        typeof msg.difficulty === 'string' && VALID_HORROR_MODES.has(msg.difficulty)
          ? msg.difficulty
          : 'normal';
      hRoom = {
        code: targetCode,
        hostId: playerId,
        difficulty: initialDiff,
        status: 'LOBBY',
        isPublic: msg.isPublic !== false,
        players: new Map(),
        collectedIds: new Set(),
        unlockedDoors: new Set(),
        generatorOn: false,
        labOpened: false,
        exitActivated: false,
        exitTimerEnd: null,
      };
      horrorRooms.set(targetCode, hRoom);
    }

    if (hRoom.players.size >= 4) {
      sendJsonToSession(session, {
        type: 'error',
        message: 'غرفة الرعب ممتلئة (الحد الأقصى 4 لاعبين).',
      });
      return;
    }

    if (hRoom.players.size === 0 || !hRoom.players.has(hRoom.hostId)) {
      hRoom.hostId = playerId;
    }

    const color = HORROR_COLORS[hRoom.players.size % HORROR_COLORS.length];
    const hPlayer: HorrorOnlinePlayer = {
      id: playerId,
      name: sanitizeName(msg.name),
      color,
      x: -1.5 + hRoom.players.size * 1.0,
      y: 0,
      z: 14.5,
      yaw: 0,
      hiding: false,
      flashlightOn: true,
      alive: true,
      escaped: false,
    };

    hRoom.players.set(playerId, hPlayer);
    session.roomKind = 'horror';
    session.roomCode = hRoom.code;

    sendJsonToSession(session, serializeHorrorRoom(hRoom, playerId));
    broadcastRoom(hRoom, { type: 'horror:player_joined', player: hPlayer }, playerId);
    broadcastRoomsDirectory();
    return;
  }

  if (msg.type === 'room:join') {
    removePlayerFromCurrentRoom(session);

    let wantsCreate = msg.create === true;
    const quickMatch = msg.quickMatch === true;
    const requestedCode = sanitizeRoomCode(msg.roomCode);

    let targetCode: string;
    if (quickMatch) {
      const openRoom =
        Array.from(rooms.values()).find(
          (r) => r.isPublic && r.status === 'LOBBY' && r.players.size > 0 && r.players.size < 16
        ) ??
        Array.from(rooms.values()).find(
          (r) => r.isPublic && r.players.size > 0 && r.players.size < 16
        ) ??
        Array.from(rooms.values()).find(
          (r) => r.isPublic && r.persistent && r.players.size < 16
        );
      if (openRoom) {
        targetCode = openRoom.code;
        wantsCreate = false;
      } else {
        targetCode = generateRoomCode();
        wantsCreate = true;
      }
    } else {
      targetCode = wantsCreate ? generateRoomCode() : requestedCode ?? 'SRV1';
    }

    let room = rooms.get(targetCode);
    if (!room) {
      if (!wantsCreate) {
        sendJsonToSession(session, {
          type: 'error',
          message: 'لم يتم العثور على غرفة بهذا الرمز.',
        });
        return;
      }
      const initialWorld =
        typeof msg.worldId === 'string' && VALID_WORLDS.has(msg.worldId)
          ? msg.worldId
          : 'forest';
      const initialLevel = Math.round(clampFinite(msg.levelNumber, 1, 10, 1));
      room = {
        code: targetCode,
        hostId: playerId,
        worldId: initialWorld,
        levelNumber: initialLevel,
        status: 'LOBBY',
        isPublic: msg.isPublic !== false,
        players: new Map(),
        collectedIds: new Set(),
        finishOrder: [],
      };
      rooms.set(targetCode, room);
    }

    if (room.players.size >= 16) {
      sendJsonToSession(session, {
        type: 'error',
        message: 'الغرفة ممتلئة حالياً، جرّب سيرفراً آخر أو إنشاء غرفة جديدة.',
      });
      return;
    }

    if (room.players.size === 0 || !room.players.has(room.hostId)) {
      room.hostId = playerId;
    }

    const outfit =
      typeof msg.outfit === 'string' && VALID_OUTFITS.has(msg.outfit) ? msg.outfit : 'classic';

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
    session.roomKind = 'bunny';
    session.roomCode = room.code;

    sendJsonToSession(session, serializeRoom(room, playerId));
    broadcastRoom(room, { type: 'player:joined', player }, playerId);
    broadcastRoomsDirectory();
    return;
  }

  if (!session.roomCode) return;

  // --- Shared Chat & WebRTC Voice Signaling (Bunny 2D & Horror 3D) ---
  const activeRoom =
    session.roomKind === 'horror' ? horrorRooms.get(session.roomCode) : rooms.get(session.roomCode);
  if (!activeRoom) return;
  const activeSender = activeRoom.players.get(session.id) as { id: string; name: string } | undefined;
  if (!activeSender) return;

  if (msg.type === 'chat:send') {
    const now = Date.now();
    if (now - session.lastChatAt < 350) return;
    if (typeof msg.text !== 'string') return;
    const cleanText = msg.text.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 120);
    if (!cleanText) return;
    session.lastChatAt = now;

    broadcastRoom(activeRoom, {
      type: 'chat:message',
      id: crypto.randomUUID(),
      playerId: activeSender.id,
      senderName: activeSender.name,
      text: cleanText,
      timestamp: now,
    });
    return;
  }

  if (msg.type === 'voice:speaking') {
    broadcastRoom(
      activeRoom,
      {
        type: 'voice:speaking_changed',
        playerId: activeSender.id,
        speaking: Boolean(msg.speaking),
      },
      activeSender.id
    );
    return;
  }

  if (msg.type === 'rtc:signal') {
    if (typeof msg.targetId !== 'string' || !activeRoom.players.has(msg.targetId)) return;
    if (msg.targetId === activeSender.id) return;
    const targetSession = sessionsById.get(msg.targetId);
    if (!targetSession) return;

    sendJsonToSession(targetSession, {
      type: 'rtc:signal',
      fromId: activeSender.id,
      signalType: msg.signalType,
      sdp: msg.sdp,
      candidate: msg.candidate,
    });
    return;
  }

  // --- 3D Horror Room Events ---
  if (session.roomKind === 'horror') {
    const hRoom = activeRoom as HorrorRoomState;
    const hPlayer = activeSender as HorrorOnlinePlayer;

    if (msg.type === 'horror:update_mode') {
      if (hRoom.hostId !== session.id) return;
      if (typeof msg.difficulty === 'string' && VALID_HORROR_MODES.has(msg.difficulty)) {
        hRoom.difficulty = msg.difficulty;
        for (const p of hRoom.players.values()) {
          const targetSession = sessionsById.get(p.id);
          if (targetSession) sendJsonToSession(targetSession, serializeHorrorRoom(hRoom, p.id));
        }
        broadcastRoomsDirectory();
      }
      return;
    }

    if (msg.type === 'horror:start') {
      if (hRoom.hostId !== session.id) return;
      hRoom.status = 'PLAYING';
      hRoom.collectedIds.clear();
      hRoom.unlockedDoors.clear();
      hRoom.generatorOn = false;
      hRoom.labOpened = false;
      hRoom.exitActivated = false;
      hRoom.exitTimerEnd = null;
      let idx = 0;
      for (const p of hRoom.players.values()) {
        p.x = -1.5 + idx * 1.0;
        p.y = 0;
        p.z = 14.5;
        p.yaw = 0;
        p.hiding = false;
        p.flashlightOn = true;
        p.alive = true;
        p.escaped = false;
        idx++;
      }
      broadcastRoom(hRoom, {
        type: 'horror:started',
        difficulty: hRoom.difficulty,
        players: Array.from(hRoom.players.values()),
      });
      broadcastRoomsDirectory();
      return;
    }

    if (msg.type === 'horror:back_to_lobby') {
      if (hRoom.hostId !== session.id) return;
      hRoom.status = 'LOBBY';
      for (const p of hRoom.players.values()) {
        p.alive = true;
        p.escaped = false;
        p.hiding = false;
        const targetSession = sessionsById.get(p.id);
        if (targetSession) sendJsonToSession(targetSession, serializeHorrorRoom(hRoom, p.id));
      }
      broadcastRoomsDirectory();
      return;
    }

    if (msg.type === 'horror:move') {
      hPlayer.x = clampFinite(msg.x, -30, 30, hPlayer.x);
      hPlayer.y = clampFinite(msg.y, 0, 10, hPlayer.y);
      hPlayer.z = clampFinite(msg.z, -30, 30, hPlayer.z);
      hPlayer.yaw = clampFinite(msg.yaw, -100, 100, hPlayer.yaw);
      hPlayer.hiding = Boolean(msg.hiding);
      hPlayer.flashlightOn = Boolean(msg.flashlightOn);
      hPlayer.alive = Boolean(msg.alive);
      hPlayer.escaped = Boolean(msg.escaped);

      broadcastRoom(
        hRoom,
        {
          type: 'horror:player_moved',
          playerId: hPlayer.id,
          x: hPlayer.x,
          y: hPlayer.y,
          z: hPlayer.z,
          yaw: hPlayer.yaw,
          hiding: hPlayer.hiding,
          flashlightOn: hPlayer.flashlightOn,
          alive: hPlayer.alive,
          escaped: hPlayer.escaped,
        },
        hPlayer.id
      );
      return;
    }

    if (msg.type === 'horror:pickup') {
      if (typeof msg.itemId !== 'string' || msg.itemId.length > 40) return;
      if (hRoom.collectedIds.has(msg.itemId)) return;
      hRoom.collectedIds.add(msg.itemId);
      broadcastRoom(hRoom, {
        type: 'horror:picked_up',
        itemId: msg.itemId,
        playerId: hPlayer.id,
        playerName: hPlayer.name,
      });
      return;
    }

    if (msg.type === 'horror:unlock_door') {
      if (typeof msg.doorId !== 'string' || msg.doorId.length > 40) return;
      if (hRoom.unlockedDoors.has(msg.doorId)) return;
      hRoom.unlockedDoors.add(msg.doorId);
      broadcastRoom(hRoom, {
        type: 'horror:door_unlocked',
        doorId: msg.doorId,
        playerName: hPlayer.name,
      });
      return;
    }

    if (msg.type === 'horror:generator_on') {
      if (hRoom.generatorOn) return;
      hRoom.generatorOn = true;
      broadcastRoom(hRoom, {
        type: 'horror:generator_started',
        playerName: hPlayer.name,
      });
      return;
    }

    if (msg.type === 'horror:lab_open') {
      if (hRoom.labOpened) return;
      hRoom.labOpened = true;
      broadcastRoom(hRoom, {
        type: 'horror:lab_opened',
        playerName: hPlayer.name,
      });
      return;
    }

    if (msg.type === 'horror:activate_exit') {
      if (hRoom.exitActivated) return;
      hRoom.exitActivated = true;
      const dur = clampFinite(msg.durationSec, 30, 300, 90);
      hRoom.exitTimerEnd = Date.now() + dur * 1000;
      broadcastRoom(hRoom, {
        type: 'horror:exit_started',
        timerEnd: hRoom.exitTimerEnd,
        playerName: hPlayer.name,
      });
      return;
    }

    if (msg.type === 'horror:monster_sync') {
      if (hRoom.hostId !== session.id) return;
      const aiState =
        typeof msg.aiState === 'string' && VALID_HORROR_AI_STATES.has(msg.aiState)
          ? msg.aiState
          : 'PATROL';
      broadcastRoom(
        hRoom,
        {
          type: 'horror:monster_synced',
          x: clampFinite(msg.x, -30, 30, 0),
          y: clampFinite(msg.y, 0, 10, 0),
          z: clampFinite(msg.z, -30, 30, -14),
          yaw: clampFinite(msg.yaw, -100, 100, 0),
          aiState,
        },
        session.id
      );
      return;
    }

    if (msg.type === 'horror:player_down') {
      hPlayer.alive = false;
      hPlayer.hiding = false;
      hPlayer.flashlightOn = false;
      broadcastRoom(hRoom, {
        type: 'horror:player_downed',
        playerId: hPlayer.id,
        playerName: hPlayer.name,
      });

      const anyAlive = Array.from(hRoom.players.values()).some((p) => p.alive);
      if (!anyAlive) {
        hRoom.status = 'LOBBY';
        broadcastRoom(hRoom, { type: 'horror:ended', ending: 'gameover' });
        broadcastRoomsDirectory();
      }
      return;
    }

    if (msg.type === 'horror:end_game') {
      const ending =
        msg.ending === 'secret' || msg.ending === 'gameover' ? msg.ending : 'normal';
      hRoom.status = 'LOBBY';
      broadcastRoom(hRoom, { type: 'horror:ended', ending });
      broadcastRoomsDirectory();
      return;
    }

    return;
  }

  // --- 2D Bunny Room Events ---
  const room = activeRoom as RoomState;
  const player = activeSender as RoomPlayer;

  if (msg.type === 'room:update_stage') {
    if (room.hostId !== session.id) return;
    const worldId =
      typeof msg.worldId === 'string' && VALID_WORLDS.has(msg.worldId)
        ? msg.worldId
        : room.worldId;
    const levelNumber = Math.round(clampFinite(msg.levelNumber, 1, 10, room.levelNumber));
    room.worldId = worldId;
    room.levelNumber = levelNumber;

    for (const p of room.players.values()) {
      const targetSession = sessionsById.get(p.id);
      if (targetSession) {
        sendJsonToSession(targetSession, serializeRoom(room, p.id));
      }
    }
    broadcastRoomsDirectory();
    return;
  }

  if (msg.type === 'room:start') {
    if (room.hostId !== session.id) return;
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
    broadcastRoomsDirectory();
    return;
  }

  if (msg.type === 'room:back_to_lobby') {
    if (room.hostId !== session.id) return;
    room.status = 'LOBBY';
    room.collectedIds.clear();
    room.finishOrder = [];
    for (const p of room.players.values()) {
      p.finished = false;
      p.finishRank = null;
      const targetSession = sessionsById.get(p.id);
      if (targetSession) {
        sendJsonToSession(targetSession, serializeRoom(room, p.id));
      }
    }
    broadcastRoomsDirectory();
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
  }
}

function drainSessionQueue(session: ClientSession): unknown[] {
  if (session.queue.length === 0) return [];
  const rawList = session.queue.splice(0, session.queue.length);
  return rawList.map((r) => JSON.parse(r) as unknown);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    let onlinePlayers = 0;
    for (const room of rooms.values()) {
      onlinePlayers += room.players.size;
    }
    for (const hRoom of horrorRooms.values()) {
      onlinePlayers += hRoom.players.size;
    }
    res.json({
      ok: true,
      activeRooms: rooms.size + horrorRooms.size,
      bunnyRoomsCount: rooms.size,
      horrorRoomsCount: horrorRooms.size,
      onlinePlayers,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const data = getPublicRoomsPayload();
    res.json({
      bunnyRooms: data.bunnyRooms,
      horrorRooms: data.horrorRooms,
    });
  });

  // HTTPS Multiplayer Fallback API (automatic fallback when WebSockets are blocked by proxies/firewalls)
  app.post('/api/mp/connect', (_req, res) => {
    const clientId = crypto.randomUUID();
    const session: ClientSession = {
      id: clientId,
      transport: 'http',
      roomKind: null,
      roomCode: null,
      isAlive: true,
      lastSeenAt: Date.now(),
      lastChatAt: 0,
      queue: [],
      waiters: [],
    };
    sessionsById.set(clientId, session);
    res.json({
      ok: true,
      clientId,
      rooms: getPublicRoomsPayload(),
    });
  });

  app.post('/api/mp/send', (req, res) => {
    const body = (req.body ?? {}) as { clientId?: unknown; message?: unknown };
    if (typeof body.clientId !== 'string') {
      res.status(400).json({ ok: false, error: 'missing_client_id' });
      return;
    }
    const session = sessionsById.get(body.clientId);
    if (!session || session.transport !== 'http') {
      res.status(404).json({ ok: false, error: 'session_expired' });
      return;
    }

    if (body.message && typeof body.message === 'object' && !Array.isArray(body.message)) {
      handleClientMessage(session, body.message as Record<string, unknown>);
    }

    res.json({
      ok: true,
      events: drainSessionQueue(session),
    });
  });

  app.get('/api/mp/poll', (req, res) => {
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId : '';
    const session = sessionsById.get(clientId);
    if (!session || session.transport !== 'http') {
      res.status(404).json({ ok: false, error: 'session_expired' });
      return;
    }

    session.lastSeenAt = Date.now();
    if (session.queue.length > 0) {
      res.json({ ok: true, events: drainSessionQueue(session) });
      return;
    }

    let settled = false;
    let timer: NodeJS.Timeout | null = null;

    const resolvePoll = (rawEvents: string[]) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (!res.headersSent) {
        res.json({
          ok: true,
          events: rawEvents.map((r) => JSON.parse(r) as unknown),
        });
      }
    };

    session.waiters.push(resolvePoll);
    timer = setTimeout(() => {
      const idx = session.waiters.indexOf(resolvePoll);
      if (idx >= 0) session.waiters.splice(idx, 1);
      resolvePoll([]);
    }, 12000);

    req.on('close', () => {
      const idx = session.waiters.indexOf(resolvePoll);
      if (idx >= 0) session.waiters.splice(idx, 1);
      if (timer) clearTimeout(timer);
      settled = true;
    });
  });

  app.post('/api/mp/disconnect', (req, res) => {
    const body = (req.body ?? {}) as { clientId?: unknown };
    if (typeof body.clientId === 'string') {
      const session = sessionsById.get(body.clientId);
      if (session) {
        removePlayerFromCurrentRoom(session);
        for (const w of session.waiters) w([]);
        session.waiters = [];
        sessionsById.delete(session.id);
      }
    }
    res.json({ ok: true });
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
    const session: ClientSession = {
      id: playerId,
      transport: 'ws',
      ws,
      roomKind: null,
      roomCode: null,
      isAlive: true,
      lastSeenAt: Date.now(),
      lastChatAt: 0,
      queue: [],
      waiters: [],
    };
    sessionsById.set(playerId, session);
    sendJsonToSession(session, getPublicRoomsPayload());

    ws.on('pong', () => {
      session.isAlive = true;
      session.lastSeenAt = Date.now();
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }
      handleClientMessage(session, msg);
    });

    ws.on('close', () => {
      removePlayerFromCurrentRoom(session);
      sessionsById.delete(session.id);
    });
  });

  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    for (const session of Array.from(sessionsById.values())) {
      if (session.transport === 'ws' && session.ws) {
        if (!session.isAlive) {
          session.ws.terminate();
          continue;
        }
        session.isAlive = false;
        session.ws.ping();
      } else if (session.transport === 'http') {
        if (now - session.lastSeenAt > 35000) {
          removePlayerFromCurrentRoom(session);
          for (const w of session.waiters) w([]);
          session.waiters = [];
          sessionsById.delete(session.id);
        }
      }
    }
  }, 15000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
