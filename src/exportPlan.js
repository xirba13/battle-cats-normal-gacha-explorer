import { TICKET_KEYS } from "./engine/banners.js";
import { verifyPath } from "./engine/plan.js";
import { advance } from "./engine/rng.js";
import { buildHash } from "./urlstate.js";

// A plan as a file for the Android auto-clicker: every draw in order, with
// the banner to roll, the item the game must show and the seed right after
// it. The clicker needs no gacha maths. If it stops half way, the seed and
// item of the last finished draw are enough to reopen the tracker there.
export const PLAN_FORMAT = "battle-cats-normal-gacha-plan";
export const PLAN_VERSION = 1;

// `st` holds the inputs the path starts from. On a plan in progress those are
// the current ones, so only the draws still to roll are exported.
export function exportPlan(st, path, site = "") {
  if (!path?.verified || !path.steps.length) return null;
  if (!verifyPath({ ...st, bannerIds: st.banners, targets: st.items }, path).ok) return null;
  let seed = Number(st.seed);
  const draws = path.steps.map((step) => {
    for (let i = step.m; i < step.next; i++) seed = advance(seed);
    const draw = { pos: step.pos, banner: step.banner, item: step.item, seed };
    if (step.hit) draw.target = true;
    return draw;
  });
  return {
    format: PLAN_FORMAT,
    version: PLAN_VERSION,
    link: site + buildHash({ ...st, tab: "tracker" }),
    start: {
      seed: Number(st.seed),
      lastItem: st.lastItem,
      tickets: Object.fromEntries(TICKET_KEYS.map((k) => [k, st.tickets[k] || 0])),
    },
    uses: { ...path.tickets },
    draws,
  };
}

// One draw per line: readable, and far smaller than fully indented JSON on a
// plan with thousands of draws.
export function planText(plan) {
  const { draws, ...head } = plan;
  const lines = draws.map((d) => `    ${JSON.stringify(d)}`).join(",\n");
  return `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "draws": [\n${lines}\n  ]\n}\n`;
}

export const planFileName = (plan) => `battle-cats-plan-${plan.start.seed}-${plan.draws.length}-draws.json`;

export function downloadPlan(win, plan) {
  const url = win.URL.createObjectURL(new win.Blob([planText(plan)], { type: "application/json" }));
  const a = win.document.createElement("a");
  a.href = url;
  a.download = planFileName(plan);
  a.click();
  // Some browsers read the file after click() returns.
  win.setTimeout(() => win.URL.revokeObjectURL(url), 10000);
}
