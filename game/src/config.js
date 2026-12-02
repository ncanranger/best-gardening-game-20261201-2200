// VERDANTIDE tuning: every number the garden runs on lives here, so no
// magic numbers hide in the rules or the renderer. Each crop carries a leaf
// colour and a ripe-draw shape, so the renderer can tell a pumpkin from a
// tomato at a glance.
export const DEFAULT_SEED = 7;
export const DAY_SECONDS = 60;
export const SEASON_DAYS = 7;
export const YEAR_DAYS = 28;

export const GRID_COLS = 6;
export const GRID_ROWS = 4;
export const PLOT_SIZE = 104;
export const PLOT_GAP = 16;
export const PLOT_PITCH = PLOT_SIZE + PLOT_GAP;

// Logical canvas is 1280x800. The beds sit centre-left: a seed panel lives on
// the left, orders on the right, the calendar on top, the log at the bottom.
export const WORLD = Object.freeze({
  width: 1280,
  height: 800,
  cols: GRID_COLS,
  rows: GRID_ROWS,
  plotSize: PLOT_SIZE,
  plotGap: PLOT_GAP,
  plotPitch: PLOT_PITCH,
  originX: 250,
  originY: 170,
  fencePadding: 30,
});

export const PLAYER = Object.freeze({
  name: 'Wren',
  speed: 190,
  radius: 11,
  interactRange: PLOT_PITCH * 1.6,
  sprayRange: PLOT_PITCH * 2,
  canColor: '#c6a14b',
  shirtColor: '#789a73',
  hatColor: '#d8bb80',
});

export const SEASONS = Object.freeze([
  Object.freeze({ id: 'spring', name: 'Spring', color: '#8fb573', startDay: 1, endDay: 7 }),
  Object.freeze({ id: 'summer', name: 'Summer', color: '#e0a83c', startDay: 8, endDay: 14 }),
  Object.freeze({ id: 'autumn', name: 'Autumn', color: '#c97e3f', startDay: 15, endDay: 21 }),
  Object.freeze({ id: 'winter', name: 'Winter', color: '#8fa8c7', startDay: 22, endDay: 28 }),
]);

// Equal-probability weather tables, one per season.
export const WEATHER = Object.freeze({
  spring: Object.freeze(['sunny', 'rain']),
  summer: Object.freeze(['sunny', 'rain', 'storm']),
  autumn: Object.freeze(['wind', 'rain', 'sunny']),
  winter: Object.freeze(['frost', 'sunny']),
});

export const WEATHER_LABEL = Object.freeze({
  sunny: 'Sunny',
  rain: 'Rain',
  wind: 'Wind',
  storm: 'Storm',
  frost: 'Frost',
});

export const PRICES = Object.freeze({
  startingCoins: 40,
  seedRatio: 0.5,
  minimumFactor: 0.8,
  maximumFactor: 1.3,
});

// Crop catalogue. `shape` is how the ripe crop is drawn —
// round | tall | head | pod | leafy | berry — and `sprout` is the young
// plant's silhouette — twin | feather | rosette | broad | blades | trio |
// tendril. Hybrids (isHybrid) are never sold as seed; they only appear
// through cross-breeding two ripe neighbours.
const KNOWN_SHAPES = new Set(['round', 'tall', 'head', 'pod', 'leafy', 'berry']);
const KNOWN_SPROUTS = new Set(['twin', 'feather', 'rosette', 'broad', 'blades', 'trio', 'tendril']);

const cropCatalog = [
  { id: 'tomato', name: 'Tomato', growDays: 3, waterNeed: 60, season: 'summer', sellPrice: 14, hardy: false, isHybrid: false, color: '#df604c', leaf: '#5d8a4a', shape: 'round', sprout: 'twin' },
  { id: 'carrot', name: 'Carrot', growDays: 3, waterNeed: 40, season: 'spring', sellPrice: 9, hardy: true, isHybrid: false, color: '#ed9848', leaf: '#6fa055', shape: 'tall', sprout: 'feather' },
  { id: 'lettuce', name: 'Lettuce', growDays: 2, waterNeed: 50, season: 'spring', sellPrice: 7, hardy: false, isHybrid: false, color: '#91bd67', leaf: '#7fae5e', shape: 'leafy', sprout: 'rosette' },
  { id: 'pumpkin', name: 'Pumpkin', growDays: 6, waterNeed: 70, season: 'autumn', sellPrice: 30, hardy: false, isHybrid: false, color: '#d68139', leaf: '#5d8a4a', shape: 'round', sprout: 'broad' },
  { id: 'corn', name: 'Corn', growDays: 4, waterNeed: 60, season: 'summer', sellPrice: 16, hardy: false, isHybrid: false, color: '#e8c45b', leaf: '#6fa055', shape: 'tall', sprout: 'blades' },
  { id: 'strawberry', name: 'Strawberry', growDays: 4, waterNeed: 55, season: 'spring', sellPrice: 18, hardy: false, isHybrid: false, color: '#df6280', leaf: '#5d8a4a', shape: 'berry', sprout: 'trio' },
  { id: 'pepper', name: 'Pepper', growDays: 4, waterNeed: 60, season: 'summer', sellPrice: 15, hardy: false, isHybrid: false, color: '#ce5748', leaf: '#5d8a4a', shape: 'pod', sprout: 'twin' },
  { id: 'potato', name: 'Potato', growDays: 3, waterNeed: 45, season: 'autumn', sellPrice: 10, hardy: true, isHybrid: false, color: '#b7966b', leaf: '#6fa055', shape: 'round', sprout: 'trio' },
  { id: 'sunflower', name: 'Sunflower', growDays: 3, waterNeed: 40, season: 'summer', sellPrice: 12, hardy: false, isHybrid: false, color: '#efca58', leaf: '#5d8a4a', shape: 'head', sprout: 'blades' },
  { id: 'bean', name: 'Bean', growDays: 2, waterNeed: 45, season: 'summer', sellPrice: 8, hardy: false, isHybrid: false, color: '#80a75c', leaf: '#6fa055', shape: 'pod', sprout: 'tendril' },
  { id: 'cabbage', name: 'Cabbage', growDays: 5, waterNeed: 50, season: 'autumn', sellPrice: 13, hardy: true, isHybrid: false, color: '#a3b985', leaf: '#8fae6a', shape: 'leafy', sprout: 'rosette' },
  { id: 'eggplant', name: 'Eggplant', growDays: 5, waterNeed: 65, season: 'summer', sellPrice: 17, hardy: false, isHybrid: false, color: '#82619b', leaf: '#5d8a4a', shape: 'pod', sprout: 'broad' },
  { id: 'emberTomato', name: 'Ember Tomato', growDays: 4, waterNeed: 60, season: 'summer', sellPrice: 40, hardy: false, isHybrid: true, color: '#f28b46', leaf: '#5d8a4a', shape: 'round', sprout: 'twin' },
  { id: 'goldenRoot', name: 'Golden Root', growDays: 3, waterNeed: 43, season: 'autumn', sellPrice: 28, hardy: false, isHybrid: true, color: '#e7c264', leaf: '#6fa055', shape: 'tall', sprout: 'feather' },
  { id: 'berryLeaf', name: 'Berry Leaf', growDays: 3, waterNeed: 53, season: 'spring', sellPrice: 26, hardy: false, isHybrid: true, color: '#d58ca3', leaf: '#7fae5e', shape: 'berry', sprout: 'trio' },
  { id: 'sunMaize', name: 'Sun Maize', growDays: 4, waterNeed: 50, season: 'summer', sellPrice: 34, hardy: false, isHybrid: true, color: '#f3d66a', leaf: '#6fa055', shape: 'tall', sprout: 'blades' },
  { id: 'giantGourd', name: 'Giant Gourd', growDays: 6, waterNeed: 60, season: 'autumn', sellPrice: 60, hardy: false, isHybrid: true, color: '#d9a253', leaf: '#5d8a4a', shape: 'round', sprout: 'broad' },
  { id: 'fireBean', name: 'Fire Bean', growDays: 3, waterNeed: 53, season: 'summer', sellPrice: 30, hardy: false, isHybrid: true, color: '#e87750', leaf: '#6fa055', shape: 'pod', sprout: 'tendril' },
  { id: 'purpleNight', name: 'Purple Night', growDays: 5, waterNeed: 63, season: 'summer', sellPrice: 38, hardy: false, isHybrid: true, color: '#a27ab6', leaf: '#5d8a4a', shape: 'pod', sprout: 'broad' },
  { id: 'skyBean', name: 'Sky Bean', growDays: 3, waterNeed: 43, season: 'summer', sellPrice: 24, hardy: false, isHybrid: true, color: '#84bec4', leaf: '#6fa055', shape: 'pod', sprout: 'tendril' },
];

// Build the frozen CROPS map, validating every entry as it is registered:
// unknown draw shapes or sprouts fail loudly here, at load time, instead of
// silently drawing nothing in the middle of a game.
function buildCropMap(entries) {
  const map = {};
  for (const entry of entries) {
    if (!KNOWN_SHAPES.has(entry.shape)) throw new Error(`Unknown crop shape for ${entry.id}: ${entry.shape}`);
    if (!KNOWN_SPROUTS.has(entry.sprout)) throw new Error(`Unknown crop sprout for ${entry.id}: ${entry.sprout}`);
    if (entry.growDays < 1 || entry.waterNeed < 1 || entry.sellPrice < 1) {
      throw new Error(`Invalid tuning numbers for crop ${entry.id}`);
    }
    map[entry.id] = Object.freeze({
      ...entry,
      seedPrice: Math.max(1, Math.round(entry.sellPrice * PRICES.seedRatio)),
    });
  }
  return Object.freeze(map);
}

export const CROPS = buildCropMap(cropCatalog);

export const CROP_IDS = Object.freeze(Object.keys(CROPS));
export const BASE_CROP_IDS = Object.freeze(CROP_IDS.filter((id) => !CROPS[id].isHybrid));

// Cross-breeding table: two different ripe neighbours can yield a hybrid.
export const HYBRID_PAIRS = Object.freeze([
  Object.freeze({ parents: Object.freeze(['tomato', 'pepper']), result: 'emberTomato' }),
  Object.freeze({ parents: Object.freeze(['carrot', 'potato']), result: 'goldenRoot' }),
  Object.freeze({ parents: Object.freeze(['strawberry', 'lettuce']), result: 'berryLeaf' }),
  Object.freeze({ parents: Object.freeze(['corn', 'sunflower']), result: 'sunMaize' }),
  Object.freeze({ parents: Object.freeze(['pumpkin', 'cabbage']), result: 'giantGourd' }),
  Object.freeze({ parents: Object.freeze(['bean', 'pepper']), result: 'fireBean' }),
  Object.freeze({ parents: Object.freeze(['eggplant', 'tomato']), result: 'purpleNight' }),
  Object.freeze({ parents: Object.freeze(['sunflower', 'bean']), result: 'skyBean' }),
]);

export const START_SEEDS = Object.freeze({ tomato: 3, carrot: 3, lettuce: 3, bean: 2 });

export const TOOLS = Object.freeze({
  can: Object.freeze({ id: 'can', name: 'Watering Can', key: '1', description: 'Water plots. Brass waters three at once.' }),
  trowel: Object.freeze({ id: 'trowel', name: 'Trowel', key: '2', description: 'Plant seeds, harvest ripe crops, clear weeds.' }),
  spray: Object.freeze({ id: 'spray', name: 'Spray', key: '3', cost: 40, description: 'Remove a pest from two plots away.' }),
});

export const BUILDS = Object.freeze({
  compostBin: Object.freeze({ id: 'compostBin', name: 'Compost Bin', cost: 60, key: '1', allowsCrop: false, description: 'Each dawn eats one neighbouring weed and feeds nearby soil.' }),
  scarecrow: Object.freeze({ id: 'scarecrow', name: 'Scarecrow', cost: 50, key: '2', allowsCrop: false, description: 'Halves pest spawns within two plots.' }),
  sprinkler: Object.freeze({ id: 'sprinkler', name: 'Golden Sprinkler', cost: 200, key: '3', allowsCrop: false, description: 'Waters its 3×3 neighbourhood every dawn.' }),
  coldFrame: Object.freeze({ id: 'coldFrame', name: 'Cold Frame', cost: 90, key: '4', allowsCrop: true, description: 'Shelter one bed: crops inside survive winter and frost.' }),
  beehive: Object.freeze({ id: 'beehive', name: 'Beehive', cost: 110, key: '5', allowsCrop: false, description: 'Neighbours grow faster; +5 honey coins each dawn.' }),
  fence: Object.freeze({ id: 'fence', name: 'Prize Fence', cost: 30, key: '6', allowsCrop: false, description: '+1 score per finished day. At most four.' }),
});

export const BUILD_IDS = Object.freeze(Object.keys(BUILDS));

export const ORDERS = Object.freeze({
  activeCount: 3,
  minimumQuantity: 2,
  maximumQuantity: 4,
  minimumDeadlineDays: 3,
  maximumDeadlineDays: 6,
  payMultiplier: 3,
});

export const PEST_TYPES = Object.freeze(['aphid', 'slug', 'snail']);
export const PEST_LABEL = Object.freeze({ aphid: 'Aphid', slug: 'Slug', snail: 'Snail' });

export const SCORE = Object.freeze({ harvest: 5, hybrid: 50, order: 100, day: 10, fence: 1 });
export const MARKET_PAGE_SIZE = 12; // all 12 crops on one page — no hidden seeds

export const TUNING = Object.freeze({
  initialMoisture: 45,
  initialFertility: 3,
  maximumMoisture: 100,
  maximumFertility: 3,
  maximumHealth: 100,
  dailyDrying: 12,
  summerDrying: 24,
  wateringAmount: 45,
  sprinklerAmount: 30,
  rainAmount: 50,
  stormAmount: 30,
  stormDamageChance: 0.2,
  stormDamage: 30,
  frostDamage: 20,
  pestDamage: 10,
  minimumPests: 0,
  maximumPests: 2,
  scarecrowRadius: 2,
  scarecrowSpawnMultiplier: 0.5,
  ladybugChance: 0.25,
  hybridChance: 0.35,
  beeGrowthBonus: 0.5,
  honeyCoins: 5,
  weedCompost: 1,
  maximumFences: 4,
  pestHitRadius: 12,
  messageSeconds: 6,
  maximumMessages: 6,
});

export const CONTROLS = Object.freeze({
  movement: 'WASD / arrows',
  tools: '1 can · 2 trowel · 3 spray',
  seeds: 'Q / E',
  build: 'B, then 1–6, then click an empty plot',
  market: 'M · 1–9 / 0 buy · Q / E pages · X sell all',
  toolPurchases: 'Market: U brass can (120c) · R spray (40c)',
  compost: 'Hover a plot and press C',
  nextDay: 'Space',
  pause: 'P / Esc',
  restart: 'Enter after the Harvest Festival',
});
