import { test } from "node:test";
import assert from "node:assert/strict";
import { findPaths, verifyPath } from "../src/engine/search.js";
import { completedRuns, followThrough, pathEase, pathRewards, planRuns, remainingPlan, ticketsLeft } from "../src/engine/plan.js";
import { advance } from "../src/engine/rng.js";
import { baseBannerId, deriveTracker } from "../src/derive.js";
import { buildHash, emptyState, parseHash } from "../src/urlstate.js";

const mixed = {
  ...emptyState(), seed: "42", tickets: { normal: 30, lucky: 8, luckyG: 5 },
  banners: ["np", "ce", "lt", "ltg"], items: ["dark-catseye", "uber-rare-catseye", "catamin-c", "treasure-radar"],
};
const input = (st) => ({
  seed: Number(st.seed), lastItem: st.lastItem, tickets: st.tickets, bannerIds: st.banners,
  targets: st.items, baseBannerId: baseBannerId(st), priority: st.priority,
});
const best = (st) => findPaths(input(st)).paths[0];
const replay = (st) => remainingPlan(st, deriveTracker(st).track, baseBannerId(st));

test("2× Normal+ updates the seed after both rolls and preserves every other setting", () => {
  const st = { ...mixed, seed: "13", banners: ["np", "ce"], items: ["dark-catseye", "uber-rare-catseye"] };
  const path = best(st);
  const [first] = planRuns(path.steps);
  assert.deepEqual([first.banner, first.count, first.through], ["np", 2, 2]);
  const next = { ...st, ...followThrough(st, deriveTracker(st).track, path, first.through) };
  const seed = String(advance(advance(advance(advance(13)))));
  assert.equal(next.seed, seed);
  assert.equal(next.lastItem, "fish-cat");
  assert.deepEqual(next.tickets, { normal: 28, lucky: 8, luckyG: 5 });
  assert.deepEqual(parseHash(buildHash(next)), { ...st, seed, lastItem: "fish-cat", tickets: next.tickets });
  assert.equal(replay(next).steps[0].banner, path.steps[2].banner);
  assert.equal(replay(next).end.seed, path.end.seed);
  assert.deepEqual(completedRuns(next), [first]);
});

test("each later step includes earlier runs, recalculates all ticket kinds, and preserves the exact suffix", () => {
  const path = best(mixed);
  const { track } = deriveTracker(mixed);
  const runs = planRuns(path.steps);
  const left = ticketsLeft(runs, mixed.tickets);
  assert.ok(path.steps.some((step) => step.rerolled));
  assert.ok(Object.values(path.tickets).every((n) => n > 0));
  const signature = (steps) => steps.map(({ banner, item, rerolled, hit }) => [banner, item, rerolled, hit]);
  for (const [i, run] of runs.entries()) {
    const next = { ...mixed, ...followThrough(mixed, track, path, run.through) };
    const checked = completedRuns(next);
    assert.deepEqual(checked, runs.slice(0, i + 1));
    assert.deepEqual(ticketsLeft(runs, next.tickets, checked.length), left);
    assert.deepEqual(next.tickets, left[i]);
    assert.equal(next.seed, String(track.seeds[run.to.next]));
    assert.equal(next.lastItem, run.to.item);
    const rest = replay(next);
    if (i === runs.length - 1) {
      assert.equal(rest, null);
      assert.equal(next.progress.done, path.steps.length);
      assert.equal(next.seed, String(path.end.seed));
    } else {
      assert.ok(rest.verified);
      assert.equal(rest.steps[0].m, 0);
      assert.deepEqual(signature(rest.steps), signature(path.steps.slice(run.through)));
      assert.equal(rest.end.seed, path.end.seed);
      assert.equal(rest.end.m, path.end.m - run.to.next);
    }
  }
});

test("completed groups survive jumps, reload and Undo without spending any draw twice", () => {
  const original = best(mixed);
  const groups = planRuns(original.steps);
  assert.ok(groups.length > 6);
  const balances = ticketsLeft(groups, mixed.tickets);
  const record = (st, path, index) => {
    const through = groups[index].through - (st.progress?.done ?? 0);
    const patch = followThrough(st, deriveTracker(st).track, path, through);
    assert.ok(patch);
    return { ...st, ...patch };
  };
  const first = record(mixed, original, 1);
  const checkpoint = record(first, replay(first), 5);
  const restored = { ...parseHash(buildHash(checkpoint)), progress: structuredClone(checkpoint.progress) };
  const checked = completedRuns(restored);
  assert.deepEqual(checked, groups.slice(0, 6));
  assert.deepEqual(restored.tickets, balances[5]);
  const next = replay(restored);
  const upcoming = planRuns(next.steps);
  assert.equal(upcoming[0].from.pos.replace("R", ""), "1A");
  assert.equal(upcoming[0].through + restored.progress.done, groups[6].through);
  assert.deepEqual(ticketsLeft(checked.concat(upcoming), restored.tickets, checked.length), balances);
  assert.deepEqual(restored.tickets, balances[5]);
  assert.equal(followThrough(restored, deriveTracker(restored).track, original, groups[1].through), null);
  const finished = record(restored, next, groups.length - 1);
  assert.equal(replay(finished), null);
  assert.deepEqual(completedRuns(finished), groups);
  assert.deepEqual(finished.tickets, balances.at(-1));
  assert.deepEqual(completedRuns(first), groups.slice(0, 2));
  assert.deepEqual(first.tickets, balances[1]);
  assert.deepEqual(completedRuns(mixed), []);
});

test("history from a previous version can continue even without its original banner order", () => {
  const path = best(mixed);
  const [first, second] = planRuns(path.steps);
  const old = { ...mixed, ...followThrough(mixed, deriveTracker(mixed).track, path, first.through) };
  delete old.progress.played;
  delete old.progress.startSeed;
  delete old.progress.startItem;
  assert.deepEqual(completedRuns(old), []);
  const rest = replay(old);
  const patch = followThrough(old, deriveTracker(old).track, rest, second.count);
  const [checked] = completedRuns({ ...old, ...patch });
  assert.equal(checked.banner, second.banner);
  assert.equal(checked.through, second.through);
  assert.equal(patch.progress.done, second.through);
});

test("a long plan followed one run at a time gives the same end state and total Rare Tickets", () => {
  let st = {
    ...mixed, seed: "2718281828", tickets: { normal: 600, lucky: 0, luckyG: 0 },
    banners: ["np", "ce"], items: ["dark-catseye"],
  };
  const original = best(st);
  const once = followThrough(st, deriveTracker(st).track, original, original.steps.length);
  let rare = 0;
  let path = original;
  while (path) {
    const [first] = planRuns(path.steps);
    const prefix = path.steps.slice(0, first.through);
    rare += pathRewards(prefix, st.progress?.carry).normal.rareTickets;
    const patch = followThrough(st, deriveTracker(st).track, path, first.through);
    assert.ok(patch);
    st = { ...st, ...patch };
    path = replay(st);
  }
  assert.equal(st.seed, once.seed);
  assert.equal(st.lastItem, once.lastItem);
  assert.deepEqual(st.tickets, once.tickets);
  assert.deepEqual(st.progress, once.progress);
  assert.deepEqual(completedRuns(st), planRuns(original.steps));
  assert.equal(rare, pathRewards(original.steps).normal.rareTickets);
});

test("a run ending in a multi-pick reroll uses its landing position", () => {
  const st = {
    ...mixed, seed: "3141592653", banners: ["ltg"], tickets: { normal: 0, lucky: 0, luckyG: 20 },
    items: ["100k-xp-beta", "catamin-a", "catamin-b", "catamin-c", "500k-xp", "1m-xp"],
  };
  const { track } = deriveTracker(st);
  // Start at 8A with the last item that triggers a double re-pick.
  const atDupe = { ...st, seed: String(track.seeds[14]), lastItem: track.cells[14][0].item, tickets: { ...st.tickets, luckyG: 1 } };
  const path = best(atDupe);
  assert.equal(path.steps[0].next, 4);
  const next = { ...atDupe, ...followThrough(atDupe, deriveTracker(atDupe).track, path, 1) };
  assert.equal(next.seed, String(track.seeds[18]));
  assert.equal(next.lastItem, "100k-xp-beta");
  assert.equal(next.tickets.luckyG, 0);
  assert.deepEqual(completedRuns(next), planRuns(path.steps));
});

test("invalid or stale checkpoints and corrupt paths cannot be applied", () => {
  const path = best(mixed);
  const { track } = deriveTracker(mixed);
  const [first] = planRuns(path.steps);
  for (const n of [0, -1, 0.5, path.steps.length + 1]) assert.equal(followThrough(mixed, track, path, n), null);
  assert.equal(followThrough(mixed, track, { ...path, verified: false }, first.through), null);
  assert.equal(followThrough({ ...mixed, seed: "44" }, track, path, first.through), null);
  assert.equal(followThrough({ ...mixed, lastItem: first.from.item }, track, path, first.through), null);
  assert.equal(followThrough({ ...mixed, items: [] }, track, path, first.through), null);
  assert.equal(followThrough(mixed, track, path, first.through - 1), null);
  assert.equal(followThrough({ ...mixed, tickets: { normal: 0 } }, track, path, first.through), null);
  const next = { ...mixed, ...followThrough(mixed, track, path, first.through) };
  for (const changes of [{ startSeed: -1 }, { startItem: "unknown" }, { played: ["unknown"] }, { played: "np" }, { done: 0 }]) {
    assert.deepEqual(completedRuns({ ...next, progress: { ...next.progress, ...changes } }), []);
  }
  assert.deepEqual(completedRuns({ ...next, seed: "44" }), []);
  assert.deepEqual(completedRuns({ ...next, lastItem: "unknown" }), []);
  assert.equal(replay({ ...next, progress: { ...next.progress, endSeed: -1 } }), null);
  assert.equal(replay({ ...next, progress: { ...next.progress, remaining: ["unknown"] } }), null);
  const corrupted = structuredClone(path);
  corrupted.steps[1].m++;
  assert.equal(verifyPath(input(mixed), corrupted).ok, false);
  assert.equal(followThrough(mixed, track, corrupted, first.through), null);
  assert.equal(verifyPath(input(mixed), { ...path, ease: { ...path.ease, offBase: -1 } }).ok, false);
  assert.equal(verifyPath(input(mixed), { ...path, end: { ...path.end, lastItem: "" } }).ok, false);
  assert.equal(verifyPath(input(mixed), { ...path, tickets: { ...path.tickets, lucky: 0 } }).ok, false);
});

test("52B to 54A and 55A to 57A each skip one row, only the first switches tracks", () => {
  for (const [m, next, flips, skips] of [[103, 106, 1, 1], [108, 112, 0, 1], [12, 15, 1, 0], [3, 8, 1, 2]]) {
    const ease = pathEase([{ m, next, banner: "lt", ticket: "lucky", rerolled: true }], "np");
    assert.equal(ease.changes, 1);
    assert.equal(ease.duplicates, 1);
    assert.equal(ease.trackSwitches, flips);
    assert.equal(ease.skippedRows, skips);
  }
});
