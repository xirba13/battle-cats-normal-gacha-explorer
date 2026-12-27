// Enumerate every legal roll order on short tracks. This deliberately uses
// the raw rolls, with no search graph, packed scores or planner helpers.
import { test } from "node:test";
import assert from "node:assert/strict";

import { BANNER_BY_ID, DETOUR_LIMIT } from "../src/engine/banners.js";
import { finishBounds, hitBound } from "../src/engine/bounds.js";
import { pathEase, pathRewards, planRuns, replayBanners } from "../src/engine/plan.js";
import { reachRoutes } from "../src/engine/reach.js";
import { advance } from "../src/engine/rng.js";
import { outcome, positionLabel, rollCell } from "../src/engine/track.js";
import { findPaths, prepare, verifyPath } from "../src/engine/search.js";
import { optimum } from "../src/engine/split.js";

function score(priority, hits, detours, base, total, bannerChanges, trackSwitches, duplicates, skipped, limit = DETOUR_LIMIT) {
  if (priority === "tickets") return [-hits, detours, total, bannerChanges + duplicates, -base];
  const rest = [-base, bannerChanges, trackSwitches, duplicates, skipped, total];
  return priority === "reach" ? [detours - limit * hits, -hits, ...rest] : [-hits, detours, ...rest];
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function bruteForce({ seed, lastItem, bannerIds, tickets, targets, baseBannerId, priority = "base" }, limit = DETOUR_LIMIT) {
  // Break perfect ties by staying on the base as late as possible.
  const banners = bannerIds.map((id) => BANNER_BY_ID[id])
    .sort((a, b) => +(b.id === baseBannerId) - +(a.id === baseBannerId));
  const used = { normal: 0, lucky: 0, luckyG: 0 };
  const draws = [];
  const usable = banners.filter((b) => tickets[b.ticket] > 0);
  const preferBase = priority !== "tickets" && usable.length > 1 && usable.some((b) => b.id === baseBannerId);
  const order = preferBase ? priority : "tickets";
  const lastRow = [...new Set(usable.map((b) => b.ticket))].reduce((n, k) => n + tickets[k], 0);
  let best;
  function walk(state, last, hits, detours, base, bannerChanges, trackSwitches, duplicates, m) {
    if (order === "base" && (m >> 1) >= lastRow) return;
    for (const b of banners) {
      if (used[b.ticket] >= (tickets[b.ticket] || 0)) continue;
      const o = outcome(rollCell(state, b), last);
      const hit = targets.includes(o.item);
      const count = hits + +hit;
      const away = detours + +(!hit && b.ticket === "normal" && b.id !== baseBannerId);
      const onBase = base + +(b.id === baseBannerId);
      const manual = bannerChanges + +(draws.length > 0 && draws.at(-1) !== b.id);
      const flips = trackSwitches + +(o.advance % 2 !== 0);
      const rerolls = duplicates + +o.rerolled;
      used[b.ticket]++;
      draws.push(b.id);
      if (hit && (order !== "reach" || away <= limit * count)) {
        const skipped = ((m + o.advance) >> 1) - draws.length;
        const key = score(order, count, away, onBase, draws.length, manual, flips, rerolls, skipped, limit);
        if (!best || compare(key, best.key) < 0) best = { key, draws: draws.slice() };
      }
      let next = state;
      for (let i = 0; i < o.advance; i++) next = advance(next);
      walk(next, o.item, count, away, onBase, manual, flips, rerolls, m + o.advance);
      draws.pop();
      used[b.ticket]--;
    }
  }
  walk(seed, lastItem, 0, 0, 0, 0, 0, 0, 0);
  return best;
}

function resultScore(input, p, limit) {
  return score(input.baseBannerId ? input.priority : "tickets", p.appearances, p.ease.detours,
    p.tickets.normal - p.ease.offBase, p.steps.length, p.ease.runs - 1,
    p.ease.trackSwitches, p.ease.duplicates, p.ease.skippedRows, limit);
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
  { bannerIds: ["n", "cf", "ce", "lt"], tickets: { normal: 5, lucky: 1, luckyG: 0 }, targets: ["cat-cpu", "study", "speed-up"], baseBannerId: "n" },
  { bannerIds: ["ce", "lt", "np"], tickets: { normal: 6, lucky: 3 }, targets: ["30k-xp", "cat-cpu", "dark-catseye"], baseBannerId: "np" },
  { bannerIds: ["np", "ce", "ltg"], tickets: { normal: 4, luckyG: 4 }, targets: ["catamin-a", "catamin-c", "cat", "special-catseye"], baseBannerId: "np" },
  { bannerIds: ["np", "ce"], tickets: { normal: 11 }, targets: ["uber-rare-catseye", "dark-catseye", "superfeline"], baseBannerId: "np" },
  { bannerIds: ["n", "cf", "lt"], tickets: { normal: 4, lucky: 4 }, targets: ["cat-jobs", "speed-up", "axe-cat"], baseBannerId: "n" },
];
const SEEDS = [3141592653, 2718281828, 12345, 987654321, 42, 4000000007];

test("all preferences match exhaustive search including the last safe departure from the base", () => {
  let compared = 0;
  let without = 0;
  // Short tracks rarely need ten detours, so try smaller limits as well.
  for (const [priority, limit] of [["base"], ["tickets"], ["reach"], ["reach", 2], ["reach", 1]]) {
    for (const seed of SEEDS) {
      for (const c of CASES) {
        for (const lastItem of ["", "30k-xp", "catamin-a"]) {
          const input = { ...c, seed, lastItem, priority };
          const expected = bruteForce(input, limit);
          const res = findPaths(input, { now: () => 0, detourLimit: limit ?? DETOUR_LIMIT });
          const where = `${JSON.stringify(input)} ${limit}`;
          assert.equal(res.exact, true, where);
          if (!expected) {
            assert.equal(res.paths.length, 0, where);
            continue;
          }
          const top = res.paths[0];
          assert.ok(top.verified && verifyPath(input, top).ok, where);
          assert.deepEqual(resultScore(input, top, limit), expected.key, where);
          assert.deepEqual(top.steps.map((s) => s.banner), expected.draws, where);
          compared++;
          if (limit === 1 && expected.key[1] !== bruteForce({ ...input, priority: "tickets" }).key[0]) without++;
        }
      }
    }
  }
  assert.ok(compared > 800, `compared ${compared} cases`);
  assert.ok(without > 5, `the limit must leave out some targets (${without})`);
});

const dark = {
  seed: 325745723, lastItem: "", bannerIds: ["np", "ce", "lt", "ltg"], baseBannerId: "np",
  tickets: { normal: 100, lucky: 10, luckyG: 10 }, targets: ["dark-catseye"],
};
const hitPositions = (path) => path.steps.filter((s) => s.hit).map((s) => s.pos);
const runs = (path) => planRuns(path.steps).map((r) => [r.banner, r.count]);

test("325745723 stays on Normal+ through natural dupes and rolls Catseye only on 16B, 40B and 97B", () => {
  const res = findPaths(dark);
  const [p] = res.paths;
  assert.ok(res.exact && p.verified);
  assert.deepEqual(hitPositions(p), ["16B", "40B", "97B"]);
  assert.deepEqual(runs(p), [["np", 15], ["ce", 1], ["np", 22], ["ce", 1], ["np", 55], ["ce", 1]]);
  assert.deepEqual(p.tickets, { normal: 95, lucky: 0, luckyG: 0 });
  assert.deepEqual(p.steps.filter((s) => s.rerolled).map((s) => s.pos), ["7AR", "28BR", "39AR", "48BR", "59AR"]);
  assert.deepEqual(p.ease, { runs: 6, duplicates: 5, trackSwitches: 5, skippedRows: 2, changes: 10, offBase: 3, detours: 0 });
  assert.deepEqual(pathRewards(p.steps).normal, { cats: 47, np: 94, upgrades: 45, rareTickets: 9 });
  assert.equal(p.end.seed, 2363179046);
});

test("a reachable 97B is outside a 95-ticket base plan and inside a 97-ticket one", () => {
  const input = { ...dark, bannerIds: ["np", "ce"], tickets: { normal: 95 } };
  const inRange = findPaths(input);
  const extended = findPaths({ ...input, priority: "tickets" });
  const boundary = findPaths({ ...input, tickets: { normal: 97 } });
  assert.ok(inRange.exact && extended.exact && boundary.exact);
  assert.deepEqual(hitPositions(inRange.paths[0]), ["16B", "40B"]);
  assert.ok(inRange.paths.every((p) => p.steps.at(-1).m < 2 * 95));
  assert.deepEqual(hitPositions(extended.paths[0]), ["16B", "40B", "97B"]);
  assert.equal(extended.paths[0].steps.length, 95);
  assert.deepEqual(boundary.paths[0].steps, extended.paths[0].steps);
  // Landing beyond the boundary after collecting the target is valid.
  assert.equal(boundary.paths[0].end.pos, "98B");
});

test("fewer total tickets gets the same three targets in 87 rolls, counting every duplicate once", () => {
  const res = findPaths({ ...dark, priority: "tickets" });
  const [p] = res.paths;
  assert.ok(res.exact && p.verified);
  assert.deepEqual(hitPositions(p), ["16B", "40B", "97B"]);
  assert.equal(p.steps.length, 87);
  assert.equal(p.ease.detours, 0);
  assert.equal(p.ease.duplicates, 11);
  assert.equal(p.ease.trackSwitches, 9);
  assert.equal(p.ease.changes, 26);
  assert.equal(p.end.seed, 2363179046);
});

test("a longer uninterrupted run wins even with more automatic switches and duplicates", () => {
  const cases = [
    // The old first route had one fewer combined change, but needed four steps.
    [231, 7, 7, 0, "12A", "lt np np np np np np lt lt lt lt ce", [["np", 6], ["lt", 4], ["ce", 1]]],
    [1358, 5, 3, 3, "9B", "np np np np lt lt lt ltg ce", [["ltg", 3], ["np", 4], ["ce", 1]]],
  ];
  for (const [seed, normal, lucky, luckyG, target, previous, expected] of cases) {
    const input = { ...dark, seed, tickets: { normal, lucky, luckyG } };
    const { steps } = replayBanners({ items: input.targets, banners: input.bannerIds }, previous.split(" "), seed, "");
    const old = pathEase(steps, "np");
    const result = findPaths(input);
    const [p] = result.paths;
    assert.ok(result.exact && p.verified);
    assert.deepEqual(hitPositions({ steps }), [target]);
    assert.deepEqual(hitPositions(p), [target]);
    assert.deepEqual(runs(p), expected);
    assert.equal(p.ease.detours, 0);
    assert.equal(p.tickets.normal - p.ease.offBase, steps.filter((s) => s.banner === "np").length);
    assert.ok(p.ease.runs < old.runs);
    assert.ok(p.ease.trackSwitches > old.trackSwitches);
    assert.ok(p.ease.changes > old.changes);
  }
});

test("a fourth step is worth an extra Normal+ draw when both paths get 7A", () => {
  const input = { ...dark, seed: 33, tickets: { normal: 4, lucky: 4 } };
  const [p] = findPaths(input).paths;
  const { steps } = replayBanners({ items: input.targets, banners: input.bannerIds },
    ["np", "np", "lt", "lt", "lt", "lt", "ce"], input.seed, "");
  assert.equal(planRuns(steps).length, 3);
  assert.deepEqual(hitPositions({ steps }), ["7A"]);
  assert.deepEqual(hitPositions(p), ["7A"]);
  assert.deepEqual(runs(p), [["np", 2], ["lt", 3], ["np", 1], ["ce", 1]]);
});

test("shorter step lists cannot bring in a target past the last budgeted row", () => {
  const input = { ...CASES[3], seed: 502226, lastItem: "" };
  const [winner] = findPaths(input).paths;
  // Four steps can get five targets only by using the extra row at 9A.
  const { steps } = replayBanners({ items: input.targets, banners: input.bannerIds },
    ["n", "ltg", "ltg", "ltg", "n", "n", "n", "ltg"], input.seed, "");
  assert.equal(planRuns(steps).length, 4);
  assert.equal(hitPositions({ steps }).at(-1), "9A");
  assert.equal(winner.steps.at(-1).pos, "8A");
  assert.deepEqual(winner.steps.map((s) => s.banner), ["n", "ltg", "n", "n", "ltg", "ltg", "ltg", "n"]);
  assert.equal(winner.appearances, 5);
  assert.equal(winner.ease.duplicates, 0);
  assert.equal(winner.ease.changes, 4);
  assert.equal(verifyPath(input, { ...winner, ease: { ...winner.ease, duplicates: 1 } }).ok, false);
});

test("use Lucky or Lucky G instead of a Catseye detour, even on a different row", () => {
  for (const [seed, kind, before, after, faster = after] of [
    [115, "lucky", "6AR", "12AR"], [186, "lucky", "15AR", "15AR"],
    [26, "luckyG", "9AR", "2AR"], [73, "luckyG", "12AR", "12AR", "11AR"],
  ]) {
    const input = { ...dark, seed, tickets: { normal: 18 } };
    const [forced] = findPaths(input).paths;
    assert.equal(forced.steps.find((s) => s.rerolled && s.banner === "ce").pos, before);
    for (const priority of ["base", "tickets"]) {
      const res = findPaths({ ...input, tickets: { normal: 18, [kind]: 3 }, priority });
      const [p] = res.paths;
      assert.ok(res.exact && p.verified);
      assert.deepEqual(hitPositions(p), hitPositions(forced));
      assert.equal(p.ease.detours, 0);
      assert.equal(p.steps.find((s) => s.rerolled && s.ticket === kind).pos, priority === "tickets" ? faster : after);
    }
  }
});

test("an extra target wins even if a normal-ticket detour is unavoidable", () => {
  for (const priority of ["base", "tickets"]) {
    const [p] = findPaths({ ...dark, seed: 115, tickets: { normal: 18 }, priority }).paths;
    assert.deepEqual(hitPositions(p), ["4A", "16B"]);
    assert.equal(p.ease.detours, 2);
    assert.deepEqual(runs(p), [["np", 3], ["ce", 3], ["np", 9], ["ce", 1]]);
  }
});

test("stay on the base as late as possible when delaying a switch costs nothing", () => {
  const input = { ...dark, seed: 56, tickets: { normal: 9, lucky: 2 } };
  const [p] = findPaths(input).paths;
  assert.deepEqual(runs(p), [["np", 2], ["lt", 1], ["np", 2], ["ce", 1]]);
  assert.equal(p.ease.changes, 3);
  assert.deepEqual(p.steps.map((s) => s.banner), bruteForce(input).draws);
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

test("every returned path re-simulates, respects each ticket budget, and ends on a target", () => {
  const input = {
    seed: 3141592653, baseBannerId: "np", lastItem: "cat-energy", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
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
  for (let i = 1; i < res.paths.length; i++) {
    assert.ok(compare(resultScore(input, res.paths[i - 1]), resultScore(input, res.paths[i])) <= 0);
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
  const base = { seed: 3141592653, lastItem: "cat-energy", targets: ["uber-rare-catseye"] };
  const hits = (p) => p.steps.filter((s) => s.hit).map((s) => s.pos);
  const alone = findPaths({ ...base, bannerIds: ["ce"], tickets: { normal: 45 } });
  const mixed = findPaths({ ...base, bannerIds: ["ce", "lt"], tickets: { normal: 45, lucky: 10 } });
  assert.ok(alone.exact && mixed.exact);
  assert.deepEqual(hits(alone.paths[0]), ["24B", "33B", "40B"]);
  assert.deepEqual(hits(mixed.paths[0]), ["24B", "31B", "33B", "40B", "46B", "47B"]);
  assert.ok(mixed.paths[0].verified);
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

test("paths go past row 999 when the tickets do", () => {
  const input = { seed: 2718281828, lastItem: "", bannerIds: ["ce"], tickets: { normal: 1500 }, targets: ["dark-catseye", "uber-rare-catseye"] };
  const res = findPaths(input);
  assert.equal(res.exact, true);
  const [best] = res.paths;
  assert.ok(best.steps.some((s) => (s.m >> 1) + 1 > 999), "best path should collect appearances beyond row 999");
  assert.ok(best.verified);
});

test("nothing to do without banners, tickets or targets", () => {
  const base = { seed: 1, lastItem: "", bannerIds: ["ce"], tickets: { normal: 5 }, targets: ["dark-catseye"] };
  assert.deepEqual(findPaths({ ...base, bannerIds: [] }).paths, []);
  assert.deepEqual(findPaths({ ...base, tickets: {} }).paths, []);
  assert.deepEqual(findPaths({ ...base, targets: [] }).paths, []);
});

test("600 normal tickets collect eleven Dark Catseyes with just eight extra Catseye draws", () => {
  const input = { ...dark, seed: 2718281828, tickets: { normal: 600 }, bannerIds: ["np", "ce"] };
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && p.verified);
  assert.deepEqual(resultScore(input, p), [-11, 8, -535, 29, 28, 28, 14, 554]);
  assert.equal(p.ease.runs, 30);
  const { normal } = pathRewards(p.steps);
  assert.deepEqual([normal.np, normal.rareTickets], [528, 54]);
});

const mixedRun = {
  ...dark, seed: 654738322, bannerIds: ["np", "ce", "lt"], tickets: { normal: 1000, lucky: 1000, luckyG: 200 },
};

test("Maximize Normal+ stops at the usable ticket range, Fewer total tickets can take farther targets", () => {
  // Lucky G is disabled, so only 2,000 tickets count towards the row limit.
  const res = findPaths(mixedRun, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && res.paths.every((q) => q.verified && verifyPath(mixedRun, q).ok));
  assert.deepEqual(resultScore(mixedRun, p), [-42, 2, -956, 91, 94, 99, 52, 1901]);
  assert.deepEqual(p.tickets, { normal: 1000, lucky: 901, luckyG: 0 });
  assert.ok(res.paths.every((q) => q.steps.at(-1).m < 4000));
  assert.equal(p.end.seed, 256447494);

  const input = { ...mixedRun, priority: "tickets" };
  const full = findPaths(input, { now: () => 0 });
  const [far] = full.paths;
  assert.ok(full.exact && far.verified);
  assert.deepEqual(resultScore(input, far), [-50, 206, 2000, 801, -744]);
  assert.equal(far.steps.at(-1).pos, "2222A");
  assert.equal(far.ease.skippedRows, 222);
  assert.equal(far.end.seed, 3549015889);
});

test("the 2,200-ticket route keeps 49 targets and 949 Normal+ draws in 105 steps", () => {
  const input = { ...mixedRun, bannerIds: ["np", "ce", "lt", "ltg"] };
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && p.verified && verifyPath(input, p).ok);
  assert.deepEqual(resultScore(input, p), [-49, 2, -949, 104, 104, 118, 66, 2134]);
  assert.equal(planRuns(p.steps).length, 105);
  assert.deepEqual(p.tickets, { normal: 1000, lucky: 934, luckyG: 200 });
});

test("a timeout after proving the minimum steps preserves the full priority order so far", () => {
  const input = { ...mixedRun, bannerIds: ["np", "ce", "lt", "ltg"] };
  let now = 0;
  const phases = [];
  const res = findPaths(input, {
    now: () => now,
    onUpdate: ({ stats, paths }) => {
      phases.push(stats.phase);
      if (stats.phase === "steps") {
        assert.equal(stats.minSteps, 105);
        assert.equal(paths[0].verified, true);
        now = stats.timeBudgetMs + 1;
      }
    },
  });
  assert.deepEqual(phases, ["quick", "steps"]);
  assert.equal(res.exact, false, "remaining automatic tie-breakers are unproven");
  assert.equal(res.stats.phase, "capped");
  const [p] = res.paths;
  assert.ok(p.verified && verifyPath(input, p).ok);
  assert.equal(p.appearances, res.stats.upper);
  assert.equal(planRuns(p.steps).length, res.stats.minSteps);
  assert.deepEqual(resultScore(input, p).slice(0, 4), [-49, 2, -949, 104]);
});

test("with fewer Lucky tickets the long path stays on Normal+ through 14B before the Lucky dupe", () => {
  const input = { ...mixedRun, tickets: { normal: 600, lucky: 100 }, priority: "tickets" };
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && verifyPath(input, p).ok);
  assert.deepEqual(resultScore(input, p), [-21, 54, 700, 302, -525]);
  assert.deepEqual(planRuns(p.steps).slice(2, 4).map((r) => [r.banner, r.from.pos, r.to.pos]), [
    ["np", "6A", "14B"], ["lt", "15B", "16BR"],
  ]);
  assert.equal(p.steps[16].pos, "18A");
});

test("unused ticket kinds do not change the result or search depth", () => {
  const input = { ...dark, tickets: { normal: 45 }, bannerIds: ["np", "ce"] };
  const a = findPaths(input);
  const b = findPaths({ ...input, tickets: { normal: 45, lucky: 9999, luckyG: 9999 } });
  assert.ok(a.exact && b.exact);
  assert.equal(a.stats.labels, b.stats.labels);
  assert.deepEqual(a.paths, b.paths);
});

test("a limited Lucky G budget still allows an exact five-banner plan", () => {
  const input = {
    seed: 3141592653, lastItem: "cat-energy", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
    tickets: { normal: 200, lucky: 50, luckyG: 50 }, baseBannerId: "np",
    targets: ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "catamin-c", "1m-xp"],
  };
  let preview;
  const res = findPaths(input, { now: () => 0, onUpdate: (x) => { preview = x; } });
  const [p] = res.paths;
  assert.equal(preview.exact, false);
  assert.equal(preview.stats.timeBudgetMs, 10_000);
  assert.ok(preview.paths.every((q) => q.verified && q.appearances <= p.appearances));
  assert.ok(res.exact && p.verified);
  assert.deepEqual(resultScore(input, p), [-54, 2, -190, 94, 10, 10, 7, 291]);
});

test("maximum normal-ticket budget still gets a verified optimum", () => {
  const input = { ...dark, seed: 3141592653, tickets: { normal: 9999 }, targets: ["dark-catseye", "uber-rare-catseye"] };
  const res = findPaths(input, { now: () => 0 });
  const [p] = res.paths;
  assert.ok(res.exact && p.verified);
  assert.deepEqual(resultScore(input, p), [-924, 397, -8488, 2135, 373, 373, 186, 9809]);
  assert.ok(res.paths.every((q) => q.verified && q.ease.runs === planRuns(q.steps).length));
});

test("a capped search never describes an unproven preview as optimal", () => {
  const input = { ...dark, tickets: { normal: 120, lucky: 40, luckyG: 40 } };
  let t = 0;
  const res = findPaths(input, { now: () => t++, timeBudgetMs: 1 });
  assert.equal(res.exact, false);
  assert.equal(res.stats.timeBudgetMs, 1);
  assert.ok(res.paths.length > 0 && res.paths.every((p) => p.verified));
});

test("a full-range fallback can prove the target count without claiming the best route", () => {
  const input = {
    seed: 3141592653, lastItem: "cat-energy", bannerIds: ["np", "cf", "ce", "lt", "ltg"],
    tickets: { normal: 9999, lucky: 9999, luckyG: 9999 }, baseBannerId: "np", priority: "tickets",
    targets: ["dark-catseye", "uber-rare-catseye", "epic-catfruit", "treasure-radar", "catamin-c", "1m-xp"],
  };
  let preview;
  const res = findPaths(input, { now: () => 0, onUpdate: (x) => { preview = x; } });
  const [p] = res.paths;
  assert.equal(res.exact, false);
  assert.equal(res.stats.phase, "capped");
  assert.ok(p.verified && verifyPath(input, p).ok);
  assert.ok(p.appearances > preview.paths[0].appearances);
  assert.equal(p.appearances, 6467);
  assert.equal(p.appearances, res.stats.upper);
  assert.ok(p.steps.at(-1).hit);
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

const points = (p) => DETOUR_LIMIT * p.appearances - p.ease.detours;

test("Reach farther takes a target that costs ten detours and leaves out one that costs eleven", () => {
  for (const [seed, first, second, detours] of [[5334, "16A", "43B", 10], [12633, "13B", "45B", 11]]) {
    const input = { ...dark, seed, bannerIds: ["np", "ce"], tickets: { normal: 40 } };
    const [all, some] = ["tickets", "reach"].map((priority) => findPaths({ ...input, priority }));
    assert.ok(all.exact && some.exact);
    assert.deepEqual(hitPositions(all.paths[0]), [first, second]);
    assert.equal(all.paths[0].ease.detours, detours);
    assert.deepEqual(hitPositions(some.paths[0]), detours <= DETOUR_LIMIT ? [first, second] : [first]);
    // The exact search has to see that by itself, given only the first one.
    const alone = optimum(prepare({ ...input, priority: "reach" }), { count: 1, points: 10 }, { maxLabels: 100_000, expired: () => false });
    assert.deepEqual([alone.exact, alone.upper], [true, detours <= DETOUR_LIMIT ? 2 : 1]);
  }
  // The only target can be too expensive, too. Then there's no plan.
  for (const [seed, normal, detours] of [[3547, 25, 11], [318, 160, 15]]) {
    const lone = { ...dark, seed, bannerIds: ["np", "ce"], tickets: { normal } };
    assert.equal(findPaths({ ...lone, priority: "tickets" }).paths[0].ease.detours, detours);
    const { paths, exact } = findPaths({ ...lone, priority: "reach" });
    assert.deepEqual([paths, exact], [[], true]);
  }
});

test("Reach farther gets most of the far targets and keeps nearly all Normal+ draws", () => {
  const input = { ...dark, seed: 42, bannerIds: ["np", "ce", "lt"], tickets: { normal: 200, lucky: 600 } };
  const [base, reach, tickets] = ["base", "reach", "tickets"].map((priority) => {
    const res = findPaths({ ...input, priority }, { now: () => 0 });
    assert.ok(res.exact && res.paths.every((p) => p.verified && verifyPath(input, p).ok), priority);
    const [p] = res.paths;
    return [p.appearances, p.ease.detours, p.tickets.normal - p.ease.offBase, p.steps.at(-1).pos];
  });
  assert.deepEqual(base, [16, 0, 184, "733B"]);
  assert.deepEqual(reach, [17, 0, 183, "819A"]);
  assert.deepEqual(tickets, [18, 72, 110, "881B"]);
});

test("without a base to stay on, Reach farther is the same as Fewer total tickets", () => {
  for (const change of [{ bannerIds: ["lt", "ltg"], baseBannerId: "", targets: ["catamin-c", "treasure-radar"] }, { bannerIds: ["ce"], baseBannerId: "ce" }]) {
    const input = { ...dark, ...change, tickets: { normal: 60, lucky: 30, luckyG: 30 } };
    const [a, b] = ["reach", "tickets"].map((priority) => findPaths({ ...input, priority }));
    assert.deepEqual(a.paths, b.paths);
  }
});

test("the quick routes of Reach farther are worth as much as the proven plan, or within one target", () => {
  let same = 0;
  const seeds = [7, 77, 777, 7777];
  for (const seed of seeds) {
    const input = { ...dark, seed, tickets: { normal: 150, lucky: 60, luckyG: 20 }, targets: ["dark-catseye", "uber-rare-catseye"], priority: "reach" };
    const { paths: [best], exact } = findPaths(input, { now: () => 0 });
    assert.equal(exact, true);
    const P = prepare(input);
    const routes = reachRoutes(P, () => false).map((draws) => replayBanners(
      { items: input.targets, banners: input.bannerIds }, draws.map((j) => P.banners[j].id), seed, "").steps);
    assert.ok(routes.length > 1);
    const quick = Math.max(...routes.map((steps) => points({ appearances: hitPositions({ steps }).length, ease: pathEase(steps, "np") })));
    assert.ok(quick <= points(best) && quick >= points(best) - DETOUR_LIMIT, `seed ${seed}: ${quick} of ${points(best)}`);
    same += +(quick === points(best));
  }
  assert.ok(same >= seeds.length - 1, `only ${same} of ${seeds.length} are the best`);
});

test("Reach farther copes with thousands of tickets of each kind, even when the time runs out", () => {
  const input = { ...dark, seed: 2718281828, tickets: { normal: 8000, lucky: 2000, luckyG: 9999 }, priority: "reach" };
  const t0 = performance.now();
  const res = findPaths(input, { timeBudgetMs: 5000 });
  assert.ok(performance.now() - t0 < 9000, "the time limit must hold");
  const [p] = res.paths;
  assert.ok(res.paths.every((q) => q.verified && verifyPath(input, q).ok));
  // The base preference gets 383 targets with 7606 Normal+ draws here, and
  // Fewer total tickets 444 targets with 6630.
  assert.ok(p.appearances >= 436 && p.appearances <= res.stats.upper, `${p.appearances} targets`);
  assert.ok(p.ease.detours <= 30, `${p.ease.detours} detours`);
  assert.ok(p.tickets.normal - p.ease.offBase >= 7500, "nearly all normal tickets stay on the base");
  assert.ok(p.ease.runs < 2800, `${p.ease.runs} steps`);
  // Without any time at all, it's still a valid answer and never a proof.
  let now = 0;
  const hurried = findPaths(input, { now: () => now++, timeBudgetMs: 1 });
  assert.equal(hurried.exact, false);
  assert.ok(hurried.paths.every((q) => q.verified));
});

test("the bounds of Reach farther hold for plans worth more than 65,535 points", () => {
  const input = {
    ...dark, seed: 7, bannerIds: ["np", "ce"], tickets: { normal: 9999 }, priority: "reach",
    targets: ["10k-xp", "30k-xp", "special-catseye", "rare-catseye"],
  };
  const [p] = findPaths(input, { now: () => 0 }).paths;
  assert.ok(p.verified && points(p) > 65535);
  const P = prepare(input);
  const limits = { check() {} };
  const { end, upper } = finishBounds(P, hitBound(P, limits), limits);
  assert.ok(upper >= points(p) && Math.max(...end.filter((n, k) => P.hits[k])) >= points(p));
});
