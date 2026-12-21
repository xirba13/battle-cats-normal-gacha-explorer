// Exact search for normal tickets plus one Lucky ticket kind. For a fixed
// target count the ticket we want to save is the first cost to minimize.
// Only the OTHER balance needs to be a dimension of the table. If the
// cheapest suffix uses too many saved tickets, every suffix does.
import { ITEMS } from "./banners.js";
import { outcome } from "./track.js";

const MAX_NODES = 80_000;
const MAX_CHOICES = 24_000_000; // total cells across all passes
const MAX_VISITS = 350_000;
const EMPTY = { n: 0, l: 0, g: 0 };

// A state describes the seed position, dupe key and number of hits still
// needed. Build just the part of the track that can reach the chosen goal.
// lo..hi is an inclusive range of possible remaining non-priority tickets.
// Gaps in the range are harmless: replay starts at the real balance.
function graphFor(P, bound, goal, other, limits) {
  const { M, T, cur, budget, lastItem, track, targets, reach, keyAt } = P;
  const levels = new Array(M);
  const nodes = [];
  let required = 0;
  const savedBudget = T - budget[other];
  const order = cur.map((_, j) => j).sort((a, b) => +(b === P.base) - +(a === P.base));
  function state(m, key, h, depth, lo, hi, prev) {
    // Ask with all tickets available. This may underestimate the required
    // rolls, which is safe for pruning even when the bound tracks one kind.
    const need = bound.need(m, key, h, EMPTY);
    if (depth + need > T) return null;
    lo = Math.max(0, lo, need - savedBudget);
    hi = Math.min(hi, T - depth);
    if (lo > hi) return null;
    const id = h * reach.width + reach.slotOf(m, key);
    const level = (levels[m] ??= new Map());
    let node = level.get(id);
    if (!node) {
      node = { m, key, h, depth, lo, hi, edges: [], rows: [], readers: 0 };
      level.set(id, node);
    } else {
      node.lo = Math.min(node.lo, lo);
      node.hi = Math.max(node.hi, hi);
      node.depth = Math.min(node.depth, depth);
    }
    node.rows[prev] ??= { prev };
    node.readers++;
    return node;
  }

  state(0, keyAt(0, lastItem), goal, 0, budget[other], budget[other], cur.length);
  for (const level of levels) {
    if (!level) continue;
    for (const node of level.values()) {
      if (nodes.length >= MAX_NODES || (nodes.length % 1024 === 0 && limits.expired())) return null;
      nodes.push(node);
      const { m, key, h, lo, hi, depth } = node;
      // No more incoming edges can arrive at this position. Stop building
      // large graphs as soon as we know their choices won't fit.
      for (const row of node.rows) if (row) required += hi - lo + 1;
      if (limits.entries + required > limits.max) return null;
      for (const j of order) {
        const used = +(cur[j] === other);
        if (hi < used) continue;
        const o = outcome(track.cells[m][j], key);
        const nextM = m + o.advance;
        if (nextM >= M) continue;
        const hit = targets.has(o.item);
        const remaining = h - hit;
        const next = remaining ? state(nextM, keyAt(nextM, o.item), remaining, depth + 1, lo - used, hi - used, j) : null;
        if (remaining && !next) continue;
        const cat = j === P.base && ITEMS[o.item].kind === "cat";
        node.edges.push({ j, used, off: +(cur[j] === 0 && j !== P.base), hit, rer: o.rerolled, cat, next });
      }
    }
  }
  return nodes;
}

// The ticket split is now fixed. Bound the other balance at each
// position using what could still be spent on a winning suffix.
function narrow(nodes, P, bound, other, best) {
  const total = best.n + best.l + best.g;
  const left = P.budget[other] - [best.n, best.l, best.g][other]; // unspent at the last hit
  let size = 0;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    let lo = Infinity;
    let hi = -1;
    if (node.depth + bound.need(node.m, node.key, node.h, EMPTY) <= total) {
      for (const { next, used } of node.edges) {
        if (next && next.lo > next.hi) continue;
        lo = Math.min(lo, used + (next?.lo ?? left));
        hi = Math.max(hi, used + (next?.hi ?? left));
      }
    }
    node.lo = Math.max(node.lo, lo);
    node.hi = Math.min(node.hi, hi, total - node.depth + left);
    if (node.lo > node.hi) continue;
    for (const row of node.rows) if (row) size += node.hi - node.lo + 1;
  }
  return size;
}

function append(P, prev, node, { j, off, hit, rer, cat }) {
  const kind = P.cur[j];
  return {
    prev, j, m: node.m, hit, rer, s: prev.s + hit,
    n: prev.n + (kind === 0), l: prev.l + (kind === 1), g: prev.g + (kind === 2),
    nb: prev.nb + off, sg: prev.sg + (prev.j !== j), cats: prev.cats + cat,
  };
}

// Work backwards. Always minimize saved tickets, then other tickets.
// The final cost weights off-base draws and runs. For percentage plans
// keep all tied edges in a byte and their range of off-base draws.
function optimize(P, nodes, other, limits, runWeight, offWeight, floors = null) {
  const { T, cur, budget } = P;
  const otherWeight = budget[0] * offWeight + T * runWeight + 1;
  const savedWeight = (budget[other] + 1) * otherWeight;
  // Every legal path has a smaller cost than spending one extra ticket
  // of the priority kind. Keep all feasible costs exact in JS numbers.
  const impossible = (T - budget[other] + 1) * savedWeight;
  if (!Number.isSafeInteger(impossible)) return null;
  let checkAt = limits.entries;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    const width = node.hi - node.lo + 1;
    node.left = node.readers;
    for (const row of node.rows) {
      if (!row || width <= 0) continue;
      limits.entries += width;
      if (limits.entries > limits.max) return null;
      if (limits.entries >= checkAt) {
        if (limits.expired()) return null;
        checkAt = limits.entries + 65536;
      }
      const costs = new Float64Array(width).fill(impossible);
      const choices = new Uint8Array(width);
      row.costs = costs;
      row.choices = choices;
      if (floors) {
        row.seen = null;
        row.low ??= new Uint16Array(width);
        row.high ??= new Uint16Array(width);
      }
      for (let e = 0; e < node.edges.length; e++) {
        const { j, used, off, next } = node.edges[e];
        if (next && next.lo > next.hi) continue;
        const price = (used ? otherWeight : savedWeight) + off * offWeight + +(row.prev !== j) * runWeight;
        const after = next?.rows[j];
        const suffix = after?.costs;
        const delta = node.lo - used - (next?.lo ?? 0);
        const end = suffix ? Math.min(width, suffix.length - delta) : width;
        for (let k = Math.max(0, -delta); k < end; k++) {
          const index = k + delta;
          const cost = price + (suffix ? suffix[index] : 0);
          if (cost < costs[k]) {
            costs[k] = cost;
            choices[k] = 1 << e;
            if (floors) {
              row.low[k] = off + (after ? after.low[index] : 0);
              row.high[k] = off + (after ? after.high[index] : 0);
            }
          } else if (floors && cost === costs[k] && cost < impossible) {
            choices[k] |= 1 << e;
            row.low[k] = Math.min(row.low[k], off + (after ? after.low[index] : 0));
            row.high[k] = Math.max(row.high[k], off + (after ? after.high[index] : 0));
          }
        }
      }
    }
    // Predecessors no longer need these costs. Keep the decisions and ranges.
    for (const { next } of node.edges) {
      if (!next || --next.left > 0) continue;
      for (const row of next.rows) if (row) row.costs = null;
    }
  }
  let node = nodes[0];
  const cost = node?.rows[cur.length].costs[0];
  if (!node || cost >= impossible) return { winner: null };
  let k = budget[other];
  let prev = { ...EMPTY, j: cur.length, s: 0, nb: 0, sg: 0, cats: 0, prev: null };
  if (floors) return meetFloors(P, node, k, prev, floors, cost % otherWeight, runWeight, offWeight, limits);
  while (node) {
    const mask = node.rows[prev.j].choices[k - node.lo];
    const edge = node.edges.find((_, i) => mask & (1 << i));
    prev = append(P, prev, node, edge);
    node = edge.next;
    k -= edge.used;
  }
  return { winner: prev };
}

// Every plan tied on items and tickets costs at least C = a*runs + b*off.
// Under the off-base limit this gives a lower bound on runs, and at that
// run count a lower bound on off-base draws. Prove BOTH by finding a path
// that attains the bounds and meets the cat and upgrade floors. A miss or
// cutoff proves nothing, so leave those cases to the general search.
function meetFloors(P, root, balance, start, floors, cost, a, b, limits) {
  const { maxOff, minCats, minUp, normal } = floors;
  // Minimum-cost ties may allow fewer off-base draws than the player
  // permits. Every other route costs at least one more integer unit.
  const allowed = Math.min(maxOff, root.rows[start.j].high[0]);
  const runs = Math.min(Math.ceil((cost - b * allowed) / a), Math.ceil((cost + 1 - b * maxOff) / a));
  const off = (cost - a * runs) / b;
  if (!Number.isInteger(off) || off > allowed || off < root.rows[start.j].low[0]) return null;
  const stride = normal + 1;
  const stack = [{ node: root, k: balance, prev: start }];
  let visits = 0;
  while (stack.length) {
    if (++visits > MAX_VISITS || (visits % 1024 === 0 && limits.expired())) return null;
    const { node, k, prev } = stack.pop();
    const left = off - prev.nb;
    const baseLeft = normal - prev.n - left;
    if (prev.cats + baseLeft < minCats || normal - off - prev.cats < minUp) continue;
    if (!node) {
      if (left === 0 && prev.sg === runs && prev.n === normal) return { winner: prev };
      continue;
    }
    const row = node.rows[prev.j];
    const index = k - node.lo;
    if (left < row.low[index] || left > row.high[index]) continue;
    // At a fixed row and balance every optimal prefix has the same
    // ticket cost. Only the off-base count and cat split can differ.
    const key = (index * stride + left) * stride + prev.cats;
    const seen = (row.seen ??= new Set());
    if (seen.has(key)) continue;
    seen.add(key);
    const mask = row.choices[index];
    for (let i = node.edges.length - 1; i >= 0; i--) {
      if (!(mask & (1 << i))) continue;
      const edge = node.edges[i];
      stack.push({ node: edge.next, k: k - edge.used, prev: append(P, prev, node, edge) });
    }
  }
  return null;
}

export function splitOptimum(P, bound, floor, { maxLabels, expired }) {
  const { budget } = P;
  const luckyKinds = Number(budget[1] > 0) + Number(budget[2] > 0);
  if (!budget[0] || luckyKinds !== 1 || !bound?.upper || P.cur.length > 8) return null;
  const other = P.save === "normal" ? (budget[1] ? 1 : 2) : 0;
  const limits = { max: Math.min(MAX_CHOICES, 16 * maxLabels), entries: 0, expired };
  // A relaxed goal may be unreachable with the actual ticket split. A
  // completed table with no winner rules that goal out. A cutoff never does.
  for (let goal = bound.upper; goal >= floor; goal--) {
    const graph = graphFor(P, bound, goal, other, limits);
    if (!graph) return null;
    const best = optimize(P, graph, other, limits, 1, P.T + 1);
    if (!best) return null;
    if (best.winner) {
      return {
        winner: best.winner,
        get entries() { return limits.entries; },
        reduce: (floors) => reduceRuns(P, graph, bound, other, limits, best.winner, floors),
      };
    }
  }
  return null;
}

function reduceRuns(P, graph, bound, other, limits, best, floors) {
  if (best.nb === floors.maxOff || best.sg === 1) return { winner: null };
  const size = narrow(graph, P, bound, other, best);
  if (limits.entries + size > limits.max || limits.expired()) return null;
  if (P.keep === 0) return optimize(P, graph, other, limits, P.budget[0] + 1, 1);

  // Try a higher price per run as the player gives up more base draws.
  // If every tied path misses the draw budget on the same side, try
  // one neighboring price. Prices only guide which bound to try proving.
  const weight = 1 + Math.floor((100 - P.keep) / 10);
  const target = { ...floors, normal: best.n };
  const solved = optimize(P, graph, other, limits, weight, 1, target);
  if (solved || limits.entries + size > limits.max || limits.expired()) return solved;
  const root = graph[0].rows[P.cur.length];
  if (root.low[0] > floors.maxOff) {
    return optimize(P, graph, other, limits, Math.max(1, weight - 1), weight === 1 ? 2 : 1, target);
  }
  if (root.high[0] < floors.maxOff) return optimize(P, graph, other, limits, weight + 1, 1, target);
  return null;
}
