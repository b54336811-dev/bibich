import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Film,
  Flame,
  Globe,
  Link2,
  MessageSquare,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Skull,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { VoiceChatManager } from '../game/voice';
import { horrorAudio } from '../horror/audio';
import { MONSTER_INITIAL_SPAWN } from '../horror/hospitalMap';
import { HorrorMultiplayerClient } from '../horror/multiplayer';
import {
  getHorrorModeConfig,
  HORROR_MODES,
  SECRET_FILES,
  type HorrorChatMessage,
  type HorrorDifficulty,
  type HorrorOnlinePlayer,
  type HorrorPhase,
  type HorrorRoomSnapshot,
  type HorrorServerEvent,
  type MonsterAIState,
  type PublicHorrorRoom,
} from '../horror/types';
import { buildRoomInviteUrl, getSharedOrigin, isDevPreviewOrigin } from '../utils/appUrl';
import { NightmareTrailer3D } from './NightmareTrailer3D';
import { NightmareViewport3D } from './NightmareViewport3D';

interface NightmareModeGameProps {
  onClose: () => void;
  coverImage: string;
  initialRoomCode?: string | null;
  defaultPlayerName?: string;
  onActiveRoomChange?: (roomCode: string | null) => void;
  onOpenFriendsInvite?: () => void;
}

export function NightmareModeGame({
  onClose,
  coverImage,
  initialRoomCode = null,
  defaultPlayerName,
  onActiveRoomChange,
  onOpenFriendsInvite,
}: NightmareModeGameProps) {
  const [phase, setPhase] = useState<HorrorPhase>(() => (initialRoomCode ? 'LOBBY' : 'TRAILER'));
  const [difficulty, setDifficulty] = useState<HorrorDifficulty>('normal');
  const [muted, setMuted] = useState(false);

  // Online Multiplayer & Voice Chat state
  const [isOnline, setIsOnline] = useState(false);
  const nameEditedRef = useRef(false);
  const [playerName, setPlayerName] = useState(
    () => defaultPlayerName?.trim() || `ناجي #${100 + Math.floor(Math.random() * 899)}`
  );
  const [joinCodeInput, setJoinCodeInput] = useState(initialRoomCode ?? '');
  const [wsConnected, setWsConnected] = useState(false);
  const [roomState, setRoomState] = useState<HorrorRoomSnapshot | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicHorrorRoom[]>([]);
  const [isPublicRoom, setIsPublicRoom] = useState(true);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [speakingSet, setSpeakingSet] = useState<Record<string, boolean>>({});
  const [chatMessages, setChatMessages] = useState<HorrorChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [endedFilesCount, setEndedFilesCount] = useState(0);

  const mpRef = useRef<HorrorMultiplayerClient | null>(null);
  const voiceRef = useRef<VoiceChatManager | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const phaseRef = useRef<HorrorPhase>(phase);
  phaseRef.current = phase;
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

  const remotePlayersRef = useRef<
    Map<string, HorrorOnlinePlayer & { renderX: number; renderY: number; renderZ: number }>
  >(new Map());
  const remoteMonsterRef = useRef<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    aiState: MonsterAIState;
    updatedAt: number;
  }>({
    x: MONSTER_INITIAL_SPAWN.x,
    y: MONSTER_INITIAL_SPAWN.y,
    z: MONSTER_INITIAL_SPAWN.z,
    yaw: 0,
    aiState: 'PATROL',
    updatedAt: 0,
  });

  const sharedCollectedRef = useRef<Set<string>>(new Set());
  const sharedUnlockedDoorsRef = useRef<Set<string>>(new Set());
  const sharedOpenedContainersRef = useRef<Set<string>>(new Set());
  const sharedProgressRef = useRef<{
    generatorOn: boolean;
    labOpened: boolean;
    exitActivated: boolean;
    exitTimerEnd: number | null;
  }>({
    generatorOn: false,
    labOpened: false,
    exitActivated: false,
    exitTimerEnd: null,
  });

  const speakingRef = useRef<Record<string, boolean>>({});
  const speechBubblesRef = useRef<Map<string, { text: string; expiresAt: number }>>(new Map());
  const remoteAlertRef = useRef<{ text: string; seq: number }>({ text: '', seq: 0 });
  const pushRemoteAlert = useCallback((text: string) => {
    remoteAlertRef.current = { text, seq: remoteAlertRef.current.seq + 1 };
  }, []);

  useEffect(() => {
    return () => {
      horrorAudio.stopAmbient();
      voiceRef.current?.destroy();
      mpRef.current?.disconnect();
    };
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    horrorAudio.setMuted(next);
    if (!next && (phase === 'PLAYING' || phase === 'TRAILER')) {
      horrorAudio.startAmbient();
    }
  };

  const ensureVoice = useCallback(() => {
    if (voiceRef.current) return voiceRef.current;
    const mgr = new VoiceChatManager(
      (payload) => mpRef.current?.send({ type: 'rtc:signal', ...payload }),
      (speaking) => {
        const myId = selfIdRef.current;
        if (myId) {
          speakingRef.current = { ...speakingRef.current, [myId]: speaking };
          setSpeakingSet({ ...speakingRef.current });
        }
        mpRef.current?.send({ type: 'voice:speaking', speaking });
      }
    );
    voiceRef.current = mgr;
    return mgr;
  }, []);

  const resetLocalProgress = () => {
    sharedCollectedRef.current = new Set();
    sharedUnlockedDoorsRef.current = new Set();
    sharedOpenedContainersRef.current = new Set();
    sharedProgressRef.current = {
      generatorOn: false,
      labOpened: false,
      exitActivated: false,
      exitTimerEnd: null,
    };
    remoteMonsterRef.current = {
      x: MONSTER_INITIAL_SPAWN.x,
      y: MONSTER_INITIAL_SPAWN.y,
      z: MONSTER_INITIAL_SPAWN.z,
      yaw: 0,
      aiState: 'PATROL',
      updatedAt: 0,
    };
  };

  const ensureMp = useCallback(() => {
    if (mpRef.current) return mpRef.current;
    const client = new HorrorMultiplayerClient(
      (ev: HorrorServerEvent) => {
        if (ev.type === 'error') {
          setOnlineError(ev.message);
          return;
        }

        if (ev.type === 'rooms:listed') {
          setPublicRooms(ev.horrorRooms ?? []);
          return;
        }

        if (ev.type === 'horror:room_state') {
          setOnlineError(null);
          selfIdRef.current = ev.selfId;
          setIsOnline(true);
          setDifficulty(ev.difficulty);
          sharedCollectedRef.current = new Set(ev.collectedIds);
          sharedUnlockedDoorsRef.current = new Set(ev.unlockedDoors);
          sharedOpenedContainersRef.current = new Set(ev.openedContainers ?? []);
          sharedProgressRef.current = {
            generatorOn: ev.generatorOn,
            labOpened: ev.labOpened,
            exitActivated: ev.exitActivated,
            exitTimerEnd: ev.exitTimerEnd,
          };

          const voice = ensureVoice();
          voice.setSelfId(ev.selfId);

          const nextMap = new Map<
            string,
            HorrorOnlinePlayer & { renderX: number; renderY: number; renderZ: number }
          >();
          for (const p of ev.players) {
            if (p.id !== ev.selfId) {
              nextMap.set(p.id, { ...p, renderX: p.x, renderY: p.y, renderZ: p.z });
              void voice.connectToPeer(p.id);
            }
          }
          remotePlayersRef.current = nextMap;
          setRoomState(ev);

          if (ev.status === 'LOBBY') {
            setPhase('LOBBY');
          } else if (ev.status === 'PLAYING' && phaseRef.current !== 'PLAYING') {
            setPhase('PLAYING');
          }
          return;
        }

        if (ev.type === 'horror:started') {
          resetLocalProgress();
          setDifficulty(ev.difficulty);
          setIsOnline(true);
          const nextMap = new Map<
            string,
            HorrorOnlinePlayer & { renderX: number; renderY: number; renderZ: number }
          >();
          for (const p of ev.players) {
            if (p.id !== selfIdRef.current) {
              nextMap.set(p.id, { ...p, renderX: p.x, renderY: p.y, renderZ: p.z });
            }
          }
          remotePlayersRef.current = nextMap;
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'PLAYING',
                  difficulty: ev.difficulty,
                  players: ev.players,
                }
              : prev
          );
          setPhase('PLAYING');
          return;
        }

        if (ev.type === 'horror:player_joined') {
          if (ev.player.id !== selfIdRef.current) {
            remotePlayersRef.current.set(ev.player.id, {
              ...ev.player,
              renderX: ev.player.x,
              renderY: ev.player.y,
              renderZ: ev.player.z,
            });
            void voiceRef.current?.connectToPeer(ev.player.id);
          }
          setRoomState((prev) =>
            prev && !prev.players.some((p) => p.id === ev.player.id)
              ? { ...prev, players: [...prev.players, ev.player] }
              : prev
          );
          return;
        }

        if (ev.type === 'horror:player_left') {
          remotePlayersRef.current.delete(ev.playerId);
          voiceRef.current?.removePeer(ev.playerId);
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

        if (ev.type === 'horror:player_moved') {
          const existing = remotePlayersRef.current.get(ev.playerId);
          if (existing) {
            existing.x = ev.x;
            existing.y = ev.y;
            existing.z = ev.z;
            existing.yaw = ev.yaw;
            existing.hiding = ev.hiding;
            existing.flashlightOn = ev.flashlightOn;
            existing.alive = ev.alive;
            existing.escaped = ev.escaped;
          }
          return;
        }

        if (ev.type === 'horror:picked_up') {
          sharedCollectedRef.current.add(ev.itemId);
          if (ev.playerId !== selfIdRef.current) {
            pushRemoteAlert(`${ev.playerName} التقط عنصراً مهماً!`);
          }
          return;
        }

        if (ev.type === 'horror:door_unlocked') {
          sharedUnlockedDoorsRef.current.add(ev.doorId);
          horrorAudio.playDoorSlam();
          if (ev.playerName) {
            pushRemoteAlert(`قام ${ev.playerName} بفتح باب جديد!`);
          }
          return;
        }

        if (ev.type === 'horror:container_opened') {
          sharedOpenedContainersRef.current.add(ev.containerId);
          return;
        }

        if (ev.type === 'horror:generator_started') {
          sharedProgressRef.current.generatorOn = true;
          horrorAudio.playGeneratorStart();
          pushRemoteAlert(`شغّل ${ev.playerName} المولد الكهربائي — الحذر من الوحش!`);
          return;
        }

        if (ev.type === 'horror:lab_opened') {
          sharedProgressRef.current.labOpened = true;
          pushRemoteAlert(`فتح ${ev.playerName} المختبر السري!`);
          return;
        }

        if (ev.type === 'horror:exit_started') {
          sharedProgressRef.current.exitActivated = true;
          sharedProgressRef.current.exitTimerEnd = ev.timerEnd;
          pushRemoteAlert('تم تفعيل بوابة الخروج النهائية — اركض للنجاة!');
          return;
        }

        if (ev.type === 'horror:player_downed') {
          const remote = remotePlayersRef.current.get(ev.playerId);
          if (remote) {
            remote.alive = false;
            remote.hiding = false;
            remote.flashlightOn = false;
          }
          setRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  players: prev.players.map((p) =>
                    p.id === ev.playerId ? { ...p, alive: false } : p
                  ),
                }
              : prev
          );
          pushRemoteAlert(`سقط ${ev.playerName} أمام الوحش! باقي الناجين واصلوا الهروب!`);
          return;
        }

        if (ev.type === 'horror:monster_synced') {
          remoteMonsterRef.current = {
            x: ev.x,
            y: ev.y,
            z: ev.z,
            yaw: ev.yaw,
            aiState: ev.aiState,
            updatedAt: performance.now(),
          };
          return;
        }

        if (ev.type === 'horror:ended') {
          const filesFound = SECRET_FILES.filter((f) => sharedCollectedRef.current.has(f.id)).length;
          setEndedFilesCount(filesFound);
          setPhase(
            ev.ending === 'secret'
              ? 'ENDING_SECRET'
              : ev.ending === 'normal'
              ? 'ENDING_NORMAL'
              : 'GAME_OVER'
          );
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
          void voiceRef.current?.handleSignal(
            ev.fromId,
            ev.signalType,
            ev.sdp,
            ev.candidate
          );
        }
      },
      (connected) => setWsConnected(connected)
    );
    mpRef.current = client;
    return client;
  }, [ensureVoice, pushRemoteAlert]);

  useEffect(() => {
    if (initialRoomCode && !roomState) {
      setPhase('LOBBY');
      const client = ensureMp();
      client.connectAndJoin({
        type: 'horror:join',
        create: false,
        roomCode: initialRoomCode.toUpperCase(),
        name: playerNameRef.current.trim() || 'ناجٍ',
      });
    }
  }, [initialRoomCode, ensureMp, roomState]);

  useEffect(() => {
    if (phase !== 'LOBBY' || roomState) return;
    let cancelled = false;
    const loadHorrorRooms = async () => {
      try {
        const res = await fetch('/api/rooms');
        if (!res.ok) return;
        const data = (await res.json()) as { horrorRooms?: PublicHorrorRoom[] };
        if (!cancelled && Array.isArray(data.horrorRooms)) {
          setPublicRooms(data.horrorRooms);
        }
      } catch {
        // Ignore transient network error
      }
    };
    void loadHorrorRooms();
    const client = ensureMp();
    client.connectLobbyDirectory();
    client.send({ type: 'rooms:list' });
    const timer = window.setInterval(() => void loadHorrorRooms(), 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase, roomState, ensureMp]);

  const handleToggleMic = async () => {
    setMicError(null);
    const voice = ensureVoice();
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
      setMicError('تعذر تشغيل المايك. تأكد من إعطاء صلاحية الميكروفون للمتصفح.');
    }
  };

  const handleLeaveOnline = () => {
    voiceRef.current?.destroy();
    voiceRef.current = null;
    setMicEnabled(false);
    setMicError(null);
    speakingRef.current = {};
    setSpeakingSet({});
    setChatMessages([]);
    speechBubblesRef.current.clear();
    mpRef.current?.disconnect();
    mpRef.current = null;
    remotePlayersRef.current.clear();
    setRoomState(null);
    setIsOnline(false);
    setOnlineError(null);
  };

  const handleCreateRoom = () => {
    setOnlineError(null);
    const client = ensureMp();
    client.connectAndJoin({
      type: 'horror:join',
      create: true,
      isPublic: isPublicRoom,
      difficulty,
      name: playerName.trim() || 'الناجي الأول',
    });
  };

  const handleQuickMatch = () => {
    setOnlineError(null);
    const client = ensureMp();
    client.connectAndJoin({
      type: 'horror:join',
      quickMatch: true,
      isPublic: true,
      difficulty,
      name: playerName.trim() || 'ناجٍ',
    });
  };

  const handleJoinPublicRoom = (code: string) => {
    setOnlineError(null);
    const client = ensureMp();
    client.connectAndJoin({
      type: 'horror:join',
      create: false,
      roomCode: code,
      name: playerName.trim() || 'ناجٍ',
    });
  };

  const handleJoinRoom = () => {
    const cleaned = joinCodeInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setOnlineError('أدخل رمز الغرفة المكون من 4 أحرف أو أرقام.');
      return;
    }
    setOnlineError(null);
    const client = ensureMp();
    client.connectAndJoin({
      type: 'horror:join',
      create: false,
      roomCode: cleaned,
      name: playerName.trim() || 'ناجٍ',
    });
  };

  const handleCopyCode = async () => {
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
      const inviteUrl = buildRoomInviteUrl('horror', roomState.roomCode);
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2400);
    } catch {
      setInviteCopied(false);
    }
  };

  const startSoloNightmare = () => {
    handleLeaveOnline();
    resetLocalProgress();
    setIsOnline(false);
    setPhase('PLAYING');
  };

  const isHost = Boolean(roomState && roomState.hostId === roomState.selfId);
  const modeInfo = getHorrorModeConfig(difficulty);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="طور الرعب – NIGHTMARE MODE"
      className="fixed inset-0 z-50 flex flex-col bg-[#040508] text-white"
    >
      {/* 1. 60-Second 3D Animated Cinematic Trailer */}
      {phase === 'TRAILER' && (
        <div className="relative h-full w-full">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق اللعبة"
            className="absolute bottom-4 left-4 z-30 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-black/80 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
            <span>خروج</span>
          </button>
          <NightmareTrailer3D
            muted={muted}
            onToggleMute={toggleMute}
            onComplete={() => setPhase('LOBBY')}
          />
        </div>
      )}

      {/* 2. Nightmare Mode Lobby (5 Difficulty Modes + Solo / 1-4 Online Rooms by Code + Voice/Chat) */}
      {phase === 'LOBBY' && (
        <div className="flex flex-1 flex-col overflow-y-auto">
          <header className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0A0C12] px-5 py-3.5 sm:px-8">
            <div className="flex items-center gap-3">
              <Skull className="h-5 w-5 text-rose-500" />
              <span className="font-display text-lg font-bold text-white">
                طور الرعب · NIGHTMARE MODE
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPhase('TRAILER')}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#141722] px-3 text-xs font-semibold text-slate-200 hover:bg-[#1E2333]"
              >
                <Film className="h-4 w-4 text-rose-400" />
                <span className="hidden sm:inline">إعادة التريلر (60ث)</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-[#141722] text-slate-200 hover:text-white"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  handleLeaveOnline();
                  onClose();
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#141722] px-3 text-xs font-semibold text-slate-200 hover:bg-rose-950 hover:text-white"
              >
                <X className="h-4 w-4" />
                <span>خروج</span>
              </button>
            </div>
          </header>

          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 p-5 sm:p-8 lg:grid-cols-12">
            {/* Left Column: Poster + 5 Difficulty Modes */}
            <div className="space-y-5 lg:col-span-7">
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0D1017]">
                <img
                  src={coverImage}
                  alt="مستشفى سانت جود المهجور"
                  referrerPolicy="no-referrer"
                  className="aspect-video w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D1017] via-black/40 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <p className="text-xs font-semibold text-rose-400">
                    منظور الشخص الأول ثلاثي الأبعاد · 1–4 لاعبين
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-white">
                    الهروب من مستشفى سانت جود
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    اعثر على المفاتيح، شغّل المولد، اكشف الملفات السرية الأربعة، وافتح المختبر السري وباب الخروج.
                  </p>
                </div>
              </div>

              {/* 5 Difficulty Modes Selector */}
              <div className="rounded-2xl border border-white/10 bg-[#0D1017] p-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-white">
                    اختر طور الصعوبة
                  </h3>
                  {roomState && !isHost && (
                    <span className="text-xs text-slate-400">
                      المضيف يختار الطور للغرفة
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {HORROR_MODES.map((m) => {
                    const selected = difficulty === m.id;
                    const disabled = Boolean(roomState && !isHost);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setDifficulty(m.id);
                          if (roomState && isHost) {
                            mpRef.current?.send({
                              type: 'horror:update_mode',
                              difficulty: m.id,
                            });
                          }
                        }}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-right transition-colors ${
                          selected
                            ? `${m.accentClass} ring-1 ring-white/30`
                            : 'border-white/10 bg-[#131722] text-slate-300 hover:border-white/25'
                        } disabled:opacity-80`}
                      >
                        <span className="font-display text-sm font-bold text-white">
                          {m.nameAr}
                        </span>
                        <span className="mt-1 text-xs leading-relaxed text-slate-300">
                          {m.subtitleAr}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Solo Launch OR 1-4 Online Room with Code + Mic/Text Chat */}
            <div className="space-y-5 lg:col-span-5">
              {!roomState ? (
                <>
                  {/* Solo Play Card */}
                  <div className="rounded-2xl border border-rose-500/35 bg-[#120E14] p-5">
                    <h3 className="font-display text-lg font-bold text-white">
                      لعب فردي مباشر ({modeInfo.nameAr})
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      ادخل المستشفى بمفردك فوراً وواجه الكابوس أو استكشف الطوابق والغرف السرية.
                    </p>
                    <button
                      type="button"
                      onClick={startSoloNightmare}
                      className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-display text-sm font-bold text-white shadow-[0_6px_22px_rgba(225,29,72,0.35)] hover:bg-rose-500"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>بدء اللعب الفردي الآن</span>
                    </button>
                  </div>

                  {/* Online Room Creation & Join by Code */}
                  <div className="rounded-2xl border border-white/15 bg-[#0D1017] p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <Globe className="h-5 w-5 text-cyan-400" />
                      <h3 className="font-display text-lg font-bold text-white">
                        لعب أونلاين مع الأصدقاء (1–4 لاعبين)
                      </h3>
                    </div>

                    {onlineError && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                        {onlineError}
                      </div>
                    )}

                    {isDevPreviewOrigin() && (
                      <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100 space-y-2">
                        <p className="leading-relaxed">
                          أنت على رابط المعاينة الخاص؛ لكي يدخل صديقك نفس السيرفر أونلاين، افتح الرابط العام المشترك.
                        </p>
                        <a
                          href={getSharedOrigin()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block rounded-lg bg-amber-400 px-3 py-1 font-bold text-black hover:bg-amber-300"
                        >
                          فتح الرابط المشترك للأصدقاء
                        </a>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-300">
                        اسمك داخل المستشفى
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={playerName}
                        onChange={(e) => {
                          nameEditedRef.current = true;
                          setPlayerName(e.target.value);
                        }}
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#141925] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleQuickMatch}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 font-display text-sm font-bold text-[#071A12] shadow-[0_4px_0_#047857] hover:bg-emerald-300"
                    >
                      <Zap className="h-4 w-4 fill-current" />
                      <span>دخول سريع لغرفة مفتوحة الآن</span>
                    </button>

                    {/* Live Dedicated Horror Servers & Public Rooms List */}
                    <div className="rounded-xl border border-emerald-400/25 bg-[#121622] p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                          />
                          <span>سيرفرات الرعب النشطة ({publicRooms.length})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            mpRef.current?.send({ type: 'rooms:list' });
                            void fetch('/api/rooms')
                              .then((res) => (res.ok ? res.json() : null))
                              .then((data: { horrorRooms?: PublicHorrorRoom[] } | null) => {
                                if (data?.horrorRooms) setPublicRooms(data.horrorRooms);
                              })
                              .catch(() => {});
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#1A2033] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>تحديث</span>
                        </button>
                      </div>
                      {publicRooms.length === 0 ? (
                        <p className="mt-2 text-[11px] text-slate-400">
                          جاري تحميل السيرفرات... أو اضغط «دخول سريع» / «إنشاء غرفة» للبدء فوراً.
                        </p>
                      ) : (
                        <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
                          {publicRooms.map((r) => (
                            <div
                              key={r.code}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                                r.persistent
                                  ? 'border-emerald-400/25 bg-[#162030]'
                                  : 'border-white/10 bg-[#191F30]'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-white truncate">
                                  {r.serverName ?? r.hostName}
                                </span>{' '}
                                <span className="font-mono text-amber-300">#{r.code}</span>
                                <p className="text-[11px] text-slate-400">
                                  {r.persistent ? 'سيرفر رسمي · ' : ''}
                                  {getHorrorModeConfig(r.difficulty).nameAr} · {r.playerCount}/{r.maxPlayers} ·{' '}
                                  {r.status === 'PLAYING' ? 'مهمة جارية (ادخل الآن)' : 'متاح للانضمام'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleJoinPublicRoom(r.code)}
                                className="shrink-0 rounded-lg bg-cyan-400 px-2.5 py-1 text-[11px] font-bold text-[#071520] hover:bg-cyan-300"
                              >
                                دخول
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={isPublicRoom}
                        onChange={(e) => setIsPublicRoom(e.target.checked)}
                        className="h-4 w-4 accent-cyan-400"
                      />
                      <span>جعل الغرفة عامة ليراها اللاعبون الآخرون</span>
                    </label>

                    <button
                      type="button"
                      onClick={handleCreateRoom}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 font-display text-sm font-bold text-[#071520] hover:bg-cyan-300"
                    >
                      <Users className="h-4 w-4" />
                      <span>إنشاء غرفة خاصة برمز دعوة</span>
                    </button>

                    <div className="border-t border-white/10 pt-4">
                      <label className="block text-xs font-semibold text-slate-300">
                        لديك رمز دعوة؟ انضم لغرفة أصدقائك:
                      </label>
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={8}
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          placeholder="ABCD"
                          className="w-28 rounded-xl border border-white/15 bg-[#141925] px-3 py-2 text-center font-mono text-base font-bold tracking-widest text-amber-300 uppercase focus:border-amber-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleJoinRoom}
                          className="flex-1 min-h-[42px] rounded-xl bg-amber-400 px-4 py-2 font-display text-sm font-bold text-black hover:bg-amber-300"
                        >
                          دخول بالرمز
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Active Online Horror Lobby */
                <div className="rounded-2xl border border-cyan-500/35 bg-[#0D111A] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <span className="text-xs text-cyan-300">
                        {wsConnected ? 'متصل بالسيرفر مباشرة' : 'جاري الاتصال...'} · {roomState.players.length}/4 لاعبين
                        {roomState.serverName ? ` · ${roomState.serverName}` : ''}
                      </span>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-xs text-slate-400">رمز الدعوة:</span>
                        <span
                          dir="ltr"
                          className="rounded-lg border border-amber-400/40 bg-black px-3 py-1 font-mono text-xl font-black tracking-widest text-amber-300"
                        >
                          {roomState.roomCode}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode()}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#161E31] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E2842]"
                        >
                          {codeCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>نُسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 text-cyan-300" />
                              <span>نسخ الرمز</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyInviteLink()}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-2.5 py-1.5 text-xs font-bold text-[#071520] hover:bg-cyan-300"
                        >
                          {inviteCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>نُسخ الرابط</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3.5 w-3.5" />
                              <span>نسخ الرابط</span>
                            </>
                          )}
                        </button>
                        {onOpenFriendsInvite && (
                          <button
                            type="button"
                            onClick={onOpenFriendsInvite}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>دعوة صديق</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleLeaveOnline}
                        className="rounded-lg border border-white/10 px-3 py-1 text-[11px] text-slate-400 hover:text-white"
                      >
                        مغادرة
                      </button>
                    </div>
                  </div>

                  {/* Players + Voice Mic Button */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-200">اللاعبون</span>
                      <button
                        type="button"
                        onClick={() => void handleToggleMic()}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                          micEnabled
                            ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/15 bg-[#161B29] text-slate-300'
                        }`}
                      >
                        {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                        <span>{micEnabled ? 'المايك شغّال' : 'تشغيل المايك'}</span>
                      </button>
                    </div>
                    {micError && <p className="mt-1 text-xs text-rose-300">{micError}</p>}

                    <div className="mt-2.5 space-y-2">
                      {roomState.players.map((p) => {
                        const talking = Boolean(speakingSet[p.id]);
                        return (
                          <div
                            key={p.id}
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                              talking
                                ? 'border-emerald-400 bg-emerald-500/15'
                                : 'border-white/10 bg-[#141926]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="font-bold text-white">{p.name}</span>
                              {talking && <Mic className="h-3.5 w-3.5 text-emerald-400" />}
                            </div>
                            <span className="text-slate-400">
                              {p.id === roomState.hostId ? 'المضيف' : 'عضو'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Text Chat */}
                  <div className="rounded-xl border border-white/10 bg-[#121622] p-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                      <MessageSquare className="h-3.5 w-3.5 text-cyan-300" />
                      <span>دردشة الفريق</span>
                    </div>
                    <div className="my-2 h-24 space-y-1 overflow-y-auto text-xs">
                      {chatMessages.map((m) => (
                        <div key={m.id} className="rounded bg-black/40 px-2 py-1">
                          <strong className="text-amber-300">{m.senderName}: </strong>
                          <span className="text-slate-200">{m.text}</span>
                        </div>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!chatInput.trim()) return;
                        mpRef.current?.send({ type: 'chat:send', text: chatInput.trim() });
                        setChatInput('');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        maxLength={120}
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="رسالة للفريق..."
                        className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="إرسال"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-400 text-black"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </div>

                  {isHost ? (
                    <button
                      type="button"
                      onClick={() => mpRef.current?.send({ type: 'horror:start' })}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3 font-display text-base font-bold text-white hover:bg-rose-500"
                    >
                      <Flame className="h-5 w-5" />
                      <span>بدء الكابوس الجماعي الآن</span>
                    </button>
                  ) : (
                    <p className="text-center text-xs text-slate-400">
                      بانتظار المضيف لبدء المهمة ({modeInfo.nameAr})...
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Active 3D First-Person Horror Hospital */}
      {phase === 'PLAYING' && (
        <NightmareViewport3D
          difficulty={difficulty}
          isOnline={isOnline}
          wsConnected={wsConnected}
          isHost={!isOnline || isHost}
          selfId={selfIdRef.current}
          playerName={playerName}
          roomCode={roomState?.roomCode}
          initialPlayers={roomState?.players ?? []}
          remotePlayersRef={remotePlayersRef}
          remoteMonsterRef={remoteMonsterRef}
          sharedCollectedRef={sharedCollectedRef}
          sharedUnlockedDoorsRef={sharedUnlockedDoorsRef}
          sharedOpenedContainersRef={sharedOpenedContainersRef}
          sharedProgressRef={sharedProgressRef}
          remoteAlertRef={remoteAlertRef}
          speakingSet={speakingSet}
          chatMessages={chatMessages}
          speechBubblesRef={speechBubblesRef}
          micEnabled={micEnabled}
          muted={muted}
          onToggleMic={() => void handleToggleMic()}
          onToggleMute={toggleMute}
          onSendChat={(txt) => mpRef.current?.send({ type: 'chat:send', text: txt })}
          onSendNet={(msg) => mpRef.current?.send(msg)}
          onLocalEnd={(ending, filesFound) => {
            setEndedFilesCount(filesFound);
            setPhase(
              ending === 'secret'
                ? 'ENDING_SECRET'
                : ending === 'normal'
                ? 'ENDING_NORMAL'
                : 'GAME_OVER'
            );
          }}
          onExitToLobby={() => {
            horrorAudio.stopAmbient();
            if (isOnline && isHost) {
              mpRef.current?.send({ type: 'horror:back_to_lobby' });
            }
            setPhase('LOBBY');
          }}
        />
      )}

      {/* 4A. Normal Ending */}
      {phase === 'ENDING_NORMAL' && (
        <div className="flex flex-1 flex-col items-center justify-center bg-[#06090F] px-6 text-center">
          <Trophy className="h-14 w-14 text-amber-400" />
          <h2 className="mt-4 font-display text-3xl font-bold text-white">
            النهاية العادية — هروب من الكابوس!
          </h2>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300">
            تمكنتم من تشغيل المولد وفتح المختبر السري والهروب عبر بوابة الخروج قبل فوات الأوان، لكن سر التجربة رقم 0 في مستشفى سانت جود لا يزال ناقصاً ({endedFilesCount}/{SECRET_FILES.length} ملفات).
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setPhase('LOBBY')}
              className="min-h-[46px] rounded-xl bg-amber-400 px-6 py-2.5 font-display text-sm font-bold text-black hover:bg-amber-300"
            >
              إعادة اللعب للبحث عن الأسرار
            </button>
            <button
              type="button"
              onClick={() => {
                handleLeaveOnline();
                onClose();
              }}
              className="min-h-[46px] rounded-xl border border-white/15 bg-[#141824] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E2436]"
            >
              العودة للموقع
            </button>
          </div>
        </div>
      )}

      {/* 4B. Secret Ending (All 4 Files Discovered) */}
      {phase === 'ENDING_SECRET' && (
        <div className="flex flex-1 flex-col items-center justify-center bg-[#09050D] px-6 text-center">
          <Sparkles className="h-14 w-14 text-emerald-400" />
          <p className="mt-3 text-xs font-bold tracking-widest text-emerald-400">
            النهاية السرية الكاملة (4/4 ملفات سرية)
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold text-white sm:text-4xl">
            انكشفت الحقيقة الكاملة — نجاة أسطورية!
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300">
            جمعت كل الملفات السرية الأربعة، وكشفت سر الدكتور موريس وتجربته المحظورة داخل المختبر السري، وهربت من الوحش قبل انهيار البوابة النهائية. لقد أنهيت NIGHTMARE MODE بنسبة 100%!
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setPhase('LOBBY')}
              className="min-h-[46px] rounded-xl bg-emerald-500 px-6 py-2.5 font-display text-sm font-bold text-black hover:bg-emerald-400"
            >
              العودة لاختيار طور آخر
            </button>
            <button
              type="button"
              onClick={() => {
                handleLeaveOnline();
                onClose();
              }}
              className="min-h-[46px] rounded-xl border border-white/15 bg-[#141824] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E2436]"
            >
              العودة للموقع
            </button>
          </div>
        </div>
      )}

      {/* 4C. Game Over (Caught or Time Expired) */}
      {phase === 'GAME_OVER' && (
        <div className="flex flex-1 flex-col items-center justify-center bg-[#090305] px-6 text-center">
          <Skull className="h-16 w-16 text-rose-500" />
          <h2 className="mt-4 font-display text-3xl font-bold text-rose-400">
            لم تنجُ من الكابوس...
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-300">
            أمسك بك الوحش أو انتهى الوقت قبل الوصول لبوابة الخروج. استخدم الخزائن والطاولات للاختباء وأطفئ المصباح عند اقترابه!
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (isOnline) {
                  setPhase('LOBBY');
                } else {
                  startSoloNightmare();
                }
              }}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-rose-600 px-6 py-2.5 font-display text-sm font-bold text-white hover:bg-rose-500"
            >
              <RotateCcw className="h-4 w-4" />
              <span>المحاولة مجدداً</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleLeaveOnline();
                onClose();
              }}
              className="min-h-[46px] rounded-xl border border-white/15 bg-[#141824] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E2436]"
            >
              خروج للموقع
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
