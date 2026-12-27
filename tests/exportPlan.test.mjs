import { test } from "node:test";
import assert from "node:assert/strict";
import { findPaths } from "../src/engine/search.js";
import { followThrough, planRuns, remainingPlan, replayBanners } from "../src/engine/plan.js";
import { baseBannerId, deriveTracker } from "../src/derive.js";
import { PRIORITIES, parseHash } from "../src/urlstate.js";
import { PLAN_FORMAT, exportPlan, planFileName, planText } from "../src/exportPlan.js";

const SITE = "https://example.test/";
const mixed = parseHash("#s=42&t=30.8.5&b=np,ce,lt,ltg&i=dark-catseye,uber-rare-catseye,catamin-c,treasure-radar");
const search = (st) => findPaths({
  seed: Number(st.seed), lastItem: st.lastItem, tickets: st.tickets, bannerIds: st.banners,
  targets: st.items, baseBannerId: baseBannerId(st), priority: st.priority,
}).paths;

test("every exported draw matches an independent replay, rerolls included", () => {
  let rerolls = 0;
  for (const path of search(mixed)) {
    const plan = exportPlan(mixed, path, SITE);
    assert.equal(plan.draws.length, path.steps.length);
    let seed = plan.start.seed;
    let last = plan.start.lastItem;
    for (const [i, draw] of plan.draws.entries()) {
      const one = replayBanners(mixed, [draw.banner], seed, last);
      assert.equal(one.steps[0].item, draw.item);
      assert.equal(one.seed, draw.seed);
      assert.equal(!!draw.target, one.steps[0].hit);
      assert.equal(draw.pos, path.steps[i].pos);
      if (one.steps[0].rerolled) rerolls++;
      seed = one.seed;
      last = draw.item;
    }
    assert.equal(seed, path.end.seed);
    assert.equal(last, path.end.lastItem);
  }
  assert.ok(rerolls > 0, "the sample must cover duplicates");
});

test("the link reopens the same inputs, whatever the preference", () => {
  for (const priority of PRIORITIES) {
    const st = { ...mixed, priority };
    const [path] = search(st);
    const plan = exportPlan({ ...st, tab: "help" }, path, SITE);
    assert.ok(plan.link.startsWith(`${SITE}#`));
    assert.deepEqual(parseHash(plan.link.slice(SITE.length)), st);
    assert.equal(plan.draws.filter((d) => d.target).length, path.appearances);
    assert.deepEqual([plan.format, plan.version], [PLAN_FORMAT, 1]); // what the clicker can read
  }
});

test("a plan in progress exports only the draws still to roll", () => {
  const path = search(mixed)[0];
  const through = planRuns(path.steps)[0].through;
  const st = { ...mixed, ...followThrough(mixed, deriveTracker(mixed).track, path, through) };
  const plan = exportPlan(st, remainingPlan(st, deriveTracker(st).track, baseBannerId(st)), SITE);
  const whole = exportPlan(mixed, path, SITE);
  assert.equal(plan.start.seed, whole.draws[through - 1].seed);
  assert.equal(plan.start.lastItem, whole.draws[through - 1].item);
  const bare = (draws) => draws.map(({ pos, ...d }) => d); // positions restart at 1A
  assert.deepEqual(bare(plan.draws), bare(whole.draws.slice(through)));
});

test("unverified paths and paths of other inputs are refused", () => {
  const path = search(mixed)[0];
  assert.equal(exportPlan(mixed, null), null);
  assert.equal(exportPlan(mixed, { ...path, verified: false }), null);
  assert.equal(exportPlan({ ...mixed, seed: "43" }, path), null);
  assert.equal(exportPlan({ ...mixed, tickets: { normal: 0, lucky: 0, luckyG: 0 } }, path), null);
});

test("the file is valid JSON with one draw per line", () => {
  const plan = exportPlan(mixed, search(mixed)[0], SITE);
  const text = planText(plan);
  assert.deepEqual(JSON.parse(text), plan);
  assert.equal(text.split("\n").filter((l) => l.startsWith('    {"pos"')).length, plan.draws.length);
  assert.match(planFileName(plan), /^battle-cats-plan-42-\d+-draws\.json$/);
});
