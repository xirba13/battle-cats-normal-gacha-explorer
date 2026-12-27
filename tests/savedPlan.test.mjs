import { test } from "node:test";
import assert from "node:assert/strict";
import { findPaths } from "../src/engine/search.js";
import { completedRuns, followThrough, planRuns, remainingPlan } from "../src/engine/plan.js";
import { baseBannerId, deriveTracker } from "../src/derive.js";
import { buildHash, emptyState, parseHash } from "../src/urlstate.js";
import {
  PLAN_KEY, checkedProgress, initialState, readSave, recordClick, samePlan,
  selectedProgress, shouldSaveSelection, snapshot, undoClick, writeSave,
} from "../src/savedPlan.js";

function browser() {
  const data = new Map();
  return {
    localStorage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, String(value)),
      removeItem: (key) => data.delete(key),
    },
  };
}
const mixed = parseHash("#s=42&t=30.8.5&b=np,ce,lt,ltg&i=dark-catseye,uber-rare-catseye,catamin-c,treasure-radar");
const short = parseHash("#s=13&t=5.0.0&b=np,ce&i=dark-catseye,uber-rare-catseye");
const paths = (st) => findPaths({
  seed: Number(st.seed), lastItem: st.lastItem, tickets: st.tickets, bannerIds: st.banners,
  targets: st.items, baseBannerId: baseBannerId(st), priority: st.priority,
}).paths;
const start = (st, path = paths(st)[0]) => ({ ...st, progress: selectedProgress(st, path), showLeft: true });
const replay = (st) => remainingPlan(st, deriveTracker(st).track, baseBannerId(st));
function click(st, group) {
  const path = replay(st);
  const patch = followThrough(st, deriveTracker(st).track, path, planRuns(path.steps)[group - 1].through);
  return { ...st, ...patch, progress: recordClick(st.progress, patch.progress) };
}
function reopen(st) {
  const win = browser();
  assert.ok(writeSave(win, st).plan);
  const saved = readSave(win);
  assert.ok(saved.plan);
  return initialState("", null, saved.plan);
}

test("a fresh tab restores an alternative before the first roll without reranking it", () => {
  const options = paths(mixed);
  assert.ok(options.length > 1);
  const st = start(mixed, options.at(-1));
  assert.equal(undoClick(st), null);
  assert.equal(selectedProgress(st, { ...options[0], verified: false }), null);
  const restored = reopen(st);
  assert.deepEqual(restored, st);
  assert.deepEqual(replay(restored).steps, options.at(-1).steps);
  assert.deepEqual(completedRuns(restored), []);
  assert.equal(samePlan(restored, start(mixed, options[0])), false);
  assert.equal(samePlan(restored, st), true);
  const hash = buildHash(st);
  assert.deepEqual(initialState(hash, { hash, search: true }, restored), st);
});

test("closing and reopening at every group preserves each ticket type, rerolls and checked steps", () => {
  let st = start(mixed);
  const original = replay(st);
  const groups = planRuns(original.steps);
  assert.ok(original.steps.some((step) => step.rerolled));
  assert.ok(Object.values(original.tickets).every((n) => n > 0));
  for (const [i, group] of groups.entries()) {
    const next = click(st, 1);
    const restored = reopen(next);
    assert.deepEqual(next, restored);
    assert.deepEqual(completedRuns(restored), groups.slice(0, i + 1));
    assert.deepEqual({ ...restored, ...undoClick(restored) }, st);
    assert.equal(restored.progress.done, group.through);
    assert.equal(replay(restored)?.steps.length ?? 0, original.steps.length - group.through);
    st = restored;
  }
  assert.equal(st.seed, String(original.end.seed));
});

test("Undo after reopening a finished plan reverses each click, including multi-group jumps", () => {
  const all = start(short);
  const one = click(all, 1);
  assert.equal(one.progress.done, 2);
  const finished = reopen(click(reopen(one), 3));
  assert.equal(finished.seed, "1544276878");
  assert.deepEqual(finished.tickets, { normal: 0, lucky: 0, luckyG: 0 });
  assert.equal(completedRuns(finished).length, 4);
  assert.equal(replay(finished), null);
  const back = reopen({ ...finished, ...undoClick(finished) });
  assert.deepEqual(back, one);
  assert.deepEqual(reopen({ ...back, ...undoClick(back) }), all);
});

test("a new visit or matching link resumes while explicit inputs and browser history take priority", () => {
  const prior = click(start(mixed), 1);
  const saved = click(prior, 2);
  const hash = buildHash(saved);
  assert.deepEqual(initialState("", null, saved), saved);
  assert.deepEqual(initialState(hash, null, saved), saved);
  assert.deepEqual(initialState(hash + "&tab=help&d=50", null, saved), { ...saved, tab: "help", depth: 50 });
  assert.deepEqual(initialState(buildHash(short), null, saved), short);
  assert.deepEqual(initialState(hash, null), parseHash(hash));
  assert.deepEqual(initialState("#t=0.0.0", null, saved), emptyState());
  const entry = { ...snapshot(prior), canBack: true };
  assert.deepEqual(initialState(entry.hash, entry, saved), { ...prior, canBack: true });
  assert.deepEqual(initialState(buildHash(short), entry, saved), short);
  assert.deepEqual(initialState(hash, { hash, search: true }, saved), { ...parseHash(hash), showLeft: false });
  assert.equal(samePlan(prior, saved), false);
  assert.equal(samePlan({ ...saved, depth: 200, tab: "help" }, saved), true);
});

test("legacy history resumes safely and subsequent clicks can be saved", () => {
  const st = click(start(mixed), 3);
  const { startSeed, startItem, played, undo, ...old } = st.progress;
  const legacy = initialState(buildHash(st), { hash: buildHash(st), progress: old });
  assert.deepEqual(replay(legacy), replay(st));
  assert.deepEqual(completedRuns(legacy), []);
  const next = reopen(click(legacy, 2));
  assert.equal(completedRuns(next).length, 2);
  assert.deepEqual(undoClick(next).progress, legacy.progress);
});

test("invalid saves never apply pending rolls, spend extra tickets or crash the tracker", () => {
  const win = browser();
  const st = click(start(short), 1);
  const valid = snapshot(st);
  const invalid = (raw) => {
    win.localStorage.setItem(PLAN_KEY, raw);
    const result = readSave(win);
    assert.equal(result.error, "invalid");
    assert.deepEqual(initialState("", null, result.plan), emptyState());
  };
  for (const raw of ["", "not-json", "null", "[]", "{}", "x".repeat(500001)]) invalid(raw);
  for (const changes of [
    { done: -1 }, { done: 30000 }, { done: 3 }, { carry: 4.5 }, { carry: (st.progress.carry + 1) % 5 },
    { startSeed: 42 }, { startItem: ["fish-cat"] }, { played: "np" }, { played: ["__proto__"] },
    { remaining: {} }, { remaining: ["lt"] }, { remaining: ["np", "ce"] }, { endSeed: 0 },
    { undo: "bad" }, { undo: [1] }, { undo: [0, 0] }, { undo: [-1] }, { undo: [2] },
  ]) invalid(JSON.stringify({ ...valid, progress: { ...valid.progress, ...changes } }));
  for (const hash of [
    valid.hash.replace("t=3", "t=0"), valid.hash.replace("t=3", "t=9999"),
    valid.hash.replace("fish-cat", "axe-cat"), valid.hash + "&unknown=a", "#s=10", null,
  ]) invalid(JSON.stringify({ ...valid, hash }));
  assert.equal(checkedProgress(st, null), null);
  const finished = click(st, 3);
  assert.equal(checkedProgress(finished, { ...finished.progress, endSeed: 1 }), null);
});

test("storage access and quota failures remain recoverable, and clearing removes only this app's save", () => {
  const denied = { get localStorage() { throw new Error("disabled"); } };
  const st = start(short);
  assert.equal(readSave(denied).error, "unavailable");
  assert.equal(writeSave(denied, st).error, "unavailable");
  assert.equal(writeSave(denied, null).error, "unavailable");
  const win = browser();
  win.localStorage.setItem("other", "untouched");
  assert.deepEqual(readSave(win), {});
  writeSave(win, st);
  assert.ok(!win.localStorage.getItem(PLAN_KEY).includes('"steps"'));
  win.localStorage.setItem = () => { throw new Error("quota"); };
  const result = writeSave(win, click(st, 1));
  assert.equal(result.error, "unavailable");
  assert.deepEqual(result.plan, st);
  assert.deepEqual(writeSave(win, null), { cleared: true });
  assert.deepEqual(readSave(win), {});
  assert.equal(win.localStorage.getItem("other"), "untouched");
});

test("clearing a plan survives reload in the same tab without leaving data on the device", () => {
  const win = browser();
  const st = click(start(short), 1);
  writeSave(win, st);
  const { cleared } = writeSave(win, null);
  win.history = { state: { ...snapshot(st), cleared } };
  const saved = readSave(win);
  assert.equal(win.localStorage.getItem(PLAN_KEY), null);
  const loaded = initialState(buildHash(st), win.history.state, saved.plan);
  assert.deepEqual(loaded.progress, st.progress);
  assert.equal(shouldSaveSelection(loaded, saved, false), false);
  assert.deepEqual(initialState("", null, saved.plan), emptyState());
  assert.equal(reopen(click(loaded, 1)).progress.done, 3);
});

test("other tabs, draft inputs and passive display changes cannot overwrite the chosen plan", () => {
  const win = browser();
  const first = start(short);
  assert.equal(shouldSaveSelection(short, {}, false), true);
  const saved = writeSave(win, first);
  assert.equal(shouldSaveSelection({ ...short, showLeft: true }, saved, true), false);
  assert.equal(shouldSaveSelection(short, saved, true), true);
  assert.equal(shouldSaveSelection(mixed, saved, false), true);
  const otherTab = readSave(win);
  assert.equal(shouldSaveSelection(short, otherTab, true), false);
  assert.equal(shouldSaveSelection(mixed, otherTab, false), false);
  const started = writeSave(win, click(first, 1));
  assert.equal(shouldSaveSelection(mixed, started, false), false);
  assert.equal(shouldSaveSelection(first, started, false), false);
  assert.equal(shouldSaveSelection(mixed, { error: "invalid" }, false), false);
  assert.equal(shouldSaveSelection(mixed, { error: "unavailable" }, false), false);
});

test("reopening preserves the preference, checked steps and exact remaining rolls", () => {
  for (const priority of ["reach", "tickets"]) {
    const st = click(start({ ...mixed, priority }), 1);
    const loaded = reopen(st);
    assert.deepEqual(loaded, st);
    assert.deepEqual(replay(loaded), replay(st));
    assert.deepEqual(completedRuns(loaded), completedRuns(st));
  }
});

test("saved routes from the previous planner replay even with retired link options", () => {
  const st = click(start(mixed), 1);
  const save = snapshot(st);
  const win = browser();
  const original = save.hash;
  for (const keep of [100, 95, 90, 75, 0]) {
    save.hash = original.replace("&i=", `&base=any&keep=${keep}&save=normal&i=`);
    win.localStorage.setItem(PLAN_KEY, JSON.stringify(save));
    assert.deepEqual(readSave(win).plan, st);
  }
  save.hash = original.replace("&i=", "&keep=junk&i=");
  win.localStorage.setItem(PLAN_KEY, JSON.stringify(save));
  assert.equal(readSave(win).error, "invalid");
});
