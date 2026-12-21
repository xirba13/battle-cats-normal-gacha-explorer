// Path search: the most target appearances you can collect with your tickets.
//
// Ranking: most appearances (every copy counts — three Dark Catseyes = 3), then
// the fewest tickets of the kind you're saving: by default lucky + lucky G
// combined, then normal (input.saveTickets "normal" turns that round). Each
// banner spends only its own ticket kind (see banners.js). Among equally good
// paths, the reference maximizes base draws and then minimizes switches.
// keepBase < 100 minimizes switches within the chosen fraction of those
// draws and rewards. Without a base banner only switches matter.
//
// Positions only move forward, so the search sweeps seed states in order and
// keeps, per (state, last-item key), the partial paths nobody beats on every
// count (appearances up; normal, lucky, lucky G used down). Partial paths are
// bucketed by their (lucky, lucky G) usage so inserting one is cheap.
//
// For normal tickets plus one Lucky kind, split.js minimizes the saved
// ticket cost directly for each balance of the other ticket. This avoids
// keeping millions of partial paths with different ticket splits.
//
// With all three ticket kinds and large budgets the exact sweep can take
// seconds-to-minutes, so findPaths is "anytime": quick beam passes first (fast,
// usually already optimal), then the exact sweep within a time/size budget. The
// result says whether it is proven optimal. The final paths then get a clean-up
// pass (polish), and every returned path is re-simulated from scratch before it
// is shown (same safety net as the rare-gacha explorer).

import { BANNER_BY_ID } from "./banners.js";
import { verifyPath } from "./plan.js";
import { splitOptimum } from "./split.js";
import { MAX_TIES, fewestSwitches, limitsFor, mergeRuns } from "./switches.js";
import { MAX_ROWS, buildTrack, outcome, positionLabel, reachability } from "./track.js";

export { verifyPath };

const TICKET_INDEX = { normal: 0, lucky: 1, luckyG: 2 };

export const DEFAULTS = { timeBudgetMs: 3000, maxLabels: 1_500_000, topK: 10 };

// The roll bound grows with reachable states × hit deficit and optionally
// a ticket count. Past this many entries (~24 MB) use a looser bound.
const BOUND_TABLE_LIMIT = 12_000_000;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// Easier plan first: fewer normal-ticket draws off the base banner (nb), then
// fewer runs of same-banner draws (sg). With no base banner nb is just the
// normal tickets used, already tied by then, so runs decide.
const byEase = (a, b) => a.nb - b.nb || a.sg - b.sg;

// Can partial path `a` replace `b` (same state, last-item key and lucky /
// lucky G usage) for every possible continuation? Strictly better appearances
// or normal tickets always wins. On an exact tie it comes down to the plan:
// a run only ends when the next draw changes banner, so a path ending on a
// different banner may still save one switch later — then it needs a margin.
// (`exact` off: just keep the easier one, so beam passes stay as lean as before.)
function covers(a, b, exact) {
  if (a.s < b.s || a.n > b.n) return false;
  if (a.s > b.s || a.n < b.n) return true;
  if (!exact || a.j === b.j) return byEase(a, b) <= 0;
  return a.nb < b.nb || (a.nb === b.nb && a.sg < b.sg);
}
// Better first: more appearances, then fewer of the tickets you're saving, then
// fewer of the others. Beam passes pick partial paths by these alone (ease must
// never cost items).
const saveNormal = (a, b) => b.s - a.s || a.n - b.n || a.l + a.g - (b.l + b.g);
const saveLucky = (a, b) => b.s - a.s || a.l + a.g - (b.l + b.g) || a.n - b.n;

export function prepare(input) {
  const seed = Number(input.seed) >>> 0;
  const budget = [input.tickets?.normal, input.tickets?.lucky, input.tickets?.luckyG].map((x) =>
    Math.max(0, Math.floor(Number(x) || 0))
  );
  const banners = (input.bannerIds || [])
    .map((id) => BANNER_BY_ID[id])
    .filter((b) => b && budget[TICKET_INDEX[b.ticket]] > 0);
  const targets = new Set(input.targets || []);
  const cur = banners.map((b) => TICKET_INDEX[b.ticket]);
  for (let k = 0; k < budget.length; k++) if (!cur.includes(k)) budget[k] = 0;
  const single = new Set(cur).size === 1;
  const T = budget[0] + budget[1] + budget[2];
  if (!banners.length || !T || !targets.size) return null;

  // A roll moves 2 states plus one per dupe re-pick (at most 3 in these pools),
  // so 5 states per ticket can't be outrun. Then cut at the deepest state the
  // tickets actually reach: every move of the search lands inside it.
  const track = buildTrack(seed, banners, Math.min(5 * T + 4, 2 * MAX_ROWS + 8) + 8);
  const lastItem = input.lastItem || "";
  const reach = reachability(track, lastItem, banners.map(() => true));
  const { keyAt } = reach;
  const M = reach.deepest(T) + 1;
  const wanted = (c) => targets.has(c.item) || (c.reroll && targets.has(c.reroll.item));
  if (!track.cells.some((row, m) => m < M && row.some(wanted))) return null;
  // Filler draws on normal tickets should stay on this banner when possible.
  const base = banners.findIndex((b) => b.id === input.baseBannerId && b.ticket === "normal");
  // Which tickets the ranking saves first: lucky (+ lucky G) by default, or normal.
  const save = input.saveTickets === "normal" ? "normal" : "lucky";
  const byValue = save === "normal" ? saveNormal : saveLucky;
  const byOther = save === "normal" ? saveLucky : saveNormal;
  // Finished paths: by value, then the easier plan.
  const byRank = (a, b) => byValue(a, b) || byEase(a, b);
  const keep = base >= 0 && cur.filter((k) => k === 0).length > 1 && Number.isInteger(input.keepBase)
    ? clamp(input.keepBase, 0, 100) : 100;
  return { seed, lastItem, budget, banners, cur, targets, T, M, reach, track, keyAt, base, save, byValue, byOther, byRank, keep, single };
}

// Keep real dupe keys throughout. First find the maximum
// hits from each state with unlimited rolls. A path tied with the quick
// answer can give up at most (maximum at the start - floor) of those hits.
// Track that small deficit instead of a whole column per hit or per ticket.
function remainingRolls(P, floor, incumbent) {
  const { M, reach, targets, track, T } = P;
  const { width, rolls, slotOf } = reach;
  const addr = new Int32Array(M * width);
  let rows = 1;
  for (let i = 0; i < addr.length; i++) {
    if (rolls[i] >= 0 && rolls[i] < T) addr[i] = rows++;
  }
  const index = (m, last) => addr[m * width + slotOf(m, last)];
  // Row zero represents a dead end, with no possible further hits.
  const maximum = new Uint16Array(rows);
  function visitEdges(visit) {
    for (let i = addr.length - 1; i >= 0; i--) {
      const row = addr[i];
      if (!row) continue;
      const m = Math.floor(i / width);
      const slot = i % width;
      const cells = track.cells[m];
      const last = slot ? cells[slot - 1].item : "";
      for (let j = 0; j < cells.length; j++) {
        const o = outcome(cells[j], last);
        if (m + o.advance < M) visit(row, index(m + o.advance, o.item), targets.has(o.item) ? 1 : 0, P.cur[j]);
      }
    }
  }
  visitEdges((row, next, hit) => {
    maximum[row] = Math.max(maximum[row], maximum[next] + hit);
  });

  const root = index(0, P.lastItem);
  const W = maximum[root] - floor + 1;
  if (W <= 0 || W * rows > BOUND_TABLE_LIMIT) {
    // At least one roll per hit, even on huge mixed-ticket searches.
    return { floor, limit: T, need: (m, last, h) => h <= maximum[index(m, last)] ? h : Infinity };
  }
  // Constrain one ticket kind if its extra dimension fits. Prefer a kind
  // with few unused tickets in the quick answer, then the smaller budget.
  // All other ticket kinds are pooled, so this stays a safe lower bound.
  const counters = ["n", "l", "g"];
  const spare = (k) => P.budget[k] - (incumbent?.[counters[k]] ?? 0);
  let kind = -1;
  if (!P.single) {
    for (let k = 0; k < P.budget.length; k++) {
      if (!P.budget[k] || (P.budget[k] + 1) * W * rows > BOUND_TABLE_LIMIT) continue;
      if (kind < 0 || spare(k) < spare(kind) || (spare(k) === spare(kind) && P.budget[k] <= P.budget[kind])) kind = k;
    }
  }
  const cap = kind < 0 ? 0 : P.budget[kind];
  const counter = counters[kind];
  const stride = W * (cap + 1);
  // table[row, k, d] = fewest rolls for at least maximum[row] - d hits
  // with at most k tickets of the constrained kind.
  const table = new Uint16Array(rows * stride).fill(65535);
  for (let row = 0; row < rows; row++) {
    if (maximum[row] >= W) continue;
    for (let i = row * stride; i < (row + 1) * stride; i += W) table.fill(0, i + maximum[row], i + W);
  }
  visitEdges((row, next, hit, ticket) => {
    const lost = maximum[row] - maximum[next] - hit;
    const cost = +(ticket === kind);
    const end = Math.min(W, maximum[row]);
    const there = next * stride - cost * W - lost;
    for (let k = cost * W; k < stride; k += W) {
      const here = row * stride + k;
      for (let d = lost; d < end; d++) {
        const needed = 1 + table[there + k + d];
        if (needed < table[here + d]) table[here + d] = needed;
      }
    }
  });
  const need = (m, last, h, lab) => {
    if (h <= 0) return 0;
    const row = index(m, last);
    const d = maximum[row] - h;
    const remaining = cap ? cap - lab[counter] : 0;
    return d < 0 ? Infinity : d >= W ? h : table[row * stride + remaining * W + d];
  };
  // With one ticket kind this bound gives the exact hit count and cost.
  const start = { n: 0, l: 0, g: 0 };
  let upper = floor;
  while (need(0, P.lastItem, upper + 1, start) <= T) upper++;
  if (P.single) return { floor: upper, limit: need(0, P.lastItem, upper, start), need };
  return { floor, upper, limit: T, need };
}

// One forward sweep. beam > 0 keeps only that many partial paths per
// (state, key) — fast, not guaranteed optimal. floor > 0 drops partial paths
// whose upper bound can't reach `floor` appearances.
export function sweep(P, {
  beam = 0, floor = 0, incumbent, deadline = Infinity, maxLabels = Infinity,
  now = Date.now, bound = floor ? remainingRolls(P, floor, incumbent) : null,
} = {}) {
  const { M, T, budget, cur, targets, track, keyAt, base, byValue, byOther, byRank } = P;
  if (bound) floor = Math.max(floor, bound.floor);
  const exactEase = beam === 0; // exact switch counting only in the exact sweep
  const G1 = budget[2] + 1;
  const buckets = new Array(M).fill(null);
  let ends = [];
  let created = 0;
  let completed = true;
  const keepTies = exactEase && P.keep < 100;
  let ties = 0;
  let cutoff;
  // A losing tie can still save many switches for a small reward loss.
  // Keep the incoming edges on the representative instead of expanding
  // every possible route. Never merge different ticket counts or scores.
  function remember(a, b) {
    if (!keepTies || a.s !== b.s || a.n !== b.n) return;
    if (++ties > MAX_TIES) return;
    // Neither label has been expanded yet. Link the discarded label
    // directly to avoid an extra array at every branching state.
    let tail = b;
    while (tail.alt) tail = tail.alt;
    tail.alt = a.alt;
    a.alt = b;
  }

  const savingNormal = P.save === "normal";
  const saved = (a) => savingNormal ? a.n : a.l + a.g;
  const total = (a) => a.n + a.l + a.g;
  const otherBudget = savingNormal ? budget[1] + budget[2] : budget[0];
  const insert = (m, key, lab) => {
    if (bound && lab.s <= floor) {
      const have = total(lab);
      const least = have + bound.need(m, key, floor - lab.s, lab);
      if (least > bound.limit) return;
      // When we can at best tie on hits, the cost must still be competitive
      // even if we could spend every ticket of the less valuable kind.
      if (incumbent && !P.single && have + bound.need(m, key, floor - lab.s + 1, lab) > T) {
        const keepCost = Math.max(saved(lab), least - otherBudget);
        if (keepCost > saved(incumbent) || (keepCost === saved(incumbent) && least > total(incumbent))) return;
      }
    }
    let byKey = buckets[m];
    if (!byKey) buckets[m] = byKey = new Map();
    let byCell = byKey.get(key);
    if (!byCell) byKey.set(key, (byCell = new Map()));
    const ci = lab.l * G1 + lab.g;
    const list = byCell.get(ci);
    created++;
    if (!list) {
      byCell.set(ci, [lab]);
      return;
    }
    // Same (lucky, lucky G) usage: keep the (appearances, normal) Pareto front,
    // and on exact ties the easiest plans (see covers).
    for (const o of list) {
      if (covers(o, lab, exactEase)) {
        remember(o, lab);
        return;
      }
    }
    let w = 0;
    for (const o of list) {
      if (covers(lab, o, exactEase)) remember(lab, o);
      else list[w++] = o;
    }
    list.length = w;
    list.push(lab);
  };

  insert(0, keyAt(0, P.lastItem), { s: 0, n: 0, l: 0, g: 0, nb: 0, sg: 0, prev: null, m: -1, j: -1, rer: false, hit: false });

  let tick = 0;
  sweepLoop: for (let m = 0; m < M; m++) {
    const byKey = buckets[m];
    if (!byKey) continue;
    buckets[m] = null;
    const row = track.cells[m];
    for (const [key, byCell] of byKey) {
      let labs = [];
      for (const list of byCell.values()) for (const x of list) labs.push(x);
      if (beam && labs.length > beam) labs = pickBeam(labs, beam, byValue, byOther);
      for (const lab of labs) {
        if (created > maxLabels || ((++tick & 1023) === 0 && now() > deadline)) {
          completed = false;
          break sweepLoop;
        }
        if (lab.hit) {
          ends.push(lab);
          if (ends.length > 6000) {
            ends.sort(byRank);
            if (!cutoff || byValue(ends[1500], cutoff) < 0) cutoff = ends[1500];
            ends.length = 1500;
          }
        }
        for (let j = 0; j < row.length; j++) {
          const c = cur[j];
          if ((c === 0 ? lab.n : c === 1 ? lab.l : lab.g) >= budget[c]) continue;
          const o = outcome(row[j], key);
          const m2 = m + o.advance;
          if (m2 >= M) continue;
          const hit = targets.has(o.item);
          insert(m2, keyAt(m2, o.item), {
            s: lab.s + (hit ? 1 : 0),
            n: lab.n + (c === 0 ? 1 : 0),
            l: lab.l + (c === 1 ? 1 : 0),
            g: lab.g + (c === 2 ? 1 : 0),
            nb: lab.nb + (c === 0 && j !== base ? 1 : 0),
            sg: lab.sg + (j !== lab.j ? 1 : 0),
            prev: lab, m, j, rer: o.rerolled, hit, alt: null,
          });
        }
      }
    }
  }
  return { ends, created, completed, ties, cutoff };
}

// Half the beam by the ranking's ticket order, half by the opposite one, so the
// beam doesn't burn one ticket kind early and starve later targets.
function pickBeam(labs, beam, first, second) {
  const half = beam >> 1;
  const a = labs.slice().sort(first);
  const b = labs.slice().sort(second);
  const picked = new Set(a.slice(0, half));
  for (const x of b) {
    if (picked.size >= beam) break;
    picked.add(x);
  }
  for (const x of a) {
    if (picked.size >= beam) break;
    picked.add(x);
  }
  return [...picked];
}

// Best `topK` paths with distinct sets of collected appearances.
function rankPaths(P, ends, topK) {
  const sorted = ends.slice().sort((a, b) => P.byRank(a, b) || pathEnd(P, a) - pathEnd(P, b));
  const seen = new Set();
  const out = [];
  for (const e of sorted) {
    const hits = [];
    for (let x = e; x.prev; x = x.prev) if (x.hit) hits.push(`${x.m}.${x.j}.${x.rer ? 1 : 0}`);
    const sig = hits.join(",");
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(toPath(P, e));
    if (out.length >= topK) break;
  }
  return out;
}

function pathEnd(P, lab) {
  const cell = P.track.cells[lab.m][lab.j];
  return lab.m + 2 + (lab.rer ? cell.reroll.extra : 0);
}

function toPath(P, lab) {
  const chain = [];
  for (let x = lab; x.prev; x = x.prev) chain.push(x);
  chain.reverse();
  const steps = chain.map((x) => {
    const cell = P.track.cells[x.m][x.j];
    const banner = P.banners[x.j];
    return {
      m: x.m,
      pos: positionLabel(x.m, x.rer),
      banner: banner.id,
      ticket: banner.ticket,
      item: x.rer ? cell.reroll.item : cell.item,
      rerolled: x.rer,
      hit: x.hit,
      next: x.m + 2 + (x.rer ? cell.reroll.extra : 0),
    };
  });
  const last = steps[steps.length - 1];
  return {
    appearances: lab.s,
    tickets: { normal: lab.n, lucky: lab.l, luckyG: lab.g },
    // How easy it is to follow: normal-ticket draws off the base banner, and
    // the number of runs of same-banner draws.
    ease: { offBase: lab.nb, runs: lab.sg },
    steps,
    end: { m: last.next, pos: positionLabel(last.next), seed: P.track.seeds[last.next], lastItem: last.item },
  };
}

function result(P, input, ends, exact, stats, verify = true) {
  const paths = rankPaths(P, ends, stats.topK).map((p) => (verify ? { ...p, verified: verifyPath(input, p).ok } : p));
  return { paths, exact, stats };
}

// ---- Clean-up --------------------------------------------------------------
// When the search hits its limit (thousands of tickets), its paths have the
// right items and tickets but not always the easiest plan: say a Catseye detour
// that could be a Lucky Ticket draw, while an earlier lucky draw could have been
// on the base banner. polish() moves single draws to another banner when every
// other draw stays exactly as it was (it lands in the same place and the next
// draw rolls the same item, so the rest of the path can't change). A change is
// kept only if it makes the path strictly better by the ranking: same wanted
// items, then fewer of the tickets you're saving, fewer of the others, fewer
// normal draws off the base banner, fewer banner switches. Two kinds of change:
//   - one draw to another banner (a detour onto the base banner, a draw onto
//     the ticket kind you're not saving while it has tickets left, ...);
//   - a pair that trades ticket kinds: a normal draw becomes a lucky one and a
//     lucky draw elsewhere a normal one (a Catseye detour becomes a Lucky Ticket
//     draw, and an earlier lucky draw moves to Normal+).
// A proven-optimal best path has nothing left to fix.

// A move's change to the ranking key, packed into one small integer that sorts
// the same way: the tickets you're saving (-1..1; the other kind always moves
// the other way), then normal draws off the base banner (-1..1), then banner
// runs (-2..2).
// Anything below NO_CHANGE is an improvement.
const moveCode = (dn, dOff, dRuns) => (dn + 1) * 15 + (dOff + 1) * 5 + dRuns + 2;
const NO_CHANGE = moveCode(0, 0, 0);

function polish(P, path) {
  const { track, banners, cur, base, targets, budget, lastItem, save } = P;
  const steps = path.steps.slice();
  const N = steps.length;
  const J = new Int8Array(N); // banner index of each draw
  const used = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    J[i] = banners.findIndex((b) => b.id === steps[i].banner);
    used[cur[J[i]]]++;
  }
  const offBase = (j) => (cur[j] === 0 && j !== base ? 1 : 0);
  // Banner changes around draw i if it were on banner j.
  const edges = (i, j) => (i > 0 && J[i - 1] !== j ? 1 : 0) + (i + 1 < N && J[i + 1] !== j ? 1 : 0);

  // What draw i gives on banner j, or null if that would change any other draw.
  const tryMove = (i, j) => {
    const s = steps[i];
    if (s.hit || J[i] === j) return null;
    const o = outcome(track.cells[s.m][j], i ? steps[i - 1].item : lastItem);
    if (s.m + o.advance !== s.next || targets.has(o.item)) return null;
    const t = steps[i + 1];
    if (t) {
      const r = outcome(track.cells[t.m][J[i + 1]], o.item);
      if (r.item !== t.item || r.rerolled !== t.rerolled) return null;
    }
    return o;
  };
  // Best move of draw i onto a banner of ticket kind `kind`, or (kind -1) onto
  // any banner whose ticket kind still has tickets left.
  const bestMove = (i, kind) => {
    const j0 = J[i];
    let best = null;
    for (let j = 0; j < banners.length; j++) {
      const k = cur[j];
      if (kind >= 0 ? k !== kind : k !== cur[j0] && used[k] >= budget[k]) continue;
      const o = tryMove(i, j);
      if (!o) continue;
      const dn = (k === 0) - (cur[j0] === 0); // normal tickets used
      const code = moveCode(save === "normal" ? dn : -dn, offBase(j) - offBase(j0), edges(i, j) - edges(i, j0));
      if (!best || code < best.code) best = { i, j, o, code };
    }
    return best;
  };

  // Draws next to a change get looked at again.
  let changes = 0;
  let touched = [];
  const queue = [];
  const queued = new Uint8Array(N);
  const touch = (i) => {
    for (let k = Math.max(0, i - 1); k <= Math.min(N - 1, i + 1); k++) {
      touched.push(k);
      if (!queued[k]) {
        queued[k] = 1;
        queue.push(k);
      }
    }
  };
  const apply = ({ i, j, o }) => {
    const b = banners[j];
    used[cur[J[i]]]--;
    used[cur[j]]++;
    J[i] = j;
    steps[i] = { ...steps[i], banner: b.id, ticket: b.ticket, item: o.item, rerolled: o.rerolled, pos: positionLabel(steps[i].m, o.rerolled) };
    changes++;
    touch(i);
  };
  const singles = () => {
    while (queue.length) {
      const i = queue.pop();
      queued[i] = 0;
      const m = bestMove(i, -1);
      if (m && m.code < NO_CHANGE) apply(m);
    }
  };
  for (let i = 0; i < N; i++) {
    queued[i] = 1;
    queue.push(i);
  }
  singles();

  // Pairs, per lucky ticket kind K: a K draw moves to a normal banner and a
  // normal draw (2+ steps away, so neither changes what the other relies on)
  // moves to a K banner. Ticket totals stay the same, so only [off base, runs]
  // change, each by a small integer: candidate moves sit in buckets by that
  // change (code % 15), and finding the best pair never rescans the path.
  for (const K of [1, 2]) {
    if (!cur.includes(K)) continue;
    // sides[0]: K draws -> a normal banner; sides[1]: normal draws -> a K banner.
    const sides = [[K, 0], [0, K]].map(([from, to]) => ({
      from, to, move: new Array(N).fill(null), buckets: Array.from({ length: 15 }, () => new Set()),
    }));
    const refresh = (i) => {
      for (const side of sides) {
        const old = side.move[i];
        if (old) side.buckets[old.code % 15].delete(i);
        const m = cur[J[i]] === side.from ? bestMove(i, side.to) : null;
        side.move[i] = m;
        if (m) side.buckets[m.code % 15].add(i);
      }
    };
    for (let i = 0; i < N; i++) refresh(i);
    touched = [];
    for (let guard = 0; guard < 4 * N; guard++) {
      const pair = bestPair(sides[0].buckets, sides[1].buckets);
      if (!pair) break;
      const [mx, my] = [sides[0].move[pair[0]], sides[1].move[pair[1]]];
      apply(mx);
      apply(my);
      singles();
      for (const k of touched) refresh(k);
      touched = [];
    }
  }

  if (!changes) return path;
  let runs = 0;
  let offBaseDraws = 0;
  for (let i = 0; i < N; i++) {
    if (i === 0 || J[i - 1] !== J[i]) runs++;
    offBaseDraws += offBase(J[i]);
  }
  return {
    ...path,
    steps,
    tickets: { normal: used[0], lucky: used[1], luckyG: used[2] },
    ease: { offBase: offBaseDraws, runs },
  };
}

// The best improving pair [x, y] from two sides' buckets (bucket = (off base
// change + 1) * 5 + runs change + 2): 2+ draws apart, smallest combined change.
// Null if no pair helps.
function bestPair(xb, yb) {
  let best = null;
  for (let bx = 0; bx < 15; bx++) {
    if (!xb[bx].size) continue;
    for (let by = 0; by < 15; by++) {
      if (!yb[by].size) continue;
      const off = Math.floor(bx / 5) + Math.floor(by / 5) - 2;
      const runs = (bx % 5) + (by % 5) - 4;
      if (off > 0 || (off === 0 && runs >= 0)) continue; // no better than now
      if (best && (off > best.off || (off === best.off && runs >= best.runs))) continue;
      const pair = farApart(xb[bx], yb[by]);
      if (pair) best = { pair, off, runs };
    }
  }
  return best && best.pair;
}

// Some x in X and y in Y at least 2 draws apart (a few of each are enough).
function farApart(X, Y) {
  let n = 0;
  for (const x of X) {
    let m = 0;
    for (const y of Y) {
      if (Math.abs(x - y) >= 2) return [x, y];
      if (++m === 4) break;
    }
    if (++n === 4) break;
  }
  return null;
}

// Polish the shown paths, re-check the changed (or never checked) ones from
// scratch, and re-rank: a polished path can overtake another.
function cleanUp(P, input, paths) {
  return paths
    .map((p) => {
      const q = polish(P, p);
      return q === p && p.verified !== undefined ? p : { ...q, verified: verifyPath(input, q).ok };
    })
    .sort((a, b) => P.byRank(toLabel(a), toLabel(b)));
}

// Anytime search. onUpdate(result) fires after the quick pass (and the wide
// one) so the UI can show a good answer immediately.
export function findPaths(input, options = {}) {
  const { timeBudgetMs, maxLabels, topK } = { ...DEFAULTS, ...options };
  const now = options.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const onUpdate = options.onUpdate || (() => {});
  const t0 = now();
  const stats = (extra) => ({ topK, ms: Math.round(now() - t0), ...extra });

  const P = prepare(input);
  if (!P) return { paths: [], exact: true, stats: stats({ labels: 0 }) };
  const deadline = t0 + timeBudgetMs;
  // Beam widths shrink for very deep searches so the first answer stays quick.
  const work = P.M * 3 * P.banners.length;
  const quickBeam = clamp(Math.floor(3e6 / work), 2, 48);
  const wideBeam = clamp(Math.floor(3e7 / work), quickBeam, 600);

  const quick = sweep(P, { beam: quickBeam, deadline, now });
  let best = result(P, input, quick.ends, false, stats({ labels: quick.created, phase: "quick" }));
  onUpdate(best);

  // The remaining-roll bound can solve the primary objective directly
  // for one ticket kind. Save the wider preview for mixed budgets.
  const candidate = best.paths[0] && toLabel(best.paths[0]);
  const bound = candidate && now() <= deadline ? remainingRolls(P, candidate.s, candidate) : undefined;
  const expired = () => now() > deadline;
  const split = bound && splitOptimum(P, bound, candidate.s, { maxLabels, expired });
  let reduced = null;
  if (split) {
    // Include shorter stops on the best path as well as different sets of
    // appearances from the preview. Only the top plan is proven optimal.
    const ends = [];
    for (let x = split.winner; x.prev; x = x.prev) if (x.hit) ends.push(x);
    best = result(P, input, ends.concat(quick.ends), false, stats({ entries: split.entries, phase: "split" }));
    if (P.keep < 100) {
      onUpdate(best);
      reduced = split.reduce(limitsFor(P, best.paths[0]));
    }
  } else if (!P.single && !expired()) {
    // If the quick answer is close, first aim for the optimistic score.
    // It's only a preview. The exact pass always uses an achieved score.
    const preview = { beam: wideBeam, deadline, now, bound };
    const goal = bound?.upper;
    let wide;
    if (goal > candidate?.s && goal - candidate.s <= 10) {
      wide = sweep(P, { ...preview, floor: goal });
    }
    if (!wide || (now() <= deadline && !wide.ends.some((lab) => lab.s >= goal))) {
      wide = sweep(P, { ...preview, floor: candidate?.s, incumbent: candidate });
    }
    const wideBest = result(P, input, wide.ends, false, stats({ labels: wide.created, phase: "wide" }));
    if (wideBest.paths.length && (!best.paths.length || P.byRank(toLabel(wideBest.paths[0]), toLabel(best.paths[0])) < 0)) {
      best = wideBest;
      onUpdate(best);
    }
  }

  const incumbent = best.paths[0] && toLabel(best.paths[0]);
  // Use the full sweep if a percentage plan couldn't attain the lower
  // bound on switches with its separate cat and upgrade minimums.
  const solvedDirectly = split && (P.keep === 100 || reduced);
  const exact = solvedDirectly || expired()
    ? { completed: false, created: 0 }
    : sweep(P, { bound, floor: incumbent?.s, incumbent, deadline, maxLabels, now });
  // The clean-up runs once, on the answer shown last, and checks what it
  // returns (options.polish: false skips it).
  const polishing = options.polish !== false;
  // A capped sweep may already have improved on the preview.
  if (!split && (exact.completed || exact.ends?.some((end) => !incumbent || P.byRank(end, incumbent) < 0))) {
    best = result(P, input, exact.ends, exact.completed, stats({}), !polishing);
  }
  const paths = polishing ? cleanUp(P, input, best.paths) : best.paths;
  const primary = !!split || exact.completed;
  const adjusted = P.keep < 100 && paths.length ? adjustSwitches(P, input, paths, exact, primary, reduced, expired) : null;
  const proven = primary && !adjusted?.capped;
  return {
    paths: adjusted?.paths ?? paths,
    comparison: adjusted?.reference,
    exact: proven,
    stats: stats({ labels: exact.created, entries: split?.entries ?? 0, phase: proven ? "exact" : primary ? "switches" : "capped" }),
  };
}

function adjustSwitches(P, input, paths, sweep, primary, reduced, expired) {
  const best = paths[0];
  const limits = limitsFor(P, best);
  const label = toLabel(best);
  const tied = (x) => P.byValue(x, label) === 0;
  let solved = reduced;
  if (primary && (best.ease.runs === 1 || limits.maxOff === best.ease.offBase)) {
    // Zero switches, or rounding leaves no base draws to trade. The
    // reference already minimizes switches at this draw count.
    solved = { winner: null };
  } else if (sweep.completed && sweep.ties <= MAX_TIES && (!sweep.cutoff || !tied(sweep.cutoff)) && !expired()) {
    solved = fewestSwitches(P, sweep.ends.filter(tied), best, limits, expired);
  }

  const seen = new Set();
  const out = [];
  for (const [i, path] of paths.entries()) {
    // Only the top plan is proven. Shorter alternatives can merge runs
    // locally, relative to their own original rewards.
    const next = i === 0 && solved
      ? (solved.winner ? toPath(P, solved.winner) : best)
      : mergeRuns(P, path, i === 0 ? limits : limitsFor(P, path));
    const checked = next === path ? path : { ...next, verified: verifyPath(input, next).ok };
    const signature = checked.steps.filter((s) => s.hit).map((s) => s.pos + "." + s.banner).join(",");
    if (seen.has(signature)) continue;
    seen.add(signature);
    out.push(checked);
  }
  return { paths: out, reference: limits.reference, capped: !solved };
}

const toLabel = (p) => ({
  s: p.appearances, n: p.tickets.normal, l: p.tickets.lucky, g: p.tickets.luckyG, nb: p.ease.offBase, sg: p.ease.runs,
});
