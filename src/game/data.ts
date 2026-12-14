import type {
  Achievement,
  Checkpoint,
  Collectible,
  LevelData,
  MovingTrap,
  Outfit,
  Platform,
  SaveProgress,
  Spike,
  WorldConfig,
  WorldId,
} from './types';

export const WORLDS: WorldConfig[] = [
  {
    id: 'forest',
    order: 1,
    nameAr: 'عالم الغابة',
    subtitleAr: 'أشجار وشلالات ومنصات خشبية',
    descriptionAr: 'ابدأ رحلتك بين الأشجار الشاهقة والجسور الخشبية والشلالات الصافية.',
    gravity: 0.56,
    jumpForce: -12.6,
    moveSpeed: 4.6,
    skyTop: '#38BDF8',
    skyBottom: '#BAE6FD',
    accentColor: '#22C55E',
    platformTopColor: '#4ADE80',
    platformBodyColor: '#78350F',
    hazardColor: '#DC2626',
    musicTempoMs: 280,
    musicScale: [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33],
  },
  {
    id: 'city',
    order: 2,
    nameAr: 'عالم المدينة',
    subtitleAr: 'مبانٍ شاهقة وأسطح وقفزات متقنة',
    descriptionAr: 'اقفز فوق ناطحات السحاب والمنصات الحضرية المضيئة عند الغسق.',
    gravity: 0.57,
    jumpForce: -12.7,
    moveSpeed: 4.75,
    skyTop: '#1E1B4B',
    skyBottom: '#F97316',
    accentColor: '#38BDF8',
    platformTopColor: '#38BDF8',
    platformBodyColor: '#334155',
    hazardColor: '#F43F5E',
    musicTempoMs: 240,
    musicScale: [440.0, 523.25, 587.33, 659.25, 783.99, 659.25, 523.25, 587.33],
  },
  {
    id: 'ocean',
    order: 3,
    nameAr: 'عالم البحر',
    subtitleAr: 'جزر ومنصات فوق الماء وسفن',
    descriptionAr: 'تنقل بين الجزر الاستوائية والأرصفة الخشبية فوق الأمواج الزرقاء.',
    gravity: 0.52,
    jumpForce: -12.3,
    moveSpeed: 4.65,
    skyTop: '#0284C7',
    skyBottom: '#E0F2FE',
    accentColor: '#06B6D4',
    platformTopColor: '#FACC15',
    platformBodyColor: '#92400E',
    hazardColor: '#EF4444',
    musicTempoMs: 260,
    musicScale: [392.0, 493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88],
  },
  {
    id: 'space',
    order: 4,
    nameAr: 'عالم الفضاء',
    subtitleAr: 'كواكب ومنصات عائمة وجاذبية خفيفة',
    descriptionAr: 'استفد من الجاذبية الخفيفة للتحليق بين المنصات النجمية والكواكب.',
    gravity: 0.38,
    jumpForce: -11.2,
    moveSpeed: 4.85,
    skyTop: '#050714',
    skyBottom: '#31105E',
    accentColor: '#A855F7',
    platformTopColor: '#C084FC',
    platformBodyColor: '#1E1B4B',
    hazardColor: '#FB7185',
    musicTempoMs: 310,
    musicScale: [329.63, 440.0, 493.88, 659.25, 739.99, 659.25, 493.88, 440.0],
  },
  {
    id: 'lava',
    order: 5,
    nameAr: 'عالم الحمم',
    subtitleAr: 'براكين وصخور متحركة ونيران',
    descriptionAr: 'التحدي الأخير فوق البحيرات البركانية والصخور المتحركة المشتعلة.',
    gravity: 0.58,
    jumpForce: -12.8,
    moveSpeed: 4.85,
    skyTop: '#2A0A0A',
    skyBottom: '#9A3412',
    accentColor: '#F59E0B',
    platformTopColor: '#FB923C',
    platformBodyColor: '#292524',
    hazardColor: '#EF4444',
    musicTempoMs: 220,
    musicScale: [293.66, 349.23, 440.0, 466.16, 587.33, 466.16, 440.0, 349.23],
  },
];

export const OUTFITS: Outfit[] = [
  {
    id: 'classic',
    nameAr: 'الأرنب الكلاسيكي',
    descriptionAr: 'الزي الأبيض الأصلي اللطيف.',
    costGold: 0,
    furColor: '#FFFFFF',
    earInnerColor: '#FDA4AF',
    accentColor: '#F59E0B',
  },
  {
    id: 'explorer',
    nameAr: 'مستكشف الغابة',
    descriptionAr: 'قبعة مغامرات ووشاح أخضر أنيق.',
    costGold: 15,
    furColor: '#FFFBEB',
    earInnerColor: '#FDA4AF',
    accentColor: '#16A34A',
  },
  {
    id: 'pirate',
    nameAr: 'قبطان البحر',
    descriptionAr: 'ربطة رأس بحرية وشارب ذهبي.',
    costGold: 30,
    furColor: '#F8FAFC',
    earInnerColor: '#FB7185',
    accentColor: '#0284C7',
  },
  {
    id: 'astronaut',
    nameAr: 'رائد الفضاء',
    descriptionAr: 'خوذة فضائية شفافة وبدلة نجمية.',
    costGold: 50,
    furColor: '#F1F5F9',
    earInnerColor: '#C4B5FD',
    accentColor: '#8B5CF6',
  },
  {
    id: 'inferno',
    nameAr: 'فارس الحمم',
    descriptionAr: 'تاج ذهبي وعباءة نارية متوهجة.',
    costGold: 75,
    furColor: '#FFF7ED',
    earInnerColor: '#FB923C',
    accentColor: '#EA580C',
  },
];

export const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first_carrot',
    titleAr: 'أول جزرة',
    descriptionAr: 'اجمع أول جزرة في مغامرتك.',
  },
  {
    id: 'carrot_lover',
    titleAr: 'جامع الجزر',
    descriptionAr: 'اجمع 30 جزرة في رصيدك الإجمالي.',
  },
  {
    id: 'gold_hunter',
    titleAr: 'صياد الذهب',
    descriptionAr: 'اجمع 25 قطعة ذهبية.',
  },
  {
    id: 'first_portal',
    titleAr: 'عبور البوابة',
    descriptionAr: 'أكمل أول مرحلة بنجاح.',
  },
  {
    id: 'no_hit_pro',
    titleAr: 'قفزات نظيفة',
    descriptionAr: 'أكمل أي مرحلة دون خسارة أي قلب.',
  },
  {
    id: 'forest_master',
    titleAr: 'بطل الغابة',
    descriptionAr: 'أكمل جميع المراحل العشر في عالم الغابة.',
  },
  {
    id: 'outfit_collector',
    titleAr: 'أناقة الأرنب',
    descriptionAr: 'افتح زياً إضافياً للأرنب.',
  },
  {
    id: 'world_traveler',
    titleAr: 'رحالة العوالم',
    descriptionAr: 'أكمل مرحلة واحدة على الأقل في كل من العوالم الخمسة.',
  },
];

export const DEFAULT_SAVE: SaveProgress = {
  completedLevels: {},
  unlockedLevelByWorld: {
    forest: 1,
    city: 1,
    ocean: 1,
    space: 1,
    lava: 1,
  },
  totalCarrots: 0,
  totalGold: 0,
  score: 0,
  unlockedOutfits: ['classic'],
  selectedOutfit: 'classic',
  unlockedAchievements: [],
  noHitClears: 0,
};

const SAVE_STORAGE_KEY = 'bunny_worlds_2d_save_v1';

export function loadProgress(): SaveProgress {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveProgress>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      unlockedLevelByWorld: {
        ...DEFAULT_SAVE.unlockedLevelByWorld,
        ...(parsed.unlockedLevelByWorld ?? {}),
      },
      completedLevels: parsed.completedLevels ?? {},
      unlockedOutfits:
        Array.isArray(parsed.unlockedOutfits) && parsed.unlockedOutfits.length > 0
          ? parsed.unlockedOutfits
          : ['classic'],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function saveProgress(progress: SaveProgress): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota issues safely.
  }
}

export function getWorldConfig(worldId: WorldId): WorldConfig {
  return WORLDS.find((w) => w.id === worldId) ?? WORLDS[0];
}

// Deterministic pseudo-random generator for reproducible 50 stages
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateLevel(worldId: WorldId, levelNumber: number): LevelData {
  const world = getWorldConfig(worldId);
  const clampedLevel = Math.max(1, Math.min(10, levelNumber));
  const seed = world.order * 1000 + clampedLevel * 37;
  const rand = createRng(seed);

  const height = 520;
  const baseFloorY = 415;
  const segmentCount = 8 + clampedLevel; // 9 to 18 platforms

  const platforms: Platform[] = [];
  const collectibles: Collectible[] = [];
  const spikes: Spike[] = [];
  const traps: MovingTrap[] = [];
  const checkpoints: Checkpoint[] = [];

  // Starting safe platform
  platforms.push({ x: 30, y: baseFloorY, w: 230, h: 120 });

  let cursorX = 260;
  let cursorY = baseFloorY;

  const checkpointIndices = new Set<number>();
  if (clampedLevel >= 3) {
    checkpointIndices.add(Math.floor(segmentCount / 2));
  }
  if (clampedLevel >= 7) {
    checkpointIndices.add(Math.floor((segmentCount * 3) / 4));
  }

  for (let i = 1; i <= segmentCount; i++) {
    const isCheckpoint = checkpointIndices.has(i);
    const difficulty = (world.order - 1) * 0.08 + (clampedLevel - 1) * 0.07;

    // Safe guaranteed-reachable jump gap and vertical delta
    const minGap = 62 + Math.min(34, difficulty * 28);
    const maxGap = 110 + Math.min(22, difficulty * 18);
    const gap = isCheckpoint ? 78 : Math.round(minGap + rand() * (maxGap - minGap));

    const maxStepUp = world.id === 'space' ? 88 : 74;
    const rawDeltaY = Math.round((rand() - 0.48) * 125);
    const clampedDeltaY = Math.max(-maxStepUp, Math.min(82, rawDeltaY));
    cursorY = Math.max(205, Math.min(430, cursorY + clampedDeltaY));

    const platW = isCheckpoint
      ? 195
      : Math.round(Math.max(108, 195 - clampedLevel * 6 - rand() * 35));
    const platH = cursorY > 365 ? height - cursorY + 30 : 28;
    const platX = cursorX + gap;

    const shouldMove =
      !isCheckpoint &&
      clampedLevel >= 3 &&
      i > 1 &&
      i < segmentCount &&
      rand() < 0.22 + clampedLevel * 0.025;

    const moving = shouldMove
      ? {
          axis: (rand() > 0.45 ? 'x' : 'y') as 'x' | 'y',
          range: rand() > 0.5 ? 36 : 28,
          speed: 1.4 + difficulty * 0.8,
          phase: rand() * Math.PI * 2,
        }
      : undefined;

    platforms.push({
      x: platX,
      y: cursorY,
      w: platW,
      h: platH,
      moving,
    });

    // Checkpoint flag on safe platform
    if (isCheckpoint) {
      checkpoints.push({
        id: `cp-${worldId}-${clampedLevel}-${i}`,
        x: platX + Math.round(platW / 2),
        y: cursorY,
      });
    }

    // Add carrots along jump arc & on platform
    collectibles.push({
      id: `c-arc-${i}`,
      type: 'carrot',
      x: Math.round(cursorX + gap * 0.5),
      y: Math.min(cursorY, platforms[platforms.length - 2].y) - 52,
    });

    if (i % 2 === 1 || rand() > 0.4) {
      collectibles.push({
        id: `c-plat-${i}`,
        type: 'carrot',
        x: Math.round(platX + platW * 0.35),
        y: cursorY - 34,
      });
    }

    // Gold coin rewards (higher jump or bonus platforms)
    if (i % 3 === 0 || rand() < 0.32) {
      collectibles.push({
        id: `g-${i}`,
        type: 'gold',
        x: Math.round(platX + platW * 0.68),
        y: cursorY - 68,
      });
    }

    // Add spikes on sufficiently wide, non-moving, non-checkpoint platforms
    if (
      !isCheckpoint &&
      !moving &&
      platW >= 145 &&
      (clampedLevel >= 2 || world.order >= 2) &&
      rand() < 0.36 + difficulty * 0.22
    ) {
      const spikeW = 30;
      const spikeX = Math.round(platX + platW * 0.5 - spikeW / 2);
      spikes.push({
        x: spikeX,
        y: cursorY - 18,
        w: spikeW,
        h: 18,
      });
    }

    // Add moving hazards (patrolling traps) on later levels
    if (
      !isCheckpoint &&
      (clampedLevel >= 4 || world.order >= 3) &&
      i > 2 &&
      rand() < 0.24 + difficulty * 0.16
    ) {
      traps.push({
        x: Math.round(platX + platW * 0.5),
        y: cursorY - 56,
        r: 14,
        axis: rand() > 0.5 ? 'y' : 'x',
        range: 34,
        speed: 2.1 + difficulty * 0.9,
        phase: rand() * Math.PI * 2,
      });
    }

    // Optional high bonus platform with extra gold
    if (!isCheckpoint && rand() < 0.28) {
      const bonusX = platX + 16;
      const bonusY = Math.max(125, cursorY - 92);
      platforms.push({
        x: bonusX,
        y: bonusY,
        w: 96,
        h: 22,
      });
      collectibles.push({
        id: `g-bonus-${i}`,
        type: 'gold',
        x: bonusX + 34,
        y: bonusY - 34,
      });
      collectibles.push({
        id: `g-bonus2-${i}`,
        type: 'gold',
        x: bonusX + 64,
        y: bonusY - 34,
      });
    }

    cursorX = platX + platW;
  }

  // Final Portal Platform
  const endGap = 76;
  const endX = cursorX + endGap;
  const endY = Math.max(240, Math.min(395, cursorY));
  platforms.push({
    x: endX,
    y: endY,
    w: 220,
    h: height - endY + 30,
  });

  collectibles.push({
    id: 'g-finish',
    type: 'gold',
    x: endX + 55,
    y: endY - 40,
  });

  return {
    worldId,
    levelNumber: clampedLevel,
    width: endX + 260,
    height,
    spawn: { x: 95, y: baseFloorY - 44 },
    platforms,
    collectibles,
    spikes,
    traps,
    checkpoints,
    portal: { x: endX + 145, y: endY - 48 },
  };
}
