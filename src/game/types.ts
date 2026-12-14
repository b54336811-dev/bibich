export type WorldId = 'forest' | 'city' | 'ocean' | 'space' | 'lava';

export type OutfitId = 'classic' | 'explorer' | 'pirate' | 'astronaut' | 'inferno';

export type GameScreen =
  | 'MENU'
  | 'ONLINE_LOBBY'
  | 'WORLDS'
  | 'OUTFITS'
  | 'ACHIEVEMENTS'
  | 'PLAYING'
  | 'PAUSED'
  | 'WIN'
  | 'GAME_OVER';

export interface WorldConfig {
  id: WorldId;
  order: number;
  nameAr: string;
  subtitleAr: string;
  descriptionAr: string;
  gravity: number;
  jumpForce: number;
  moveSpeed: number;
  skyTop: string;
  skyBottom: string;
  accentColor: string;
  platformTopColor: string;
  platformBodyColor: string;
  hazardColor: string;
  musicTempoMs: number;
  musicScale: number[];
}

export interface Platform {
  x: number;
  y: number;
  w: number;
  h: number;
  moving?: {
    axis: 'x' | 'y';
    range: number;
    speed: number;
    phase: number;
  };
}

export interface Collectible {
  id: string;
  type: 'carrot' | 'gold';
  x: number;
  y: number;
}

export interface Spike {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MovingTrap {
  x: number;
  y: number;
  r: number;
  axis: 'x' | 'y';
  range: number;
  speed: number;
  phase: number;
}

export interface Checkpoint {
  id: string;
  x: number;
  y: number;
}

export interface LevelData {
  worldId: WorldId;
  levelNumber: number;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  platforms: Platform[];
  collectibles: Collectible[];
  spikes: Spike[];
  traps: MovingTrap[];
  checkpoints: Checkpoint[];
  portal: { x: number; y: number };
}

export interface Outfit {
  id: OutfitId;
  nameAr: string;
  descriptionAr: string;
  costGold: number;
  furColor: string;
  earInnerColor: string;
  accentColor: string;
}

export interface Achievement {
  id: string;
  titleAr: string;
  descriptionAr: string;
}

export interface SaveProgress {
  completedLevels: Record<string, boolean>;
  unlockedLevelByWorld: Record<WorldId, number>;
  totalCarrots: number;
  totalGold: number;
  score: number;
  unlockedOutfits: OutfitId[];
  selectedOutfit: OutfitId;
  unlockedAchievements: string[];
  noHitClears: number;
}
