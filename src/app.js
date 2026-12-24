/**
 * LUMEN — application controller
 * Screens, campaign flow, persistence, hints, modals, sound and accessibility.
 */
import { prepareLevel, simulate, solve, cellLabel, COLOR_INFO } from './engine.js';
import { LEVELS } from './levels.js';
import { BoardRenderer } from './renderer.js';
import { constellationIcon, constellationRite } from './constellations.js';
import { createCosmos } from './cosmos.js';
import { createAudio } from './audio.js';

const SAVE_KEY = 'lumen.glass-observatory.v1';
const TOTAL = LEVELS.length;
const PREPARED = LEVELS.map(prepareLevel);
const COLOR_DESC = {
  white: 'Starlight · any direct ray',
  amber: 'Solar amber light',
  cyan: 'Lunar cyan light',
  violet: 'Nebular violet light',
};
const SEAL_STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.6 6.1 6.6.6-5 4.4 1.5 6.5L12 16.7 6.3 20.2l1.5-6.5-5-4.4 6.6-.6z"/></svg>';
const CHECK_SVG = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const LOCK_SVG = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
const SPARK_SVG = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3z"/></svg>';
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/* -------------------------------------------------------------------------- */
/* Persistence                                                                */
/* -------------------------------------------------------------------------- */

function freshSave() {
  return { version: 1, progress: {}, lastLevel: 0, muted: false };
}

function loadSave() {
  const save = freshSave();
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return save;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return save;
    save.muted = Boolean(parsed.muted);
    if (Number.isInteger(parsed.lastLevel)) save.lastLevel = Math.max(0, Math.min(TOTAL - 1, parsed.lastLevel));
    if (parsed.progress && typeof parsed.progress === 'object') {
      for (const def of LEVELS) {
        const entry = parsed.progress[def.id];
        if (!entry || entry.solved !== true) continue;
        save.progress[def.id] = {
          solved: true,
          bestMoves: Number.isFinite(entry.bestMoves) ? Math.max(0, Math.round(entry.bestMoves)) : def.par,
          bestHints: Number.isFinite(entry.bestHints) ? Math.max(0, Math.round(entry.bestHints)) : 0,
          optimal: Boolean(entry.optimal),
          clean: Boolean(entry.clean),
        };
      }
    }
  } catch (error) {
    // Storage can be unavailable in private windows; the game still plays in memory.
  }
  return save;
}

function persist() {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(app.save));
  } catch (error) { /* in-memory fallback */ }
}

/* -------------------------------------------------------------------------- */
/* Application state                                                          */
/* -------------------------------------------------------------------------- */

const app = {
  save: loadSave(),
  levelIndex: -1,
  level: null,
  mask: 0,
  sim: null,
  moves: 0,
  hintsUsed: 0,
  hintIndex: null,
  solved: false,
  winPending: false,
  winTimer: 0,
  lastSolve: null,
  activeModal: null,
  modalReturnFocus: null,
  toastTimer: 0,
  hintMessage: '',
  baseHint: '',
};

let cosmos = null;
let audio = null;
let renderer = null;
const ui = {};

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function pad2(value) {
  return String(value).padStart(2, '0');
}

function romanList(count) {
  return LEVELS.map((level) => level.numeral).slice(0, count);
}

function isSolved(index) {
  return Boolean(app.save.progress[LEVELS[index].id]?.solved);
}

function isUnlocked(index) {
  return index === 0 || isSolved(index - 1);
}

function solvedCount() {
  return LEVELS.reduce((count, _, i) => count + (isSolved(i) ? 1 : 0), 0);
}

function nextUnsolvedIndex() {
  for (let i = 0; i < TOTAL; i++) if (!isSolved(i) && isUnlocked(i)) return i;
  return -1;
}

function currentMode() {
  return document.body.dataset.screen === 'game' ? 'game' : 'hero';
}

function afterLayout(callback) {
  requestAnimationFrame(() => requestAnimationFrame(callback));
}

/** Show the "swipe to pan" cue only when the plate is wider than its viewport. */
function updateSwipeCue() {
  const viewport = ui.boardViewport;
  const cue = ui.swipeCue;
  if (!viewport || !cue) return;
  const overflows = viewport.scrollWidth > viewport.clientWidth + 4;
  cue.hidden = !overflows;
}

let swipeCueFrame = 0;
function scheduleSwipeCue() {
  if (swipeCueFrame) return;
  swipeCueFrame = requestAnimationFrame(() => {
    swipeCueFrame = 0;
    updateSwipeCue();
  });
}

/* -------------------------------------------------------------------------- */
/* Audio                                                                      */
/* -------------------------------------------------------------------------- */

function ensureAudio() {
  if (!audio) return false;
  const ok = audio.unlock();
  if (ok) audio.setMode(currentMode());
  return ok;
}

function updateSoundUI() {
  const muted = Boolean(app.save.muted);
  $$('[data-sound]').forEach((button) => {
    button.classList.toggle('is-muted', muted);
    button.setAttribute('aria-pressed', muted ? 'true' : 'false');
    button.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    button.title = muted ? 'Sound off (M)' : 'Sound on (M)';
  });
}

function toggleSound() {
  ensureAudio();
  app.save.muted = !app.save.muted;
  if (audio) audio.setMuted(app.save.muted);
  persist();
  updateSoundUI();
  if (!app.save.muted) audio?.sfx('ui');
  showToast(app.save.muted ? 'Sound is resting' : 'Sound on');
}

function sfx(name, param) {
  ensureAudio();
  audio?.sfx(name, param);
}

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */

function showToast(text, duration = 2300) {
  if (!ui.toast) return;
  window.clearTimeout(app.toastTimer);
  ui.toast.textContent = text;
  ui.toast.classList.add('is-visible');
  app.toastTimer = window.setTimeout(() => ui.toast.classList.remove('is-visible'), duration);
}

/* -------------------------------------------------------------------------- */
/* Modals                                                                     */
/* -------------------------------------------------------------------------- */

function overlayIsOpen(overlay) {
  return overlay?.classList.contains('is-open');
}

function openModal(overlay, options = {}) {
  if (!overlay) return;
  const focusTarget = options.focusEl || null;
  if (app.modalReturnFocus === null) {
    app.modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  if (app.activeModal && app.activeModal !== overlay) {
    const previous = app.activeModal;
    previous.classList.remove('is-open');
    previous.setAttribute('aria-hidden', 'true');
  }
  app.activeModal = overlay;
  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  const scroller = overlay.querySelector('.modal');
  if (scroller) scroller.scrollTop = 0;
  window.setTimeout(() => {
    if (app.activeModal !== overlay) return;
    const target = focusTarget || overlay.querySelector('[data-autofocus]') || overlay.querySelector(FOCUSABLE) || overlay.querySelector('.modal');
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
  }, 70);
}

function closeModal(overlay = app.activeModal, options = {}) {
  if (!overlay) return;
  overlay.classList.remove('is-open');
  overlay.setAttribute('aria-hidden', 'true');
  if (app.activeModal === overlay) app.activeModal = null;
  if (!app.activeModal) {
    document.body.classList.remove('modal-open');
    if (options.restoreFocus !== false) {
      if (app.modalReturnFocus && app.modalReturnFocus.isConnected) {
        app.modalReturnFocus.focus({ preventScroll: true });
      }
      app.modalReturnFocus = null;
    }
  }
}

function trapFocus(event) {
  const overlay = app.activeModal;
  if (!overlay || event.key !== 'Tab') return;
  const focusable = $$(FOCUSABLE, overlay).filter((el) => !el.disabled && el.getClientRects().length > 0);
  if (!focusable.length) { event.preventDefault(); return; }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !overlay.contains(active)) { last.focus(); event.preventDefault(); }
  } else if (active === last || !overlay.contains(active)) {
    first.focus(); event.preventDefault();
  }
}

/* -------------------------------------------------------------------------- */
/* Hero                                                                       */
/* -------------------------------------------------------------------------- */

function updateHero() {
  const count = solvedCount();
  const next = nextUnsolvedIndex();
  const allDone = count === TOTAL;
  if (!ui.heroPrimaryLabel) return;
  if (count === 0) {
    ui.heroPrimaryLabel.textContent = 'Begin the Descent';
    ui.heroPrimarySub.textContent = 'Twelve plates await';
  } else if (next >= 0) {
    ui.heroPrimaryLabel.textContent = 'Continue the Descent';
    ui.heroPrimarySub.textContent = `Plate ${LEVELS[next].numeral} · ${LEVELS[next].title}`;
  } else {
    ui.heroPrimaryLabel.textContent = 'Wander the Star Atlas';
    ui.heroPrimarySub.textContent = 'All twelve plates are restored';
  }
  ui.heroPrimary.dataset.action = allDone ? 'atlas' : 'play';
  ui.heroAtlasLabel.textContent = count > 0 ? `Star Atlas · ${count}/${TOTAL}` : 'Star Atlas';
  ui.heroAtlas.setAttribute('aria-label', allDone ? 'Open the Star Atlas. All twelve plates restored.' : 'Open the Star Atlas');
}

function buildArmillary() {
  const ticks = $('#arm-ticks');
  const numerals = $('#arm-numerals');
  if (!ticks || !numerals) return;
  const NS = 'http://www.w3.org/2000/svg';
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2 - Math.PI / 2;
    const major = i % 6 === 0;
    const r1 = 284 - (major ? 13 : 6);
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', (320 + Math.cos(angle) * r1).toFixed(2));
    line.setAttribute('y1', (320 + Math.sin(angle) * r1).toFixed(2));
    line.setAttribute('x2', (320 + Math.cos(angle) * 284).toFixed(2));
    line.setAttribute('y2', (320 + Math.sin(angle) * 284).toFixed(2));
    line.setAttribute('stroke-opacity', major ? '0.78' : '0.34');
    line.setAttribute('stroke-width', major ? '1.05' : '0.7');
    ticks.appendChild(line);
  }
  const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('x', (320 + Math.cos(angle) * 252).toFixed(2));
    text.setAttribute('y', (320 + Math.sin(angle) * 252).toFixed(2));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.setAttribute('transform', `rotate(${(i * 30).toFixed(1)} ${(320 + Math.cos(angle) * 252).toFixed(2)} ${(320 + Math.sin(angle) * 252).toFixed(2)})`);
    text.textContent = romans[i];
    numerals.appendChild(text);
  }
}

/* -------------------------------------------------------------------------- */
/* Screens                                                                    */
/* -------------------------------------------------------------------------- */

function showScreen(name) {
  const target = name === 'game' ? ui.gameScreen : ui.heroScreen;
  $$('.screen').forEach((screen) => screen.classList.toggle('is-active', screen === target));
  document.body.dataset.screen = name;
  renderer?.setActive(name === 'game');
  cosmos?.setMode(name === 'game' ? 'game' : 'hero');
  if (audio) audio.setMode(name === 'game' ? 'game' : 'hero');
  window.scrollTo(0, 0);
  if (name === 'hero') {
    updateHero();
    document.title = 'LUMEN — The Glass Observatory';
  }
}

function goHero() {
  closeModal();
  if (document.body.dataset.screen === 'hero') return;
  showScreen('hero');
  sfx('ui');
}

/* -------------------------------------------------------------------------- */
/* Campaign panel                                                             */
/* -------------------------------------------------------------------------- */

function baseStageHint() {
  const level = app.level;
  if (!level) return '';
  const kinds = new Set(level.rotatables.map((r) => r.type));
  if (kinds.has('mirror') && kinds.has('splitter')) return 'Tap a brass-ringed mirror or prism to turn it.';
  if (kinds.has('splitter')) return 'Tap a brass-ringed prism to turn it.';
  return 'Tap a brass-ringed mirror to turn it.';
}

function setHintMessage(text) {
  app.hintMessage = text || '';
  if (!ui.hintMessage) return;
  ui.hintMessage.textContent = app.hintMessage;
  ui.hintMessage.classList.toggle('is-visible', Boolean(app.hintMessage));
  if (app.hintMessage) {
    requestAnimationFrame(() => ui.hintMessage.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
}

function setStageHint(text, isHint = false) {
  if (!ui.stageHint) return;
  ui.stageHint.textContent = text;
  ui.stageHint.parentElement?.classList.toggle('is-hint', isHint);
}

function updatePanel() {
  const level = app.level;
  if (!level) return;
  const def = LEVELS[app.levelIndex];
  $('#level-numeral').textContent = level.numeral;
  $('#level-difficulty').textContent = level.difficulty;
  $('#level-difficulty').dataset.difficulty = level.difficulty;
  $('#level-title').textContent = level.title;
  $('#level-constellation').textContent = level.constellation;
  $('#level-epigraph').textContent = level.epigraph;
  $('#par-value').textContent = pad2(level.par);
  $('#stage-plate-label').textContent = `Plate ${level.numeral}`;
  $('#top-progress-label').textContent = `Plate ${level.numeral} of ${romanList(TOTAL).pop()}`;
  $('#seals-heading').textContent = level.targets.length === 1 ? 'Star Seal' : 'Star Seals';

  ui.objectives.innerHTML = level.targets.map((target, i) => {
    const color = COLOR_INFO[target.color] || COLOR_INFO.white;
    return `<li class="objective${i === 0 ? ' is-lit' : ''}" data-index="${i}" style="--seal:${color.hex}">
      <span class="seal-chip" aria-hidden="true">${SEAL_STAR_SVG}</span>
      <span class="obj-text"><strong>${escapeHtml(target.name)}</strong><small>${escapeHtml(COLOR_DESC[target.color] || '')}</small></span>
      <span class="obj-state">Dark</span>
    </li>`;
  }).join('');
  ui.objectives.querySelectorAll('.objective').forEach((item) => item.classList.remove('is-lit'));

  ui.notes.innerHTML = level.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('');

  app.baseHint = baseStageHint();
  setHintMessage('');
  setStageHint(app.baseHint);
  document.title = `${level.title} — LUMEN`;
  ui.hintButton.disabled = false;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function updateStats() {
  const level = app.level;
  if (!level) return;
  const lit = app.sim?.lit || [];
  const litCount = lit.filter(Boolean).length;
  $('#move-count').textContent = pad2(app.moves);
  $('#hint-count').textContent = String(app.hintsUsed);
  $('#seal-count').textContent = `${litCount} / ${level.targets.length} awake`;
  $('#seal-count').classList.toggle('is-complete', litCount === level.targets.length);

  ui.objectives.querySelectorAll('.objective').forEach((item, index) => {
    const awake = Boolean(lit[index]);
    item.classList.toggle('is-lit', awake);
    const stateEl = item.querySelector('.obj-state');
    if (stateEl) stateEl.textContent = awake ? 'Awake' : 'Dark';
    item.querySelector('.seal-chip')?.setAttribute('aria-label', awake ? 'Awake' : 'Dark');
  });

  ui.hintButton.disabled = app.solved || app.winPending;
}

function buildProgressDots() {
  ui.progressDots.innerHTML = LEVELS.map((level, i) => `<span class="progress-dot" data-index="${i}" title="Plate ${level.numeral} — ${escapeHtml(level.title)}"></span>`).join('');
}

function updateTopUI() {
  const dots = ui.progressDots.children;
  for (let i = 0; i < dots.length; i++) {
    const dot = dots[i];
    dot.classList.toggle('is-solved', isSolved(i));
    dot.classList.toggle('is-open', isUnlocked(i));
    dot.classList.toggle('is-current', i === app.levelIndex);
  }
  if (app.levelIndex >= 0) {
    const level = LEVELS[app.levelIndex];
    const label = solvedCount() === TOTAL ? 'All plates restored' : `Plate ${level.numeral} of ${romanList(TOTAL).pop()}`;
    $('#top-progress-label').textContent = label;
  }
}

/* -------------------------------------------------------------------------- */
/* Level loading                                                              */
/* -------------------------------------------------------------------------- */

function loadLevel(index, options = {}) {
  if (!Number.isInteger(index) || index < 0 || index >= TOTAL) return;
  if (!isUnlocked(index)) {
    showToast('That plate is still sealed. Restore the previous plate first.');
    sfx('error');
    return;
  }
  window.clearTimeout(app.winTimer);
  if (app.activeModal) {
    const previous = app.activeModal;
    previous.classList.remove('is-open');
    previous.setAttribute('aria-hidden', 'true');
    app.activeModal = null;
    app.modalReturnFocus = null;
    document.body.classList.remove('modal-open');
  }
  const level = PREPARED[index];
  app.levelIndex = index;
  app.level = level;
  app.mask = 0;
  app.moves = 0;
  app.hintsUsed = 0;
  app.hintIndex = null;
  app.solved = false;
  app.winPending = false;
  app.winTimer = 0;
  app.lastSolve = null;
  app.sim = simulate(level, 0);

  renderer.setLevel(level);
  renderer.setState(0, app.sim, { snap: true });
  renderer.setHint(null);

  app.save.lastLevel = index;
  persist();

  updatePanel();
  updateStats();
  updateTopUI();
  showScreen('game');
  afterLayout(() => {
    renderer.refreshStatic();
    if (ui.boardViewport) ui.boardViewport.scrollLeft = 0;
    updateSwipeCue();
  });
  if (!options.silent) sfx('ui');
}

/* -------------------------------------------------------------------------- */
/* Gameplay                                                                   */
/* -------------------------------------------------------------------------- */

function handleRotate(index) {
  if (document.body.dataset.screen !== 'game' || app.activeModal) return;
  if (app.solved || app.winPending || !app.level) return;
  const level = app.level;
  const rotatable = level.rotatables[index];
  if (!rotatable) return;

  ensureAudio();
  const before = app.sim.lit.slice();
  app.mask ^= 1 << index;
  app.moves += 1;

  if (app.hintIndex !== null) {
    app.hintIndex = null;
    renderer.setHint(null);
    setHintMessage('');
  }

  app.sim = simulate(level, app.mask);
  renderer.setState(app.mask, app.sim);
  audio?.sfx('rotate', rotatable.type);

  // A soft chime for every seal that has just awoken.
  level.targets.forEach((target, i) => {
    if (!before[i] && app.sim.lit[i]) {
      window.setTimeout(() => audio?.sfx('target', target.color), 80 + i * 110);
    }
  });

  updateStats();
  const allAwake = app.sim.lit.every(Boolean);
  if (allAwake) {
    completeLevel();
  } else {
    const awake = app.sim.lit.filter(Boolean).length;
    const total = level.targets.length;
    let hint = app.baseHint;
    if (awake > 0) hint = `${awake} of ${total} seals awake — keep turning.`;
    setStageHint(hint);
  }
}

function recordSolve() {
  const level = app.level;
  if (!level) return;
  const previous = app.save.progress[level.id] || {};
  const optimal = app.moves <= level.par;
  const clean = app.hintsUsed === 0;
  const entry = {
    solved: true,
    bestMoves: Number.isFinite(previous.bestMoves) ? Math.min(previous.bestMoves, app.moves) : app.moves,
    bestHints: Number.isFinite(previous.bestHints) ? Math.min(previous.bestHints, app.hintsUsed) : app.hintsUsed,
    optimal: Boolean(previous.optimal || optimal),
    clean: Boolean(previous.clean || clean),
  };
  app.save.progress[level.id] = entry;
  persist();
  app.lastSolve = { moves: app.moves, hints: app.hintsUsed, optimal, clean };
}

function completeLevel() {
  const level = app.level;
  app.winPending = true;
  app.solved = true;
  recordSolve();
  updateStats();
  updateTopUI();
  updateHero();
  renderer.celebrate();
  cosmos?.burst();
  audio?.sfx('win');
  setHintMessage('');
  setStageHint('Every seal is awake. The constellation is returning…', true);

  window.clearTimeout(app.winTimer);
  app.winTimer = window.setTimeout(() => {
    if (!app.solved || app.level !== level) return;
    app.winPending = false;
    updateStats();
    showWin();
  }, 1200);
}

function showWin() {
  const level = app.level;
  const index = app.levelIndex;
  const stats = app.lastSolve || { moves: app.moves, hints: app.hintsUsed, optimal: app.moves <= level.par, clean: app.hintsUsed === 0 };
  ui.winFigure.innerHTML = constellationRite(level.constellation);
  $('#win-constellation-name').textContent = level.constellation;
  $('#win-plate-label').textContent = `Plate ${level.numeral} · ${level.title}`;
  $('#win-copy').textContent = level.completion;

  const badges = [];
  badges.push(`<span class="win-stat"><span>Turns</span><strong>${stats.moves}</strong></span>`);
  badges.push(`<span class="win-stat"><span>Optimal</span><strong>${level.par}</strong></span>`);
  badges.push(`<span class="win-stat"><span>Hints</span><strong>${stats.hints}</strong></span>`);
  let html = badges.join('');
  if (stats.optimal) html += `<span class="win-badge">${CHECK_SVG}Optimal</span>`;
  if (stats.clean) html += `<span class="win-badge clean">${SPARK_SVG}Unassisted</span>`;
  if (!stats.optimal && !stats.clean) html += `<span class="win-badge">${SPARK_SVG}Restored</span>`;
  ui.winStats.innerHTML = html;

  const nextIndex = index + 1;
  if (nextIndex < TOTAL) {
    ui.winNext.dataset.next = String(nextIndex);
    ui.winNext.innerHTML = `<span>Next Plate · ${LEVELS[nextIndex].numeral}</span><svg class="ico btn-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>`;
    ui.winNext.setAttribute('aria-label', `Continue to Plate ${nextIndex + 1}, ${LEVELS[nextIndex].title}`);
  } else {
    ui.winNext.dataset.next = '';
    ui.winNext.innerHTML = `<span>Return to the Observatory</span><svg class="ico btn-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>`;
    ui.winNext.setAttribute('aria-label', 'Return to the observatory entrance');
  }
  openModal(ui.winOverlay, { focusEl: ui.winNext });
}

function handleHint() {
  if (document.body.dataset.screen !== 'game' || app.activeModal) return;
  if (app.solved || app.winPending || !app.level) return;
  ensureAudio();
  // Every verified plate has exactly one winning orientation, stored at build
  // time. Flipping any differing instrument is therefore a shortest-path hint;
  // the BFS solver remains as a fallback for hand-edited or future plates.
  let index = null;
  if (Number.isInteger(app.level.solution)) {
    const diff = (app.level.solution ^ app.mask) >>> 0;
    if (diff !== 0) index = 31 - Math.clz32(diff & -diff);
  } else {
    const result = solve(app.level, app.mask);
    if (result.solvable && result.distance > 0) index = result.nextMove;
  }
  if (index === null) {
    showToast('No turn is needed — the sky is already answering.');
    return;
  }
  const rotatable = app.level.rotatables[index];
  if (app.hintIndex === index && app.hintMessage) {
    renderer.setHint(index);
    audio?.sfx('ui');
    return;
  }
  app.hintsUsed += 1;
  app.hintIndex = index;
  renderer.setHint(index);
  const kind = rotatable.type === 'mirror' ? 'mirror' : 'prism';
  const message = `The stars ask you to turn the ${kind} at ${cellLabel(rotatable.x, rotatable.y)}.`;
  setHintMessage(message);
  setStageHint(message, true);
  audio?.sfx('hint');
  updateStats();
  updateTopUI();
}

function handleReset() {
  if (document.body.dataset.screen !== 'game' || app.activeModal) return;
  if (!app.level) return;
  window.clearTimeout(app.winTimer);
  const wasSolved = app.solved;
  app.mask = 0;
  app.moves = 0;
  app.hintsUsed = 0;
  app.hintIndex = null;
  app.solved = false;
  app.winPending = false;
  app.winTimer = 0;
  app.sim = simulate(app.level, 0);
  renderer.setHint(null);
  renderer.setState(0, app.sim, { snap: true });
  setHintMessage('');
  setStageHint(wasSolved ? 'The plate settles back into its first arrangement. Begin again.' : app.baseHint);
  updateStats();
  updateTopUI();
  audio?.sfx('ui');
}

/* -------------------------------------------------------------------------- */
/* Star Atlas                                                                 */
/* -------------------------------------------------------------------------- */

function renderAtlas() {
  const count = solvedCount();
  $('#atlas-progress-label').textContent = `${count} of ${TOTAL} plates restored`;
  $('#atlas-progress-sub').textContent = count === 0 ? 'The dome is dark' : count < TOTAL ? 'The sky is beginning to turn' : 'The heavens are whole again';
  ui.atlasBar.setAttribute('aria-valuenow', String(count));
  ui.atlasBarFill.style.width = `${(count / TOTAL) * 100}%`;

  const currentIdx = document.body.dataset.screen === 'game' ? app.levelIndex : app.save.lastLevel;
  ui.atlasGrid.innerHTML = LEVELS.map((level, i) => {
    const unlocked = isUnlocked(i);
    const solved = isSolved(i);
    const progress = app.save.progress[level.id];
    const current = i === currentIdx && unlocked && !solved;
    const classes = ['atlas-card'];
    if (!unlocked) classes.push('is-locked');
    if (solved) classes.push('is-solved');
    if (current) classes.push('is-current');

    let statusIcon = SPARK_SVG;
    let statusText = unlocked ? 'Open' : 'Sealed';
    if (solved) { statusIcon = CHECK_SVG; statusText = 'Restored'; }
    if (!unlocked) { statusIcon = LOCK_SVG; statusText = 'Sealed'; }
    if (current) { statusText = 'Awaiting'; statusIcon = SPARK_SVG; }

    const metaRight = solved
      ? `Best ${progress?.bestMoves ?? level.par} ${progress?.bestMoves === 1 ? 'turn' : 'turns'}`
      : unlocked ? `Optimal ${level.par}` : `Optimal ${level.par}`;

    let badges = '';
    if (solved) {
      if (progress?.optimal) badges += `<span class="badge badge-optimal">${CHECK_SVG}Optimal</span>`;
      if (progress?.clean) badges += `<span class="badge badge-clean">${SPARK_SVG}Unassisted</span>`;
      if (!progress?.optimal && !progress?.clean) badges += '<span class="badge">Restored</span>';
    } else if (!unlocked) {
      badges = '<span class="badge">Restore the previous plate</span>';
    }
    const label = unlocked
      ? `Plate ${level.numeral}, ${level.title}. ${level.constellation}. ${solved ? `Restored in ${progress?.bestMoves ?? level.par} turns.` : 'Open.'}`
      : `Plate ${level.numeral}, ${level.title}. Sealed. Restore the previous plate to unlock.`;

    return `<button class="${classes.join(' ')}" type="button" data-index="${i}" ${unlocked ? '' : 'disabled aria-disabled="true"'} aria-label="${escapeHtml(label)}">
      <span class="card-top"><span class="card-numeral">Plate ${level.numeral}</span><span class="card-status">${statusIcon}${statusText}</span></span>
      <span class="card-figure">${constellationIcon(level.constellation)}${unlocked ? '' : `<span class="card-lockmark">${LOCK_SVG}</span>`}</span>
      <span class="card-body"><h3>${escapeHtml(level.title)}</h3><p>${escapeHtml(level.constellation)}</p></span>
      <span class="card-meta"><span class="diff-text" data-difficulty="${level.difficulty}">${level.difficulty}</span><span>${metaRight}</span></span>
      <span class="card-badges">${badges}</span>
    </button>`;
  }).join('');
}

function openAtlas() {
  ensureAudio();
  if (app.activeModal) closeModal(app.activeModal, { restoreFocus: false });
  renderAtlas();
  openModal(ui.atlasOverlay, { focusEl: null });
}

function handleAtlasClick(event) {
  const card = event.target.closest('.atlas-card');
  if (!card || card.disabled) return;
  const index = Number(card.dataset.index);
  if (!Number.isInteger(index) || !isUnlocked(index)) return;
  sfx('ui');
  loadLevel(index, { silent: true });
}

function eraseProgress() {
  const confirmed = window.confirm('Erase all twelve plates and begin your descent again? This cannot be undone.');
  if (!confirmed) return;
  const muted = app.save.muted;
  app.save = { ...freshSave(), muted };
  persist();
  closeModal();
  if (document.body.dataset.screen === 'game') {
    showScreen('hero');
  }
  updateHero();
  updateSoundUI();
  renderAtlas();
  showToast('The ledger is blank again. Twelve plates await.');
}

/* -------------------------------------------------------------------------- */
/* Help                                                                       */
/* -------------------------------------------------------------------------- */

function openHelp() {
  ensureAudio();
  openModal(ui.helpOverlay);
}

/* -------------------------------------------------------------------------- */
/* Keyboard                                                                   */
/* -------------------------------------------------------------------------- */

function moveBetweenRings(key) {
  const active = document.activeElement;
  if (!active || !active.classList?.contains('cell-btn') || !app.level) return false;
  const buttons = renderer.buttons.filter(Boolean);
  const current = app.level.rotatables[Number(active.dataset.index)];
  if (!current) return false;
  const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!delta) return false;
  let best = null;
  let bestScore = Infinity;
  for (const button of buttons) {
    if (button === active) continue;
    const candidate = app.level.rotatables[Number(button.dataset.index)];
    if (!candidate) continue;
    const dx = candidate.x - current.x;
    const dy = candidate.y - current.y;
    const along = dx * delta[0] + dy * delta[1];
    if (along <= 0) continue;
    const across = Math.abs(dx * delta[1] - dy * delta[0]);
    const score = along * 10 + across * 13;
    if (score < bestScore) { bestScore = score; best = button; }
  }
  if (best) {
    best.focus({ preventScroll: true });
    document.getElementById('board-viewport')?.scrollTo({ left: best.offsetLeft - 80, behavior: 'smooth' });
    return true;
  }
  return false;
}

function handleKeydown(event) {
  const tag = event.target?.tagName || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable;
  const key = event.key;

  if (key === 'Escape') {
    if (app.activeModal) {
      if (app.activeModal.id === 'win-overlay') return; // require an explicit choice
      event.preventDefault();
      sfx('ui');
      closeModal(app.activeModal);
    }
    return;
  }
  if (app.activeModal) {
    trapFocus(event);
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;

  if (key === 'm' || key === 'M') { toggleSound(); return; }

  if (document.body.dataset.screen === 'game') {
    if (key === 'h' || key === 'H') { event.preventDefault(); handleHint(); return; }
    if (key === 'r' || key === 'R') { event.preventDefault(); handleReset(); return; }
    if (key === '?') { event.preventDefault(); openHelp(); return; }
    if (key.startsWith('Arrow') && moveBetweenRings(key)) event.preventDefault();
  }
}

/* -------------------------------------------------------------------------- */
/* Event wiring                                                               */
/* -------------------------------------------------------------------------- */

function bindEvents() {
  // Global pointer/key gesture wakes the Web Audio context.
  window.addEventListener('pointerdown', ensureAudio, { capture: true, once: true });
  window.addEventListener('keydown', ensureAudio, { capture: true, once: true });

  // Hero
  ui.heroPrimary.addEventListener('click', () => {
    ensureAudio();
    sfx('ui');
    if (ui.heroPrimary.dataset.action === 'atlas' || nextUnsolvedIndex() < 0) { openAtlas(); return; }
    loadLevel(nextUnsolvedIndex(), { silent: true });
  });
  ui.heroAtlas.addEventListener('click', () => { sfx('ui'); openAtlas(); });
  ui.heroGuide.addEventListener('click', () => { sfx('ui'); openHelp(); });
  $('#hero-brand').addEventListener('click', (event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); });

  // Top bar
  ui.goHero.addEventListener('click', goHero);
  ui.topProgress.addEventListener('click', () => { sfx('ui'); openAtlas(); });
  $('#btn-atlas').addEventListener('click', () => { sfx('ui'); openAtlas(); });
  $('#btn-help').addEventListener('click', () => { sfx('ui'); openHelp(); });
  $$('[data-sound]').forEach((button) => button.addEventListener('click', toggleSound));

  // Panel
  ui.hintButton.addEventListener('click', handleHint);
  ui.resetButton.addEventListener('click', handleReset);

  // Modals — close buttons and backdrop clicks
  $$('.overlay').forEach((overlay) => {
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay && !overlay.hasAttribute('data-static')) {
        sfx('ui');
        closeModal(overlay);
      }
    });
  });
  $$('[data-close]').forEach((button) => {
    button.addEventListener('click', () => {
      const overlay = button.closest('.overlay');
      if (!overlay || overlay.hasAttribute('data-static')) return;
      sfx('ui');
      closeModal(overlay);
    });
  });
  ui.atlasGrid.addEventListener('click', handleAtlasClick);
  $('#btn-erase').addEventListener('click', eraseProgress);

  // Win overlay
  ui.winNext.addEventListener('click', () => {
    sfx('ui');
    const next = ui.winNext.dataset.next;
    if (next === '' || next === undefined) {
      closeModal(ui.winOverlay);
      showScreen('hero');
      updateHero();
      return;
    }
    loadLevel(Number(next), { silent: true });
  });
  ui.winReplay.addEventListener('click', () => { sfx('ui'); loadLevel(app.levelIndex, { silent: true }); });
  ui.winAtlas.addEventListener('click', () => { sfx('ui'); openAtlas(); });

  // Keyboard
  document.addEventListener('keydown', handleKeydown);

  // Responsive cue for the pannable plate.
  window.addEventListener('resize', scheduleSwipeCue);
  window.addEventListener('orientationchange', () => window.setTimeout(updateSwipeCue, 250));

  // If the page regains visibility, refresh the cached plate labels once.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.body.dataset.screen === 'game') renderer?.invalidateStatic();
  });
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

function cacheUi() {
  Object.assign(ui, {
    heroScreen: $('#hero'),
    gameScreen: $('#game'),
    heroPrimary: $('#hero-primary'),
    heroPrimaryLabel: $('#hero-primary-label'),
    heroPrimarySub: $('#hero-primary-sub'),
    heroAtlas: $('#hero-atlas'),
    heroAtlasLabel: $('#hero-atlas-label'),
    heroGuide: $('#hero-guide-btn'),
    goHero: $('#go-hero'),
    topProgress: $('#top-progress'),
    progressDots: $('#progress-dots'),
    atlasOverlay: $('#atlas-overlay'),
    atlasGrid: $('#atlas-grid'),
    atlasBar: $('#atlas-bar'),
    atlasBarFill: $('#atlas-bar-fill'),
    helpOverlay: $('#help-overlay'),
    winOverlay: $('#win-overlay'),
    winFigure: $('#win-figure'),
    winStats: $('#win-stats'),
    winNext: $('#win-next'),
    winReplay: $('#win-replay'),
    winAtlas: $('#win-atlas'),
    hintButton: $('#btn-hint'),
    resetButton: $('#btn-reset'),
    hintMessage: $('#hint-message'),
    stageHint: $('#stage-hint'),
    objectives: $('#objectives'),
    notes: $('#level-notes'),
    boardViewport: $('#board-viewport'),
    swipeCue: $('#swipe-cue'),
    toast: $('#toast'),
  });
}

function init() {
  cacheUi();
  buildArmillary();
  buildProgressDots();

  cosmos = createCosmos($('#cosmos'), { mode: 'hero' });
  cosmos.start();
  audio = createAudio();
  audio.setMuted(Boolean(app.save.muted));
  updateSoundUI();

  renderer = new BoardRenderer($('#board'), $('#board-overlay'), { onRotate: handleRotate });
  // Prepare accessibly-hidden fonts-dependent labels once the fonts have arrived.
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => { if (app.level) renderer.invalidateStatic(); }).catch(() => {});
  }

  bindEvents();
  updateHero();
  updateTopUI();
  showScreen('hero');
  document.body.classList.add('is-ready');
  if (new URLSearchParams(window.location.search).has('debug')) {
    window.__lumenDebug = { app, renderer, ui, audio };
  }

  // First-run nicety: if localStorage already holds a game, the hero button
  // offers to continue; otherwise it begins at Plate I.
}

document.addEventListener('DOMContentLoaded', init);
