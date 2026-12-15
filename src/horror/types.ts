export type HorrorDifficulty =
  | 'easy'
  | 'normal'
  | 'slightly_hard'
  | 'extreme'
  | 'no_monster';

export interface HorrorModeConfig {
  id: HorrorDifficulty;
  nameAr: string;
  subtitleAr: string;
  monsterEnabled: boolean;
  monsterPatrolSpeed: number;
  monsterChaseSpeed: number;
  hearingRadiusWalk: number;
  hearingRadiusSprint: number;
  sightRange: number;
  batteryDrainPerSec: number;
  escapeTimerSec: number;
  accentClass: string;
}

export const HORROR_MODES: HorrorModeConfig[] = [
  {
    id: 'easy',
    nameAr: 'الطور السهل',
    subtitleAr: 'وحش أبطأ · بطارية تدوم طويلاً · وقت هروب أطول',
    monsterEnabled: true,
    monsterPatrolSpeed: 2.3,
    monsterChaseSpeed: 4.3,
    hearingRadiusWalk: 6.5,
    hearingRadiusSprint: 13.5,
    sightRange: 14,
    batteryDrainPerSec: 0.45,
    escapeTimerSec: 120,
    accentClass: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  },
  {
    id: 'normal',
    nameAr: 'الطور العادي',
    subtitleAr: 'التجربة المتوازنة الأصلية للمطاردة والاختباء',
    monsterEnabled: true,
    monsterPatrolSpeed: 2.9,
    monsterChaseSpeed: 5.3,
    hearingRadiusWalk: 9,
    hearingRadiusSprint: 18,
    sightRange: 18,
    batteryDrainPerSec: 0.72,
    escapeTimerSec: 90,
    accentClass: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  },
  {
    id: 'slightly_hard',
    nameAr: 'الطور الصعب قليلاً',
    subtitleAr: 'حواس أقوى للوحش ومطاردة أسرع في الممرات',
    monsterEnabled: true,
    monsterPatrolSpeed: 3.4,
    monsterChaseSpeed: 6.0,
    hearingRadiusWalk: 11.5,
    hearingRadiusSprint: 22,
    sightRange: 21,
    batteryDrainPerSec: 0.95,
    escapeTimerSec: 75,
    accentClass: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
  },
  {
    id: 'extreme',
    nameAr: 'الطور الإكستريم الصعب جداً',
    subtitleAr: 'وحش خاطف لا يرحم · بطارية شحيحة · وقت حرج',
    monsterEnabled: true,
    monsterPatrolSpeed: 4.1,
    monsterChaseSpeed: 6.85,
    hearingRadiusWalk: 15,
    hearingRadiusSprint: 28,
    sightRange: 25,
    batteryDrainPerSec: 1.25,
    escapeTimerSec: 60,
    accentClass: 'border-rose-600/60 bg-rose-600/15 text-rose-300',
  },
  {
    id: 'no_monster',
    nameAr: 'الطور الذي بدون وحش',
    subtitleAr: 'استكشاف المستشفى وحل الألغاز وكشف الأسرار بلا مطاردة',
    monsterEnabled: false,
    monsterPatrolSpeed: 0,
    monsterChaseSpeed: 0,
    hearingRadiusWalk: 0,
    hearingRadiusSprint: 0,
    sightRange: 0,
    batteryDrainPerSec: 0.35,
    escapeTimerSec: 180,
    accentClass: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
  },
];

export function getHorrorModeConfig(id: HorrorDifficulty): HorrorModeConfig {
  return HORROR_MODES.find((m) => m.id === id) ?? HORROR_MODES[1];
}

export type HorrorPhase =
  | 'TRAILER'
  | 'LOBBY'
  | 'PLAYING'
  | 'ENDING_NORMAL'
  | 'ENDING_SECRET'
  | 'GAME_OVER';

export type MonsterAIState =
  | 'PATROL'
  | 'SEARCH'
  | 'CHASE'
  | 'PAUSED_STALK'
  | 'AMBUSH_VANISHED';

export interface SecretFile {
  id: string;
  titleAr: string;
  floorLabel: string;
  excerptAr: string;
}

export const SECRET_FILES: SecretFile[] = [
  {
    id: 'file_1',
    titleAr: 'الملف #01: تقرير الجناح الغربي',
    floorLabel: 'الطابق الأرضي — عنبر المرضى',
    excerptAr:
      '«المريض رقم 14 لم يعد ينام. طوله تجاوز المترين والنصف، وعندما نطفئ المصابيح تتوهج عيناه بلون أحمر قانٍ ويسير نحو الصوت.»',
  },
  {
    id: 'file_2',
    titleAr: 'الملف #02: ملاحظات غرفة المولد',
    floorLabel: 'الطابق الأرضي — غرفة الطاقة',
    excerptAr:
      '«أمر د. موريس بفصل الكهرباء عن الممرات لمنعه من الهرب، لكنه تعلم الصيد في الظلام. تشغيل المولد يفتح باب المختبر السري لكنه يجذبه فوراً.»',
  },
  {
    id: 'file_3',
    titleAr: 'الملف #03: دفتر الدكتور موريس',
    floorLabel: 'الطابق العلوي — مكتب الإدارة',
    excerptAr:
      '«كان من المفترض أن يكون علاجاً لتجديد الخلايا، لكننا أيقظنا شيئاً قديماً داخله. الخزائن الحديدية والطاولات هي الملاذ الوحيد عند صمته المفاجئ.»',
  },
  {
    id: 'file_4',
    titleAr: 'الملف #04: الحقيقة في المختبر السري',
    floorLabel: 'المختبر السري المحظور',
    excerptAr:
      '«التجربة رقم 0 لم تكن مريضاً... بل أخي التوأم الذي ضحّيت به لفتح بوابة الخروج. إذا قرأت هذا ووصلت للباب الحي فأنت تحمل الحقيقة الكاملة.»',
  },
];

export interface HorrorWallBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  doorId?: string;
}

export interface HideSpotSpec {
  id: string;
  kind: 'locker' | 'table';
  labelAr: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  peekOffsetX: number;
  peekOffsetZ: number;
}

export interface HorrorPickupSpec {
  id: string;
  kind: 'ward_key' | 'generator_key' | 'lab_keycard' | 'battery' | 'secret_file';
  fileIndex?: number;
  labelAr: string;
  x: number;
  y: number;
  z: number;
  containerKind: 'drawer' | 'cabinet';
  containerRotY: number;
}

export interface HorrorDoorSpec {
  id: string;
  labelAr: string;
  requiredFlag: 'none' | 'ward_key' | 'generator_key' | 'lab_access' | 'exit_switch';
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotY: number;
}

export interface HorrorOnlinePlayer {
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

export interface HorrorChatMessage {
  id: string;
  playerId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface PublicHorrorRoom {
  code: string;
  serverName?: string;
  persistent?: boolean;
  hostName: string;
  difficulty: HorrorDifficulty;
  status: 'LOBBY' | 'PLAYING';
  playerCount: number;
  maxPlayers: number;
}

export interface HorrorRoomSnapshot {
  type: 'horror:room_state';
  selfId: string;
  roomCode: string;
  serverName?: string;
  persistent?: boolean;
  hostId: string;
  difficulty: HorrorDifficulty;
  status: 'LOBBY' | 'PLAYING';
  isPublic?: boolean;
  players: HorrorOnlinePlayer[];
  collectedIds: string[];
  unlockedDoors: string[];
  openedContainers?: string[];
  generatorOn: boolean;
  labOpened: boolean;
  exitActivated: boolean;
  exitTimerEnd: number | null;
}

export type HorrorServerEvent =
  | { type: 'error'; message: string }
  | { type: 'rooms:listed'; bunnyRooms: unknown[]; horrorRooms: PublicHorrorRoom[] }
  | HorrorRoomSnapshot
  | {
      type: 'horror:started';
      difficulty: HorrorDifficulty;
      players: HorrorOnlinePlayer[];
    }
  | { type: 'horror:player_joined'; player: HorrorOnlinePlayer }
  | { type: 'horror:player_left'; playerId: string; hostId: string }
  | {
      type: 'horror:player_moved';
      playerId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      hiding: boolean;
      flashlightOn: boolean;
      alive: boolean;
      escaped: boolean;
    }
  | {
      type: 'horror:picked_up';
      itemId: string;
      playerId: string;
      playerName: string;
    }
  | { type: 'horror:door_unlocked'; doorId: string; playerName?: string }
  | { type: 'horror:container_opened'; containerId: string; playerName?: string }
  | { type: 'horror:generator_started'; playerName: string }
  | { type: 'horror:lab_opened'; playerName: string }
  | { type: 'horror:exit_started'; timerEnd: number; playerName?: string }
  | { type: 'horror:player_downed'; playerId: string; playerName: string }
  | {
      type: 'horror:monster_synced';
      x: number;
      y: number;
      z: number;
      yaw: number;
      aiState: MonsterAIState;
    }
  | { type: 'horror:ended'; ending: 'normal' | 'secret' | 'gameover' }
  | {
      type: 'chat:message';
      id: string;
      playerId: string;
      senderName: string;
      text: string;
      timestamp: number;
    }
  | { type: 'voice:speaking_changed'; playerId: string; speaking: boolean }
  | {
      type: 'rtc:signal';
      fromId: string;
      signalType: 'offer' | 'answer' | 'ice';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    };

export type HorrorClientMessage =
  | { type: 'rooms:list' }
  | {
      type: 'horror:join';
      roomCode?: string;
      create?: boolean;
      quickMatch?: boolean;
      isPublic?: boolean;
      difficulty?: HorrorDifficulty;
      name: string;
    }
  | { type: 'horror:update_mode'; difficulty: HorrorDifficulty }
  | { type: 'horror:start' }
  | { type: 'horror:back_to_lobby' }
  | {
      type: 'horror:move';
      x: number;
      y: number;
      z: number;
      yaw: number;
      hiding: boolean;
      flashlightOn: boolean;
      alive: boolean;
      escaped: boolean;
    }
  | { type: 'horror:pickup'; itemId: string }
  | { type: 'horror:unlock_door'; doorId: string }
  | { type: 'horror:open_container'; containerId: string }
  | { type: 'horror:generator_on' }
  | { type: 'horror:lab_open' }
  | { type: 'horror:activate_exit'; durationSec: number }
  | { type: 'horror:player_down' }
  | {
      type: 'horror:monster_sync';
      x: number;
      y: number;
      z: number;
      yaw: number;
      aiState: MonsterAIState;
    }
  | { type: 'horror:end_game'; ending: 'normal' | 'secret' | 'gameover' }
  | { type: 'chat:send'; text: string }
  | { type: 'voice:speaking'; speaking: boolean }
  | {
      type: 'rtc:signal';
      targetId: string;
      signalType: 'offer' | 'answer' | 'ice';
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    };
