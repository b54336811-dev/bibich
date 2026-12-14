import { useEffect, useRef, useState } from 'react';
import { SkipForward, Skull, Volume2, VolumeX } from 'lucide-react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { horrorAudio } from '../horror/audio';
import {
  createCeilingLampFixture,
  createDustParticles,
  createHospitalBedMesh,
  createMonsterModel,
  createPineTreeGroup,
  createProceduralHorrorTextures,
  createSurvivorModel,
  createWheelchairMesh,
  detectSoftwareWebGL,
  HorrorCinemaShader,
} from '../horror/models';

interface NightmareTrailer3DProps {
  onComplete: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

const DURATION_SEC = 60;

export function NightmareTrailer3D({
  onComplete,
  muted,
  onToggleMute,
}: NightmareTrailer3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [captionAr, setCaptionAr] = useState('');
  const [finished, setFinished] = useState(false);

  const triggeredBeatsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    triggeredBeatsRef.current.clear();
    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020305);
    scene.fog = new THREE.FogExp2(0x030508, 0.052);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 140);
    camera.position.set(0, 2.2, 28);

    // GPU Cinematic Post-Processing Pipeline (Bloom + Film Grain + Vignette + Chromatic Aberration)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let cinemaPass: ShaderPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.55, 0.45, 0.8);
      composer.addPass(bloomPass);
      cinemaPass = new ShaderPass(HorrorCinemaShader);
      cinemaPass.uniforms.uGrain.value = 0.065;
      cinemaPass.uniforms.uVignette.value = 1.25;
      composer.addPass(cinemaPass);
      composer.addPass(new OutputPass());
    }

    const textures = createProceduralHorrorTextures(renderer.capabilities.getMaxAnisotropy());

    // Storm & Interior Lighting
    const hemi = new THREE.HemisphereLight(0x1b2a3c, 0x060708, 0.22);
    scene.add(hemi);

    const lightningLight = new THREE.DirectionalLight(0xdbeafe, 0);
    lightningLight.position.set(-14, 24, 18);
    lightningLight.castShadow = !isSoftwareGl;
    scene.add(lightningLight);

    const corridorLamp = new THREE.PointLight(0x9be2cf, 1.8, 17, 1.8);
    corridorLamp.position.set(0, 3.6, 2);
    scene.add(corridorLamp);

    const lobbyLamp = new THREE.PointLight(0xe6a15c, 1.6, 16, 1.8);
    lobbyLamp.position.set(0, 3.6, 9.5);
    scene.add(lobbyLamp);

    // Wet Rain Ground + Reflective Interior Hospital Floor (Full PBR Normal + Roughness)
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0e1211,
      roughness: 0.28, // Rain-slick wet mud/asphalt reflections
      metalness: 0.1,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const floorMat = new THREE.MeshStandardMaterial({
      map: textures.floorTile,
      normalMap: textures.floorNormal,
      roughnessMap: textures.floorRoughness,
      roughness: 0.92,
      metalness: 0.08,
    });
    const interiorFloor = new THREE.Mesh(new THREE.PlaneGeometry(16, 38), floorMat);
    interiorFloor.rotation.x = -Math.PI / 2;
    interiorFloor.position.set(0, 0.02, 0);
    interiorFloor.receiveShadow = true;
    scene.add(interiorFloor);

    // Blood drag trail inside corridor (offset on Y + polygonOffset)
    const bloodDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 5.2),
      new THREE.MeshStandardMaterial({
        map: textures.bloodTrail,
        transparent: true,
        roughness: 0.18,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    bloodDecal.rotation.x = -Math.PI / 2;
    bloodDecal.position.set(-0.6, 0.035, 3.2);
    scene.add(bloodDecal);

    const wallMat = new THREE.MeshStandardMaterial({
      map: textures.hospitalWall,
      normalMap: textures.wallNormal,
      roughness: 0.85,
      metalness: 0.05,
    });
    const facadeMat = new THREE.MeshStandardMaterial({
      map: textures.hospitalWall,
      normalMap: textures.wallNormal,
      color: 0x45494b,
      roughness: 0.88,
    });

    // Architectural Hospital Facade + Portico Pillars & Concrete Steps
    const facadeLeft = new THREE.Mesh(new THREE.BoxGeometry(10, 9.5, 1.3), facadeMat);
    facadeLeft.position.set(-7.5, 4.75, 14);
    const facadeRight = new THREE.Mesh(new THREE.BoxGeometry(10, 9.5, 1.3), facadeMat);
    facadeRight.position.set(7.5, 4.75, 14);
    const facadeTop = new THREE.Mesh(new THREE.BoxGeometry(6.2, 5.8, 1.3), facadeMat);
    facadeTop.position.set(0, 6.6, 14);
    const porticoCanopy = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.45, 3.4), facadeMat);
    porticoCanopy.position.set(0, 4.1, 15.6);
    scene.add(facadeLeft, facadeRight, facadeTop, porticoCanopy);

    [-2.8, 2.8].forEach((px) => {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.0, 12), facadeMat);
      pillar.position.set(px, 2.0, 16.8);
      pillar.castShadow = true;
      scene.add(pillar);
    });
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.16, 0.8), groundMat);
      step.position.set(0, 0.08 + s * 0.12, 17.5 - s * 0.7);
      scene.add(step);
    }

    // Double Heavy Steel Entrance Doors with glass upper panes
    const doorMat = new THREE.MeshStandardMaterial({
      map: textures.rustedMetal,
      normalMap: textures.metalNormal,
      color: 0x3b4448,
      roughness: 0.42,
      metalness: 0.8,
    });
    const leftDoorPivot = new THREE.Group();
    leftDoorPivot.position.set(-2.2, 0, 14);
    const leftDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.7, 0.18), doorMat);
    leftDoorLeaf.position.set(1.1, 1.85, 0);
    leftDoorPivot.add(leftDoorLeaf);

    const rightDoorPivot = new THREE.Group();
    rightDoorPivot.position.set(2.2, 0, 14);
    const rightDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.7, 0.18), doorMat);
    rightDoorLeaf.position.set(-1.1, 1.85, 0);
    rightDoorPivot.add(rightDoorLeaf);
    scene.add(leftDoorPivot, rightDoorPivot);

    // Interior Corridor Walls, Acoustic Ceiling, Ceiling Pipes & Hanging Lamp Fixtures
    const leftCorridorWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.3, 36), wallMat);
    leftCorridorWall.position.set(-4.3, 2.15, -3);
    const rightCorridorWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.3, 36), wallMat);
    rightCorridorWall.position.set(4.3, 2.15, -3);
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 36),
      new THREE.MeshStandardMaterial({ map: textures.ceilingTile, roughness: 0.92 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 4.25, -3);
    scene.add(leftCorridorWall, rightCorridorWall, ceiling);

    // Ceiling conduits & hanging lamps
    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.35,
      metalness: 0.85,
    });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 34, 8), pipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(-3.4, 3.9, -3);
    scene.add(pipe);

    [9.5, 2, -5.5].forEach((lz, i) => {
      const lamp = createCeilingLampFixture(i === 2);
      lamp.position.set(0, 4.18, lz);
      scene.add(lamp);
    });

    // Corridor Props: Abandoned Wheelchair + Rusty Hospital Bed
    const wheelchair = createWheelchairMesh();
    wheelchair.position.set(-2.9, 0, 7.2);
    wheelchair.rotation.y = 0.65;
    scene.add(wheelchair);

    const bed = createHospitalBedMesh(textures.rustedMetal);
    bed.position.set(2.9, 0, 1.5);
    bed.rotation.y = -0.18;
    scene.add(bed);

    // Frosted Glass Partition inside Corridor (at z = -2)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x8ea7a5,
      roughness: 0.34,
      metalness: 0.05,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const glassPanel = new THREE.Mesh(new THREE.BoxGeometry(8.0, 3.9, 0.1), glassMat);
    glassPanel.position.set(0, 1.95, -2);
    scene.add(glassPanel);

    // Forest Pine Trees
    const treePositions = [
      [-13, 22],
      [-9, 25],
      [-16, 18],
      [11, 21],
      [15, 24],
      [9, 27],
      [-14, 10],
      [14, 10],
    ];
    for (let i = 0; i < treePositions.length; i++) {
      const [tx, tz] = treePositions[i];
      const tree = createPineTreeGroup(0.95 + (i % 3) * 0.22);
      tree.position.set(tx, 0, tz);
      scene.add(tree);
    }

    // Rain Storm outdoors & Dust Motes indoors
    const rainPoints = createDustParticles(900, 36, 18, 28, 0x94a3b8, 0.06, 0.42);
    rainPoints.position.set(0, 0, 22);
    scene.add(rainPoints);

    const dustPoints = createDustParticles(300, 7, 3.8, 28, 0xe2e8f0, 0.035, 0.24);
    dustPoints.position.set(0, 0.3, 2);
    scene.add(dustPoints);

    // 4 Survivors entering the hospital (20-30s)
    const survivorColors = ['#38bdf8', '#f59e0b', '#34d399', '#e11d48'];
    const survivors = survivorColors.map((col, idx) => {
      const rig = createSurvivorModel(col, idx === 0);
      rig.root.position.set(-1.5 + idx * 1.0, 0, 18.2 + (idx % 2) * 1.2);
      rig.root.rotation.y = Math.PI;
      scene.add(rig.root);
      return rig;
    });

    // Hyper-Detailed 16-Part Monster Rig
    const monster = createMonsterModel(textures);
    monster.root.position.set(-4.5, 0, -5.5);
    monster.root.visible = false;
    scene.add(monster.root);

    horrorAudio.startAmbient();
    if (!triggeredBeatsRef.current.has('t0')) {
      triggeredBeatsRef.current.add('t0');
      horrorAudio.playThunder(0.4);
    }

    const startMs = performance.now();
    let prevMs = startMs;
    let frameId = 0;
    let disposed = false;

    const triggerOnce = (key: string, fn: () => void) => {
      if (!triggeredBeatsRef.current.has(key)) {
        triggeredBeatsRef.current.add(key);
        fn();
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, (now - prevMs) / 1000);
      prevMs = now;
      const t = Math.min(DURATION_SEC, (now - startMs) / 1000);
      setElapsedSec(Math.floor(t));

      // Animate falling rain & drifting indoor dust
      const rainArr = rainPoints.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < rainArr.length; i += 3) {
        rainArr[i + 1] -= 18 * dt;
        rainArr[i] -= 1.8 * dt;
        if (rainArr[i + 1] < 0) {
          rainArr[i + 1] = 17;
          rainArr[i] = (Math.random() - 0.5) * 36;
        }
      }
      rainPoints.geometry.attributes.position.needsUpdate = true;
      dustPoints.rotation.y += dt * 0.03;

      if (cinemaPass) {
        cinemaPass.uniforms.uTime.value = t;
      }

      // 0–10s: Pitch black wind & thunder -> lightning reveals abandoned hospital in forest
      if (t < 10) {
        const reveal = THREE.MathUtils.clamp((t - 2.0) / 4.8, 0, 1);
        const flash =
          (t > 3.1 && t < 3.45) || (t > 3.6 && t < 3.85) || (t > 7.1 && t < 7.45)
            ? 3.8
            : 0.14 * reveal;
        lightningLight.intensity = flash;
        hemi.intensity = 0.02 + 0.24 * reveal;
        camera.position.set(
          Math.sin(t * 0.6) * 0.45,
          2.1 + reveal * 0.35 + Math.sin(t * 1.9) * 0.04,
          28.5 - reveal * 7.0
        );
        camera.lookAt(0, 3.1, 14);
        setCaptionAr(
          t < 3.1
            ? 'رياح باردة ورعد يشق صمت الغابة...'
            : 'مستشفى سانت جود المهجور — منتصف الليل'
        );
      }
      // 10–20s: Camera pushes through main doors into dark flickering corridor
      else if (t < 20) {
        triggerOnce('t10', () => horrorAudio.playFootstep(false, 0.16));
        const p = (t - 10) / 10;
        const doorOpen = THREE.MathUtils.clamp(p * 2.5, 0, 1);
        leftDoorPivot.rotation.y = doorOpen * (Math.PI * 0.48);
        rightDoorPivot.rotation.y = -doorOpen * (Math.PI * 0.48);

        camera.position.set(
          Math.sin(t * 1.5) * 0.16,
          1.78 + Math.sin(t * 3.2) * 0.04,
          THREE.MathUtils.lerp(21, 7.5, p)
        );
        camera.lookAt(0, 1.85, -8);

        const flicker = Math.sin(t * 31) * Math.cos(t * 17) > 0.15 ? 2.4 : 0.12;
        corridorLamp.intensity = flicker;
        lobbyLamp.intensity = flicker * 0.85;
        setCaptionAr('الباب يُفتح ببطء... أضواء الممرات المبللة تومض في العتمة');
      }
      // 20–30s: 4 survivors walk inside -> heavy doors slam violently behind them
      else if (t < 30) {
        const p = (t - 20) / 10;
        const walkProgress = THREE.MathUtils.clamp(p / 0.56, 0, 1);
        survivors.forEach((s, idx) => {
          s.root.position.z = THREE.MathUtils.lerp(18.2, 7.6 + (idx % 2) * 1.6, walkProgress);
          const swing = Math.sin(t * 6.5 + idx) * (walkProgress < 1 ? 0.36 : 0);
          s.leftLeg.rotation.x = swing;
          s.rightLeg.rotation.x = -swing;
          s.leftArm.rotation.x = -swing * 0.7;
          s.torsoGroup.position.y = 0.86 + Math.abs(Math.sin(t * 6.5 + idx)) * (walkProgress < 1 ? 0.03 : 0);
        });

        camera.position.set(1.7 * Math.sin(p * 1.4), 1.82, THREE.MathUtils.lerp(6.2, 11.2, p));
        camera.lookAt(0, 1.6, 13.8);

        if (p >= 0.58) {
          triggerOnce('slam', () => horrorAudio.playDoorSlam());
          const slamAmt = THREE.MathUtils.clamp((p - 0.58) * 9, 0, 1);
          leftDoorPivot.rotation.y = (1 - slamAmt) * (Math.PI * 0.48);
          rightDoorPivot.rotation.y = -(1 - slamAmt) * (Math.PI * 0.48);
          if (p < 0.74) {
            camera.position.x += (Math.random() - 0.5) * 0.18;
            camera.position.y += (Math.random() - 0.5) * 0.16;
          }
          setCaptionAr('أُغلقت الأبواب الحديدية بقوة خلفهم! حوصروا بالداخل...');
        } else {
          setCaptionAr('أربعة أشخاص يدخلون الممرات المظلمة...');
        }
      }
      // 30–40s: Heavy footsteps, monster silhouette with glowing crimson eyes stalks behind glass
      else if (t < 40) {
        const p = (t - 30) / 10;
        if (Math.floor(t * 1.3) > Math.floor((t - dt) * 1.3)) {
          horrorAudio.playFootstep(true, 0.22);
        }
        monster.root.visible = true;
        monster.setDissolve(1);
        monster.root.position.set(THREE.MathUtils.lerp(-4.0, 4.0, p), 0, -4.4);
        monster.root.rotation.y = Math.PI / 2;
        monster.leftLeg.rotation.x = Math.sin(t * 5.2) * 0.42;
        monster.rightLeg.rotation.x = -Math.sin(t * 5.2) * 0.42;
        monster.leftArm.rotation.x = -Math.sin(t * 5.2) * 0.28;
        monster.rightArm.rotation.x = Math.sin(t * 5.2) * 0.28;
        monster.jawPivot.rotation.x = 0.15 + Math.sin(t * 4) * 0.08;
        monster.heartCore.scale.setScalar(0.95 + Math.sin(t * 6) * 0.16);

        camera.position.set(0, 1.72, 4.6);
        camera.lookAt(monster.root.position.x * 0.45, 1.95, -4.4);
        corridorLamp.intensity = 1.2 + Math.sin(t * 21) * 0.65;
        lobbyLamp.intensity = 0.35;
        setCaptionAr('خطوات ثقيلة... ظل وحش عملاق يتحرك خلف زجاج الممر!');
      }
      // 40–50s: Lights die completely -> "هل أنتم هنا؟" -> Shadow dissolve monster reveal
      else if (t < 50) {
        triggerOnce('whisper', () => horrorAudio.playEerieWhisper());
        const p = (t - 40) / 10;
        lobbyLamp.intensity = 0;
        hemi.intensity = 0.015;

        // Smooth shadow materialization envelope between p=0.48 and p=0.82
        let revealAlpha = 0;
        if (p > 0.48 && p < 0.84) {
          if (p < 0.58) revealAlpha = (p - 0.48) / 0.1;
          else if (p > 0.72) revealAlpha = 1 - (p - 0.72) / 0.12;
          else revealAlpha = 1;
        }
        corridorLamp.intensity = revealAlpha > 0.1 ? 3.8 * revealAlpha : 0;
        monster.root.visible = revealAlpha > 0.02;
        monster.setDissolve(revealAlpha);
        monster.root.position.set(0, 0, 1.4);
        monster.root.rotation.y = 0;
        monster.headGroup.rotation.z = Math.sin(t * 28) * 0.25;
        monster.jawPivot.rotation.x = 0.38;

        if (cinemaPass) {
          cinemaPass.uniforms.uDanger.value = 0.25 + revealAlpha * 0.65;
        }
        camera.position.set(0, 1.75, 5.2);
        camera.lookAt(0, 2.05, 1.4);
        setCaptionAr('«هل أنتم هنا؟...»');
      }
      // 50–60s: Monster speaks "عندي 20 سنة وأنا نتسناكم!" as it corners & lunges -> blackout -> End card
      else {
        triggerOnce('trailerCatchLine', () =>
          horrorAudio.playMonsterVoiceLine('trailer_catch', true)
        );
        const p = (t - 50) / 10;
        if (p < 0.56) {
          const charge = Math.max(0, (p - 0.22) / 0.34);
          if (p >= 0.24) {
            triggerOnce('scare', () => horrorAudio.playJumpScare());
          }
          monster.root.visible = true;
          monster.setDissolve(1);
          monster.root.position.set(0, 0, THREE.MathUtils.lerp(1.9, 4.45, charge));
          monster.root.rotation.y = 0;
          monster.leftArm.rotation.x = -1.48;
          monster.rightArm.rotation.x = -1.48;
          monster.jawPivot.rotation.x = 0.65;
          monster.heartCore.scale.setScalar(1.0 + Math.sin(t * 14) * 0.2);
          corridorLamp.intensity = 3.4;
          if (cinemaPass) {
            cinemaPass.uniforms.uDanger.value = 1.0;
          }
          camera.position.set(
            (Math.random() - 0.5) * (0.08 + charge * 0.2),
            1.88 + (Math.random() - 0.5) * (0.08 + charge * 0.16),
            5.2
          );
          camera.lookAt(0, 2.32, monster.root.position.z);
          setCaptionAr('الوحش: «عندي 20 سنة وأنا نتسناكم!»');
        } else {
          horrorAudio.stopAmbient();
          setFinished(true);
          return;
        }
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
      camera.aspect = w / h;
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
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      horrorAudio.stopAmbient();
      textures.dispose();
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

  if (finished) {
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#030407] px-6 text-center">
        <Skull className="h-14 w-14 text-rose-500" />
        <p className="mt-5 font-display text-2xl font-bold text-slate-200 sm:text-4xl">
          لن يخرج الجميع أحياء...
        </p>
        <h2 className="mt-3 font-mono text-3xl font-black tracking-[0.22em] text-rose-500 sm:text-5xl">
          NIGHTMARE MODE
        </h2>
        <p className="mt-4 text-base text-slate-300 sm:text-lg">
          هل أنت مستعد لمواجهة الكابوس؟
        </p>

        <button
          type="button"
          onClick={onComplete}
          className="mt-8 inline-flex min-h-[54px] items-center justify-center gap-3 rounded-xl bg-rose-600 px-8 py-3 font-display text-lg font-bold text-white shadow-[0_8px_30px_rgba(225,29,72,0.45)] transition-transform hover:-translate-y-0.5 hover:bg-rose-500"
        >
          <span>ابدأ الكابوس</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black select-none">
      <div ref={mountRef} className="h-full w-full" />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 p-4 sm:p-6">
        <div className="pointer-events-auto rounded-lg border border-white/15 bg-black/80 px-3 py-1.5 font-mono text-xs text-slate-200 tabular-nums">
          00:{String(elapsedSec).padStart(2, '0')} / 01:00
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-black/80 text-white hover:bg-zinc-900"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              horrorAudio.stopAmbient();
              setFinished(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-black/80 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-zinc-900 hover:text-white whitespace-nowrap"
          >
            <SkipForward className="h-4 w-4" />
            <span>تخطي التريلر</span>
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-8 z-10 flex flex-col items-center px-6 text-center">
        <div className="max-w-2xl rounded-xl border border-white/10 bg-black/85 px-5 py-3">
          <p className="font-display text-sm font-semibold text-slate-100 sm:text-lg">
            {captionAr}
          </p>
        </div>
        <div className="mt-3 h-1 w-full max-w-md overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full bg-rose-600 transition-all duration-300"
            style={{ width: `${Math.min(100, (elapsedSec / DURATION_SEC) * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
