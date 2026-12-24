/**
 * LUMEN — optical puzzle engine
 * --------------------------------
 * Pure, dependency-free logic shared by the browser game and the Node
 * level-verification tools. A state is a bitmask: bit i is 1 when the i-th
 * rotatable instrument has been turned once from its starting orientation.
 *
 * Directions: 0 = north, 1 = east, 2 = south, 3 = west.
 * Mirror orientation: 0 = "\" (backslash), 1 = "/" (slash).
 */

export const NORTH = 0;
export const EAST = 1;
export const SOUTH = 2;
export const WEST = 3;

export const DIR_VECTORS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export const DIR_NAMES = ['North', 'East', 'South', 'West'];

export const COLOR_INFO = {
  white: { label: 'Starlight', short: 'White', hex: '#fff3d2', glow: '#ffe0a4' },
  amber: { label: 'Solar', short: 'Amber', hex: '#ffc56b', glow: '#ff9d3c' },
  cyan: { label: 'Lunar', short: 'Cyan', hex: '#7fe9ff', glow: '#2fc6ff' },
  violet: { label: 'Nebular', short: 'Violet', hex: '#dc9cff', glow: '#b763ff' },
};

const FILTER_CHARS = { a: 'amber', c: 'cyan', v: 'violet' };
const TARGET_CHARS = '123456789';
const PORTAL_CHARS = ['o', 'O', 'q', 'Q'];

/** Reflect a cardinal direction in a 45° mirror. */
export function reflectDir(dir, orient) {
  return orient === 0 ? 3 - dir : dir ^ 1;
}

export function orientationOf(level, cell, state = 0) {
  if (!cell.rotatable) return cell.orient;
  return cell.initial ^ ((state >>> cell.rotIndex) & 1);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/**
 * Turn a level definition containing an ASCII board into the runtime form.
 * The input object is not mutated.
 */
export function prepareLevel(def) {
  const { width, height, board } = def;
  assert(Number.isInteger(width) && Number.isInteger(height), `${def.id}: width/height must be integers`);
  assert(Array.isArray(board) && board.length === height, `${def.id}: board must have ${height} rows`);
  assert(Array.isArray(def.sources) && def.sources.length > 0, `${def.id}: needs at least one source`);
  assert(Array.isArray(def.targets) && def.targets.length > 0, `${def.id}: needs at least one target`);

  const grid = [];
  const rotatables = [];
  const portals = new Map();

  for (let y = 0; y < height; y++) {
    const row = board[y];
    assert(typeof row === 'string' && row.length === width, `${def.id}: row ${y} must be ${width} characters`);
    const outRow = [];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      let cell;
      if (ch === '.') {
        cell = { type: 'empty', x, y };
      } else if (ch === '#') {
        cell = { type: 'pillar', x, y };
      } else if (ch === '/' || ch === '\\') {
        cell = { type: 'mirror', x, y, orient: ch === '/' ? 1 : 0, rotatable: false };
      } else if (ch === 'r' || ch === 'R') {
        cell = {
          type: 'mirror',
          x,
          y,
          initial: ch === 'r' ? 1 : 0,
          rotatable: true,
          rotIndex: rotatables.length,
        };
        rotatables.push({ x, y, type: 'mirror', index: cell.rotIndex });
      } else if (ch === 's' || ch === 'S') {
        cell = { type: 'splitter', x, y, orient: ch === 's' ? 1 : 0, rotatable: false };
      } else if (ch === 'p' || ch === 'P') {
        cell = {
          type: 'splitter',
          x,
          y,
          initial: ch === 'p' ? 1 : 0,
          rotatable: true,
          rotIndex: rotatables.length,
        };
        rotatables.push({ x, y, type: 'splitter', index: cell.rotIndex });
      } else if (FILTER_CHARS[ch]) {
        cell = { type: 'filter', x, y, color: FILTER_CHARS[ch] };
      } else if (TARGET_CHARS.includes(ch)) {
        const targetIndex = Number(ch) - 1;
        assert(def.targets[targetIndex], `${def.id}: target ${ch} at ${x},${y} has no definition`);
        cell = { type: 'target', x, y, targetIndex };
      } else if (PORTAL_CHARS.includes(ch)) {
        const pairKey = ch.toLowerCase();
        cell = { type: 'portal', x, y, pairKey };
        if (!portals.has(pairKey)) portals.set(pairKey, []);
        portals.get(pairKey).push(cell);
      } else {
        throw new Error(`${def.id}: unknown board character "${ch}" at ${x},${y}`);
      }
      outRow.push(cell);
    }
    grid.push(outRow);
  }

  for (const [key, list] of portals) {
    assert(list.length === 2, `${def.id}: portal pair "${key}" must appear exactly twice`);
    list[0].pair = { x: list[1].x, y: list[1].y };
    list[1].pair = { x: list[0].x, y: list[0].y };
    list[0].pairKey = key;
    list[1].pairKey = key;
  }

  const sources = def.sources.map((source, index) => {
    const { x, y, dir } = source;
    assert(dir >= 0 && dir <= 3, `${def.id}: source ${index} has invalid direction`);
    const insideColumn = x >= 0 && x < width;
    const insideRow = y >= 0 && y < height;
    const validEdge =
      (x === -1 && dir === EAST && insideRow) ||
      (x === width && dir === WEST && insideRow) ||
      (y === -1 && dir === SOUTH && insideColumn) ||
      (y === height && dir === NORTH && insideColumn);
    assert(validEdge, `${def.id}: source ${index} must sit just outside an edge and point inward`);
    return { ...source, index };
  });

  const targets = def.targets.map((target, index) => {
    assert(COLOR_INFO[target.color], `${def.id}: target ${index} has unknown colour "${target.color}"`);
    return { ...target, index };
  });

  const level = {
    ...def,
    grid,
    sources,
    targets,
    rotatables,
    targetCount: targets.length,
    // Pre-computed metadata lives on def; defaults keep tooling forgiving.
    par: def.par ?? null,
    solution: def.solution ?? null,
  };
  return level;
}

/**
 * A level is won when every star seal is struck by light of its required colour.
 * Star seals absorb light whether they are lit or not.
 */
export function isWinning(level, state = 0) {
  const { lit } = simulate(level, state);
  return lit.every(Boolean);
}

/**
 * Trace every ray through the apparatus.
 *
 * @returns {{segments: Array<{x1:number,y1:number,x2:number,y2:number,color:string}>,
 *            lit: boolean[], hitColors: (string|null)[]}}
 * Cell (x, y) spans [x, x+1] × [y, y+1]; its centre is (x + .5, y + .5).
 */
export function simulate(level, state = 0) {
  const { width, height, grid, sources, targets } = level;
  const segments = [];
  const lit = new Array(targets.length).fill(false);
  const hitColors = new Array(targets.length).fill(null);
  const stack = [];

  for (const source of sources) {
    const [dx, dy] = DIR_VECTORS[source.dir];
    stack.push({
      cx: source.x + dx,
      cy: source.y + dy,
      dir: source.dir,
      color: 'white',
      px: source.x + 0.5,
      py: source.y + 0.5,
      seen: new Set(),
    });
  }

  const rayLimit = 700;
  const totalLimit = 9000;
  let steps = 0;

  while (stack.length) {
    const ray = stack.pop();
    let raySteps = 0;

    while (raySteps++ < rayLimit && steps++ < totalLimit) {
      const { cx, cy } = ray;
      if (cx < 0 || cy < 0 || cx >= width || cy >= height) break;

      // A ray is deterministic: once it enters the same cell, in the same
      // direction and colour, it can only repeat itself forever (this happens
      // with mirror/prism loops and star-well feedback). Stop that branch
      // instead of painting thousands of duplicate segments.
      const stateKey = `${cx},${cy},${ray.dir},${ray.color}`;
      if (ray.seen.has(stateKey)) break;
      ray.seen.add(stateKey);

      const cell = grid[cy][cx];
      const [dx, dy] = DIR_VECTORS[ray.dir];
      const mx = cx + 0.5;
      const my = cy + 0.5;
      const type = cell.type;

      if (type === 'empty') {
        const ex = mx + dx * 0.5;
        const ey = my + dy * 0.5;
        segments.push({ x1: ray.px, y1: ray.py, x2: ex, y2: ey, color: ray.color });
        ray.px = ex;
        ray.py = ey;
        ray.cx = cx + dx;
        ray.cy = cy + dy;
        continue;
      }

      if (type === 'filter') {
        segments.push({ x1: ray.px, y1: ray.py, x2: mx, y2: my, color: ray.color });
        ray.color = cell.color;
        const ex = mx + dx * 0.5;
        const ey = my + dy * 0.5;
        segments.push({ x1: mx, y1: my, x2: ex, y2: ey, color: ray.color });
        ray.px = ex;
        ray.py = ey;
        ray.cx = cx + dx;
        ray.cy = cy + dy;
        continue;
      }

      if (type === 'mirror') {
        segments.push({ x1: ray.px, y1: ray.py, x2: mx, y2: my, color: ray.color });
        const orient = cell.rotatable ? cell.initial ^ ((state >>> cell.rotIndex) & 1) : cell.orient;
        ray.dir = reflectDir(ray.dir, orient);
        const [ndx, ndy] = DIR_VECTORS[ray.dir];
        ray.px = mx;
        ray.py = my;
        ray.cx = cx + ndx;
        ray.cy = cy + ndy;
        continue;
      }

      if (type === 'splitter') {
        segments.push({ x1: ray.px, y1: ray.py, x2: mx, y2: my, color: ray.color });
        const orient = cell.rotatable ? cell.initial ^ ((state >>> cell.rotIndex) & 1) : cell.orient;
        const sideDir = reflectDir(ray.dir, orient);
        const [sdx, sdy] = DIR_VECTORS[sideDir];
        stack.push({
          cx: cx + sdx,
          cy: cy + sdy,
          dir: sideDir,
          color: ray.color,
          px: mx,
          py: my,
          seen: new Set(ray.seen),
        });
        ray.px = mx;
        ray.py = my;
        ray.cx = cx + dx;
        ray.cy = cy + dy;
        continue;
      }

      if (type === 'portal') {
        segments.push({ x1: ray.px, y1: ray.py, x2: mx, y2: my, color: ray.color });
        const pair = cell.pair;
        ray.px = pair.x + 0.5;
        ray.py = pair.y + 0.5;
        ray.cx = pair.x + dx;
        ray.cy = pair.y + dy;
        continue;
      }

      // Pillars, star seals and anything unknown stop the ray at their centre.
      segments.push({ x1: ray.px, y1: ray.py, x2: mx, y2: my, color: ray.color });
      if (type === 'target') {
        if (hitColors[cell.targetIndex] === null) hitColors[cell.targetIndex] = ray.color;
        if (ray.color === targets[cell.targetIndex].color) lit[cell.targetIndex] = true;
      }
      break;
    }
  }

  return { segments, lit, hitColors };
}

export function toggleState(state, rotIndex) {
  return state ^ (1 << rotIndex);
}

export function popcount(n) {
  let count = 0;
  let value = n >>> 0;
  while (value) {
    value &= value - 1;
    count++;
  }
  return count;
}

/**
 * Breadth-first search from `startState` to the nearest winning state.
 * Because every rotatable is binary, every state is reachable from every other,
 * so the search always succeeds for levels that have at least one solution.
 *
 * @returns {{solvable:boolean, distance:number, path:number[], nextMove:(number|null),
 *            winMask:(number|null), visited:number}}
 */
export function solve(level, startState = 0, options = {}) {
  const n = level.rotatables.length;
  const start = startState >>> 0;
  const startWin = isWinning(level, start);
  if (startWin) {
    return { solvable: true, distance: 0, path: [], nextMove: null, winMask: start, visited: 1 };
  }
  if (n > 24) throw new Error('Too many rotatable instruments for exhaustive search');

  const total = 1 << n;
  const maxVisited = options.maxVisited ?? total;
  const parent = new Int32Array(total).fill(-1);
  const via = new Int8Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  parent[start] = start;
  queue[tail++] = start;
  let visited = 1;

  while (head < tail && visited < maxVisited) {
    const current = queue[head++];
    for (let i = 0; i < n; i++) {
      const next = current ^ (1 << i);
      if (parent[next] !== -1) continue;
      parent[next] = current;
      via[next] = i;
      visited++;
      if (isWinning(level, next)) {
        const path = [];
        let cursor = next;
        while (cursor !== start) {
          path.push(via[cursor]);
          cursor = parent[cursor];
        }
        path.reverse();
        return {
          solvable: true,
          distance: path.length,
          path,
          nextMove: path[0],
          winMask: next,
          visited,
        };
      }
      queue[tail++] = next;
    }
  }

  return { solvable: false, distance: Infinity, path: [], nextMove: null, winMask: null, visited };
}

/**
 * Exhaustively enumerate all 2^n orientation combinations. Used by the level
 * laboratory to check uniqueness and to report the true optimal move count.
 */
export function analyseLevel(level, options = {}) {
  const n = level.rotatables.length;
  const total = 1 << n;
  const winningMasks = [];
  let closestDistance = Infinity;
  let closestPath = null;

  for (let state = 0; state < total; state++) {
    if (!isWinning(level, state)) continue;
    winningMasks.push(state);
    const distance = popcount(state);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestPath = Array.from({ length: n }, (_, i) => i).filter((i) => (state >>> i) & 1);
    }
  }

  return {
    totalStates: total,
    winningCount: winningMasks.length,
    winningMasks,
    unique: winningMasks.length === 1,
    par: winningMasks.length ? closestDistance : null,
    path: closestPath,
  };
}

/** Convert a UTF-8-unfriendly display coordinate, e.g. (2, 4) → "C5". */
export function cellLabel(x, y) {
  const column = String.fromCharCode(65 + x);
  return `${column}${y + 1}`;
}
