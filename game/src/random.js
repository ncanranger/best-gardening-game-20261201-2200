// VERDANTIDE — seeded randomness.
// Every roll in the garden flows through a single mulberry32 stream, so a
// fixed seed replays the exact same garden, day after day. Nothing in game
// logic may use an unseeded random source or the wall clock for a decision.
const UINT32 = 4294967296;
const STREAM_STEP = 0x6d2b79f5;
const DEFAULT_SEED_VALUE = 7;

// Coerce anything a caller passes into a clean unsigned 32-bit seed.
// Blank, null, undefined and non-numeric input all fall back to `fallback`.
export function normalizeSeed(seed, fallback = DEFAULT_SEED_VALUE) {
  const safeFallback = fallback >>> 0;
  if (seed === null || seed === undefined) return safeFallback;
  if (typeof seed === 'string' && seed.trim() === '') return safeFallback;
  const numeric = Number(seed);
  if (!Number.isFinite(numeric)) return safeFallback;
  return numeric >>> 0;
}

// One mulberry32 mixing pass over the running state. Kept as its own step so
// the generator below reads as "advance, mix, scale" instead of one blob.
function mixStep(state) {
  let value = state;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return value;
}

export function mulberry32(seed = DEFAULT_SEED_VALUE) {
  let state = normalizeSeed(seed);
  return function random() {
    state = (state + STREAM_STEP) >>> 0;
    const mixed = mixStep(state);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32;
  };
}

// Uniform float in [minimum, maximum). Guards a flipped range instead of
// silently returning a negative span.
export function range(random, minimum = 0, maximum = 1) {
  if (typeof random !== 'function') throw new TypeError('range needs a random function');
  const low = Math.min(minimum, maximum);
  const high = Math.max(minimum, maximum);
  return low + random() * (high - low);
}

// Inclusive integer roll: int(rng, 0, 2) can return 0, 1 or 2.
export function int(random, minimum, maximum) {
  const low = Math.ceil(Math.min(minimum, maximum));
  const high = Math.floor(Math.max(minimum, maximum));
  return Math.floor(range(random, low, high + 1));
}

// Uniform pick from a list; undefined for an empty list instead of a crash.
export function pick(random, items) {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  return items[int(random, 0, items.length - 1)];
}

// Bernoulli trial. Probability is clamped into [0, 1] so a tuning typo
// can never make an event certain or impossible by accident.
export function chance(random, probability) {
  const clamped = Math.max(0, Math.min(1, probability));
  return random() < clamped;
}
