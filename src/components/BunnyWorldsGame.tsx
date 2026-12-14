import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  Coins,
  Heart,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Shirt,
  Trophy,
  Volume2,
  VolumeX,
  X,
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
  drawCarrot,
  drawCartoonBunny,
  drawCheckpoint,
  drawGoldCoin,
  drawMovingTrap,
  drawParticles,
  drawPlatform,
  drawPortal,
  drawSpike,
  drawWorldBackground,
  type Particle,
} from '../game/renderer';
import type { GameScreen, OutfitId, SaveProgress, WorldId } from '../game/types';

interface BunnyWorldsGameProps {
  onClose: () => void;
  coverImage: string;
  standaloneMode?: boolean;
}

const CANVAS_W = 880;
const CANVAS_H = 520;
const BUNNY_W = 32;
const BUNNY_H = 42;

export function BunnyWorldsGame({
  onClose,
  coverImage,
  standaloneMode = false,
}: BunnyWorldsGameProps) {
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;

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

  // Persist save changes
  useEffect(() => {
    saveProgress(save);
  }, [save]);

  // Stop music when unmounting
  useEffect(() => {
    return () => {
      gameAudio.stopMusic();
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

  const startStage = useCallback((worldId: WorldId, levelNumber: number) => {
    setSelectedWorld(worldId);
    setCurrentLevelNum(levelNumber);
    setHudHearts(3);
    setHudCarrots(0);
    setHudGold(0);
    setNewlyUnlockedIds([]);
    inputRef.current = { left: false, right: false, jumpPressed: false, jumpHeld: false };
    setScreen('PLAYING');
    gameAudio.startWorldMusic(getWorldConfig(worldId));
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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

    const collected = new Set<string>();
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

      // Compute current platform positions & deltas for this frame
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

      // Horizontal input
      const moveDir = (inputRef.current.right ? 1 : 0) - (inputRef.current.left ? 1 : 0);
      if (moveDir !== 0) {
        facing = moveDir > 0 ? 1 : -1;
        vx = moveDir * world.moveSpeed;
        walkPhase += 0.28 * dtScale;
      } else {
        vx *= 0.72;
        if (Math.abs(vx) < 0.15) vx = 0;
      }

      // Jump buffer & coyote time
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

      // Gravity
      vy = Math.min(14, vy + world.gravity * dtScale);

      // Horizontal move & collision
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

      // Vertical move & collision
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
          // Ride moving platform cleanly
          x += p.dx;
          y += p.dy;
        } else if (vy < 0 && y <= p.y + p.h && y + BUNNY_H > p.y + p.h) {
          y = p.y + p.h;
          vy = 0;
        }
      }

      // Pit fall check
      if (y > level.height + 50) {
        handleDamage(true);
        if (hearts <= 0) return;
      }

      // Collectibles collision
      const bunnyCx = x + BUNNY_W / 2;
      const bunnyCy = y + BUNNY_H / 2;
      for (const item of level.collectibles) {
        if (collected.has(item.id)) continue;
        const dist = Math.hypot(bunnyCx - item.x, bunnyCy - item.y);
        if (dist < 26) {
          collected.add(item.id);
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
          if (hearts <= 0) return;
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
          if (hearts <= 0) return;
          break;
        }
      }

      // Portal goal collision
      const portalDist = Math.hypot(bunnyCx - level.portal.x, bunnyCy - level.portal.y);
      if (portalDist < 36) {
        gameAudio.stopMusic();
        gameAudio.playWin();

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

      // Camera smooth follow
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
        if (collected.has(item.id)) continue;
        if (item.type === 'carrot') {
          drawCarrot(ctx, item.x, item.y, elapsedSec);
        } else {
          drawGoldCoin(ctx, item.x, item.y, elapsedSec);
        }
      }

      drawPortal(ctx, level.portal.x, level.portal.y, elapsedSec);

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
        activeOutfit,
        hurtTimer,
        elapsedSec
      );

      drawParticles(ctx, particles);

      ctx.restore();

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [screen, selectedWorld, currentLevelNum, activeOutfit, evaluateAchievements]);

  const handleUnlockOrSelectOutfit = (outfitId: OutfitId, costGold: number) => {
    if (save.unlockedOutfits.includes(outfitId)) {
      setSave((prev) => ({ ...prev, selectedOutfit: outfitId }));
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
  };

  const currentWorldConfig = getWorldConfig(selectedWorld);
  const completedCount = Object.keys(save.completedLevels).length;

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
            {completedCount} / 50 مرحلة مكتملة
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#141827] px-3 py-1.5 text-xs font-semibold tabular-nums">
            <span className="text-orange-400">جزر: {save.totalCarrots}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-amber-400">ذهب: {save.totalGold}</span>
          </div>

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
            <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
              <div className="relative md:col-span-7 aspect-video md:aspect-auto">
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

              <div className="flex flex-col justify-between gap-6 p-6 md:col-span-5 sm:p-8">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    مغامرة الأرنب الأبيض
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    اقفز بين المنصات عبر 5 عوالم و50 مرحلة، اجمع الجزر والذهب، وتفادَ الأشواك للوصول إلى البوابة.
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
                    onClick={() => startStage(selectedWorld, save.unlockedLevelByWorld[selectedWorld] ?? 1)}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 font-display text-base font-bold text-[#141023] transition-transform hover:-translate-y-0.5 hover:bg-amber-300"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    <span>بدء اللعب</span>
                  </button>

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
                      <span>الإنجازات ({save.unlockedAchievements.length}/{ACHIEVEMENTS.length})</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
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

            {/* World Selector Tabs */}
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
                    <span className="text-xs font-mono text-amber-300 tabular-nums">
                      0{w.order}
                    </span>
                    <span className="mt-0.5 font-display text-sm font-bold whitespace-nowrap">
                      {w.nameAr}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected World Info + 10 Stages */}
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
                      onClick={() => startStage(selectedWorld, stageNum)}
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
                <h2 className="font-display text-2xl font-bold text-white">
                  أزياء الأرنب
                </h2>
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
                <h2 className="font-display text-2xl font-bold text-white">
                  الإنجازات
                </h2>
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
                        unlocked ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/5 text-slate-500'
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
              <div className="flex items-center gap-3 text-xs sm:text-sm font-semibold">
                <span className="text-white whitespace-nowrap">
                  {currentWorldConfig.nameAr} · مرحلة{' '}
                  <span className="tabular-nums">{currentLevelNum}/10</span>
                </span>
              </div>

              <div className="flex items-center gap-4 text-xs sm:text-sm font-bold tabular-nums">
                <div className="flex items-center gap-1 text-rose-400" aria-label={`الحياة ${hudHearts}`}>
                  {Array.from({ length: 3 }, (_, idx) => (
                    <Heart
                      key={idx}
                      className={`h-4 w-4 ${idx < hudHearts ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}`}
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
                    <button
                      type="button"
                      onClick={() => startStage(selectedWorld, currentLevelNum)}
                      className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                    >
                      إعادة المرحلة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.stopMusic();
                        setScreen('MENU');
                      }}
                      className="min-h-[44px] rounded-xl border border-white/15 bg-[#181D2F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#222942]"
                    >
                      القائمة الرئيسية
                    </button>
                  </div>
                </div>
              )}

              {/* Victory Overlay */}
              {screen === 'WIN' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#0B0D14]/90 p-6 text-center backdrop-blur-sm">
                  <Trophy className="h-12 w-12 text-amber-400" />
                  <h3 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    أحسنت! اكتملت المرحلة {currentLevelNum}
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
                    {currentLevelNum < 10 ? (
                      <button
                        type="button"
                        onClick={() => startStage(selectedWorld, currentLevelNum + 1)}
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
                      onClick={() => startStage(selectedWorld, currentLevelNum)}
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
                      onClick={() => startStage(selectedWorld, currentLevelNum)}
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

            {/* Dedicated On-Screen Touch & Mouse Controls (Right, Left, Jump) */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#121624] px-4 py-3 select-none">
              <div className="flex items-center gap-3" dir="ltr">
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

              <span className="hidden sm:inline text-xs text-slate-400">
                التحكم: الأسهم أو A / D والمسافة للقفز، أو بالأزرار مباشرة
              </span>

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
          </div>
        )}
      </div>
    </div>
  );
}
