// VERDANTIDE boot: fixed 1/60 s loop, straight into gameplay. No title screen.
// `?seed=N` fixes the garden; `?shot=cover|market|storm|end` stages one
// screenshot scene deterministically (see shotFromParams in shots.js) and
// sets window.__shotReady when done. HUD clicks are dispatched by input.js.
import { createWorld } from './world.js';
import { CROPS } from './config.js';
import { createInput, dispatchHudClick } from './input.js';
import { render, WIDTH, HEIGHT, DEFAULT_VIEW, plotAtScreen, getUiHit } from './render.js';
import { SHOTS, shotFromParams } from './shots.js';

const STEP = 1 / 60;
const STATUS_THROTTLE_MS = 300;
const MAX_FRAME_DELTA_S = 0.25;
const MAX_PIXEL_RATIO = 2;

const canvas = document.querySelector('#game');
const status = document.querySelector('#status');
const ctx = canvas.getContext('2d', { alpha: false });
const params = new URLSearchParams(location.search);

// `?seed=N` — a non-numeric value falls back to the default seed 7.
function readSeedParam(search) {
  const parsed = Number(search.get('seed') ?? 7);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 7;
}

const seed = readSeedParam(params);
const input = createInput(canvas, WIDTH, HEIGHT);
const pendingClicks = [];
let w;
let view;
let lastFrame = 0;
let accumulator = 0;
let lastStatus = -Infinity;
let shotMode = false;

function freshView() {
  return { ...DEFAULT_VIEW, time: 0, ui: { hover: null, action: null, notice: '' } };
}

function restart() {
  w = createWorld(seed);
  view = freshView();
  pendingClicks.length = 0;
  accumulator = 0;
  lastFrame = 0;
  lastStatus = -Infinity;
}

// World clock in seconds since day 1 began; drives the day/night tint.
function worldTime() {
  return (Number(w.state.day) - 1) * 60 + Number(w.state.dayTime);
}

function resize() {
  const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
  const scale = Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT);
  canvas.width = Math.round(WIDTH * ratio);
  canvas.height = Math.round(HEIGHT * ratio);
  canvas.style.width = `${WIDTH * scale}px`;
  canvas.style.height = `${HEIGHT * scale}px`;
  ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
  ctx.imageSmoothingEnabled = true;
  if (w) draw();
}

function statusLine() {
  const s = w.state;
  const crop = CROPS[s.selectedSeed];
  const phasePrefix = s.phase === 'paused' ? 'Paused. ' : s.phase === 'won' ? 'Harvest festival. ' : '';
  const lastMessage = s.messages.length ? s.messages[s.messages.length - 1].text : '';
  return `${phasePrefix}Day ${s.day} of 28, ${s.season}, ${s.weather}. `
    + `${Number(s.coins)} coins. Selected seed: ${crop?.name || 'none'}, `
    + `${Number(s.seeds?.[s.selectedSeed] ?? 0)} available. Tool: ${s.selectedTool}. `
    + `${lastMessage}`;
}

function updateStatus(force = false) {
  const now = performance.now();
  if (!force && now - lastStatus < STATUS_THROTTLE_MS) return;
  lastStatus = now;
  if (!status) return;
  const line = statusLine();
  if (status.textContent !== line) status.textContent = line;
}

function draw() {
  if (!shotMode) view.time = worldTime();
  render(ctx, w, view);
  updateStatus();
}

function pointerPosition(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) * (WIDTH / bounds.width),
    y: (event.clientY - bounds.top) * (HEIGHT / bounds.height),
  };
}

// Advance the live game in fixed steps. Edge-triggered keys (Space, M, B)
// fire once per frame, not once per fixed sub-step, or one Space press
// would end two days.
function stepPlaying(elapsed) {
  accumulator += elapsed;
  let firstStep = true;
  while (accumulator >= STEP) {
    w.update(STEP, {
      keysDown: input.keysDown,
      keysPressed: firstStep ? input.keysPressed : new Set(),
      clicks: pendingClicks.splice(0),
      pointer: input.pointer,
    });
    firstStep = false;
    accumulator -= STEP;
    if (w.state.phase !== 'playing' || w.state.menu !== null) {
      accumulator = 0;
      break;
    }
  }
}

// Menus and pause still take single key presses (M/B/P/Esc/Enter/digits),
// but the clock does not advance.
function stepPaused() {
  w.update(0, {
    keysDown: input.keysDown,
    keysPressed: input.keysPressed,
    clicks: [],
    pointer: input.pointer,
  });
  accumulator = 0;
}

function frame(timestamp) {
  if (!lastFrame) lastFrame = timestamp;
  const elapsed = Math.min(MAX_FRAME_DELTA_S, Math.max(0, (timestamp - lastFrame) / 1000));
  lastFrame = timestamp;
  if (w.state.phase === 'playing' && w.state.menu === null) {
    stepPlaying(elapsed);
  } else {
    stepPaused();
  }
  draw();
  input.endFrame();
  requestAnimationFrame(frame);
}

function enterShotMode(staged) {
  shotMode = true;
  w = staged.w;
  view = staged.view;
  window.__shotMeta = staged.meta;
  if (!staged.result.done) {
    view.ui.notice = `Staging incomplete: ${staged.result.diagnostics.join(' · ')}.`;
  }
  resize();
  updateStatus(true);
  requestAnimationFrame(() => {
    draw();
    window.__shotReady = true;
  });
}

function boot() {
  window.__shotReady = false;
  const staged = shotFromParams(params);
  if (staged) {
    enterShotMode(staged);
    return;
  }
  restart();
  if (params.get('shot')) {
    view.ui.notice = `Unknown shot "${params.get('shot')}". Available: ${SHOTS.join(', ')}.`;
  }
  resize();
  requestAnimationFrame(frame);
}

function refreshHover(event) {
  if (shotMode) return;
  const p = pointerPosition(event);
  const hudHit = getUiHit(w, view, p.x, p.y);
  view.ui.hover = hudHit ? null : plotAtScreen(p.x, p.y, view);
  canvas.style.cursor = hudHit ? 'pointer' : view.ui.hover ? 'crosshair' : 'default';
}

function clearHover() {
  if (view) view.ui.hover = null;
}

function handleCanvasClick(event) {
  if (shotMode || event.button !== 0) return;
  const p = pointerPosition(event);
  if (dispatchHudClick(w, view, p.x, p.y, restart)) {
    updateStatus(true);
    return;
  }
  pendingClicks.push({ x: p.x, y: p.y, button: 0 });
}

canvas.addEventListener('pointermove', refreshHover);
canvas.addEventListener('pointerleave', clearHover);
canvas.addEventListener('pointerdown', handleCanvasClick);
window.addEventListener('resize', resize);
boot();
