import type { WorldConfig } from './types';

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicTimer: number | null = null;
  private stepIndex = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopMusic();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const start = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + durationSec);
      }

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Audio failure must never crash gameplay.
    }
  }

  playJump() {
    this.tone(290, 0.14, 'triangle', 0.08, 0, 560);
  }

  playCarrot() {
    this.tone(587.33, 0.08, 'sine', 0.09, 0);
    this.tone(880, 0.12, 'sine', 0.08, 0.055);
  }

  playGold() {
    this.tone(987.77, 0.08, 'triangle', 0.09, 0);
    this.tone(1318.51, 0.16, 'triangle', 0.09, 0.06);
  }

  playCheckpoint() {
    this.tone(523.25, 0.09, 'triangle', 0.08, 0);
    this.tone(659.25, 0.09, 'triangle', 0.08, 0.07);
    this.tone(783.99, 0.16, 'triangle', 0.09, 0.14);
  }

  playHurt() {
    this.tone(240, 0.18, 'sawtooth', 0.07, 0, 110);
  }

  playWin() {
    this.tone(523.25, 0.1, 'triangle', 0.09, 0);
    this.tone(659.25, 0.1, 'triangle', 0.09, 0.09);
    this.tone(783.99, 0.1, 'triangle', 0.09, 0.18);
    this.tone(1046.5, 0.28, 'triangle', 0.1, 0.27);
  }

  playLose() {
    this.tone(392, 0.15, 'triangle', 0.08, 0, 329.63);
    this.tone(293.66, 0.28, 'triangle', 0.08, 0.16, 196);
  }

  startWorldMusic(world: WorldConfig) {
    this.stopMusic();
    if (this.muted) return;
    this.stepIndex = 0;

    this.musicTimer = window.setInterval(() => {
      if (this.muted) return;
      const note = world.musicScale[this.stepIndex % world.musicScale.length];
      const bassNote = world.musicScale[0] * 0.5;
      this.tone(note, 0.18, 'sine', 0.028, 0);
      if (this.stepIndex % 2 === 0) {
        this.tone(bassNote, 0.24, 'triangle', 0.022, 0);
      }
      this.stepIndex += 1;
    }, world.musicTempoMs);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const gameAudio = new GameAudioEngine();
