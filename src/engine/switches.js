// The normal search finds the best item count, ticket cost and number of
// base draws. A player can give up some of those draws for fewer switches.
// Never spend an extra ticket, and protect both kinds of reward separately.
import { ITEMS, UPGRADES_PER_RARE_TICKET } from "./banners.js";
import { pathRewards, planRuns } from "./plan.js";
import { outcome, positionLabel } from "./track.js";

// Keep the optional pass bounded on phones. Reaching a cap always falls
// back to a checked plan, without a claim of optimality.
export const MAX_TIES = 750_000;
const MAX_NODES = 100_000;
const MAX_COSTS = 12_500_000; // 8 bytes per entry, independent of the number of paths
const MAX_VISITS = 300_000;

function baseStats(P, path) {
  const { np, rareTickets } = pathRewards(path.steps).normal;
  return {
    draws: path.tickets.normal - path.ease.offBase,
    switches: path.ease.runs - 1,
    np: P.banners[P.base].npPerCat ? np : 0,
    rareTickets: P.banners[P.base].npPerCat ? rareTickets : 0,
  };
}

export function limitsFor(P, path) {
  const reference = baseStats(P, path);
  const retain = (n) => Math.ceil((n * P.keep) / 100);
  const minCats = retain(reference.np / (P.banners[P.base].npPerCat || 1));
  const minUp = retain(reference.rareTickets) * UPGRADES_PER_RARE_TICKET;
  // Rounding whole Rare Tickets up can require more draws than the draw
  // percentage alone. A Normal(+) draw gives exactly one cat or one upgrade.
  const minDraws = Math.max(retain(reference.draws), minCats + minUp);
  return { reference, maxOff: path.tickets.normal - minDraws, minCats, minUp };
}

// Work backwards from *all* ends tied on appearances and ticket cost.
// Each saved alternative is an incoming edge to the same search state
// (same seed, dupe key, hits and ticket counts). A subsequent roll can use
// any of those prefixes. All ends have the same depth and each edge consumes
// one ticket, so Map insertion order visits children before their parents.
function buildGraph(P, ends, maxOff, expired) {
  const nodes = new Map();
  function get(label) {
    if (!nodes.has(label)) {
      nodes.set(label, { edges: [], off: Infinity, cats: 0, upgrades: 0, costs: [], seen: null });
    }
    return nodes.get(label);
  }
  for (const end of ends) if (end.nb <= maxOff) get(end).off = 0;
  let visited = 0;
  for (const [label, node] of nodes) {
    if (++visited > MAX_NODES || ((visited & 1023) === 0 && expired())) return null;
    if (!label.prev) break;
    for (let step = label; step; step = step.alt) {
      // The sweep keeps the minimum off-base prefix on the representative.
      // Even that prefix must fit when combined with the cheapest suffix.
      const off = +(P.cur[step.j] === 0 && step.j !== P.base);
      if (step.prev.nb + off + node.off > maxOff) continue;
      const parent = get(step.prev);
      const cell = P.track.cells[step.m][step.j];
      const item = step.rer ? cell.reroll.item : cell.item;
      const onBase = step.j === P.base;
      const cat = +(onBase && ITEMS[item].kind === "cat");
      const upgrade = +(onBase && ITEMS[item].kind === "upgrade");
      parent.edges.push({ step, node, off, cat });
      // Optimistic, independent bounds on the draws left.
      parent.off = Math.min(parent.off, node.off + off);
      parent.cats = Math.max(parent.cats, node.cats + cat);
      parent.upgrades = Math.max(parent.upgrades, node.upgrades + upgrade);
      // Only a banner that reaches this node needs a row.
      node.costs[step.j] = null;
    }
  }
  return nodes;
}

// Cheapest suffix starting after each banner, allowing up to k extra draws
// off base above the minimum from this node. Ignore the cat / upgrade split
// for now. One run costs more than every possible off-base draw combined,
// so this integer orders by runs, then off-base draws. With no minimum,
// just one column suffices.
function suffixCosts(nodes, limits, stride, keep, expired) {
  // Pack the rows into three flat arrays. A mixed-ticket graph can have
  // hundreds of thousands of short rows. Index 0 is an empty suffix.
  const width = (label, v) => keep ? limits.maxOff - label.nb - v.off + 1 : 1;
  let size = 1;
  let root;
  for (const [label, v] of nodes) {
    if (!label.prev) {
      root = v;
      break;
    }
    const length = width(label, v);
    if (!v.edges.length || length <= 0) continue;
    for (let j = 0; j < v.costs.length; j++) {
      if (v.costs[j] !== null) continue;
      v.costs[j] = size;
      size += length;
      if (size > MAX_COSTS) return null;
    }
  }

  const costs = new Int32Array(size).fill(1e9);
  costs[0] = 0;
  // Among suffixes with the cheapest cost, keep the range of cat counts.
  // This helps discard large groups of ties that cannot meet both minimums.
  const lo = new Uint16Array(size);
  const hi = new Uint16Array(size);
  let rows = 0;
  for (const [label, v] of nodes) {
    if ((++rows & 255) === 0 && expired()) return null;
    const length = width(label, v);
    for (let j = 0; j < v.costs.length; j++) {
      const start = v.costs[j];
      if (!start) continue;
      for (const { step, node, off, cat } of v.edges) {
        const after = node.costs[step.j];
        if (!after && node.edges.length) continue;
        const loss = keep ? node.off + off - v.off : 0;
        const cost = off + (step.j === j ? 0 : stride);
        for (let k = loss; k < length; k++) {
          const index = start + k;
          const next = after ? after + k - loss : 0;
          const value = cost + costs[next];
          if (value < costs[index]) {
            costs[index] = value;
            lo[index] = cat + lo[next];
            hi[index] = cat + hi[next];
          } else if (value === costs[index]) {
            lo[index] = Math.min(lo[index], cat + lo[next]);
            hi[index] = Math.max(hi[index], cat + hi[next]);
          }
        }
      }
    }
  }
  return { root, costs, lo, hi };
}

// A* on the tied paths. The relaxed suffix cost is a lower bound. The
// first feasible finish therefore has the fewest switches, then most base
// draws. At a fixed node, banner and reward split only the lowest run count
// matters. Buckets avoid a separate heap entry for each equally good prefix.
export function fewestSwitches(P, ends, top, limits, expired) {
  const { maxOff, minCats, minUp } = limits;
  const stride = top.tickets.normal + 1;
  const graph = buildGraph(P, ends, maxOff, expired);
  const bounds = graph && suffixCosts(graph, limits, stride, P.keep, expired);
  if (!bounds) return null;
  const buckets = new Map();
  const costs = [];
  let visits = 0;
  function enqueue(node, label) {
    const { nb, sg, cats, j } = label;
    const slack = maxOff - nb - node.off;
    if (slack < 0 || cats + node.cats < minCats || label.n - nb - cats + node.upgrades < minUp) return;
    const index = node.edges.length ? node.costs[j] + (P.keep ? slack : 0) : 0;
    const suffix = bounds.costs[index];
    let estimate = sg * stride + nb + suffix;
    // At this exact cost, the number of base draws is fixed. If even the
    // extreme splits cannot work, the true integer cost is at least one
    // higher. Never assume a count inside the range is achievable.
    const draws = top.tickets.normal - nb - (suffix % stride);
    if (cats + bounds.hi[index] < minCats || draws - cats - bounds.lo[index] < minUp) estimate++;
    // The reference already has the most base draws. Only fewer runs help.
    if (estimate >= top.ease.runs * stride) return;
    const key = (nb * stride + cats) * P.banners.length + j;
    if (!node.seen) node.seen = new Map();
    if (node.seen.get(key) <= sg) return;
    node.seen.set(key, sg);
    if (!buckets.has(estimate)) {
      buckets.set(estimate, []);
      let pos = costs.length;
      while (pos && costs[pos - 1] < estimate) pos--;
      costs.splice(pos, 0, estimate);
    }
    buckets.get(estimate).push({ node, label });
  }

  let at = { node: bounds.root, label: { prev: null, j: -1, nb: 0, sg: 0, cats: 0 } };
  while (at.node.edges.length) {
    const prev = at.label;
    for (const { step, node, off, cat } of at.node.edges) {
      if (++visits > MAX_VISITS || ((visits & 1023) === 0 && expired())) return null;
      enqueue(node, {
        s: step.s, n: step.n, l: step.l, g: step.g,
        nb: prev.nb + off, sg: prev.sg + (prev.j !== step.j ? 1 : 0), cats: prev.cats + cat,
        prev, m: step.m, j: step.j, rer: step.rer, hit: step.hit,
      });
    }
    if (!costs.length) return { winner: null };
    const cost = costs.at(-1);
    const bucket = buckets.get(cost);
    at = bucket.pop();
    if (!bucket.length) {
      buckets.delete(cost);
      costs.pop();
    }
  }
  return { winner: at.label };
}

// A cheap fallback for a capped search and for lower-ranked alternatives.
// Try merging short base runs into a neighbor. These runs cannot touch each
// other. Replay the replacement and the first roll after it so even chained
// rerolls cannot affect the rest of the route.
export function mergeRuns(P, path, limits) {
  const { base, banners, track, targets } = P;
  const { minCats, minUp, maxOff } = limits;
  const baseId = banners[base].id;
  const steps = path.steps.slice();
  const runs = planRuns(steps);
  const candidates = [];
  let start = 0;
  for (const [i, run] of runs.entries()) {
    const end = start + run.count;
    if (run.banner === baseId && !run.hits.length) {
      const neighbors = [runs[i - 1], runs[i + 1]].filter((r) => r?.ticket === "normal").map((r) => r.banner);
      if (neighbors.length) {
        const saved = neighbors.length === 2 && neighbors[0] === neighbors[1] ? 2 : 1;
        candidates.push({ start, end, neighbors, saved, cost: run.count / saved });
      }
    }
    start = end;
  }

  let { offBase, runs: count } = path.ease;
  let { cats, upgrades } = pathRewards(steps).normal;
  for (const { start, end, neighbors, saved } of candidates.sort((a, b) => a.cost - b.cost)) {
    if (offBase + end - start > maxOff) continue;
    const spent = pathRewards(steps.slice(start, end)).normal;
    if (cats - spent.cats < minCats || upgrades - spent.upgrades < minUp) continue;
    const next = steps[end]; // a plan ends on a hit, so this exists
    for (const banner of new Set(neighbors)) {
      const j = banners.findIndex((b) => b.id === banner);
      const replacement = [];
      let m = steps[start].m;
      let last = start ? steps[start - 1].item : P.lastItem;
      for (let i = start; i < end && m < next.m; i++) {
        const o = outcome(track.cells[m][j], last);
        if (targets.has(o.item)) break;
        replacement.push({
          m, pos: positionLabel(m, o.rerolled), banner, ticket: "normal",
          item: o.item, rerolled: o.rerolled, hit: false, next: m + o.advance,
        });
        m += o.advance;
        last = o.item;
      }
      if (m !== next.m || replacement.length !== end - start) continue;
      const after = outcome(track.cells[m][banners.findIndex((b) => b.id === next.banner)], last);
      if (after.item !== next.item || after.rerolled !== next.rerolled) continue;
      for (let i = start; i < end; i++) steps[i] = replacement[i - start];
      cats -= spent.cats;
      upgrades -= spent.upgrades;
      offBase += end - start;
      count -= saved;
      break;
    }
  }
  return count === path.ease.runs ? path : { ...path, steps, ease: { offBase, runs: count } };
}
