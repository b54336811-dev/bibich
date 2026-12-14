import type {
  HideSpotSpec,
  HorrorDoorSpec,
  HorrorPickupSpec,
  HorrorWallBox,
} from './types';

export const UPPER_FLOOR_Y = 4.2;

export const HOSPITAL_WALLS: HorrorWallBox[] = [
  // Outer building perimeter (Ground + Upper Floors, height 8.6)
  { minX: -26, maxX: -25.2, minZ: -25, maxZ: 18, minY: 0, maxY: 8.6 }, // West wall
  { minX: 25.2, maxX: 26, minZ: -25, maxZ: 18, minY: 0, maxY: 8.6 }, // East wall
  { minX: -26, maxX: 26, minZ: -25, maxZ: -24.2, minY: 0, maxY: 8.6 }, // North wall
  // South Front Wall (with sealed main lobby entrance doors x: -2.4..2.4)
  { minX: -26, maxX: -2.2, minZ: 17.2, maxZ: 18, minY: 0, maxY: 8.6 },
  { minX: 2.2, maxX: 26, minZ: 17.2, maxZ: 18, minY: 0, maxY: 8.6 },
  { minX: -2.4, maxX: 2.4, minZ: 17.2, maxZ: 18, minY: 0, maxY: 3.6 },

  // --- GROUND FLOOR PARTITIONS (minY: 0, maxY: 4.1) ---
  // Central Staircase enclosure walls (prevent ground-floor side clipping / teleporting onto ramp)
  { minX: -4.1, maxX: -3.6, minZ: -11.4, maxZ: 1.6, minY: 0, maxY: 4.1 },
  { minX: 3.6, maxX: 4.1, minZ: -11.4, maxZ: 1.6, minY: 0, maxY: 4.1 },
  // Under-landing support wall at top of stairs (ground floor only; upper floor walks cleanly above y=3.5)
  { minX: -3.6, maxX: 3.6, minZ: 1.2, maxZ: 1.7, minY: 0, maxY: 3.4 },

  // West Wing divider (gap z: 4..8)
  { minX: -10.4, maxX: -9.8, minZ: -12, maxZ: 4, minY: 0, maxY: 4.1 },
  { minX: -10.4, maxX: -9.8, minZ: 8, maxZ: 17.2, minY: 0, maxY: 4.1 },
  // West Ward internal dividers
  { minX: -25.2, maxX: -16, minZ: 0, maxZ: 0.6, minY: 0, maxY: 4.1 },
  { minX: -18.5, maxX: -17.9, minZ: -12, maxZ: -4, minY: 0, maxY: 4.1 },

  // East Wing divider (gap z: 4..8 is locked by Ward Door)
  { minX: 9.8, maxX: 10.4, minZ: -12, maxZ: 4, minY: 0, maxY: 4.1 },
  { minX: 9.8, maxX: 10.4, minZ: 8, maxZ: 17.2, minY: 0, maxY: 4.1 },
  // Generator room divider (gap x: 16..20 is Generator Door)
  { minX: 10.4, maxX: 16, minZ: 0, maxZ: 0.6, minY: 0, maxY: 4.1 },
  { minX: 20, maxX: 25.2, minZ: 0, maxZ: 0.6, minY: 0, maxY: 4.1 },

  // North Corridor wall separating Staircase & Secret Lab / Exit Hall
  { minX: -25.2, maxX: -16, minZ: -12.6, maxZ: -12, minY: 0, maxY: 4.1 }, // Secret Lab south wall (gap -16..-12 is Lab Door)
  { minX: -12, maxX: -4.2, minZ: -12.6, maxZ: -12, minY: 0, maxY: 4.1 },
  { minX: 4.2, maxX: 16, minZ: -12.6, maxZ: -12, minY: 0, maxY: 4.1 }, // Exit Hall south wall (gap 16..20)
  { minX: 20, maxX: 25.2, minZ: -12.6, maxZ: -12, minY: 0, maxY: 4.1 },
  // Secret Lab / Exit Hall divider
  { minX: 4.2, maxX: 4.8, minZ: -24.2, maxZ: -12.6, minY: 0, maxY: 4.1 },

  // --- UPPER FLOOR PARTITIONS (minY: 4.2, maxY: 8.6) ---
  { minX: -11, maxX: -10.4, minZ: -24.2, maxZ: -8, minY: 4.1, maxY: 8.6 }, // Dr. Morris West Office (gap -8..-4)
  { minX: -11, maxX: -10.4, minZ: -4, maxZ: 17.2, minY: 4.1, maxY: 8.6 },
  { minX: 10.4, maxX: 11, minZ: -24.2, maxZ: -8, minY: 4.1, maxY: 8.6 }, // Upper ICU East (gap -8..-4)
  { minX: 10.4, maxX: 11, minZ: -4, maxZ: 17.2, minY: 4.1, maxY: 8.6 },
  // Safety balcony rails around central stairwell
  { minX: -4.4, maxX: -3.9, minZ: -12, maxZ: 2, minY: 4.2, maxY: 5.5 },
  { minX: 3.9, maxX: 4.4, minZ: -12, maxZ: 2, minY: 4.2, maxY: 5.5 },
  { minX: -4.4, maxX: 4.4, minZ: -12.4, maxZ: -11.9, minY: 4.2, maxY: 5.5 },
];

export const HOSPITAL_DOORS: HorrorDoorSpec[] = [
  {
    id: 'door_east_ward',
    labelAr: 'باب الجناح الشرقي (يحتاج مفتاح الجناح)',
    requiredFlag: 'ward_key',
    x: 10.1,
    y: 0,
    z: 6,
    width: 4,
    height: 3.6,
    rotY: Math.PI / 2,
  },
  {
    id: 'door_generator',
    labelAr: 'باب غرفة المولد (يحتاج مفتاح المولد)',
    requiredFlag: 'generator_key',
    x: 18,
    y: 0,
    z: 0.3,
    width: 4,
    height: 3.6,
    rotY: 0,
  },
  {
    id: 'door_secret_lab',
    labelAr: 'بوابة المختبر السري (تحتاج المولد + بطاقة المختبر)',
    requiredFlag: 'lab_access',
    x: -14,
    y: 0,
    z: -12.3,
    width: 4,
    height: 3.6,
    rotY: 0,
  },
  {
    id: 'door_final_exit',
    labelAr: 'بوابة الخروج النهائية',
    requiredFlag: 'exit_switch',
    x: 18,
    y: 0,
    z: -12.3,
    width: 4,
    height: 3.6,
    rotY: 0,
  },
];

export const HIDE_SPOTS: HideSpotSpec[] = [
  {
    id: 'hide_lobby_desk',
    kind: 'table',
    labelAr: 'تحت مكتب الاستقبال',
    x: -4.8,
    y: 0,
    z: 10.5,
    rotY: 0,
    peekOffsetX: 0,
    peekOffsetZ: 1.6,
  },
  {
    id: 'hide_west_locker_1',
    kind: 'locker',
    labelAr: 'خزانة الجناح الغربي',
    x: -24.1,
    y: 0,
    z: 11.5,
    rotY: Math.PI / 2,
    peekOffsetX: 1.5,
    peekOffsetZ: 0,
  },
  {
    id: 'hide_west_table',
    kind: 'table',
    labelAr: 'طاولة الفحص الطبي',
    x: -15.5,
    y: 0,
    z: -7.5,
    rotY: 0,
    peekOffsetX: 0,
    peekOffsetZ: 1.6,
  },
  {
    id: 'hide_east_locker',
    kind: 'locker',
    labelAr: 'خزانة الممر الشرقي',
    x: 24.1,
    y: 0,
    z: 10.5,
    rotY: -Math.PI / 2,
    peekOffsetX: -1.5,
    peekOffsetZ: 0,
  },
  {
    id: 'hide_upstairs_locker',
    kind: 'locker',
    labelAr: 'خزانة مكتب د. موريس',
    x: -23.8,
    y: UPPER_FLOOR_Y,
    z: -14,
    rotY: Math.PI / 2,
    peekOffsetX: 1.5,
    peekOffsetZ: 0,
  },
  {
    id: 'hide_upstairs_table',
    kind: 'table',
    labelAr: 'طاولة الأرشيف العلوي',
    x: 18.5,
    y: UPPER_FLOOR_Y,
    z: -15,
    rotY: 0,
    peekOffsetX: 0,
    peekOffsetZ: 1.6,
  },
];

export const HORROR_PICKUPS: HorrorPickupSpec[] = [
  {
    id: 'ward_key',
    kind: 'ward_key',
    labelAr: 'مفتاح الجناح الشرقي',
    x: -21.5,
    y: 0.9,
    z: -8.5,
  },
  {
    id: 'generator_key',
    kind: 'generator_key',
    labelAr: 'مفتاح غرفة المولد الكهربائي',
    x: 18.5,
    y: 0.9,
    z: 12.0,
  },
  {
    id: 'lab_keycard',
    kind: 'lab_keycard',
    labelAr: 'بطاقة المختبر السري',
    x: -19.5,
    y: UPPER_FLOOR_Y + 0.9,
    z: -18.5,
  },
  {
    id: 'file_1',
    kind: 'secret_file',
    fileIndex: 0,
    labelAr: 'ملف سري #01',
    x: -19.0,
    y: 0.9,
    z: 7.2,
  },
  {
    id: 'file_2',
    kind: 'secret_file',
    fileIndex: 1,
    labelAr: 'ملف سري #02',
    x: 14.2,
    y: 0.9,
    z: -6.5,
  },
  {
    id: 'file_3',
    kind: 'secret_file',
    fileIndex: 2,
    labelAr: 'ملف سري #03',
    x: 19.2,
    y: UPPER_FLOOR_Y + 0.9,
    z: -19.0,
  },
  {
    id: 'file_4',
    kind: 'secret_file',
    fileIndex: 3,
    labelAr: 'ملف سري #04 (الحقيقة)',
    x: -18.5,
    y: 0.9,
    z: -20.5,
  },
  {
    id: 'bat_1',
    kind: 'battery',
    labelAr: 'بطارية مصباح',
    x: 5.5,
    y: 0.9,
    z: 9.0,
  },
  {
    id: 'bat_2',
    kind: 'battery',
    labelAr: 'بطارية مصباح',
    x: -15.5,
    y: 0.9,
    z: 12.0,
  },
  {
    id: 'bat_3',
    kind: 'battery',
    labelAr: 'بطارية مصباح',
    x: 14.5,
    y: 0.9,
    z: 8.5,
  },
  {
    id: 'bat_4',
    kind: 'battery',
    labelAr: 'بطارية مصباح',
    x: 0,
    y: UPPER_FLOOR_Y + 0.9,
    z: 11.5,
  },
  {
    id: 'bat_5',
    kind: 'battery',
    labelAr: 'بطارية مصباح',
    x: -18.0,
    y: UPPER_FLOOR_Y + 0.9,
    z: 6.5,
  },
];

export const GENERATOR_POS = { x: 20.5, y: 0, z: -7.5 };
export const LAB_SWITCH_POS = { x: -18.5, y: 0, z: -22.2 };
export const EXIT_GOAL_POS = { x: 18.0, y: 0, z: -22.4 };

// Note: Initial monster spawn & patrol points are in open walkable spaces (never sealed behind locked doors)
export const MONSTER_INITIAL_SPAWN = { x: -20, y: 0, z: -6.5 };

export const MONSTER_PATROL_POINTS = [
  { x: 0, y: 0, z: 6 },
  { x: -16, y: 0, z: 6 },
  { x: -20, y: 0, z: -6.5 },
  { x: -6.5, y: 0, z: -5 },
  { x: 6.5, y: 0, z: -5 },
  { x: 0, y: 0, z: -17 },
  { x: 15, y: 0, z: 6 },
  { x: 0, y: UPPER_FLOOR_Y, z: 6 },
  { x: -16, y: UPPER_FLOOR_Y, z: -12 },
  { x: 16, y: UPPER_FLOOR_Y, z: -12 },
];

export function floorHeightAt(x: number, z: number, currentY: number): number {
  // Central staircase ramp between z = -11.5 (y = 0) and z = 1.5 (y = UPPER_FLOOR_Y)
  if (x >= -3.6 && x <= 3.6 && z >= -11.5 && z <= 1.5) {
    const t = (z - -11.5) / (1.5 - -11.5);
    const rampY = Math.max(0, Math.min(UPPER_FLOOR_Y, t * UPPER_FLOOR_Y));
    // Only snap to ramp when smoothly stepping onto it from current height
    if (Math.abs(currentY - rampY) < 1.35 || (currentY > 0.2 && currentY < UPPER_FLOOR_Y - 0.1)) {
      return rampY;
    }
  }
  return currentY > 2.2 ? UPPER_FLOOR_Y : 0;
}

export function isPointBlocked(
  x: number,
  y: number,
  z: number,
  radius: number,
  unlockedDoors: Set<string>
): boolean {
  const feetY = y + 0.35;
  const headY = y + 1.65;

  for (const w of HOSPITAL_WALLS) {
    if (headY <= w.minY || feetY >= w.maxY) continue;
    if (
      x + radius > w.minX &&
      x - radius < w.maxX &&
      z + radius > w.minZ &&
      z - radius < w.maxZ
    ) {
      return true;
    }
  }

  for (const d of HOSPITAL_DOORS) {
    if (unlockedDoors.has(d.id)) continue;
    if (headY <= d.y || feetY >= d.y + d.height) continue;
    const halfX = d.rotY === 0 ? d.width / 2 : 0.45;
    const halfZ = d.rotY === 0 ? 0.45 : d.width / 2;
    if (
      x + radius > d.x - halfX &&
      x - radius < d.x + halfX &&
      z + radius > d.z - halfZ &&
      z - radius < d.z + halfZ
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Sub-stepped collision resolution so fast sprinting or chasing actors
 * never tunnel through thin walls or closed doors.
 */
export function resolveCollisionMove(
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  unlockedDoors: Set<string>
): { x: number; y: number; z: number } {
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.16));
  const stepX = dx / steps;
  const stepZ = dz / steps;

  let curX = x;
  let curY = y;
  let curZ = z;

  for (let i = 0; i < steps; i++) {
    let nextX = curX + stepX;
    if (isPointBlocked(nextX, curY, curZ, radius, unlockedDoors)) {
      nextX = curX;
    }

    let nextZ = curZ + stepZ;
    if (isPointBlocked(nextX, curY, nextZ, radius, unlockedDoors)) {
      nextZ = curZ;
    }

    curX = nextX;
    curZ = nextZ;
    curY = floorHeightAt(curX, curZ, curY);
  }

  return { x: curX, y: curY, z: curZ };
}

export function hasClearLineOfSight(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  unlockedDoors: Set<string>,
  probeRadius = 0.22
): boolean {
  if (Math.abs(ay - by) > 2.2) return false;
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / 0.55));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    const sy = ay + (by - ay) * t;
    if (isPointBlocked(sx, sy, sz, probeRadius, unlockedDoors)) {
      return false;
    }
  }
  return true;
}

// =========================================================================
// Multi-Floor 1m Grid BFS Pathfinding (Prevents Monster Wall Clipping!)
// =========================================================================
const NAV_MIN_X = -25;
const NAV_MAX_X = 25;
const NAV_MIN_Z = -24;
const NAV_MAX_Z = 17;
const NAV_W = NAV_MAX_X - NAV_MIN_X + 1; // 51
const NAV_H = NAV_MAX_Z - NAV_MIN_Z + 1; // 42
const NAV_PLANE = NAV_W * NAV_H; // 2142

function toNavGrid(x: number, y: number, z: number) {
  const gx = Math.max(0, Math.min(NAV_W - 1, Math.round(x - NAV_MIN_X)));
  const gz = Math.max(0, Math.min(NAV_H - 1, Math.round(z - NAV_MIN_Z)));
  const floor = y > 2.2 ? 1 : 0;
  return { gx, gz, floor };
}

function navIdx(floor: number, gx: number, gz: number): number {
  return floor * NAV_PLANE + gz * NAV_W + gx;
}

function isNavCellWalkable(
  floor: number,
  gx: number,
  gz: number,
  unlockedDoors: Set<string>
): boolean {
  const wx = NAV_MIN_X + gx;
  const wz = NAV_MIN_Z + gz;

  // Staircase shaft on Upper Floor is an open drop except bridge edge at z >= 2
  if (floor === 1 && wx >= -3.8 && wx <= 3.8 && wz >= -12 && wz <= 1) {
    return false;
  }

  // On Ground Floor staircase ramp (-3..3, -11..1): sample actual ramp Y height
  let sampleY = floor === 1 ? UPPER_FLOOR_Y : 0;
  if (floor === 0 && wx >= -3.2 && wx <= 3.2 && wz >= -11 && wz <= 1) {
    const t = (wz - -11.5) / (1.5 - -11.5);
    sampleY = Math.max(0, Math.min(UPPER_FLOOR_Y, t * UPPER_FLOOR_Y));
  }

  return !isPointBlocked(wx, sampleY, wz, 0.44, unlockedDoors);
}

/**
 * Finds the next unobstructed steering waypoint for the Monster from (fromX, fromY, fromZ)
 * to (toX, toY, toZ), strictly routing around walls, closed doors, and using the central staircase.
 */
export function findHospitalNextTarget(
  fromX: number,
  fromY: number,
  fromZ: number,
  toX: number,
  toY: number,
  toZ: number,
  unlockedDoors: Set<string>
): { reachable: boolean; targetX: number; targetZ: number } {
  const sameFloor = Math.abs(fromY - toY) < 1.6;
  const onRamp = fromY > 0.25 && fromY < UPPER_FLOOR_Y - 0.25;

  // Direct unobstructed path with monster-sized corridor clearance
  if (
    sameFloor &&
    !onRamp &&
    hasClearLineOfSight(fromX, fromY, fromZ, toX, toY, toZ, unlockedDoors, 0.46)
  ) {
    return { reachable: true, targetX: toX, targetZ: toZ };
  }

  const start = toNavGrid(fromX, fromY, fromZ);
  // If standing on the staircase ramp, bind start node to floor 0 ramp column
  if (fromX >= -3.4 && fromX <= 3.4 && fromZ >= -11.5 && fromZ <= 1.5) {
    start.floor = 0;
  }
  const goal = toNavGrid(toX, toY, toZ);
  if (toX >= -3.4 && toX <= 3.4 && toZ >= -11.5 && toZ <= 1.5) {
    goal.floor = 0;
  }

  const startId = navIdx(start.floor, start.gx, start.gz);
  const goalId = navIdx(goal.floor, goal.gx, goal.gz);

  if (startId === goalId) {
    return { reachable: true, targetX: toX, targetZ: toZ };
  }

  const totalNodes = NAV_PLANE * 2;
  const visited = new Uint8Array(totalNodes);
  const parent = new Int32Array(totalNodes).fill(-1);
  const queue = new Int32Array(totalNodes);
  let head = 0;
  let tail = 0;

  visited[startId] = 1;
  queue[tail++] = startId;

  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let found = false;
  while (head < tail) {
    const curr = queue[head++];
    if (curr === goalId) {
      found = true;
      break;
    }

    const floor = curr >= NAV_PLANE ? 1 : 0;
    const rem = curr - floor * NAV_PLANE;
    const gz = Math.floor(rem / NAV_W);
    const gx = rem - gz * NAV_W;

    for (const [dx, dz] of dirs) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx < 0 || nx >= NAV_W || nz < 0 || nz >= NAV_H) continue;

      const wx = NAV_MIN_X + nx;
      const wz = NAV_MIN_Z + nz;

      // Normal same-floor neighbor
      const nid = navIdx(floor, nx, nz);
      if (!visited[nid] && (nid === goalId || isNavCellWalkable(floor, nx, nz, unlockedDoors))) {
        visited[nid] = 1;
        parent[nid] = curr;
        queue[tail++] = nid;
      }

      // Staircase portal connection between Floor 0 top of ramp (z=1) <-> Floor 1 landing (z=2)
      if (floor === 0 && gz === 1 - NAV_MIN_Z && nz === 2 - NAV_MIN_Z && wx >= -3 && wx <= 3) {
        const upId = navIdx(1, nx, nz);
        if (!visited[upId] && isNavCellWalkable(1, nx, nz, unlockedDoors)) {
          visited[upId] = 1;
          parent[upId] = curr;
          queue[tail++] = upId;
        }
      } else if (
        floor === 1 &&
        gz === 2 - NAV_MIN_Z &&
        nz === 1 - NAV_MIN_Z &&
        wx >= -3 &&
        wx <= 3
      ) {
        const downId = navIdx(0, nx, nz);
        if (!visited[downId] && isNavCellWalkable(0, nx, nz, unlockedDoors)) {
          visited[downId] = 1;
          parent[downId] = curr;
          queue[tail++] = downId;
        }
      }
    }
  }

  if (!found) {
    return { reachable: false, targetX: fromX, targetZ: fromZ };
  }

  // Reconstruct path from start -> goal
  const path: { floor: number; wx: number; wz: number }[] = [];
  let trace = goalId;
  while (trace !== -1 && trace !== startId) {
    const f = trace >= NAV_PLANE ? 1 : 0;
    const rem = trace - f * NAV_PLANE;
    const gz = Math.floor(rem / NAV_W);
    const gx = rem - gz * NAV_W;
    path.push({ floor: f, wx: NAV_MIN_X + gx, wz: NAV_MIN_Z + gz });
    trace = parent[trace];
  }
  path.reverse();

  if (path.length === 0) {
    return { reachable: true, targetX: toX, targetZ: toZ };
  }

  // String-pull: pick the furthest visible waypoint on the current floor so movement is smooth
  let best = path[0];
  for (let i = Math.min(path.length - 1, 6); i >= 1; i--) {
    const cand = path[i];
    if (cand.floor !== start.floor) continue;
    if (
      hasClearLineOfSight(
        fromX,
        fromY,
        fromZ,
        cand.wx,
        cand.floor === 1 ? UPPER_FLOOR_Y : 0,
        cand.wz,
        unlockedDoors,
        0.46
      )
    ) {
      best = cand;
      break;
    }
  }

  return { reachable: true, targetX: best.wx, targetZ: best.wz };
}
