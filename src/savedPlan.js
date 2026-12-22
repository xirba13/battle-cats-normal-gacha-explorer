import { UPGRADES_PER_RARE_TICKET } from "./engine/banners.js";
import { pathRewards, replayBanners } from "./engine/plan.js";
import { buildHash, MAX_TICKETS, parseHash } from "./urlstate.js";

// Keep one compact save on this origin. The public link still contains
// inputs only. No track cells, search results or DOM state are persisted.
export const PLAN_KEY = "bc-normal-gacha-explorer:plan:v1";
const LIMIT = 3 * MAX_TICKETS;

export function selectedProgress(st, path) {
  if (!path?.verified || !path.steps.length) return null;
  return {
    done: 0, carry: 0, startSeed: Number(st.seed), startItem: st.lastItem,
    played: [], remaining: path.steps.map((step) => step.banner), endSeed: path.end.seed, undo: [],
  };
}

// Each click can cover many groups. Save just the previous draw counts so
// Undo still works in a new tab, without storing a second copy of the route.
export function recordClick(previous, progress) {
  return { ...progress, undo: [...(previous?.undo ?? []), previous?.played?.length ?? 0] };
}

export function undoClick(st) {
  const p = st.progress;
  const keep = p?.undo?.at(-1);
  if (keep == null) return null;
  const played = p.played.slice(0, keep);
  const before = replayBanners(st, played, p.startSeed, p.startItem);
  const returned = p.played.slice(keep);
  const rolls = replayBanners(st, returned, before.seed, before.last);
  const tickets = { ...st.tickets };
  for (const step of rolls.steps) tickets[step.ticket]++;
  const n = UPGRADES_PER_RARE_TICKET;
  const carry = (p.carry + n - pathRewards(rolls.steps).normal.upgrades % n) % n;
  return {
    seed: String(before.seed), lastItem: before.last, tickets,
    progress: {
      ...p, played, remaining: returned.concat(p.remaining), done: p.done - returned.length,
      carry, undo: p.undo.slice(0, -1),
    },
  };
}

// History from the earliest tracker had only the remaining banner IDs.
// Such entries can still be followed, but we cannot invent the missing rolls.
export function checkedProgress(st, p) {
  if (!st.seed || !st.items.length || !p || !Array.isArray(p.remaining) ||
      !Number.isInteger(p.done) || p.done < 0 || p.done + p.remaining.length > LIMIT ||
      !Number.isInteger(p.carry) || p.carry < 0 || p.carry >= UPGRADES_PER_RARE_TICKET) return null;
  const played = p.played === undefined && p.done > 0 ? [] : p.played;
  if (!Array.isArray(played) || played.length > p.done || (!played.length && !p.remaining.length)) return null;
  const undo = p.undo ?? [];
  if (!Array.isArray(undo) || undo.length > played.length || undo.some((at, i) =>
    !Number.isInteger(at) || at < 0 || at >= played.length ||
    (i > 0 && at <= undo[i - 1]) || (at > 0 && played[at] === played[at - 1])
  )) return null;
  if (played.length && played.at(-1) === p.remaining[0]) return null;
  const startSeed = p.played === undefined ? Number(st.seed) : p.startSeed;
  const startItem = p.played === undefined ? st.lastItem : p.startItem;
  const past = replayBanners(st, played, startSeed, startItem);
  if (!past || past.seed !== Number(st.seed) || past.last !== st.lastItem) return null;
  if (played.length === p.done &&
      pathRewards(past.steps).normal.upgrades % UPGRADES_PER_RARE_TICKET !== p.carry) return null;
  const future = replayBanners(st, p.remaining, past.seed, past.last);
  if (!future || future.seed !== p.endSeed || !(future.steps.at(-1) ?? past.steps.at(-1))?.hit) return null;
  const original = { ...st.tickets };
  const left = { ...st.tickets };
  for (const step of past.steps) if (++original[step.ticket] > MAX_TICKETS) return null;
  for (const step of future.steps) if (--left[step.ticket] < 0) return null;
  return { done: p.done, carry: p.carry, startSeed, startItem, played, remaining: p.remaining, endSeed: p.endSeed, undo };
}

export function snapshot(st) {
  const { progress } = st;
  const save = { hash: buildHash({ ...st, tab: "tracker" }), progress, showLeft: !!st.showLeft };
  // Only migrated history can include draws from before the banner log.
  if (progress.done > progress.played.length) save.earlier = progress.done - progress.played.length;
  return save;
}

function sameInputs(st, saved) {
  return buildHash({ ...st, tab: "tracker", depth: saved.depth }) === buildHash(saved);
}

export function samePlan(st, saved) {
  return !!st?.progress && !!saved && sameInputs(st, saved) &&
    (st.progress === saved.progress || JSON.stringify(st.progress) === JSON.stringify(saved.progress));
}

// Only the tab that chose an unstarted route can change that choice
// automatically. A passive tab must never echo storage events back.
export function shouldSaveSelection(st, saved, current) {
  if (saved.cleared || saved.error) return false;
  if (!saved.plan) return true;
  if (st.progress || !saved.own || saved.plan.progress.done) return false;
  return !current || saved.plan.depth !== st.depth || !!saved.plan.showLeft !== !!st.showLeft;
}

export function readSave(browser) {
  let raw;
  try {
    raw = browser.localStorage.getItem(PLAN_KEY);
  } catch {
    return { error: "unavailable" };
  }
  // Clearing removes the key entirely. Keep the opt-out in this tab's
  // history so that reloading its still-visible plan doesn't recreate it.
  if (raw === null) return browser.history?.state?.cleared ? { cleared: true } : {};
  try {
    // 29,997 draws, plus at most one Undo offset per draw.
    if (raw.length > 500000) throw new Error();
    const data = JSON.parse(raw);
    if (typeof data.hash !== "string" || data.hash.length > 8192) throw new Error();
    const st = parseHash(data.hash);
    // Old saves can contain the retired planning options. The exact played
    // and pending rolls still belong to the user, including an alternative.
    const inputs = data.hash.replace(/&(?:keep=(?:100|95|90|75|0)|save=normal|base=any)(?=&|$)/g, "");
    if (st.tab !== "tracker" || buildHash(st) !== inputs) throw new Error();
    const progress = checkedProgress(st, data.progress);
    if (!progress || !Array.isArray(data.progress.played) ||
        progress.done - progress.played.length !== (data.earlier ?? 0)) throw new Error();
    return { plan: { ...st, progress, showLeft: data.showLeft === true } };
  } catch {
    return { error: "invalid" };
  }
}

// Accessing localStorage itself can throw. Quota errors must also leave
// the tracker, URL and in-tab Undo usable.
export function writeSave(browser, st) {
  try {
    if (st) browser.localStorage.setItem(PLAN_KEY, JSON.stringify(snapshot(st)));
    else browser.localStorage.removeItem(PLAN_KEY);
    return st ? { plan: { ...st, tab: "tracker", canBack: false }, own: true } : { cleared: true };
  } catch {
    return { ...readSave(browser), error: "unavailable" };
  }
}

export function initialState(hash, entry, saved) {
  const st = parseHash(hash);
  if (entry?.hash === hash) {
    const progress = checkedProgress(st, entry.progress);
    if (progress) return { ...st, progress, showLeft: !!entry.showLeft, canBack: !!entry.canBack };
    // A user who chose Find new paths should stay in the search. An
    // unstarted selected alternative, however, must survive a tab restore.
    if (entry.search && (!saved || saved.progress.done || !sameInputs(st, saved))) {
      return { ...st, showLeft: !!entry.showLeft };
    }
  }
  // Only a fresh visit (or the same inputs) can auto-resume. Back and
  // Forward supply no saved plan and always use their own history entry.
  if (saved && !hash) return saved;
  if (saved && sameInputs(st, saved)) {
    return { ...st, progress: saved.progress, showLeft: saved.showLeft };
  }
  return st;
}
