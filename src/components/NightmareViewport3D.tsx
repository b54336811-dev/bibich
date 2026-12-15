import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  DoorOpen,
  FileText,
  Flashlight,
  Footprints,
  KeyRound,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { horrorAudio } from '../horror/audio';
import {
  EXIT_GOAL_POS,
  findHospitalNextTarget,
  FREE_OPEN_DOOR_IDS,
  GENERATOR_POS,
  hasClearLineOfSight,
  HIDE_SPOTS,
  HOSPITAL_DOORS,
  HOSPITAL_WALLS,
  HORROR_PICKUPS,
  LAB_SWITCH_POS,
  MONSTER_INITIAL_SPAWN,
  MONSTER_PATROL_POINTS,
  resolveCollisionMove,
  UPPER_FLOOR_Y,
} from '../horror/hospitalMap';
import {
  createCeilingLampFixture,
  createDustParticles,
  createGeneratorMesh,
  createHospitalBedMesh,
  createHospitalDoorMesh,
  createItemContainerMesh,
  createLockerMesh,
  createMonsterModel,
  createPineTreeGroup,
  createProceduralHorrorTextures,
  createStaircaseGroup,
  createSurvivorModel,
  createTableMesh,
  createWheelchairMesh,
  detectSoftwareWebGL,
  HorrorCinemaShader,
  type HospitalDoorRig,
  type ItemContainerRig,
  type SurvivorRig,
} from '../horror/models';
import {
  getHorrorModeConfig,
  SECRET_FILES,
  type HorrorChatMessage,
  type HorrorClientMessage,
  type HorrorDifficulty,
  type HorrorOnlinePlayer,
  type MonsterAIState,
  type SecretFile,
} from '../horror/types';
import { useSmartDeviceMode } from '../utils/deviceMode';

interface ProjectedTag {
  id: string;
  name: string;
  color: string;
  screenX: number;
  screenY: number;
  speaking: boolean;
  chatText?: string;
}

interface TeammateHudItem {
  id: string;
  name: string;
  color: string;
  alive: boolean;
  hiding: boolean;
  escaped: boolean;
  distanceM: number;
  speaking: boolean;
}

interface NightmareViewport3DProps {
  difficulty: HorrorDifficulty;
  isOnline: boolean;
  wsConnected?: boolean;
  isHost: boolean;
  selfId: string | null;
  playerName: string;
  roomCode?: string;
  initialPlayers: HorrorOnlinePlayer[];
  remotePlayersRef: React.MutableRefObject<
    Map<string, HorrorOnlinePlayer & { renderX: number; renderY: number; renderZ: number }>
  >;
  remoteMonsterRef: React.MutableRefObject<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    aiState: MonsterAIState;
    updatedAt: number;
  }>;
  sharedCollectedRef: React.MutableRefObject<Set<string>>;
  sharedUnlockedDoorsRef: React.MutableRefObject<Set<string>>;
  sharedOpenedContainersRef: React.MutableRefObject<Set<string>>;
  sharedProgressRef: React.MutableRefObject<{
    generatorOn: boolean;
    labOpened: boolean;
    exitActivated: boolean;
    exitTimerEnd: number | null;
  }>;
  remoteAlertRef?: React.MutableRefObject<{ text: string; seq: number }>;
  speakingSet: Record<string, boolean>;
  chatMessages: HorrorChatMessage[];
  speechBubblesRef: React.MutableRefObject<Map<string, { text: string; expiresAt: number }>>;
  micEnabled: boolean;
  muted: boolean;
  onToggleMic: () => void;
  onToggleMute: () => void;
  onSendChat: (text: string) => void;
  onSendNet: (msg: HorrorClientMessage) => void;
  onLocalEnd: (ending: 'normal' | 'secret' | 'gameover', filesFound: number) => void;
  onExitToLobby: () => void;
}

const _projVec = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _toPeer = new THREE.Vector3();

export function NightmareViewport3D({
  difficulty,
  isOnline,
  wsConnected = true,
  isHost,
  selfId,
  playerName,
  roomCode,
  initialPlayers,
  remotePlayersRef,
  remoteMonsterRef,
  sharedCollectedRef,
  sharedUnlockedDoorsRef,
  sharedOpenedContainersRef,
  sharedProgressRef,
  remoteAlertRef,
  speakingSet,
  chatMessages,
  speechBubblesRef,
  micEnabled,
  muted,
  onToggleMic,
  onToggleMute,
  onSendChat,
  onSendNet,
  onLocalEnd,
  onExitToLobby,
}: NightmareViewport3DProps) {
  const { isTouchDevice } = useSmartDeviceMode();
  const isTouchRef = useRef(isTouchDevice);
  isTouchRef.current = isTouchDevice;

  const mode = useMemo(() => getHorrorModeConfig(difficulty), [difficulty]);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [battery, setBattery] = useState(100);
  const [stamina, setStamina] = useState(100);
  const [flashlightOn, setFlashlightOn] = useState(true);
  const [hidingLabel, setHidingLabel] = useState<string | null>(null);
  const [spectatorName, setSpectatorName] = useState<string | null>(null);
  const [teammatesHud, setTeammatesHud] = useState<TeammateHudItem[]>([]);
  const [promptAr, setPromptAr] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(
    'تجوّل في المستشفى، اعثر على المفاتيح، وشغّل المولد الكهربائي للهرب.'
  );
  const [activeFileModal, setActiveFileModal] = useState<SecretFile | null>(null);
  const [dangerLevel, setDangerLevel] = useState(0);
  const [monsterSubtitle, setMonsterSubtitle] = useState<string | null>(null);
  const [exitRemainingSec, setExitRemainingSec] = useState<number | null>(null);
  const [hudProgress, setHudProgress] = useState({
    wardKey: false,
    generatorKey: false,
    labCard: false,
    generatorOn: false,
    labOpened: false,
    exitActivated: false,
    filesCount: 0,
  });
  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [pointerLocked, setPointerLocked] = useState(false);

  const keysRef = useRef<Record<string, boolean>>({});
  const joystickRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const touchSprintRef = useRef(false);
  const interactRequestedRef = useRef(false);
  const flashlightToggleRequestedRef = useRef(false);
  const activeModalRef = useRef<SecretFile | null>(null);
  activeModalRef.current = activeFileModal;
  const speakingRef = useRef(speakingSet);
  speakingRef.current = speakingSet;
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const onLocalEndRef = useRef(onLocalEnd);
  onLocalEndRef.current = onLocalEnd;
  const onSendNetRef = useRef(onSendNet);
  onSendNetRef.current = onSendNet;

  const toastTimerRef = useRef<number | null>(null);
  const subtitleTimerRef = useRef<number | null>(null);
  const pushToast = (msg: string) => {
    setStatusToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setStatusToast(null), 4200);
  };
  const showMonsterLine = (line: string | null) => {
    if (!line) return;
    setMonsterSubtitle(`الوحش: «${line}»`);
    if (subtitleTimerRef.current) window.clearTimeout(subtitleTimerRef.current);
    subtitleTimerRef.current = window.setTimeout(() => setMonsterSubtitle(null), 3600);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      keysRef.current[e.code] = true;
      if (e.code === 'KeyE') {
        interactRequestedRef.current = true;
      } else if (e.code === 'KeyF') {
        flashlightToggleRequestedRef.current = true;
      } else if (e.code === 'Escape' && activeModalRef.current) {
        setActiveFileModal(null);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (subtitleTimerRef.current) window.clearTimeout(subtitleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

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
    scene.fog = new THREE.FogExp2(0x030508, 0.068);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(72, width / height, 0.08, 115);

    // GPU Post-Processing: UnrealBloom + Horror Film Grain / Vignette / Chromatic Aberration
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let cinemaPass: ShaderPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.48, 0.42, 0.82);
      composer.addPass(bloomPass);
      cinemaPass = new ShaderPass(HorrorCinemaShader);
      cinemaPass.uniforms.uGrain.value = 0.05;
      cinemaPass.uniforms.uVignette.value = 1.15;
      composer.addPass(cinemaPass);
      composer.addPass(new OutputPass());
    }

    const textures = createProceduralHorrorTextures(renderer.capabilities.getMaxAnisotropy());

    // Hemisphere + Emergency Corridor PointLights
    const hemi = new THREE.HemisphereLight(0x243242, 0x070809, 0.2);
    scene.add(hemi);

    const emergencyLights: THREE.PointLight[] = [];
    const lightPositions: [number, number, number][] = [
      [0, 3.6, 11],
      [-16, 3.6, 6],
      [16, 3.6, 6],
      [0, 3.6, -7],
      [-18, 3.6, -18],
      [18, 3.6, -18],
      [0, UPPER_FLOOR_Y + 3.6, 6],
      [-17, UPPER_FLOOR_Y + 3.6, -13],
      [17, UPPER_FLOOR_Y + 3.6, -13],
    ];
    for (let i = 0; i < lightPositions.length; i++) {
      const [lx, ly, lz] = lightPositions[i];
      const pt = new THREE.PointLight(0x8bc9bd, 0.48, 16, 1.8);
      pt.position.set(lx, ly, lz);
      scene.add(pt);
      emergencyLights.push(pt);

      const fixture = createCeilingLampFixture(i % 3 === 1);
      fixture.position.set(lx, ly + 0.45, lz);
      scene.add(fixture);
    }

    // Player Real PBR SpotLight + Translucent Volumetric Beam Cone
    const flashlight = new THREE.SpotLight(0xfff1d6, 5.8, 26, Math.PI / 5.4, 0.45, 1.35);
    flashlight.castShadow = !isSoftwareGl;
    flashlight.shadow.mapSize.set(512, 512);
    scene.add(camera);
    scene.add(flashlight);
    scene.add(flashlight.target);

    const beamGeo = new THREE.ConeGeometry(2.1, 8.5, 18, 1, true);
    beamGeo.translate(0, -4.25, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff5e0,
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const volumetricBeam = new THREE.Mesh(beamGeo, beamMat);
    volumetricBeam.position.set(0.16, -0.14, -0.3);
    camera.add(volumetricBeam);

    // Paired PBR Materials (Wet Puddles + Normal-Mapped Plaster & Metal)
    const floorMat = new THREE.MeshStandardMaterial({
      map: textures.floorTile,
      normalMap: textures.floorNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: textures.floorRoughness,
      roughness: 0.94,
      metalness: 0.08,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: textures.hospitalWall,
      normalMap: textures.wallNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.85,
      metalness: 0.05,
    });
    const ceilMat = new THREE.MeshStandardMaterial({
      map: textures.ceilingTile,
      roughness: 0.94,
    });
    const doorMat = new THREE.MeshStandardMaterial({
      map: textures.rustedMetal,
      normalMap: textures.metalNormal,
      color: 0x525a5e,
      roughness: 0.44,
      metalness: 0.78,
    });

    // Ground & Upper Floor Slabs + Ceiling
    const groundSlab = new THREE.Mesh(new THREE.BoxGeometry(52, 0.2, 44), floorMat);
    groundSlab.position.set(0, -0.1, -3.5);
    groundSlab.receiveShadow = true;
    scene.add(groundSlab);

    const ceilingSlab = new THREE.Mesh(new THREE.BoxGeometry(52, 0.2, 44), ceilMat);
    ceilingSlab.position.set(0, 8.7, -3.5);
    scene.add(ceilingSlab);

    const upperWest = new THREE.Mesh(new THREE.BoxGeometry(21, 0.25, 43), floorMat);
    upperWest.position.set(-14.7, UPPER_FLOOR_Y - 0.125, -3.5);
    upperWest.receiveShadow = true;
    const upperEast = new THREE.Mesh(new THREE.BoxGeometry(21, 0.25, 43), floorMat);
    upperEast.position.set(14.7, UPPER_FLOOR_Y - 0.125, -3.5);
    upperEast.receiveShadow = true;
    const upperSouthBridge = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.25, 16), floorMat);
    upperSouthBridge.position.set(0, UPPER_FLOOR_Y - 0.125, 9.6);
    const upperNorthBridge = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.25, 13), floorMat);
    upperNorthBridge.position.set(0, UPPER_FLOOR_Y - 0.125, -18.2);
    scene.add(upperWest, upperEast, upperSouthBridge, upperNorthBridge);

    // Detailed 20-Step Concrete Staircase + Steel Handrails
    const staircaseGroup = createStaircaseGroup(floorMat, textures.rustedMetal);
    scene.add(staircaseGroup);

    // Walls from HOSPITAL_WALLS
    for (const w of HOSPITAL_WALLS) {
      const geo = new THREE.BoxGeometry(w.maxX - w.minX, w.maxY - w.minY, w.maxZ - w.minZ);
      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.position.set(
        (w.minX + w.maxX) / 2,
        (w.minY + w.maxY) / 2,
        (w.minZ + w.maxZ) / 2
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }

    // Exposed Overhead Industrial Pipes running through corridors
    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x3b4248,
      roughness: 0.36,
      metalness: 0.84,
    });
    [-8.5, 8.5].forEach((pxPos) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 36, 8), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(pxPos, 3.85, -3);
      scene.add(pipe);
    });

    // Environmental Storytelling: Hospital Beds, Wheelchairs & Blood Trail Decals
    const bedCoords: [number, number, number, number][] = [
      [-15.5, 0, 14.5, 0],
      [-21.5, 0, 14.5, 0.15],
      [-22.0, 0, -5.5, 1.57],
      [15.0, 0, 14.2, -0.2],
      [19.5, UPPER_FLOOR_Y, -9.5, 1.4],
    ];
    for (const [bx, by, bz, brot] of bedCoords) {
      const bed = createHospitalBedMesh(textures.rustedMetal);
      bed.position.set(bx, by, bz);
      bed.rotation.y = brot;
      scene.add(bed);
    }

    const chairCoords: [number, number, number, number][] = [
      [4.2, 0, 11.5, -0.8],
      [-13.5, 0, 4.5, 1.1],
      [-4.2, UPPER_FLOOR_Y, -14.2, 0.4],
    ];
    for (const [cx, cy, cz, crot] of chairCoords) {
      const wc = createWheelchairMesh();
      wc.position.set(cx, cy, cz);
      wc.rotation.y = crot;
      scene.add(wc);
    }

    const bloodCoords: [number, number, number][] = [
      [0.4, 0.02, 5.2],
      [-18.2, 0.02, -16.5],
      [16.2, 0.02, -8.5],
    ];
    const bloodMat = new THREE.MeshStandardMaterial({
      map: textures.bloodTrail,
      transparent: true,
      roughness: 0.16,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    for (const [bx, by, bz] of bloodCoords) {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), bloodMat);
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(bx, by, bz);
      scene.add(decal);
    }

    // Wall Blood Splatters for grim realism
    const wallBloodMat = new THREE.MeshStandardMaterial({
      map: textures.wallBloodSplatter,
      transparent: true,
      roughness: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const splatterSpots: [number, number, number, number][] = [
      [-9.75, 1.8, 2.0, Math.PI / 2],
      [9.75, 1.9, -4.5, -Math.PI / 2],
      [-14.0, 2.0, -11.95, 0],
      [0.0, UPPER_FLOOR_Y + 1.8, -11.85, 0],
    ];
    for (const [sx, sy, sz, srot] of splatterSpots) {
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.9), wallBloodMat);
      sp.position.set(sx, sy, sz);
      sp.rotation.y = srot;
      scene.add(sp);
    }

    // Floating Atmospheric Dust Motes indoors
    const dustCloud = createDustParticles(650, 48, 8.2, 42, 0xdbeafe, 0.036, 0.25);
    dustCloud.position.set(0, 0.2, -3);
    scene.add(dustCloud);

    // Pine trees visible outside entrance windows
    for (let i = 0; i < 6; i++) {
      const tree = createPineTreeGroup(0.95 + (i % 2) * 0.2);
      tree.position.set(-16 + i * 6.5, 0, 23);
      scene.add(tree);
    }

    // Detailed Interactive Hospital Steel Doors with Hinged Swinging Leaves & Lock Bolts
    const doorRigs = new Map<string, HospitalDoorRig>();
    const doorAnimProgress = new Map<string, number>();
    const stairSignMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    for (const d of HOSPITAL_DOORS) {
      const isExit = d.id === 'door_final_exit';
      const doorRig = createHospitalDoorMesh(
        d.width,
        d.height,
        isExit,
        textures.rustedMetal,
        textures.metalNormal,
        d.requiredFlag !== 'none'
      );
      doorRig.root.position.set(d.x, d.y + d.height / 2, d.z);
      doorRig.root.rotation.y = d.rotY;
      scene.add(doorRig.root);

      if (
        d.id === 'door_stair_west' ||
        d.id === 'door_stair_east' ||
        d.id === 'door_stair_north' ||
        d.id === 'door_upper_stairs'
      ) {
        const signMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.42), stairSignMat);
        signMesh.position.set(0, d.height / 2 + 0.28, 0);
        doorRig.root.add(signMesh);
      }

      const initProg = sharedUnlockedDoorsRef.current.has(d.id) ? 1 : 0;
      doorRig.setOpenProgress(initProg, d.requiredFlag !== 'none' && initProg < 0.5);
      doorRigs.set(d.id, doorRig);
      doorAnimProgress.set(d.id, initProg);
    }

    // Hiding Spots (Lockers & Tables)
    for (const hs of HIDE_SPOTS) {
      const mesh =
        hs.kind === 'locker'
          ? createLockerMesh(textures.rustedMetal, textures.metalNormal)
          : createTableMesh(textures.woodDesk);
      mesh.position.set(hs.x, hs.y, hs.z);
      mesh.rotation.y = hs.rotY;
      scene.add(mesh);
    }

    // Industrial Electrical Generator Machine
    const genMesh = createGeneratorMesh(textures.rustedMetal, textures.metalNormal);
    genMesh.position.set(GENERATOR_POS.x, GENERATOR_POS.y, GENERATOR_POS.z);
    scene.add(genMesh);

    // Secret Lab Containment Tanks & Glowing Specimen Terminal
    const tankMat = new THREE.MeshPhysicalMaterial({
      color: 0x34d399,
      roughness: 0.16,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    for (let i = 0; i < 2; i++) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.7, 16), tankMat);
      tank.position.set(-22 + i * 2.4, 1.35, -18.5);
      scene.add(tank);
    }
    const labTerminal = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.5, 0.8),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0xbe123c,
        emissiveIntensity: 1.6,
        roughness: 0.28,
      })
    );
    labTerminal.position.set(LAB_SWITCH_POS.x, 0.75, LAB_SWITCH_POS.z);
    scene.add(labTerminal);

    const exitBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.55, 0.35),
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x16a34a,
        emissiveIntensity: 2.6,
      })
    );
    exitBeacon.position.set(EXIT_GOAL_POS.x, 3.2, EXIT_GOAL_POS.z);
    scene.add(exitBeacon);

    // Interactive 3D Drawers & Cabinets containing visible Pickups (press E to open, E to collect)
    const pickupMeshes = new Map<string, THREE.Group>();
    const containerRigs = new Map<string, ItemContainerRig>();
    const containerAnimProgress = new Map<string, number>();
    for (const p of HORROR_PICKUPS) {
      const containerRig = createItemContainerMesh(
        p.containerKind,
        textures.woodDesk,
        textures.rustedMetal,
        textures.metalNormal
      );
      containerRig.root.position.set(p.x, p.y, p.z);
      containerRig.root.rotation.y = p.containerRotY;
      scene.add(containerRig.root);

      const g = new THREE.Group();
      if (p.kind === 'battery') {
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.085, 0.24, 12),
          new THREE.MeshStandardMaterial({
            color: 0x16a34a,
            emissive: 0x15803d,
            emissiveIntensity: 1.25,
            metalness: 0.4,
            roughness: 0.35,
          })
        );
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 0.05, 10),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
        );
        cap.position.y = 0.14;
        g.add(body, cap);
      } else if (p.kind === 'secret_file') {
        const folder = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.035, 0.4),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            emissive: 0xb45309,
            emissiveIntensity: 0.85,
            roughness: 0.78,
          })
        );
        g.add(folder);
      } else {
        const keyCol =
          p.kind === 'lab_keycard' ? 0x38bdf8 : p.kind === 'generator_key' ? 0xf97316 : 0xfacc15;
        const keyMat = new THREE.MeshStandardMaterial({
          color: keyCol,
          emissive: keyCol,
          emissiveIntensity: 1.65,
          metalness: 0.82,
          roughness: 0.2,
        });
        if (p.kind === 'lab_keycard') {
          const card = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.18), keyMat);
          g.add(card);
        } else {
          const bow = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 16), keyMat);
          bow.rotation.x = Math.PI / 2;
          const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 8), keyMat);
          shaft.rotation.z = Math.PI / 2;
          shaft.position.x = 0.16;
          g.add(bow, shaft);
        }
      }
      g.position.set(0, 0.05, 0);
      containerRig.itemAnchor.add(g);

      const initOpen = sharedOpenedContainersRef.current.has(p.id) ? 1 : 0;
      const initHasItem = !sharedCollectedRef.current.has(p.id);
      containerRig.setOpenProgress(initOpen, initHasItem);
      g.visible = initHasItem;

      pickupMeshes.set(p.id, g);
      containerRigs.set(p.id, containerRig);
      containerAnimProgress.set(p.id, initOpen);
    }

    // Hyper-Detailed 24-Part Monster Rig with Shadow Dissolve Vortex
    const monsterRig = createMonsterModel(textures);
    monsterRig.root.visible = mode.monsterEnabled;
    scene.add(monsterRig.root);

    const remoteRigs = new Map<
      string,
      {
        rig: SurvivorRig;
        prevX: number;
        prevZ: number;
        gaitPhase: number;
        smoothYaw: number;
        smoothSpeed: number;
      }
    >();

    // Local Player State (spread spawn slots across lobby so online players don't stack)
    const mySlotIdx = initialPlayers.findIndex((p) => p.id === selfId);
    let px = mySlotIdx >= 0 ? Math.max(-2.2, Math.min(2.2, -1.5 + mySlotIdx * 1.0)) : 0;
    let py = 0;
    let pz = 14.5;
    let yaw = 0;
    let pitch = 0;
    let camRoll = 0;
    let batteryVal = 100;
    let staminaVal = 100;
    let torchOn = true;
    let localAlive = true;
    let hidingSpotId: string | null = null;
    let savedPreHidePos = { x: px, y: 0, z: 14.5 };
    let headBobPhase = 0;
    let lastFootstepPhase = 0;
    let gameEnded = false;
    let caughtFreezeTimer = 0;
    let lastSeenAlertSeq = remoteAlertRef?.current.seq ?? 0;
    let monsterChaseTargetId = 'self';

    // Monster Authoritative State (Spawned in open West Ward corridor, never inside locked Secret Lab)
    let mx = MONSTER_INITIAL_SPAWN.x;
    let my = MONSTER_INITIAL_SPAWN.y;
    let mz = MONSTER_INITIAL_SPAWN.z;
    let myaw = 0;
    let aiState: MonsterAIState = 'PATROL';
    let patrolIdx = 0;
    let stateTimer = 0;
    let vanishTimer = 18;
    let dissolveAlpha = 1;
    let prevRemoteAiState: MonsterAIState = 'PATROL';
    let monsterStepTimer = 0;
    let navPathTimer = 0;
    let cachedNavTarget = { reachable: true, targetX: mx, targetZ: mz };
    let sparkCooldown = 4;
    let lastNetPlayerSent = 0;
    let lastNetMonsterSent = 0;

    let lookPointerId: number | null = null;
    let prevPointerX = 0;
    let prevPointerY = 0;

    const canvasEl = renderer.domElement;
    canvasEl.style.touchAction = 'none';

    const onCanvasClick = () => {
      if (isTouchRef.current || activeModalRef.current || gameEnded) return;
      if (document.pointerLockElement !== canvasEl && canvasEl.requestPointerLock) {
        try {
          canvasEl.requestPointerLock();
        } catch {
          // Drag look fallback
        }
      }
    };

    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === canvasEl);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === canvasEl) {
        yaw -= e.movementX * 0.0024;
        pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0022, -1.15, 1.15);
      } else if (lookPointerId !== null && e.pointerId === lookPointerId) {
        const dx = e.clientX - prevPointerX;
        const dy = e.clientY - prevPointerY;
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;
        const sens = e.pointerType === 'touch' ? 0.0052 : 0.004;
        const pitchSens = e.pointerType === 'touch' ? 0.0044 : 0.0035;
        yaw -= dx * sens;
        pitch = THREE.MathUtils.clamp(pitch - dy * pitchSens, -1.15, 1.15);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (lookPointerId === null) {
        lookPointerId = e.pointerId;
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === lookPointerId) {
        lookPointerId = null;
      }
    };

    canvasEl.addEventListener('click', onCanvasClick);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('pointermove', onPointerMove);
    canvasEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    horrorAudio.startAmbient();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let lastTime = performance.now();
    let hudSyncAcc = 0;
    let frameId = 0;
    let disposed = false;

    const finishGame = (ending: 'normal' | 'secret' | 'gameover') => {
      if (gameEnded) return;
      gameEnded = true;
      if (document.pointerLockElement === canvasEl) {
        document.exitPointerLock?.();
      }
      horrorAudio.stopAmbient();
      if (ending === 'gameover') {
        horrorAudio.playJumpScare();
      } else {
        horrorAudio.playEscapeFanfare(ending === 'secret');
      }

      const filesCount = SECRET_FILES.filter((f) => sharedCollectedRef.current.has(f.id)).length;
      if (isOnline) {
        onSendNetRef.current({ type: 'horror:end_game', ending });
      }
      onLocalEndRef.current(ending, filesCount);
    };

    const tick = () => {
      if (disposed || gameEnded) return;
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.005, (now - lastTime) / 1000));
      lastTime = now;
      const elapsed = now / 1000;

      // Subtle atmospheric dust drift
      dustCloud.rotation.y += dt * 0.015;

      // Surface teammate action alerts from online state
      if (remoteAlertRef?.current && remoteAlertRef.current.seq !== lastSeenAlertSeq) {
        lastSeenAlertSeq = remoteAlertRef.current.seq;
        if (remoteAlertRef.current.text) {
          pushToast(remoteAlertRef.current.text);
        }
      }

      // Flashlight toggle & battery
      if (flashlightToggleRequestedRef.current) {
        flashlightToggleRequestedRef.current = false;
        if (localAlive && batteryVal > 0.5) {
          torchOn = !torchOn;
          setFlashlightOn(torchOn);
          horrorAudio.playFlashlightClick();
        }
      }

      if (localAlive && torchOn && batteryVal > 0) {
        batteryVal = Math.max(0, batteryVal - mode.batteryDrainPerSec * dt);
        if (batteryVal <= 0) {
          torchOn = false;
          setFlashlightOn(false);
          pushToast('نفدت بطارية المصباح! ابحث عن بطارية بسرعة.');
        }
      }
      const lowFlicker =
        localAlive && torchOn && batteryVal < 18 ? (Math.sin(elapsed * 29) > -0.35 ? 1 : 0.14) : 1;
      flashlight.intensity = localAlive && torchOn ? 5.8 * lowFlicker : 0;
      volumetricBeam.visible = localAlive && torchOn && lowFlicker > 0.5;

      // Handle dramatic Monster Catch Freeze Lunge before Game Over screen
      if (caughtFreezeTimer > 0) {
        caughtFreezeTimer -= dt;
        monsterRig.root.visible = true;
        monsterRig.setDissolve(1);
        monsterRig.jawPivot.rotation.x = 0.65 + Math.sin(elapsed * 24) * 0.12;
        monsterRig.leftArm.rotation.x = -1.45;
        monsterRig.rightArm.rotation.x = -1.45;
        camera.position.set(
          px + (Math.random() - 0.5) * 0.08,
          py + 1.72 + (Math.random() - 0.5) * 0.06,
          pz + (Math.random() - 0.5) * 0.08
        );
        camera.lookAt(mx, my + 2.25, mz);
        if (cinemaPass) {
          cinemaPass.uniforms.uTime.value = elapsed;
          cinemaPass.uniforms.uDanger.value = 1.0;
        }
        if (caughtFreezeTimer <= 0) {
          finishGame('gameover');
          return;
        }
        if (composer) composer.render();
        else renderer.render(scene, camera);
        if (isSoftwareGl) {
          const gl = renderer.getContext() as WebGL2RenderingContext;
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
            else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(tick, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.requestAnimationFrame(tick);
        }
        return;
      }

      // Movement & Stamina (disabled while downed/spectating)
      let moveForward = 0;
      let moveRight = 0;
      if (localAlive && !activeModalRef.current && !hidingSpotId) {
        if (keysRef.current['KeyW'] || keysRef.current['ArrowUp']) moveForward += 1;
        if (keysRef.current['KeyS'] || keysRef.current['ArrowDown']) moveForward -= 1;
        if (keysRef.current['KeyD'] || keysRef.current['ArrowRight']) moveRight += 1;
        if (keysRef.current['KeyA'] || keysRef.current['ArrowLeft']) moveRight -= 1;
        moveForward += -joystickRef.current.dy;
        moveRight += joystickRef.current.dx;
      }

      const wantsSprint =
        localAlive &&
        Boolean(keysRef.current['ShiftLeft'] || keysRef.current['ShiftRight'] || touchSprintRef.current) &&
        (Math.abs(moveForward) > 0.1 || Math.abs(moveRight) > 0.1);
      const sprinting = wantsSprint && staminaVal > 4;
      if (sprinting) {
        staminaVal = Math.max(0, staminaVal - 22 * dt);
      } else {
        staminaVal = Math.min(100, staminaVal + 14 * dt);
      }

      const crouching = Boolean(keysRef.current['KeyC']) || Boolean(hidingSpotId);
      const moveSpeed = !localAlive || hidingSpotId ? 0 : sprinting ? 6.2 : crouching ? 2.2 : 3.9;

      const mag = Math.hypot(moveForward, moveRight);
      if (localAlive && mag > 0.05) {
        const nf = moveForward / Math.max(1, mag);
        const nr = moveRight / Math.max(1, mag);
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const dx = (-sinY * nf + cosY * nr) * moveSpeed * dt;
        const dz = (-cosY * nf - sinY * nr) * moveSpeed * dt;

        const nextPos = resolveCollisionMove(
          px,
          py,
          pz,
          dx,
          dz,
          0.42,
          sharedUnlockedDoorsRef.current
        );
        px = nextPos.x;
        py = nextPos.y;
        pz = nextPos.z;

        headBobPhase += dt * (sprinting ? 13.5 : 8.5);
        if (Math.floor(headBobPhase / Math.PI) > lastFootstepPhase) {
          lastFootstepPhase = Math.floor(headBobPhase / Math.PI);
          horrorAudio.playFootstep(false, sprinting ? 0.17 : 0.09);
        }
      }

      // Smooth dynamic FOV widening when sprinting
      const targetFov = sprinting ? 78 : 72;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
        camera.updateProjectionMatrix();
      }

      // Animate Drawers & Cabinets + Visible Interior Items
      for (const p of HORROR_PICKUPS) {
        const mesh = pickupMeshes.get(p.id);
        const cRig = containerRigs.get(p.id);
        const collected = sharedCollectedRef.current.has(p.id);
        const opened = sharedOpenedContainersRef.current.has(p.id);
        if (mesh) {
          mesh.visible = !collected;
          if (!collected && opened) {
            mesh.position.y = 0.05 + Math.sin(elapsed * 3.2) * 0.015;
          }
        }
        if (cRig) {
          const prevC = containerAnimProgress.get(p.id) ?? 0;
          const targetC = opened ? 1 : 0;
          const nextC = prevC + (targetC - prevC) * Math.min(1, dt * 6.5);
          containerAnimProgress.set(p.id, nextC);
          cRig.setOpenProgress(nextC, !collected);
        }
      }

      // Interactions (Doors with Smooth Unlock Animation, Drawers/Cabinets Open -> E Pickup, Hiding, Generator)
      let nextPrompt: string | null = null;
      const wantsInteract = interactRequestedRef.current;
      interactRequestedRef.current = false;

      if (localAlive) {
        if (hidingSpotId) {
          nextPrompt = 'اضغط E للخروج من المخبأ';
          if (wantsInteract) {
            hidingSpotId = null;
            px = savedPreHidePos.x;
            py = savedPreHidePos.y;
            pz = savedPreHidePos.z;
            setHidingLabel(null);
          }
        } else {
          // 1. Interactive Doors (Wing, Clinic, Stairwell, Upper Floors & Security Locks)
          for (const door of HOSPITAL_DOORS) {
            if (sharedUnlockedDoorsRef.current.has(door.id)) continue;
            if (Math.hypot(px - door.x, pz - door.z) < 2.6 && Math.abs(py - door.y) < 1.8) {
              const hasWard = sharedCollectedRef.current.has('ward_key');
              const hasGenKey = sharedCollectedRef.current.has('generator_key');
              const hasLabCard = sharedCollectedRef.current.has('lab_keycard');
              const canOpen =
                door.requiredFlag === 'none' ||
                (door.requiredFlag === 'ward_key' && hasWard) ||
                (door.requiredFlag === 'generator_key' && hasGenKey) ||
                (door.requiredFlag === 'lab_access' &&
                  sharedProgressRef.current.generatorOn &&
                  hasLabCard) ||
                (door.requiredFlag === 'exit_switch' && sharedProgressRef.current.exitActivated);

              nextPrompt = canOpen ? `اضغط E لفتح ${door.labelAr}` : `مغلق: ${door.labelAr}`;
              if (wantsInteract && canOpen) {
                sharedUnlockedDoorsRef.current.add(door.id);
                horrorAudio.playDoorSlam();
                if (isOnline) onSendNetRef.current({ type: 'horror:unlock_door', doorId: door.id });
                pushToast(`جاري فتح ${door.labelAr}`);
              }
              break;
            }
          }

          // 2. Interactive Drawers & Cabinets (1st E opens container, 2nd E picks up visible item inside)
          if (!nextPrompt) {
            for (const p of HORROR_PICKUPS) {
              if (sharedCollectedRef.current.has(p.id)) continue;
              if (Math.hypot(px - p.x, pz - p.z) < 2.15 && Math.abs(py - p.y) < 1.8) {
                const isOpen = sharedOpenedContainersRef.current.has(p.id);
                if (!isOpen) {
                  nextPrompt =
                    p.containerKind === 'drawer' ? 'اضغط E لفتح الدرج' : 'اضغط E لفتح الخزانة';
                  if (wantsInteract) {
                    sharedOpenedContainersRef.current.add(p.id);
                    horrorAudio.playFlashlightClick();
                    if (isOnline) {
                      onSendNetRef.current({ type: 'horror:open_container', containerId: p.id });
                    }
                  }
                } else {
                  nextPrompt = `اضغط E لأخذ: ${p.labelAr}`;
                  if (wantsInteract) {
                    sharedCollectedRef.current.add(p.id);
                    if (isOnline) onSendNetRef.current({ type: 'horror:pickup', itemId: p.id });
                    if (p.kind === 'battery') {
                      batteryVal = Math.min(100, batteryVal + 45);
                      horrorAudio.playPickup('battery');
                      pushToast('تم شحن بطارية المصباح (+45%)');
                    } else if (p.kind === 'secret_file' && p.fileIndex !== undefined) {
                      const file = SECRET_FILES[p.fileIndex];
                      horrorAudio.playPickup('file');
                      setActiveFileModal(file);
                      if (document.pointerLockElement === canvasEl) document.exitPointerLock?.();
                    } else {
                      horrorAudio.playPickup('key');
                      pushToast(`تم أخذ: ${p.labelAr}`);
                    }
                  }
                }
                break;
              }
            }
          }

          // 3. Hiding Lockers & Medical Tables
          if (!nextPrompt) {
            for (const hs of HIDE_SPOTS) {
              if (Math.hypot(px - hs.x, pz - hs.z) < 1.9 && Math.abs(py - hs.y) < 1.8) {
                nextPrompt = `اضغط E للاختباء في: ${hs.labelAr}`;
                if (wantsInteract) {
                  savedPreHidePos = {
                    x: hs.x + hs.peekOffsetX,
                    y: hs.y,
                    z: hs.z + hs.peekOffsetZ,
                  };
                  hidingSpotId = hs.id;
                  px = hs.x;
                  py = hs.y;
                  pz = hs.z;
                  setHidingLabel(hs.labelAr);
                }
                break;
              }
            }
          }

          // 4. Electrical Generator
          if (
            !nextPrompt &&
            !sharedProgressRef.current.generatorOn &&
            Math.hypot(px - GENERATOR_POS.x, pz - GENERATOR_POS.z) < 2.4 &&
            py < 2
          ) {
            nextPrompt = 'اضغط E لتشغيل المولد الكهربائي';
            if (wantsInteract) {
              sharedProgressRef.current.generatorOn = true;
              horrorAudio.playGeneratorStart();
              if (isOnline) onSendNetRef.current({ type: 'horror:generator_on' });
              pushToast('تم تشغيل المولد! ضوء الطوارئ يعمل الآن — احذر، الضجيج لفت انتباه الوحش!');
              if (mode.monsterEnabled && (!isOnline || isHostRef.current)) {
                aiState = 'SEARCH';
                stateTimer = 8;
              }
            }
          }

          // 5. Secret Lab Exit Switch
          if (
            !nextPrompt &&
            sharedProgressRef.current.generatorOn &&
            !sharedProgressRef.current.exitActivated &&
            Math.hypot(px - LAB_SWITCH_POS.x, pz - LAB_SWITCH_POS.z) < 2.4 &&
            py < 2
          ) {
            nextPrompt = 'اضغط E لتفعيل بوابة الخروج النهائية (بدء العد التنازلي!)';
            if (wantsInteract) {
              sharedProgressRef.current.labOpened = true;
              sharedProgressRef.current.exitActivated = true;
              sharedProgressRef.current.exitTimerEnd = Date.now() + mode.escapeTimerSec * 1000;
              horrorAudio.playGeneratorStart();
              if (isOnline) {
                onSendNetRef.current({ type: 'horror:lab_open' });
                onSendNetRef.current({ type: 'horror:activate_exit', durationSec: mode.escapeTimerSec });
              }
              pushToast('بوابة الخروج فُعّلت! اركض نحو الشمال الشرقي قبل انتهاء الوقت!');
            }
          }
        }
      }

      if (
        localAlive &&
        sharedProgressRef.current.exitActivated &&
        Math.hypot(px - EXIT_GOAL_POS.x, pz - EXIT_GOAL_POS.z) < 2.2 &&
        py < 2
      ) {
        const filesFound = SECRET_FILES.filter((f) => sharedCollectedRef.current.has(f.id)).length;
        finishGame(filesFound >= SECRET_FILES.length ? 'secret' : 'normal');
        return;
      }

      const genOn = sharedProgressRef.current.generatorOn;
      sparkCooldown -= dt;
      for (let i = 0; i < emergencyLights.length; i++) {
        const l = emergencyLights[i];
        if (genOn) {
          l.color.setHex(i === 5 ? 0x22c55e : 0xf59e0b);
          l.intensity = 1.7 + Math.sin(elapsed * 8 + i) * 0.16;
        } else {
          const spark = i % 3 === 1 && Math.sin(elapsed * 19 + i * 5) > 0.92;
          l.intensity = 0.44 + (spark ? 0.9 : 0);
          if (spark && sparkCooldown <= 0 && l.position.distanceTo(camera.position) < 10) {
            sparkCooldown = 3.5 + Math.random() * 4;
            horrorAudio.playElectricalSpark();
          }
        }
      }

      // Smoothly animate every door's lock bolt retraction & leaf hinge swing
      for (const d of HOSPITAL_DOORS) {
        const rig = doorRigs.get(d.id);
        if (!rig) continue;
        const isOpen = sharedUnlockedDoorsRef.current.has(d.id);
        const prevD = doorAnimProgress.get(d.id) ?? 0;
        const nextD = THREE.MathUtils.clamp(prevD + (isOpen ? 1 : -1) * dt * 2.1, 0, 1);
        doorAnimProgress.set(d.id, nextD);
        rig.setOpenProgress(nextD, d.requiredFlag !== 'none' && !isOpen);
      }

      if (sharedProgressRef.current.exitActivated && sharedProgressRef.current.exitTimerEnd) {
        const rem = Math.max(
          0,
          Math.ceil((sharedProgressRef.current.exitTimerEnd - Date.now()) / 1000)
        );
        if (rem <= 0) {
          finishGame('gameover');
          return;
        }
      }

      // Monster AI: Multi-Floor BFS Pathfinding Across ALL Online Survivors + Door Swinging + Shadow Dissolve
      let proxDanger = 0;
      if (mode.monsterEnabled) {
        const controlsMonster = !isOnline || isHostRef.current;
        if (controlsMonster) {
          const monsterNavDoors = new Set<string>([
            ...sharedUnlockedDoorsRef.current,
            ...FREE_OPEN_DOOR_IDS,
          ]);
          vanishTimer -= dt;
          stateTimer -= dt;
          navPathTimer -= dt;

          // Build candidate target list from ALL alive, non-hiding survivors (host + remote teammates)
          interface MonsterTargetCandidate {
            id: string;
            x: number;
            y: number;
            z: number;
            dist: number;
            canSee: boolean;
            heard: boolean;
          }
          const candidates: MonsterTargetCandidate[] = [];
          if (localAlive) {
            const dLocal = Math.hypot(px - mx, pz - mz);
            candidates.push({
              id: 'self',
              x: px,
              y: py,
              z: pz,
              dist: dLocal,
              canSee:
                !hidingSpotId &&
                dLocal < mode.sightRange &&
                hasClearLineOfSight(mx, my, mz, px, py, pz, sharedUnlockedDoorsRef.current),
              heard:
                !hidingSpotId &&
                mag > 0.08 &&
                dLocal < (sprinting ? mode.hearingRadiusSprint : mode.hearingRadiusWalk),
            });
          }
          if (isOnline) {
            for (const rp of remotePlayersRef.current.values()) {
              if (rp.id === selfId || !rp.alive) continue;
              const dPeer = Math.hypot(rp.renderX - mx, rp.renderZ - mz);
              const peerSpd = remoteRigs.get(rp.id)?.smoothSpeed ?? 0;
              candidates.push({
                id: rp.id,
                x: rp.renderX,
                y: rp.renderY,
                z: rp.renderZ,
                dist: dPeer,
                canSee:
                  !rp.hiding &&
                  dPeer < mode.sightRange &&
                  hasClearLineOfSight(
                    mx,
                    my,
                    mz,
                    rp.renderX,
                    rp.renderY,
                    rp.renderZ,
                    sharedUnlockedDoorsRef.current
                  ),
                heard:
                  !rp.hiding &&
                  peerSpd > 0.45 &&
                  dPeer < (peerSpd > 4.6 ? mode.hearingRadiusSprint : mode.hearingRadiusWalk),
              });
            }
          }

          const seenTarget =
            candidates
              .filter((c) => c.canSee)
              .sort((a, b) => a.dist - b.dist)[0] ?? null;
          const heardTarget =
            candidates
              .filter((c) => c.heard)
              .sort((a, b) => a.dist - b.dist)[0] ?? null;
          const closestSurvivor =
            candidates.sort((a, b) => a.dist - b.dist)[0] ?? {
              id: 'self',
              x: px,
              y: py,
              z: pz,
              dist: Math.hypot(px - mx, pz - mz),
              canSee: false,
              heard: false,
            };

          const minSurvivorDist = closestSurvivor.dist;

          if (aiState === 'AMBUSH_VANISHED') {
            if (dissolveAlpha > 0) {
              dissolveAlpha = Math.max(0, dissolveAlpha - dt * 0.95);
            }
            if (stateTimer <= 0 && dissolveAlpha <= 0.01) {
              // Choose an unblocked & reachable ambush point at least 9m away from active survivor
              const anchor = closestSurvivor;
              const ambushPts = MONSTER_PATROL_POINTS.filter(
                (pt) =>
                  Math.hypot(pt.x - anchor.x, pt.z - anchor.z) > 9 &&
                  findHospitalNextTarget(
                    anchor.x,
                    anchor.y,
                    anchor.z,
                    pt.x,
                    pt.y,
                    pt.z,
                    monsterNavDoors
                  ).reachable
              );
              const pick =
                ambushPts[Math.floor(Math.random() * ambushPts.length)] ?? MONSTER_PATROL_POINTS[0];
              mx = pick.x;
              my = pick.y;
              mz = pick.z;
              aiState = 'PATROL';
              vanishTimer = 22 + Math.random() * 14;
              navPathTimer = 0;
              horrorAudio.playShadowVanish(true);
            }
          } else {
            if (dissolveAlpha < 1) {
              dissolveAlpha = Math.min(1, dissolveAlpha + dt * 1.05);
            }

            if (seenTarget) {
              monsterChaseTargetId = seenTarget.id;
              if (aiState !== 'CHASE') {
                aiState = 'CHASE';
                horrorAudio.playMonsterBreath(1);
                showMonsterLine(horrorAudio.playMonsterVoiceLine('near'));
              }
              stateTimer = 4.5;
            } else if (heardTarget && aiState !== 'CHASE') {
              monsterChaseTargetId = heardTarget.id;
              if (aiState !== 'SEARCH') {
                showMonsterLine(horrorAudio.playMonsterVoiceLine('near'));
              }
              aiState = 'SEARCH';
              stateTimer = 5.0;
            } else if (aiState === 'PATROL' && vanishTimer <= 0 && minSurvivorDist > 11) {
              aiState = 'AMBUSH_VANISHED';
              stateTimer = 4.2;
              horrorAudio.playShadowVanish(false);
            } else if (aiState === 'PATROL' && stateTimer <= 0 && Math.random() < 0.012) {
              aiState = 'PAUSED_STALK';
              stateTimer = 1.8 + Math.random() * 1.2;
            } else if (aiState === 'PAUSED_STALK' && stateTimer <= 0) {
              aiState = 'PATROL';
              stateTimer = 5;
            }

            // Distant haunting Arabic taunts when roaming or searching far away
            if (
              aiState === 'PATROL' &&
              minSurvivorDist > 11.5 &&
              minSurvivorDist < 34 &&
              Math.random() < 0.004
            ) {
              showMonsterLine(horrorAudio.playMonsterVoiceLine('distant'));
            }

            const lockedTarget =
              candidates.find((c) => c.id === monsterChaseTargetId) ?? closestSurvivor;

            let goalX = lockedTarget.x;
            let goalY = lockedTarget.y;
            let goalZ = lockedTarget.z;
            let spd = mode.monsterPatrolSpeed;

            if (aiState === 'CHASE') {
              spd =
                mode.monsterChaseSpeed *
                (sharedProgressRef.current.exitActivated ? 1.12 : 1.0);
              if (stateTimer <= 0 && !seenTarget) {
                aiState = 'SEARCH';
                stateTimer = 4.0;
              }
            } else if (aiState === 'SEARCH') {
              spd = mode.monsterPatrolSpeed * 1.15;
              if (stateTimer <= 0) aiState = 'PATROL';
            } else if (aiState === 'PAUSED_STALK') {
              spd = 0;
              myaw = Math.atan2(lockedTarget.x - mx, lockedTarget.z - mz);
            } else {
              const wp = MONSTER_PATROL_POINTS[patrolIdx % MONSTER_PATROL_POINTS.length];
              goalX = wp.x;
              goalY = wp.y;
              goalZ = wp.z;
              if (Math.hypot(goalX - mx, goalZ - mz) < 1.6 && Math.abs(goalY - my) < 1.5) {
                patrolIdx = (patrolIdx + 1) % MONSTER_PATROL_POINTS.length;
                navPathTimer = 0;
              }
            }

            if (spd > 0 && dissolveAlpha > 0.35) {
              if (navPathTimer <= 0) {
                navPathTimer = 0.22;
                cachedNavTarget = findHospitalNextTarget(
                  mx,
                  my,
                  mz,
                  goalX,
                  goalY,
                  goalZ,
                  monsterNavDoors
                );
                if (!cachedNavTarget.reachable && aiState === 'PATROL') {
                  patrolIdx = (patrolIdx + 1) % MONSTER_PATROL_POINTS.length;
                }
              }

              if (cachedNavTarget.reachable) {
                const toX = cachedNavTarget.targetX - mx;
                const toZ = cachedNavTarget.targetZ - mz;
                const d = Math.hypot(toX, toZ) || 1;
                const desiredYaw = Math.atan2(toX, toZ);
                let diff = desiredYaw - myaw;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                myaw += diff * Math.min(1, dt * 10);

                // Monster physically pushes/swings open non-locked doors before stepping through
                for (const door of HOSPITAL_DOORS) {
                  if (door.requiredFlag !== 'none' || sharedUnlockedDoorsRef.current.has(door.id)) {
                    continue;
                  }
                  if (Math.hypot(mx - door.x, mz - door.z) < 2.25 && Math.abs(my - door.y) < 1.8) {
                    sharedUnlockedDoorsRef.current.add(door.id);
                    if (Math.hypot(px - door.x, pz - door.z) < 22) {
                      horrorAudio.playDoorSlam();
                    }
                    if (isOnline) {
                      onSendNetRef.current({ type: 'horror:unlock_door', doorId: door.id });
                    }
                  }
                }

                const nextM = resolveCollisionMove(
                  mx,
                  my,
                  mz,
                  (toX / d) * spd * dt,
                  (toZ / d) * spd * dt,
                  0.46,
                  sharedUnlockedDoorsRef.current
                );
                if (Math.hypot(nextM.x - mx, nextM.z - mz) < 0.003 && aiState === 'PATROL') {
                  patrolIdx = (patrolIdx + 1) % MONSTER_PATROL_POINTS.length;
                  navPathTimer = 0;
                }
                mx = nextM.x;
                my = nextM.y;
                mz = nextM.z;
              }
            }
          }

          if (isOnline && now - lastNetMonsterSent > 85) {
            lastNetMonsterSent = now;
            onSendNetRef.current({
              type: 'horror:monster_sync',
              x: Math.round(mx * 100) / 100,
              y: Math.round(my * 100) / 100,
              z: Math.round(mz * 100) / 100,
              yaw: Math.round(myaw * 100) / 100,
              aiState,
            });
          }
        } else {
          const rm = remoteMonsterRef.current;
          mx += (rm.x - mx) * 0.28;
          my += (rm.y - my) * 0.28;
          mz += (rm.z - mz) * 0.28;
          myaw = rm.yaw;
          aiState = rm.aiState;

          if (aiState !== prevRemoteAiState) {
            if (aiState === 'AMBUSH_VANISHED') horrorAudio.playShadowVanish(false);
            else if (prevRemoteAiState === 'AMBUSH_VANISHED') horrorAudio.playShadowVanish(true);
            else if (aiState === 'CHASE') showMonsterLine(horrorAudio.playMonsterVoiceLine('near'));
            prevRemoteAiState = aiState;
          }

          if (aiState === 'AMBUSH_VANISHED') {
            dissolveAlpha = Math.max(0, dissolveAlpha - dt * 1.1);
          } else {
            dissolveAlpha = Math.min(1, dissolveAlpha + dt * 1.1);
          }
        }

        monsterRig.root.position.set(mx, my, mz);
        monsterRig.root.rotation.y = myaw;
        monsterRig.root.visible = dissolveAlpha > 0.02;
        monsterRig.setDissolve(dissolveAlpha);

        if (monsterRig.root.visible) {
          const swingSpeed = aiState === 'CHASE' ? 11.5 : aiState === 'PAUSED_STALK' ? 0 : 6;
          monsterRig.leftLeg.rotation.x = Math.sin(elapsed * swingSpeed) * 0.54;
          monsterRig.rightLeg.rotation.x = -Math.sin(elapsed * swingSpeed) * 0.54;
          monsterRig.leftArm.rotation.x =
            -Math.sin(elapsed * swingSpeed) * 0.36 - (aiState === 'CHASE' ? 0.72 : 0.15);
          monsterRig.rightArm.rotation.x =
            Math.sin(elapsed * swingSpeed) * 0.36 - (aiState === 'CHASE' ? 0.72 : 0.15);
          monsterRig.leftForearm.rotation.x = aiState === 'CHASE' ? -0.55 : -0.25;
          monsterRig.rightForearm.rotation.x = aiState === 'CHASE' ? -0.55 : -0.25;
          monsterRig.torsoGroup.rotation.z = Math.sin(elapsed * 2.5) * 0.04;
          monsterRig.heartCore.scale.setScalar(
            0.92 + Math.sin(elapsed * (aiState === 'CHASE' ? 12 : 4)) * 0.18
          );
          monsterRig.jawPivot.rotation.x =
            aiState === 'CHASE'
              ? 0.45 + Math.sin(elapsed * 14) * 0.12
              : 0.12 + Math.sin(elapsed * 3) * 0.06;
          monsterRig.headGroup.rotation.z =
            aiState === 'PAUSED_STALK' ? Math.sin(elapsed * 20) * 0.28 : Math.sin(elapsed * 2) * 0.08;

          const distToPlayer = Math.hypot(camera.position.x - mx, camera.position.z - mz);
          const heightDiff = Math.abs((localAlive ? py : camera.position.y - 1.66) - my);

          if (distToPlayer < 16 && heightDiff < 2.5 && dissolveAlpha > 0.35) {
            proxDanger = THREE.MathUtils.clamp(1 - (distToPlayer - 2.5) / 13.5, 0, 1);
            if (localAlive) {
              horrorAudio.playHeartbeat(proxDanger);
              horrorAudio.playMonsterBreath(proxDanger);
            }

            monsterStepTimer -= dt;
            if (monsterStepTimer <= 0 && aiState !== 'PAUSED_STALK') {
              monsterStepTimer = aiState === 'CHASE' ? 0.31 : 0.6;
              horrorAudio.playFootstep(true, Math.min(0.3, proxDanger * 0.32));
            }
          }

          if (
            localAlive &&
            Math.hypot(px - mx, pz - mz) < 1.38 &&
            Math.abs(py - my) < 1.8 &&
            !hidingSpotId &&
            dissolveAlpha > 0.68
          ) {
            const anyTeammateAlive =
              isOnline &&
              Array.from(remotePlayersRef.current.values()).some(
                (rp) => rp.id !== selfId && rp.alive && !rp.escaped
              );

            if (!anyTeammateAlive) {
              caughtFreezeTimer = 1.25;
              horrorAudio.playJumpScare();
              showMonsterLine(horrorAudio.playMonsterVoiceLine('catch', true));
              return;
            }

            // Downed -> Spectator Mode so surviving online teammates can keep playing!
            localAlive = false;
            hidingSpotId = null;
            setHidingLabel(null);
            horrorAudio.playJumpScare();
            showMonsterLine(horrorAudio.playMonsterVoiceLine('catch', true));
            pushToast('أمسك بك الوحش! تتابع الآن كمشاهد لزملائك الناجين.');
            onSendNetRef.current({ type: 'horror:player_down' });
            onSendNetRef.current({
              type: 'horror:move',
              x: Math.round(px * 100) / 100,
              y: Math.round(py * 100) / 100,
              z: Math.round(pz * 100) / 100,
              yaw: Math.round(yaw * 100) / 100,
              hiding: false,
              flashlightOn: false,
              alive: false,
              escaped: false,
            });
          }
        }
      }

      if (cinemaPass) {
        cinemaPass.uniforms.uTime.value = elapsed;
        cinemaPass.uniforms.uDanger.value = THREE.MathUtils.damp(
          cinemaPass.uniforms.uDanger.value,
          localAlive ? proxDanger : 0.15,
          5,
          dt
        );
      }

      // Network player sync
      if (isOnline && now - lastNetPlayerSent > 50) {
        lastNetPlayerSent = now;
        onSendNetRef.current({
          type: 'horror:move',
          x: Math.round(px * 100) / 100,
          y: Math.round(py * 100) / 100,
          z: Math.round(pz * 100) / 100,
          yaw: Math.round(yaw * 100) / 100,
          hiding: Boolean(hidingSpotId),
          flashlightOn: localAlive ? torchOn : false,
          alive: localAlive,
          escaped: false,
        });
      }

      // Camera: Living First-Person OR Smooth Spectator Follow on Downed
      let activeSpectatorTargetName: string | null = null;
      if (localAlive) {
        const eyeHeight = hidingSpotId ? 0.72 : crouching ? 1.05 : 1.66;
        const idleBreath = Math.sin(elapsed * 2.1) * 0.014;
        const bobOffset = !hidingSpotId && mag > 0.05 ? Math.sin(headBobPhase) * 0.055 : idleBreath;
        const dangerJitter = proxDanger > 0.4 ? (Math.random() - 0.5) * 0.016 * proxDanger : 0;
        camRoll = THREE.MathUtils.damp(camRoll, -moveRight * 0.022, 8, dt);

        camera.position.set(px + dangerJitter, py + eyeHeight + bobOffset, pz + dangerJitter);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = yaw;
        camera.rotation.x = pitch;
        camera.rotation.z = camRoll;

        camera.getWorldDirection(_lookDir);
        const torchSway = Math.sin(headBobPhase * 0.5) * (mag > 0.05 ? 0.03 : 0.006);
        flashlight.position.copy(camera.position).addScaledVector(_lookDir, 0.25);
        flashlight.position.y += torchSway;
        flashlight.target.position.copy(camera.position).addScaledVector(_lookDir, 10);
        flashlight.target.position.y += torchSway * 1.4;
      } else {
        const followTarget = Array.from(remotePlayersRef.current.values()).find(
          (rp) => rp.id !== selfId && rp.alive
        );
        if (followTarget) {
          activeSpectatorTargetName = followTarget.name;
          const camBehind = resolveCollisionMove(
            followTarget.renderX,
            followTarget.renderY,
            followTarget.renderZ,
            Math.sin(followTarget.yaw) * 1.4,
            Math.cos(followTarget.yaw) * 1.4,
            0.25,
            sharedUnlockedDoorsRef.current
          );
          camera.position.lerp(
            _projVec.set(camBehind.x, camBehind.y + 1.9, camBehind.z),
            1 - Math.exp(-8 * dt)
          );
          camera.lookAt(
            followTarget.renderX - Math.sin(followTarget.yaw) * 4,
            followTarget.renderY + 1.45,
            followTarget.renderZ - Math.cos(followTarget.yaw) * 4
          );
          camera.getWorldDirection(_lookDir);
        } else {
          camera.position.set(px, py + 2.1, pz);
          camera.getWorldDirection(_lookDir);
        }
      }

      // Update Remote Teammates (Smoothed Interpolation & Rotation + Behind-Camera Culled Name Tags)
      const nextTags: ProjectedTag[] = [];
      const activeIds = new Set<string>();
      const lerpAlpha = 1 - Math.exp(-14 * dt);

      for (const rp of remotePlayersRef.current.values()) {
        if (rp.id === selfId) continue;
        activeIds.add(rp.id);

        if (Math.hypot(rp.x - rp.renderX, rp.z - rp.renderZ) > 4 || Math.abs(rp.y - rp.renderY) > 2) {
          rp.renderX = rp.x;
          rp.renderY = rp.y;
          rp.renderZ = rp.z;
        } else {
          rp.renderX += (rp.x - rp.renderX) * lerpAlpha;
          rp.renderY += (rp.y - rp.renderY) * lerpAlpha;
          rp.renderZ += (rp.z - rp.renderZ) * lerpAlpha;
        }

        let entry = remoteRigs.get(rp.id);
        if (!entry) {
          const rig = createSurvivorModel(rp.color, true);
          scene.add(rig.root);
          entry = {
            rig,
            prevX: rp.renderX,
            prevZ: rp.renderZ,
            gaitPhase: 0,
            smoothYaw: rp.yaw + Math.PI,
            smoothSpeed: 0,
          };
          remoteRigs.set(rp.id, entry);
        }
        const { rig } = entry;
        const stepDist = Math.hypot(rp.renderX - entry.prevX, rp.renderZ - entry.prevZ);
        entry.prevX = rp.renderX;
        entry.prevZ = rp.renderZ;
        entry.smoothSpeed = THREE.MathUtils.damp(entry.smoothSpeed, stepDist / dt, 10, dt);

        if (stepDist > 0.008) {
          entry.gaitPhase += dt * Math.min(14, stepDist * 75);
          const swing = Math.sin(entry.gaitPhase) * 0.44;
          rig.leftLeg.rotation.x = swing;
          rig.rightLeg.rotation.x = -swing;
          rig.leftArm.rotation.x = -swing * 0.72;
          rig.torsoGroup.position.y = 0.86 + Math.abs(Math.sin(entry.gaitPhase)) * 0.032;
        } else {
          rig.leftLeg.rotation.x *= 0.85;
          rig.rightLeg.rotation.x *= 0.85;
          rig.leftArm.rotation.x *= 0.85;
          rig.torsoGroup.position.y = 0.86 + Math.sin(elapsed * 2.2) * 0.01;
        }

        const targetRigYaw = rp.yaw + Math.PI;
        let yawDiff = targetRigYaw - entry.smoothYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        entry.smoothYaw += yawDiff * Math.min(1, dt * 14);

        rig.root.position.set(rp.renderX, rp.renderY, rp.renderZ);
        rig.root.rotation.y = entry.smoothYaw;
        rig.root.visible = rp.alive && !rp.hiding;
        if (rig.flashlightCone) {
          rig.flashlightCone.intensity = rp.flashlightOn && rp.alive && !rp.hiding ? 2.8 : 0;
        }

        if (rp.alive && !rp.hiding) {
          _toPeer.set(
            rp.renderX - camera.position.x,
            rp.renderY + 2.15 - camera.position.y,
            rp.renderZ - camera.position.z
          );
          if (_toPeer.lengthSq() > 0.02 && _toPeer.normalize().dot(_lookDir) > 0.2) {
            _projVec.set(rp.renderX, rp.renderY + 2.15, rp.renderZ).project(camera);
            if (_projVec.z < 1) {
              const sx = ((_projVec.x + 1) / 2) * width;
              const sy = ((-_projVec.y + 1) / 2) * height;
              if (sx >= -80 && sx <= width + 80 && sy >= -40 && sy <= height + 40) {
                const bubble = speechBubblesRef.current.get(rp.id);
                nextTags.push({
                  id: rp.id,
                  name: rp.name,
                  color: rp.color,
                  screenX: sx,
                  screenY: sy,
                  speaking: Boolean(speakingRef.current[rp.id]),
                  chatText: bubble && bubble.expiresAt > now ? bubble.text : undefined,
                });
              }
            }
          }
        }
      }
      for (const [rid, entry] of remoteRigs.entries()) {
        if (!activeIds.has(rid)) {
          scene.remove(entry.rig.root);
          remoteRigs.delete(rid);
        }
      }

      // Throttled React HUD sync
      hudSyncAcc += dt;
      if (hudSyncAcc >= 0.1) {
        hudSyncAcc = 0;
        setBattery(Math.round(batteryVal));
        setStamina(Math.round(staminaVal));
        setPromptAr(nextPrompt);
        setProjectedTags(nextTags);
        setDangerLevel(localAlive ? proxDanger : 0);
        setSpectatorName(localAlive ? null : activeSpectatorTargetName ?? 'ناجٍ');

        if (isOnline) {
          const teamList: TeammateHudItem[] = Array.from(remotePlayersRef.current.values())
            .filter((rp) => rp.id !== selfId)
            .map((rp) => ({
              id: rp.id,
              name: rp.name,
              color: rp.color,
              alive: rp.alive,
              hiding: rp.hiding,
              escaped: rp.escaped,
              distanceM: Math.round(Math.hypot(rp.renderX - px, rp.renderZ - pz)),
              speaking: Boolean(speakingRef.current[rp.id]),
            }));
          setTeammatesHud(teamList);
        }

        const filesCount = SECRET_FILES.filter((f) => sharedCollectedRef.current.has(f.id)).length;
        setHudProgress({
          wardKey: sharedCollectedRef.current.has('ward_key'),
          generatorKey: sharedCollectedRef.current.has('generator_key'),
          labCard: sharedCollectedRef.current.has('lab_keycard'),
          generatorOn: sharedProgressRef.current.generatorOn,
          labOpened: sharedProgressRef.current.labOpened,
          exitActivated: sharedProgressRef.current.exitActivated,
          filesCount,
        });

        if (sharedProgressRef.current.exitActivated && sharedProgressRef.current.exitTimerEnd) {
          setExitRemainingSec(
            Math.max(0, Math.ceil((sharedProgressRef.current.exitTimerEnd - Date.now()) / 1000))
          );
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
      canvasEl.removeEventListener('click', onCanvasClick);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('pointermove', onPointerMove);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      if (document.pointerLockElement === canvasEl) {
        document.exitPointerLock?.();
      }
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
  }, [
    difficulty,
    isOnline,
    mode,
    remoteMonsterRef,
    remotePlayersRef,
    selfId,
    sharedCollectedRef,
    sharedOpenedContainersRef,
    sharedProgressRef,
    sharedUnlockedDoorsRef,
    speechBubblesRef,
  ]);

  const objectiveText = !hudProgress.wardKey
    ? '1. ابحث في الجناح الغربي (يسار البهو) عن مفتاح الجناح الشرقي.'
    : !hudProgress.generatorKey
    ? '2. افتح الجناح الشرقي وابحث عن مفتاح غرفة المولد الكهربائي.'
    : !hudProgress.generatorOn
    ? '3. ادخل غرفة المولد شمال الجناح الشرقي وشغّل المولد الكهربائي.'
    : !hudProgress.labCard
    ? '4. اصعد الدرج المركزي للطابق العلوي واحصل على بطاقة المختبر السري.'
    : !hudProgress.exitActivated
    ? '5. افتح المختبر السري شمال غرب الطابق الأرضي وفعّل مفتاح بوابة الخروج.'
    : '6. اركض لبوابة الخروج (الشمال الشرقي) قبل انتهاء الوقت!';

  return (
    <div className="relative h-full w-full overflow-hidden bg-black select-none">
      <div ref={mountRef} className="h-full w-full touch-none" />

      {dangerLevel > 0.05 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: `inset 0 0 ${60 + dangerLevel * 130}px rgba(220, 38, 38, ${
              dangerLevel * 0.65
            })`,
          }}
        />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-1/2 left-1/2 z-10 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/75"
      />

      {projectedTags.map((tag) => (
        <div
          key={tag.id}
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full"
          style={{ left: `${tag.screenX}px`, top: `${tag.screenY}px` }}
        >
          {tag.chatText && (
            <div className="mb-1 max-w-[180px] truncate rounded-lg border border-white/20 bg-black/85 px-2.5 py-1 text-center text-[11px] text-white">
              {tag.chatText}
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/80 px-2.5 py-0.5 text-xs font-bold text-white whitespace-nowrap">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
            <span>{tag.name}</span>
            {tag.speaking && <Mic className="h-3 w-3 text-emerald-400" />}
          </div>
        </div>
      ))}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 p-3 sm:p-4">
        <div className="pointer-events-auto max-w-md rounded-xl border border-white/15 bg-[#090B10]/90 px-3.5 py-2.5 text-xs text-slate-100">
          <div className="flex flex-wrap items-center gap-2 font-bold text-rose-400">
            <span>{mode.nameAr}</span>
            {isOnline && roomCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono text-cyan-300">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  غرفة {roomCode}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-amber-300 tabular-nums">
              الملفات {hudProgress.filesCount}/{SECRET_FILES.length}
            </span>
          </div>
          <p className="mt-1 text-slate-200">{objectiveText}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className={hudProgress.wardKey ? 'text-amber-300' : ''}>
              <KeyRound className="inline h-3 w-3 ml-1" />
              مفتاح الجناح
            </span>
            <span className={hudProgress.generatorKey ? 'text-orange-300' : ''}>
              مفتاح المولد
            </span>
            <span className={hudProgress.generatorOn ? 'text-emerald-300' : ''}>
              المولد {hudProgress.generatorOn ? 'يعمل' : 'متوقف'}
            </span>
            <span className={hudProgress.labCard ? 'text-cyan-300' : ''}>
              بطاقة المختبر
            </span>
          </div>

          {isOnline && (
            <div className="mt-2 border-t border-white/10 pt-2">
              {teammatesHud.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  لا يوجد زملاء آخرون حالياً — شارك رمز {roomCode} للانضمام المباشر.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {teammatesHud.map((tm) => (
                    <div
                      key={tm.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] ${
                        tm.alive
                          ? 'border-white/15 bg-black/50 text-slate-100'
                          : 'border-rose-500/40 bg-rose-950/60 text-rose-300'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: tm.color }}
                      />
                      <span className="font-bold">{tm.name}</span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {!tm.alive ? 'سقط' : tm.hiding ? 'مختبئ' : `${tm.distanceM}م`}
                      </span>
                      {tm.speaking && <Mic className="h-3 w-3 text-emerald-400" />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {spectatorName && (
          <div className="rounded-xl border border-amber-400/70 bg-amber-950/90 px-4 py-2 text-center text-xs font-bold text-amber-200">
            وضع المشاهدة — تتابع الآن: {spectatorName} · استعمل المايك أو الدردشة لتوجيه فريقك!
          </div>
        )}

        {exitRemainingSec !== null && (
          <div className="rounded-xl border border-rose-500/70 bg-rose-950/90 px-5 py-2 text-center">
            <span className="block text-[11px] font-semibold text-rose-200">
              الوقت المتبقي للهرب
            </span>
            <span className="font-mono text-2xl font-black text-white tabular-nums">
              {exitRemainingSec}s
            </span>
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-[#090B10]/90 px-3 py-2 text-xs font-bold tabular-nums">
            <span className="flex items-center gap-1">
              <BatteryCharging
                className={`h-4 w-4 ${battery < 20 ? 'text-rose-400' : 'text-emerald-400'}`}
              />
              <span className={battery < 20 ? 'text-rose-300' : 'text-slate-100'}>
                {battery}%
              </span>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="flex items-center gap-1 text-sky-300">
              <Footprints className="h-3.5 w-3.5" />
              {stamina}%
            </span>
          </div>

          {isOnline && (
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micEnabled ? 'كتم المايك' : 'تشغيل المايك'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                micEnabled
                  ? 'border-emerald-400/60 bg-emerald-950/90 text-emerald-200'
                  : 'border-white/15 bg-[#090B10]/90 text-slate-200'
              }`}
            >
              {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#090B10]/90 text-slate-200 hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onExitToLobby}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-[#090B10]/90 px-3 text-xs font-semibold text-slate-200 hover:bg-rose-950 hover:text-white"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-28 z-20 flex flex-col items-center gap-2 px-4 text-center">
        {monsterSubtitle && (
          <div className="rounded-xl border border-rose-500/70 bg-black/90 px-5 py-2 font-display text-sm font-bold text-rose-300 shadow-[0_0_24px_rgba(225,29,72,0.4)]">
            {monsterSubtitle}
          </div>
        )}
        {hidingLabel && (
          <div className="rounded-xl border border-cyan-400/50 bg-black/85 px-4 py-2 text-xs font-bold text-cyan-200">
            مختبئ الآن: {hidingLabel} (اضغط E للخروج)
          </div>
        )}
        {promptAr && (
          <div className="rounded-xl border border-amber-400/60 bg-black/90 px-4 py-2 text-xs font-bold text-amber-300">
            {promptAr}
          </div>
        )}
        {statusToast && (
          <div className="max-w-lg rounded-xl border border-white/15 bg-black/85 px-4 py-2 text-xs text-slate-100">
            {statusToast}
          </div>
        )}
      </div>

      <div
        dir="ltr"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-end justify-between gap-3 p-3 sm:p-4"
      >
        {/* Mobile/Touch Only: Arrows on physical LEFT + Touch Action Buttons */}
        {isTouchDevice ? (
          <div className="pointer-events-auto flex items-end gap-2.5 rounded-xl border border-white/15 bg-[#090B10]/90 p-2">
            <div className="grid grid-cols-3 gap-1">
              <span />
              <button
                type="button"
                aria-label="أمام"
                onPointerDown={() => (joystickRef.current.dy = -1)}
                onPointerUp={() => (joystickRef.current.dy = 0)}
                onPointerLeave={() => (joystickRef.current.dy = 0)}
                onPointerCancel={() => (joystickRef.current.dy = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-white active:bg-rose-600 touch-none"
              >
                ▲
              </button>
              <span />
              <button
                type="button"
                aria-label="يسار"
                onPointerDown={() => (joystickRef.current.dx = -1)}
                onPointerUp={() => (joystickRef.current.dx = 0)}
                onPointerLeave={() => (joystickRef.current.dx = 0)}
                onPointerCancel={() => (joystickRef.current.dx = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-white active:bg-rose-600 touch-none"
              >
                ◀
              </button>
              <button
                type="button"
                aria-label="خلف"
                onPointerDown={() => (joystickRef.current.dy = 1)}
                onPointerUp={() => (joystickRef.current.dy = 0)}
                onPointerLeave={() => (joystickRef.current.dy = 0)}
                onPointerCancel={() => (joystickRef.current.dy = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-white active:bg-rose-600 touch-none"
              >
                ▼
              </button>
              <button
                type="button"
                aria-label="يمين"
                onPointerDown={() => (joystickRef.current.dx = 1)}
                onPointerUp={() => (joystickRef.current.dx = 0)}
                onPointerLeave={() => (joystickRef.current.dx = 0)}
                onPointerCancel={() => (joystickRef.current.dx = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-white active:bg-rose-600 touch-none"
              >
                ▶
              </button>
            </div>

            <div className="flex flex-col gap-1.5" dir="rtl">
              <button
                type="button"
                onClick={() => (flashlightToggleRequestedRef.current = true)}
                className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${
                  flashlightOn
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/5 text-slate-300'
                }`}
              >
                <Flashlight className="h-3.5 w-3.5" />
                <span>كشاف</span>
              </button>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => (interactRequestedRef.current = true)}
                  className="inline-flex h-10 items-center gap-1 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white active:bg-rose-500"
                >
                  <DoorOpen className="h-3.5 w-3.5" />
                  <span>تفاعل</span>
                </button>
                <button
                  type="button"
                  onPointerDown={() => (touchSprintRef.current = true)}
                  onPointerUp={() => (touchSprintRef.current = false)}
                  onPointerLeave={() => (touchSprintRef.current = false)}
                  onPointerCancel={() => (touchSprintRef.current = false)}
                  className="inline-flex h-10 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-3 text-xs font-bold text-white active:bg-amber-500 touch-none"
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>ركض</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            dir="rtl"
            className="hidden rounded-xl border border-white/15 bg-[#090B10]/90 px-3.5 py-2 text-[11px] text-slate-300 md:block"
          >
            {pointerLocked
              ? 'WASD للحركة · Shift للركض · C للانحناء · F للكشاف · E للاختباء/الفتح · Esc لتحرير المؤشر'
              : 'اضغط وسط الشاشة للتحكم بالماوس بحرية (أو اسحب للتدوير)'}
          </div>
        )}

        {isOnline ? (
          <div
            dir="rtl"
            className="pointer-events-auto flex w-full max-w-sm flex-col gap-1.5 rounded-xl border border-white/15 bg-[#090B10]/90 p-2.5"
          >
            <div className="max-h-20 space-y-1 overflow-y-auto text-[11px]">
              {chatMessages.slice(-3).map((m) => (
                <div key={m.id} className="truncate text-slate-200">
                  <strong className="text-amber-300">{m.senderName}: </strong>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                onSendChat(chatInput);
                setChatInput('');
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                maxLength={120}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={`دردشة (${playerName})...`}
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="إرسال"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white hover:bg-rose-500"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        ) : (
          isTouchDevice && (
            <div
              dir="rtl"
              className="pointer-events-auto rounded-xl border border-white/15 bg-[#090B10]/90 px-3 py-1.5 text-[11px] text-slate-300"
            >
              اسحب الشاشة بيدك لتحريك الكاميرا باللمس
            </div>
          )
        )}
      </div>

      {activeFileModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/85 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#121318] p-6 text-right shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
              <FileText className="h-4 w-4" />
              <span>{activeFileModal.floorLabel}</span>
            </div>
            <h3 className="mt-2 font-display text-xl font-bold text-white">
              {activeFileModal.titleAr}
            </h3>
            <p className="mt-3 rounded-xl border border-white/10 bg-black/50 p-4 text-sm leading-relaxed text-slate-200">
              {activeFileModal.excerptAr}
            </p>
            <button
              type="button"
              onClick={() => setActiveFileModal(null)}
              className="mt-5 w-full min-h-[42px] rounded-xl bg-amber-400 px-4 py-2 font-display text-sm font-bold text-black hover:bg-amber-300"
            >
              إغلاق ومتابعة البحث
            </button>
          </div>
        </div>
      )}

      {dangerLevel > 0.45 && (
        <div className="pointer-events-none absolute top-20 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-rose-500/60 bg-rose-950/90 px-3 py-1 text-xs font-bold text-rose-200">
          <ShieldAlert className="h-4 w-4 text-rose-400" />
          <span>الوحش قريب جداً — اختبئ!</span>
        </div>
      )}
    </div>
  );
}
