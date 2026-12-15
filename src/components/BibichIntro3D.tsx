import { useEffect, useRef, useState } from 'react';
import { SkipForward, Volume2, VolumeX } from 'lucide-react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { detectSoftwareWebGL } from '../horror/models';

interface BibichIntro3DProps {
  onFinish: () => void;
}

const INTRO_DURATION_SEC = 6.2;

function createGlowParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(147, 197, 253, 0.92)');
  grad.addColorStop(0.65, 'rgba(168, 85, 247, 0.45)');
  grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLetterShape(char: 'B' | 'I' | 'C' | 'H'): {
  shape: THREE.Shape;
  width: number;
} {
  const s = new THREE.Shape();

  if (char === 'I') {
    const w = 0.44;
    s.moveTo(0, -1.0);
    s.lineTo(w, -1.0);
    s.lineTo(w, 1.0);
    s.lineTo(0, 1.0);
    s.closePath();
    return { shape: s, width: w };
  }

  if (char === 'H') {
    const w = 1.24;
    const bar = 0.34;
    const midBot = -0.17;
    const midTop = 0.17;
    s.moveTo(0, -1.0);
    s.lineTo(bar, -1.0);
    s.lineTo(bar, midBot);
    s.lineTo(w - bar, midBot);
    s.lineTo(w - bar, -1.0);
    s.lineTo(w, -1.0);
    s.lineTo(w, 1.0);
    s.lineTo(w - bar, 1.0);
    s.lineTo(w - bar, midTop);
    s.lineTo(bar, midTop);
    s.lineTo(bar, 1.0);
    s.lineTo(0, 1.0);
    s.closePath();
    return { shape: s, width: w };
  }

  if (char === 'C') {
    const w = 1.18;
    const rOut = 1.0;
    const rIn = 0.64;
    const cx = 0.98;
    s.moveTo(w, 0.52);
    s.absarc(cx, 0, rOut, Math.PI * 0.24, Math.PI * 1.76, false);
    s.lineTo(w - 0.1, -0.52);
    s.lineTo(cx + rIn * Math.cos(Math.PI * 1.72), rIn * Math.sin(Math.PI * 1.72));
    s.absarc(cx, 0, rIn, Math.PI * 1.72, Math.PI * 0.28, true);
    s.closePath();
    return { shape: s, width: w + 0.18 };
  }

  // Sculpted metallic 'B' with two crisp inner counters
  const w = 1.16;
  s.moveTo(0, -1.0);
  s.lineTo(0.74, -1.0);
  s.bezierCurveTo(1.18, -1.0, 1.22, -0.1, 0.84, -0.02);
  s.bezierCurveTo(1.16, 0.08, 1.12, 1.0, 0.68, 1.0);
  s.lineTo(0, 1.0);
  s.closePath();

  const topHole = new THREE.Path();
  topHole.moveTo(0.32, 0.16);
  topHole.lineTo(0.62, 0.16);
  topHole.bezierCurveTo(0.84, 0.16, 0.84, 0.72, 0.6, 0.72);
  topHole.lineTo(0.32, 0.72);
  topHole.closePath();

  const botHole = new THREE.Path();
  botHole.moveTo(0.32, -0.72);
  botHole.lineTo(0.66, -0.72);
  botHole.bezierCurveTo(0.9, -0.72, 0.9, -0.14, 0.64, -0.14);
  botHole.lineTo(0.32, -0.14);
  botHole.closePath();

  s.holes.push(topHole, botHole);
  return { shape: s, width: w };
}

class IntroAudioSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private impactPlayed = false;

  start(): boolean {
    if (typeof window === 'undefined' || this.ctx) return Boolean(this.ctx);
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : 0.45, ctx.currentTime);
    master.connect(ctx.destination);
    this.master = master;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // 1. Deep cinematic sub-bass swell (0 -> 5.8s)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(38, now);
    sub.frequency.exponentialRampToValueAtTime(62, now + 3.4);
    sub.frequency.exponentialRampToValueAtTime(44, now + 5.8);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(95, now);
    subFilter.frequency.exponentialRampToValueAtTime(420, now + 3.6);
    subFilter.frequency.exponentialRampToValueAtTime(110, now + 5.8);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.32, now + 1.2);
    subGain.gain.linearRampToValueAtTime(0.24, now + 4.2);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 6.0);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(master);
    sub.start(now);
    sub.stop(now + 6.1);

    // 2. Ethereal blue-violet harmonic pad shimmer (1.0 -> 5.8s)
    [130.81, 196.0, 261.63, 311.13].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + 0.6);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.065, now + 2.2 + idx * 0.2);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 5.9);
      osc.connect(g);
      g.connect(master);
      osc.start(now + 0.5);
      osc.stop(now + 6.0);
    });

    return ctx.state === 'running';
  }

  unlock(): boolean {
    if (!this.ctx) return this.start();
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx.state === 'running';
  }

  playShockwaveImpact() {
    if (this.impactPlayed || this.muted || !this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') return;
    this.impactPlayed = true;
    const now = this.ctx.currentTime;

    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(140, now);
    boom.frequency.exponentialRampToValueAtTime(32, now + 0.85);
    bg.gain.setValueAtTime(0.55, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    boom.connect(bg);
    bg.connect(this.master);
    boom.start(now);
    boom.stop(now + 1.1);

    const chime = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(523.25, now);
    chime.frequency.exponentialRampToValueAtTime(783.99, now + 0.35);
    cg.gain.setValueAtTime(0.16, now);
    cg.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);
    chime.connect(cg);
    cg.connect(this.master);
    chime.start(now);
    chime.stop(now + 1.2);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.master = null;
    }
  }
}

export function BibichIntro3D({ onFinish }: BibichIntro3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const audioRef = useRef<IntroAudioSynth | null>(null);
  const [muted, setMuted] = useState(false);
  const [arabicOpacity, setArabicOpacity] = useState(0);
  const [containerFade, setContainerFade] = useState(1);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const totalDuration = reducedMotion ? 2.4 : INTRO_DURATION_SEC;

    const audio = new IntroAudioSynth();
    audioRef.current = audio;
    audio.start();

    const unlockOnce = () => {
      audio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce);

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020308);
    scene.fog = new THREE.FogExp2(0x030510, 0.042);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = width / Math.max(1, height);
    const camera = new THREE.PerspectiveCamera(48, aspect, 0.1, 100);
    const baseDist = aspect < 1 ? 12.2 / Math.max(0.48, aspect) : 9.4;
    camera.position.set(0, 0.4, baseDist);

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.72, 0.55, 0.72);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Blue & Purple Dramatic Studio Lighting
    const hemi = new THREE.HemisphereLight(0x3b82f6, 0x1e1b4b, 0.35);
    scene.add(hemi);

    const blueKey = new THREE.DirectionalLight(0x60a5fa, 3.6);
    blueKey.position.set(-5, 6, 8);
    scene.add(blueKey);

    const purpleRim = new THREE.DirectionalLight(0xc084fc, 3.2);
    purpleRim.position.set(6, -3, -5);
    scene.add(purpleRim);

    const sweepLight = new THREE.PointLight(0x93c5fd, 0, 16, 1.4);
    sweepLight.position.set(-6, 0.5, 3.2);
    scene.add(sweepLight);

    const backAuraLight = new THREE.PointLight(0x8b5cf6, 0, 18, 1.5);
    backAuraLight.position.set(0, 0, -2.2);
    scene.add(backAuraLight);

    // 3D Metallic Beveled "BIBICH" Letters
    const logoGroup = new THREE.Group();
    scene.add(logoGroup);

    const letterChars: ('B' | 'I' | 'C' | 'H')[] = ['B', 'I', 'B', 'I', 'C', 'H'];
    const gap = 0.28;
    const shapes = letterChars.map((ch) => createLetterShape(ch));
    const totalWidth =
      shapes.reduce((acc, item) => acc + item.width, 0) + gap * (shapes.length - 1);

    const letterMeshes: THREE.Mesh[] = [];
    const letterMats: THREE.MeshPhysicalMaterial[] = [];

    let cursorX = -totalWidth / 2;
    shapes.forEach((item, idx) => {
      const geo = new THREE.ExtrudeGeometry(item.shape, {
        depth: 0.42,
        bevelEnabled: true,
        bevelThickness: 0.065,
        bevelSize: 0.045,
        bevelSegments: 4,
        curveSegments: 16,
      });
      geo.translate(0, 0, -0.21);
      geo.computeVertexNormals();

      const mat = new THREE.MeshPhysicalMaterial({
        color: idx % 2 === 0 ? 0xdbeafe : 0xe9d5ff,
        metalness: 0.94,
        roughness: 0.14,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        emissive: new THREE.Color(idx % 2 === 0 ? 0x1d4ed8 : 0x7e22ce),
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cursorX, 0.2, 0);
      logoGroup.add(mesh);
      letterMeshes.push(mesh);
      letterMats.push(mat);
      cursorX += item.width + gap;
    });

    // Sparks & Floating Blue/Purple Energy Particles
    const particleTex = createGlowParticleTexture();
    const sparkCount = 420;
    const sparkPositions = new Float32Array(sparkCount * 3);
    const sparkColors = new Float32Array(sparkCount * 3);
    const sparkSpeeds = new Float32Array(sparkCount * 3);

    const cBlue = new THREE.Color(0x38bdf8);
    const cPurple = new THREE.Color(0xa855f7);
    const cWhite = new THREE.Color(0xe0f2fe);

    for (let i = 0; i < sparkCount; i++) {
      const r = 1.4 + Math.random() * 9.5;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 6.5;
      sparkPositions[i * 3] = Math.cos(theta) * r;
      sparkPositions[i * 3 + 1] = y;
      sparkPositions[i * 3 + 2] = Math.sin(theta) * r * 0.65 - 1.5;

      sparkSpeeds[i * 3] = (Math.random() - 0.5) * 0.5;
      sparkSpeeds[i * 3 + 1] = 0.25 + Math.random() * 0.7;
      sparkSpeeds[i * 3 + 2] = (Math.random() - 0.5) * 0.5;

      const pick = i % 5 === 0 ? cWhite : i % 2 === 0 ? cBlue : cPurple;
      sparkColors[i * 3] = pick.r;
      sparkColors[i * 3 + 1] = pick.g;
      sparkColors[i * 3 + 2] = pick.b;
    }

    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));

    const sparkMat = new THREE.PointsMaterial({
      size: 0.22,
      map: particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    scene.add(sparkPoints);

    // Expanding Shockwave Ring Behind Logo
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shockwaveRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.15, 64), ringMat);
    shockwaveRing.position.set(0, 0.2, -0.8);
    scene.add(shockwaveRing);

    const ring2Mat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shockwaveRing2 = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.88, 64), ring2Mat);
    shockwaveRing2.position.set(0, 0.2, -0.9);
    scene.add(shockwaveRing2);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const startMs = performance.now();
    let prevMs = startMs;
    let frameId = 0;
    let disposed = false;
    let finishedSent = false;

    const finishIntro = () => {
      if (finishedSent) return;
      finishedSent = true;
      audio.dispose();
      onFinishRef.current();
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, (now - prevMs) / 1000);
      prevMs = now;

      const t = (now - startMs) / 1000;
      const progress = Math.min(1, t / totalDuration);

      // 1. Sparks animate and fade in early (0.5s+) and fade out near end (4.9s+)
      const sparkAppear = THREE.MathUtils.clamp((t - 0.45) / 1.1, 0, 1);
      const sparkFadeOut = 1 - THREE.MathUtils.clamp((t - (totalDuration - 1.2)) / 1.0, 0, 1);
      sparkMat.opacity = sparkAppear * sparkFadeOut * 0.92;

      const posAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < sparkCount; i++) {
        arr[i * 3] += sparkSpeeds[i * 3] * dt;
        arr[i * 3 + 1] += sparkSpeeds[i * 3 + 1] * dt;
        arr[i * 3 + 2] += sparkSpeeds[i * 3 + 2] * dt;
        if (arr[i * 3 + 1] > 4.0) arr[i * 3 + 1] = -4.0;
      }
      posAttr.needsUpdate = true;
      sparkPoints.rotation.y += dt * 0.14;

      // 2. Metallic "BIBICH" letters emerge gradually with stagger & glowing rim
      letterMeshes.forEach((mesh, idx) => {
        const delay = 0.85 + idx * 0.16;
        const emerge = THREE.MathUtils.clamp((t - delay) / 1.15, 0, 1);
        const eased = 1 - Math.pow(1 - emerge, 3);
        const endFade = 1 - THREE.MathUtils.clamp((t - (totalDuration - 0.7)) / 0.7, 0, 1);

        mesh.position.z = THREE.MathUtils.lerp(-2.6, 0, eased);
        mesh.scale.setScalar(THREE.MathUtils.lerp(0.72, 1, eased));
        letterMats[idx].opacity = eased * endFade;
        letterMats[idx].emissiveIntensity =
          0.25 + Math.sin(t * 3.5 + idx) * 0.14 + (t > 4.2 && t < 5.0 ? 0.55 : 0);
      });

      // 3. Sweeping specular gleam light across letters + back aura
      const sweepPhase = THREE.MathUtils.clamp((t - 1.6) / 2.6, 0, 1);
      sweepLight.position.x = THREE.MathUtils.lerp(-6.5, 6.5, sweepPhase);
      sweepLight.intensity = sweepPhase > 0 && sweepPhase < 1 ? 8.5 : 2.2;
      backAuraLight.intensity = THREE.MathUtils.clamp((t - 1.0) / 1.8, 0, 1) * 5.2;

      // 4. Camera cinematic orbit + subtle tremor around shockwave
      const orbitP = THREE.MathUtils.clamp((t - 1.4) / 3.4, 0, 1);
      const orbitAngle = Math.sin(orbitP * Math.PI) * 0.34;
      const zoomOut =
        t > totalDuration - 0.9
          ? THREE.MathUtils.lerp(baseDist, baseDist * 0.62, (t - (totalDuration - 0.9)) / 0.9)
          : baseDist - Math.sin(orbitP * Math.PI) * 0.85;

      const shakeStrength =
        t >= 4.2 && t <= 4.75 ? (1 - (t - 4.2) / 0.55) * 0.09 : orbitP > 0 && orbitP < 1 ? 0.014 : 0;
      const shakeX = (Math.random() - 0.5) * shakeStrength;
      const shakeY = (Math.random() - 0.5) * shakeStrength;

      camera.position.set(
        Math.sin(orbitAngle) * zoomOut + shakeX,
        0.35 + Math.cos(orbitP * Math.PI * 2) * 0.18 + shakeY,
        Math.cos(orbitAngle) * zoomOut
      );
      camera.lookAt(0, 0.12, 0);

      // 5. Arabic subtitle «بيبيش» fade in (3.1s -> 4.9s, then gentle exit fade)
      const arIn = THREE.MathUtils.clamp((t - 3.05) / 0.85, 0, 1);
      const arOut = 1 - THREE.MathUtils.clamp((t - (totalDuration - 0.8)) / 0.8, 0, 1);
      setArabicOpacity(arIn * arOut);

      // 6. Shockwave pulse expanding outward from behind BIBICH (4.2s -> 5.5s)
      if (t >= 4.2) {
        audio.playShockwaveImpact();
        const waveP = THREE.MathUtils.clamp((t - 4.2) / 1.15, 0, 1);
        const waveScale = 1 + waveP * 11.5;
        shockwaveRing.scale.setScalar(waveScale);
        ringMat.opacity = (1 - waveP) * 0.85;

        const wave2P = THREE.MathUtils.clamp((t - 4.34) / 1.15, 0, 1);
        shockwaveRing2.scale.setScalar(1 + wave2P * 9.5);
        ring2Mat.opacity = (1 - wave2P) * 0.72;
      }

      // 7. Smooth camera dissolve into the homepage
      if (t >= totalDuration - 0.85) {
        const fadeOut = 1 - THREE.MathUtils.clamp((t - (totalDuration - 0.85)) / 0.85, 0, 1);
        setContainerFade(fadeOut);
      }

      if (progress >= 1) {
        finishIntro();
        return;
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(tick, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
    };

    window.addEventListener('resize', handleResize);
    frameId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      audio.dispose();
      particleTex.dispose();
      composer?.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[100] overflow-hidden bg-[#020308] select-none transition-opacity duration-300"
      style={{ opacity: containerFade }}
      aria-label="المقدمة السينمائية لشعار BIBICH"
    >
      <div ref={mountRef} className="h-full w-full" />

      {/* Arabic Subtitle «بيبيش» beneath 3D metallic BIBICH */}
      <div
        className="pointer-events-none fixed inset-x-0 top-[62%] z-10 flex flex-col items-center justify-center px-4 text-center"
        style={{
          opacity: arabicOpacity,
          transform: `translateY(${(1 - arabicOpacity) * 14}px)`,
        }}
      >
        <p className="font-display text-2xl font-bold tracking-wider text-sky-100 drop-shadow-[0_0_24px_rgba(96,165,250,0.85)] sm:text-4xl">
          بيبيش
        </p>
      </div>

      {/* Controls: Audio Toggle & Skip */}
      <div className="fixed top-4 left-4 right-4 z-20 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            audioRef.current?.setMuted(next);
            if (!next) audioRef.current?.unlock();
          }}
          aria-label={muted ? 'تشغيل صوت المقدمة' : 'كتم صوت المقدمة'}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#0A0D1A]/85 text-sky-200 transition-colors hover:border-sky-400/50 hover:text-white"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => {
            audioRef.current?.dispose();
            onFinishRef.current();
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#0A0D1A]/85 px-4 py-2 text-xs font-bold text-slate-100 transition-colors hover:border-purple-400/60 hover:bg-[#131830] hover:text-white whitespace-nowrap"
        >
          <SkipForward className="h-4 w-4 text-sky-400" />
          <span>تخطي المقدمة</span>
        </button>
      </div>
    </div>
  );
}
