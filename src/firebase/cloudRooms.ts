import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  arrayUnion,
} from 'firebase/firestore';
import { auth, db, logFirestoreError, OperationType } from './config';
import type { BunnyJoinPayload, OnlinePlayer, PublicBunnyRoom, ServerEvent } from '../game/multiplayer';
import type {
  HorrorClientMessage,
  HorrorDifficulty,
  HorrorOnlinePlayer,
  HorrorServerEvent,
  MonsterAIState,
  PublicHorrorRoom,
} from '../horror/types';
import type { OutfitId, WorldId } from '../game/types';

const CLOUD_MOVE_THROTTLE_MS = 380;
const SURVIVOR_COLORS = ['#38BDF8', '#F59E0B', '#34D399', '#A78BFA', '#FB7185', '#2DD4BF'];

function makeRoomCode(prefix: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = prefix;
  while (out.length < 6) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out.slice(0, 6);
}

function sanitizeRoomCode(raw?: string, fallbackPrefix = 'RM'): string {
  const cleaned = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return cleaned.length >= 4 ? cleaned : makeRoomCode(fallbackPrefix);
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function pickColor(uid: string): string {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) >>> 0;
  return SURVIVOR_COLORS[h % SURVIVOR_COLORS.length];
}

function randomMsgId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// ===========================================================================
// 2D Bunny Worlds Cloud Room Client (Firestore real-time)
// ===========================================================================
export class CloudBunnyRoomSession {
  private roomCode: string | null = null;
  private hostId = '';
  private worldId: WorldId = 'forest';
  private levelNumber = 1;
  private status: 'LOBBY' | 'RACING' = 'LOBBY';
  private playerName = 'لاعب';
  private outfit: OutfitId = 'classic';
  private unsubs: Array<() => void> = [];
  private dirUnsub: (() => void) | null = null;
  private lastMoveAt = 0;
  private lastSentX = NaN;
  private lastSentY = NaN;
  private seenMessages = new Set<string>();
  private knownCollected = new Set<string>();
  private playersMap = new Map<string, OnlinePlayer>();

  constructor(
    private onEvent: (ev: ServerEvent) => void,
    private onConnectionChange: (connected: boolean) => void
  ) {}

  watchDirectory() {
    this.stopDirectory();
    const q = query(collection(db, 'bunnyRooms'), where('isPublic', '==', true), limit(25));
    this.dirUnsub = onSnapshot(
      q,
      (snap) => {
        const list: PublicBunnyRoom[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            code: String(data.code || d.id),
            serverName: typeof data.serverName === 'string' ? data.serverName : undefined,
            persistent: true,
            hostName: String(data.hostName || 'مضيف'),
            worldId: (data.worldId as WorldId) || 'forest',
            levelNumber: typeof data.levelNumber === 'number' ? data.levelNumber : 1,
            status: data.status === 'RACING' ? 'RACING' : 'LOBBY',
            playerCount: typeof data.playerCount === 'number' ? data.playerCount : 1,
            maxPlayers: typeof data.maxPlayers === 'number' ? data.maxPlayers : 8,
          };
        });
        this.onConnectionChange(true);
        this.onEvent({ type: 'rooms:listed', bunnyRooms: list, horrorRooms: [] });
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'bunnyRooms')
    );
  }

  private stopDirectory() {
    if (this.dirUnsub) {
      this.dirUnsub();
      this.dirUnsub = null;
    }
  }

  async join(payload: BunnyJoinPayload): Promise<boolean> {
    const me = auth.currentUser;
    if (!me) return false;

    this.leaveRoomOnly();
    this.playerName = (payload.name || me.displayName || 'أرنب').trim().slice(0, 40);
    this.outfit = payload.outfit || 'classic';
    this.worldId = payload.worldId || 'forest';
    this.levelNumber = payload.levelNumber || 1;

    let code = sanitizeRoomCode(payload.roomCode, 'BN');
    if (payload.quickMatch && !payload.roomCode) {
      code = 'SRV1';
    }

    const roomRef = doc(db, 'bunnyRooms', code);
    try {
      const snap = await getDoc(roomRef);
      if (!snap.exists()) {
        this.hostId = me.uid;
        await setDoc(roomRef, {
          code,
          serverName: `سيرفر الأرنب #${code}`.slice(0, 48),
          hostId: me.uid,
          hostName: this.playerName,
          worldId: this.worldId,
          levelNumber: this.levelNumber,
          status: 'LOBBY',
          isPublic: payload.isPublic !== false,
          collectedIds: [],
          playerCount: 1,
          maxPlayers: 8,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const d = snap.data();
        this.hostId = String(d.hostId || me.uid);
        this.worldId = (d.worldId as WorldId) || this.worldId;
        this.levelNumber = typeof d.levelNumber === 'number' ? d.levelNumber : this.levelNumber;
        this.status = d.status === 'RACING' ? 'RACING' : 'LOBBY';
      }

      const selfPlayerRef = doc(db, 'bunnyRooms', code, 'players', me.uid);
      await setDoc(selfPlayerRef, {
        id: me.uid,
        name: this.playerName,
        outfit: this.outfit,
        x: 120,
        y: 360,
        vx: 0,
        vy: 0,
        facing: 1,
        onGround: true,
        walkPhase: 0,
        carrots: 0,
        gold: 0,
        finished: false,
        finishRank: null,
        speaking: false,
        updatedAt: serverTimestamp(),
      });

      this.roomCode = code;
      this.onConnectionChange(true);
      this.subscribeRoom(code, me.uid);
      return true;
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `bunnyRooms/${code}`);
      this.onEvent({ type: 'error', message: 'تعذر دخول غرفة الأرنب السحابية.' });
      return false;
    }
  }

  private subscribeRoom(code: string, selfId: string) {
    let initialStateEmitted = false;
    const roomRef = doc(db, 'bunnyRooms', code);

    this.unsubs.push(
      onSnapshot(
        roomRef,
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          const prevStatus = this.status;
          this.hostId = String(d.hostId || this.hostId);
          this.worldId = (d.worldId as WorldId) || this.worldId;
          this.levelNumber = typeof d.levelNumber === 'number' ? d.levelNumber : this.levelNumber;
          this.status = d.status === 'RACING' ? 'RACING' : 'LOBBY';
          const collected = Array.isArray(d.collectedIds) ? (d.collectedIds as string[]) : [];
          collected.forEach((id) => {
            if (!this.knownCollected.has(id)) {
              this.knownCollected.add(id);
              if (initialStateEmitted) {
                this.onEvent({
                  type: 'item:collected',
                  itemId: id,
                  itemType: id.includes('gold') ? 'gold' : 'carrot',
                  playerId: '',
                  carrots: 0,
                  gold: 0,
                });
              }
            }
          });

          if (!initialStateEmitted) {
            initialStateEmitted = true;
            this.onEvent({
              type: 'room:state',
              selfId,
              roomCode: code,
              serverName: typeof d.serverName === 'string' ? d.serverName : undefined,
              persistent: true,
              hostId: this.hostId,
              worldId: this.worldId,
              levelNumber: this.levelNumber,
              status: this.status,
              isPublic: Boolean(d.isPublic),
              collectedIds: collected,
              players: Array.from(this.playersMap.values()),
            });
          } else if (prevStatus !== this.status && this.status === 'RACING') {
            this.onEvent({
              type: 'room:started',
              worldId: this.worldId,
              levelNumber: this.levelNumber,
              players: Array.from(this.playersMap.values()),
            });
          }
        },
        (err) => logFirestoreError(err, OperationType.GET, `bunnyRooms/${code}`)
      )
    );

    this.unsubs.push(
      onSnapshot(
        collection(db, 'bunnyRooms', code, 'players'),
        (snap) => {
          const nextIds = new Set<string>();
          snap.docs.forEach((pd) => {
            const d = pd.data();
            const p: OnlinePlayer = {
              id: pd.id,
              name: String(d.name || 'لاعب'),
              outfit: (d.outfit as OutfitId) || 'classic',
              x: Number(d.x || 0),
              y: Number(d.y || 0),
              vx: Number(d.vx || 0),
              vy: Number(d.vy || 0),
              facing: d.facing === -1 ? -1 : 1,
              onGround: Boolean(d.onGround),
              walkPhase: Number(d.walkPhase || 0),
              carrots: Number(d.carrots || 0),
              gold: Number(d.gold || 0),
              finished: Boolean(d.finished),
              finishRank: typeof d.finishRank === 'number' ? d.finishRank : null,
            };
            nextIds.add(p.id);
            const existed = this.playersMap.has(p.id);
            this.playersMap.set(p.id, p);
            if (!existed) {
              this.onEvent({ type: 'player:joined', player: p });
            } else if (p.id !== selfId) {
              this.onEvent({
                type: 'player:moved',
                playerId: p.id,
                x: p.x,
                y: p.y,
                vx: p.vx,
                vy: p.vy,
                facing: p.facing,
                onGround: p.onGround,
                walkPhase: p.walkPhase,
              });
            }
          });

          for (const existingId of Array.from(this.playersMap.keys())) {
            if (!nextIds.has(existingId)) {
              this.playersMap.delete(existingId);
              this.onEvent({ type: 'player:left', playerId: existingId, hostId: this.hostId });
            }
          }
        },
        (err) => logFirestoreError(err, OperationType.LIST, `bunnyRooms/${code}/players`)
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(collection(db, 'bunnyRooms', code, 'messages'), orderBy('createdAt', 'asc'), limit(60)),
        (snap) => {
          snap.docs.forEach((md) => {
            if (this.seenMessages.has(md.id)) return;
            this.seenMessages.add(md.id);
            const d = md.data();
            this.onEvent({
              type: 'chat:message',
              id: md.id,
              playerId: String(d.playerId || ''),
              senderName: String(d.senderName || 'لاعب'),
              text: String(d.text || ''),
              timestamp: tsToMs(d.createdAt),
            });
          });
        },
        (err) => logFirestoreError(err, OperationType.LIST, `bunnyRooms/${code}/messages`)
      )
    );
  }

  send(payload: Record<string, unknown>) {
    const me = auth.currentUser;
    if (!me || !this.roomCode) return;
    const code = this.roomCode;
    const roomRef = doc(db, 'bunnyRooms', code);
    const playerRef = doc(db, 'bunnyRooms', code, 'players', me.uid);
    const type = String(payload.type || '');

    if (type === 'player:move') {
      const now = performance.now();
      const x = Number(payload.x ?? 0);
      const y = Number(payload.y ?? 0);
      if (now - this.lastMoveAt < CLOUD_MOVE_THROTTLE_MS) return;
      if (Math.abs(x - this.lastSentX) < 1 && Math.abs(y - this.lastSentY) < 1) return;
      this.lastMoveAt = now;
      this.lastSentX = x;
      this.lastSentY = y;
      void updateDoc(playerRef, {
        x,
        y,
        vx: Number(payload.vx ?? 0),
        vy: Number(payload.vy ?? 0),
        facing: payload.facing === -1 ? -1 : 1,
        onGround: Boolean(payload.onGround),
        walkPhase: Number(payload.walkPhase ?? 0),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (type === 'room:start' && this.hostId === me.uid) {
      void updateDoc(roomRef, {
        status: 'RACING',
        worldId: (payload.worldId as WorldId) || this.worldId,
        levelNumber: Number(payload.levelNumber || this.levelNumber),
        collectedIds: [],
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (type === 'room:update_level' && this.hostId === me.uid) {
      void updateDoc(roomRef, {
        worldId: (payload.worldId as WorldId) || this.worldId,
        levelNumber: Number(payload.levelNumber || this.levelNumber),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (type === 'item:collect' && typeof payload.itemId === 'string') {
      void updateDoc(roomRef, {
        collectedIds: arrayUnion(payload.itemId),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (type === 'player:outfit' && typeof payload.outfit === 'string') {
      void updateDoc(playerRef, {
        outfit: payload.outfit,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (type === 'player:finish') {
      void updateDoc(playerRef, {
        finished: true,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (type === 'chat:send' && typeof payload.text === 'string' && payload.text.trim()) {
      void setDoc(doc(db, 'bunnyRooms', code, 'messages', randomMsgId()), {
        playerId: me.uid,
        senderName: this.playerName,
        text: payload.text.trim().slice(0, 240),
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  private leaveRoomOnly() {
    this.unsubs.forEach((fn) => fn());
    this.unsubs = [];
    const me = auth.currentUser;
    if (this.roomCode && me) {
      const code = this.roomCode;
      void deleteDoc(doc(db, 'bunnyRooms', code, 'players', me.uid)).catch(() => {});
    }
    this.roomCode = null;
    this.playersMap.clear();
    this.seenMessages.clear();
    this.knownCollected.clear();
  }

  disconnect() {
    this.stopDirectory();
    this.leaveRoomOnly();
    this.onConnectionChange(false);
  }
}

// ===========================================================================
// 3D Nightmare Mode Horror Cloud Room Client (Firestore real-time)
// ===========================================================================
export class CloudHorrorRoomSession {
  private roomCode: string | null = null;
  private hostId = '';
  private difficulty: HorrorDifficulty = 'normal';
  private status: 'LOBBY' | 'PLAYING' = 'LOBBY';
  private playerName = 'ناجٍ';
  private unsubs: Array<() => void> = [];
  private dirUnsub: (() => void) | null = null;
  private lastMoveAt = 0;
  private lastMonsterAt = 0;
  private seenMessages = new Set<string>();
  private knownCollected = new Set<string>();
  private knownDoors = new Set<string>();
  private knownContainers = new Set<string>();
  private generatorOn = false;
  private labOpened = false;
  private exitActivated = false;
  private playersMap = new Map<string, HorrorOnlinePlayer>();

  constructor(
    private onEvent: (ev: HorrorServerEvent) => void,
    private onConnectionChange: (connected: boolean) => void
  ) {}

  watchDirectory() {
    this.stopDirectory();
    const q = query(collection(db, 'horrorRooms'), where('isPublic', '==', true), limit(25));
    this.dirUnsub = onSnapshot(
      q,
      (snap) => {
        const list: PublicHorrorRoom[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            code: String(data.code || d.id),
            serverName: typeof data.serverName === 'string' ? data.serverName : undefined,
            persistent: true,
            hostName: String(data.hostName || 'مضيف'),
            difficulty: (data.difficulty as HorrorDifficulty) || 'normal',
            status: data.status === 'PLAYING' ? 'PLAYING' : 'LOBBY',
            playerCount: typeof data.playerCount === 'number' ? data.playerCount : 1,
            maxPlayers: typeof data.maxPlayers === 'number' ? data.maxPlayers : 8,
          };
        });
        this.onConnectionChange(true);
        this.onEvent({ type: 'rooms:listed', bunnyRooms: [], horrorRooms: list });
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'horrorRooms')
    );
  }

  private stopDirectory() {
    if (this.dirUnsub) {
      this.dirUnsub();
      this.dirUnsub = null;
    }
  }

  async join(payload: Extract<HorrorClientMessage, { type: 'horror:join' }>): Promise<boolean> {
    const me = auth.currentUser;
    if (!me) return false;

    this.leaveRoomOnly();
    this.playerName = (payload.name || me.displayName || 'ناجٍ').trim().slice(0, 40);
    this.difficulty = payload.difficulty || 'normal';

    let code = sanitizeRoomCode(payload.roomCode, 'HR');
    if (payload.quickMatch && !payload.roomCode) code = 'HRS1';

    const roomRef = doc(db, 'horrorRooms', code);
    try {
      const snap = await getDoc(roomRef);
      if (!snap.exists()) {
        this.hostId = me.uid;
        await setDoc(roomRef, {
          code,
          serverName: `سيرفر الرعب #${code}`.slice(0, 48),
          hostId: me.uid,
          hostName: this.playerName,
          difficulty: this.difficulty,
          status: 'LOBBY',
          isPublic: payload.isPublic !== false,
          collectedIds: [],
          unlockedDoors: [],
          openedContainers: [],
          generatorOn: false,
          labOpened: false,
          exitActivated: false,
          exitTimerEnd: null,
          playerCount: 1,
          maxPlayers: 8,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const d = snap.data();
        this.hostId = String(d.hostId || me.uid);
        this.difficulty = (d.difficulty as HorrorDifficulty) || this.difficulty;
        this.status = d.status === 'PLAYING' ? 'PLAYING' : 'LOBBY';
      }

      await setDoc(doc(db, 'horrorRooms', code, 'players', me.uid), {
        id: me.uid,
        name: this.playerName,
        color: pickColor(me.uid),
        x: 0,
        y: 1.7,
        z: 18,
        yaw: 0,
        pitch: 0,
        flashlightOn: true,
        crouching: false,
        caught: false,
        escaped: false,
        speaking: false,
        updatedAt: serverTimestamp(),
      });

      this.roomCode = code;
      this.onConnectionChange(true);
      this.subscribeRoom(code, me.uid);
      return true;
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `horrorRooms/${code}`);
      this.onEvent({ type: 'error', message: 'تعذر دخول غرفة الرعب السحابية.' });
      return false;
    }
  }

  private subscribeRoom(code: string, selfId: string) {
    let initialEmitted = false;
    const roomRef = doc(db, 'horrorRooms', code);

    this.unsubs.push(
      onSnapshot(
        roomRef,
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data();
          const prevStatus = this.status;
          this.hostId = String(d.hostId || this.hostId);
          this.difficulty = (d.difficulty as HorrorDifficulty) || this.difficulty;
          this.status = d.status === 'PLAYING' ? 'PLAYING' : 'LOBBY';

          const collected = Array.isArray(d.collectedIds) ? (d.collectedIds as string[]) : [];
          const doors = Array.isArray(d.unlockedDoors) ? (d.unlockedDoors as string[]) : [];
          const containers = Array.isArray(d.openedContainers) ? (d.openedContainers as string[]) : [];

          if (!initialEmitted) {
            initialEmitted = true;
            collected.forEach((id) => this.knownCollected.add(id));
            doors.forEach((id) => this.knownDoors.add(id));
            containers.forEach((id) => this.knownContainers.add(id));
            this.generatorOn = Boolean(d.generatorOn);
            this.labOpened = Boolean(d.labOpened);
            this.exitActivated = Boolean(d.exitActivated);

            this.onEvent({
              type: 'horror:room_state',
              selfId,
              roomCode: code,
              serverName: typeof d.serverName === 'string' ? d.serverName : undefined,
              persistent: true,
              hostId: this.hostId,
              difficulty: this.difficulty,
              status: this.status,
              isPublic: Boolean(d.isPublic),
              players: Array.from(this.playersMap.values()),
              collectedIds: collected,
              unlockedDoors: doors,
              openedContainers: containers,
              generatorOn: this.generatorOn,
              labOpened: this.labOpened,
              exitActivated: this.exitActivated,
              exitTimerEnd: typeof d.exitTimerEnd === 'number' ? d.exitTimerEnd : null,
            });
            return;
          }

          if (prevStatus !== this.status && this.status === 'PLAYING') {
            this.onEvent({
              type: 'horror:started',
              difficulty: this.difficulty,
              players: Array.from(this.playersMap.values()),
            });
          }

          collected.forEach((id) => {
            if (!this.knownCollected.has(id)) {
              this.knownCollected.add(id);
              this.onEvent({ type: 'horror:picked_up', itemId: id, playerId: '', playerName: '' });
            }
          });
          doors.forEach((id) => {
            if (!this.knownDoors.has(id)) {
              this.knownDoors.add(id);
              this.onEvent({ type: 'horror:door_unlocked', doorId: id });
            }
          });
          containers.forEach((id) => {
            if (!this.knownContainers.has(id)) {
              this.knownContainers.add(id);
              this.onEvent({ type: 'horror:container_opened', containerId: id });
            }
          });
          if (!this.generatorOn && d.generatorOn) {
            this.generatorOn = true;
            this.onEvent({ type: 'horror:generator_started', playerName: '' });
          }
          if (!this.labOpened && d.labOpened) {
            this.labOpened = true;
            this.onEvent({ type: 'horror:lab_opened', playerName: '' });
          }
          if (!this.exitActivated && d.exitActivated) {
            this.exitActivated = true;
            this.onEvent({
              type: 'horror:exit_started',
              timerEnd: typeof d.exitTimerEnd === 'number' ? d.exitTimerEnd : Date.now() + 90000,
            });
          }

          if (
            selfId !== this.hostId &&
            typeof d.monsterX === 'number' &&
            typeof d.monsterY === 'number' &&
            typeof d.monsterZ === 'number'
          ) {
            this.onEvent({
              type: 'horror:monster_synced',
              x: d.monsterX,
              y: d.monsterY,
              z: d.monsterZ,
              yaw: Number(d.monsterYaw || 0),
              aiState: (d.monsterAiState as MonsterAIState) || 'PATROL',
            });
          }
        },
        (err) => logFirestoreError(err, OperationType.GET, `horrorRooms/${code}`)
      )
    );

    this.unsubs.push(
      onSnapshot(
        collection(db, 'horrorRooms', code, 'players'),
        (snap) => {
          const nextIds = new Set<string>();
          snap.docs.forEach((pd) => {
            const d = pd.data();
            const p: HorrorOnlinePlayer = {
              id: pd.id,
              name: String(d.name || 'ناجٍ'),
              color: String(d.color || '#38BDF8'),
              x: Number(d.x || 0),
              y: Number(d.y || 1.7),
              z: Number(d.z || 18),
              yaw: Number(d.yaw || 0),
              hiding: Boolean(d.crouching),
              flashlightOn: Boolean(d.flashlightOn),
              alive: !Boolean(d.caught),
              escaped: Boolean(d.escaped),
            };
            nextIds.add(p.id);
            const existed = this.playersMap.has(p.id);
            this.playersMap.set(p.id, p);
            if (!existed) {
              this.onEvent({ type: 'horror:player_joined', player: p });
            } else if (p.id !== selfId) {
              this.onEvent({
                type: 'horror:player_moved',
                playerId: p.id,
                x: p.x,
                y: p.y,
                z: p.z,
                yaw: p.yaw,
                hiding: p.hiding,
                flashlightOn: p.flashlightOn,
                alive: p.alive,
                escaped: p.escaped,
              });
            }
          });
          for (const existingId of Array.from(this.playersMap.keys())) {
            if (!nextIds.has(existingId)) {
              this.playersMap.delete(existingId);
              this.onEvent({ type: 'horror:player_left', playerId: existingId, hostId: this.hostId });
            }
          }
        },
        (err) => logFirestoreError(err, OperationType.LIST, `horrorRooms/${code}/players`)
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(collection(db, 'horrorRooms', code, 'messages'), orderBy('createdAt', 'asc'), limit(60)),
        (snap) => {
          snap.docs.forEach((md) => {
            if (this.seenMessages.has(md.id)) return;
            this.seenMessages.add(md.id);
            const d = md.data();
            this.onEvent({
              type: 'chat:message',
              id: md.id,
              playerId: String(d.playerId || ''),
              senderName: String(d.senderName || 'ناجٍ'),
              text: String(d.text || ''),
              timestamp: tsToMs(d.createdAt),
            });
          });
        },
        (err) => logFirestoreError(err, OperationType.LIST, `horrorRooms/${code}/messages`)
      )
    );
  }

  send(msg: HorrorClientMessage) {
    const me = auth.currentUser;
    if (!me || !this.roomCode) return;
    const code = this.roomCode;
    const roomRef = doc(db, 'horrorRooms', code);
    const playerRef = doc(db, 'horrorRooms', code, 'players', me.uid);

    if (msg.type === 'horror:move') {
      const now = performance.now();
      if (now - this.lastMoveAt < CLOUD_MOVE_THROTTLE_MS) return;
      this.lastMoveAt = now;
      void updateDoc(playerRef, {
        x: msg.x,
        y: msg.y,
        z: msg.z,
        yaw: msg.yaw,
        pitch: 0,
        flashlightOn: msg.flashlightOn,
        crouching: msg.hiding,
        caught: !msg.alive,
        escaped: msg.escaped,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (msg.type === 'horror:monster_sync' && this.hostId === me.uid) {
      const now = performance.now();
      if (now - this.lastMonsterAt < 450) return;
      this.lastMonsterAt = now;
      void updateDoc(roomRef, {
        monsterX: msg.x,
        monsterY: msg.y,
        monsterZ: msg.z,
        monsterYaw: msg.yaw,
        monsterAiState: msg.aiState,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }

    if (msg.type === 'horror:start' && this.hostId === me.uid) {
      void updateDoc(roomRef, { status: 'PLAYING', updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:update_mode' && this.hostId === me.uid) {
      void updateDoc(roomRef, { difficulty: msg.difficulty, updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:back_to_lobby' && this.hostId === me.uid) {
      void updateDoc(roomRef, { status: 'LOBBY', updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:pickup') {
      void updateDoc(roomRef, { collectedIds: arrayUnion(msg.itemId), updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:unlock_door') {
      void updateDoc(roomRef, { unlockedDoors: arrayUnion(msg.doorId), updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:open_container') {
      void updateDoc(roomRef, { openedContainers: arrayUnion(msg.containerId), updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:generator_on') {
      void updateDoc(roomRef, { generatorOn: true, updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:lab_open') {
      void updateDoc(roomRef, { labOpened: true, updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:activate_exit') {
      void updateDoc(roomRef, {
        exitActivated: true,
        exitTimerEnd: Date.now() + msg.durationSec * 1000,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      return;
    }
    if (msg.type === 'horror:player_down') {
      void updateDoc(playerRef, { caught: true, updatedAt: serverTimestamp() }).catch(() => {});
      return;
    }
    if (msg.type === 'chat:send' && msg.text.trim()) {
      void setDoc(doc(db, 'horrorRooms', code, 'messages', randomMsgId()), {
        playerId: me.uid,
        senderName: this.playerName,
        text: msg.text.trim().slice(0, 240),
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  private leaveRoomOnly() {
    this.unsubs.forEach((fn) => fn());
    this.unsubs = [];
    const me = auth.currentUser;
    if (this.roomCode && me) {
      void deleteDoc(doc(db, 'horrorRooms', this.roomCode, 'players', me.uid)).catch(() => {});
    }
    this.roomCode = null;
    this.playersMap.clear();
    this.seenMessages.clear();
    this.knownCollected.clear();
    this.knownDoors.clear();
    this.knownContainers.clear();
    this.generatorOn = false;
    this.labOpened = false;
    this.exitActivated = false;
  }

  disconnect() {
    this.stopDirectory();
    this.leaveRoomOnly();
    this.onConnectionChange(false);
  }
}
