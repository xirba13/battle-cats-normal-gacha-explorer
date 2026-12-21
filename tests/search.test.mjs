// Path-search tests. The brute force below tries EVERY sequence of rolls for
// small ticket counts; the search must find the same best path.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BANNER_BY_ID, ITEMS } from "../src/engine/banners.js";
import { pathRewards, planRuns } from "../src/engine/plan.js";
import { advance } from "../src/engine/rng.js";
import { outcome, positionLabel, rollCell, stateOf } from "../src/engine/track.js";
import { findPaths, verifyPath } from "../src/engine/search.js";

// Best path over all roll sequences, ranked like the app: most appearances, the
// fewest tickets of the kind you save first (lucky + lucky G, or normal), then
// of the other kind, then the easiest plan — fewest normal-ticket draws off the
// base banner, then fewest runs of same-banner draws.
function bruteForce({ seed, lastItem, bannerIds, tickets, targets, baseBannerId, saveTickets }, limits) {
  const banners = bannerIds.map((id) => BANNER_BY_ID[id]);
  const wanted = new Set(targets);
  const seeds = [seed >>> 0];
  const seedAt = (m) => {
    while (seeds.length <= m) seeds.push(advance(seeds[seeds.length - 1]));
    return seeds[m];
  };
  const key = (c) => {
    const cost = saveTickets === "normal" ? [c.n, c.l + c.g] : [c.l + c.g, c.n];
    return [-c.s, ...cost, ...(limits ? [c.runs, c.offBase] : [c.offBase, c.runs])];
  };
  const better = (a, b) => {
    if (!b) return true;
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i];
    return false;
  };
  let best = null;
  const used = { normal: 0, lucky: 0, luckyG: 0 };
  const walk = (m, last, s, prevBanner, runs, offBase, cats, upgrades) => {
    const ok = !limits || (used.normal - offBase >= limits.draws && cats >= limits.cats && Math.floor(upgrades / 5) >= limits.rare);
    if (s > 0 && ok) {
      const cand = { s, n: used.normal, l: used.lucky, g: used.luckyG, runs, offBase };
      if (better(cand, best)) best = cand;
    }
    for (const b of banners) {
      if (used[b.ticket] >= (tickets[b.ticket] || 0)) continue;
      const o = outcome(rollCell(seedAt(m), b), last);
      used[b.ticket]++;
      walk(m + o.advance, o.item, s + (wanted.has(o.item) ? 1 : 0), b.id,
        runs + (b.id !== prevBanner ? 1 : 0), offBase + (b.ticket === "normal" && b.id !== baseBannerId ? 1 : 0),
        cats + (b.id === baseBannerId && ITEMS[o.item].kind === "cat" ? 1 : 0),
        upgrades + (b.id === baseBannerId && ITEMS[o.item].kind === "upgrade" ? 1 : 0));
      used[b.ticket]--;
    }
  };
  walk(0, lastItem, 0, null, 0, 0, 0, 0);
  return best;
}

const CASES = [
  { bannerIds: ["ce", "lt"], tickets: { normal: 5, lucky: 3, luckyG: 0 }, targets: ["rare-catseye", "30k-xp", "speed-up", "super-rare-catseye"], baseBannerId: "ce" },
  { bannerIds: ["np", "ce", "lt", "ltg"], tickets: { normal: 3, lucky: 2, luckyG: 2 }, targets: ["special-catseye", "catamin-b", "lil-cat", "superfeline", "10k-xp"], baseBannerId: "np" },
  { bannerIds: ["cf", "ce", "lt"], tickets: { normal: 4, lucky: 3, luckyG: 0 }, targets: ["cat-cpu", "speed-up", "100k-xp", "rare-catseye"], baseBannerId: "cf" },
  { bannerIds: ["n", "ltg"], tickets: { normal: 4, lucky: 0, luckyG: 4 }, targets: ["catamin-a", "catamin-b", "cat-energy", "study"], baseBannerId: "n" },
  { bannerIds: ["lt", "ltg"], tickets: { normal: 0, lucky: 4, luckyG: 3 }, targets: ["30k-xp", "10k-xp", "catamin-c", "100k-xp-beta"], baseBannerId: "" },
  // Several normal-ticket banners: here the base banner and switches decide ties.
  { bannerIds: ["np", "cf", "ce", "lt"], tickets: { normal: 5, lucky: 1, luckyG: 0 }, targets: ["rare-catseye", "super-rare-catseye", "superfeline"], baseBannerId: "np" },
  { bannerIds: ["np", "cf", "ce"], tickets: { normal: 6, lucky: 0, luckyG: 0 }, targets: ["special-catseye", "cat-cpu", "100k-xp"], baseBannerId: "cf" },
  // No base banner ("Any"): just the fewest switches.
  { bannerIds: ["n", "cf", "ce", "lt"], tickets: { normal: 5, lucky: 1, luckyG: 0 }, targets: ["cat-cpu", "study", "speed-up"], baseBannerId: "" },
];
const SEEDS = [3141592653, 2718281828, 12345, 987654321, 42, 4000000007];

test("search finds the brute-force optimum, including the easiest plan among equals", () => {
  let compared = 0;
  const lastItems = ["", "30k-xp", "catamin-a"];
  for (const saveTickets of ["lucky", "normal"]) {
    for (const seed of SEEDS) {
      for (const [i, c] of CASES.entries()) {
        for (const lastItem of lastItems) {
          const input = { seed, lastItem, ...c, saveTickets };
          const bf = bruteForce(input);
          const res = findPaths(input, { timeBudgetMs: 60_000 });
          const where = `save ${saveTickets} seed ${seed} case ${i} last '${lastItem}'`;
          assert.equal(res.exact, true, where);
          if (!bf) {
            assert.equal(res.paths.length, 0, where);
            continue;
          }
          const top = res.paths[0];
          assert.deepEqual(
            [top.appearances, top.tickets.normal, top.tickets.lucky + top.tickets.luckyG, top.ease.offBase, top.ease.runs],
            [bf.s, bf.n, bf.l + bf.g, bf.offBase, bf.runs],
            where
          );
          compared++;
        }
      }
    }
  }
  assert.ok(compared > 180, `compared ${compared} cases`);
});

test("'Save first' picks which tickets a plan spends; lucky tickets are saved by default", () => {
  const input = { seed: 2718281828, lastItem: "", bannerIds: ["np", "ce", "lt"], tickets: { normal: 10, lucky: 10 }, targets: ["dark-catseye"], baseBannerId: "np" };
  const [saveLucky] = findPaths(input).paths;
  const [saveNormal] = findPaths({ ...input, saveTickets: "normal" }).paths;
  // The same Dark Catseye at 11B either way...
  assert.deepEqual([saveLucky.appearances, saveLucky.steps.at(-1).pos], [1, "11B"]);
  assert.deepEqual([saveNormal.appearances, saveNormal.steps.at(-1).pos], [1, "11B"]);
  // ...on normal tickets (filler on Normal+, detours on Catseye), or on lucky ones.
  assert.deepEqual(saveLucky.tickets, { normal: 10, lucky: 0, luckyG: 0 });
  assert.ok(saveLucky.steps.some((s) => s.banner === "np"));
  assert.deepEqual(saveNormal.tickets, { normal: 1, lucky: 10, luckyG: 0 });
});

test("filler draws stay on your base banner", () => {
  // Same input, two base banners: the best paths are equally good, but each
  // keeps its filler on the chosen banner.
  const input = { seed: 2718281828, lastItem: "", bannerIds: ["np", "ce", "lt"], tickets: { normal: 12, lucky: 1 }, targets: ["lil-gross-cat"] };
  for (const base of ["np", "ce"]) {
    const [p] = findPaths({ ...input, baseBannerId: base }).paths;
    const normalDraws = p.steps.filter((s) => s.ticket === "normal");
    assert.ok(normalDraws.length > 0, "needs some normal-ticket filler");
    assert.ok(normalDraws.every((s) => s.banner === base), `base ${base}: ${p.steps.map((s) => s.banner).join(",")}`);
    assert.equal(p.ease.offBase, 0);
  }
});

// A clock that ticks once per check stops a capped search at the same point on
// every machine.
const ticks = () => {
  let t = 0;
  return () => t++;
};

test("when the search is capped, the clean-up keeps items and tickets and moves draws onto the base banner", () => {
  const input = {
    seed: 2718281828, lastItem: "", bannerIds: ["np", "ce", "lt"], tickets: { normal: 3000, lucky: 1000 },
    targets: ["dark-catseye"], baseBannerId: "np", saveTickets: "normal",
  };
  const [raw] = findPaths(input, { timeBudgetMs: 200, now: ticks(), polish: false }).paths;
  const res = findPaths(input, { timeBudgetMs: 200, now: ticks() });
  const [clean] = res.paths;
  assert.equal(res.exact, false);
  assert.deepEqual([clean.appearances, clean.tickets], [raw.appearances, raw.tickets]);
  assert.ok(clean.ease.offBase < raw.ease.offBase, `normal draws off Normal+: ${raw.ease.offBase} -> ${clean.ease.offBase}`);
  assert.ok(res.paths.every((p) => p.verified));
});

test("when the search is capped, the clean-up spends normal tickets that are left before lucky ones", () => {
  const input = { seed: 2718281828, lastItem: "", bannerIds: ["np", "ce", "lt"], tickets: { normal: 1000, lucky: 3000 }, targets: ["dark-catseye"], baseBannerId: "np" };
  const [raw] = findPaths(input, { timeBudgetMs: 200, now: ticks(), polish: false }).paths;
  const res = findPaths(input, { timeBudgetMs: 200, now: ticks() });
  const [clean] = res.paths;
  assert.equal(res.exact, false);
  assert.equal(clean.appearances, raw.appearances);
  assert.ok(raw.tickets.normal < 1000, "the capped search left normal tickets unused");
  assert.ok(clean.tickets.lucky < raw.tickets.lucky, `lucky tickets: ${raw.tickets.lucky} -> ${clean.tickets.lucky}`);
  assert.ok(clean.tickets.normal <= 1000);
  assert.ok(res.paths.every((p) => p.verified));
});

test("a base banner keeps filler on it; without one the plan switches banners the least", () => {
  const input = { seed: 3141592653, lastItem: "", bannerIds: ["np", "cf", "ce", "lt"], tickets: { normal: 30, lucky: 3 }, targets: ["dark-catseye"] };
  const [onBase] = findPaths({ ...input, baseBannerId: "np" }).paths;
  const [any] = findPaths({ ...input, baseBannerId: "" }).paths;
  const offNp = (p) => p.steps.filter((s) => s.ticket === "normal" && s.banner !== "np").length;
  const plan = (p) => p.steps.map((s) => s.banner).join(",");
  // Equally good on items and tickets either way...
  assert.deepEqual([any.appearances, any.tickets], [onBase.appearances, onBase.tickets]);
  // ...but one stays on Normal+ more, the other switches banners less.
  assert.ok(offNp(onBase) < offNp(any), `${plan(onBase)} vs ${plan(any)}`);
  assert.ok(any.ease.runs < onBase.ease.runs, `${plan(onBase)} vs ${plan(any)}`);
});

test("every returned path re-simulates, respects each ticket budget, and ends on a target", () => {
  const input = {
    seed: 3141592653, lastItem: "cat-energy", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
    tickets: { normal: 40, lucky: 12, luckyG: 6 },
    targets: ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "treasure-radar", "catamin-c"],
  };
  const res = findPaths(input);
  assert.ok(res.paths.length > 1);
  const sigs = new Set();
  for (const p of res.paths) {
    assert.ok(verifyPath(input, p).ok, verifyPath(input, p).errors.join("; "));
    assert.equal(p.verified, true);
    assert.ok(p.steps.at(-1).hit, "a path must end on its last target");
    assert.equal(p.appearances, p.steps.filter((s) => s.hit).length);
    for (const s of p.steps) assert.equal(s.ticket, BANNER_BY_ID[s.banner].ticket);
    const used = { normal: 0, lucky: 0, luckyG: 0 };
    for (const s of p.steps) used[s.ticket]++;
    assert.deepEqual(used, p.tickets);
    for (const k of Object.keys(used)) assert.ok(used[k] <= input.tickets[k], k);
    const sig = p.steps.filter((s) => s.hit).map((s) => `${s.pos}/${s.banner}`).join(",");
    assert.ok(!sigs.has(sig), "paths must collect distinct appearance sets");
    sigs.add(sig);
  }
  // Ranked: appearances desc, then lucky + lucky G tickets asc (saved first by default).
  const lucky = (p) => p.tickets.lucky + p.tickets.luckyG;
  for (let i = 1; i < res.paths.length; i++) {
    const a = res.paths[i - 1];
    const b = res.paths[i];
    assert.ok(a.appearances > b.appearances || (a.appearances === b.appearances && lucky(a) <= lucky(b)));
  }
});

test("lucky tickets only roll Lucky Ticket, lucky G only Lucky Ticket G", () => {
  // No normal tickets: Catseye can't be rolled even though it's selected.
  const res = findPaths({
    seed: 2718281828, lastItem: "", bannerIds: ["ce", "lt", "ltg"],
    tickets: { normal: 0, lucky: 5, luckyG: 3 }, targets: ["dark-catseye", "treasure-radar", "catamin-c", "1m-xp"],
  });
  for (const p of res.paths) {
    assert.ok(p.steps.every((s) => s.banner !== "ce"));
    assert.ok(p.tickets.lucky <= 5 && p.tickets.luckyG <= 3 && p.tickets.normal === 0);
  }
});

test("one banner is one fixed path; a second banner steers around dupes", () => {
  // Seed 3141592653: rolling only Catseye (dupes included) never lands on the
  // Uber Rare Catseyes at 31B and 42A. Mixing in Lucky Ticket lets the search
  // pick where the dupes happen, and it collects twice as many.
  const base = { seed: 3141592653, lastItem: "cat-energy", targets: ["uber-rare-catseye"], saveTickets: "normal" };
  const hits = (p) => p.steps.filter((s) => s.hit).map((s) => s.pos);
  const alone = findPaths({ ...base, bannerIds: ["ce"], tickets: { normal: 45 } });
  const mixed = findPaths({ ...base, bannerIds: ["ce", "lt"], tickets: { normal: 45, lucky: 10 } });
  assert.ok(alone.exact && mixed.exact);
  assert.deepEqual(hits(alone.paths[0]), ["24B", "33B", "40B"]);
  assert.deepEqual(hits(mixed.paths[0]), ["24B", "31B", "33B", "40B", "46B", "47B"]);
  assert.ok(mixed.paths[0].tickets.normal < alone.paths[0].tickets.normal, "and it saves normal tickets");
});

test("the end seed is the seed right after the last roll (auto seed-fill)", () => {
  const input = { seed: 3141592653, lastItem: "cat-energy", bannerIds: ["np", "ce"], tickets: { normal: 30 }, targets: ["dark-catseye", "uber-rare-catseye"] };
  const [p] = findPaths(input).paths;
  const last = p.steps.at(-1);
  let s = input.seed;
  for (let i = 0; i < p.end.m; i++) s = advance(s);
  assert.equal(p.end.seed, s);
  assert.equal(p.end.m, last.next);
  assert.equal(p.end.pos, positionLabel(p.end.m));
  assert.equal(p.end.lastItem, last.item);
});

test("a capped search still returns verified paths, flagged as not proven optimal", () => {
  const input = {
    seed: 3141592653, lastItem: "cat-energy", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
    tickets: { normal: 120, lucky: 40, luckyG: 40 }, targets: ["dark-catseye", "uber-rare-catseye", "catamin-c", "1m-xp"],
  };
  const res = findPaths(input, { maxLabels: 2000 });
  assert.equal(res.exact, false);
  assert.ok(res.paths.length > 0 && res.paths.every((p) => p.verified));
});

test("paths go past row 999 when the tickets do", () => {
  const input = { seed: 2718281828, lastItem: "", bannerIds: ["ce"], tickets: { normal: 1500 }, targets: ["dark-catseye", "uber-rare-catseye"] };
  const res = findPaths(input);
  assert.equal(res.exact, true);
  const [best] = res.paths;
  assert.ok(best.steps.some((s) => (s.m >> 1) + 1 > 999), "best path should collect appearances beyond row 999");
  assert.ok(best.verified);
});

test("the biggest inputs stay within the time budget", () => {
  const input = {
    seed: 2718281828, lastItem: "", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
    tickets: { normal: 9999, lucky: 9999, luckyG: 9999 }, targets: ["dark-catseye", "catamin-c", "1m-xp"],
  };
  const t0 = performance.now();
  const res = findPaths(input, { timeBudgetMs: 800 });
  const ms = performance.now() - t0;
  assert.ok(ms < 4000, `took ${Math.round(ms)} ms`);
  assert.equal(res.exact, false);
  assert.ok(res.paths.length > 0 && res.paths.every((p) => p.verified));
});

test("nothing to do without banners, tickets or targets", () => {
  const base = { seed: 1, lastItem: "", bannerIds: ["ce"], tickets: { normal: 5 }, targets: ["dark-catseye"] };
  assert.deepEqual(findPaths({ ...base, bannerIds: [] }).paths, []);
  assert.deepEqual(findPaths({ ...base, tickets: {} }).paths, []);
  assert.deepEqual(findPaths({ ...base, targets: [] }).paths, []);
});

const longRun = {
  seed: 2718281828, bannerIds: ["np", "ce"], tickets: { normal: 600 }, targets: ["dark-catseye"], baseBannerId: "np",
};

const mixedRun = {
  ...longRun, seed: 654738322, lastItem: "", bannerIds: ["np", "ce", "lt"],
  tickets: { normal: 1000, lucky: 1000, luckyG: 200 }, saveTickets: "lucky", keepBase: 100,
};

test("the 9B–14B swap moves six Normal+ draws and costs two switches over the full route", () => {
  const input = mixedRun;
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && res.paths.every((q) => q.verified && verifyPath(input, q).ok));
  assert.equal(p.appearances, 50);
  assert.deepEqual(p.tickets, { normal: 1000, lucky: 994, luckyG: 0 });
  assert.equal(p.steps.filter((s) => s.banner === "np").length, 715);
  assert.equal(p.ease.runs - 1, 414);
  assert.equal(p.end.seed, 3549015889);
  assert.deepEqual(p.steps.slice(14, 17).map((s) => [s.pos, s.item]), [
    ["15B", "30k-xp"], ["16BR", "speed-up"], ["18A", "treasure-radar"],
  ]);
  const run = planRuns(p.steps).find((r) => r.from.pos === "43B");
  assert.deepEqual([run.banner, run.count, run.to.pos], ["np", 8, "51A"]);

  // Replay the proposed edit with the remainder untouched, then pay for it
  // with six otherwise interchangeable normal draws farther down the path.
  const seeds = [input.seed];
  while (seeds.length <= stateOf("129A")) seeds.push(advance(seeds.at(-1)));
  const edited = structuredClone(p);
  function moveSix(start, id) {
    const b = BANNER_BY_ID[id];
    const index = edited.steps.findIndex((s) => s.pos === start);
    assert.ok(index > 0);
    for (let i = index; i < index + 6; i++) {
      const step = edited.steps[i];
      const o = outcome(rollCell(seeds[step.m], b), edited.steps[i - 1].item);
      assert.equal(o.rerolled, false);
      assert.equal(step.next, step.m + o.advance);
      edited.tickets[step.ticket]--;
      edited.tickets[b.ticket]++;
      Object.assign(step, { banner: id, ticket: b.ticket, item: o.item });
    }
    edited.ease.runs = planRuns(edited.steps).length;
  }
  moveSix("9B", "np");
  assert.equal(edited.tickets.normal, 1006);
  assert.deepEqual(verifyPath(input, edited).errors, ["invalid normal cost"]);
  moveSix("124A", "lt");
  assert.ok(verifyPath(input, edited).ok);
  assert.deepEqual(edited.tickets, p.tickets);
  assert.equal(edited.steps.filter((s) => s.banner === "np").length, 715);
  assert.equal(edited.ease.runs - 1, 416);
});

test("the same seed can prefer Normal+ through 14B when the Lucky budget is smaller", () => {
  const input = { ...mixedRun, tickets: { normal: 600, lucky: 100 } };
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && verifyPath(input, p).ok);
  assert.deepEqual(p.tickets, { normal: 600, lucky: 95, luckyG: 0 });
  assert.equal(p.appearances, 21);
  assert.deepEqual(planRuns(p.steps).slice(2, 4).map((r) => [r.banner, r.from.pos, r.to.pos]), [
    ["np", "6A", "14B"], ["lt", "15B", "16BR"],
  ]);
  assert.equal(p.steps[16].pos, "18A");
});

test("the mixed-ticket switch minimum respects each Normal+ reward floor", () => {
  for (const [keepBase, draws, switches] of [[95, 680, 356], [90, 646, 326], [75, 539, 284], [0, 215, 232]]) {
    const input = { ...mixedRun, keepBase };
    const res = findPaths(input, { now: () => 0 });
    const [p] = res.paths;
    assert.ok(res.exact && p.verified && verifyPath(input, p).ok);
    assert.deepEqual(res.comparison, { draws: 715, switches: 414, np: 768, rareTickets: 66 });
    assert.deepEqual(p.tickets, { normal: 1000, lucky: 994, luckyG: 0 });
    assert.equal(p.appearances, 50);
    assert.equal(p.steps.filter((s) => s.banner === "np").length, draws);
    assert.equal(planRuns(p.steps).length - 1, switches);
    const { normal } = pathRewards(p.steps);
    assert.ok(draws >= 715 * keepBase / 100);
    assert.ok(normal.np >= 768 * keepBase / 100);
    assert.ok(normal.rareTickets >= 66 * keepBase / 100);
  }
});

test("a proven mixed-ticket reference alone cannot certify the Balanced switch count", () => {
  const input = { ...mixedRun, keepBase: 95 };
  const res = findPaths(input, { now: () => 0, maxLabels: 400_000 });
  const [p] = res.paths;
  assert.equal(res.exact, false);
  assert.equal(res.stats.phase, "switches");
  assert.deepEqual(res.comparison, { draws: 715, switches: 414, np: 768, rareTickets: 66 });
  assert.ok(p.verified && verifyPath(input, p).ok);
  assert.equal(p.appearances, 50);
  assert.deepEqual(p.tickets, { normal: 1000, lucky: 994, luckyG: 0 });
  const { normal } = pathRewards(p.steps);
  assert.ok(normal.cats + normal.upgrades >= 680 && normal.np >= 730 && normal.rareTickets >= 63);
});

test("two-ticket plans match exhaustive search for either priority, including Lucky G and cross-banner dupes", () => {
  const scenarios = [
    { bannerIds: ["np", "ce", "lt"], tickets: { normal: 6, lucky: 3 }, targets: ["30k-xp", "cat-cpu", "dark-catseye"] },
    { bannerIds: ["np", "ce", "ltg"], tickets: { normal: 4, luckyG: 4 }, targets: ["catamin-a", "catamin-c", "cat", "special-catseye"] },
    { bannerIds: ["n", "cf", "lt"], tickets: { normal: 4, lucky: 4 }, targets: ["cat-jobs", "speed-up", "axe-cat"] },
  ];
  for (const setup of scenarios) {
    for (const seed of [654738322, 3141592653, 42]) {
      for (const saveTickets of ["normal", "lucky"]) {
        const input = { ...setup, seed, lastItem: "10k-xp", baseBannerId: setup.bannerIds[0], saveTickets };
        for (const keepBase of [100, 0]) {
          const limits = keepBase ? undefined : { draws: 0, cats: 0, rare: 0 };
          const bf = bruteForce(input, limits);
          const res = findPaths({ ...input, keepBase }, { now: () => 0 });
          assert.ok(res.exact);
          if (!bf) { assert.equal(res.paths.length, 0); continue; }
          const [p] = res.paths;
          assert.ok(res.stats.entries > 0 && p.verified);
          assert.deepEqual(
            [p.appearances, p.tickets.normal, p.tickets.lucky, p.tickets.luckyG, p.ease.offBase, p.ease.runs],
            [bf.s, bf.n, bf.l, bf.g, bf.offBase, bf.runs],
            JSON.stringify({ ...input, keepBase })
          );
        }
      }
    }
  }
});

function thresholds(p, percent) {
  const { normal } = pathRewards(p.steps);
  const keep = (n) => Math.ceil((n * percent) / 100);
  return { draws: keep(p.tickets.normal - p.ease.offBase), cats: keep(normal.cats), rare: keep(normal.rareTickets) };
}

test("fewest switches with a base matches exhaustive search under draw, NP and Rare Ticket minimums", () => {
  const setups = [
    CASES[1], CASES[2], CASES[5], CASES[6],
    { ...longRun, tickets: { normal: 11 }, targets: ["uber-rare-catseye", "dark-catseye", "superfeline"] },
    { ...longRun, bannerIds: ["n", "ce", "lt"], baseBannerId: "n", tickets: { normal: 7, lucky: 2 }, targets: ["10k-xp", "cat-energy", "lil-cat"] },
  ];
  let comparisons = 0;
  for (const seed of SEEDS) {
    for (const setup of setups) {
      for (const saveTickets of ["normal", "lucky"]) {
        const input = { ...setup, seed, lastItem: seed % 2 ? "30k-xp" : "cat-energy", saveTickets };
        const [reference] = findPaths(input).paths;
        if (!reference) continue;
        for (const keepBase of [0, 50, 75, 95]) {
          const limits = thresholds(reference, keepBase);
          const bf = bruteForce(input, limits);
          const res = findPaths({ ...input, keepBase });
          const [top] = res.paths;
          assert.equal(res.exact, true);
          assert.deepEqual(
            [top.appearances, top.tickets.normal, top.tickets.lucky + top.tickets.luckyG, top.ease.runs, top.ease.offBase],
            [bf.s, bf.n, bf.l + bf.g, bf.runs, bf.offBase],
            JSON.stringify({ ...input, keepBase, limits })
          );
          assert.ok(res.paths.every((p) => p.verified && p.ease.runs === planRuns(p.steps).length));
          comparisons++;
        }
      }
    }
  }
  assert.ok(comparisons > 180, String(comparisons));
});

test("600 normal tickets: reduce switches and protect Normal+ rewards individually", () => {
  const [reference] = findPaths(longRun).paths;
  const [any] = findPaths({ ...longRun, baseBannerId: "" }).paths;
  assert.equal(reference.ease.runs - 1, 85);
  assert.equal(any.ease.runs - 1, 24);
  for (const keepBase of [95, 90, 75, 0]) {
    const res = findPaths({ ...longRun, keepBase });
    assert.ok(res.exact);
    const [top] = res.paths;
    const { normal } = pathRewards(top.steps);
    const min = thresholds(reference, keepBase);
    assert.deepEqual([top.appearances, top.tickets], [reference.appearances, reference.tickets]);
    assert.ok(top.tickets.normal - top.ease.offBase >= min.draws);
    assert.ok(normal.cats >= min.cats && normal.rareTickets >= min.rare);
    assert.ok(top.ease.runs < reference.ease.runs);
    if (keepBase === 95) {
      assert.equal(top.ease.runs - 1, 65);
      assert.deepEqual(res.comparison, { draws: 420, switches: 85, np: 400, rareTickets: 44 });
    }
    if (keepBase === 0) {
      assert.equal(top.ease.runs, any.ease.runs);
      assert.ok(normal.cats + normal.upgrades > any.steps.filter((s) => s.banner === "np").length);
    }
    assert.ok(res.paths.every((p) => p.verified && p.ease.runs === planRuns(p.steps).length));
    assert.equal(new Set(res.paths.map(p => p.steps.filter(s => s.hit).map(s => s.banner + s.pos).join())).size, res.paths.length);
  }
});

test("the NP and whole Rare Ticket floors can each rule out a shorter plan", () => {
  for (const [seed, runs] of [[18, 3], [142, 5]]) {
    const input = {
      ...longRun, seed, tickets: { normal: 13 }, targets: ["dark-catseye", "uber-rare-catseye"],
    };
    const [reference] = findPaths(input).paths;
    const limits = thresholds(reference, 75);
    // At 18 an otherwise legal two-run plan loses too much NP. At 142
    // the tempting three-run plan falls short of the fifth upgrade.
    const relaxed = { ...limits, [seed === 18 ? "cats" : "rare"]: 0 };
    assert.ok(bruteForce(input, relaxed).runs < runs);
    assert.equal(bruteForce(input, limits).runs, runs);
    const res = findPaths({ ...input, keepBase: 75 });
    const [top] = res.paths;
    assert.ok(res.exact && top.verified);
    assert.equal(top.ease.runs, runs);
    const { normal } = pathRewards(top.steps);
    assert.ok(normal.cats >= limits.cats && normal.rareTickets >= limits.rare);
  }
});

test("unused ticket kinds do not change the result, depth or reward limits", () => {
  const input = { ...longRun, tickets: { normal: 45 }, keepBase: 90 };
  const a = findPaths(input);
  const b = findPaths({ ...input, tickets: { normal: 45, lucky: 9999, luckyG: 9999 } });
  assert.ok(a.exact && b.exact);
  assert.equal(a.stats.labels, b.stats.labels);
  assert.deepEqual(a.paths, b.paths);
  assert.deepEqual(a.comparison, b.comparison);
});

test("a limited Lucky G budget still allows an exact five-banner plan", () => {
  const input = {
    seed: 3141592653, lastItem: "cat-energy", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
    tickets: { normal: 200, lucky: 50, luckyG: 50 }, baseBannerId: "np", keepBase: 95,
    targets: ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "catamin-c", "1m-xp"],
  };
  // Keep the normal search and memory limits, independent of CPU speed.
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && p.verified);
  assert.equal(p.appearances, 62);
  assert.deepEqual(p.tickets, { normal: 200, lucky: 47, luckyG: 50 });
  assert.equal(res.comparison.switches, 130);
  assert.equal(p.ease.runs - 1, 121);
  const { normal } = pathRewards(p.steps);
  assert.ok(normal.np >= 0.95 * res.comparison.np);
  assert.ok(normal.rareTickets >= 0.95 * res.comparison.rareTickets);
});

test("Balanced scales to the maximum normal-ticket budget", () => {
  const input = {
    ...longRun, seed: 3141592653, tickets: { normal: 9999 },
    targets: ["dark-catseye", "uber-rare-catseye"], keepBase: 95,
  };
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && p.verified);
  assert.deepEqual([p.appearances, p.tickets.normal], [979, 9991]);
  assert.equal(res.comparison.switches, 2709);
  assert.equal(p.ease.runs - 1, 2109);
  const { normal } = pathRewards(p.steps);
  assert.ok(p.tickets.normal - p.ease.offBase >= res.comparison.draws * 0.95);
  assert.ok(normal.np >= res.comparison.np * 0.95);
  assert.ok(normal.rareTickets >= res.comparison.rareTickets * 0.95);
  assert.ok(res.paths.every((q) => q.verified && q.ease.runs === planRuns(q.steps).length));
});

test("capped switch planning can still merge runs and keeps its reward limits", () => {
  const input = { ...longRun, targets: ["dark-catseye", "uber-rare-catseye"], tickets: { normal: 1500 } };
  const options = { maxLabels: 100, now: () => 0 };
  const [reference] = findPaths(input, options).paths;
  const res = findPaths({ ...input, keepBase: 95 }, options);
  assert.equal(res.exact, false);
  const [top] = res.paths;
  assert.deepEqual([top.appearances, top.tickets], [reference.appearances, reference.tickets]);
  assert.ok(top.ease.runs < reference.ease.runs);
  assert.ok(top.tickets.normal - top.ease.offBase >= thresholds(reference, 95).draws);
  const { normal } = pathRewards(top.steps);
  assert.ok(normal.cats >= thresholds(reference, 95).cats && normal.rareTickets >= thresholds(reference, 95).rare);
  assert.ok(res.paths.every(p => p.verified && p.ease.runs === planRuns(p.steps).length));
});
