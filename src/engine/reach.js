import { countBounds, pricesFor } from "./bounds.js";
import { STOP, costLimits, optimum } from "./split.js";

// Routes for "Reach farther", close to the best one however many tickets
// there are. The exact search can improve or prove them on smaller inputs,
// but not with thousands of tickets of each kind.
//
// Every kind of ticket gets a price. A backwards pass then tells how many
// points are still ahead of each position, and a forward pass follows the
// few routes that give up the least of them.
const FINISH = 150; // draws at the end that are planned exactly
const WIDTH = 4; // routes per position, with ten times as many near the end

// A base draw is worth a little on top of the points and a banner change
// costs a little, so that ties go to the plans that rank higher.
const LOOSE = { bonus: 0.01, change: 0.005 };

// The points ahead of every position up to row `last`, after each banner,
// less the price of the tickets. The prices are the ones that bound the
// whole plan best (see hitBound). Returns the points ahead of one draw.
function outlook(P, { points, worth }, last, { bonus, change }, limits) {
  const { J, next, kind, root, budget, hits, base, order } = P;
  const ahead = new Float64Array((last + 1) * J).fill(-Infinity);
  const choice = new Int8Array(ahead.length);
  let prices = [0, 0, 0];
  const draw = (row, j) => {
    const k = row * J + j;
    const then = next[k] > last ? -Infinity : ahead[next[k] * J + j];
    // Only a target can end the plan, and it does if nothing after it pays.
    const rest = hits[k] ? Math.max(0, then) : then;
    return points[k] + (j === base ? bonus : 0) - prices[kind[j]] + rest;
  };
  const run = () => {
    for (let row = last; row >= root; row--) {
      let best = -Infinity, pick = 0;
      for (const j of order) {
        const value = ahead[row * J + j] = draw(row, j);
        if (value > best) {
          best = value;
          pick = j;
        }
      }
      for (let j = 0; j < J; j++) {
        const stay = ahead[row * J + j] >= best - change;
        choice[row * J + j] = stay ? j : pick;
        if (!stay) ahead[row * J + j] = best - change;
      }
    }
  };
  const top = worth * P.upper[root] + bonus * budget[0] + 1;
  const samples = [];
  let chosen = prices, upper = Infinity;
  for (let i = 0; i < 36; i++) {
    limits.check();
    run();
    let j = order.reduce((a, b) => (draw(root, b) > draw(root, a) ? b : a));
    const bound = draw(root, j) + prices.reduce((sum, p, k) => sum + p * budget[k], 0);
    if (bound < upper) {
      upper = bound;
      chosen = prices;
    }
    // The best route at these prices, whatever tickets it takes.
    const excess = budget.map((b) => -b);
    let score = 0;
    for (let row = root; ;) {
      const k = row * J + j;
      excess[kind[j]]++;
      score += points[k] + (j === base ? bonus : 0);
      if (hits[k] && !(next[k] <= last && ahead[next[k] * J + j] >= 0)) break;
      row = next[k];
      const then = choice[row * J + j];
      if (then !== j) score -= change;
      j = then;
    }
    samples.push({ excess, cost: top - score });
    const suggestion = pricesFor(samples, top);
    if (!suggestion || upper + suggestion.upper - top < 1e-6) break;
    prices = suggestion.prices;
  }
  prices = chosen;
  run();
  return draw;
}

// Keep a few routes per position. Of those that give up the same, prefer
// the ones that use every kind of ticket at the same pace, as a kind that
// runs out early leaves the others without a way to change tracks. Near
// the end there's less room to make up for it, and every route counts.
function follow(P, draw, last, { change }, width, limits) {
  const { J, T, next, kind, root, budget, hits, points, base, order } = P;
  const [N, L, G] = budget;
  const buckets = new Array(last + 1);
  buckets[root] = [{ n: 0, l: 0, g: 0, total: 0, j: -1, lost: 0, cost: 0, points: 0, hits: 0, base: 0, changes: 0, prev: null }];
  const ahead = new Float64Array(J);
  const better = (a, b) => a.points - b.points || a.hits - b.hits || a.base - b.base || b.changes - a.changes;
  let end = null;
  for (let row = root; row <= last; row++) {
    if (!(row % 1024)) limits.check();
    const routes = buckets[row];
    if (!routes) continue;
    buckets[row] = null;
    const keep = T - routes[0].total < FINISH ? 10 * width : width;
    if (routes.length > keep) {
      for (const r of routes) {
        const part = r.total / T;
        const uneven = (r.n - N * part) ** 2 + (r.l - L * part) ** 2 + (r.g - G * part) ** 2;
        r.cost = r.lost + (change * uneven) / (3 * (T - r.total + 1));
      }
      routes.sort((a, b) => a.cost - b.cost);
      routes.length = keep;
    }
    let best = -Infinity;
    for (let j = 0; j < J; j++) best = Math.max(best, ahead[j] = draw(row, j));
    if (best === -Infinity) continue;
    for (const r of routes) {
      const here = r.j < 0 ? best : Math.max(ahead[r.j], best - change);
      for (const j of order) {
        const c = kind[j], k = row * J + j;
        const n = r.n + +(c === 0), l = r.l + +(c === 1), g = r.g + +(c === 2);
        if (n > N || l > L || g > G) continue;
        const moved = +(r.j >= 0 && r.j !== j);
        const lost = r.lost + here - ahead[j] + moved * change;
        if (lost === Infinity) continue;
        const dest = next[k];
        const more = dest && dest <= last && r.total + 1 < T;
        const list = more ? (buckets[dest] ??= []) : [];
        const same = list.findIndex((x) => x.j === j && x.n === n && x.l === l && x.g === g);
        if (!hits[k] && (!more || (same >= 0 && list[same].lost <= lost))) continue;
        const route = {
          n, l, g, total: r.total + 1, j, lost, cost: 0, points: r.points + points[k], hits: r.hits + hits[k],
          base: r.base + +(j === base), changes: r.changes + moved, prev: r,
        };
        if (hits[k] && (!end || better(route, end) > 0)) end = route;
        if (same < 0) list.push(route);
        else if (lost < list[same].lost) list[same] = route;
      }
    }
  }
  const draws = [];
  for (let r = end; r?.prev; r = r.prev) draws.push(r.j);
  return draws.reverse();
}

// The rest of the track from `root` on, as far as these tickets reach.
function rest(P, root, budget) {
  const { J, at } = P;
  const T = budget[0] + budget[1] + budget[2];
  let last = root;
  while (last + 1 < P.rows && at[last + 1] <= at[root] + 5 * T) last++;
  const skip = root - 1; // row zero stays the end of the track
  const cut = (list) => list.slice(skip * J, (last + 1) * J).fill(0, 0, J);
  const next = cut(P.next).map((row) => (row > skip && row <= last ? row - skip : 0));
  const hits = cut(P.hits);
  const rows = last - skip + 1;
  const upper = new Uint16Array(rows);
  for (let row = rows - 1; row; row--) {
    for (let j = 0; j < J; j++) upper[row] = Math.max(upper[row], hits[row * J + j] + upper[next[row * J + j]]);
  }
  return {
    ...P, budget, T, rows, root: 1, M: rows, next, hits, upper, points: cut(P.points), dupe: cut(P.dupe),
    flips: cut(P.flips), skips: cut(P.skips), at: at.slice(skip, last + 1), maxCosts: costLimits(P.preferBase, budget),
    bounds: null,
  };
}

// Follow a list of draws from `row` on.
function walk(P, draws, row = P.root) {
  const { J, kind, next, hits, points } = P;
  const end = { draws, used: [0, 0, 0], count: 0, points: 0, row, last: row };
  for (const j of draws) {
    const k = end.row * J + j;
    end.used[kind[j]]++;
    end.count += hits[k];
    end.points += points[k];
    end.last = end.row;
    end.row = next[k];
  }
  return end;
}

// Whether the tickets run out just before or after a target is decided in
// the last draws, so plan those exactly.
function finish(P, draws, expired) {
  const start = walk(P, draws.slice(0, -FINISH));
  const left = P.budget.map((n, k) => n - start.used[k]);
  const first = walk(P, draws.slice(-FINISH), start.row);
  const end = optimum(rest(P, start.row, left), first, { maxLabels: 200_000, expired });
  return walk(P, end.draws.length ? start.draws.concat(end.draws) : draws);
}

export function reachRoutes(P, expired) {
  if (P.T <= FINISH) return []; // short enough for the exact search alone
  const limits = { check() { if (expired()) throw STOP; } };
  const routes = [];
  let best = null;
  const plan = (guide, last, weights, width = WIDTH) => {
    const draws = follow(P, outlook(P, guide, last, weights, limits), last, weights, width, limits);
    if (!draws.length) return -Infinity;
    const route = finish(P, draws, expired);
    routes.push(route.draws);
    if (!best || route.points > best.points || (route.points === best.points && route.count > best.count)) best = { ...route, guide };
    return route.points;
  };
  // Up to the last target of the best plan, another one can weigh the base
  // draws and banner changes more exactly. All of them together stay below
  // one point.
  const strict = { bonus: 0.5 / P.T, change: 0.5 / P.T };
  const refine = () => {
    let { last } = best;
    while (P.at[last + 1] === P.at[last]) last++;
    if (plan(best.guide, last, strict, 2 * WIDTH) < best.points) plan(best.guide, last, strict, 4 * WIDTH);
  };
  try {
    plan(P, P.rows - 1, LOOSE);
    if (!best) return routes;
    refine();
    // A target far ahead may only pay off if the plan saves tickets for it
    // from the beginning. So also value targets as highly as it takes for
    // the larger numbers of them that are still possible.
    P.bounds = countBounds(P, limits);
    const { points } = best;
    const guides = new Set();
    for (let n = best.count + 1; n <= P.upper[P.root]; n++) {
      if (P.bounds.most(n) >= points) guides.add(P.bounds.guide(n));
    }
    for (const guide of guides) plan(guide, P.rows - 1, LOOSE);
    if (best.points > points) refine();
  } catch (error) {
    if (error !== STOP) throw error;
  }
  return routes;
}
