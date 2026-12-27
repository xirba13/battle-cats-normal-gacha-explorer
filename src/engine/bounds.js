// Lower bounds for the ticket-constrained search. With non-negative
// prices p for limited resources, every feasible route satisfies
//
//   actual cost >= min over all routes (cost + p·usage) - p·limits.
//
// The minimum on the right is an ordinary backwards shortest path. We
// choose useful prices with a small linear program, but the proof only
// uses the final, integer-valued shortest paths. Even bad prices can
// only weaken the bound, never invalidate a route or prove a false win.
const SCALE = 65536;

// With a handful of sample routes, choose p to maximize the minimum
// priced cost among those routes. The tableau has at most ten columns
// of variables (prices, plus the minimum). The constant offset supplied
// by the caller makes all right-hand sides non-negative, so the origin
// is feasible. A pivot swaps a price or the minimum with a slack variable.
export function pricesFor(samples, ceiling) {
  const size = samples[0].excess.length;
  const rhs = size + 1;
  const rows = samples.map(({ excess, cost }) => [...excess.map((n) => -n), 1, cost]);
  for (let k = 0; k < size; k++) {
    const cap = new Array(rhs + 1).fill(0);
    cap[k] = 1;
    cap[rhs] = ceiling;
    rows.push(cap);
  }
  const objective = new Array(rhs + 1).fill(0);
  objective[size] = -1;
  rows.push(objective);
  const columns = Array.from({ length: rhs }, (_, i) => i);
  const basis = rows.map((_, i) => rhs + i);
  for (let pass = 0; pass < 100; pass++) {
    let column = -1;
    for (let j = 0; j < rhs; j++) {
      if (objective[j] < -1e-8 && (column < 0 || objective[j] < objective[column])) column = j;
    }
    if (column < 0) break;
    let pivot = -1;
    let least = Infinity;
    for (let i = 0; i < rows.length - 1; i++) {
      const row = rows[i];
      if (row[column] > 1e-9 && row[rhs] / row[column] < least) {
        least = row[rhs] / row[column];
        pivot = i;
      }
    }
    if (pivot < 0) return null;
    [columns[column], basis[pivot]] = [basis[pivot], columns[column]];
    const line = rows[pivot];
    const factor = line[column];
    line[column] = 1;
    for (let j = 0; j <= rhs; j++) line[j] /= factor;
    for (const row of rows) {
      if (row === line) continue;
      const multiple = row[column];
      row[column] = 0;
      for (let j = 0; j <= rhs; j++) row[j] -= multiple * line[j];
    }
  }
  const prices = [];
  for (let j = 0; j < size; j++) {
    const value = rows[basis.indexOf(j)]?.[rhs] ?? 0;
    if (!Number.isFinite(value)) return null;
    prices.push(Math.max(0, Math.min(ceiling, value)));
  }
  return { prices, upper: objective[rhs] };
}

// The sixth cost includes a manual change of banner in every preference.
// Base plans charge automatic track switches and duplicates separately.
// Only a manual change depends on the incoming banner.
// The cheapest outgoing edge plus a change competes with staying put.
// The initial state (previous = J) has no charge for starting a banner.
export const BANNER_CHANGE = 5;

function shortest(nodes, J, prices, dist) {
  const change = prices[BANNER_CHANGE] ?? 0;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { offset, edges } = nodes[i];
    for (let j = 0; j < J; j++) dist[offset + j] = Infinity;
    let best = Infinity;
    for (const edge of edges) {
      let cost = edge.to < 0 ? 0 : dist[edge.to];
      for (let k = 0; k < prices.length; k++) cost += prices[k] * edge.cost[k];
      edge.value = cost;
      dist[offset + edge.j] = cost;
      best = Math.min(best, cost);
    }
    dist[offset + J] = best;
    for (let j = 0; j < J; j++) dist[offset + j] = Math.min(best + change, dist[offset + j]);
  }
}

function sample(nodes, J, prices, dist, width) {
  const used = new Array(width).fill(0);
  const draws = [];
  const change = prices[BANNER_CHANGE] ?? 0;
  let previous = J;
  for (let v = nodes[0]; v;) {
    const edge = v.edges.find((e) =>
      e.value + (previous !== J && previous !== e.j ? change : 0) === dist[v.offset + previous]);
    if (previous !== J && previous !== edge.j) used[BANNER_CHANGE]++;
    for (let k = 0; k < width; k++) used[k] += edge.cost[k];
    previous = edge.j;
    draws.push(previous);
    v = edge.dest;
  }
  return { used, draws };
}

function dot(a, b) {
  let total = 0;
  for (let i = 0; i < b.length; i++) total += a[i] * b[i];
  return total;
}

export function lowerBound(P, nodes, bounds, limits) {
  const { J, T } = P;
  const samples = [];
  const dist = new Float64Array(nodes.length * (J + 1));
  const ceiling = 3 * T + 1;
  const offset = P.M + 1; // more than the length of any relaxed path
  let prices = bounds.map(() => 0);
  let upper = Infinity;
  let best = -Infinity;
  let chosen = prices;
  for (let i = 0; i < 48; i++) {
    limits.check();
    const weights = [...prices, 1];
    shortest(nodes, J, weights, dist);
    if (!Number.isFinite(dist[J])) return null;
    const cost = dist[J] - dot(prices, bounds);
    if (cost > best) {
      best = cost;
      chosen = prices;
    }
    if (best >= upper - 1e-6) break;
    const route = sample(nodes, J, weights, dist, P.maxCosts.length);
    limits.record(route);
    const excess = bounds.map((b, k) => route.used[k] - b);
    const value = route.used[bounds.length];
    if (excess.every((n) => n <= 0) && Math.ceil(best - 1e-6) >= value) break;
    samples.push({ excess, cost: value + offset });
    const suggestion = pricesFor(samples, ceiling);
    if (!suggestion) break;
    prices = suggestion.prices;
    upper = suggestion.upper - offset;
  }

  // At 9,999 of each ticket and 40,000 rows, even the sum of all the
  // scaled products is below Number.MAX_SAFE_INTEGER. Recompute the
  // bound using only these non-negative integer prices.
  const weights = [...chosen.map((n) => Math.round(n * SCALE)), SCALE];
  shortest(nodes, J, weights, dist);
  const minimum = Math.ceil((dist[J] - dot(weights, bounds)) / SCALE);
  return { weights, dist, minimum };
}

// Bound the number of hits before expanding the graph by remaining hit
// count. A scarce ticket (for instance 50 Lucky G on an XP-heavy track)
// can make many of the raw target positions mutually exclusive. Price
// each kind separately so we can skip entire impossible target counts.
// A target is one point. With "Reach farther" it's worth DETOUR_LIMIT
// points, or `worth`, and each detour takes one away.
export function hitBound(P, limits, end = null, goal = 0, points = P.points, worth = P.worth) {
  const { rows, J, hits, next, budget, kind, root } = P;
  const most = worth * P.M;
  const value = new Float64Array(rows);
  if (end) value[0] = -Infinity;
  const choice = new Int8Array(rows);
  const samples = [];
  // When finish bounds are available, a path must end on a hit that
  // could complete this goal. It can pass earlier hits on the way.
  const canEnd = (k) => end && hits[k] && end[k] >= goal;
  function run(prices, unit) {
    for (let row = rows - 1; row; row--) {
      let best = end ? -Infinity : 0, pick = -1;
      for (let j = 0; j < J; j++) {
        const k = row * J + j;
        const tail = canEnd(k) ? Math.max(0, value[next[k]]) : value[next[k]];
        const gain = tail + unit * points[k] - prices[kind[j]];
        if (gain > best) {
          best = gain;
          pick = j;
        }
      }
      value[row] = best;
      choice[row] = pick;
    }
    return value[root] + dot(prices, budget);
  }
  let prices = [0, 0, 0];
  let chosen = prices;
  let upper = Infinity;
  for (let i = 0; i < 36; i++) {
    limits.check();
    const bound = run(prices, 1);
    if (!Number.isFinite(bound)) break;
    if (bound < upper) {
      upper = bound;
      chosen = prices;
    }
    const excess = budget.map((b) => -b);
    let count = 0;
    for (let row = root; row && choice[row] >= 0;) {
      const j = choice[row];
      excess[kind[j]]++;
      const k = row * J + j;
      count += points[k];
      if (canEnd(k) && value[next[k]] <= 0) break;
      row = next[k];
    }
    if (excess.every((n) => n <= 0) && count >= Math.floor(upper)) break;
    samples.push({ excess, cost: most - count });
    const suggestion = pricesFor(samples, most + 1);
    if (!suggestion || upper + suggestion.upper - most < 1e-7) break;
    prices = suggestion.prices;
  }
  const weights = chosen.map((p) => Math.round(p * SCALE));
  return { weights, value, points, worth, top: run(weights, SCALE), unit: SCALE, end, canEnd };
}

// For a long full-range plan a single bound can mix a cheap early finish
// with an unaffordable late one. Bound each possible last hit separately.
// With ticket prices p the most hits ending on an edge is at most
//   max(prefix hits - p·prefix cost) + edge hit - p·edge cost + p·budget.
// Each choice of prices is safe, so keep the tightest bound per edge.
export function finishBounds(P, prices, limits) {
  const { rows, root, J, hits, next, budget, kind } = P;
  const { points } = prices;
  const end = new Uint32Array(rows * J).fill(0xffffffff);
  const score = new Float64Array(rows);
  let upper;
  for (const factor of [0, 1, 1.5, 2]) {
    limits.check();
    const weights = prices.weights.map((w) => Math.round(factor * w));
    score.fill(-Infinity);
    score[root] = dot(weights, budget);
    upper = 0;
    for (let row = root; row < rows; row++) {
      for (let j = 0; j < J; j++) {
        const k = row * J + j;
        const gain = score[row] + SCALE * points[k] - weights[kind[j]];
        if (gain > score[next[k]]) score[next[k]] = gain;
        if (hits[k]) {
          end[k] = Math.max(0, Math.min(end[k], Math.floor(gain / SCALE)));
          upper = Math.max(upper, end[k]);
        }
      }
    }
  }
  return { end, upper };
}

// With "Reach farther", more targets can be worth fewer points. If every
// target gave `extra` points on top, hitBound would still limit the sum,
// and taking them off again leaves a bound for each number of targets.
export function countBounds(P, limits) {
  const { worth, hits } = P;
  const bounds = [-6, -4, -2, -1, 0, 1, 2, 4, 8, 15, 30, 60, 150].filter((extra) => worth + extra > 0).map((extra) => {
    const points = P.points.map((n, k) => n + extra * hits[k]);
    return { extra, ...hitBound(P, limits, null, 0, points, worth + extra) };
  });
  const least = (measure) => bounds.reduce((a, b) => (measure(b) < measure(a) ? b : a));
  const pointsOf = ({ top, unit, extra }, count) => Math.floor(top / unit - extra * count);
  return {
    // The most points that this many targets can be worth, and its bound.
    guide: (count) => least((bound) => pointsOf(bound, count)),
    most: (count) => Math.min(worth * count, ...bounds.map((bound) => pointsOf(bound, count))),
    // The bound that leaves the least room, in targets, above `need`.
    tightest: (count, need) => least((bound) => (pointsOf(bound, count) - need) / bound.worth),
  };
}

// If the full search reaches a limit before finding a maximum-count
// route, use the same priced graph for one inexpensive forward pass.
// Reserve tickets for upcoming hits and favor fewer detours on ties.
// These independent minima need not describe the same suffix, so the
// result is only a candidate, never a proof.
export function guidedDraws(P, prices, goal) {
  const { rows, root, T, J, hits, next, kind, budget, base, order, dupe } = P;
  const { weights, value, unit, canEnd } = prices;
  const stop = (k) => canEnd(k) && value[next[k]] <= 0;
  const dest = (k) => stop(k) ? 0 : next[k];
  const gain = (k, t) => hits[k] * unit + (stop(k) ? 0 : value[next[k]]) - weights[t];
  const detour = (k, j) => +(kind[j] === 0 && j !== base && !hits[k]);
  // Columns are normal, Lucky, Lucky G, total draws and detours.
  const need = new Uint16Array(rows * 5);
  for (let row = rows - 1; row; row--) {
    if (!Number.isFinite(value[row])) continue;
    const r = row * 5;
    need.fill(65535, r, r + 5);
    for (let j = 0; j < J; j++) {
      const k = row * J + j;
      if (gain(k, kind[j]) !== value[row]) continue;
      const d = dest(k) * 5;
      for (let t = 0; t < 3; t++) need[r + t] = Math.min(need[r + t], need[d + t] + +(kind[j] === t));
      need[r + 3] = Math.min(need[r + 3], 1 + need[d + 3]);
      need[r + 4] = Math.min(need[r + 4], detour(k, j) + need[d + 4]);
    }
    if (need[r] === 65535) need.fill(0, r, r + 5);
  }

  const used = [0, 0, 0], draws = [];
  let slack = prices.top - goal * unit;
  let lastHit = 0;
  for (let row = root; row && P.upper[row] && draws.length < T;) {
    let choice = -1, best = -Infinity, tie = Infinity;
    for (const j of order) {
      const t = kind[j];
      if (used[t] >= budget[t]) continue;
      const k = row * J + j, d = dest(k) * 5;
      const score = gain(k, t);
      if (!Number.isFinite(score)) continue;
      let fits = value[row] - score <= slack && draws.length + 1 + need[d + 3] <= T;
      for (let i = 0; i < 3; i++) if (used[i] + +(t === i) + need[d + i] > budget[i]) fits = false;
      const merit = score + (fits ? unit : 0);
      const pressure = (used[t] + 1 + need[d + t]) / budget[t];
      const change = +(draws.length > 0 && j !== draws.at(-1));
      const changes = P.preferBase ? change : change + dupe[k];
      // Prefer a lower share spent, keeping near ties on one banner.
      const cost = 2 * (detour(k, j) + need[d + 4]) + pressure + changes * 0.001;
      if (merit > best || (merit === best && cost < tie)) {
        best = merit;
        tie = cost;
        choice = j;
      }
    }
    if (choice < 0) break;
    const k = row * J + choice;
    slack -= value[row] - gain(k, kind[choice]);
    draws.push(choice);
    used[kind[choice]]++;
    if (hits[k]) lastHit = draws.length;
    row = dest(k);
  }
  draws.length = lastHit;
  return draws;
}

// A positive price with little slack can force a ticket kind to run
// out exactly. In that case compute tighter minima for each possible
// remaining count of the smallest forced kind. Keep this optional table
// small, even for the maximum input. The ordinary bounds work without it.
function fixedTicket(nodes, J, axis, budget, min, max, width, mask) {
  // For each incoming banner keep only ticket counts that a prefix
  // can leave here and a suffix can actually use up. Intersecting both
  // directions keeps the table small on routes with long same-banner runs.
  const size = mask.length;
  const low = new Int32Array(size).fill(INF);
  const high = new Int32Array(size).fill(-1);
  low[J] = high[J] = budget;
  for (const { offset, edges } of nodes) {
    for (let prev = 0; prev <= J; prev++) {
      const here = offset + prev;
      if (high[here] < 0) continue;
      for (const { j, to, cost } of edges) {
        if (to < 0 || !(mask[here] & (1 << j))) continue;
        const first = Math.max(min[to * width + axis], low[here] - cost[axis]);
        const last = Math.min(max[to * 3 + axis], high[here] - cost[axis]);
        if (first > last) continue;
        low[to] = Math.min(low[to], first);
        high[to] = Math.max(high[to], last);
      }
    }
  }
  const start = new Int32Array(size);
  let entries = 0;
  for (let i = 0; i < size; i++) {
    if (high[i] < 0) continue;
    start[i] = entries - low[i] * width;
    entries += (high[i] - low[i] + 1) * width;
    if (entries > 4_000_000) return null;
  }
  const costs = new Int32Array(entries).fill(INF);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { offset, edges } = nodes[i];
    for (let prev = 0; prev <= J; prev++) {
      const here = offset + prev;
      if (high[here] < 0) continue;
      for (const { j, to, cost } of edges) {
        if (!(mask[here] & (1 << j))) continue;
        const change = +(prev !== J && prev !== j);
        const first = Math.max(low[here] - cost[axis], to < 0 ? 0 : low[to]);
        const last = Math.min(high[here] - cost[axis], to < 0 ? 0 : high[to]);
        for (let n = first; n <= last; n++) {
          const tail = to < 0 ? 0 : start[to] + n * width;
          if (to >= 0 && costs[tail] === INF) continue;
          const index = start[here] + (n + cost[axis]) * width;
          for (let k = 0; k < width; k++) {
            const value = (to < 0 ? 0 : costs[tail + k]) + cost[k] + (k === BANNER_CHANGE ? change : 0);
            if (value < costs[index + k]) costs[index + k] = value;
          }
        }
      }
    }
  }
  return { start, costs, low, high };
}

const INF = 0x3fffffff;

// Discard any edge that alone would spend more than the slack in a
// priced shortest path. On the surviving graph keep a lower bound for
// each cost, for each pair of tickets and an upper bound per ticket.
export function suffixBounds(P, nodes, bounds, certificates, nearTies = false) {
  const { J, T, budget } = P;
  const width = bounds.length;
  const size = nodes.length * (J + 1);
  const min = new Int32Array(size * width).fill(INF);
  const pair = new Int32Array(size * 3).fill(INF);
  const max = new Int32Array(size * 3);
  const mask = new Uint8Array(size);
  const maxCost = certificates.map(({ weights }) => dot(bounds, weights));
  const slack = certificates.map(({ dist }, i) => maxCost[i] - dist[J]);
  // A quick candidate can concentrate on near-ties in the priced
  // shortest paths, allowing a small margin for rounding. A miss
  // here proves nothing. Exact passes always have the full slack.
  const allowed = nearTies ? slack.map((n) => Math.min(n, SCALE / 1024)) : slack;
  const need = [0, 0, 0];
  for (let i = 0; i < certificates.length; i++) {
    for (let k = 0; k < 3; k++) {
      const price = certificates[i].weights[k];
      // Each unused ticket costs this much slack in the bound.
      if (price > 0) need[k] = Math.max(need[k], budget[k] - Math.floor(slack[i] / price));
    }
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { offset, incoming, edges } = nodes[i];
    for (let prev = 0; prev <= J; prev++) {
      if (!(incoming & (1 << prev))) continue;
      const here = offset + prev;
      edge: for (const { j, to, cost } of edges) {
        const change = +(prev !== J && prev !== j);
        if (to >= 0 && min[to * width] > T) continue;
        for (let n = certificates.length - 1; n >= 0; n--) {
          const { weights, dist } = certificates[n];
          const value = (to < 0 ? 0 : dist[to]) + dot(cost, weights) + change * (weights[BANNER_CHANGE] ?? 0);
          if (value > dist[here] + allowed[n]) continue edge;
        }
        mask[here] |= 1 << j;
        for (let k = 0; k < 3; k++) {
          const index = here * 3 + k;
          max[index] = Math.max(max[index], (to < 0 ? 0 : max[to * 3 + k]) + cost[k]);
          pair[index] = Math.min(pair[index], (to < 0 ? 0 : pair[to * 3 + k]) + 1 - cost[k]);
        }
        for (let k = 0; k < width; k++) {
          const value = (to < 0 ? 0 : min[to * width + k]) + cost[k] + (k === BANNER_CHANGE ? change : 0);
          const index = here * width + k;
          if (value < min[index]) min[index] = value;
        }
      }
    }
  }
  const axis = [0, 1, 2].filter((k) => budget[k] > 0 && need[k] === budget[k]).sort((a, b) => budget[a] - budget[b])[0];
  const fixed = axis !== undefined && budget.filter(Boolean).length > 1
    ? fixedTicket(nodes, J, axis, budget[axis], min, max, width, mask) : null;
  const possible = (slot, used) => {
    if (slot < 0) return bounds.every((b, k) => used[k] <= b);
    const total = used[0] + used[1] + used[2];
    for (let k = 0; k < 3; k++) {
      if (total - used[k] + pair[slot * 3 + k] > T - budget[k] ||
          used[k] + max[slot * 3 + k] < need[k] || used[k] + min[slot * width + k] > budget[k]) return false;
    }
    const remaining = fixed ? budget[axis] - used[axis] : 0;
    if (fixed && (remaining < fixed.low[slot] || remaining > fixed.high[slot])) return false;
    const index = fixed ? fixed.start[slot] + remaining * width : slot * width;
    const costs = fixed ? fixed.costs : min;
    for (let k = 0; k < width; k++) if (used[k] + costs[index + k] > bounds[k]) return false;
    for (let n = certificates.length - 1; n >= 0; n--) {
      const { weights, dist } = certificates[n];
      if (dist[slot] + dot(used, weights) > maxCost[n]) return false;
    }
    return true;
  };
  return { possible, min };
}
