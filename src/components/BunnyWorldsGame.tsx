import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  Coins,
  Copy,
  Globe,
  Heart,
  Link2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Shirt,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import {
  ACHIEVEMENTS,
  OUTFITS,
  WORLDS,
  generateLevel,
  getWorldConfig,
  loadProgress,
  saveProgress,
} from '../game/data';
import {
  MultiplayerClient,
  type ChatMessage,
  type OnlinePlayer,
  type PublicBunnyRoom,
  type RoomSnapshot,
  type ServerEvent,
} from '../game/multiplayer';
import {
  drawCarrot,
  drawCartoonBunny,
  drawCheckpoint,
  drawEmoteBadge,
  drawGoldCoin,
  drawMovingTrap,
  drawOffscreenTeammateArrow,
  drawParticles,
  drawPlatform,
  drawPlayerNameTag,
  drawPortal,
  drawSpike,
  drawWorldBackground,
  type Particle,
} from '../game/renderer';
import type { GameScreen, OutfitId, SaveProgress, WorldId } from '../game/types';
import { VoiceChatManager } from '../game/voice';
import { buildRoomInviteUrl, getSharedOrigin, isDevPreviewOrigin } from '../utils/appUrl';
import { useSmartDeviceMode } from '../utils/deviceMode';

interface BunnyWorldsGameProps {
  onClose: () => void;
  coverImage: string;
  standaloneMode?: boolean;
  initialRoomCode?: string | null;
  defaultPlayerName?: string;
  onActiveRoomChange?: (roomCode: string | null) => void;
  onOpenFriendsInvite?: () => void;
}

const CANVAS_W = 880;
const CANVAS_H = 520;
const BUNNY_W = 32;
const BUNNY_H = 42;

export function BunnyWorldsGame({
  onClose,
  coverImage,
  standaloneMode = false,
  initialRoomCode = null,
  defaultPlayerName,
  onActiveRoomChange,
  onOpenFriendsInvite,
}: BunnyWorldsGameProps) {
  const { isTouchDevice } = useSmartDeviceMode();
  const [save, setSave] = useState<SaveProgress>(() => loadProgress());
  const [screen, setScreen] = useState<GameScreen>('MENU');
  const [selectedWorld, setSelectedWorld] = useState<WorldId>('forest');
  const [currentLevelNum, setCurrentLevelNum] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);

  // Live HUD state during gameplay
  const [hudHearts, setHudHearts] = useState<number>(3);
  const [hudCarrots, setHudCarrots] = useState<number>(0);
  const [hudGold, setHudGold] = useState<number>(0);
  const [newlyUnlockedIds, setNewlyUnlockedIds] = useState<string[]>([]);

  // Online Multiplayer State
  const [isOnlineMode, setIsOnlineMode] = useState<boolean>(false);
  const nameEditedRef = useRef<boolean>(false);
  const [playerName, setPlayerName] = useState<string>(
    () => defaultPlayerName?.trim() || `أرنب #${100 + Math.floor(Math.random() * 899)}`
  );
  const [joinCodeInput, setJoinCodeInput] = useState<string>(initialRoomCode ?? '');
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [roomState, setRoomState] = useState<RoomSnapshot | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicBunnyRoom[]>([]);
  const [isPublicRoom, setIsPublicRoom] = useState<boolean>(true);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState<boolean>(false);
  const [inviteCopied, setInviteCopied] = useState<boolean>(false);
  const [myOnlineRank, setMyOnlineRank] = useState<number | null>(null);
  const [micEnabled, setMicEnabled] = useState<boolean>(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [speakingSet, setSpeakingSet] = useState<Record<string, boolean>>({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState<string>('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;

  const isOnlineRef = useRef<boolean>(isOnlineMode);
  isOnlineRef.current = isOnlineMode;

  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const voiceManagerRef = useRef<VoiceChatManager | null>(null);
  const speakingRef = useRef<Record<string, boolean>>({});
  const speechBubblesRef = useRef<Map<string, { text: string; expiresAt: number }>>(new Map());
  const emoteBubblesRef = useRef<
    Map<string, { emote: string; startedAt: number; expiresAt: number }>
  >(new Map());
  const remotePlayersRef = useRef<Map<string, OnlinePlayer & { renderX: number; renderY: number }>>(
    new Map()
  );
  const selfIdRef = useRef<string | null>(null);
  const sharedCollectedRef = useRef<Set<string>>(new Set());

  const inputRef = useRef({
    left: false,
    right: false,
    jumpPressed: false,
    jumpHeld: false,
  });

  const activeOutfit = useMemo(
    () => OUTFITS.find((o) => o.id === save.selectedOutfit) ?? OUTFITS[0],
    [save.selectedOutfit]
  );
  const activeOutfitRef = useRef(activeOutfit);
  activeOutfitRef.current = activeOutfit;
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const onActiveRoomChangeRef = useRef(onActiveRoomChange);
  onActiveRoomChangeRef.current = onActiveRoomChange;

  useEffect(() => {
    if (defaultPlayerName?.trim() && !nameEditedRef.current) {
      setPlayerName(defaultPlayerName.trim().slice(0, 16));
    }
  }, [defaultPlayerName]);

  useEffect(() => {
    onActiveRoomChangeRef.current?.(roomState ? roomState.roomCode : null);
  }, [roomState?.roomCode]);

  useEffect(() => {
    return () => {
      onActiveRoomChangeRef.current?.(null);
    };
  }, []);

  // Persist save changes
  useEffect(() => {
    saveProgress(save);
  }, [save]);

  // Cleanup audio, voice chat, and WebSocket on unmount
  useEffect(() => {
    return () => {
      gameAudio.stopMusic();
      voiceManagerRef.current?.destroy();
      mpClientRef.current?.disconnect();
    };
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
    if (!next && screen === 'PLAYING') {
      gameAudio.startWorldMusic(getWorldConfig(selectedWorld));
    }
  };

  const evaluateAchievements = useCallback((nextSave: SaveProgress): SaveProgress => {
    const unlocked = new Set(nextSave.unlockedAchievements);
    const newly: string[] = [];

    const unlock = (id: string, condition: boolean) => {
      if (condition && !unlocked.has(id)) {
        unlocked.add(id);
        newly.push(id);
      }
    };

    unlock('first_carrot', nextSave.totalCarrots >= 1);
    unlock('carrot_lover', nextSave.totalCarrots >= 30);
    unlock('gold_hunter', nextSave.totalGold >= 25);
    unlock('first_portal', Object.keys(nextSave.completedLevels).length >= 1);
    unlock('no_hit_pro', nextSave.noHitClears >= 1);
    unlock('outfit_collector', nextSave.unlockedOutfits.length >= 2);

    const forestAll = Array.from({ length: 10 }, (_, i) => `forest-${i + 1}`).every(
      (k) => nextSave.completedLevels[k]
    );
    unlock('forest_master', forestAll);

    const allWorldsTouched = WORLDS.every((w) =>
      Array.from({ length: 10 }, (_, i) => `${w.id}-${i + 1}`).some(
        (k) => nextSave.completedLevels[k]
      )
    );
    unlock('world_traveler', allWorldsTouched);

    if (newly.length > 0) {
      setNewlyUnlockedIds((prev) => [...prev, ...newly]);
    }

    return {
      ...nextSave,
      unlockedAchievements: Array.from(unlocked),
    };
  }, []);

  const startStage = useCallback((worldId: WorldId, levelNumber: number, online = false) => {
    setIsOnlineMode(online);
    setSelectedWorld(worldId);
    setCurrentLevelNum(levelNumber);
    setHudHearts(3);
    setHudCarrots(0);
    setHudGold(0);
    setNewlyUnlockedIds([]);
    setMyOnlineRank(null);
    if (!online) {
      sharedCollectedRef.current = new Set();
    }
    inputRef.current = { left: false, right: false, jumpPressed: false, jumpHeld: false };
    setScreen('PLAYING');
    gameAudio.startWorldMusic(getWorldConfig(worldId));
  }, []);

  const ensureVoiceManager = useCallback(() => {
    if (voiceManagerRef.current) return voiceManagerRef.current;
    const manager = new VoiceChatManager(
      (payload) => {
        mpClientRef.current?.send({ type: 'rtc:signal', ...payload });
      },
      (speaking) => {
        const myId = selfIdRef.current;
        if (myId) {
          speakingRef.current = { ...speakingRef.current, [myId]: speaking };
          setSpeakingSet({ ...speakingRef.current });
        }
        mpClientRef.current?.send({ type: 'voice:speaking', speaking });
      }
    );
    voiceManagerRef.current = manager;
    return manager;
  }, []);

  // Initialize / manage WebSocket Multiplayer Client when entering ONLINE_LOBBY
  const ensureMpClient = useCallback(() => {
    if (mpClientRef.current) return mpClientRef.current;

    const client = new MultiplayerClient(
      (ev: ServerEvent) => {
        if (ev.type === 'error') {
          setOnlineError(ev.message);
          return;
        }

        if (ev.type === 'rooms:listed') {
          setPublicRooms(ev.bunnyRooms ?? []);
          return;
        }

        if (ev.type === 'room:state') {
          setOnlineError(null);
          selfIdRef.current = ev.selfId;
          sharedCollectedRef.current = new Set(ev.collectedIds);

          const voice = ensureVoiceManager();
          voice.setSelfId(ev.selfId);

          const nextMap = new Map<string, OnlinePlayer & { renderX: number; renderY: number }>();
          for (const p of ev.players) {
            if (p.id !== ev.selfId) {
              nextMap.set(p.id, { ...p, renderX: p.x, renderY: p.y });
              void voice.connectToPeer(p.id);
            }
          }
          remotePlayersRef.current = nextMap;

          setRoomState(ev);
          setSelectedWorld(ev.worldId);
          setCurrentLevelNum(ev.levelNumber);

          if (ev.status === 'LOBBY') {
            gameAudio.stopMusic();
            setScreen('ONLINE_LOBBY');
          } else if (ev.status === 'RACING' && screenRef.current !== 'PLAYING') {
            startStage(ev.worldId, ev.levelNumber, true);
          }
          return;
        }

        if (ev.type === 'room:started') {
          sharedCollectedRef.current = new Set();
          const nextMap = new Map<string, OnlinePlayer & { renderX: number; renderY: number }>();
          for (const p of ev.players) {
            if (p.id !== selfIdRef.current) {
              nextMap.set(p.id, { ...p, renderX: p.x, renderY: p.y });
            }
          }
          remotePlayersRef.current = nextMap;
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'RACING',
                  worldId: ev.worldId,
                  levelNumber: ev.levelNumber,
                  collectedIds: [],
                  players: ev.players,
                }
              : prev
          );
          startStage(ev.worldId, ev.levelNumber, true);
          return;
        }

        if (ev.type === 'player:joined') {
          if (ev.player.id !== selfIdRef.current) {
            remotePlayersRef.current.set(ev.player.id, {
              ...ev.player,
              renderX: ev.player.x,
              renderY: ev.player.y,
            });
            void voiceManagerRef.current?.connectToPeer(ev.player.id);
          }
          setRoomState((prev) => {
            if (!prev) return prev;
            if (prev.players.some((p) => p.id === ev.player.id)) return prev;
            return { ...prev, players: [...prev.players, ev.player] };
          });
          return;
        }

        if (ev.type === 'player:left') {
          remotePlayersRef.current.delete(ev.playerId);
          voiceManagerRef.current?.removePeer(ev.playerId);
          if (speakingRef.current[ev.playerId]) {
            const copy = { ...speakingRef.current };
            delete copy[ev.playerId];
            speakingRef.current = copy;
            setSpeakingSet(copy);
          }
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  hostId: ev.hostId,
                  players: prev.players.filter((p) => p.id !== ev.playerId),
                }
              : prev
          );
          return;
        }

        if (ev.type === 'player:moved') {
          const existing = remotePlayersRef.current.get(ev.playerId);
          if (existing) {
            existing.x = ev.x;
            existing.y = ev.y;
            existing.vx = ev.vx;
            existing.vy = ev.vy;
            existing.facing = ev.facing;
            existing.onGround = ev.onGround;
            existing.walkPhase = ev.walkPhase;
          }
          return;
        }

        if (ev.type === 'player:outfit_changed') {
          const existing = remotePlayersRef.current.get(ev.playerId);
          if (existing) {
            existing.outfit = ev.outfit;
          }
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map((p) =>
                    p.id === ev.playerId ? { ...p, outfit: ev.outfit } : p
                  ),
                }
              : prev
          );
          return;
        }

        if (ev.type === 'item:collected') {
          sharedCollectedRef.current.add(ev.itemId);
          if (ev.playerId === selfIdRef.current) {
            setHudCarrots(ev.carrots);
            setHudGold(ev.gold);
          }
          const remote = remotePlayersRef.current.get(ev.playerId);
          if (remote) {
            remote.carrots = ev.carrots;
            remote.gold = ev.gold;
          }
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map((p) =>
                    p.id === ev.playerId
                      ? { ...p, carrots: ev.carrots, gold: ev.gold }
                      : p
                  ),
                }
              : prev
          );
          return;
        }

        if (ev.type === 'player:finished') {
          const remote = remotePlayersRef.current.get(ev.playerId);
          if (remote) {
            remote.finished = true;
            remote.finishRank = ev.rank;
          }
          if (ev.playerId === selfIdRef.current) {
            setMyOnlineRank(ev.rank);
          }
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map((p) =>
                    p.id === ev.playerId
                      ? { ...p, finished: true, finishRank: ev.rank }
                      : p
                  ),
                }
              : prev
          );
          return;
        }

        if (ev.type === 'player:emoted') {
          const nowTs = performance.now();
          emoteBubblesRef.current.set(ev.playerId, {
            emote: ev.emote,
            startedAt: nowTs,
            expiresAt: nowTs + 2100,
          });
          return;
        }

        if (ev.type === 'chat:message') {
          speechBubblesRef.current.set(ev.playerId, {
            text: ev.text,
            expiresAt: performance.now() + 4500,
          });
          setChatMessages((prev) => [...prev.slice(-29), ev]);
          return;
        }

        if (ev.type === 'voice:speaking_changed') {
          speakingRef.current = { ...speakingRef.current, [ev.playerId]: ev.speaking };
          setSpeakingSet({ ...speakingRef.current });
          return;
        }

        if (ev.type === 'rtc:signal') {
          void voiceManagerRef.current?.handleSignal(
            ev.fromId,
            ev.signalType,
            ev.sdp,
            ev.candidate
          );
        }
      },
      (connected) => {
        setWsConnected(connected);
      }
    );

    mpClientRef.current = client;
    return client;
  }, [ensureVoiceManager, startStage]);

  // Auto-join from URL invite link (?game=bunny&room=ABCD) or connect directory when entering lobby
  useEffect(() => {
    if (standaloneMode) return;
    if (initialRoomCode && !roomState) {
      setScreen('ONLINE_LOBBY');
      const client = ensureMpClient();
      client.connectAndJoin({
        roomCode: initialRoomCode.toUpperCase(),
        create: false,
        name: playerNameRef.current.trim() || 'أرنب سريع',
        outfit: activeOutfitRef.current.id,
      });
    }
  }, [initialRoomCode, standaloneMode, ensureMpClient, roomState]);

  useEffect(() => {
    if (standaloneMode || screen !== 'ONLINE_LOBBY' || roomState) return;
    let cancelled = false;
    const loadRoomsSnapshot = async () => {
      try {
        const res = await fetch('/api/rooms');
        if (!res.ok) return;
        const data = (await res.json()) as { bunnyRooms?: PublicBunnyRoom[] };
        if (!cancelled && Array.isArray(data.bunnyRooms)) {
          setPublicRooms(data.bunnyRooms);
        }
      } catch {
        // Ignore transient network error
      }
    };
    void loadRoomsSnapshot();
    const client = ensureMpClient();
    client.connectLobbyDirectory();
    client.send({ type: 'rooms:list' });
    const timer = window.setInterval(() => void loadRoomsSnapshot(), 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [screen, roomState, standaloneMode, ensureMpClient]);

  const handleLeaveOnlineRoom = () => {
    voiceManagerRef.current?.destroy();
    voiceManagerRef.current = null;
    setMicEnabled(false);
    setMicError(null);
    speakingRef.current = {};
    setSpeakingSet({});
    setChatMessages([]);
    speechBubblesRef.current.clear();
    mpClientRef.current?.disconnect();
    mpClientRef.current = null;
    remotePlayersRef.current.clear();
    setRoomState(null);
    setIsOnlineMode(false);
    setOnlineError(null);
    setScreen('MENU');
  };

  const handleToggleMic = async () => {
    setMicError(null);
    const voice = ensureVoiceManager();
    if (micEnabled) {
      voice.disableMic();
      setMicEnabled(false);
      return;
    }
    try {
      const peerIds = roomState ? roomState.players.map((p) => p.id) : [];
      await voice.enableMic(peerIds);
      setMicEnabled(true);
    } catch {
      setMicEnabled(false);
      setMicError('تعذر تشغيل الميكروفون. تأكد من السماح بصلاحية المايك في المتصفح.');
    }
  };

  const handleSendChat = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned || !roomState) return;
    mpClientRef.current?.send({ type: 'chat:send', text: cleaned });
    setChatInput('');
  };

  const handleCreateRoom = () => {
    setOnlineError(null);
    const client = ensureMpClient();
    client.connectAndJoin({
      create: true,
      isPublic: isPublicRoom,
      worldId: selectedWorld,
      levelNumber: currentLevelNum,
      name: playerName.trim() || 'أرنب سريع',
      outfit: save.selectedOutfit,
    });
  };

  const handleQuickMatch = () => {
    setOnlineError(null);
    const client = ensureMpClient();
    client.connectAndJoin({
      quickMatch: true,
      isPublic: true,
      worldId: selectedWorld,
      levelNumber: currentLevelNum,
      name: playerName.trim() || 'أرنب سريع',
      outfit: save.selectedOutfit,
    });
  };

  const handleJoinPublicRoom = (code: string) => {
    setOnlineError(null);
    const client = ensureMpClient();
    client.connectAndJoin({
      roomCode: code,
      create: false,
      name: playerName.trim() || 'أرنب سريع',
      outfit: save.selectedOutfit,
    });
  };

  const handleJoinRoomByCode = () => {
    const cleaned = joinCodeInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setOnlineError('أدخل رمز الغرفة المكون من 4 أحرف أو أرقام.');
      return;
    }
    setOnlineError(null);
    const client = ensureMpClient();
    client.connectAndJoin({
      roomCode: cleaned,
      create: false,
      name: playerName.trim() || 'أرنب سريع',
      outfit: save.selectedOutfit,
    });
  };

  const handleCopyRoomCode = async () => {
    if (!roomState) return;
    try {
      await navigator.clipboard.writeText(roomState.roomCode);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      setCodeCopied(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!roomState) return;
    try {
      const inviteUrl = buildRoomInviteUrl('bunny', roomState.roomCode);
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2400);
    } catch {
      setInviteCopied(false);
    }
  };

  // Keyboard controls (ignored while typing inside an input/textarea)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') {
        return;
      }

      if (screenRef.current !== 'PLAYING') {
        if (e.code === 'Escape' && screenRef.current === 'PAUSED') {
          setScreen('PLAYING');
        }
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        inputRef.current.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        inputRef.current.right = true;
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        e.preventDefault();
        if (!inputRef.current.jumpHeld) {
          inputRef.current.jumpPressed = true;
        }
        inputRef.current.jumpHeld = true;
      } else if (e.code === 'Escape') {
        e.preventDefault();
        setScreen('PAUSED');
        gameAudio.stopMusic();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') {
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        inputRef.current.left = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        inputRef.current.right = false;
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        inputRef.current.jumpHeld = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main 2D Game Loop
  useEffect(() => {
    if (screen !== 'PLAYING') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const world = getWorldConfig(selectedWorld);
    const level = generateLevel(selectedWorld, currentLevelNum);

    let x = level.spawn.x;
    let y = level.spawn.y;
    let vx = 0;
    let vy = 0;
    let facing: 1 | -1 = 1;
    let onGround = false;
    let coyoteFrames = 0;
    let jumpBufferFrames = 0;
    let walkPhase = 0;
    let hearts = 3;
    let stageCarrots = 0;
    let stageGold = 0;
    let hurtTimer = 0;
    let respawn = { ...level.spawn };
    let tookDamage = false;
    let lastNetSendAt = 0;

    const localCollected = new Set<string>();
    const activatedCheckpoints = new Set<string>();
    const particles: Particle[] = [];

    const spawnBurst = (px: number, py: number, color: string, count = 10) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 1.5 + Math.random() * 2.8;
        particles.push({
          x: px,
          y: py,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1,
          life: 24 + Math.random() * 12,
          maxLife: 36,
          color,
          size: 2.5 + Math.random() * 2.5,
        });
      }
    };

    let rafId = 0;
    let lastTime = performance.now();
    let elapsedSec = 0;

    const handleDamage = (forceRespawn = false) => {
      if (hurtTimer > 0) {
        if (forceRespawn) {
          x = respawn.x;
          y = respawn.y;
          vx = 0;
          vy = 0;
        }
        return;
      }
      tookDamage = true;
      hearts -= 1;
      setHudHearts(hearts);
      gameAudio.playHurt();
      spawnBurst(x + BUNNY_W / 2, y + BUNNY_H / 2, '#EF4444', 14);

      if (hearts <= 0) {
        if (isOnlineRef.current) {
          // In online race, respawn at checkpoint with fresh hearts after short penalty
          hearts = 3;
          setHudHearts(3);
          hurtTimer = 1.6;
          x = respawn.x;
          y = respawn.y;
          vx = 0;
          vy = 0;
          return;
        }
        gameAudio.stopMusic();
        gameAudio.playLose();
        setScreen('GAME_OVER');
        return;
      }

      hurtTimer = 1.3;
      x = respawn.x;
      y = respawn.y;
      vx = 0;
      vy = 0;
    };

    const tick = (now: number) => {
      const rawDtMs = now - lastTime;
      lastTime = now;
      const dtScale = Math.min(2.2, Math.max(0.4, rawDtMs / 16.6667));
      elapsedSec += rawDtMs / 1000;

      if (hurtTimer > 0) {
        hurtTimer = Math.max(0, hurtTimer - rawDtMs / 1000);
      }

      const prevTime = elapsedSec - rawDtMs / 1000;
      const platStates = level.platforms.map((p) => {
        if (!p.moving) {
          return { x: p.x, y: p.y, w: p.w, h: p.h, dx: 0, dy: 0 };
        }
        const offsetNow =
          Math.sin(elapsedSec * p.moving.speed + p.moving.phase) * p.moving.range;
        const offsetPrev =
          Math.sin(prevTime * p.moving.speed + p.moving.phase) * p.moving.range;
        const delta = offsetNow - offsetPrev;
        return {
          x: p.moving.axis === 'x' ? p.x + offsetNow : p.x,
          y: p.moving.axis === 'y' ? p.y + offsetNow : p.y,
          w: p.w,
          h: p.h,
          dx: p.moving.axis === 'x' ? delta : 0,
          dy: p.moving.axis === 'y' ? delta : 0,
        };
      });

      const moveDir = (inputRef.current.right ? 1 : 0) - (inputRef.current.left ? 1 : 0);
      if (moveDir !== 0) {
        facing = moveDir > 0 ? 1 : -1;
        vx = moveDir * world.moveSpeed;
        walkPhase += 0.28 * dtScale;
      } else {
        vx *= 0.72;
        if (Math.abs(vx) < 0.15) vx = 0;
      }

      if (inputRef.current.jumpPressed) {
        jumpBufferFrames = 7;
        inputRef.current.jumpPressed = false;
      } else if (jumpBufferFrames > 0) {
        jumpBufferFrames -= dtScale;
      }

      if (onGround) {
        coyoteFrames = 7;
      } else if (coyoteFrames > 0) {
        coyoteFrames -= dtScale;
      }

      if (jumpBufferFrames > 0 && coyoteFrames > 0) {
        vy = world.jumpForce;
        onGround = false;
        coyoteFrames = 0;
        jumpBufferFrames = 0;
        gameAudio.playJump();
        spawnBurst(x + BUNNY_W / 2, y + BUNNY_H, '#FFFFFF', 6);
      }

      vy = Math.min(14, vy + world.gravity * dtScale);

      x += vx * dtScale;
      x = Math.max(0, Math.min(level.width - BUNNY_W, x));

      for (const p of platStates) {
        if (
          x + BUNNY_W > p.x + 2 &&
          x < p.x + p.w - 2 &&
          y + BUNNY_H > p.y + 4 &&
          y < p.y + p.h - 4
        ) {
          if (vx > 0) {
            x = p.x - BUNNY_W;
          } else if (vx < 0) {
            x = p.x + p.w;
          }
          vx = 0;
        }
      }

      const prevBottom = y + BUNNY_H;
      y += vy * dtScale;
      onGround = false;

      for (const p of platStates) {
        const horizOverlap = x + BUNNY_W > p.x + 4 && x < p.x + p.w - 4;
        if (!horizOverlap) continue;

        if (vy >= 0 && prevBottom <= p.y + 10 && y + BUNNY_H >= p.y) {
          y = p.y - BUNNY_H;
          vy = 0;
          onGround = true;
          x += p.dx;
          y += p.dy;
        } else if (vy < 0 && y <= p.y + p.h && y + BUNNY_H > p.y + p.h) {
          y = p.y + p.h;
          vy = 0;
        }
      }

      if (y > level.height + 50) {
        handleDamage(true);
        if (!isOnlineRef.current && hearts <= 0) return;
      }

      // Collectibles collision
      const bunnyCx = x + BUNNY_W / 2;
      const bunnyCy = y + BUNNY_H / 2;
      for (const item of level.collectibles) {
        const alreadyGone = isOnlineRef.current
          ? sharedCollectedRef.current.has(item.id)
          : localCollected.has(item.id);
        if (alreadyGone) continue;

        const dist = Math.hypot(bunnyCx - item.x, bunnyCy - item.y);
        if (dist < 26) {
          if (isOnlineRef.current) {
            sharedCollectedRef.current.add(item.id);
            mpClientRef.current?.send({
              type: 'item:collect',
              itemId: item.id,
              itemType: item.type,
            });
          } else {
            localCollected.add(item.id);
          }

          if (item.type === 'carrot') {
            stageCarrots += 1;
            setHudCarrots(stageCarrots);
            gameAudio.playCarrot();
            spawnBurst(item.x, item.y, '#F97316', 8);
          } else {
            stageGold += 1;
            setHudGold(stageGold);
            gameAudio.playGold();
            spawnBurst(item.x, item.y, '#FACC15', 10);
          }
        }
      }

      // Checkpoints collision
      for (const cp of level.checkpoints) {
        if (activatedCheckpoints.has(cp.id)) continue;
        if (Math.abs(bunnyCx - cp.x) < 28 && Math.abs(y + BUNNY_H - cp.y) < 50) {
          activatedCheckpoints.add(cp.id);
          respawn = { x: cp.x - BUNNY_W / 2, y: cp.y - BUNNY_H - 4 };
          gameAudio.playCheckpoint();
          spawnBurst(cp.x, cp.y - 35, '#22C55E', 12);
        }
      }

      // Spikes collision
      for (const s of level.spikes) {
        if (
          x + BUNNY_W - 6 > s.x &&
          x + 6 < s.x + s.w &&
          y + BUNNY_H - 2 > s.y + 4 &&
          y + 6 < s.y + s.h
        ) {
          handleDamage();
          if (!isOnlineRef.current && hearts <= 0) return;
          break;
        }
      }

      // Moving traps collision
      for (const t of level.traps) {
        const offset = Math.sin(elapsedSec * t.speed + t.phase) * t.range;
        const tx = t.axis === 'x' ? t.x + offset : t.x;
        const ty = t.axis === 'y' ? t.y + offset : t.y;
        const dist = Math.hypot(bunnyCx - tx, bunnyCy - ty);
        if (dist < t.r + 13) {
          handleDamage();
          if (!isOnlineRef.current && hearts <= 0) return;
          break;
        }
      }

      // Throttled position broadcast (~25Hz) in Online mode
      if (isOnlineRef.current && now - lastNetSendAt >= 40) {
        lastNetSendAt = now;
        mpClientRef.current?.send({
          type: 'player:move',
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          vx: Math.round(vx * 10) / 10,
          vy: Math.round(vy * 10) / 10,
          facing,
          onGround,
          walkPhase: Math.round(walkPhase * 100) / 100,
        });
      }

      // Portal goal collision
      const portalDist = Math.hypot(bunnyCx - level.portal.x, bunnyCy - level.portal.y);
      if (portalDist < 36) {
        gameAudio.stopMusic();
        gameAudio.playWin();

        if (isOnlineRef.current) {
          mpClientRef.current?.send({ type: 'player:finish' });
        }

        const levelKey = `${selectedWorld}-${currentLevelNum}`;
        setSave((prev) => {
          const nextUnlocked = Math.max(
            prev.unlockedLevelByWorld[selectedWorld] ?? 1,
            Math.min(10, currentLevelNum + 1)
          );
          const earnedScore = stageCarrots * 10 + stageGold * 25 + 100;
          const updated: SaveProgress = {
            ...prev,
            completedLevels: { ...prev.completedLevels, [levelKey]: true },
            unlockedLevelByWorld: {
              ...prev.unlockedLevelByWorld,
              [selectedWorld]: nextUnlocked,
            },
            totalCarrots: prev.totalCarrots + stageCarrots,
            totalGold: prev.totalGold + stageGold,
            score: prev.score + earnedScore,
            noHitClears: prev.noHitClears + (tookDamage ? 0 : 1),
          };
          return evaluateAchievements(updated);
        });

        setScreen('WIN');
        return;
      }

      // Update particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dtScale;
        pt.y += pt.vy * dtScale;
        pt.vy += 0.08 * dtScale;
        pt.life -= dtScale;
        if (pt.life <= 0) {
          particles.splice(i, 1);
        }
      }

      const camX = Math.max(0, Math.min(level.width - CANVAS_W, x - CANVAS_W * 0.36));

      // Draw frame
      drawWorldBackground(ctx, world, camX, CANVAS_W, CANVAS_H, elapsedSec);

      ctx.save();
      ctx.translate(-camX, 0);

      for (const p of platStates) {
        drawPlatform(ctx, world, p.x, p.y, p.w, p.h);
      }

      for (const cp of level.checkpoints) {
        drawCheckpoint(ctx, cp.x, cp.y, activatedCheckpoints.has(cp.id), elapsedSec);
      }

      for (const s of level.spikes) {
        drawSpike(ctx, world, s.x, s.y, s.w, s.h);
      }

      for (const t of level.traps) {
        const offset = Math.sin(elapsedSec * t.speed + t.phase) * t.range;
        const tx = t.axis === 'x' ? t.x + offset : t.x;
        const ty = t.axis === 'y' ? t.y + offset : t.y;
        drawMovingTrap(ctx, world, tx, ty, t.r, elapsedSec);
      }

      for (const item of level.collectibles) {
        const gone = isOnlineRef.current
          ? sharedCollectedRef.current.has(item.id)
          : localCollected.has(item.id);
        if (gone) continue;
        if (item.type === 'carrot') {
          drawCarrot(ctx, item.x, item.y, elapsedSec);
        } else {
          drawGoldCoin(ctx, item.x, item.y, elapsedSec);
        }
      }

      drawPortal(ctx, level.portal.x, level.portal.y, elapsedSec);

      // Draw remote online players smoothly interpolated
      if (isOnlineRef.current) {
        for (const remote of remotePlayersRef.current.values()) {
          if (Math.hypot(remote.x - remote.renderX, remote.y - remote.renderY) > 260) {
            remote.renderX = remote.x;
            remote.renderY = remote.y;
          } else {
            remote.renderX += (remote.x - remote.renderX) * 0.34;
            remote.renderY += (remote.y - remote.renderY) * 0.34;
          }
          const remoteOutfit =
            OUTFITS.find((o) => o.id === remote.outfit) ?? OUTFITS[0];

          ctx.save();
          ctx.globalAlpha = 0.92;
          drawCartoonBunny(
            ctx,
            remote.renderX,
            remote.renderY,
            BUNNY_W,
            BUNNY_H,
            remote.facing,
            remote.vx,
            remote.vy,
            remote.onGround,
            remote.walkPhase,
            remoteOutfit,
            0,
            elapsedSec
          );
          ctx.restore();

          const remoteBubble = speechBubblesRef.current.get(remote.id);
          const activeRemoteChat =
            remoteBubble && remoteBubble.expiresAt > now ? remoteBubble.text : undefined;

          drawPlayerNameTag(
            ctx,
            remote.renderX,
            remote.renderY,
            BUNNY_W,
            remote.name,
            remote.finishRank,
            false,
            Boolean(speakingRef.current[remote.id]),
            activeRemoteChat
          );

          const remoteEmote = emoteBubblesRef.current.get(remote.id);
          if (remoteEmote && remoteEmote.expiresAt > now) {
            const p01 = (now - remoteEmote.startedAt) / (remoteEmote.expiresAt - remoteEmote.startedAt);
            drawEmoteBadge(ctx, remote.renderX, remote.renderY, BUNNY_W, remoteEmote.emote, p01);
          }
        }
      }

      // Draw local player
      drawCartoonBunny(
        ctx,
        x,
        y,
        BUNNY_W,
        BUNNY_H,
        facing,
        vx,
        vy,
        onGround,
        walkPhase,
        activeOutfitRef.current,
        hurtTimer,
        elapsedSec
      );

      if (isOnlineRef.current) {
        const myId = selfIdRef.current;
        const myBubble = myId ? speechBubblesRef.current.get(myId) : undefined;
        const activeMyChat =
          myBubble && myBubble.expiresAt > now ? myBubble.text : undefined;

        drawPlayerNameTag(
          ctx,
          x,
          y,
          BUNNY_W,
          playerNameRef.current.trim() || 'أنا',
          null,
          true,
          Boolean(myId && speakingRef.current[myId]),
          activeMyChat
        );

        const myEmote = myId ? emoteBubblesRef.current.get(myId) : undefined;
        if (myEmote && myEmote.expiresAt > now) {
          const p01 = (now - myEmote.startedAt) / (myEmote.expiresAt - myEmote.startedAt);
          drawEmoteBadge(ctx, x, y, BUNNY_W, myEmote.emote, p01);
        }
      }

      drawParticles(ctx, particles);
      ctx.restore();

      // Screen-edge teammate radar arrows when teammates are off-camera
      if (isOnlineRef.current) {
        for (const remote of remotePlayersRef.current.values()) {
          const rOutfit = OUTFITS.find((o) => o.id === remote.outfit) ?? OUTFITS[0];
          drawOffscreenTeammateArrow(
            ctx,
            camX,
            CANVAS_W,
            CANVAS_H,
            remote.renderX,
            remote.renderY,
            remote.name,
            rOutfit.accentColor,
            remote.finishRank
          );
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [screen, selectedWorld, currentLevelNum, evaluateAchievements]);

  const handleUnlockOrSelectOutfit = (outfitId: OutfitId, costGold: number) => {
    if (save.unlockedOutfits.includes(outfitId)) {
      setSave((prev) => ({ ...prev, selectedOutfit: outfitId }));
      if (roomState) {
        mpClientRef.current?.send({ type: 'player:outfit', outfit: outfitId });
      }
      return;
    }
    if (save.totalGold < costGold) return;

    gameAudio.playGold();
    setSave((prev) => {
      const next: SaveProgress = {
        ...prev,
        totalGold: prev.totalGold - costGold,
        unlockedOutfits: [...prev.unlockedOutfits, outfitId],
        selectedOutfit: outfitId,
      };
      return evaluateAchievements(next);
    });
    if (roomState) {
      mpClientRef.current?.send({ type: 'player:outfit', outfit: outfitId });
    }
  };

  const currentWorldConfig = getWorldConfig(selectedWorld);
  const completedCount = Object.keys(save.completedLevels).length;
  const isRoomHost = Boolean(roomState && roomState.hostId === roomState.selfId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="لعبة الأرنب ومغامرة العوالم"
      className="fixed inset-0 z-50 flex flex-col bg-[#080A11]/95 backdrop-blur-md"
    >
      {/* Top Game Bar */}
      <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0D101B] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="font-display text-base font-bold text-white sm:text-lg whitespace-nowrap">
            لعبة الأرنب ومغامرة العوالم
          </span>
          <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap">
            {isOnlineMode && roomState
              ? `غرفة أونلاين: ${roomState.roomCode} · ${roomState.players.length} لاعبين`
              : `${completedCount} / 50 مرحلة مكتملة`}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#141827] px-3 py-1.5 text-xs font-semibold tabular-nums">
            <span className="text-orange-400">جزر: {save.totalCarrots}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-amber-400">ذهب: {save.totalGold}</span>
          </div>

          {roomState && !standaloneMode && (
            <button
              type="button"
              onClick={() => void handleToggleMic()}
              aria-label={micEnabled ? 'كتم المايك' : 'تشغيل المايك للتحدث'}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                micEnabled
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'border-white/10 bg-[#141827] text-slate-200 hover:bg-[#1C2236]'
              }`}
            >
              {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              <span className="hidden sm:inline">{micEnabled ? 'المايك شغّال' : 'تشغيل المايك'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#141827] text-slate-200 transition-colors hover:bg-[#1C2236] hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {(!standaloneMode || screen !== 'MENU') && (
            <button
              type="button"
              onClick={() => {
                gameAudio.stopMusic();
                if (standaloneMode) {
                  setScreen('MENU');
                } else {
                  voiceManagerRef.current?.destroy();
                  mpClientRef.current?.disconnect();
                  onClose();
                }
              }}
              aria-label={standaloneMode ? 'العودة للقائمة الرئيسية' : 'إغلاق اللعبة والعودة للموقع'}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#141827] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-rose-500/20 hover:text-white whitespace-nowrap"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">{standaloneMode ? 'القائمة' : 'خروج'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-3 sm:p-6">
        {screen === 'MENU' && (
          <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#121624] shadow-2xl">
            <div className="grid grid-cols-1 items-stretch md:grid-cols-12">
              <div className="relative aspect-video md:col-span-7 md:aspect-auto">
                <img
                  src={coverImage}
                  alt="غلاف لعبة الأرنب ومغامرة العوالم"
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#121624] via-transparent to-transparent md:bg-gradient-to-l"
                />
              </div>

              <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 md:col-span-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    مغامرة الأرنب الأبيض
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    اقفز بين المنصات عبر 5 عوالم و50 مرحلة، اجمع الجزر والذهب، أو نافس أصدقاءك أونلاين عبر رمز الغرفة.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>الزي الحالي: {activeOutfit.nameAr}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">النقاط: {save.score}</span>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      startStage(selectedWorld, save.unlockedLevelByWorld[selectedWorld] ?? 1, false)
                    }
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 font-display text-base font-bold text-[#141023] transition-transform hover:-translate-y-0.5 hover:bg-amber-300"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    <span>بدء اللعب الفردي</span>
                  </button>

                  {!standaloneMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setOnlineError(null);
                        setScreen('ONLINE_LOBBY');
                      }}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-5 py-2.5 font-display text-sm font-bold text-cyan-200 transition-colors hover:bg-cyan-500/25 hover:text-white"
                    >
                      <Globe className="h-4 w-4 text-cyan-300" />
                      <span>لعب أونلاين برمز الغرفة</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setScreen('WORLDS')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#181D2F] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#20263D]"
                  >
                    <span>اختيار العوالم والمراحل</span>
                  </button>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setScreen('OUTFITS')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181D2F] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-[#20263D]"
                    >
                      <Shirt className="h-4 w-4 text-amber-400" />
                      <span>أزياء الأرنب</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setScreen('ACHIEVEMENTS')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181D2F] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-[#20263D]"
                    >
                      <Trophy className="h-4 w-4 text-amber-400" />
                      <span>
                        الإنجازات ({save.unlockedAchievements.length}/{ACHIEVEMENTS.length})
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {screen === 'ONLINE_LOBBY' && (
          <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#121624] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  اللعب أونلاين عبر رمز الغرفة
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  أنشئ غرفة برمز خاص وشاركه مع أصدقائك أو انضم مباشرةً بالرمز.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLeaveOnlineRoom}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#181D2F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#222942]"
              >
                رجوع للقائمة
              </button>
            </div>

            {onlineError && (
              <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-semibold text-rose-200">
                {onlineError}
              </div>
            )}

            {isDevPreviewOrigin() && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
                <p className="leading-relaxed">
                  أنت داخل رابط المعاينة الخاص بالمطوّر؛ ليتمكّن صديقك من دخول نفس السيرفر معك من هاتفه أو متصفحه، افتح رابط التطبيق العام المشترك.
                </p>
                <a
                  href={getSharedOrigin()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-black hover:bg-amber-300"
                >
                  فتح الرابط المشترك للأصدقاء
                </a>
              </div>
            )}

            {!roomState ? (
              <div className="mt-6 space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="flex-1 min-w-[220px]">
                    <label
                      htmlFor="online-player-name"
                      className="block text-xs font-semibold text-slate-300"
                    >
                      اسمك في اللعبة
                    </label>
                    <input
                      id="online-player-name"
                      type="text"
                      maxLength={16}
                      value={playerName}
                      onChange={(e) => {
                        nameEditedRef.current = true;
                        setPlayerName(e.target.value);
                      }}
                      placeholder="اكتب اسمك هنا"
                      className="mt-2 w-full max-w-sm rounded-xl border border-white/15 bg-[#181D2F] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleQuickMatch}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-400 px-5 py-2.5 font-display text-sm font-bold text-[#071A12] shadow-[0_4px_0_#047857] transition-transform hover:-translate-y-0.5 hover:bg-emerald-300"
                  >
                    <Zap className="h-4 w-4 fill-current" />
                    <span>دخول سريع مع لاعبين الآن</span>
                  </button>
                </div>

                {/* Live Dedicated Servers & Public Rooms Directory */}
                <div className="rounded-2xl border border-emerald-400/30 bg-[#151A2A] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <h3 className="font-display text-sm font-bold text-white">
                        السيرفرات النشطة والغرف المفتوحة ({publicRooms.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        mpClientRef.current?.send({ type: 'rooms:list' });
                        void fetch('/api/rooms')
                          .then((res) => (res.ok ? res.json() : null))
                          .then((data: { bunnyRooms?: PublicBunnyRoom[] } | null) => {
                            if (data?.bunnyRooms) setPublicRooms(data.bunnyRooms);
                          })
                          .catch(() => {});
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#1D2439] px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>تحديث</span>
                    </button>
                  </div>

                  {publicRooms.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-400">
                      جاري تحميل قائمة السيرفرات... أو اضغط «دخول سريع» / «إنشاء غرفة» للبدء فوراً.
                    </p>
                  ) : (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {publicRooms.map((r) => (
                        <div
                          key={r.code}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                            r.persistent
                              ? 'border-emerald-400/25 bg-[#192338]'
                              : 'border-white/10 bg-[#1B2236]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs font-bold text-white">
                              <span className="truncate">{r.serverName ?? r.hostName}</span>
                              <span className="font-mono text-amber-300">#{r.code}</span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {r.persistent ? 'سيرفر رسمي · ' : ''}
                              {getWorldConfig(r.worldId).nameAr} · مرحلة {r.levelNumber} · {r.playerCount}/{r.maxPlayers} ·{' '}
                              {r.status === 'RACING' ? 'سباق جارٍ (ادخل الآن)' : 'متاح للانضمام'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleJoinPublicRoom(r.code)}
                            className="shrink-0 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-[#071520] hover:bg-cyan-300"
                          >
                            دخول
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {/* Create Room with Code */}
                  <div className="flex flex-col justify-between rounded-2xl border border-cyan-400/30 bg-[#161D30] p-6">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        إنشاء غرفة جديدة برمز
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        تنشئ غرفة ويعطيك الخادم رمزاً ورابط دعوة مباشراً لمشاركته مع أصدقائك.
                      </p>
                      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                        <input
                          type="checkbox"
                          checked={isPublicRoom}
                          onChange={(e) => setIsPublicRoom(e.target.checked)}
                          className="h-4 w-4 accent-cyan-400"
                        />
                        <span>عرض الغرفة في قائمة الغرف العامة ليتمكن الآخرون من الانضمام</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateRoom}
                      className="mt-5 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 font-display text-sm font-bold text-[#071520] transition-transform hover:-translate-y-0.5 hover:bg-cyan-300"
                    >
                      <Users className="h-4 w-4" />
                      <span>إنشاء غرفة الآن</span>
                    </button>
                  </div>

                  {/* Join Room by Code */}
                  <div className="flex flex-col justify-between rounded-2xl border border-white/15 bg-[#161B2C] p-6">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        الانضمام برمز الغرفة
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        أدخل رمز الغرفة الذي أرسله لك صديقك للدخول إلى نفس المرحلة معه فوراً.
                      </p>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={8}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="ABCD"
                        className="mt-3 w-full rounded-xl border border-white/15 bg-[#0F1320] px-4 py-2.5 text-center font-mono text-lg font-bold tracking-widest text-amber-300 uppercase placeholder-slate-600 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleJoinRoomByCode}
                      className="mt-4 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 font-display text-sm font-bold text-[#141023] transition-transform hover:-translate-y-0.5 hover:bg-amber-300"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>دخول الغرفة بالرمز</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-6">
                {/* Active Room Header & Copyable Code + Direct Invite Link */}
                <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-cyan-400/35 bg-[#161E31] p-5 sm:flex-row">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-cyan-300">
                      <span>{wsConnected ? 'متصل بالسيرفر مباشرة' : 'جاري إعادة الاتصال...'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{roomState.players.length} / 16 لاعباً</span>
                      {roomState.serverName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-300 font-semibold">{roomState.serverName}</span>
                        </>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-3">
                      <span className="text-sm text-slate-300">رمز الغرفة:</span>
                      <span
                        dir="ltr"
                        className="rounded-xl border border-amber-400/40 bg-[#0D101B] px-4 py-1.5 font-mono text-2xl font-bold tracking-widest text-amber-300"
                      >
                        {roomState.roomCode}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyRoomCode()}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-[#1D253C] px-4 py-2 text-xs font-bold text-white hover:bg-[#27314F]"
                    >
                      {codeCopied ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-400" />
                          <span>تم نسخ الرمز</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4 text-cyan-300" />
                          <span>نسخ الرمز</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-[#071520] hover:bg-cyan-300"
                    >
                      {inviteCopied ? (
                        <>
                          <Check className="h-4 w-4" />
                          <span>نُسخ رابط الدعوة</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="h-4 w-4" />
                          <span>نسخ رابط الدعوة للأصدقاء</span>
                        </>
                      )}
                    </button>
                    {onOpenFriendsInvite && (
                      <button
                        type="button"
                        onClick={onOpenFriendsInvite}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <MessageSquare className="h-4 w-4" />
                        <span>دعوة صديق عبر الرسائل</span>
                      </button>
                    )}
                  </div>
                </div>

                {micError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200">
                    {micError}
                  </div>
                )}

                {/* Players List + Live Lobby Chat & Mic */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-200">
                        اللاعبون داخل الغرفة
                      </h3>
                      <button
                        type="button"
                        onClick={() => void handleToggleMic()}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                          micEnabled
                            ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/15 bg-[#181D2F] text-slate-200 hover:bg-[#222942]'
                        }`}
                      >
                        {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                        <span>{micEnabled ? 'المايك يعمل (اضغط للكتم)' : 'فتح المايك للكلام'}</span>
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {roomState.players.map((p) => {
                        const pOutfit = OUTFITS.find((o) => o.id === p.outfit) ?? OUTFITS[0];
                        const isSelf = p.id === roomState.selfId;
                        const isHost = p.id === roomState.hostId;
                        const isTalking = Boolean(speakingSet[p.id]);
                        return (
                          <div
                            key={p.id}
                            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                              isTalking
                                ? 'border-emerald-400 bg-emerald-500/15'
                                : isSelf
                                ? 'border-amber-400/40 bg-amber-400/10'
                                : 'border-white/10 bg-[#181D2F]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-white/40"
                                style={{ backgroundColor: pOutfit.accentColor }}
                              />
                              <span className="text-sm font-bold text-white">{p.name}</span>
                              {isTalking && (
                                <Mic className="h-3.5 w-3.5 text-emerald-400" aria-label="يتحدث الآن" />
                              )}
                            </div>
                            <span className="text-xs text-slate-400">
                              {isHost ? 'المضيف' : isSelf ? 'أنت' : pOutfit.nameAr}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Lobby Text Chat */}
                  <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#161B2B] p-4 lg:col-span-5">
                    <div className="flex items-center gap-2 border-b border-white/10 pb-2 text-xs font-bold text-slate-200">
                      <MessageSquare className="h-4 w-4 text-cyan-300" />
                      <span>دردشة الغرفة</span>
                    </div>
                    <div className="my-3 flex h-36 flex-col gap-2 overflow-y-auto pr-1 text-xs">
                      {chatMessages.length === 0 ? (
                        <span className="text-slate-500">
                          لا توجد رسائل بعد — اكتب رسالة أو افتح المايك للتحدث مع أصدقائك.
                        </span>
                      ) : (
                        chatMessages.map((msg) => (
                          <div key={msg.id} className="rounded-lg bg-[#1D2439] px-3 py-1.5">
                            <span className="font-bold text-amber-300">{msg.senderName}: </span>
                            <span className="text-slate-100">{msg.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleSendChat} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="اكتب رسالة هنا..."
                        className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#0F1320] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="إرسال الرسالة"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-400 text-[#071520] hover:bg-cyan-300"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    </form>
                  </div>
                </div>

                {/* Stage Selection (Host Controls) */}
                <div className="rounded-xl border border-white/10 bg-[#161B2B] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-white">
                      العالم والمرحلة المختارة للسباق
                    </h3>
                    <span className="text-xs text-slate-400">
                      {isRoomHost
                        ? 'أنت المضيف — يمكنك اختيار العالم والمرحلة وبدء اللعب'
                        : 'بانتظار المضيف لبدء المرحلة'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {WORLDS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        disabled={!isRoomHost}
                        onClick={() =>
                          mpClientRef.current?.send({
                            type: 'room:update_stage',
                            worldId: w.id,
                            levelNumber: roomState.levelNumber,
                          })
                        }
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                          roomState.worldId === w.id
                            ? 'border-amber-400 bg-amber-400/15 text-white'
                            : 'border-white/10 bg-[#1C2237] text-slate-300'
                        } disabled:opacity-75`}
                      >
                        {w.nameAr}
                      </button>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {Array.from({ length: 10 }, (_, idx) => {
                      const num = idx + 1;
                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={!isRoomHost}
                          onClick={() =>
                            mpClientRef.current?.send({
                              type: 'room:update_stage',
                              worldId: roomState.worldId,
                              levelNumber: num,
                            })
                          }
                          className={`h-9 min-w-[40px] rounded-lg border px-2.5 text-xs font-bold tabular-nums ${
                            roomState.levelNumber === num
                              ? 'border-cyan-400 bg-cyan-400/20 text-white'
                              : 'border-white/10 bg-[#1C2237] text-slate-300'
                          } disabled:opacity-75`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isRoomHost && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => mpClientRef.current?.send({ type: 'room:start' })}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-400 px-7 py-3 font-display text-base font-bold text-[#141023] shadow-[0_4px_0_#92400E] hover:bg-amber-300"
                    >
                      <Play className="h-5 w-5 fill-current" />
                      <span>ابدأ اللعب أونلاين الآن</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {screen === 'WORLDS' && (
          <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#121624] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  العوالم والمراحل
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  اختر أي عالم من العوالم الخمسة ثم اختر المرحلة التي تريد خوضها.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScreen('MENU')}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#181D2F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#222942]"
              >
                رجوع
              </button>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {WORLDS.map((w) => {
                const isSelected = w.id === selectedWorld;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setSelectedWorld(w.id)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-right transition-colors ${
                      isSelected
                        ? 'border-amber-400 bg-amber-400/15 text-white'
                        : 'border-white/10 bg-[#181D2F] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="font-mono text-xs text-amber-300 tabular-nums">
                      0{w.order}
                    </span>
                    <span className="mt-0.5 font-display text-sm font-bold whitespace-nowrap">
                      {w.nameAr}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-6 rounded-xl border border-white/10 bg-[#161B2B] p-5">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    {currentWorldConfig.nameAr} — {currentWorldConfig.subtitleAr}
                  </h3>
                  <p className="mt-1 text-xs text-slate-300">
                    {currentWorldConfig.descriptionAr}
                  </p>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap tabular-nums">
                  مفتوح حتى المرحلة {save.unlockedLevelByWorld[selectedWorld] ?? 1} / 10
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {Array.from({ length: 10 }, (_, idx) => {
                  const stageNum = idx + 1;
                  const unlocked = stageNum <= (save.unlockedLevelByWorld[selectedWorld] ?? 1);
                  const done = Boolean(save.completedLevels[`${selectedWorld}-${stageNum}`]);

                  return (
                    <button
                      key={stageNum}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => startStage(selectedWorld, stageNum, false)}
                      className={`flex min-h-[56px] items-center justify-between rounded-xl border px-4 py-3 text-sm font-bold transition-colors ${
                        unlocked
                          ? done
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-white hover:bg-emerald-500/25'
                            : 'border-white/15 bg-[#1E2438] text-white hover:border-amber-400'
                          : 'cursor-not-allowed border-white/5 bg-[#111420] text-slate-500'
                      }`}
                    >
                      <span className="tabular-nums">مرحلة {stageNum}</span>
                      {done ? (
                        <Check className="h-4 w-4 text-emerald-400" />
                      ) : unlocked ? (
                        <Play className="h-3.5 w-3.5 text-amber-400" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {screen === 'OUTFITS' && (
          <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#121624] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">أزياء الأرنب</h2>
                <p className="mt-1 text-sm text-slate-400">
                  استخدم القطع الذهبية التي جمعتها لفتح أزياء مميزة للأرنب.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScreen('MENU')}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#181D2F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#222942]"
              >
                رجوع
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {OUTFITS.map((outfit) => {
                const isUnlocked = save.unlockedOutfits.includes(outfit.id);
                const isSelected = save.selectedOutfit === outfit.id;
                const canAfford = save.totalGold >= outfit.costGold;

                return (
                  <div
                    key={outfit.id}
                    className={`flex flex-col justify-between rounded-xl border p-5 ${
                      isSelected
                        ? 'border-amber-400 bg-amber-400/10'
                        : 'border-white/10 bg-[#181D2F]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span
                          className="h-8 w-8 rounded-full border border-white/30"
                          style={{ backgroundColor: outfit.accentColor }}
                        />
                        <span className="text-xs font-semibold text-amber-300 tabular-nums">
                          {isUnlocked ? 'مفتوح' : `${outfit.costGold} ذهب`}
                        </span>
                      </div>
                      <h3 className="mt-3 font-display text-base font-bold text-white">
                        {outfit.nameAr}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {outfit.descriptionAr}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!isUnlocked && !canAfford}
                      onClick={() => handleUnlockOrSelectOutfit(outfit.id, outfit.costGold)}
                      className={`mt-4 min-h-[42px] rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                        isSelected
                          ? 'bg-emerald-500 text-[#0B0D14]'
                          : isUnlocked
                          ? 'bg-white/10 text-white hover:bg-white/20'
                          : canAfford
                          ? 'bg-amber-400 text-[#141023] hover:bg-amber-300'
                          : 'cursor-not-allowed bg-white/5 text-slate-500'
                      }`}
                    >
                      {isSelected
                        ? 'مُجهّز حالياً'
                        : isUnlocked
                        ? 'اختيار هذا الزي'
                        : canAfford
                        ? `فتح مقابل ${outfit.costGold} ذهب`
                        : 'الذهب غير كافٍ'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {screen === 'ACHIEVEMENTS' && (
          <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-[#121624] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">الإنجازات</h2>
                <p className="mt-1 text-sm text-slate-400">
                  أكمل التحديات داخل العوالم الخمسة لفتح جميع الأوسمة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScreen('MENU')}
                className="min-h-[40px] rounded-xl border border-white/15 bg-[#181D2F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#222942]"
              >
                رجوع
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = save.unlockedAchievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`flex items-start gap-3 rounded-xl border p-4 ${
                      unlocked
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-white/10 bg-[#181D2F]'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        unlocked
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/5 text-slate-500'
                      }`}
                    >
                      <Award className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-sm font-bold text-white">
                          {ach.titleAr}
                        </h3>
                        <span className="text-xs text-slate-400">
                          · {unlocked ? 'مكتمل' : 'مقفل'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{ach.descriptionAr}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(screen === 'PLAYING' ||
          screen === 'PAUSED' ||
          screen === 'WIN' ||
          screen === 'GAME_OVER') && (
          <div className="flex w-full max-w-[900px] flex-col gap-3">
            {/* In-Game HUD */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121624] px-4 py-2.5">
              <div className="flex items-center gap-3 text-xs font-semibold sm:text-sm">
                <span className="text-white whitespace-nowrap">
                  {currentWorldConfig.nameAr} · مرحلة{' '}
                  <span className="tabular-nums">{currentLevelNum}/10</span>
                </span>
                {isOnlineMode && roomState && (
                  <span className="text-xs text-cyan-300 whitespace-nowrap">
                    · رمز {roomState.roomCode}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4 text-xs font-bold tabular-nums sm:text-sm">
                <div
                  className="flex items-center gap-1 text-rose-400"
                  aria-label={`الحياة ${hudHearts}`}
                >
                  {Array.from({ length: 3 }, (_, idx) => (
                    <Heart
                      key={idx}
                      className={`h-4 w-4 ${
                        idx < hudHearts ? 'fill-rose-500 text-rose-500' : 'text-slate-600'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-orange-400">جزر: {hudCarrots}</span>
                <span className="flex items-center gap-1 text-amber-400">
                  <Coins className="h-4 w-4" />
                  {hudGold}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    if (screen === 'PLAYING') {
                      gameAudio.stopMusic();
                      setScreen('PAUSED');
                    } else if (screen === 'PAUSED') {
                      gameAudio.startWorldMusic(currentWorldConfig);
                      setScreen('PLAYING');
                    }
                  }}
                  aria-label="إيقاف مؤقت"
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-[#1A2033] px-2.5 text-xs font-semibold text-white hover:bg-[#232B45]"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>إيقاف</span>
                </button>
              </div>
            </div>

            {/* Online Live Player Strip + Emotes */}
            {isOnlineMode && roomState && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/20 bg-[#101524] px-4 py-2 text-xs text-slate-300">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 whitespace-nowrap">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        wsConnected ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    <span>المتسابقون ({roomState.players.length}):</span>
                  </span>
                  {roomState.players.map((p) => (
                    <span
                      key={p.id}
                      className={`whitespace-nowrap tabular-nums rounded-md px-2 py-0.5 ${
                        p.id === roomState.selfId ? 'bg-amber-400/15 text-amber-200 font-bold' : ''
                      }`}
                    >
                      {p.name}: {p.carrots + p.gold}
                      {p.finishRank ? ` (#${p.finishRank})` : ''}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  {[
                    { id: 'wave', icon: '👋', label: 'تحية' },
                    { id: 'carrot', icon: '🥕', label: 'جزر' },
                    { id: 'fast', icon: '⚡', label: 'سريع' },
                    { id: 'trophy', icon: '🏆', label: 'الفوز' },
                  ].map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      title={em.label}
                      aria-label={em.label}
                      onClick={() =>
                        mpClientRef.current?.send({ type: 'player:emote', emote: em.id })
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#182036] text-sm hover:bg-[#232F4F] active:scale-90"
                    >
                      {em.icon}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 2D Canvas Viewport */}
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
              <canvas
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                className="block h-auto w-full touch-none"
              />

              {/* Pause Overlay */}
              {screen === 'PAUSED' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#0B0D14]/85 p-6 backdrop-blur-sm">
                  <h3 className="font-display text-2xl font-bold text-white">إيقاف مؤقت</h3>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.startWorldMusic(currentWorldConfig);
                        setScreen('PLAYING');
                      }}
                      className="min-h-[44px] rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-[#141023] hover:bg-amber-300"
                    >
                      متابعة اللعب
                    </button>
                    {!isOnlineMode && (
                      <button
                        type="button"
                        onClick={() => startStage(selectedWorld, currentLevelNum, false)}
                        className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                      >
                        إعادة المرحلة
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.stopMusic();
                        if (isOnlineMode) {
                          setScreen('ONLINE_LOBBY');
                        } else {
                          setScreen('MENU');
                        }
                      }}
                      className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                    >
                      {isOnlineMode ? 'العودة للغرفة' : 'القائمة الرئيسية'}
                    </button>
                  </div>
                </div>
              )}

              {/* Victory Overlay */}
              {screen === 'WIN' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#0B0D14]/90 p-6 text-center backdrop-blur-sm">
                  <Trophy className="h-12 w-12 text-amber-400" />
                  <h3 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    {isOnlineMode && myOnlineRank
                      ? `وصلت إلى البوابة في المركز #${myOnlineRank}!`
                      : `أحسنت! اكتملت المرحلة ${currentLevelNum}`}
                  </h3>
                  <p className="text-sm text-slate-300 tabular-nums">
                    جمعت {hudCarrots} جزر و {hudGold} ذهب في {currentWorldConfig.nameAr}
                  </p>
                  {newlyUnlockedIds.length > 0 && (
                    <p className="text-xs font-semibold text-emerald-400">
                      تم فتح إنجاز جديد: {newlyUnlockedIds.length} وسام!
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {isOnlineMode ? (
                      <>
                        {isRoomHost && (
                          <button
                            type="button"
                            onClick={() =>
                              mpClientRef.current?.send({ type: 'room:back_to_lobby' })
                            }
                            className="min-h-[44px] rounded-xl bg-cyan-400 px-6 py-2.5 text-sm font-bold text-[#071520] hover:bg-cyan-300"
                          >
                            إرجاع الغرفة لاختيار المرحلة التالية
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleLeaveOnlineRoom}
                          className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                        >
                          مغادرة الغرفة
                        </button>
                      </>
                    ) : (
                      <>
                        {currentLevelNum < 10 ? (
                          <button
                            type="button"
                            onClick={() =>
                              startStage(selectedWorld, currentLevelNum + 1, false)
                            }
                            className="min-h-[44px] rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-[#141023] hover:bg-amber-300"
                          >
                            المرحلة التالية
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setScreen('WORLDS')}
                            className="min-h-[44px] rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-[#141023] hover:bg-amber-300"
                          >
                            اختر العالم التالي
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startStage(selectedWorld, currentLevelNum, false)}
                          className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                        >
                          إعادة اللعب
                        </button>
                        <button
                          type="button"
                          onClick={() => setScreen('MENU')}
                          className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                        >
                          القائمة الرئيسية
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Game Over Overlay */}
              {screen === 'GAME_OVER' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#0B0D14]/90 p-6 text-center backdrop-blur-sm">
                  <h3 className="font-display text-2xl font-bold text-rose-400 sm:text-3xl">
                    انتهت المحاولات!
                  </h3>
                  <p className="text-sm text-slate-300">
                    لا تستسلم، يمكنك إعادة المحاولة وتجاوز العقبات بسهولة.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => startStage(selectedWorld, currentLevelNum, false)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-6 py-2.5 text-sm font-bold text-[#141023] hover:bg-amber-300"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>إعادة المحاولة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setScreen('WORLDS')}
                      className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                    >
                      اختيار مرحلة أخرى
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Smart Device Controls: Touch Arrows on Left + Jump on Right for Mobile; Clean Keyboard Hint on Desktop */}
            {isTouchDevice ? (
              <div
                dir="ltr"
                className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#121624] px-4 py-3 select-none"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="تحرك لليسار"
                    onPointerDown={() => {
                      inputRef.current.left = true;
                    }}
                    onPointerUp={() => {
                      inputRef.current.left = false;
                    }}
                    onPointerLeave={() => {
                      inputRef.current.left = false;
                    }}
                    onPointerCancel={() => {
                      inputRef.current.left = false;
                    }}
                    className="flex h-14 w-16 items-center justify-center rounded-xl border border-white/15 bg-[#1B2236] text-white active:scale-95 active:bg-amber-400 active:text-[#141023] touch-none"
                  >
                    <ArrowLeft className="h-6 w-6" />
                  </button>

                  <button
                    type="button"
                    aria-label="تحرك لليمين"
                    onPointerDown={() => {
                      inputRef.current.right = true;
                    }}
                    onPointerUp={() => {
                      inputRef.current.right = false;
                    }}
                    onPointerLeave={() => {
                      inputRef.current.right = false;
                    }}
                    onPointerCancel={() => {
                      inputRef.current.right = false;
                    }}
                    className="flex h-14 w-16 items-center justify-center rounded-xl border border-white/15 bg-[#1B2236] text-white active:scale-95 active:bg-amber-400 active:text-[#141023] touch-none"
                  >
                    <ArrowRight className="h-6 w-6" />
                  </button>
                </div>

                <button
                  type="button"
                  aria-label="قفز"
                  onPointerDown={() => {
                    inputRef.current.jumpPressed = true;
                    inputRef.current.jumpHeld = true;
                  }}
                  onPointerUp={() => {
                    inputRef.current.jumpHeld = false;
                  }}
                  onPointerLeave={() => {
                    inputRef.current.jumpHeld = false;
                  }}
                  onPointerCancel={() => {
                    inputRef.current.jumpHeld = false;
                  }}
                  className="flex h-14 min-w-[110px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 font-display text-base font-bold text-[#141023] shadow-[0_4px_0_#92400E] active:translate-y-0.5 active:bg-amber-300 touch-none"
                >
                  <ArrowUp className="h-5 w-5" />
                  <span>قفز</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-center rounded-xl border border-white/10 bg-[#121624]/80 px-4 py-2 text-xs text-slate-400">
                التحكم بلوحة المفاتيح: الأسهم أو A / D للحركة · المسافة أو W للقفز
              </div>
            )}

            {/* In-Game Online Voice Error + Quick Text Chat */}
            {isOnlineMode && roomState && (
              <div className="rounded-xl border border-white/10 bg-[#121624] p-3">
                {micError && (
                  <p className="mb-2 text-xs font-semibold text-rose-300">{micError}</p>
                )}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-1 flex-wrap items-center gap-2 overflow-hidden text-xs">
                    <span className="font-bold text-cyan-300 whitespace-nowrap">الدردشة:</span>
                    {chatMessages.length === 0 ? (
                      <span className="text-slate-500">اكتب رسالة لتظهر فوق رأس الأرنب...</span>
                    ) : (
                      chatMessages.slice(-2).map((msg) => (
                        <span
                          key={msg.id}
                          className="truncate max-w-[260px] rounded-lg bg-[#1A2033] px-2.5 py-1 text-slate-200"
                        >
                          <strong className="text-amber-300">{msg.senderName}:</strong> {msg.text}
                        </span>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendChat} className="flex items-center gap-2 sm:w-80">
                    <input
                      type="text"
                      maxLength={120}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="اكتب رسالة للغرفة..."
                      className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#0D101B] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="إرسال"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-400 text-[#071520] hover:bg-cyan-300"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
