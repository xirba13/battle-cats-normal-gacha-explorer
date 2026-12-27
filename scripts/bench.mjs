// Path-search benchmark (not part of `pnpm test`):  node scripts/bench.mjs
// Prints how fast the quick answer arrives, whether the final one is proven
// optimal within the time budget, and how many partial paths it explored.
// Base banner as the app defaults it (Normal+ when it's picked).
import { DEFAULTS, findPaths } from "../src/engine/search.js";
import { baseBannerId, pathRewards } from "../src/derive.js";
import { PRIORITIES } from "../src/urlstate.js";

const SEED = 3141592653;
const SCENARIOS = [
  ["Dark Catseye: 100 normal / 10 Lucky / 10 Lucky G", ["np", "ce", "lt", "ltg"], { normal: 100, lucky: 10, luckyG: 10 }, ["dark-catseye"], 325745723, ""],
  ["long plan: 600 normal", ["np", "ce"], { normal: 600 }, ["dark-catseye"]],
  ["long mixed plan: 1000 normal / 1000 lucky", ["np", "ce", "lt"], { normal: 1000, lucky: 1000 }, ["dark-catseye"], 654738322, ""],
  ["typical: Catseye + Lucky, 30 normal / 10 lucky", ["ce", "lt"], { normal: 30, lucky: 10 }, ["dark-catseye", "uber-rare-catseye"]],
  ["medium: 4 banners, 100 normal / 30 lucky", ["np", "cf", "ce", "lt"], { normal: 100, lucky: 30 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "treasure-radar"]],
  ["two ticket kinds, big: 200 normal / 50 lucky", ["np", "cf", "ce", "lt"], { normal: 200, lucky: 50 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "treasure-radar"]],
  ["all 5, 50 / 15 / 15", ["np", "cf", "ce", "lt", "ltg"], { normal: 50, lucky: 15, luckyG: 15 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "catamin-c", "1m-xp"]],
  ["all 5, 100 / 30 / 30", ["np", "cf", "ce", "lt", "ltg"], { normal: 100, lucky: 30, luckyG: 30 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "catamin-c", "1m-xp"]],
  ["heavy: all 5, 200 / 50 / 50", ["np", "cf", "ce", "lt", "ltg"], { normal: 200, lucky: 50, luckyG: 50 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "catamin-c", "1m-xp"]],
  ["deep: Catseye only, 1500 normal", ["ce"], { normal: 1500 }, ["dark-catseye", "uber-rare-catseye"]],
  ["deep: 4 banners, 1500 normal / 300 lucky", ["np", "cf", "ce", "lt"], { normal: 1500, lucky: 300 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "treasure-radar"]],
  ["extreme: all 5, 9999 / 9999 / 9999", ["np", "cf", "ce", "lt", "ltg"], { normal: 9999, lucky: 9999, luckyG: 9999 }, ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "catamin-c", "1m-xp"]],
];

const budget = Number(process.argv[2]) || DEFAULTS.timeBudgetMs;
const priority = PRIORITIES.includes(process.argv[3]) ? process.argv[3] : PRIORITIES[0];
console.log("Preference:", priority);
for (const [name, bannerIds, tickets, targets, seed = SEED, lastItem = "cat-energy"] of SCENARIOS) {
  const t0 = performance.now();
  let quickMs = null;
  let quick = null;
  const res = findPaths(
    {
      seed, lastItem, bannerIds, tickets, targets,
      baseBannerId: baseBannerId({ banners: bannerIds, base: "" }), priority,
    },
    {
      timeBudgetMs: budget,
      onUpdate: (r) => {
        if (quickMs === null) {
          quickMs = performance.now() - t0;
          quick = r.paths[0]?.appearances ?? 0;
        }
      },
    }
  );
  const best = res.paths[0];
  if (res.paths.some((p) => !p.verified)) throw new Error(`Invalid plan in ${name}`);
  console.log(
    `${name}\n  first answer ${quickMs?.toFixed(0) ?? "-"} ms (${quick ?? "-"} appearances) | final ${res.stats.ms} ms, ` +
      `${res.exact ? "PROVEN optimal" : "best found (" + res.stats.phase + ")"}: ${best?.appearances ?? 0} appearances, ` +
      `tickets ${best ? `${best.tickets.normal}/${best.tickets.lucky}/${best.tickets.luckyG}` : "-"} | ` +
      `${res.stats.labels} partial paths` + (res.stats.entries ? `, ${res.stats.entries} prefixes checked` : "")
  );
  if (best) {
    const { normal } = pathRewards(best.steps);
    const { runs, trackSwitches, duplicates, skippedRows, offBase, detours } = best.ease;
    console.log(`  base draws ${best.tickets.normal - offBase} | detours ${detours} | steps ${runs} ` +
      `(${runs - 1} banner changes) | track switches ${trackSwitches} | duplicates ${duplicates} | skipped rows ${skippedRows} | NP ${normal.np} | Rare Tickets ${normal.rareTickets}`);
  }
}
