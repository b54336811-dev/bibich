import type { Outfit, WorldConfig } from './types';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export function drawWorldBackground(
  ctx: CanvasRenderingContext2D,
  world: WorldConfig,
  camX: number,
  viewW: number,
  viewH: number,
  time: number
) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  skyGrad.addColorStop(0, world.skyTop);
  skyGrad.addColorStop(1, world.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  if (world.id === 'forest') {
    // Sun
    ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.beginPath();
    ctx.arc(viewW - 120, 82, 42, 0, Math.PI * 2);
    ctx.fill();

    // Distant hills & waterfalls
    for (let i = -1; i < 5; i++) {
      const hx = ((i * 280 - camX * 0.18) % (viewW + 320)) - 120;
      ctx.fillStyle = '#4ADE80';
      ctx.beginPath();
      ctx.ellipse(hx + 140, viewH - 70, 190, 130, 0, Math.PI, 0);
      ctx.fill();

      // Animated waterfall strip
      if (i % 2 === 0) {
        const wfX = hx + 110;
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(wfX, viewH - 180, 36, 180);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        for (let s = 0; s < 5; s++) {
          const sy = ((time * 90 + s * 36) % 170) + (viewH - 180);
          ctx.fillRect(wfX + 6 + (s % 2) * 14, sy, 6, 18);
        }
      }
    }

    // Foreground trees
    for (let i = -1; i < 7; i++) {
      const tx = ((i * 190 - camX * 0.35) % (viewW + 240)) - 80;
      ctx.fillStyle = '#78350F';
      ctx.fillRect(tx + 24, viewH - 120, 16, 120);
      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.arc(tx + 32, viewH - 135, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#16A34A';
      ctx.beginPath();
      ctx.arc(tx + 22, viewH - 145, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (world.id === 'city') {
    // Sunset / moon glow
    ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
    ctx.beginPath();
    ctx.arc(140, 120, 48, 0, Math.PI * 2);
    ctx.fill();

    // Skyscrapers parallax
    const heights = [210, 280, 175, 250, 310, 195, 240];
    for (let i = 0; i < 10; i++) {
      const bW = 86;
      const bH = heights[i % heights.length];
      const bx = ((i * 115 - camX * 0.25) % (viewW + 260)) - 90;
      const by = viewH - bH;
      ctx.fillStyle = i % 2 === 0 ? '#1E293B' : '#0F172A';
      ctx.fillRect(bx, by, bW, bH);

      // Lit windows
      ctx.fillStyle = 'rgba(250, 204, 21, 0.72)';
      for (let wy = by + 18; wy < viewH - 35; wy += 24) {
        for (let wx = bx + 12; wx < bx + bW - 18; wx += 22) {
          if ((wx + wy + i) % 3 !== 0) {
            ctx.fillRect(wx, wy, 10, 12);
          }
        }
      }
    }
  } else if (world.id === 'ocean') {
    // Tropical sun & clouds
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(130, 80, 38, 0, Math.PI * 2);
    ctx.fill();

    // Distant island + lighthouse
    const islandX = ((340 - camX * 0.16) % (viewW + 400));
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.ellipse(islandX, viewH - 65, 110, 36, 0, Math.PI, 0);
    ctx.fill();
    // Lighthouse
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(islandX - 10, viewH - 145, 20, 62);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(islandX - 10, viewH - 130, 20, 14);
    ctx.fillRect(islandX - 12, viewH - 154, 24, 10);

    // Sailing ship bobbing on waves
    const shipX = ((680 - camX * 0.28) % (viewW + 300));
    const shipBob = Math.sin(time * 2.2) * 4;
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.moveTo(shipX - 38, viewH - 68 + shipBob);
    ctx.lineTo(shipX + 38, viewH - 68 + shipBob);
    ctx.lineTo(shipX + 24, viewH - 48 + shipBob);
    ctx.lineTo(shipX - 24, viewH - 48 + shipBob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(shipX, viewH - 118 + shipBob);
    ctx.lineTo(shipX + 28, viewH - 74 + shipBob);
    ctx.lineTo(shipX, viewH - 74 + shipBob);
    ctx.closePath();
    ctx.fill();

    // Animated ocean waves at bottom
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(0, viewH - 58, viewW, 58);
    ctx.fillStyle = '#38BDF8';
    for (let wx = -40; wx < viewW + 40; wx += 48) {
      const waveY = viewH - 58 + Math.sin(time * 3 + wx * 0.05) * 4;
      ctx.beginPath();
      ctx.arc(wx, waveY, 26, Math.PI, 0);
      ctx.fill();
    }
  } else if (world.id === 'space') {
    // Twinkling stars
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 97 - camX * 0.08) % viewW + viewW) % viewW;
      const sy = (i * 53) % (viewH - 110);
      const alpha = 0.4 + 0.5 * Math.sin(time * 3 + i);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
      ctx.fillRect(sx, sy, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2);
    }

    // Ringed planet
    const px = ((260 - camX * 0.1) % (viewW + 300));
    ctx.fillStyle = '#A855F7';
    ctx.beginPath();
    ctx.arc(px, 115, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(px, 115, 62, 15, -0.25, 0, Math.PI * 2);
    ctx.stroke();

    // Moon
    const mx = ((640 - camX * 0.14) % (viewW + 300));
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(mx, 90, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (world.id === 'lava') {
    // Volcano silhouettes
    for (let i = 0; i < 5; i++) {
      const vx = ((i * 250 - camX * 0.2) % (viewW + 260)) - 90;
      ctx.fillStyle = '#451A03';
      ctx.beginPath();
      ctx.moveTo(vx, viewH - 40);
      ctx.lineTo(vx + 95, viewH - 220);
      ctx.lineTo(vx + 135, viewH - 220);
      ctx.lineTo(vx + 230, viewH - 40);
      ctx.closePath();
      ctx.fill();
    }

    // Rising embers
    for (let i = 0; i < 20; i++) {
      const ex = (i * 63 + Math.sin(time + i) * 18) % viewW;
      const ey = viewH - ((time * 45 + i * 38) % viewH);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 146, 60, 0.8)' : 'rgba(250, 204, 21, 0.8)';
      ctx.beginPath();
      ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing magma at bottom
    const lavaGrad = ctx.createLinearGradient(0, viewH - 46, 0, viewH);
    lavaGrad.addColorStop(0, '#FB923C');
    lavaGrad.addColorStop(1, '#DC2626');
    ctx.fillStyle = lavaGrad;
    ctx.fillRect(0, viewH - 42, viewW, 42);
  }
}

export function drawPlatform(
  ctx: CanvasRenderingContext2D,
  world: WorldConfig,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.fillStyle = world.platformBodyColor;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();

  // Top surface cap
  ctx.fillStyle = world.platformTopColor;
  ctx.beginPath();
  ctx.roundRect(x, y, w, Math.min(11, h), [8, 8, 3, 3]);
  ctx.fill();

  // Subtle highlight line
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x + 8, y + 2, Math.max(0, w - 16), 2);
}

export function drawCarrot(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
  const bob = Math.sin(time * 4.5 + x * 0.05) * 3.5;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(0.25);

  // Leafy top
  ctx.fillStyle = '#22C55E';
  ctx.beginPath();
  ctx.ellipse(-3, -12, 4, 7, -0.35, 0, Math.PI * 2);
  ctx.ellipse(3, -12, 4, 7, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Carrot body
  ctx.fillStyle = '#F97316';
  ctx.beginPath();
  ctx.moveTo(-7, -7);
  ctx.lineTo(7, -7);
  ctx.lineTo(0, 12);
  ctx.closePath();
  ctx.fill();

  // Crisp highlight
  ctx.strokeStyle = '#FDBA74';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2, -3);
  ctx.lineTo(2, -3);
  ctx.stroke();

  ctx.restore();
}

export function drawGoldCoin(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
  const bob = Math.sin(time * 4 + x * 0.04) * 4;
  const spinScale = 0.55 + 0.45 * Math.abs(Math.cos(time * 3.8 + x * 0.02));
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(spinScale, 1);

  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#CA8A04';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(-2, -6, 4, 12);

  ctx.restore();
}

export function drawSpike(
  ctx: CanvasRenderingContext2D,
  world: WorldConfig,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const count = 3;
  const toothW = w / count;
  ctx.fillStyle = world.hazardColor;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.2;

  for (let i = 0; i < count; i++) {
    const sx = x + i * toothW;
    ctx.beginPath();
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + toothW / 2, y);
    ctx.lineTo(sx + toothW, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

export function drawMovingTrap(
  ctx: CanvasRenderingContext2D,
  world: WorldConfig,
  x: number,
  y: number,
  r: number,
  time: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(time * 5);

  ctx.fillStyle = world.hazardColor;
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(-4, -r + 3);
    ctx.lineTo(0, -r - 6);
    ctx.lineTo(4, -r + 3);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FDE047';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawCheckpoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  activated: boolean,
  time: number
) {
  // Pole
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(x - 2, y - 48, 4, 48);

  // Flag wave
  const wave = Math.sin(time * 5) * 2.5;
  ctx.fillStyle = activated ? '#22C55E' : '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(x + 2, y - 46);
  ctx.lineTo(x + 28, y - 38 + wave);
  ctx.lineTo(x + 2, y - 28);
  ctx.closePath();
  ctx.fill();
}

export function drawPortal(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
  ctx.save();
  ctx.translate(x, y);

  // Outer aura
  const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 44);
  glow.addColorStop(0, 'rgba(216, 180, 254, 0.95)');
  glow.addColorStop(0.5, 'rgba(139, 92, 246, 0.75)');
  glow.addColorStop(1, 'rgba(139, 92, 246, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();

  // Rotating ring
  ctx.rotate(time * 2.4);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 32, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#C084FC';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 22, 0.6, 0, Math.PI * 2);
  ctx.stroke();

  // Inner bright core
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, 0, 7 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawCartoonBunny(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  facing: 1 | -1,
  vx: number,
  vy: number,
  onGround: boolean,
  walkPhase: number,
  outfit: Outfit,
  hurtFlash: number,
  time: number
) {
  if (hurtFlash > 0 && Math.floor(hurtFlash * 16) % 2 === 0) {
    return;
  }

  const cx = x + w / 2;
  const cy = y + h / 2;
  const isMoving = Math.abs(vx) > 0.3;
  const bounce = onGround && isMoving ? Math.abs(Math.sin(walkPhase)) * 3 : 0;
  const earTilt = Math.max(-0.35, Math.min(0.35, vy * 0.025));

  ctx.save();
  ctx.translate(cx, cy - bounce);
  ctx.scale(facing, 1);

  // Inferno cape behind bunny
  if (outfit.id === 'inferno') {
    ctx.fillStyle = '#EA580C';
    ctx.beginPath();
    ctx.moveTo(-6, -2);
    ctx.lineTo(-22, 16 + Math.sin(time * 8) * 3);
    ctx.lineTo(-4, 16);
    ctx.closePath();
    ctx.fill();
  }

  // Fluffy tail
  ctx.fillStyle = outfit.furColor;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(-14, 11, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Animated feet
  const stride = onGround && isMoving ? Math.sin(walkPhase) * 6 : !onGround ? 4 : 0;
  ctx.fillStyle = outfit.furColor;
  ctx.beginPath();
  ctx.ellipse(-5 - stride, 18, 6.5, 4.5, 0, 0, Math.PI * 2);
  ctx.ellipse(6 + stride, 18, 6.5, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Body
  ctx.fillStyle = outfit.furColor;
  ctx.beginPath();
  ctx.ellipse(0, 6, 13, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Scarf for Explorer
  if (outfit.id === 'explorer') {
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.roundRect(-10, -3, 20, 6, 3);
    ctx.fill();
  }

  // Ears
  for (const offset of [-5, 4]) {
    ctx.save();
    ctx.translate(offset, -16);
    ctx.rotate(-0.15 + earTilt);
    ctx.fillStyle = outfit.furColor;
    ctx.beginPath();
    ctx.ellipse(0, -9, 4.8, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = outfit.earInnerColor;
    ctx.beginPath();
    ctx.ellipse(0, -9, 2.2, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Head
  ctx.fillStyle = outfit.furColor;
  ctx.beginPath();
  ctx.arc(1, -8, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Outfit Headwear
  if (outfit.id === 'explorer') {
    ctx.fillStyle = '#CA8A04';
    ctx.beginPath();
    ctx.ellipse(1, -18, 15, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(1, -19, 8, Math.PI, 0);
    ctx.fill();
  } else if (outfit.id === 'pirate') {
    ctx.fillStyle = '#0284C7';
    ctx.beginPath();
    ctx.arc(1, -11, 12, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-3, -15, 7, 3);
  } else if (outfit.id === 'inferno') {
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(-7, -18);
    ctx.lineTo(-4, -26);
    ctx.lineTo(1, -20);
    ctx.lineTo(6, -26);
    ctx.lineTo(9, -18);
    ctx.closePath();
    ctx.fill();
  }

  // Rosy cheek & nose
  ctx.fillStyle = '#FDA4AF';
  ctx.beginPath();
  ctx.arc(4, -5, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F43F5E';
  ctx.beginPath();
  ctx.arc(11, -8, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Eye (blinks occasionally)
  const isBlinking = Math.sin(time * 2.1) > 0.97;
  ctx.fillStyle = '#0F172A';
  if (isBlinking) {
    ctx.fillRect(4, -11, 4, 1.5);
  } else {
    ctx.beginPath();
    ctx.arc(6.5, -11, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(7.3, -11.8, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Astronaut glass visor
  if (outfit.id === 'astronaut') {
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
    ctx.beginPath();
    ctx.arc(1, -9, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawPlayerNameTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  name: string,
  finishRank: number | null,
  isSelf = false,
  isSpeaking = false,
  chatText?: string
) {
  const label = finishRank ? `${name} (#${finishRank})` : name;
  ctx.save();
  ctx.font = 'bold 11px "IBM Plex Sans Arabic", system-ui, sans-serif';
  const metrics = ctx.measureText(label);
  const padX = 8;
  const speakingExtra = isSpeaking ? 14 : 0;
  const tagW = Math.max(40, metrics.width + padX * 2 + speakingExtra);
  const tagH = 21;
  const cx = x + w / 2;
  const tx = cx - tagW / 2;
  const ty = y - 38;

  ctx.fillStyle = isSelf ? 'rgba(245, 158, 11, 0.94)' : 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(tx, ty, tagW, tagH, 7);
  ctx.fill();

  ctx.strokeStyle = isSpeaking
    ? '#22C55E'
    : isSelf
    ? 'rgba(255, 255, 255, 0.7)'
    : 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = isSpeaking ? 2 : 1;
  ctx.stroke();

  if (isSpeaking) {
    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.arc(tx + 9, ty + tagH / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = isSelf ? '#141023' : '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx + (isSpeaking ? 5 : 0), ty + tagH / 2 + 0.5);

  // Optional floating text chat speech bubble
  if (chatText) {
    const snippet = chatText.length > 26 ? `${chatText.slice(0, 26)}...` : chatText;
    ctx.font = '600 11px "IBM Plex Sans Arabic", system-ui, sans-serif';
    const bWidth = Math.min(180, Math.max(46, ctx.measureText(snippet).width + 16));
    const bHeight = 22;
    const bx = cx - bWidth / 2;
    const by = ty - 28;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bWidth, bHeight, 8);
    ctx.fill();

    // Small triangle pointer
    ctx.beginPath();
    ctx.moveTo(cx - 4, by + bHeight);
    ctx.lineTo(cx + 4, by + bHeight);
    ctx.lineTo(cx, by + bHeight + 5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.fillText(snippet, cx, by + bHeight / 2 + 0.5);
  }

  ctx.restore();
}

const EMOTE_MAP: Record<string, string> = {
  wave: '👋',
  carrot: '🥕',
  trophy: '🏆',
  fast: '⚡',
};

export function drawEmoteBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  emote: string,
  progress01: number
) {
  const icon = EMOTE_MAP[emote] ?? '✨';
  const cx = x + w / 2;
  const floatY = y - 62 - progress01 * 18;
  const alpha = progress01 < 0.75 ? 1 : Math.max(0, (1 - progress01) * 4);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, floatY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.font = '16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, cx, floatY + 1);
  ctx.restore();
}

export function drawOffscreenTeammateArrow(
  ctx: CanvasRenderingContext2D,
  camX: number,
  viewW: number,
  viewH: number,
  targetX: number,
  targetY: number,
  name: string,
  accentColor: string,
  finishRank: number | null
) {
  const screenX = targetX - camX;
  if (screenX >= -18 && screenX <= viewW + 18) return;

  const isRight = screenX > viewW + 18;
  const distMeters = Math.max(1, Math.round(Math.abs(isRight ? screenX - viewW : -screenX) / 28));
  const clampedY = Math.max(46, Math.min(viewH - 46, targetY));
  const label = `${isRight ? '' : '◀ '}${name} (${distMeters}م)${finishRank ? ` #${finishRank}` : ''}${isRight ? ' ▶' : ''}`;

  ctx.save();
  ctx.font = 'bold 11px "IBM Plex Sans Arabic", system-ui, sans-serif';
  const boxW = Math.min(170, Math.max(76, ctx.measureText(label).width + 20));
  const boxH = 24;
  const bx = isRight ? viewW - boxW - 10 : 10;
  const by = clampedY - boxH / 2;

  ctx.fillStyle = 'rgba(11, 13, 20, 0.9)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5);
  ctx.restore();
}
