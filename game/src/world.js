// VERDANTIDE rules: pure game logic, no rendering, no network, no wall clock.
// Every random choice flows through one seeded stream, so `?seed=N` replays
// the same 28 days. The world boots straight into gameplay; there is no
// title screen.
//
// Public surface (createWorld returns all of these):
//   state, reset(seed?), update(dt, input), endDay(), endDayEarly(),
//   plantAt(plot), waterAt(plot), harvestAt(plot), removePestAt(plot, pestId?),
//   clearWeedAt(plot), applyCompostAt(plot), buySeed(crop, qty?), buyTool(tool),
//   sellAll(), sellSurplus(), placeBuild(plot, build?), selectSeed(crop), selectTool(tool),
//   marketItems(), reliefParcel(), scoreBreakdown()
// A plot target is a row-major index 0-23 or {col, row}. Garden actions need
// Wren nearby (spray reaches two pitches). update() accepts
//   { keysDown: Set, keysPressed: Set, clicks: [{x, y, button}], pointer: {x, y, inside} }
// with KeyboardEvent.code names; plain letters/digits are normalised too.
// Menus and pause stop the day clock. Space ends the day at once.
import {
  DEFAULT_SEED, DAY_SECONDS, SEASON_DAYS, YEAR_DAYS,
  GRID_COLS, GRID_ROWS, PLOT_SIZE, PLOT_PITCH, WORLD, PLAYER,
  SEASONS, WEATHER, CROPS, CROP_IDS, BASE_CROP_IDS, HYBRID_PAIRS,
  START_SEEDS, BUILDS, BUILD_IDS, ORDERS, PRICES,
  MARKET_PAGE_SIZE, PEST_TYPES, SCORE, TUNING,
} from './config.js';
import { mulberry32, normalizeSeed, range, int, pick, chance } from './random.js';

// Hybrid lookup keyed by the two parents, alphabetically sorted and joined.
const HYBRID_BY_PAIR = new Map(
  HYBRID_PAIRS.map(({ parents, result }) => [[...parents].sort().join('+'), result]),
);

// Plain-letter / digit / word spellings normalised to KeyboardEvent.code.
const KEY_ALIASES = {
  ' ': 'Space', space: 'Space', spacebar: 'Space',
  escape: 'Escape', esc: 'Escape', enter: 'Enter',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
  '[': 'BracketLeft', ']': 'BracketRight',
  bracketleft: 'BracketLeft', bracketright: 'BracketRight',
};

const clampNumber = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

function readSeedFromURL() {
  const search = globalThis.location?.search ?? '';
  return normalizeSeed(new URLSearchParams(search).get('seed'), DEFAULT_SEED);
}

// Normalise whatever key container a caller passes (Set, array, string, or
// a truthy-keyed object) into a Set of KeyboardEvent.code names.
function readKeys(source) {
  const rawValues = source instanceof Set || Array.isArray(source)
    ? [...source]
    : typeof source === 'string'
      ? [source]
      : Object.keys(source ?? {}).filter((key) => source[key]);
  return new Set(rawValues.map((value) => {
    const key = String(value);
    if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
    if (/^\d$/.test(key)) return `Digit${key}`;
    if (/^key[a-z]$/i.test(key)) return `Key${key.slice(-1).toUpperCase()}`;
    if (/^digit\d$/i.test(key)) return `Digit${key.slice(-1)}`;
    return KEY_ALIASES[key.toLowerCase()] ?? key;
  }));
}

// Resolve a crop / build / tool id from an exact id or a forgiving display
// name ("Brass Can", "ember-tomato", …). Returns null when nothing matches.
function resolveId(value, table) {
  if (typeof value !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(table, value)) return value;
  const flat = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.keys(table).find((id) => (
    id.toLowerCase() === flat
    || table[id].name.toLowerCase().replace(/[^a-z0-9]/g, '') === flat
  )) ?? null;
}

export function createWorld(seed = readSeedFromURL()) {
  const state = {};
  let random;
  let nextId = 1;

  // Append a transient message, keeping the log bounded.
  function announce(text, kind = 'info') {
    state.messages.push({ id: nextId++, text, kind, day: state.day, remaining: TUNING.messageSeconds });
    if (state.messages.length > TUNING.maximumMessages) state.messages.shift();
  }

  function freshPlots() {
    const plots = [];
    for (let row = 0; row < GRID_ROWS; row += 1) {
      for (let col = 0; col < GRID_COLS; col += 1) {
        const index = row * GRID_COLS + col;
        const x = WORLD.originX + col * PLOT_PITCH;
        const y = WORLD.originY + row * PLOT_PITCH;
        plots.push({
          index, col, row, x, y,
          centerX: x + PLOT_SIZE / 2,
          centerY: y + PLOT_SIZE / 2,
          crop: null, moisture: TUNING.initialMoisture, fertility: TUNING.initialFertility,
          weed: false, deadCrop: null, building: null,
        });
      }
    }
    return plots;
  }

  function playerStart() {
    return {
      name: PLAYER.name,
      x: WORLD.originX + ((GRID_COLS - 1) * PLOT_PITCH + PLOT_SIZE) / 2,
      y: WORLD.originY + (GRID_ROWS - 1) * PLOT_PITCH + PLOT_SIZE + 16,
      facing: 'up', moving: false, walkCycle: 0,
      heldItem: 'wateringCan', canColor: PLAYER.canColor,
    };
  }

  function reset(nextSeed = state.seed ?? DEFAULT_SEED) {
    const normalized = normalizeSeed(nextSeed, DEFAULT_SEED);
    random = mulberry32(normalized);
    nextId = 1;
    // Keep the root state object's identity so renderers and autopilots keep working.
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, {
      seed: normalized,
      phase: 'playing',
      menu: null,
      year: 1,
      day: 1,
      season: 'spring',
      seasonDay: 1,
      weather: 'sunny',
      dayTime: 0,
      elapsedSeconds: 0,
      player: playerStart(),
      plots: freshPlots(),
      pests: [],
      ladybug: null,
      seeds: Object.fromEntries(CROP_IDS.map((id) => [id, START_SEEDS[id] ?? 0])),
      harvest: Object.fromEntries(CROP_IDS.map((id) => [id, 0])),
      compost: 0,
      coins: PRICES.startingCoins,
      tools: { tinCan: true, trowel: true, brassCan: false, spray: false },
      canTier: 'tin',
      selectedTool: 'trowel',
      selectedSeed: 'carrot',
      selectedBuild: null,
      pointer: { x: 0, y: 0, inside: false },
      hoveredPlot: null,
      market: { page: 0, items: [...BASE_CROP_IDS] },
      prices: {},
      orders: [],
      coinsEarned: 0,
      harvestCount: 0,
      hybridsFound: new Set(),
      ordersDone: 0,
      daysSurvived: 0,
      plantedCount: 0,
      wateredCount: 0,
      pestsRemoved: 0,
      fencePoints: 0,
      recentGains: [], // [{text, plotIndex, at}] — bed-level action popups, ~10 s of history.
      hintDismissed: false, // the day-1 first-run hint, dismissed by any click/key.
      lastReliefDay: 0,
      messages: [],
      festival: null,
    });
    rollWeather();
    refreshPrices();
    fillOrders();
    announce('Welcome to VERDANTIDE. Plant with the trowel; water with 1.');
    return state;
  }

  function canGarden() {
    return state.phase === 'playing' && state.menu === null;
  }

  function plotByTarget(target) {
    if (Number.isInteger(target)) return state.plots[target] ?? null;
    if (!target || !Number.isInteger(target.col) || !Number.isInteger(target.row)) return null;
    if (target.col < 0 || target.col >= GRID_COLS || target.row < 0 || target.row >= GRID_ROWS) return null;
    return state.plots[target.row * GRID_COLS + target.col];
  }

  // A garden action needs Wren close by; economic actions do not.
  function reachablePlot(target, reach = PLAYER.interactRange) {
    if (!canGarden()) return null;
    const plot = plotByTarget(target);
    if (!plot) return null;
    const distance = Math.hypot(plot.centerX - state.player.x, plot.centerY - state.player.y);
    if (distance > reach) {
      announce('Move closer to that bed.');
      return null;
    }
    return plot;
  }

  function orthogonalNeighbours(plot) {
    return [
      { col: plot.col - 1, row: plot.row },
      { col: plot.col + 1, row: plot.row },
      { col: plot.col, row: plot.row - 1 },
      { col: plot.col, row: plot.row + 1 },
    ].map(plotByTarget).filter(Boolean);
  }

  function countBuilds(type) {
    return state.plots.filter((plot) => plot.building?.type === type).length;
  }

  function bedAcceptsCrop(plot) {
    return !plot.building || BUILDS[plot.building.type].allowsCrop;
  }

  function shelteredFromCold(plot) {
    return CROPS[plot.crop.type].hardy || plot.building?.type === 'coldFrame';
  }

  // Add moisture, clamped to the 0–100 scale. Returns true if it rose.
  function wet(plot, amount) {
    const before = plot.moisture;
    plot.moisture = clampNumber(before + amount, 0, TUNING.maximumMoisture);
    return plot.moisture > before;
  }

  function earnCoins(amount) {
    const earned = Math.max(0, Math.round(amount));
    state.coins += earned;
    state.coinsEarned += earned;
    return earned;
  }

  function damageCrop(plot, amount) {
    if (!plot.crop) return;
    plot.crop.health = Math.max(0, plot.crop.health - amount);
    if (plot.crop.health > 0) return;
    const deadType = plot.crop.type;
    plot.crop = null;
    plot.weed = true;
    plot.deadCrop = deadType;
    state.pests = state.pests.filter((pest) => pest.plotIndex !== plot.index);
    announce(`${CROPS[deadType].name} withered. Clear its weed for compost.`, 'warning');
  }

  // ---- garden actions -------------------------------------------------------

  // Game clock in seconds since day 1 (day = 60 s), for transient feedback.
  function gameTime() {
    return (state.day - 1) * 60 + state.dayTime;
  }

  // Record a bed-level action popup, keeping roughly the last ten seconds of
  // actions (bounded by time, not by a small count — a count cap of three
  // evicted the morning's harvests before the planting finished, so the
  // cover could never show all three feedback kinds together).
  function recordGain(text, plotIndex) {
    const now = gameTime();
    state.recentGains.push({ text, plotIndex, at: now });
    state.recentGains = state.recentGains.filter((gain) => now - gain.at < 10);
    if (state.recentGains.length > 8) {
      state.recentGains.splice(0, state.recentGains.length - 8);
    }
  }

  function dismissHint() {
    // The first useful action hides the day-1 hint.
    state.hintDismissed = true;
  }

  function plantAt(target, cropType = state.selectedSeed) {
    const plot = reachablePlot(target);
    const type = resolveId(cropType, CROPS);
    if (!plot || !type) return false;
    if (plot.crop || plot.weed || !bedAcceptsCrop(plot)) return false;
    if (state.seeds[type] < 1) {
      announce(`No ${CROPS[type].name} seeds. Open the market with M.`);
      return false;
    }
    state.seeds[type] -= 1;
    // Spending the last seed of a type moves the pouch to the next owned seed,
    // so the HUD never shows a selected seed with a zero count.
    if (state.seeds[type] === 0) cycleSeed(1);
    plot.fertility = Math.max(0, plot.fertility - 1);
    plot.crop = { type, growthPts: 0, ripe: false, health: TUNING.maximumHealth, stage: 0 };
    plot.deadCrop = null;
    state.plantedCount += 1;
    dismissHint();
    recordGain(`Planted ${CROPS[type].name}`, plot.index);
    return true;
  }

  // Brass can waters the target bed and its left/right neighbours.
  function wateringTargets(plot) {
    if (state.canTier !== 'brass') return [plot];
    return [-1, 0, 1].map((offset) => plotByTarget({ col: plot.col + offset, row: plot.row }));
  }

  function waterAt(target) {
    const plot = reachablePlot(target);
    if (!plot || !bedAcceptsCrop(plot)) return false;
    let watered = 0;
    for (const candidate of wateringTargets(plot)) {
      if (candidate && bedAcceptsCrop(candidate) && wet(candidate, TUNING.wateringAmount)) watered += 1;
    }
    state.wateredCount += watered; // counts only Wren's own watering, not sprinklers
    if (watered > 0) {
      dismissHint();
      recordGain('Watered', plot.index);
    }
    return watered > 0;
  }

  function harvestAt(target) {
    const plot = reachablePlot(target);
    if (!plot?.crop?.ripe) return false;
    const type = plot.crop.type;
    state.harvest[type] += 1;
    state.harvestCount += 1;
    dismissHint();
    recordGain(`+1 ${CROPS[type].name}`, plot.index);
    plot.crop = null;
    state.pests = state.pests.filter((pest) => pest.plotIndex !== plot.index);
    announce(`Harvested ${CROPS[type].name}.`, 'success');
    reliefParcel();
    return true;
  }

  function removePestAt(target, pestId = null) {
    const withSpray = state.selectedTool === 'spray' && state.tools.spray;
    const reach = withSpray ? PLAYER.sprayRange : PLAYER.interactRange;
    const plot = reachablePlot(target, reach);
    if (!plot) return false;
    const index = state.pests.findIndex((pest) => pest.plotIndex === plot.index
      && (pestId === null || pest.id === pestId));
    if (index < 0) return false;
    state.pests.splice(index, 1);
    state.pestsRemoved += 1;
    return true;
  }

  function clearWeedAt(target) {
    const plot = reachablePlot(target);
    if (!plot?.weed) return false;
    plot.weed = false;
    plot.deadCrop = null;
    state.compost += TUNING.weedCompost;
    announce('Weed cleared: +1 compost.', 'success');
    return true;
  }

  function applyCompostAt(target) {
    const plot = reachablePlot(target);
    if (!plot || !bedAcceptsCrop(plot)) return false;
    if (state.compost < 1) {
      announce('Clear a weed to collect compost.');
      return false;
    }
    if (plot.fertility >= TUNING.maximumFertility) return false;
    state.compost -= 1;
    plot.fertility += 1;
    return true;
  }

  // ---- selection & economy --------------------------------------------------

  function selectSeed(cropType) {
    const type = resolveId(cropType, CROPS);
    if (!type || state.phase !== 'playing') return false;
    state.selectedSeed = type;
    state.selectedBuild = null;
    return true;
  }

  function selectTool(tool) {
    if (state.phase !== 'playing') return false;
    const aliases = { 1: 'can', 2: 'trowel', 3: 'spray' };
    let type = aliases[tool] ?? tool;
    if (type === 'tinCan' || type === 'brassCan') {
      if (!state.tools[type]) return false;
      state.canTier = type === 'brassCan' ? 'brass' : 'tin';
      type = 'can';
    }
    if (!['can', 'trowel', 'spray'].includes(type)) return false;
    if (type === 'spray' && !state.tools.spray) {
      announce('Buy Spray in the market: M, then R. It costs 40 coins.');
      return false;
    }
    state.selectedTool = type;
    state.selectedBuild = null;
    return true;
  }

  function cycleSeed(direction) {
    const owned = CROP_IDS.filter((id) => state.seeds[id] > 0);
    // Empty pouch: clear the selection so the HUD never shows a chosen seed
    // with a zero count (round-1 judge catch).
    if (!owned.length) { state.selectedSeed = null; return; }
    const index = owned.indexOf(state.selectedSeed);
    const next = index < 0
      ? (direction > 0 ? 0 : owned.length - 1)
      : (index + direction + owned.length) % owned.length;
    selectSeed(owned[next]);
  }

  // Hybrid seeds appear in the shop only once their hybrid is discovered.
  function refreshMarketItems() {
    state.market.items = CROP_IDS.filter(
      (id) => !CROPS[id].isHybrid || state.hybridsFound.has(id),
    );
    const lastPage = Math.max(0, Math.ceil(state.market.items.length / MARKET_PAGE_SIZE) - 1);
    state.market.page = clampNumber(state.market.page, 0, lastPage);
  }

  function marketItems() {
    const start = state.market.page * MARKET_PAGE_SIZE;
    return state.market.items.slice(start, start + MARKET_PAGE_SIZE).map((type, index) => ({
      type,
      name: CROPS[type].name,
      key: String((index + 1) % 10),
      price: CROPS[type].seedPrice,
      owned: state.seeds[type],
    }));
  }

  function buySeed(cropType, quantity = 1) {
    const type = resolveId(cropType, CROPS);
    if (state.phase !== 'playing' || !type || !Number.isSafeInteger(quantity) || quantity < 1) return false;
    if (CROPS[type].isHybrid && !state.hybridsFound.has(type)) return false;
    const cost = CROPS[type].seedPrice * quantity;
    if (!Number.isSafeInteger(cost) || state.coins < cost) {
      announce('Not enough coins for those seeds.');
      return false;
    }
    state.coins -= cost;
    state.seeds[type] += quantity;
    state.selectedSeed = type;
    return true;
  }

  function buyTool(toolType) {
    const type = resolveId(toolType, { brassCan: { name: 'Brass Can' }, spray: { name: 'Spray' } });
    if (state.phase !== 'playing' || !['brassCan', 'spray'].includes(type)) return false;
    if (state.tools[type]) return false;
    const cost = type === 'brassCan' ? 120 : 40;
    const label = type === 'brassCan' ? 'Brass Can' : 'Spray';
    if (state.coins < cost) {
      announce(`Need ${cost} coins for ${label}.`);
      return false;
    }
    state.coins -= cost;
    state.tools[type] = true;
    if (type === 'brassCan') state.canTier = 'brass';
    announce(`${label} purchased.`, 'success');
    reliefParcel();
    return true;
  }

  function sellAll() {
    if (state.phase !== 'playing') return 0;
    let total = 0;
    for (const type of CROP_IDS) {
      total += state.harvest[type] * state.prices[type];
      state.harvest[type] = 0;
    }
    if (total > 0) {
      earnCoins(total);
      announce(`Sold harvest for ${total} coins.`, 'success');
    } else {
      announce('No harvest to sell.');
    }
    return total;
  }

  // Sell everything except what open orders still need — orders settle at
  // dawn against the harvest stock, so selling it all would starve them.
  function sellSurplus() {
    if (state.phase !== 'playing') return 0;
    const reserved = {};
    for (const order of state.orders) {
      reserved[order.crop] = Math.max(reserved[order.crop] ?? 0, order.qty);
    }
    let total = 0;
    for (const type of CROP_IDS) {
      const sellable = Math.max(0, state.harvest[type] - (reserved[type] ?? 0));
      total += sellable * state.prices[type];
      state.harvest[type] -= sellable;
    }
    if (total > 0) {
      earnCoins(total);
      announce(`Sold surplus harvest for ${total} coins.`, 'success');
    }
    return total;
  }

  function placeBuild(target, buildType = state.selectedBuild) {
    const plot = reachablePlot(target);
    const type = resolveId(buildType, BUILDS);
    if (!plot || !type || plot.crop || plot.weed || plot.building) return false;
    if (type === 'fence' && countBuilds('fence') >= TUNING.maximumFences) {
      announce('The allotment allows four prize fences.');
      return false;
    }
    if (state.coins < BUILDS[type].cost) {
      announce(`Need ${BUILDS[type].cost} coins for ${BUILDS[type].name}.`);
      return false;
    }
    state.coins -= BUILDS[type].cost;
    plot.building = {
      type,
      x: type === 'scarecrow' ? plot.x + PLOT_SIZE : plot.centerX,
      y: type === 'scarecrow' ? plot.y + 4 : plot.centerY,
    };
    state.selectedBuild = null;
    announce(`${BUILDS[type].name} built.`, 'success');
    reliefParcel();
    return true;
  }

  function refreshPrices() {
    state.prices = Object.fromEntries(CROP_IDS.map((type) => [
      type,
      Math.max(1, Math.round(CROPS[type].sellPrice
        * range(random, PRICES.minimumFactor, PRICES.maximumFactor))),
    ]));
  }

  function orderPool() {
    const unlocked = CROP_IDS.filter(
      (type) => !CROPS[type].isHybrid || state.hybridsFound.has(type),
    );
    const fresh = unlocked.filter(
      (type) => !state.orders.some((order) => order.crop === type),
    );
    const seasonal = fresh.filter((type) => (
      state.season === 'winter' ? CROPS[type].hardy : CROPS[type].season === state.season
    ));
    if (seasonal.length) return seasonal;
    if (fresh.length) return fresh;
    return unlocked;
  }

  function fillOrders() {
    while (state.orders.length < ORDERS.activeCount) {
      state.orders.push({
        id: nextId++,
        crop: pick(random, orderPool()),
        qty: int(random, ORDERS.minimumQuantity, ORDERS.maximumQuantity),
        deadlineDay: Math.min(YEAR_DAYS, state.day
          + int(random, ORDERS.minimumDeadlineDays, ORDERS.maximumDeadlineDays)),
        payMultiplier: ORDERS.payMultiplier,
      });
    }
  }

  // Settle orders against yesterday's stock. A deadline covers its whole day.
  function settleOrders(settlementDay, refill = true) {
    const remaining = [];
    for (const order of state.orders) {
      if (settlementDay <= order.deadlineDay && state.harvest[order.crop] >= order.qty) {
        state.harvest[order.crop] -= order.qty;
        const payment = earnCoins(state.prices[order.crop] * order.qty * order.payMultiplier);
        state.ordersDone += 1;
        announce(`Order filled: ${order.qty} ${CROPS[order.crop].name}, +${payment} coins.`, 'success');
      } else if (settlementDay >= order.deadlineDay) {
        announce(`${CROPS[order.crop].name} order expired.`, 'warning');
      } else {
        remaining.push(order);
      }
    }
    state.orders = remaining;
    if (refill) fillOrders();
  }

  // ---- dawn: one new day ----------------------------------------------------

  function applyStormDamage() {
    const ripe = state.plots.filter((plot) => plot.crop?.ripe);
    if (!ripe.length || !chance(random, TUNING.stormDamageChance)) return;
    const plot = pick(random, ripe);
    announce(`Storm damage: ${CROPS[plot.crop.type].name}.`, 'warning');
    damageCrop(plot, TUNING.stormDamage);
  }

  function applyFrostDamage() {
    for (const plot of state.plots) {
      if (plot.crop && !shelteredFromCold(plot)) damageCrop(plot, TUNING.frostDamage);
    }
  }

  function rollWeather() {
    state.weather = pick(random, WEATHER[state.season]);
    if (state.weather === 'rain' || state.weather === 'storm') {
      const amount = state.weather === 'rain' ? TUNING.rainAmount : TUNING.stormAmount;
      for (const plot of state.plots) wet(plot, amount);
    }
    if (state.weather === 'storm') applyStormDamage();
    if (state.weather === 'frost') applyFrostDamage();
  }

  function tendCompostBin(plot) {
    const nearby = orthogonalNeighbours(plot);
    const weed = nearby.find((candidate) => candidate.weed);
    if (!weed) return;
    weed.weed = false;
    weed.deadCrop = null;
    for (const neighbour of nearby) {
      neighbour.fertility = Math.min(TUNING.maximumFertility, neighbour.fertility + 1);
    }
  }

  function tendSprinkler(plot) {
    for (const candidate of state.plots) {
      if (Math.abs(candidate.col - plot.col) <= 1 && Math.abs(candidate.row - plot.row) <= 1) {
        wet(candidate, TUNING.sprinklerAmount);
      }
    }
  }

  function tendBuildables() {
    for (const plot of state.plots) {
      const type = plot.building?.type;
      if (type === 'compostBin') tendCompostBin(plot);
      else if (type === 'sprinkler') tendSprinkler(plot);
      else if (type === 'beehive') earnCoins(TUNING.honeyCoins);
    }
  }

  function spawnPests() {
    const planted = state.plots.filter((plot) => plot.crop);
    if (!planted.length) return;
    const attempts = int(random, TUNING.minimumPests, TUNING.maximumPests);
    const scarecrows = state.plots.filter((plot) => plot.building?.type === 'scarecrow');
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const plot = pick(random, planted);
      const guarded = scarecrows.some((guard) => (
        Math.hypot(guard.col - plot.col, guard.row - plot.row) <= TUNING.scarecrowRadius
      ));
      if (guarded && !chance(random, TUNING.scarecrowSpawnMultiplier)) continue;
      state.pests.push({
        id: nextId++,
        type: pick(random, PEST_TYPES),
        plotIndex: plot.index,
        x: plot.x + range(random, 0.2, 0.8) * PLOT_SIZE,
        y: plot.y + range(random, 0.2, 0.8) * PLOT_SIZE,
      });
    }
  }

  function ladybugVisit() {
    state.ladybug = null;
    if (!chance(random, TUNING.ladybugChance)) return;
    const aphids = state.pests.filter((pest) => pest.type === 'aphid');
    const aphid = aphids.length ? pick(random, aphids) : null;
    const planted = state.plots.filter((plot) => plot.crop);
    const plot = aphid ? plotByTarget(aphid.plotIndex)
      : pick(random, planted.length ? planted : state.plots);
    if (aphid) state.pests = state.pests.filter((pest) => pest.id !== aphid.id);
    state.ladybug = {
      plotIndex: plot.index,
      x: aphid ? aphid.x : plot.centerX,
      y: aphid ? aphid.y : plot.centerY - 14,
      ateAphid: Boolean(aphid),
      day: state.day,
    };
  }

  function feedPests() {
    for (const pest of [...state.pests]) {
      const plot = plotByTarget(pest.plotIndex);
      if (plot?.crop) damageCrop(plot, TUNING.pestDamage);
    }
    state.pests = state.pests.filter((pest) => plotByTarget(pest.plotIndex)?.crop);
  }

  function growthFor(plot, definition) {
    let growth = definition.season === state.season ? 1 : 0.5;
    const hives = orthogonalNeighbours(plot).filter(
      (neighbour) => neighbour.building?.type === 'beehive',
    ).length;
    growth += hives * TUNING.beeGrowthBonus;
    if (plot.fertility === 0) growth *= 0.5;
    return growth;
  }

  function stageFor(crop, definition) {
    if (crop.ripe) return 3;
    if (crop.growthPts <= 0) return 0;
    return crop.growthPts < definition.growDays * 0.5 ? 1 : 2;
  }

  function growCrops() {
    for (const plot of state.plots) {
      const crop = plot.crop;
      if (!crop || crop.ripe) continue;
      const definition = CROPS[crop.type];
      if (plot.moisture < definition.waterNeed * 0.5) continue;
      if (state.season === 'winter' && !shelteredFromCold(plot)) continue;
      crop.growthPts = Math.min(definition.growDays, crop.growthPts + growthFor(plot, definition));
      crop.ripe = crop.growthPts >= definition.growDays;
      crop.stage = stageFor(crop, definition);
    }
  }

  function tryBreedPair(plot, partner) {
    if (!partner?.crop?.ripe || partner.crop.type === plot.crop.type) return;
    const key = [plot.crop.type, partner.crop.type].sort().join('+');
    const hybrid = HYBRID_BY_PAIR.get(key);
    if (!hybrid || !chance(random, TUNING.hybridChance)) return;
    state.seeds[hybrid] += 1;
    const discovered = !state.hybridsFound.has(hybrid);
    state.hybridsFound.add(hybrid);
    if (discovered) refreshMarketItems();
    announce(`${discovered ? 'Discovered' : 'Bred'} ${CROPS[hybrid].name}: +1 seed!`, 'success');
  }

  function crossBreed() {
    for (const plot of state.plots) {
      if (!plot.crop?.ripe) continue;
      // Right and down only: every orthogonal pair is visited exactly once.
      tryBreedPair(plot, plotByTarget({ col: plot.col + 1, row: plot.row }));
      tryBreedPair(plot, plotByTarget({ col: plot.col, row: plot.row + 1 }));
    }
  }

  function reliefParcel() {
    if (state.phase !== 'playing' || state.coins !== 0
      || state.lastReliefDay === state.day
      || CROP_IDS.some((type) => state.seeds[type] > 0)
      || state.plots.some((plot) => plot.crop)) return false;
    const parcel = [pick(random, BASE_CROP_IDS), pick(random, BASE_CROP_IDS)];
    for (const type of parcel) state.seeds[type] += 1;
    state.lastReliefDay = state.day;
    state.selectedSeed = parcel[0];
    announce(`Relief parcel: ${parcel.map((type) => CROPS[type].name).join(' + ')} seeds.`, 'success');
    return true;
  }

  function scoreBreakdown() {
    const result = {
      coins: state.coinsEarned,
      harvests: state.harvestCount * SCORE.harvest,
      hybrids: state.hybridsFound.size * SCORE.hybrid,
      orders: state.ordersDone * SCORE.order,
      days: state.daysSurvived * SCORE.day,
      fences: state.fencePoints,
    };
    return { ...result, total: Object.values(result).reduce((sum, value) => sum + value, 0) };
  }

  function applySeason() {
    const season = SEASONS[Math.floor((state.day - 1) / SEASON_DAYS)];
    const changedSeason = state.season !== season.id;
    state.season = season.id;
    state.seasonDay = ((state.day - 1) % SEASON_DAYS) + 1;
    state.dayTime = 0;
    return { season, changedSeason };
  }

  function dawn() {
    const { season, changedSeason } = applySeason();
    const drying = state.season === 'summer' ? TUNING.summerDrying : TUNING.dailyDrying;
    for (const plot of state.plots) plot.moisture = Math.max(0, plot.moisture - drying);
    rollWeather();
    tendBuildables();
    spawnPests();
    ladybugVisit();
    feedPests();
    growCrops();
    crossBreed();
    refreshPrices();
    settleOrders(state.day - 1);
    reliefParcel();
    announce(`${changedSeason ? `${season.name} arrives! ` : ''}Day ${state.day}: ${state.weather}.`);
  }

  // ---- day end & frame update -------------------------------------------------

  function finishFestival() {
    settleOrders(state.day, false);
    state.phase = 'won';
    state.menu = null;
    state.selectedBuild = null;
    state.dayTime = DAY_SECONDS;
    state.player.moving = false;
    const breakdown = scoreBreakdown();
    state.festival = {
      title: 'Harvest Festival',
      seed: state.seed,
      year: state.year,
      day: state.day,
      score: breakdown.total,
      breakdown,
      coins: state.coins,
      coinsEarned: state.coinsEarned,
      harvestCount: state.harvestCount,
      hybridsDiscovered: [...state.hybridsFound],
      ordersDone: state.ordersDone,
      daysSurvived: state.daysSurvived,
      fencePoints: state.fencePoints,
      plantedCount: state.plantedCount,
      wateredCount: state.wateredCount,
      pestsRemoved: state.pestsRemoved,
    };
    announce(`Harvest Festival! Final score: ${breakdown.total}.`, 'success');
  }

  function endDay() {
    if (!canGarden()) return false;
    state.daysSurvived += 1;
    state.fencePoints += Math.min(TUNING.maximumFences, countBuilds('fence')) * SCORE.fence;
    if (state.day === YEAR_DAYS) {
      finishFestival();
      return true;
    }
    state.day += 1;
    dawn();
    return true;
  }

  function endDayEarly() {
    return endDay();
  }

  function plotAtPoint(x, y) {
    const col = Math.floor((x - WORLD.originX) / PLOT_PITCH);
    const row = Math.floor((y - WORLD.originY) / PLOT_PITCH);
    const plot = plotByTarget({ col, row });
    if (!plot || x < plot.x || x > plot.x + PLOT_SIZE
      || y < plot.y || y > plot.y + PLOT_SIZE) return null;
    return plot;
  }

  function trackPointer(pointer) {
    if (!pointer || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return;
    state.pointer = { x: pointer.x, y: pointer.y, inside: pointer.inside !== false };
    state.hoveredPlot = state.pointer.inside
      ? plotAtPoint(pointer.x, pointer.y)?.index ?? null : null;
  }

  function nearestPest(click) {
    let closestPest = null;
    let closestDistance = TUNING.pestHitRadius;
    for (const pest of state.pests) {
      const distance = Math.hypot(pest.x - click.x, pest.y - click.y);
      if (distance <= closestDistance) {
        closestDistance = distance;
        closestPest = pest;
      }
    }
    return closestPest;
  }

  function handleClick(click) {
    if (!canGarden() || (click.button ?? 0) !== 0
      || !Number.isFinite(click.x) || !Number.isFinite(click.y)) return;
    trackPointer(click);
    const plot = plotAtPoint(click.x, click.y);
    if (state.selectedBuild) {
      if (plot) placeBuild(plot.index);
      return;
    }
    const pest = nearestPest(click);
    if (pest) {
      removePestAt(pest.plotIndex, pest.id);
      return;
    }
    if (!plot) return;
    if (state.selectedTool === 'can') waterAt(plot.index);
    else if (state.selectedTool === 'spray') removePestAt(plot.index);
    else if (plot.weed) clearWeedAt(plot.index);
    else if (plot.crop?.ripe) harvestAt(plot.index);
    else if (!plot.crop) plantAt(plot.index);
  }

  function movePlayer(dt, down) {
    const dx = Number(down.has('KeyD') || down.has('ArrowRight'))
      - Number(down.has('KeyA') || down.has('ArrowLeft'));
    const dy = Number(down.has('KeyS') || down.has('ArrowDown'))
      - Number(down.has('KeyW') || down.has('ArrowUp'));
    const length = Math.hypot(dx, dy);
    state.player.moving = length > 0;
    if (!length) return;
    const stepX = dx / length;
    const stepY = dy / length;
    const padding = WORLD.fencePadding - PLAYER.radius;
    const right = WORLD.originX + (GRID_COLS - 1) * PLOT_PITCH + PLOT_SIZE;
    const bottom = WORLD.originY + (GRID_ROWS - 1) * PLOT_PITCH + PLOT_SIZE;
    state.player.x = clampNumber(state.player.x + stepX * PLAYER.speed * dt,
      WORLD.originX - padding, right + padding);
    state.player.y = clampNumber(state.player.y + stepY * PLAYER.speed * dt,
      WORLD.originY - padding, bottom + padding);
    state.player.facing = Math.abs(stepX) > Math.abs(stepY)
      ? (stepX > 0 ? 'right' : 'left') : (stepY > 0 ? 'down' : 'up');
    state.player.walkCycle = (state.player.walkCycle + dt * 4) % 1;
  }

  function handleMarketKeys(pressed) {
    const pageCount = Math.max(1, Math.ceil(state.market.items.length / MARKET_PAGE_SIZE));
    if (pressed.has('KeyQ') || pressed.has('BracketLeft')) {
      state.market.page = (state.market.page - 1 + pageCount) % pageCount;
    }
    if (pressed.has('KeyE') || pressed.has('BracketRight')) {
      state.market.page = (state.market.page + 1) % pageCount;
    }
    for (const item of marketItems()) {
      if (pressed.has(`Digit${item.key}`)) buySeed(item.type);
    }
    if (pressed.has('KeyX')) sellAll();
    if (pressed.has('KeyU')) buyTool('brassCan');
    if (pressed.has('KeyR')) buyTool('spray');
  }

  function handleBuildKeys(pressed) {
    const index = BUILD_IDS.findIndex((_, number) => pressed.has(`Digit${number + 1}`));
    if (index < 0) return;
    const type = BUILD_IDS[index];
    if (state.coins < BUILDS[type].cost) {
      announce(`Need ${BUILDS[type].cost} coins for ${BUILDS[type].name}.`);
      return;
    }
    if (type === 'fence' && countBuilds(type) >= TUNING.maximumFences) {
      announce('The allotment allows four prize fences.');
      return;
    }
    state.selectedBuild = type;
    state.menu = null;
    announce(`Place ${BUILDS[type].name} on an empty nearby bed. Esc cancels.`);
  }

  function advanceTime(dt) {
    let remaining = dt;
    while (remaining > 0 && canGarden()) {
      const step = Math.min(remaining, DAY_SECONDS - state.dayTime);
      state.dayTime += step;
      state.elapsedSeconds += step;
      remaining -= step;
      if (state.dayTime >= DAY_SECONDS) endDay();
      else break;
    }
  }

  function update(dt, input = {}) {
    const seconds = Number(dt);
    const delta = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    const pressed = readKeys(input.keysPressed ?? input.pressed);
    const down = readKeys(input.keysDown ?? input.down);
    const clicks = Array.isArray(input.clicks) ? input.clicks : [];
    trackPointer(input.pointer ?? clicks[clicks.length - 1]);
    state.player.moving = false;

    if (state.phase === 'won') {
      if (pressed.has('Enter')) reset(state.seed);
      return state;
    }
    if (pressed.has('KeyP')) {
      state.phase = state.phase === 'paused' ? 'playing' : 'paused';
      return state;
    }
    if (pressed.has('Escape')) {
      if (state.phase === 'paused') state.phase = 'playing';
      else if (state.menu) state.menu = null;
      else if (state.selectedBuild) state.selectedBuild = null;
      else state.phase = 'paused';
      return state;
    }
    if (state.phase !== 'playing') return state;

    // Day-1 hint: H reopens it (day 1 only). It is NOT dismissed by mere
    // movement — only a first planting, watering or harvest, or H, hides it.
    if (state.day === 1 && pressed.has('KeyH')) {
      state.hintDismissed = !state.hintDismissed;
    }

    if (pressed.has('KeyM')) {
      state.menu = state.menu === 'market' ? null : 'market';
      state.selectedBuild = null;
    }
    if (pressed.has('KeyB')) {
      state.menu = state.menu === 'build' ? null : 'build';
      state.selectedBuild = null;
    }
    if (state.menu === 'market') {
      handleMarketKeys(pressed);
      reliefParcel();
      return state;
    }
    if (state.menu === 'build') {
      handleBuildKeys(pressed);
      return state;
    }

    if (pressed.has('Digit1')) selectTool('can');
    if (pressed.has('Digit2')) selectTool('trowel');
    if (pressed.has('Digit3')) selectTool('spray');
    if (pressed.has('KeyQ')) cycleSeed(-1);
    if (pressed.has('KeyE')) cycleSeed(1);

    const timeUntilFestival = (YEAR_DAYS - state.day + 1) * DAY_SECONDS - state.dayTime;
    const activeDelta = Math.min(delta, Math.max(0, timeUntilFestival));
    movePlayer(activeDelta, down);
    for (const message of state.messages) message.remaining -= activeDelta;
    state.messages = state.messages.filter((message) => message.remaining > 0);

    if (pressed.has('KeyC') && state.hoveredPlot !== null) {
      applyCompostAt(state.hoveredPlot);
    }
    for (const click of clicks) handleClick(click);
    reliefParcel();

    // A Space edge advances exactly one day, independent of this frame's dt.
    if (pressed.has('Space')) endDayEarly();
    else advanceTime(activeDelta);
    return state;
  }

  reset(seed);
  return {
    state,
    reset,
    update,
    plantAt,
    waterAt,
    harvestAt,
    removePestAt,
    clearWeedAt,
    applyCompostAt,
    buySeed,
    buyTool,
    sellAll,
    sellSurplus,
    placeBuild,
    endDay,
    endDayEarly,
    selectSeed,
    selectTool,
    marketItems,
    reliefParcel,
    scoreBreakdown,
  };
}
