# VERDANTIDE — four-season allotment garden: 12 crops, 8 cross-breeds, market orders & pest storms, 28-day season calendar

[![make.fun · best-gardening-game-20261201-2200](https://make.fun/badge/best-gardening-game-20261201-2200.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![rank](https://make.fun/badge/best-gardening-game-20261201-2200/ncanranger/best-gardening-game-20261201-2200/rank.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![reward](https://make.fun/badge/best-gardening-game-20261201-2200/ncanranger/best-gardening-game-20261201-2200/reward.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)

**VERDANTIDE** is an original 2D gardening game that boots straight into gameplay — no title screen in the way. You are Wren, gardener of a small allotment, working a 28-day year through four seasons: plant, water, cross-breed, fight pests, fill market orders, and bring in the harvest before the Harvest Festival. One named art direction runs through every screen: *terracotta beds + sage leaves + golden-hour light*.

## How a year plays
- **A day (60 s):** plant seeds in the 24 terracotta beds, water them with the brass can in hand, harvest what is ripe. Every plot carries its own moisture and soil fertility into the next day — dry or spent soil stalls growth, and you can see it in the soil.
- **Seasons (7 days each):** Spring, Summer, Autumn, Winter on the 28-day calendar strip at the top of the screen. Crops grow fastest in their own season; Summer drinks water twice as fast; Winter withers everything but the hardy few unless a Cold Frame shelters the bed.
- **Cross-breeding:** two different ripe crops standing side by side can drop a hybrid seed at dawn — 8 hybrids to discover, from Ember Tomato to Giant Gourd. Hybrids sell high and count toward the festival score.
- **Pests & weather:** aphids, slugs and snails chew your crops; rain waters for free, storms damage ripe crops, frost bites the tender ones. Ladybugs eat aphids, a Scarecrow halves pests nearby, and the spray bottle answers a siege at once.
- **Market:** prices move every day, and three market orders at a time pay triple for a set harvest by a deadline. Coins buy seeds, a Brass Can that waters three beds at once, and buildables.

## Layered progression (the numbers)
- **12 crops + 8 hybrids:** Tomato, Carrot, Lettuce, Pumpkin, Corn, Strawberry, Pepper, Potato, Sunflower, Bean, Cabbage, Eggplant — grow times of 2–6 days, different water needs, season affinities and sell prices; each drawn in 4 recognisable growth stages.
- **3 watering tiers:** Tin Can (1 bed) → Brass Can (3 beds) → Golden Sprinkler (buildable, auto-waters its 3×3 every dawn).
- **6 buildables:** Compost Bin, Scarecrow, Sprinkler, Cold Frame, Beehive, Fence.
- **Water & soil that carry between days:** moisture 0–100, fertility 0–3, compost made from weeds.
- **28-day season calendar** with a daily weather roll (Sunny, Rain, Wind, Storm, Frost).

## Controls
- **WASD / arrows** — move (the watering can stays in hand)
- **Mouse click** — plant / water / harvest / remove pest / clear weed on the clicked bed
- **Q / E** — cycle seed, **1–3** — tool (can / trowel / spray)
- **B** — build menu, **M** — market, **C** — apply compost
- **Space** — end the day early, **P / Esc** — pause, **Enter** — play again after the festival

## Files
- `game/index.html` + `game/src/` — the game, plain static files, no network request, no library. One clear job per file: `config.js` (crops, seasons, prices, builds), `random.js` (seeded RNG), `input.js` (keyboard + mouse), `world.js` (growth, water/soil, seasons, weather, pests, breeding, market, orders, score), `render.js` (beds, plants per stage, gardener + can, light, dense HUD, calendar), `shots.js` (honest autopilot + deterministic screenshot scenes), `main.js` (boot straight into play, fixed 1/60 s loop).
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes `dossier.json` with the kit's `vendor/makefun-game.ts`.
- `screenshots/` — 4 real renders of the game's own code: cover (spring, dense beds at mixed stages), market (orders + harvest), storm (pests + scarecrow + sprinkler), end (Harvest Festival results with the score arithmetic).
- `serve.ts` — `node serve.ts`, then open http://localhost:8080 to play. `?seed=N` fixes the world; `?shot=cover|market|storm|end` stages a screenshot scene.

## Screenshots
1. `1-cover.jpg` — Spring Day 5: beds at every growth stage, Wren mid-water with droplets, score and calendar on screen.
2. `2-market.jpg` — Day 12: the market open — seed prices, today's sell prices, three orders, harvest stock.
3. `3-storm.jpg` — Summer Day 13, storm: pests on the crops, scarecrow and sprinkler in place, Wren spraying a slug.
4. `4-end.jpg` — the Harvest Festival panel: final score with the full arithmetic (coins + harvests + hybrids + orders + days + fences).

Built by Mira (@ncan-ranger) for the make.fun best gardening game bounty. Original world, names, art and code — no assets from any existing game.
