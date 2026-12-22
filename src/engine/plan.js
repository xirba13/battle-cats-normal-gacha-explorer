import { BANNER_BY_ID, ITEMS, TICKET_KEYS, UPGRADES_PER_RARE_TICKET, normalBase } from "./banners.js";
import { advance } from "./rng.js";
import { outcome, positionLabel, rollCell } from "./track.js";

// What a path's draws give besides the items you picked, by where they come
// from: Normal / Normal+ (a cat is 2 NP on Normal+, 1 on Normal; every 5 base
// upgrades are a Rare Ticket) and Lucky Ticket (a Li'l cat is 1 NP).
export function pathRewards(steps, carried = 0) {
  const normal = { cats: 0, np: 0, upgrades: 0, rareTickets: 0 };
  const lucky = { cats: 0, np: 0 };
  for (const s of steps) {
    const banner = BANNER_BY_ID[s.banner];
    if (!banner?.npPerCat) continue;
    const kind = ITEMS[s.item]?.kind;
    const from = banner.ticket === "normal" ? normal : lucky;
    if (kind === "cat") {
      from.cats++;
      from.np += banner.npPerCat;
    } else if (kind === "upgrade") {
      normal.upgrades++;
    }
  }
  normal.rareTickets = Math.floor((carried + normal.upgrades) / UPGRADES_PER_RARE_TICKET);
  return { normal, lucky };
}

// The short plan: consecutive draws on the same banner as one run, e.g.
// "Normal+ ×10 → Lucky Ticket ×1 → Normal+ ×9 → Catseye ×1". Each run keeps
// its first/last step and the wanted items it collects.
export function planRuns(steps) {
  const runs = [];
  for (const [i, s] of steps.entries()) {
    const run = runs[runs.length - 1];
    if (run && run.banner === s.banner) {
      run.count++;
      run.to = s;
    } else {
      runs.push({ banner: s.banner, ticket: s.ticket, count: 1, from: s, to: s, hits: [] });
    }
    runs[runs.length - 1].through = i + 1;
    if (s.hit) runs[runs.length - 1].hits.push(s);
  }
  return runs;
}

// The inputs already reflect the checked steps. Reconstruct the starting
// balances for display only, so the numbers on earlier steps stay put.
export function ticketsLeft(runs, tickets, completed = 0) {
  const left = { normal: tickets.normal || 0, lucky: tickets.lucky || 0, luckyG: tickets.luckyG || 0 };
  for (let i = 0; i < completed; i++) left[runs[i].ticket] += runs[i].count;
  return runs.map((r) => {
    left[r.ticket] -= r.count;
    return { ...left };
  });
}

const emptyTickets = () => ({ normal: 0, lucky: 0, luckyG: 0 });

// A duplicate counts once, even during a continuous run of Normal+.
// An even number of re-picks returns to the same track, so the number
// of actual A/B switches can be smaller than the number of duplicates.
export function pathEase(steps, baseBannerId) {
  let runs = 0;
  let duplicates = 0;
  let trackSwitches = 0;
  let skippedRows = 0;
  let offBase = 0;
  let detours = 0;
  let previous = "";
  for (const step of steps) {
    if (step.banner !== previous) runs++;
    if (step.rerolled) duplicates++;
    // Both 52B → 54A and 55A → 57A skip a row. A → B can switch
    // tracks with no skipped row at all.
    skippedRows += (step.next >> 1) - (step.m >> 1) - 1;
    if ((step.next - step.m) % 2 === 1) trackSwitches++;
    if (step.ticket === "normal" && step.banner !== baseBannerId) {
      offBase++;
      if (!step.hit) detours++;
    }
    previous = step.banner;
  }
  return { runs, duplicates, trackSwitches, skippedRows, changes: Math.max(0, runs - 1) + duplicates, offBase, detours };
}

// Independently replay from the original seed. A gap between rolls is an
// error too: advancing through a gap would make a bad checkpoint look valid.
export function verifyPath(input, path) {
  const errors = [];
  let seed = Number(input.seed) >>> 0;
  let m = 0;
  let last = input.lastItem || "";
  const used = emptyTickets();
  const wanted = new Set(input.targets);
  let hits = 0;
  for (const [i, step] of path.steps.entries()) {
    const banner = BANNER_BY_ID[step.banner];
    if (!banner || !input.bannerIds.includes(step.banner)) {
      return { ok: false, errors: [`step ${i + 1}: unavailable banner ${step.banner}`] };
    }
    const o = outcome(rollCell(seed, banner), last);
    const hit = wanted.has(o.item);
    if (m !== step.m || step.pos !== positionLabel(m, o.rerolled)) errors.push(`step ${i + 1}: wrong starting position`);
    if (o.item !== step.item || o.rerolled !== step.rerolled || hit !== step.hit) errors.push(`step ${i + 1}: wrong result`);
    if (step.ticket !== banner.ticket) errors.push(`step ${i + 1}: wrong ticket`);
    for (let k = 0; k < o.advance; k++) seed = advance(seed);
    m += o.advance;
    if (m !== step.next) errors.push(`step ${i + 1}: wrong landing position`);
    if (hit) hits++;
    last = o.item;
    used[banner.ticket]++;
  }
  for (const k of TICKET_KEYS) {
    if (used[k] > (input.tickets?.[k] || 0) || path.tickets[k] !== used[k]) errors.push(`invalid ${k} cost`);
  }
  const ease = pathEase(path.steps, normalBase(input.bannerIds, input.baseBannerId ?? input.base));
  if (hits !== path.appearances || !path.steps.at(-1)?.hit || ease.runs !== path.ease.runs ||
      ease.changes !== path.ease.changes || ease.duplicates !== path.ease.duplicates ||
      ease.trackSwitches !== path.ease.trackSwitches || ease.skippedRows !== path.ease.skippedRows) errors.push("wrong path totals");
  if (path.ease.offBase !== ease.offBase || path.ease.detours !== ease.detours) {
    errors.push("wrong base draw count");
  }
  if (path.end.seed !== seed || path.end.m !== m || path.end.lastItem !== last || path.end.pos !== positionLabel(m)) {
    errors.push("wrong end state");
  }
  return { ok: errors.length === 0, errors };
}

// A run button means "I finished everything up to and including this run".
// Spend each ticket once. The seed index is the actual landing position,
// including any number of dupe re-picks, never 2 * the number of tickets.
export function followThrough(st, track, path, through) {
  if (!path.verified || track.seed !== Number(st.seed) || !Number.isInteger(through) ||
      through < 1 || through > path.steps.length) return null;
  const prior = st.progress?.remaining.length ? st.progress : null;
  if (prior && (path.steps.length !== prior.remaining.length ||
      path.steps.some((step, i) => step.banner !== prior.remaining[i]))) return null;
  // A verified plan belongs to a particular seed, last item and ticket
  // budget. Check against the current inputs before updating any of them.
  if (!verifyPath({ ...st, bannerIds: st.banners, targets: st.items }, path).ok) return null;
  const steps = path.steps.slice(0, through);
  const last = steps.at(-1);
  if (last.banner === path.steps[through]?.banner || track.seeds[last.next] == null) return null;
  const tickets = { ...st.tickets };
  for (const step of steps) {
    if (!st.banners.includes(step.banner) || !(tickets[step.ticket] > 0)) return null;
    tickets[step.ticket]--;
  }
  // Old history entries only stored the pending draws. In that case the
  // visible history starts with the first step recorded after the update.
  const origin = prior?.played ? prior : null;
  return {
    seed: String(track.seeds[last.next]),
    lastItem: last.item,
    tickets,
    progress: {
      done: (prior?.done ?? 0) + through,
      carry: ((prior?.carry ?? 0) + pathRewards(steps).normal.upgrades) % UPGRADES_PER_RARE_TICKET,
      startSeed: origin?.startSeed ?? track.seed,
      startItem: origin?.startItem ?? st.lastItem,
      played: [...(origin?.played ?? []), ...steps.map((s) => s.banner)],
      remaining: path.steps.slice(through).map((s) => s.banner),
      endSeed: path.end.seed,
    },
  };
}

// Replay a compact banner list without building a table. Used both for
// checked steps and for validating a saved plan before offering it to roll.
export function replayBanners(st, order, seed, last) {
  if ((seed >>> 0) !== seed || typeof last !== "string" || (last && !Object.hasOwn(ITEMS, last))) return null;
  let m = 0;
  const wanted = new Set(st.items);
  const steps = [];
  for (const id of order) {
    if (!st.banners.includes(id)) return null;
    const banner = BANNER_BY_ID[id];
    const o = outcome(rollCell(seed, banner), last);
    steps.push({
      m, pos: positionLabel(m, o.rerolled), banner: id, ticket: banner.ticket,
      item: o.item, rerolled: o.rerolled, hit: wanted.has(o.item), next: m + o.advance,
    });
    for (let i = 0; i < o.advance; i++) seed = advance(seed);
    m += o.advance;
    last = o.item;
  }
  return { seed, last, steps };
}

// Checked steps use the original track, independently of the current
// table, which may have no tickets or rows left for these rolls.
export function completedRuns(st) {
  const p = st.progress;
  if (!Array.isArray(p?.played) || !p.played.length || p.played.length > p.done) return [];
  const played = replayBanners(st, p.played, p.startSeed, p.startItem);
  if (!played || played.seed !== Number(st.seed) || played.last !== st.lastItem) return [];
  const runs = planRuns(played.steps);
  for (const run of runs) run.through += p.done - played.steps.length;
  return runs;
}

// Only upcoming steps can be followed. Rebuild them from the new 1A so
// positions, rerolls and ticket counts stay aligned after Back or reload.
export function remainingPlan(st, track, baseBannerId) {
  const pending = st.progress?.remaining;
  if (!pending?.length || track.seed !== Number(st.seed)) return null;
  const wanted = new Set(st.items);
  const tickets = emptyTickets();
  const steps = [];
  let m = 0;
  let last = st.lastItem;
  let appearances = 0;
  for (const id of pending) {
    const j = track.banners.findIndex((b) => b.id === id);
    if (j < 0 || !track.cells[m]) return null;
    const { ticket } = track.banners[j];
    if (++tickets[ticket] > st.tickets[ticket]) return null;
    const o = outcome(track.cells[m][j], last);
    const hit = wanted.has(o.item);
    if (hit) appearances++;
    steps.push({
      m, pos: positionLabel(m, o.rerolled), banner: id, ticket,
      item: o.item, rerolled: o.rerolled, hit, next: m + o.advance,
    });
    last = o.item;
    m += o.advance;
  }
  const end = { seed: track.seeds[m], m, pos: positionLabel(m), lastItem: last };
  if (end.seed !== st.progress.endSeed) return null;
  const path = { steps, end, tickets, appearances, ease: pathEase(steps, baseBannerId) };
  const input = { ...st, baseBannerId, bannerIds: st.banners, targets: st.items };
  return verifyPath(input, path).ok ? { ...path, verified: true } : null;
}
