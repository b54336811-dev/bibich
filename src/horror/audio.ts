export type MonsterVoiceCategory =
  | 'distant'
  | 'near'
  | 'catch'
  | 'trailer_catch'
  | 'whisper';

const DISTANT_LINES = [
  'وين تروحوا؟... نحكمكم!',
  'وين رايحين؟... ما تقدروا تهربوا، نحكمكم!',
];
const NEAR_LINES = [
  'سمعت صوتكم... أنا جاي!',
  'راني سمعت صوتكم... أنا جاي إليكم!',
];

class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ambientNodes: {
    oscs: OscillatorNode[];
    gains: GainNode[];
    src?: AudioBufferSourceNode;
  } | null = null;
  private dripInterval: number | null = null;
  private lastHeartbeatAt = 0;
  private lastBreathAt = 0;
  private lastVoiceAt = 0;
  private voiceCounter = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopAmbient();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private playWaterDrip() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const baseFreq = 920 + Math.random() * 480;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.65, now + 0.065);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  startAmbient() {
    if (this.muted || this.ambientNodes) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const buzzOsc = ctx.createOscillator();
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const gBuzz = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(38.9, ctx.currentTime);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(41.2, ctx.currentTime);

    buzzOsc.type = 'sawtooth';
    buzzOsc.frequency.setValueAtTime(60, ctx.currentTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(145, ctx.currentTime);

    g1.gain.setValueAtTime(0.065, ctx.currentTime);
    gBuzz.gain.setValueAtTime(0.012, ctx.currentTime);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g1);
    g1.connect(ctx.destination);

    buzzOsc.connect(gBuzz);
    gBuzz.connect(ctx.destination);

    const windBuf = this.createNoiseBuffer(ctx, 3.0);
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = windBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(310, ctx.currentTime);
    windFilter.Q.setValueAtTime(2.2, ctx.currentTime);
    g2.gain.setValueAtTime(0.032, ctx.currentTime);

    windSrc.connect(windFilter);
    windFilter.connect(g2);
    g2.connect(ctx.destination);

    osc1.start();
    osc2.start();
    buzzOsc.start();
    windSrc.start();

    this.ambientNodes = {
      oscs: [osc1, osc2, buzzOsc],
      gains: [g1, g2, gBuzz],
      src: windSrc,
    };

    if (typeof window !== 'undefined' && this.dripInterval === null) {
      this.dripInterval = window.setInterval(() => {
        if (!this.muted && Math.random() < 0.55) {
          this.playWaterDrip();
        }
      }, 2800);
    }
  }

  stopAmbient() {
    if (this.dripInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.dripInterval);
      this.dripInterval = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    if (!this.ambientNodes) return;
    for (const o of this.ambientNodes.oscs) {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // Ignore
      }
    }
    if (this.ambientNodes.src) {
      try {
        this.ambientNodes.src.stop();
        this.ambientNodes.src.disconnect();
      } catch {
        // Ignore
      }
    }
    for (const g of this.ambientNodes.gains) {
      g.disconnect();
    }
    this.ambientNodes = null;
  }

  playThunder(volume = 0.36) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const buf = this.createNoiseBuffer(ctx, 3.2);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + 2.9);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.06);
    gain.gain.linearRampToValueAtTime(volume * 0.55, now + 0.5);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 3.2);
  }

  playDoorSlam() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(580, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.45);
  }

  playFootstep(heavy = false, volume = 0.14) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = heavy ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(heavy ? 72 : 122, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 24 : 48, now + (heavy ? 0.25 : 0.095));

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.27 : 0.11));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (heavy ? 0.28 : 0.12));

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.08);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(heavy ? 650 : 1800, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(volume * 0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.08);
  }

  playElectricalSpark() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.09);
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.setValueAtTime(2400, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.09);
  }

  playShadowVanish(appearing: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    if (appearing) {
      osc.frequency.setValueAtTime(34, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.85);
    } else {
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.95);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, now);

    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.0);

    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.05);

    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.createNoiseBuffer(ctx, 1.05);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(appearing ? 380 : 720, now);
    bp.frequency.exponentialRampToValueAtTime(appearing ? 920 : 210, now + 0.95);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.005, now);
    ng.gain.linearRampToValueAtTime(0.14, now + 0.25);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(ctx.destination);
    nSrc.start(now);
    nSrc.stop(now + 1.05);
  }

  playMonsterBreath(proximityFactor: number) {
    const nowMs = performance.now();
    if (nowMs - this.lastBreathAt < 1400) return;
    this.lastBreathAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.28, Math.max(0.04, proximityFactor * 0.26));

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 1.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.linearRampToValueAtTime(540, now + 0.48);
    filter.frequency.linearRampToValueAtTime(190, now + 1.1);
    filter.Q.setValueAtTime(3.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.36);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 1.2);
  }

  playHeartbeat(proximityFactor: number) {
    const nowMs = performance.now();
    const interval = Math.max(340, 1020 - proximityFactor * 640);
    if (nowMs - this.lastHeartbeatAt < interval) return;
    this.lastHeartbeatAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.36, 0.08 + proximityFactor * 0.28);

    [0, 0.15].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 62 : 52, now + offset);
      osc.frequency.exponentialRampToValueAtTime(26, now + offset + 0.13);
      gain.gain.setValueAtTime(vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
  }

  /**
   * Speaks Arabic demonic/horror voice lines + overlays Web Audio eerie vocal resonance.
   * Returns the chosen line string so HUD/subtitles can display it cleanly.
   */
  playMonsterVoiceLine(
    category: MonsterVoiceCategory,
    force = false
  ): string | null {
    const nowMs = performance.now();
    if (!force && nowMs - this.lastVoiceAt < 5800) {
      return null;
    }
    this.lastVoiceAt = nowMs;
    this.voiceCounter++;

    let phrase = 'هل أنتم هنا؟';
    if (category === 'distant') {
      phrase = DISTANT_LINES[this.voiceCounter % DISTANT_LINES.length];
    } else if (category === 'near') {
      phrase = NEAR_LINES[this.voiceCounter % NEAR_LINES.length];
    } else if (category === 'catch') {
      phrase = 'قلت لكم نحكمكم!';
    } else if (category === 'trailer_catch') {
      phrase = 'عندي 20 سنة وأنا نتسناكم!';
    }

    const ctx = this.ensureContext();
    if (ctx) {
      const now = ctx.currentTime;
      const isWhisper = category === 'whisper';
      const isCatch = category === 'catch' || category === 'trailer_catch';

      // Atmospheric breathy formant wash
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 2.2);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isWhisper ? 920 : 280, now);
      filter.frequency.linearRampToValueAtTime(isWhisper ? 1420 : 520, now + 0.7);
      filter.frequency.linearRampToValueAtTime(isWhisper ? 640 : 180, now + 2.0);
      filter.Q.setValueAtTime(isWhisper ? 6.5 : 4.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(isCatch ? 0.24 : 0.16, now + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 2.15);

      // Deep monstrous vocal growl under monster lines
      if (!isWhisper) {
        const sub = ctx.createOscillator();
        const subG = ctx.createGain();
        sub.type = 'sawtooth';
        sub.frequency.setValueAtTime(isCatch ? 78 : 56, now);
        sub.frequency.exponentialRampToValueAtTime(34, now + 1.65);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(240, now);

        subG.gain.setValueAtTime(0.002, now);
        subG.gain.linearRampToValueAtTime(isCatch ? 0.22 : 0.12, now + 0.18);
        subG.gain.exponentialRampToValueAtTime(0.001, now + 1.75);

        sub.connect(lp);
        lp.connect(subG);
        subG.connect(ctx.destination);
        sub.start(now);
        sub.stop(now + 1.8);
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window && !this.muted) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.lang = 'ar-SA';
        const voices = window.speechSynthesis.getVoices();
        const arVoice = voices.find((v) => /^ar/i.test(v.lang));
        if (arVoice) utter.voice = arVoice;

        utter.pitch =
          category === 'whisper'
            ? 0.72
            : category === 'catch' || category === 'trailer_catch'
            ? 0.16
            : category === 'near'
            ? 0.26
            : 0.34;
        utter.rate =
          category === 'whisper'
            ? 0.74
            : category === 'catch' || category === 'trailer_catch'
            ? 0.85
            : 0.78;
        utter.volume = category === 'distant' ? 0.76 : 1.0;
        window.speechSynthesis.speak(utter);
      } catch {
        // Fallback synthesized demonic audio active
      }
    }

    return phrase;
  }

  playEerieWhisper() {
    this.playMonsterVoiceLine('whisper', true);
  }

  playJumpScare() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [195, 290, 435, 618, 860].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.42, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 0.95);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.02);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.05);
    });
  }

  playPickup(kind: 'key' | 'battery' | 'file') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = kind === 'key' ? [880, 1174] : kind === 'battery' ? [523, 659] : [440, 554];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.08);
      gain.gain.setValueAtTime(0.13, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.24);
    });
  }

  playGeneratorStart() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(44, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 1.45);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.7);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.75);
  }

  playFlashlightClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1450, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  playEscapeFanfare(secret: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = secret ? [392, 493.88, 587.33, 783.99] : [349.23, 440, 523.25];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.16);
      gain.gain.setValueAtTime(0.16, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.75);
    });
  }
}

export const horrorAudio = new HorrorAudioEngine();
