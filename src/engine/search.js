// The same ordering drives the preview, the exact ticket search and the
// independent replay of their winners. End immediately on the final hit.
import { BANNER_BY_ID, DETOUR_LIMIT, baseRowLimit, normalBase } from "./banners.js";
import { pathEase, replayBanners, verifyPath } from "./plan.js";
import { reachRoutes } from "./reach.js";
import { compareCosts, costLimits, makeGraph, optimum, priorities } from "./split.js";
import { MAX_ROWS, buildTrack, positionLabel, reachability } from "./track.js";

export { verifyPath };
export const DEFAULTS = { timeBudgetMs: 10_000, maxLabels: 1_500_000, topK: 10, detourLimit: DETOUR_LIMIT };
const TICKET_INDEX = { normal: 0, lucky: 1, luckyG: 2 };
const keys = ["normal", "lucky", "luckyG"];

export function prepare(input, detourLimit = DETOUR_LIMIT) {
  const seed = Number(input.seed) >>> 0;
  const lastItem = input.lastItem || "";
  const budget = keys.map((k) => Math.min(9999, Math.max(0, Math.floor(Number(input.tickets?.[k]) || 0))));
  const banners = [...new Set(input.bannerIds)].map((id) => BANNER_BY_ID[id])
    .filter((b) => b && budget[TICKET_INDEX[b.ticket]] > 0);
  const kind = banners.map((b) => TICKET_INDEX[b.ticket]);
  for (let k = 0; k < budget.length; k++) if (!kind.includes(k)) budget[k] = 0;
  const targets = new Set(input.targets);
  const T = budget[0] + budget[1] + budget[2];
  const J = banners.length;
  if (!J || !T || !targets.size) return null;
  const rowLimit = baseRowLimit(banners, T, input.priority);
  const states = rowLimit ? 2 * rowLimit : Math.min(5 * T + 4, 2 * MAX_ROWS + 8);
  const track = buildTrack(seed, banners, states + 8);
  const reach = reachability(track, lastItem, banners.map(() => true));
  const baseId = normalBase(input.bannerIds, input.baseBannerId);
  const base = banners.findIndex((b) => b.id === baseId && b.ticket === "normal");
  // "Reach farther" needs a base to stay on, like the base preference.
  const farther = input.priority === "reach" && baseRowLimit(banners, T) !== null;
  const preferBase = rowLimit !== null || farther;
  // A row on either track for every usable ticket. Extra seed advances
  // still affect every roll, but only the short route can chase a target
  // past that range. A single banner has only one possible trajectory.
  const M = rowLimit ? 2 * rowLimit : reach.deepest(T) + 1;
  const order = kind.map((_, j) => j).sort((a, b) => +(b === base) - +(a === base));
  const P = { seed, lastItem, budget, kind, banners, targets, track, reach, M, T, J, base, baseId, preferBase, farther,
    fullRange: rowLimit === null, worth: farther ? detourLimit : 1, maxCosts: costLimits(preferBase, budget), order };
  return Object.assign(P, makeGraph(P));
}

// The score `s` is the number of targets. With "Reach farther" each one is
// worth DETOUR_LIMIT points and a detour takes one away. For the same
// points, more targets win.
const compare = (a, b) => b.s - a.s || b.count - a.count || compareCosts(a.cost, b.cost);
const fastest = (a, b) => b.s - a.s || a.total - b.total || compare(a, b);

// Retain both fast paths (more opportunities near the ticket limit) and
// easy paths, plus a spread of ticket balances so a scarce kind can be
// saved for a later target. Only the exact pass can certify the result.
function pick(labels, width) {
  if (labels.length <= width) return labels;
  const fastestFirst = labels.sort(fastest);
  if (width === 1) return [fastestFirst[0]];
  if (width === 2) {
    const first = fastestFirst[0];
    const second = labels.slice(1).sort((a, b) => b.s - a.s || a.pressure - b.pressure || compare(a, b))[0];
    return [first, second];
  }
  const best = new Set(fastestFirst.slice(0, Math.ceil(width / 3)));
  labels.sort(compare);
  for (const x of labels) {
    best.add(x);
    if (best.size >= Math.ceil(2 * width / 3)) break;
  }
  if (best.size < width) {
    labels.sort((a, b) => b.s - a.s || a.pressure - b.pressure || compare(a, b));
    for (const x of labels) {
      best.add(x);
      if (best.size === width) break;
    }
  }
  return best;
}

function unpack(label) {
  const draws = new Array(label.total);
  for (let x = label; x.prev; x = x.prev) draws[x.total - 1] = x.j;
  return draws;
}

function preview(P, width, count) {
  const { rows, root, J, hits, points, dupe, next, kind, budget, base, order, skips } = P;
  const buckets = new Array(rows);
  const ends = [];
  let created = 0;
  buckets[root] = [{ s: 0, count: 0, n: 0, l: 0, g: 0, j: -1, total: 0, baseCount: 0, detours: 0,
    bannerChanges: 0, flips: 0, duplicates: 0, skipped: 0, prev: null, sig: 0 }];
  const scale = budget.map((k) => 1 / Math.max(1, k));
  let signature = 0;
  const finish = () => {
    ends.sort(compare);
    const seen = new Set();
    let w = 0;
    for (const end of ends) {
      if (seen.has(end.sig)) continue;
      seen.add(end.sig);
      ends[w++] = end;
      if (w >= count) break;
    }
    ends.length = w;
  };
  for (let row = root; row < rows; row++) {
    const labels = buckets[row];
    if (!labels) continue;
    buckets[row] = null;
    let sigs;
    for (const lab of pick(labels, width)) {
      for (const j of order) {
        const c = kind[j];
        const n = lab.n + +(c === 0);
        const l = lab.l + +(c === 1);
        const g = lab.g + +(c === 2);
        if (n > budget[0] || l > budget[1] || g > budget[2]) continue;
        const k = row * J + j;
        const hit = hits[k];
        const total = lab.total + 1;
        const dest = next[k];
        const more = total < P.T && dest && P.upper[dest] > 0;
        if (!more && !hit) continue;
        let sig = lab.sig;
        if (hit) {
          sigs ??= new Map();
          const id = lab.sig * J + j;
          if (!sigs.has(id)) sigs.set(id, ++signature);
          sig = sigs.get(id);
        }
        const baseCount = lab.baseCount + +(j === base);
        const detours = lab.detours + +(c === 0 && j !== base && !hit);
        const bannerChanges = lab.bannerChanges + +(lab.j >= 0 && lab.j !== j);
        const duplicates = lab.duplicates + dupe[k];
        const flips = lab.flips + P.flips[k];
        const skipped = lab.skipped + skips[k];
        const label = {
          s: lab.s + points[k], count: lab.count + hit, n, l, g, j, total, prev: lab, sig,
          baseCount, detours, bannerChanges, flips, duplicates, skipped,
          cost: priorities(P.preferBase, detours, baseCount, total, bannerChanges, flips, duplicates, skipped),
          pressure: Math.max(n * scale[0], l * scale[1], g * scale[2]),
        };
        created++;
        if (hit && label.s >= 0) ends.push(label);
        if (more) {
          const list = (buckets[dest] ??= []);
          const old = list.findIndex((a) => a.j === j && a.n === n && a.l === l && a.g === g);
          if (old < 0) list.push(label);
          else if (compare(label, list[old]) < 0) list[old] = label;
        }
      }
    }
    if (ends.length > 2000) finish();
  }
  finish();
  return { draws: ends.map(unpack), created };
}

function evaluate(P, input, draws) {
  const order = draws.map((j) => P.banners[j].id);
  const { steps, seed, last } = replayBanners({ items: P.targets, banners: input.bannerIds }, order, P.seed, P.lastItem);
  const tickets = { normal: 0, lucky: 0, luckyG: 0 };
  let appearances = 0;
  for (const s of steps) {
    tickets[s.ticket]++;
    if (s.hit) appearances++;
  }
  const m = steps.at(-1).next;
  const ease = pathEase(steps, P.baseId);
  const end = { seed, m, pos: positionLabel(m), lastItem: last };
  const path = { steps, end, tickets, appearances, ease };
  path.verified = verifyPath(input, path).ok;
  return path;
}

function rank(P, path) {
  const { ease, steps, tickets, appearances } = path;
  const base = tickets.normal - ease.offBase;
  return {
    s: P.farther ? P.worth * appearances - ease.detours : appearances,
    count: appearances,
    cost: priorities(P.preferBase, ease.detours, base, steps.length,
      ease.runs - 1, ease.trackSwitches, ease.duplicates, ease.skippedRows),
  };
}

function plans(P, candidates, count) {
  const sorted = candidates.map((path) => ({ ...rank(P, path), path }));
  const seen = new Set();
  const paths = [];
  for (const { s, path } of sorted.sort(compare)) {
    if (s < 0) break; // its targets aren't worth the detours
    const sig = path.steps.filter((s) => s.hit).map((s) => s.pos + "." + s.banner).join(",");
    if (seen.has(sig)) continue;
    seen.add(sig);
    paths.push(path);
    if (paths.length >= count) break;
  }
  return paths;
}

export function findPaths(input, options = {}) {
  const { timeBudgetMs, maxLabels, topK, detourLimit } = { ...DEFAULTS, ...options };
  const now = options.now ?? (() => performance.now());
  const t0 = now();
  const expired = () => now() - t0 > timeBudgetMs;
  const stats = (phase, labels, entries = 0) => ({ phase, topK, timeBudgetMs, ms: Math.round(now() - t0), labels, entries });
  const P = prepare(input, detourLimit);
  if (!P || !P.upper[P.root]) return { paths: [], exact: true, stats: stats("exact", 0) };
  const fast = P.farther ? reachRoutes(P, expired) : [];
  const width = Math.min(24, Math.max(2, Math.floor(850000 / (P.rows * P.J))));
  const quick = fast.length && expired() ? { draws: [], created: 0 } : preview(P, width, topK);
  const paths = plans(P, [...fast, ...quick.draws].map((draws) => evaluate(P, input, draws)), topK);
  const first = paths.length ? rank(P, paths[0]) : { count: 0, s: 0 };
  if (P.J === 1) return { paths, exact: true, stats: stats("exact", quick.created) };
  options.onUpdate?.({ paths, exact: false, stats: stats("quick", quick.created) });
  const onSteps = options.onUpdate && ((draws) => {
    const path = evaluate(P, input, draws);
    if (path.verified) options.onUpdate({
      paths: [path], exact: false,
      stats: { ...stats("steps", quick.created), minSteps: path.ease.runs, upper: path.appearances },
    });
  });
  const solved = optimum(P, { count: first.count, points: first.s }, { maxLabels, expired, onSteps });
  const result = solved.draws.length
    ? plans(P, [evaluate(P, input, solved.draws), ...paths], topK)
    : paths;
  return {
    paths: result, exact: solved.exact,
    stats: {
      ...stats(solved.exact ? "exact" : "capped", quick.created, solved.entries),
      upper: solved.upper, minSteps: solved.minSteps,
    },
  };
}
