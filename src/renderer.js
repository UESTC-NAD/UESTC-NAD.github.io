/**
 * LUMEN — canvas renderer for the optical apparatus.
 * Draws a cached "star plate" layer (grid, dial, labels, well links) plus a
 * live layer of luminous rays, brass instruments, particles and hint markers.
 */
import { COLOR_INFO, cellLabel } from './engine.js';

export const PAD = 92;
export const CELL = 100;
const TAU = Math.PI * 2;
const FONT_LABEL = '500 19px Jost, "Helvetica Neue", Arial, sans-serif';
const CORE_COLORS = {
  white: '#fff9ea',
  amber: '#ffe6b5',
  cyan: '#d7f9ff',
  violet: '#f0d7ff',
};
const TARGET_COLORS = {
  white: { hex: '#fff3d2', glow: '#ffe0a4' },
  amber: { hex: '#ffc56b', glow: '#ff9d3c' },
  cyan: { hex: '#7fe9ff', glow: '#2fc6ff' },
  violet: { hex: '#dc9cff', glow: '#b763ff' },
};
const PORTAL_COLORS = {
  o: { hex: '#66ebdc', glow: '#1fc8c0' },
  q: { hex: '#d09bff', glow: '#a45cff' },
};
const GOLD = { light: '#f8e0b0', mid: '#d3a55c', dark: '#8c6632', deep: '#5d421f' };

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOutBack(t) { const c1 = 1.35, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function starPath(ctx, cx, cy, points, outer, inner, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function diamondPath(ctx, cx, cy, rx, ry = rx) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
}

function addGlow(ctx, color, blur, alpha = 1) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.globalAlpha = alpha;
}

export class BoardRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} overlay
   * @param {{onRotate?: (index:number)=>void}} handlers
   */
  constructor(canvas, overlay, handlers = {}) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.onRotate = handlers.onRotate || (() => {});
    this.ctx = canvas.getContext('2d');
    this.shell = canvas.parentElement;
    this.frame = this.shell ? this.shell.closest('.board-frame') : null;
    this.level = null;
    this.state = 0;
    this.prevMask = 0;
    this.sim = { segments: [], lit: [], hitColors: [] };
    this.active = false;
    this.hintIndex = null;
    this.hoverIndex = null;
    this.spins = new Map();
    this.litAt = new Map();
    this.sparks = [];
    this.staticCanvas = null;
    this.beamsCanvas = null;
    this.baseCanvas = null;
    this.rotCanvas = null;
    this.apparatusCanvas = null;
    this._useTargetAngles = false;
    this.cssW = 0;
    this.cssH = 0;
    this.dpr = 1;
    this.lastNow = 0;
    this.buttons = [];
    this.activePortals = new Set();
    this._tick = this._tick.bind(this);
    this._resize = this._resize.bind(this);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this._resize());
      this.resizeObserver.observe(this.shell);
    }
    window.addEventListener('resize', this._resize);
    this._raf = requestAnimationFrame(this._tick);
  }

  /* ------------------------------------------------------------------ */
  /* Level & state                                                       */
  /* ------------------------------------------------------------------ */

  setLevel(level) {
    this.level = level;
    this.state = 0;
    this.prevMask = 0;
    this.sim = { segments: [], lit: [], hitColors: [] };
    this.hintIndex = null;
    this.hoverIndex = null;
    this.spins.clear();
    this.litAt.clear();
    this.sparks = [];
    this.activePortals.clear();
    this.lastNow = 0;
    this.beamsCanvas = null;
    this.baseCanvas = null;
    this.rotCanvas = null;
    this.apparatusCanvas = null;

    const totalW = this.totalW;
    const totalH = this.totalH;
    this.shell.style.setProperty('--board-aspect', (totalW / totalH).toFixed(4));
    this.shell.style.setProperty('--board-cols', level.width);
    if (this.frame) {
      this.frame.style.setProperty('--board-aspect', (totalW / totalH).toFixed(4));
      this.frame.style.setProperty('--board-cols', level.width);
      // On phones/tablets the smallest plates fit the screen; larger ones pan.
      const mobileWidth = level.width <= 9
        ? 'calc(100vw - 32px)'
        : `max(calc(100vw - 32px), calc(${level.width} * 44px + 140px))`;
      this.frame.style.setProperty('--board-mobile-width', mobileWidth);
    }

    for (const r of level.rotatables) {
      const cell = level.grid[r.y][r.x];
      const angle = cell.initial === 1 ? -Math.PI / 4 : Math.PI / 4;
      this.spins.set(r.index, { angle, from: angle, to: angle, start: 0, duration: 0 });
    }

    // Rebuild DOM hit targets on top of the canvas.
    this.overlay.innerHTML = '';
    this.buttons = [];
    const overlay = this.overlay;
    for (const r of level.rotatables) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell-btn';
      btn.dataset.index = String(r.index);
      btn.dataset.kind = r.type;
      const [px, py] = this.cellCenter(r.x, r.y);
      btn.style.left = `${(px / totalW * 100).toFixed(3)}%`;
      btn.style.top = `${(py / totalH * 100).toFixed(3)}%`;
      btn.style.width = `${(CELL * 0.92 / totalW * 100).toFixed(3)}%`;
      btn.setAttribute('aria-label', this.describeInstrument(r, this.orientationAt(r.index, 0)));
      btn.addEventListener('click', () => this.onRotate(r.index));
      btn.addEventListener('pointerenter', () => { this.hoverIndex = r.index; });
      btn.addEventListener('pointerleave', () => { if (this.hoverIndex === r.index) this.hoverIndex = null; });
      btn.addEventListener('focus', () => { this.hoverIndex = r.index; });
      btn.addEventListener('blur', () => { if (this.hoverIndex === r.index) this.hoverIndex = null; });
      overlay.appendChild(btn);
      this.buttons[r.index] = btn;
    }

    requestAnimationFrame(() => {
      this._resize();
      this.refreshStatic();
    });
  }

  setState(mask, sim, options = {}) {
    if (!this.level) return;
    const prevLit = this.sim?.lit || [];
    const now = performance.now();
    const snap = Boolean(options.snap);

    this.spins.forEach((spin, index) => {
      const cell = this.level.rotatables[index];
      const gridCell = this.level.grid[cell.y][cell.x];
      const orient = gridCell.initial ^ ((mask >>> index) & 1);
      const target = orient === 1 ? -Math.PI / 4 : Math.PI / 4;
      if (snap || spin.angle === target) {
        spin.angle = target; spin.from = target; spin.to = target; spin.start = 0; spin.duration = 0;
      } else if (Math.abs(spin.angle - target) > 0.001 && !(spin.to === target && spin.start)) {
        spin.from = spin.angle;
        spin.to = target;
        spin.start = now;
        spin.duration = 330;
      }
      const btn = this.buttons[index];
      if (btn) btn.setAttribute('aria-label', this.describeInstrument(cell, orient));
    });

    (sim.lit || []).forEach((isLit, i) => {
      if (isLit && !prevLit[i]) {
        this.litAt.set(i, now);
        if (!snap) this.spawnTargetBurst(i, 26);
      } else if (!isLit) {
        this.litAt.delete(i);
      }
    });

    if (snap) {
      this.sparks = [];
      this.litAt.clear();
      (sim.lit || []).forEach((isLit, i) => { if (isLit) this.litAt.set(i, now); });
    }

    this.state = mask >>> 0;
    this.prevMask = mask >>> 0;
    this.sim = sim;
    this._markActivePortals(sim);
    this._buildCaches();
  }

  setHint(index) {
    this.hintIndex = index;
    this.buttons.forEach((btn, i) => {
      if (!btn) return;
      btn.classList.toggle('is-hint', i === index);
    });
  }

  setActive(flag) {
    this.active = Boolean(flag);
    if (flag) {
      this.lastNow = 0;
      requestAnimationFrame(() => { this._resize(); });
    }
  }

  refreshStatic() {
    if (!this.level) return;
    this._resize();
    this._buildStatic();
    this._buildCaches();
  }

  invalidateStatic() {
    this._buildStatic();
    this._buildCaches();
  }

  celebrate() {
    if (!this.level) return;
    this.level.targets.forEach((_, i) => this.spawnTargetBurst(i, 38));
  }

  /* ------------------------------------------------------------------ */
  /* Hit testing helpers                                                 */
  /* ------------------------------------------------------------------ */

  get totalW() { return this.level ? this.level.width * CELL + PAD * 2 : 1; }
  get totalH() { return this.level ? this.level.height * CELL + PAD * 2 : 1; }

  cellCenter(x, y) {
    return [PAD + (x + 0.5) * CELL, PAD + (y + 0.5) * CELL];
  }

  orientationAt(index, state) {
    const r = this.level.rotatables[index];
    const cell = this.level.grid[r.y][r.x];
    return cell.initial ^ ((state >>> index) & 1);
  }

  describeInstrument(r, orient) {
    const kind = r.type === 'mirror' ? 'mirror' : 'prism';
    return `Turn the ${kind} at ${cellLabel(r.x, r.y)}. It is currently ${orient === 1 ? 'a slash' : 'a backslash'}.`;
  }

  _markActivePortals(sim) {
    this.activePortals.clear();
    if (!this.level) return;
    for (let y = 0; y < this.level.height; y++) for (let x = 0; x < this.level.width; x++) {
      const c = this.level.grid[y][x];
      if (c.type !== 'portal') continue;
      const [px, py] = this.cellCenter(x, y);
      if (sim.segments.some((s) => Math.abs(s.x2 - px) < 0.6 && Math.abs(s.y2 - py) < 0.6)) {
        this.activePortals.add(`${x},${y}`);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Resize / static layer                                               */
  /* ------------------------------------------------------------------ */

  _resize() {
    if (!this.canvas) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (w === this.cssW && h === this.cssH && this.canvas.width) return;
    this.cssW = w;
    this.cssH = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this._buildStatic();
    this._buildCaches();
  }

  _buildStatic() {
    if (!this.level || !this.cssW || !this.cssH) return;
    const pw = this.canvas.width;
    const ph = this.canvas.height;
    const off = document.createElement('canvas');
    off.width = pw; off.height = ph;
    const c = off.getContext('2d');
    if (!c) return;
    c.setTransform(pw / this.totalW, 0, 0, ph / this.totalH, 0, 0);
    this._drawStaticLayer(c);
    this.staticCanvas = off;
  }

  /**
   * Pre-render everything that does not move every frame:
   *   beamsCanvas      – luminous halo/mid/core of every ray (at 55% resolution)
   *   baseCanvas       – fixed instruments, seals, wells and starlight feeds
   *   rotCanvas        – rotatable mirrors/prisms in their target orientation
   *   apparatusCanvas  – baseCanvas + rotCanvas, used whenever nothing is spinning
   * Only pulses, lit-seal halos, well vortices, particles and hints are redrawn live.
   */
  _buildCaches() {
    if (!this.level || !this.cssW || !this.cssH || !this.canvas.width || !this.sim) return;
    const pw = this.canvas.width;
    const ph = this.canvas.height;
    const W = this.totalW;
    const H = this.totalH;
    const make = () => {
      const cv = document.createElement('canvas');
      cv.width = pw; cv.height = ph;
      return cv;
    };

    // Beams: slightly reduced resolution keeps the cache build quick and the glow soft.
    const bw = Math.max(2, Math.round(pw * 0.58));
    const bh = Math.max(2, Math.round(ph * 0.58));
    const beamCv = document.createElement('canvas');
    beamCv.width = bw; beamCv.height = bh;
    const beamCtx = beamCv.getContext('2d');
    if (beamCtx) {
      beamCtx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
      this._drawBeamsStatic(beamCtx, 0);
      this.beamsCanvas = beamCv;
    }

    const baseCv = make();
    const rotCv = make();
    const bctx = baseCv.getContext('2d');
    const rctx = rotCv.getContext('2d');
    if (!bctx || !rctx) return;
    bctx.setTransform(pw / W, 0, 0, ph / H, 0, 0);
    rctx.setTransform(pw / W, 0, 0, ph / H, 0, 0);

    const cacheNow = performance.now() + 6000; // makes every lit seal fully risen in the cache
    bctx.save();
    this._drawElements(bctx, cacheNow, 0, { filter: 'base', cached: true });
    this._drawSources(bctx, 0, 0);
    bctx.restore();

    rctx.save();
    this._useTargetAngles = true;
    this._drawElements(rctx, cacheNow, 0, { filter: 'rot', cached: true });
    this._useTargetAngles = false;
    rctx.restore();

    this.baseCanvas = baseCv;
    this.rotCanvas = rotCv;
    const appCv = make();
    const appCtx = appCv.getContext('2d');
    if (appCtx) {
      appCtx.drawImage(baseCv, 0, 0);
      appCtx.drawImage(rotCv, 0, 0);
      this.apparatusCanvas = appCv;
    }
  }

  _drawStaticLayer(c) {
    const lvl = this.level;
    const W = this.totalW;
    const H = this.totalH;
    const mx = W / 2;
    const my = H / 2;

    // Faint astrolabe dial behind the apparatus.
    c.save();
    const dialR = Math.min(W, H) * 0.475;
    c.strokeStyle = GOLD.mid;
    c.lineWidth = 1;
    c.globalAlpha = 0.095;
    c.beginPath(); c.arc(mx, my, dialR, 0, TAU); c.stroke();
    c.globalAlpha = 0.055;
    c.beginPath(); c.arc(mx, my, dialR - 14, 0, TAU); c.stroke();
    c.setLineDash([3, 11]);
    c.beginPath(); c.arc(mx, my, dialR - 30, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 0.05;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const r1 = dialR - (i % 6 === 0 ? 20 : 10);
      c.beginPath();
      c.moveTo(mx + Math.cos(a) * r1, my + Math.sin(a) * r1);
      c.lineTo(mx + Math.cos(a) * dialR, my + Math.sin(a) * dialR);
      c.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + Math.PI / 12;
      c.globalAlpha = 0.035;
      c.beginPath();
      c.moveTo(mx + Math.cos(a) * dialR * 0.48, my + Math.sin(a) * dialR * 0.48);
      c.lineTo(mx + Math.cos(a) * dialR, my + Math.sin(a) * dialR);
      c.stroke();
    }
    c.restore();

    // Portal pair links.
    const pairs = new Map();
    for (let y = 0; y < lvl.height; y++) for (let x = 0; x < lvl.width; x++) {
      const cell = lvl.grid[y][x];
      if (cell.type !== 'portal') continue;
      if (!pairs.has(cell.pairKey)) pairs.set(cell.pairKey, []);
      pairs.get(cell.pairKey).push(cell);
    }
    for (const [key, list] of pairs) {
      const [a, b] = list;
      const [x1, y1] = this.cellCenter(a.x, a.y);
      const [x2, y2] = this.cellCenter(b.x, b.y);
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const bend = Math.min(70, len * 0.16);
      const cxp = (x1 + x2) / 2 - (dy / len) * bend;
      const cyp = (y1 + y2) / 2 + (dx / len) * bend;
      const col = PORTAL_COLORS[key] || PORTAL_COLORS.o;
      c.save();
      c.strokeStyle = col.hex;
      c.globalAlpha = 0.16;
      c.lineWidth = 1.6;
      c.setLineDash([2, 9]);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x1, y1);
      c.quadraticCurveTo(cxp, cyp, x2, y2);
      c.stroke();
      c.restore();
    }

    // Inverse little star atlas dots at every cell centre.
    c.save();
    for (let y = 0; y < lvl.height; y++) for (let x = 0; x < lvl.width; x++) {
      const cell = lvl.grid[y][x];
      const [cx, cy] = this.cellCenter(x, y);
      if (cell.type === 'empty') {
        c.fillStyle = GOLD.light;
        c.globalAlpha = 0.26;
        c.beginPath(); c.arc(cx, cy, 1.8, 0, TAU); c.fill();
      }
      // corner pin
      c.fillStyle = GOLD.mid;
      c.globalAlpha = 0.16;
      c.beginPath(); c.arc(cx - CELL / 2, cy - CELL / 2, 1.1, 0, TAU); c.fill();
    }
    c.restore();

    // Row and column cartouche labels (skip lanes blocked by a source).
    c.save();
    c.font = FONT_LABEL;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(226, 194, 138, 0.68)';
    const leftSources = new Set(lvl.sources.filter((s) => s.x === -1).map((s) => s.y));
    const rightSources = new Set(lvl.sources.filter((s) => s.x === lvl.width).map((s) => s.y));
    const topSources = new Set(lvl.sources.filter((s) => s.y === -1).map((s) => s.x));
    const bottomSources = new Set(lvl.sources.filter((s) => s.y === lvl.height).map((s) => s.x));
    for (let x = 0; x < lvl.width; x++) {
      if (topSources.has(x)) continue;
      c.fillText(String.fromCharCode(65 + x), PAD + (x + 0.5) * CELL, PAD * 0.27);
    }
    for (let y = 0; y < lvl.height; y++) {
      if (leftSources.has(y)) continue;
      c.fillText(String(y + 1).padStart(2, '0'), PAD * 0.27, PAD + (y + 0.5) * CELL);
    }
    // A second, quieter column of row numbers on the right and letters at the bottom
    // gives the plate the feel of an engraved instrument chart.
    c.fillStyle = 'rgba(216, 184, 126, 0.28)';
    c.font = '500 16px Jost, "Helvetica Neue", Arial, sans-serif';
    for (let y = 0; y < lvl.height; y++) {
      if (rightSources.has(y)) continue;
      c.fillText(String(y + 1).padStart(2, '0'), W - PAD * 0.27, PAD + (y + 0.5) * CELL);
    }
    for (let x = 0; x < lvl.width; x++) {
      if (bottomSources.has(x)) continue;
      c.fillText(String.fromCharCode(65 + x), PAD + (x + 0.5) * CELL, H - PAD * 0.27);
    }
    c.restore();

    // Tiny corner ornaments.
    c.save();
    c.strokeStyle = GOLD.mid;
    c.globalAlpha = 0.25;
    c.lineWidth = 1.2;
    const inset = 22;
    const arm = 18;
    for (const [ox, oy, sx, sy] of [[inset, inset, 1, 1], [W - inset, inset, -1, 1], [inset, H - inset, 1, -1], [W - inset, H - inset, -1, -1]]) {
      c.beginPath();
      c.moveTo(ox + sx * arm, oy); c.lineTo(ox, oy); c.lineTo(ox, oy + sy * arm);
      c.stroke();
      c.beginPath(); c.arc(ox + sx * 6, oy + sy * 6, 1.6, 0, TAU); c.fillStyle = GOLD.light; c.fill();
    }
    c.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Loop                                                                */
  /* ------------------------------------------------------------------ */

  _tick(now) {
    this._raf = requestAnimationFrame(this._tick);
    if (!this.active || !this.level || !this.ctx || !this.staticCanvas) return;
    const dt = this.lastNow ? Math.min(48, now - this.lastNow) : 16;
    this.lastNow = now;
    this._draw(now, dt);
  }

  _draw(now, dt) {
    const { ctx, canvas, level } = this;
    const pw = canvas.width;
    const ph = canvas.height;
    if (!pw || !ph) return;
    const W = this.totalW;
    const H = this.totalH;
    const sx = pw / W;
    const sy = ph / H;
    const t = now / 1000;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    if (this.staticCanvas) ctx.drawImage(this.staticCanvas, 0, 0);

    ctx.setTransform(sx, 0, 0, sy, 0, 0);

    this._updateSpins(now);
    this._updateSparks(dt);

    // Cached luminous beam body (drawn as a single image) plus live travelling motes.
    if (this.beamsCanvas) ctx.drawImage(this.beamsCanvas, 0, 0, W, H);
    this._drawBeamPulses(ctx, t);

    // Cached instruments; only while a brass instrument is mid-turn do we
    // redraw the rotatables individually so the rotation stays fluid.
    let spinning = false;
    this.spins.forEach((spin) => { if (spin.duration && spin.start) spinning = true; });
    if (spinning && this.baseCanvas) {
      ctx.drawImage(this.baseCanvas, 0, 0, W, H);
      ctx.save();
      this._drawElements(ctx, now, t, { filter: 'rot' });
      ctx.restore();
    } else if (this.apparatusCanvas) {
      ctx.drawImage(this.apparatusCanvas, 0, 0, W, H);
    }

    this._drawDynamicOverlays(ctx, now, t);
    this._drawSparks(ctx);
    this._drawHint(ctx, now, t);
  }

  _updateSpins(now) {
    this.spins.forEach((spin) => {
      if (!spin.duration || !spin.start) return;
      const p = clamp((now - spin.start) / spin.duration, 0, 1);
      spin.angle = lerp(spin.from, spin.to, easeOutBack(p));
      if (p >= 1) { spin.angle = spin.to; spin.duration = 0; spin.start = 0; }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Rays                                                                */
  /* ------------------------------------------------------------------ */

  _drawBeamsStatic(ctx, t = 0) {
    const segs = this.sim.segments || [];
    if (!segs.length) return;

    // Engine segments are in cell units; the plate adds PAD and multiplies by CELL.
    const toX = (v) => PAD + v * CELL;
    const toY = (v) => PAD + v * CELL;
    const groups = new Map();
    for (const s of segs) {
      if (!groups.has(s.color)) groups.set(s.color, new Path2D());
      const p = groups.get(s.color);
      p.moveTo(toX(s.x1), toY(s.y1));
      p.lineTo(toX(s.x2), toY(s.y2));
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const [color, path] of groups) {
      const info = COLOR_INFO[color] || COLOR_INFO.white;
      // Wide atmospheric halo
      ctx.save();
      ctx.globalAlpha = 0.092;
      ctx.strokeStyle = info.glow;
      ctx.lineWidth = 32;
      ctx.shadowColor = info.glow;
      ctx.shadowBlur = 36;
      ctx.stroke(path);
      ctx.restore();

      // Mid bloom
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = info.hex;
      ctx.lineWidth = 11;
      ctx.shadowColor = info.glow;
      ctx.shadowBlur = 18;
      ctx.stroke(path);
      ctx.restore();

      // Bright core
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.strokeStyle = CORE_COLORS[color] || '#fff8e8';
      ctx.lineWidth = 3.3;
      ctx.shadowColor = info.glow;
      ctx.shadowBlur = 8;
      ctx.stroke(path);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawBeamPulses(ctx, t) {
    const segs = this.sim.segments || [];
    if (!segs.length) return;
    const toX = (v) => PAD + v * CELL;
    const toY = (v) => PAD + v * CELL;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const x1 = toX(s.x1), y1 = toY(s.y1), x2 = toX(s.x2), y2 = toY(s.y2);
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 8) continue;
      const count = clamp(Math.round(len / 240), 1, 3);
      ctx.fillStyle = CORE_COLORS[s.color] || '#fff8e8';
      for (let k = 0; k < count; k++) {
        const phase = (t * 0.27 + i * 0.173 + k / count) % 1;
        const p = phase * phase * (3 - 2 * phase);
        const x = x1 + dx * p;
        const y = y1 + dy * p;
        const alpha = Math.sin(Math.PI * phase) * 0.9;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, 3.3, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.22;
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Lightweight live overlays: lit-seal halos, well vortices, faint source breath. */
  _drawDynamicOverlays(ctx, now, t) {
    const { level } = this;
    if (!level) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const cell = level.grid[y][x];
        if (cell.type === 'target') {
          if (!this.sim.lit?.[cell.targetIndex]) continue;
          const target = level.targets[cell.targetIndex];
          const col = TARGET_COLORS[target.color] || TARGET_COLORS.white;
          const [cx, cy] = this.cellCenter(x, y);
          const litAt = this.litAt.get(cell.targetIndex) || now;
          const rise = easeOutCubic(clamp((now - litAt) / 550, 0, 1));
          const pulse = 0.5 + 0.5 * Math.sin(t * 2 + cell.x * 0.9 + cell.y * 0.5);
          const R = 36;

          const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 78 + pulse * 6);
          halo.addColorStop(0, col.glow);
          halo.addColorStop(0.36, col.glow);
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = (0.32 + 0.07 * pulse) * rise;
          ctx.fillStyle = halo;
          ctx.beginPath(); ctx.arc(cx, cy, 86, 0, TAU); ctx.fill();

          // Rotating halo arcs (soft wide pass + bright core pass, no shadow filters).
          const a0 = t * 0.9 + cell.x;
          ctx.strokeStyle = col.hex;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.2 * rise;
          ctx.lineWidth = 9;
          ctx.beginPath(); ctx.arc(cx, cy, R + 22 + pulse * 2, a0, a0 + Math.PI * 0.55); ctx.stroke();
          ctx.globalAlpha = 0.9 * rise;
          ctx.lineWidth = 2.3;
          ctx.beginPath(); ctx.arc(cx, cy, R + 22 + pulse * 2, a0, a0 + Math.PI * 0.55); ctx.stroke();

          const a1 = -t * 0.65 + cell.y;
          ctx.strokeStyle = '#fff8e8';
          ctx.globalAlpha = 0.14 * rise;
          ctx.lineWidth = 8;
          ctx.beginPath(); ctx.arc(cx, cy, R + 28 + pulse * 1.5, a1, a1 + Math.PI * 0.3); ctx.stroke();
          ctx.globalAlpha = 0.55 * rise;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(cx, cy, R + 28 + pulse * 1.5, a1, a1 + Math.PI * 0.3); ctx.stroke();

          // Breath at the heart of the seal.
          ctx.fillStyle = col.hex;
          ctx.globalAlpha = 0.26 * rise + 0.12 * pulse * rise;
          ctx.beginPath(); ctx.arc(cx, cy, 21 + pulse * 4, 0, TAU); ctx.fill();
        } else if (cell.type === 'portal') {
          const col = PORTAL_COLORS[cell.pairKey] || PORTAL_COLORS.o;
          const active = this.activePortals.has(`${x},${y}`);
          const dirSign = cell.pairKey === 'q' ? -1 : 1;
          const [cx, cy] = this.cellCenter(x, y);
          ctx.strokeStyle = active ? '#ffffff' : col.hex;
          ctx.lineCap = 'round';
          for (let k = 0; k < 3; k++) {
            const rot = t * (active ? 1.9 : 0.85) * dirSign + k * (TAU / 3) + cell.x;
            ctx.globalAlpha = (active ? 0.9 : 0.55) - k * 0.12;
            ctx.lineWidth = active ? 2.8 : 2.2;
            ctx.beginPath();
            for (let i = 0; i <= 28; i++) {
              const u = i / 28;
              const a = rot + u * 2.6;
              const rr = 2 + u * (active ? 23 : 19);
              const px = cx + Math.cos(a) * rr;
              const py = cy + Math.sin(a) * rr;
              if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = active ? 0.95 : 0.75;
          ctx.beginPath(); ctx.arc(cx, cy, active ? 4.2 : 3, 0, TAU); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Elements                                                            */
  /* ------------------------------------------------------------------ */

  _drawElements(ctx, now, t, options = {}) {
    const { level } = this;
    const filter = options.filter || 'all';
    const cached = Boolean(options.cached);
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const cell = level.grid[y][x];
        if (cell.type === 'empty' || cell.type === 'source') continue;
        if (filter === 'base' && cell.rotatable) continue;
        if (filter === 'rot' && !cell.rotatable) continue;
        const [cx, cy] = this.cellCenter(x, y);
        switch (cell.type) {
          case 'pillar': this._drawPillar(ctx, cx, cy, x, y, t); break;
          case 'filter': this._drawFilter(ctx, cx, cy, cell.color, t, x, y); break;
          case 'mirror': this._drawMirror(ctx, cx, cy, cell, now, t); break;
          case 'splitter': this._drawSplitter(ctx, cx, cy, cell, now, t); break;
          case 'target': this._drawTarget(ctx, cx, cy, cell, now, t, cached); break;
          case 'portal': this._drawPortal(ctx, cx, cy, cell, t, cached); break;
          default: break;
        }
      }
    }
  }

  _cellOrient(cell) {
    if (!cell.rotatable) return cell.orient;
    if (this._useTargetAngles) {
      const orient = cell.initial ^ ((this.state >>> cell.rotIndex) & 1);
      return orient === 1 ? -Math.PI / 4 : Math.PI / 4;
    }
    const spin = this.spins.get(cell.rotIndex);
    return spin ? spin.angle : (cell.initial === 1 ? -Math.PI / 4 : Math.PI / 4);
  }

  _drawPillar(ctx, cx, cy, gx, gy, t) {
    const R = 33;
    ctx.save();
    // soft shadow
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    const g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    g.addColorStop(0, '#1b2947');
    g.addColorStop(0.45, '#0b1428');
    g.addColorStop(1, '#040811');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * TAU;
      const px = cx + Math.cos(a) * R;
      const py = cy + Math.sin(a) * R;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(224,186,120,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * TAU;
      ctx.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
      ctx.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
    }
    ctx.stroke();
    // eclipse glyph
    ctx.fillStyle = '#050a15';
    ctx.beginPath(); ctx.arc(cx, cy, 11, 0, TAU); ctx.fill();
    ctx.strokeStyle = GOLD.mid;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.7 + 0.1 * Math.sin(t * 1.2 + gx + gy);
    ctx.beginPath(); ctx.arc(cx, cy, 11, -Math.PI * 0.95, -Math.PI * 0.25); ctx.stroke();
    ctx.restore();
  }

  _drawMirror(ctx, cx, cy, cell, now, t) {
    const rot = Boolean(cell.rotatable);
    const R = rot ? 31 : 26;
    const angle = this._cellOrient(cell);

    // base glass disc
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 15;
    ctx.shadowOffsetY = 4;
    const base = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, 2, cx, cy, R);
    base.addColorStop(0, rot ? '#1a2b4b' : '#111d35');
    base.addColorStop(0.72, '#0a1428');
    base.addColorStop(1, '#040912');
    ctx.fillStyle = base;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    ctx.restore();

    // ring / rim
    ctx.save();
    if (rot) {
      const ring = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      ring.addColorStop(0, '#fff1cb');
      ring.addColorStop(0.28, '#d8aa61');
      ring.addColorStop(0.55, '#8a6330');
      ring.addColorStop(0.8, '#e3bd7d');
      ring.addColorStop(1, '#f9e2b3');
      ctx.strokeStyle = ring;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(cx, cy, R + 0.5, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,205,0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R + 4.2, 0, TAU); ctx.stroke();
      // brass teeth
      ctx.strokeStyle = 'rgba(240,208,152,0.78)';
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.PI / 12;
        const r1 = R + 4.5, r2 = R + (i % 3 === 0 ? 10.5 : 8);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(148, 176, 204, 0.36)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    }
    ctx.restore();

    // mirror line
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const half = R * 0.72;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#040913';
    ctx.lineWidth = rot ? 8 : 6.5;
    ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
    const lineGrad = ctx.createLinearGradient(-half, 0, half, 0);
    if (rot) {
      lineGrad.addColorStop(0, '#9bb4d6');
      lineGrad.addColorStop(0.32, '#fff8e8');
      lineGrad.addColorStop(0.62, '#ffe6b7');
      lineGrad.addColorStop(1, '#c79856');
    } else {
      lineGrad.addColorStop(0, 'rgba(142,166,194,0.55)');
      lineGrad.addColorStop(0.5, 'rgba(236,243,255,0.92)');
      lineGrad.addColorStop(1, 'rgba(142,166,194,0.5)');
    }
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = rot ? 4 : 3.2;
    ctx.shadowColor = rot ? 'rgba(255,225,170,0.7)' : 'rgba(190,215,255,0.3)';
    ctx.shadowBlur = rot ? 10 : 5;
    ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
    ctx.restore();

    // pivot jewel
    ctx.save();
    ctx.fillStyle = rot ? '#f7e3b8' : 'rgba(190,210,235,0.65)';
    ctx.shadowColor = rot ? '#ffd995' : '#a8c6e8';
    ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(cx, cy, rot ? 3 : 2.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  _drawSplitter(ctx, cx, cy, cell, now, t) {
    const rot = Boolean(cell.rotatable);
    const R = rot ? 29 : 25;
    const angle = this._cellOrient(cell);
    const spin = rot ? this.spins.get(cell.rotIndex) : null;
    const pulse = spin && spin.duration ? 1 + 0.08 * Math.sin(Math.PI * clamp((now - spin.start) / spin.duration, 0, 1)) : 1;

    // brass orbit ring for rotatable prisms
    if (rot) {
      ctx.save();
      ctx.strokeStyle = 'rgba(6,10,20,0.75)';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(cx, cy, 38, 0, TAU); ctx.stroke();
      const ring = ctx.createLinearGradient(cx - 38, cy - 38, cx + 38, cy + 38);
      ring.addColorStop(0, '#fff1cb'); ring.addColorStop(0.3, '#d8aa61'); ring.addColorStop(0.55, '#886230'); ring.addColorStop(0.8, '#e3bd7d'); ring.addColorStop(1, '#f9e2b3');
      ctx.strokeStyle = ring;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, cy, 38, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,208,152,0.8)';
      ctx.lineWidth = 1.7;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42);
        ctx.lineTo(cx + Math.cos(a) * 47, cy + Math.sin(a) * 47);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // crystal body
    ctx.save();
    ctx.shadowColor = rot ? 'rgba(78,206,244,0.55)' : 'rgba(60,150,200,0.3)';
    ctx.shadowBlur = 18;
    const body = ctx.createLinearGradient(-R, -R, R, R);
    body.addColorStop(0, 'rgba(196,246,255,0.95)');
    body.addColorStop(0.36, 'rgba(76,160,194,0.92)');
    body.addColorStop(1, 'rgba(15,42,68,0.96)');
    ctx.fillStyle = body;
    diamondPath(ctx, 0, 0, R * 0.92, R);
    ctx.fill();
    ctx.restore();

    // dark separation and facets
    ctx.strokeStyle = '#040b14';
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'round';
    diamondPath(ctx, 0, 0, R * 0.92, R);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(196,244,255,0.82)';
    ctx.lineWidth = 1.6;
    diamondPath(ctx, 0, 0, R * 0.92, R);
    ctx.stroke();

    ctx.save();
    ctx.globalAlpha = 0.36;
    ctx.strokeStyle = '#e4fbff';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -R); ctx.lineTo(0, R);
    ctx.moveTo(-R * 0.92, 0); ctx.lineTo(R * 0.92, 0);
    ctx.stroke();
    ctx.restore();

    // semi-reflecting diagonal plane
    ctx.save();
    ctx.rotate(angle);
    const half = R * 0.64;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#04101c';
    ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
    const lineGrad = ctx.createLinearGradient(-half, 0, half, 0);
    lineGrad.addColorStop(0, '#c9f4ff');
    lineGrad.addColorStop(0.5, '#fff8e8');
    lineGrad.addColorStop(1, '#ffd591');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 3;
    ctx.shadowColor = '#bdefff';
    ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
    ctx.restore();

    // bright centre spark
    ctx.save();
    ctx.fillStyle = '#fffbe9';
    ctx.shadowColor = '#8cecff';
    ctx.shadowBlur = 14;
    ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t * 2.4 + cell.x);
    ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, TAU); ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  _drawFilter(ctx, cx, cy, color, t, gx, gy) {
    const palettes = {
      amber: ['#fff1c4', '#ffc56b', '#d97922', '#5f2a08'],
      cyan: ['#e1fbff', '#7fe9ff', '#1b9bc6', '#08364d'],
      violet: ['#f6e4ff', '#dc9cff', '#9b4be0', '#3a1a62'],
    };
    const p = palettes[color] || palettes.amber;
    const W = 25, H = 32;
    const bob = Math.sin(t * 1.3 + gx * 0.7 + gy * 0.4) * 1.2;

    ctx.save();
    ctx.translate(cx, cy + bob);
    // outer glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = p[2];
    ctx.shadowBlur = 24;
    ctx.globalAlpha = 0.45 + 0.08 * Math.sin(t * 1.8 + gy);
    ctx.fillStyle = p[2];
    ctx.beginPath();
    ctx.moveTo(0, -H); ctx.lineTo(W - 4, -H * 0.42); ctx.lineTo(W, H * 0.26); ctx.lineTo(W * 0.45, H); ctx.lineTo(-W * 0.45, H); ctx.lineTo(-W, H * 0.26); ctx.lineTo(-(W - 4), -H * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const gem = () => {
      ctx.beginPath();
      ctx.moveTo(0, -H); ctx.lineTo(W - 4, -H * 0.42); ctx.lineTo(W, H * 0.26); ctx.lineTo(W * 0.45, H); ctx.lineTo(-W * 0.45, H); ctx.lineTo(-W, H * 0.26); ctx.lineTo(-(W - 4), -H * 0.42);
      ctx.closePath();
    };
    const g = ctx.createLinearGradient(-W, -H, W, H);
    g.addColorStop(0, p[0]); g.addColorStop(0.38, p[1]); g.addColorStop(0.76, p[2]); g.addColorStop(1, p[3]);
    ctx.fillStyle = g;
    gem(); ctx.fill();

    ctx.strokeStyle = 'rgba(4,9,18,0.85)';
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    gem(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.2;
    gem(); ctx.stroke();

    // facets
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = p[0];
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -H); ctx.lineTo(-W * 0.28, -H * 0.2); ctx.lineTo(0, H); ctx.lineTo(W * 0.3, -H * 0.18); ctx.closePath();
    ctx.moveTo(-W * 0.28, -H * 0.2); ctx.lineTo(-W, H * 0.26);
    ctx.moveTo(W * 0.3, -H * 0.18); ctx.lineTo(W, H * 0.26);
    ctx.moveTo(-W * 0.28, -H * 0.2); ctx.lineTo(W * 0.3, -H * 0.18);
    ctx.stroke();
    ctx.restore();

    // highlight
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(-W * 0.3, -H * 0.46, 3.2, 7.5, -0.5, 0, TAU); ctx.fill();
    ctx.restore();

    // brass setting: two small claws
    ctx.strokeStyle = '#d8aa61';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, W + 5.5, Math.PI * 0.72, Math.PI * 1.28); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, W + 5.5, -Math.PI * 0.28, Math.PI * 0.28); ctx.stroke();

    ctx.restore();
  }

  _drawTarget(ctx, cx, cy, cell, now, t, cached = false) {
    const target = this.level.targets[cell.targetIndex];
    const col = TARGET_COLORS[target.color] || TARGET_COLORS.white;
    const lit = Boolean(this.sim.lit?.[cell.targetIndex]);
    const litAt = this.litAt.get(cell.targetIndex) || now;
    const rise = lit ? easeOutCubic(clamp((now - litAt) / 550, 0, 1)) : 0;
    const R = 36;
    const pulse = cached ? 0 : 0.5 + 0.5 * Math.sin(t * 2 + cell.x * 0.9 + cell.y * 0.5);

    ctx.save();
    // Ambient bloom behind the seal when it is awake.
    if (lit && !cached) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 76 + pulse * 6);
      halo.addColorStop(0, col.glow);
      halo.addColorStop(0.38, col.glow);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = (0.3 + 0.06 * pulse) * rise;
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(cx, cy, 84, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // base disc
    ctx.save();
    ctx.shadowColor = lit ? col.glow : 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = lit ? 24 : 14;
    ctx.shadowOffsetY = lit ? 0 : 4;
    const base = ctx.createRadialGradient(cx - 9, cy - 11, 2, cx, cy, R);
    if (lit) {
      base.addColorStop(0, '#ffffff');
      base.addColorStop(0.3, col.hex);
      base.addColorStop(0.72, col.glow);
      base.addColorStop(1, '#0b1730');
    } else {
      base.addColorStop(0, '#15233f');
      base.addColorStop(0.72, '#091325');
      base.addColorStop(1, '#040912');
    }
    ctx.fillStyle = base;
    ctx.beginPath(); ctx.arc(cx, cy, R * (lit ? 0.94 + 0.06 * rise : 1), 0, TAU); ctx.fill();
    ctx.restore();

    // rings
    ctx.save();
    const ringGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    if (lit) {
      ringGrad.addColorStop(0, '#ffffff'); ringGrad.addColorStop(0.4, col.hex); ringGrad.addColorStop(0.75, col.glow); ringGrad.addColorStop(1, '#fff2cc');
    } else {
      ringGrad.addColorStop(0, 'rgba(226,190,128,0.55)'); ringGrad.addColorStop(0.5, 'rgba(111,84,48,0.55)'); ringGrad.addColorStop(1, 'rgba(226,190,128,0.42)');
    }
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = lit ? 4.2 : 2.6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = lit ? col.hex : 'rgba(218,184,125,0.38)';
    ctx.globalAlpha = lit ? 0.9 : 0.7;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, R + 6.5, 0, TAU); ctx.stroke();
    // engraved ticks
    ctx.globalAlpha = lit ? 0.9 : 0.42;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const r1 = R + 9.5, r2 = R + (i % 6 === 0 ? 15 : 12.2);
      ctx.strokeStyle = lit ? col.hex : 'rgba(225,193,136,0.8)';
      ctx.lineWidth = i % 6 === 0 ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // inner seal star
    ctx.save();
    const starR = 17 + (lit && !cached ? 1.6 * pulse : 0);
    ctx.fillStyle = lit ? '#fffdf4' : col.hex;
    ctx.globalAlpha = lit ? 1 : 0.78;
    ctx.shadowColor = col.glow;
    ctx.shadowBlur = lit ? 20 : 9;
    starPath(ctx, cx, cy, 8, starR * (lit ? 1.08 : 0.92), starR * 0.36, -Math.PI / 2);
    ctx.fill();
    ctx.globalAlpha = lit ? 0.95 : 0.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx, cy, lit ? 4.4 : 3.2, 0, TAU); ctx.fill();
    ctx.restore();

    // rotating halo arcs when lit (drawn live by _drawDynamicOverlays in cached mode)
    if (lit && !cached) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = col.hex;
      ctx.shadowColor = col.glow;
      ctx.shadowBlur = 13;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.85 * rise;
      const a0 = t * 0.9 + cell.x;
      ctx.beginPath(); ctx.arc(cx, cy, R + 22 + pulse * 2, a0, a0 + Math.PI * 0.55); ctx.stroke();
      ctx.globalAlpha = 0.55 * rise;
      const a1 = -t * 0.65 + cell.y;
      ctx.beginPath(); ctx.arc(cx, cy, R + 28 + pulse * 1.5, a1, a1 + Math.PI * 0.3); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawPortal(ctx, cx, cy, cell, t, cached = false) {
    const col = PORTAL_COLORS[cell.pairKey] || PORTAL_COLORS.o;
    const active = this.activePortals.has(`${cell.x},${cell.y}`);
    const dirSign = cell.pairKey === 'q' ? -1 : 1;

    ctx.save();
    ctx.shadowColor = active ? col.glow : 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = active ? 24 : 14;
    ctx.shadowOffsetY = active ? 0 : 4;
    const base = ctx.createRadialGradient(cx - 8, cy - 9, 2, cx, cy, 34);
    base.addColorStop(0, active ? '#e9fffb' : '#1a2a47');
    base.addColorStop(0.28, active ? col.hex : '#12233d');
    base.addColorStop(0.72, active ? col.glow : '#091527');
    base.addColorStop(1, '#030810');
    ctx.fillStyle = base;
    ctx.beginPath(); ctx.arc(cx, cy, 33, 0, TAU); ctx.fill();
    ctx.restore();

    ctx.save();
    const ring = ctx.createLinearGradient(cx - 34, cy - 34, cx + 34, cy + 34);
    ring.addColorStop(0, '#fff1cb'); ring.addColorStop(0.3, '#d8aa61'); ring.addColorStop(0.55, '#886230'); ring.addColorStop(0.8, '#e3bd7d'); ring.addColorStop(1, '#f9e2b3');
    ctx.strokeStyle = ring;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, 34, 0, TAU); ctx.stroke();
    ctx.strokeStyle = col.hex;
    ctx.globalAlpha = active ? 0.9 : 0.55;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, 39, 0, TAU); ctx.stroke();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 41, cy + Math.sin(a) * 41);
      ctx.lineTo(cx + Math.cos(a) * 46, cy + Math.sin(a) * 46);
      ctx.stroke();
    }
    ctx.restore();

    // Swirling vortex: baked at t=0 for the cache, drawn live in _drawDynamicOverlays otherwise.
    if (cached) {
      ctx.save();
      ctx.fillStyle = active ? '#ffffff' : col.hex;
      ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.arc(cx, cy, 3, 0, TAU); ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = active ? '#ffffff' : col.hex;
      ctx.shadowColor = col.glow;
      ctx.shadowBlur = active ? 16 : 9;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const rot = t * (active ? 1.9 : 0.85) * dirSign + k * (TAU / 3) + cell.x;
        ctx.globalAlpha = (active ? 0.9 : 0.5) - k * 0.12;
        ctx.lineWidth = active ? 2.6 : 2;
        ctx.beginPath();
        for (let i = 0; i <= 28; i++) {
          const u = i / 28;
          const a = rot + u * 2.6;
          const r = 2 + u * (active ? 23 : 19);
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx, cy, active ? 4.2 : 3, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // pair sigil below the ring: one diamond for o, two for q
    ctx.save();
    ctx.fillStyle = col.hex;
    ctx.globalAlpha = 0.9;
    diamondPath(ctx, cx, cy + 51, 4, 5.5); ctx.fill();
    if (cell.pairKey === 'q') { diamondPath(ctx, cx, cy + 51 + 10, 3, 4); ctx.globalAlpha = 0.65; ctx.fill(); }
    ctx.restore();
  }

  _drawSources(ctx, now, t) {
    if (!this.level) return;
    for (const s of this.level.sources) {
      const cx = PAD + (s.x + 0.5) * CELL;
      const cy = PAD + (s.y + 0.5) * CELL;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + s.index * 1.7);
      ctx.save();
      // warm atmospheric halo
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 62);
      halo.addColorStop(0, 'rgba(255,231,173,0.55)');
      halo.addColorStop(0.35, 'rgba(255,200,112,0.24)');
      halo.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = halo;
      ctx.globalAlpha = 0.8 + 0.15 * pulse;
      ctx.beginPath(); ctx.arc(cx, cy, 62, 0, TAU); ctx.fill();
      ctx.restore();

      ctx.save();
      // armillary rings
      ctx.strokeStyle = GOLD.mid;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 27, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(cx, cy, 22, 0, TAU); ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 0.08;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 28.5, cy + Math.sin(a) * 28.5);
        ctx.lineTo(cx + Math.cos(a) * (i % 3 === 0 ? 34 : 31.5), cy + Math.sin(a) * (i % 3 === 0 ? 34 : 31.5));
        ctx.stroke();
      }
      ctx.restore();

      // star core
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#fff8e6';
      ctx.shadowColor = '#ffd27a';
      ctx.shadowBlur = 20 + pulse * 8;
      starPath(ctx, cx, cy, 8, 13.5 + pulse * 1.2, 5.2 + pulse * 0.4, -Math.PI / 2 + Math.sin(t * 0.4) * 0.1);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx, cy, 4.2, 0, TAU); ctx.fill();
      ctx.restore();

      // tiny "beacon" diamond marking the emitting aperture toward the plate
      const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][s.dir];
      ctx.save();
      ctx.fillStyle = '#ffe6ad';
      ctx.globalAlpha = 0.85;
      const bx = cx + dx * 37;
      const by = cy + dy * 37;
      starPath(ctx, bx, by, 4, 4.5, 1.8, Math.atan2(dy, dx));
      ctx.fill();
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Particles                                                           */
  /* ------------------------------------------------------------------ */

  spawnTargetBurst(targetIndex, count = 24) {
    if (!this.level) return;
    const target = this.level.targets[targetIndex];
    if (!target) return;
    const col = TARGET_COLORS[target.color] || TARGET_COLORS.white;
    // find the seal's cell
    let cx = this.totalW / 2, cy = this.totalH / 2;
    for (let y = 0; y < this.level.height; y++) for (let x = 0; x < this.level.width; x++) {
      const c = this.level.grid[y][x];
      if (c.type === 'target' && c.targetIndex === targetIndex) { [cx, cy] = this.cellCenter(x, y); }
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const speed = 35 + Math.random() * 120;
      this.sparks.push({
        x: cx + Math.cos(a) * 14,
        y: cy + Math.sin(a) * 14,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 14,
        life: 0.65 + Math.random() * 0.75,
        age: 0,
        size: 1.6 + Math.random() * 2.8,
        color: Math.random() < 0.35 ? '#fff8e6' : col.hex,
        glow: col.glow,
      });
    }
  }

  _updateSparks(dt) {
    const s = dt / 1000;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += s;
      if (p.age >= p.life) { this.sparks.splice(i, 1); continue; }
      p.x += p.vx * s;
      p.y += p.vy * s;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 26 * s;
    }
  }

  _drawSparks(ctx) {
    if (!this.sparks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) {
      const k = 1 - p.age / p.life;
      const r = p.size * (0.4 + k * 0.8);
      ctx.fillStyle = p.glow;
      ctx.globalAlpha = clamp(k * 0.24, 0, 1);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, TAU); ctx.fill();
      ctx.fillStyle = p.color;
      ctx.globalAlpha = clamp(k * 1.2, 0, 1);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  _drawHint(ctx, now, t) {
    if (this.hintIndex === null || this.hintIndex === undefined) return;
    const r = this.level.rotatables[this.hintIndex];
    if (!r) return;
    const [cx, cy] = this.cellCenter(r.x, r.y);
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
    const R = 50 + pulse * 3;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffe4a8';
    ctx.shadowColor = '#ffc968';
    ctx.shadowBlur = 18;
    ctx.globalAlpha = 0.45 + pulse * 0.35;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 9]);
    ctx.lineDashOffset = -t * 26;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < 3; i++) {
      const a = t * 1.3 + (i / 3) * TAU;
      const px = cx + Math.cos(a) * (R + 9);
      const py = cy + Math.sin(a) * (R + 9);
      ctx.fillStyle = '#fff6dc';
      starPath(ctx, px, py, 4, 4.5 + pulse * 1.2, 1.5, a);
      ctx.fill();
    }
    ctx.restore();
  }
}
