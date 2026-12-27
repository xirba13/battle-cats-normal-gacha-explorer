import { BANNER_CHANGE, countBounds, finishBounds, guidedDraws, hitBound, lowerBound, suffixBounds } from "./bounds.js";

// Ordered criteria after maximizing hits. A non-target normal draw off
// the base costs more than any number of Lucky/Lucky G steering rolls.
// Each manual banner change starts a new step. With a base preference,
// minimize steps before automatic rerolls. Fewer total tickets keeps the
// combined count of banner changes and automatic rerolls. Reach farther
// ranks like the base preference once the number of targets is settled.
export function priorities(preferBase, detours, baseDraws, total, bannerChanges, trackSwitches, duplicates, skippedRows) {
  return preferBase
    ? [detours, -baseDraws, bannerChanges, trackSwitches, duplicates, skippedRows, total]
    : [detours, total, bannerChanges + duplicates, -baseDraws];
}

// The most a plan can cost: T - 1 banner changes and T rerolled draws.
export function costLimits(preferBase, budget) {
  const T = budget[0] + budget[1] + budget[2];
  return [...budget, ...priorities(preferBase, budget[0], 0, T, T - 1, T, T, 2 * T)];
}

export function compareCosts(a, b, start = 0) {
  for (let k = start; k < a.length; k++) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
}

// For a fixed number of targets, every move goes to a higher row in the
// graph. A row is a seed position plus the previous item if it can cause
// a dupe there. Ticket counts and the previous banner are handled below.
const UNREACHABLE = 65535;
const MAX_DISTANCES = 12_000_000;
const MAX_NODES = 100_000;
export const STOP = Symbol("search limit");

export function makeGraph(P) {
  const { reach, track, M, T, J, targets } = P;
  const { width, rolls, slotOf } = reach;
  const ids = new Uint32Array(M * width);
  let rows = 1; // row zero is the end of the reachable track
  for (let i = 0; i < ids.length; i++) {
    if (rolls[i] >= 0 && rolls[i] < T) ids[i] = rows++;
  }
  const next = new Uint32Array(rows * J);
  const hits = new Uint8Array(rows * J);
  const points = P.farther ? new Int16Array(rows * J) : hits;
  const dupe = new Uint8Array(rows * J);
  const flips = new Uint8Array(rows * J);
  const skips = new Uint8Array(rows * J);
  const upper = new Uint16Array(rows);
  const at = new Uint32Array(rows);
  for (let i = ids.length - 1; i >= 0; i--) {
    const row = ids[i];
    if (!row) continue;
    const m = at[row] = Math.floor(i / width);
    const cells = track.cells[m];
    const slot = i % width;
    const key = slot ? cells[slot - 1].item : "";
    for (let j = 0; j < J; j++) {
      const cell = cells[j];
      const reroll = cell.reroll && cell.item === key ? cell.reroll : null;
      const item = (reroll ?? cell).item;
      const extra = reroll?.extra ?? 0;
      const k = row * J + j;
      const dest = m + 2 + extra;
      next[k] = ids[dest * width + slotOf(dest, item)] ?? 0;
      hits[k] = +targets.has(item);
      if (P.farther) points[k] = hits[k] ? P.worth : -(P.kind[j] === 0 && j !== P.base);
      dupe[k] = reroll ? 1 : 0;
      flips[k] = extra & 1;
      skips[k] = (dest >> 1) - (m >> 1) - 1;
      upper[row] = Math.max(upper[row], hits[k] + upper[next[k]]);
    }
  }
  return { rows, next, hits, points, dupe, flips, skips, upper, at, root: ids[slotOf(0, P.lastItem)] };
}

// For each state, store the least draws needed for upper[row] - d hits,
// relaxing the ticket split. Build one deficit at a time until a feasible
// route is proven or the work limit is reached. Almost all rare-target
// cases use only the first few columns.
function distances(P, earlier) {
  const { rows, next, hits, upper, J } = P;
  const d = earlier.length;
  const dist = new Uint16Array(rows);
  earlier.push(dist);
  for (let row = rows - 1; row; row--) {
    if (upper[row] <= d) continue;
    let best = UNREACHABLE;
    const start = row * J;
    for (let k = start; k < start + J; k++) {
      const dest = next[k];
      const left = d - upper[row] + hits[k] + upper[dest];
      if (left >= 0) best = Math.min(best, earlier[left][dest] + 1);
    }
    dist[row] = best;
  }
  return dist;
}

// Only keep positions that can still achieve the requested goal. Bound
// the number of draws and each ticket count on the way in. Different
// prefixes may reach the same (row, remaining hits) node. The whole route
// has to be worth at least `need` points.
function build(P, dist, goal, need, prices, limits) {
  const { rows, root, upper, next, hits, dupe, J, order, T, kind, budget } = P;
  const { weights, value, points, top, unit } = prices;
  const slack = top - need * unit;
  const levels = new Array(rows);
  const nodes = [];
  function state(row, h, prev, from, spend, room) {
    const deficit = upper[row] - h;
    if (deficit < 0) return null;
    const min = from ? from.min + 1 : 0;
    const max = Math.min(from ? from.max + 1 : 0, T - (dist[deficit]?.[row] ?? h));
    if (min > max) return null;
    const lo = [0, 0, 0];
    const hi = [0, 0, 0];
    if (from) {
      for (let t = 0; t < 3; t++) {
        const used = +(t === spend);
        lo[t] = Math.max(from.lo[t] + used, min - (T - budget[t]));
        hi[t] = Math.min(from.hi[t] + used, budget[t], max);
        if (hi[t] < lo[t]) return null;
      }
    }
    const level = (levels[row] ??= []);
    let v = level.find((x) => x.h === h);
    if (!v) {
      v = { row, h, room, min, max, lo, hi, edges: [], incoming: 0 };
      level.push(v);
    } else {
      v.room = Math.max(v.room, room);
      v.min = Math.min(v.min, min);
      v.max = Math.max(v.max, max);
      for (let t = 0; t < 3; t++) {
        v.lo[t] = Math.min(v.lo[t], lo[t]);
        v.hi[t] = Math.max(v.hi[t], hi[t]);
      }
    }
    v.incoming |= 1 << prev;
    return v;
  }
  const start = state(root, goal, J, null, -1, slack);
  if (!start) return [];
  for (const level of levels) {
    if (!level) continue;
    for (const v of level) {
      if (++limits.nodes > MAX_NODES) throw STOP;
      if (!(limits.nodes % 1024)) limits.check();
      v.offset = nodes.length * (J + 1);
      nodes.push(v);
      for (const j of order) {
        const ticket = kind[j];
        if (v.lo[ticket] >= budget[ticket]) continue;
        const k = v.row * J + j;
        const h = v.h - hits[k];
        if (!h && prices.end && prices.end[k] < need) continue;
        // A prefix that gives up more than the slack in the priced
        // upper bound cannot finish this many targets within budget.
        const gain = points[k] * unit - weights[ticket] + (h ? value[next[k]] : 0);
        const room = v.room - (value[v.row] - gain);
        if (room < 0) continue;
        const dest = h ? state(next[k], h, j, v, ticket, room) : null;
        if (h && !dest) continue;
        const detour = +(ticket === 0 && j !== P.base && !hits[k]);
        const cost = [+(ticket === 0), +(ticket === 1), +(ticket === 2),
          ...priorities(P.preferBase, detour, +(j === P.base), 1, 0, P.flips[k], dupe[k], P.skips[k])];
        v.edges.push({ j, dest, cost });
      }
    }
  }
  for (const v of nodes) {
    for (const edge of v.edges) edge.to = edge.dest ? edge.dest.offset + edge.j : -1;
  }
  return nodes;
}

// Walk only prefixes that can meet every bound. Try the base first at
// each position, delaying interchangeable steering until the last chance.
// A stack avoids recursion limits even for tens of thousands of rolls.
function match(P, nodes, bounds, certificates, limits, strategy = "exact") {
  limits.check();
  const balance = strategy !== "exact";
  const { possible, min } = suffixBounds(P, nodes, bounds, certificates, strategy === "near-ties");
  const { J, budget } = P;
  const zero = new Array(P.maxCosts.length).fill(0);
  if (!possible(J, zero)) return null;
  const seen = new Array(nodes.length * (J + 1));
  const stack = [{ node: nodes[0], prev: J, next: 0, used: zero }];
  const trialLimit = limits.entries + Math.min(5 * P.T, limits.max / 5);
  while (stack.length) {
    const prefix = stack[stack.length - 1];
    if (balance && !prefix.order) {
      // Reserve tickets needed later in the plan. On near ties the
      // current banner can continue for a few more draws.
      const pressure = ({ j, to }) => {
        const k = P.kind[j];
        const reserve = to < 0 ? 0 : min[to * bounds.length + k];
        return (prefix.used[k] + 1 + reserve) / budget[k] - (j === prefix.prev ? 0.01 : 0);
      };
      prefix.order = prefix.node.edges.slice().sort((a, b) => pressure(a) - pressure(b));
    }
    const edge = (prefix.order ?? prefix.node.edges)[prefix.next++];
    if (!edge) {
      stack.pop();
      continue;
    }
    const { j, dest, cost, to } = edge;
    if (dest && stack.length > dest.max) continue;
    const used = prefix.used.slice();
    for (let k = 0; k < used.length; k++) used[k] += cost[k];
    if (prefix.prev !== J && prefix.prev !== j) used[BANNER_CHANGE]++;
    if (!possible(to, used)) continue;
    if (!dest) {
      const draws = stack.slice(1).map((s) => s.prev);
      draws.push(j);
      const route = { draws, used };
      limits.record(route);
      return route;
    }
    // Same position, required hits, last banner and ticket balances means
    // identical continuations. Draw count and skipped rows are fixed here.
    // Compare the cost vectors directly, since packing every criterion
    // into one number would lose precision on large budgets.
    const key = (used[0] * (budget[1] + 1) + used[1]) * (budget[2] + 1) + used[2];
    const map = seen[to] ??= new Map();
    const previous = map.get(key);
    if (previous && compareCosts(previous, used, 3) <= 0) continue;
    map.set(key, used);
    if (++limits.entries > limits.max) throw STOP;
    if (balance && limits.entries >= trialLimit) return null;
    if (!(limits.entries % 4096)) limits.check();
    stack.push({ node: dest, prev: j, next: 0, used });
  }
  return null;
}

// Optimize a criterion at a time. First try to attain all integer lower
// bounds together. If a bound is too optimistic, try the next integer.
// A feasible witness for the preceding criteria gives a safe upper bound
// for binary search. Loosening a criterion always recomputes later bounds.
// `max` can allow fewer detours than the tickets do, and `least` is a
// proven minimum of them.
function solve(P, nodes, limits, max, least) {
  const bounds = P.budget.slice();
  const certificates = [];
  const mixed = P.T >= 1000 && P.budget.filter(Boolean).length > 1;
  const tryBounds = () => match(P, nodes, bounds, certificates, limits);
  while (true) {
    let feasible = true;
    while (bounds.length < max.length) {
      const cut = lowerBound(P, nodes, bounds, limits);
      if (!cut) return null; // no complete path even without ticket limits
      if (bounds.length === 3) cut.minimum = Math.max(cut.minimum, least);
      if (cut.minimum > max[bounds.length]) {
        feasible = false;
        break;
      }
      bounds.push(cut.minimum);
      certificates.push(cut);
      // Save feasible candidates early on large searches. In particular
      // secure a short checklist before optimizing the automatic jumps.
      // Only the base-first search with every bound can certify the plan.
      if (mixed && bounds.length === BANNER_CHANGE) {
        match(P, nodes, bounds, certificates, limits, "balanced");
      }
      if (mixed && P.preferBase && bounds.length === BANNER_CHANGE + 1) {
        const candidate = match(P, nodes, bounds, certificates, limits, "near-ties") ??
          match(P, nodes, bounds, certificates, limits, "balanced");
        // A feasible route at every unrestricted lower bound proves this
        // prefix of the ranking, even if later tie-breakers time out.
        if (candidate && certificates.every((cut, i) => cut.minimum === bounds[i + 3])) {
          limits.minSteps = candidate.used[BANNER_CHANGE] + 1;
          limits.onSteps?.(candidate.draws);
        }
      }
    }
    if (feasible) {
      const result = tryBounds();
      if (result) return result;
    }
    // This prefix of the criteria is impossible. Find the last criterion
    // that can be relaxed without giving up a higher priority.
    let repaired = false;
    while (bounds.length > 3) {
      const k = bounds.length - 1;
      const low = ++bounds[k];
      // On the first retry, recalculate the later bounds right away.
      // They often rule out most of the otherwise tied ticket splits.
      if (low <= max[k] && (low === certificates.at(-1).minimum + 1 || tryBounds())) {
        repaired = true;
        break;
      }
      const cut = certificates.pop();
      bounds.pop();
      if (low >= max[k]) continue;
      const witness = tryBounds();
      if (!witness) continue;
      certificates.push(cut);
      let left = low + 1, right = witness.used[k];
      while (left < right) {
        bounds[k] = Math.floor((left + right) / 2);
        const plan = tryBounds();
        if (plan) right = plan.used[k];
        else left = bounds[k] + 1;
      }
      bounds[k] = right;
      repaired = true;
      break;
    }
    if (!repaired) return null;
  }
}

// `first` is the best plan so far: its number of targets, and its points.
export function optimum(P, first, { maxLabels, expired, onSteps }) {
  let best, prices;
  let upper = P.upper[P.root];
  const limits = {
    max: maxLabels, entries: 0, nodes: 0, detours: Infinity, onSteps,
    check() { if (expired()) throw STOP; },
    record(route) {
      if (P.budget.some((b, k) => route.used[k] > b) || route.used[3] > limits.detours) return;
      if (!best || compareCosts(route.used, best.used, 3) < 0) best = route;
    },
  };
  const columns = [];

  const finishesOf = (bound) => (bound.finishes ??=
    P.fullRange && bound.weights.some(Boolean) ? finishBounds(P, bound, limits) : { end: null, upper: Infinity });

  // The best route with exactly `goal` targets, worth at least `need`, in
  // the order that `Q` ranks them.
  function attempt(goal, need, bound, Q = P, max = Q.maxCosts, least = 0) {
    limits.check();
    const { end } = finishesOf(bound);
    prices = end ? hitBound(P, limits, end, need, bound.points, bound.worth) : bound;
    if (prices.top < need * prices.unit) return null;
    // Extra distance bounds help in full-range searches. If the
    // table would be too large the priced bound still applies.
    const deficit = P.upper[P.root] - goal;
    if (P.fullRange && (deficit + 1) * P.rows <= MAX_DISTANCES) {
      while (columns.length <= deficit) {
        limits.check();
        distances(P, columns);
      }
    }
    if (columns[deficit] && columns[deficit][P.root] > P.T) return null;
    const nodes = build(Q, columns, goal, need, prices, limits);
    return nodes.length ? solve(Q, nodes, limits, max, least) : null;
  }

  // "Reach farther" leaves out targets that cost too many detours. Settle
  // the number of targets and its fewest detours first. For the same
  // points, more targets win. Looking for few tickets as well leads there
  // sooner than the ranking itself. One hard proof must not use up the
  // effort for the others, or for the rest.
  function farthest() {
    let { count, points } = first;
    let improved = null;
    const improve = (goal, route) => {
      improved = route;
      count = goal;
      points = P.worth * goal - route.used[3];
    };
    const bounds = P.bounds ??= countBounds(P, limits);
    const need = (n) => points + +(n <= count);
    const possible = (n) => bounds.most(n) >= need(n);
    const plan = (goal, need, Q, least) => {
      const bound = bounds.tightest(goal, need);
      const max = Q.maxCosts.slice();
      max[3] = limits.detours = P.worth * goal - need;
      limits.nodes = 0;
      return attempt(goal, need + bound.extra * goal, bound, Q, max, least);
    };
    const fewest = { ...P, preferBase: false, maxCosts: costLimits(false, P.budget) };
    let open = Array.from({ length: upper }, (_, i) => i + 1)
      .sort((a, b) => bounds.most(b) - bounds.most(a) || b - a);
    let unproven = [];
    let tooBig = 0;
    while ((open = open.filter(possible)).length) {
      upper = Math.max(count, ...open, ...unproven);
      const goal = open.shift();
      limits.max = limits.entries + maxLabels / 10;
      best = null;
      try {
        const route = plan(goal, need(goal), fewest);
        if (route) improve(goal, route);
      } catch (error) {
        // If the graphs of two goals are too big, the others are as well.
        tooBig += +(limits.nodes > MAX_NODES);
        if (error !== STOP || expired() || tooBig > 1) throw error;
        if (best) improve(goal, best);
        unproven.push(goal);
      }
      unproven = unproven.filter(possible);
    }
    upper = Math.max(count, ...unproven);
    if (unproven.length) limits.onSteps = null;
    limits.max = limits.entries + maxLabels;
    best = improved;
    const route = count && plan(count, points, P, P.worth * count - points);
    return { draws: route ? route.draws : [], exact: !unproven.length, entries: limits.entries, upper };
  }

  try {
    if (P.farther) return farthest();
    const bound = hitBound(P, limits);
    upper = Math.min(upper, Math.floor(bound.top / bound.unit), finishesOf(bound).upper);
    for (let goal = upper; goal >= Math.max(1, first.count); goal--) {
      const route = attempt(goal, goal, bound);
      if (route) return { draws: route.draws, exact: true, entries: limits.entries, upper: goal };
      upper = goal - 1;
    }
  } catch (error) {
    if (error !== STOP) throw error;
  }
  let draws = best?.draws ?? [];
  if (!P.farther && !best && upper > first.count && prices && prices.top >= upper * prices.unit) {
    draws = guidedDraws(P, prices, upper);
  }
  return { draws, exact: upper === 0, entries: limits.entries, upper, minSteps: limits.minSteps };
}
