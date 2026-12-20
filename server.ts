import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  registerSocialNetworkRoutes,
  type ExtendedSocialStore,
  type SocialUserRecord,
} from './server/socialNetwork';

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
  openedContainers: Set<string>;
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
        openedContainers: new Set(),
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
    openedContainers: Array.from(room.openedContainers),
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
  hRoom.openedContainers.clear();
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
        openedContainers: new Set(),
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
      hRoom.openedContainers.clear();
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

    if (msg.type === 'horror:open_container') {
      if (typeof msg.containerId !== 'string' || msg.containerId.length > 40) return;
      if (hRoom.openedContainers.has(msg.containerId)) return;
      hRoom.openedContainers.add(msg.containerId);
      broadcastRoom(hRoom, {
        type: 'horror:container_opened',
        containerId: msg.containerId,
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

// =========================================================================
// Social Accounts, Friends, Requests & Real-Time Direct Messaging Store
// =========================================================================
const DATA_DIR = path.resolve(__dirname, '.data');
const SOCIAL_STORE_PATH = path.resolve(DATA_DIR, 'social-store.json');
const SESSION_SECRET_PATH = path.resolve(DATA_DIR, 'session-secret');
if (
  !SOCIAL_STORE_PATH.startsWith(DATA_DIR + path.sep) ||
  !SESSION_SECRET_PATH.startsWith(DATA_DIR + path.sep)
) {
  throw new Error('Invalid store path resolution');
}

function loadOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const existing = fs.readFileSync(SESSION_SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_PATH, fresh, { encoding: 'utf8', mode: 0o600 });
    return fresh;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SIGNING_SECRET = loadOrCreateSessionSecret();

const AVATAR_COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#a78bfa', '#fb7185', '#22d3ee'];
const USERNAME_REGEX = /^[a-zA-Z0-9._\-\u0600-\u06FF]{3,20}$/;

function normalizeUsernameInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .toLowerCase();
}

type StoredUser = SocialUserRecord;

interface StoredFriendRequest {
  fromId: string;
  toId: string;
  createdAt: number;
}

interface StoredGameInvite {
  game: 'bunny' | 'horror';
  roomCode: string;
}

interface StoredDirectMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  invite?: StoredGameInvite;
  createdAt: number;
  readAt: number | null;
}

type SocialStoreData = ExtendedSocialStore;

const socialStore: SocialStoreData = {
  users: [],
  friendRequests: [],
  friendships: [],
  messages: [],
  posts: [],
  follows: [],
  blocks: [],
  notifications: [],
  reports: [],
};

const userLastActiveAt = new Map<string, number>();
const revokedTokenSignatures = new Set<string>();
const socialQueueByUser = new Map<string, Array<Record<string, unknown>>>();
const socialWaitersByUser = new Map<string, Array<(events: Array<Record<string, unknown>>) => void>>();

function loadSocialStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SOCIAL_STORE_PATH)) {
      const raw = fs.readFileSync(SOCIAL_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SocialStoreData>;
      if (Array.isArray(parsed.users)) socialStore.users = parsed.users;
      if (Array.isArray(parsed.friendRequests)) socialStore.friendRequests = parsed.friendRequests;
      if (Array.isArray(parsed.friendships)) socialStore.friendships = parsed.friendships;
      if (Array.isArray(parsed.messages)) socialStore.messages = parsed.messages;
      if (Array.isArray(parsed.posts)) socialStore.posts = parsed.posts;
      if (Array.isArray(parsed.follows)) socialStore.follows = parsed.follows;
      if (Array.isArray(parsed.blocks)) socialStore.blocks = parsed.blocks;
      if (Array.isArray(parsed.notifications)) socialStore.notifications = parsed.notifications;
      if (Array.isArray(parsed.reports)) socialStore.reports = parsed.reports;
      if (typeof parsed.adminPasscodeHash === 'string') {
        socialStore.adminPasscodeHash = parsed.adminPasscodeHash;
      }
    }
  } catch (err) {
    console.warn('Could not load social store:', err);
  }
}

let saveStoreTimer: NodeJS.Timeout | null = null;
function scheduleSaveSocialStore() {
  if (saveStoreTimer) return;
  saveStoreTimer = setTimeout(() => {
    saveStoreTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpPath = path.resolve(DATA_DIR, `social-store.${crypto.randomUUID()}.tmp`);
      if (!tmpPath.startsWith(DATA_DIR + path.sep)) return;
      fs.writeFileSync(tmpPath, JSON.stringify(socialStore), 'utf8');
      fs.renameSync(tmpPath, SOCIAL_STORE_PATH);
    } catch (err) {
      console.warn('Failed saving social store:', err);
    }
  }, 150);
}

loadSocialStore();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function issueAuthToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      jti: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string): StoredUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64 || revokedTokenSignatures.has(sigB64)) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.exp || decoded.exp < Date.now()) return null;
    const found = socialStore.users.find((u) => u.id === decoded.uid) ?? null;
    if (found) userLastActiveAt.set(found.id, Date.now());
    return found;
  } catch {
    return null;
  }
}

function extractBearerUser(req: Request): StoredUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  return verifyAuthToken(token);
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  return req.secure || (typeof proto === 'string' && proto.split(',')[0].trim() === 'https');
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const secure = isHttpsRequest(req);
  const attrs = [
    `bibich_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 7}`,
    secure ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const secure = isHttpsRequest(req);
  const attrs = [
    'bibich_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function isUserOnline(userId: string): boolean {
  const last = userLastActiveAt.get(userId) ?? 0;
  return Date.now() - last < 45000;
}

function publicUserView(u: StoredUser) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatarColor: u.avatarColor,
    online: isUserOnline(u.id),
    age: u.age,
    bio: u.bio,
    avatarUrl: u.avatarUrl,
    coverUrl: u.coverUrl,
    coverTheme: u.coverTheme,
    verified: u.verified,
    authProvider: u.authProvider,
    banned: u.banned,
  };
}

function pairKey(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function isBlockedBetween(a: string, b: string): boolean {
  return socialStore.blocks.some(
    ([x, y]) => (x === a && y === b) || (x === b && y === a)
  );
}

function areFriends(a: string, b: string): boolean {
  const [x, y] = pairKey(a, b);
  return socialStore.friendships.some(([f1, f2]) => f1 === x && f2 === y);
}

function getFriendIds(userId: string): string[] {
  const ids: string[] = [];
  for (const [a, b] of socialStore.friendships) {
    if (a === userId) ids.push(b);
    else if (b === userId) ids.push(a);
  }
  return ids;
}

function pushSocialEvent(userId: string, event: Record<string, unknown>) {
  const waiters = socialWaitersByUser.get(userId);
  if (waiters && waiters.length > 0) {
    const current = waiters.splice(0, waiters.length);
    for (const cb of current) cb([event]);
    return;
  }
  const q = socialQueueByUser.get(userId) ?? [];
  q.push(event);
  if (q.length > 80) q.shift();
  socialQueueByUser.set(userId, q);
}

function buildUserOverview(user: StoredUser) {
  const friendSet = new Set(getFriendIds(user.id));
  const peerIds = new Set(friendSet);
  for (const m of socialStore.messages) {
    if (m.fromId === user.id && !isBlockedBetween(user.id, m.toId)) peerIds.add(m.toId);
    if (m.toId === user.id && !isBlockedBetween(user.id, m.fromId)) peerIds.add(m.fromId);
  }
  const friends = Array.from(peerIds)
    .map((fid) => {
      const fu = socialStore.users.find((u) => u.id === fid);
      if (!fu || fu.banned) return null;
      const thread = socialStore.messages.filter(
        (m) => (m.fromId === user.id && m.toId === fid) || (m.fromId === fid && m.toId === user.id)
      );
      const lastMessage = thread.length > 0 ? thread[thread.length - 1] : null;
      const unreadCount = thread.filter((m) => m.toId === user.id && m.readAt === null).length;
      return {
        ...publicUserView(fu),
        lastMessage,
        unreadCount,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => (b.lastMessage?.createdAt ?? 0) - (a.lastMessage?.createdAt ?? 0));

  const incomingRequests = socialStore.friendRequests
    .filter((r) => r.toId === user.id)
    .map((r) => {
      const from = socialStore.users.find((u) => u.id === r.fromId);
      return from ? { from: publicUserView(from), createdAt: r.createdAt } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const outgoingRequests = socialStore.friendRequests
    .filter((r) => r.fromId === user.id)
    .map((r) => {
      const to = socialStore.users.find((u) => u.id === r.toId);
      return to ? { to: publicUserView(to), createdAt: r.createdAt } : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return {
    user: publicUserView(user),
    friends,
    incomingRequests,
    outgoingRequests,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawUsername = normalizeUsernameInput(body.username);
    const rawDisplay = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_REGEX.test(rawUsername)) {
      res.status(400).json({
        ok: false,
        error: 'اسم المستخدم يجب أن يكون 3–20 حرفاً (أحرف عربية أو إنجليزية أو أرقام أو . _ - فقط).',
      });
      return;
    }
    const displayName = (rawDisplay || rawUsername).slice(0, 24);
    if (displayName.length < 2) {
      res.status(400).json({ ok: false, error: 'الاسم الظاهر يجب أن يكون حرفين على الأقل.' });
      return;
    }
    if (password.length < 6 || password.length > 72) {
      res.status(400).json({ ok: false, error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
      return;
    }

    if (socialStore.users.some((u) => u.username === rawUsername)) {
      res.status(409).json({ ok: false, error: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر أو سجّل الدخول.' });
      return;
    }

    const rawColor = typeof body.avatarColor === 'string' ? body.avatarColor.trim() : '';
    const avatarColor = /^#[0-9a-fA-F]{6}$/.test(rawColor)
      ? rawColor
      : AVATAR_COLORS[socialStore.users.length % AVATAR_COLORS.length];
    const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 240) : undefined;
    const rawAge = body.age !== undefined && body.age !== '' && body.age !== null ? Number(body.age) : NaN;
    const age = Number.isInteger(rawAge) && rawAge >= 5 && rawAge <= 120 ? rawAge : undefined;

    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      username: rawUsername,
      displayName,
      passwordHash: hashPassword(password),
      avatarColor,
      authProvider: 'local',
      ...(bio ? { bio } : {}),
      ...(age !== undefined ? { age } : {}),
      createdAt: Date.now(),
    };
    socialStore.users.push(newUser);
    userLastActiveAt.set(newUser.id, Date.now());
    scheduleSaveSocialStore();

    const token = issueAuthToken(newUser.id);
    setSessionCookie(req, res, token);
    res.status(201).json({ ok: true, token, ...buildUserOverview(newUser) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawIdentifier = typeof body.username === 'string' ? body.username.trim() : '';
    const rawUsername = normalizeUsernameInput(rawIdentifier);
    const emailCandidate = rawIdentifier.toLowerCase();
    const phoneCandidate = rawIdentifier.replace(/[\s\-()]/g, '');
    const normalizedPhone = phoneCandidate.startsWith('+') ? phoneCandidate : `+${phoneCandidate}`;
    const password = typeof body.password === 'string' ? body.password : '';

    const found = socialStore.users.find(
      (u) =>
        u.username === rawUsername ||
        (emailCandidate && u.email?.toLowerCase() === emailCandidate) ||
        (phoneCandidate.length >= 7 && (u.phone === phoneCandidate || u.phone === normalizedPhone))
    );
    if (!found || !verifyPassword(password, found.passwordHash)) {
      res.status(401).json({ ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' });
      return;
    }
    if (found.banned) {
      res.status(403).json({ ok: false, error: 'تم تعليق هذا الحساب من قِبل الإدارة.' });
      return;
    }

    userLastActiveAt.set(found.id, Date.now());
    const token = issueAuthToken(found.id);
    setSessionCookie(req, res, token);
    res.json({ ok: true, token, ...buildUserOverview(found) });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const token = header.slice(7).trim();
      const parts = token.split('.');
      if (parts[1]) revokedTokenSignatures.add(parts[1]);
    }
    const cookieTok = parseCookies(req).bibich_session;
    if (cookieTok) {
      const parts = cookieTok.split('.');
      if (parts[1]) revokedTokenSignatures.add(parts[1]);
    }
    const user = extractBearerUser(req);
    if (user) {
      userLastActiveAt.delete(user.id);
      const waiters = socialWaitersByUser.get(user.id);
      if (waiters) {
        for (const cb of waiters) cb([]);
        socialWaitersByUser.delete(user.id);
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    let user = extractBearerUser(req);
    let restoredToken: string | undefined;
    if (!user) {
      const cookieTok = parseCookies(req).bibich_session;
      if (cookieTok) {
        const fromCookie = verifyAuthToken(cookieTok);
        if (fromCookie) {
          user = fromCookie;
          restoredToken = issueAuthToken(fromCookie.id);
          setSessionCookie(req, res, restoredToken);
        }
      }
    }
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    res.json({
      ok: true,
      ...(restoredToken ? { token: restoredToken } : {}),
      ...buildUserOverview(user),
    });
  });

  app.get('/api/users/search', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'سجّل دخولك أولاً للبحث عن الأصدقاء.' });
      return;
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const results = socialStore.users
      .filter((u) => {
        if (u.id === user.id) return false;
        if (!q) return true;
        return u.username.includes(q) || u.displayName.toLowerCase().includes(q);
      })
      .slice(0, 15)
      .map((u) => {
        let relation: 'none' | 'friend' | 'incoming' | 'outgoing' = 'none';
        if (areFriends(user.id, u.id)) {
          relation = 'friend';
        } else if (socialStore.friendRequests.some((r) => r.fromId === u.id && r.toId === user.id)) {
          relation = 'incoming';
        } else if (socialStore.friendRequests.some((r) => r.fromId === user.id && r.toId === u.id)) {
          relation = 'outgoing';
        }
        return { ...publicUserView(u), relation };
      });
    res.json({ ok: true, results });
  });

  app.post('/api/friends/request', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const body = (req.body ?? {}) as { targetUserId?: unknown };
    const targetId = typeof body.targetUserId === 'string' ? body.targetUserId : '';
    const target = socialStore.users.find((u) => u.id === targetId);
    if (!target || target.id === user.id) {
      res.status(400).json({ ok: false, error: 'المستخدم غير صالح.' });
      return;
    }
    if (areFriends(user.id, target.id)) {
      res.json({ ok: true, status: 'already_friends' });
      return;
    }

    // If reverse request already exists, accept automatically!
    const reverseIdx = socialStore.friendRequests.findIndex(
      (r) => r.fromId === target.id && r.toId === user.id
    );
    if (reverseIdx >= 0) {
      socialStore.friendRequests.splice(reverseIdx, 1);
      socialStore.friendships.push(pairKey(user.id, target.id));
      scheduleSaveSocialStore();
      pushSocialEvent(target.id, { type: 'friend:accepted', by: publicUserView(user) });
      pushSocialEvent(user.id, { type: 'friend:accepted', by: publicUserView(target) });
      res.json({ ok: true, status: 'accepted' });
      return;
    }

    const exists = socialStore.friendRequests.some(
      (r) => r.fromId === user.id && r.toId === target.id
    );
    if (!exists) {
      socialStore.friendRequests.push({ fromId: user.id, toId: target.id, createdAt: Date.now() });
      scheduleSaveSocialStore();
      pushSocialEvent(target.id, { type: 'friend:request', from: publicUserView(user) });
    }
    res.json({ ok: true, status: 'requested' });
  });

  app.post('/api/friends/respond', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const body = (req.body ?? {}) as { fromUserId?: unknown; action?: unknown };
    const fromId = typeof body.fromUserId === 'string' ? body.fromUserId : '';
    const action = body.action === 'accept' ? 'accept' : body.action === 'decline' ? 'decline' : null;
    if (!fromId || !action) {
      res.status(400).json({ ok: false, error: 'طلب غير صالح.' });
      return;
    }
    const idx = socialStore.friendRequests.findIndex(
      (r) => r.fromId === fromId && r.toId === user.id
    );
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'طلب الصداقة غير موجود.' });
      return;
    }
    socialStore.friendRequests.splice(idx, 1);
    if (action === 'accept' && !areFriends(user.id, fromId)) {
      socialStore.friendships.push(pairKey(user.id, fromId));
      pushSocialEvent(fromId, { type: 'friend:accepted', by: publicUserView(user) });
    }
    scheduleSaveSocialStore();
    res.json({ ok: true, ...buildUserOverview(user) });
  });

  app.delete('/api/friends/:friendId', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const friendId = req.params.friendId;
    const [x, y] = pairKey(user.id, friendId);
    socialStore.friendships = socialStore.friendships.filter(([a, b]) => !(a === x && b === y));
    scheduleSaveSocialStore();
    pushSocialEvent(friendId, { type: 'friend:removed', byId: user.id });
    res.json({ ok: true, ...buildUserOverview(user) });
  });

  app.get('/api/dm/messages', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const friendId = typeof req.query.friendId === 'string' ? req.query.friendId : '';
    const targetUser = socialStore.users.find((u) => u.id === friendId);
    if (!friendId || !targetUser || isBlockedBetween(user.id, friendId)) {
      res.status(403).json({ ok: false, error: 'تعذر عرض هذه المحادثة.' });
      return;
    }
    let changed = false;
    const now = Date.now();
    const list = socialStore.messages
      .filter((m) => (m.fromId === user.id && m.toId === friendId) || (m.fromId === friendId && m.toId === user.id))
      .slice(-100);
    for (const m of list) {
      if (m.toId === user.id && m.readAt === null) {
        m.readAt = now;
        changed = true;
      }
    }
    if (changed) scheduleSaveSocialStore();
    res.json({ ok: true, messages: list });
  });

  app.post('/api/dm/send', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    if (user.banned) {
      res.status(403).json({ ok: false, error: 'حسابك معلّق.' });
      return;
    }
    const body = (req.body ?? {}) as {
      toUserId?: unknown;
      text?: unknown;
      invite?: { game?: unknown; roomCode?: unknown };
    };
    const toUserId = typeof body.toUserId === 'string' ? body.toUserId : '';
    const targetUser = socialStore.users.find((u) => u.id === toUserId);
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : '';
    if (!toUserId || !targetUser || toUserId === user.id || isBlockedBetween(user.id, toUserId)) {
      res.status(403).json({ ok: false, error: 'تعذر إرسال الرسالة لهذا المستخدم.' });
      return;
    }

    let invite: StoredGameInvite | undefined;
    if (body.invite && typeof body.invite === 'object') {
      const game = body.invite.game === 'horror' ? 'horror' : body.invite.game === 'bunny' ? 'bunny' : null;
      const roomCode =
        typeof body.invite.roomCode === 'string'
          ? body.invite.roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
          : '';
      if (game && roomCode.length >= 4) {
        invite = { game, roomCode };
      }
    }

    if (!text && !invite) {
      res.status(400).json({ ok: false, error: 'الرسالة فارغة.' });
      return;
    }

    const msg: StoredDirectMessage = {
      id: crypto.randomUUID(),
      fromId: user.id,
      toId: toUserId,
      text: text || `دعوة للانضمام إلى غرفة #${invite?.roomCode}`,
      invite,
      createdAt: Date.now(),
      readAt: null,
    };
    socialStore.messages.push(msg);
    if (socialStore.messages.length > 4000) {
      socialStore.messages.splice(0, socialStore.messages.length - 4000);
    }
    socialStore.notifications.push({
      id: crypto.randomUUID(),
      userId: toUserId,
      fromUserId: user.id,
      type: 'dm',
      text: `رسالة خاصة جديدة من ${user.displayName}`,
      readAt: null,
      createdAt: Date.now(),
    });
    scheduleSaveSocialStore();

    pushSocialEvent(toUserId, { type: 'dm:new', message: msg, from: publicUserView(user) });
    res.status(201).json({ ok: true, message: msg });
  });

  app.get('/api/social/poll', (req: Request, res: Response) => {
    const user = extractBearerUser(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'unauthorized' });
      return;
    }
    const q = socialQueueByUser.get(user.id);
    if (q && q.length > 0) {
      const drained = q.splice(0, q.length);
      res.json({ ok: true, events: drained });
      return;
    }

    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    const waiters = socialWaitersByUser.get(user.id) ?? [];
    socialWaitersByUser.set(user.id, waiters);

    const resolvePoll = (events: Array<Record<string, unknown>>) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (!res.headersSent) res.json({ ok: true, events });
    };

    waiters.push(resolvePoll);
    timer = setTimeout(() => {
      const list = socialWaitersByUser.get(user.id);
      if (list) {
        const idx = list.indexOf(resolvePoll);
        if (idx >= 0) list.splice(idx, 1);
      }
      resolvePoll([]);
    }, 10000);

    req.on('close', () => {
      const list = socialWaitersByUser.get(user.id);
      if (list) {
        const idx = list.indexOf(resolvePoll);
        if (idx >= 0) list.splice(idx, 1);
      }
      if (timer) clearTimeout(timer);
      settled = true;
    });
  });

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

  // Register BIBICH SOCIAL routes (uploads, media Range streaming, feeds, follows, notifications, OAuth, moderation)
  registerSocialNetworkRoutes(app, {
    dataDir: DATA_DIR,
    sessionSecret: SESSION_SIGNING_SECRET,
    store: socialStore,
    avatarColors: AVATAR_COLORS,
    usernameRegex: USERNAME_REGEX,
    normalizeUsername: normalizeUsernameInput,
    scheduleSave: scheduleSaveSocialStore,
    hashPassword,
    verifyPassword,
    issueAuthToken,
    extractBearerUser,
    setSessionCookie,
    parseCookies,
    publicUserView,
    buildUserOverview,
    pushSocialEvent,
    markUserActive: (userId: string) => userLastActiveAt.set(userId, Date.now()),
    isBlockedBetween,
  });

  // Always return JSON for /api/* 404s and JSON parse/server errors so clients never receive HTML on API calls
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'نقطة الاتصال غير موجودة.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: (err?: unknown) => void) => {
    if (req.path.startsWith('/api')) {
      console.error('API Error:', err);
      res.status(400).json({ ok: false, error: 'تعذر معالجة الطلب على السيرفر، تأكد من صحة البيانات.' });
      return;
    }
    next(err);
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
        if (now - session.lastSeenAt > 60000) {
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
