# Decisions & Assumptions

Running log of non-obvious decisions, findings and assumptions behind the
Battle Cats Normal Gacha Explorer.

## Why a separate project

Planned first as a tab in Battle Cats Gacha Explorer, then split out: it needs
no server (all deterministic math on a seed), its UI is different (track table,
tickets), and the rare explorer lives on two long-lived branches (`master` local
/ `webapp` deployed) that would both have needed it. As a static site it's one
codebase on one branch that runs the same locally (`pnpm dev`) and hosted
(Vercel). Scaffold, palette, "link is the save file" and the path-search ideas
were taken from the rare explorer. The two may be merged later under one design.

## Mechanics (verified, not assumed)

- **RNG.** 32-bit xorshift (13, 17, 15). A roll advances the seed twice:
  `raritySeed % 10000` picks the tier from cumulative rates, then
  `slotSeed % pool.length` picks the item (repeated entries = higher odds).
- **Shared seed.** All six banners roll the same seed; switching banners never
  resets anything. Track A row k = seed state 2(k-1), track B row k = state
  2k-1 (half a roll ahead).
- **Dupe reroll.** On tiers marked `reroll`, if the canonical item equals your
  last item, the game re-picks: it removes that slot, advances the seed once and
  picks `seed % shrunkPool.length`, repeating while it's still the same item
  (godfat's `reroll_cat` in battle-cats-rolls `gacha.rb`). Each re-pick is a
  half roll, so an **odd** number switches track; pools with repeated items
  (Lucky Ticket, Lucky Ticket G) can need 2–3 re-picks; an even number lands on
  the *same* track.
- **ampuri is wrong on some multi-step re-picks.** Its shortcut records removed
  slots as indices of the already-shrunk pool but maps them back as if they were
  original indices, so it can "re-pick" a slot that's gone. Seed 3141592653, 8A
  Lucky Ticket G: godfat's rule gives 100K XP (β) after 2 re-picks → 10A; ampuri
  shows 11A after 4 re-picks (its removed list reads [2,1,1,0,1]) from a pool
  that only had 3 Catamin A. Same item, different landing position — which
  shifts everything after it. We follow godfat; the golden fixture lists the
  cell under `knownDifferences`.
- **Dupes cross banners.** The last item carries over between banners (by item
  id: "10K XP" on Catseye dupes "10K XP" on Lucky Ticket). ampuri's table only
  shows dupes within one banner column; the reachability and the search follow
  them across banners. Example (seed 3141592653, last item Cat Energy): rolling
  only Catseye is one fixed path (dupes included) that never lands on the Uber
  Rare Catseyes at 31B and 42A — 3 of them within 45 tickets. Mixing in Lucky
  Ticket lets the search choose where dupes happen: 6 Uber Rare Catseyes, with
  fewer normal tickets.
- **100K XP (β)** on Lucky Ticket G is a different item id from the 100K XP of
  other banners, so it never counts as a dupe of it (ampuri's note).
- **Notation.** `25AR` = the rerolled result of 25A (godfat's convention); a
  jump target with a trailing R (`→ 26BR`) means you'll reroll again there.

## Data provenance

- Pools/rates are ampuri's (`src/utils/bannerData.tsx`, last changed Nov 2023),
  re-entered as data in `src/engine/banners.js`. ampuri's repo has no license,
  so no code was copied; the engine is written from godfat's documented rules.
- **Golden test:** `tests/fixtures/ampuri_golden.json` is ampuri's rendered
  table for seeds 3141592653 (last item Cat Energy) and 2718281828 (none) × all
  six banners × both tracks × 40 rows = 960 cells, plus every reroll ampuri
  displays (item and jump target), seven of them multi-step re-picks. The engine
  reproduces all of them except the one documented ampuri error above. ampuri's
  links also carry the seed after each roll; one of them pins the xorshift.
  Earlier spot checks (on a player's seed, no longer in the repo): 1,200 cells
  of a 200-row table and an 11-roll highlight walk through two rerolls.
- After a "followed" path the new seed was checked against ampuri: starting
  ampuri from it shows exactly our table's next rows.
- Unverified: whether the 2023 pools still match the 2026 game. Re-check the
  in-game rate screens after updates.

## Search

### What the player optimizes

The default base is Normal+, then Normal, then the first enabled normal-ticket
banner. An explicit choice wins while it is still enabled. Only ticket kinds
with usable banners count. For a total budget T, maximizing base draws limits
the starting position of a target to rows 1 through T on both tracks. It does
not change any roll or truncate the landing seed. The full-range preference,
**Fewer total tickets**, allows all reachable positions. A single banner
always follows its one real sequence.

The top route is compared in this order.

1. Maximize copies of any selected item within the chosen range. Stop on the
   last one. Every actual result counts, including re-picks and shared items.
2. Minimize normal tickets on non-target draws away from the selected base.
   This favors Lucky and Lucky G steering, even on a different row. It still
   permits an extra Catseye draw when it unlocks another target.
3. With the base preference, maximize base draws, then minimize manual
   banner changes. Only then minimize A/B switches, duplicate rolls, skipped
   rows and total tickets in that order. The full-range preference minimizes
   tickets, then the combined change count, then maximizes base draws.
4. Visit the base first to settle otherwise identical paths. A later departure
   wins only when the complete suffix can still achieve the same scores.

Every nonempty plan has one more step than manual banner changes. The
combined change count includes each manual change and each duplicate
draw, even if a multi-pick duplicate stays on the same track. A single
draw can do both. An odd number of re-picks switches tracks.
The number of skipped rows is the increase in integer row index less one,
independent of how many tracks changed. The displayed step count groups
consecutive draws of the same banner. Rewards follow the exact draws.

### Computing and checking the optimum

- Build the reachable graph of seed positions and previous-item keys. A
  previous item only matters if it triggers a re-pick in a current cell.
  Compute an upper bound on hits backwards. Estimate the first target count
  with a limited number of prefixes per state. Send only progress to the
  page while the order can still change.
- Put a price on each ticket kind to bound how many targets can fit.
  On full-range searches, also bound the possible last hits separately.
  This rules out estimates that combine an early finish with a distant
  one that costs too many tickets. Try target counts in descending order.
  When the table fits, compute the fewest draws to finish for each deficit
  from the relaxed maximum. Keep only nodes that could reach the requested
  count and respect the ticket budget.
- Each edge has three ticket costs and a vector of ranking costs. A
  backwards shortest-path pass adds a non-negative price for each limited
  resource. Subtracting the value of the available resources gives a lower
  bound on the next criterion. A small linear program suggests prices from
  sample routes. Only the integer-scaled shortest paths are used for pruning.
  An imperfect suggestion can make the bound weaker.
- The forward search verifies all the proposed bounds together. A suffix
  cannot use more than the remaining budget or spend more than the allowed
  slack on any priced path. For a given node, incoming banner and exact
  balances, only the best prefix can matter. Compare the full costs directly
  to avoid rounding large packed scores. When a ticket kind must run out,
  intersect possible balances from the start and end before building an
  optional table of tighter bounds. If an integer bound cannot
  be attained, relax the lowest priority possible and recompute the
  remaining bounds. A feasible route at all proven minima certifies the
  top plan. Alternative paths have distinct sets of target positions and
  banners and are sampled from the preview.
- Give the worker 10 seconds for search, with separate limits on memory
  and work. If the search stops before finding a maximum-count route,
  try following the priced graph while reserving tickets for future hits.
  Keep the best feasible candidate. Reaching the upper bound proves the
  target count. A feasible path at the first three base preference minima
  also proves the minimum steps. To find one quickly, first try edges
  close to the cheapest priced paths. Any failure of that shortcut is
  inconclusive. The proof search uses the full slack. Independently replay
  paths from the original seed and last item, including all ticket costs,
  duplicate advances and final seed. Only verified paths can be followed.
- `tests/search.test.mjs` enumerates short routes using raw game rolls
  independently of the graph and bounds, including the complete banner
  order on ties. Long examples cover both preferences and all ticket kinds.

## UI

- **NP and Rare Tickets (from the user):** on Normal / Normal+, each cat
  (the basic cats and Superfeline) gives NP, 2 on Normal+ and 1 on Normal, and
  every 5 base upgrades (any mix) give a Rare Ticket; on Lucky Ticket each Li'l
  cat gives 1 NP. Each path shows one total per selected banner that gives
  something (Normal or Normal+, and Lucky Ticket), even at 0 (`pathRewards`).
  The estimate starts at zero upgrades and carries incomplete groups of five
  between steps of the same plan.
- **Normal or Normal+, not both (user decision).** Ticking one unticks the
  other (`toggleBanner`); a link with both keeps Normal+.
- **Appearances** use reachability with the *total* tickets of the selected
  banners' kinds (ticket split relaxed) — "could some roll sequence get here?".
  Whether they can be collected together within each budget is the paths' job.
- **Table depth "All my tickets"** = the deepest position the tickets your
  banners can use actually reach — no 999 cap (safety cap 40,000 rows; 9,999 of
  every kind reaches ~36,000). A first version guessed ~1.1 rows per ticket, but
  chained dupes reach much deeper with many banners (row 373 with 300 tickets;
  row 1,691 with 1,500). Tickets of a kind no picked banner uses don't count
  (they can't move the seed there).
- **Deep tracks stay small.** A cell is fully described by (tier, slot, dupe
  result), so cells are interned — one shared frozen object per combination,
  one pointer per cell — and reachability is a single Int32Array of
  (state × last-item slot). For 9,999 of every ticket kind that cut the track +
  reachability from 87 MB to ~10 MB (~0.25 s to build on desktop). Typing in the
  seed/ticket boxes waits 150 ms after the last keystroke before rebuilding.
- **Track table** is one table of half-rows: each position spans two, A starts
  on even half-rows and B on odd ones, so the tracks interleave and can't drift.
  Half-rows have a fixed height and cells don't wrap (≤ 2 lines), otherwise the
  browser distributes row-span heights unevenly and the stagger collapses.
- **Only the visible rows are drawn.** The fixed half-row height makes the table
  easy to window: draw the half-rows near the scroll position (plus a buffer)
  and stand in filler rows of the exact height for the rest. The window starts
  on an A position and ends after a B one, with the same spacer cells as the
  table's real top and bottom, so row spans stay intact. Columns get fixed
  widths (`<colgroup>` + `table-layout: fixed`) so they don't jump as rows
  change; long names are ellipsized (full text in the tooltip). The window
  follows `scroll` events — not requestAnimationFrame, which pauses in
  background tabs. At 1,691 rows only ~74 table rows exist in the page.
- **Responsiveness:** search in a Web Worker (terminated when inputs change),
  windowed table, path step lists rendered only when opened, long chip/hit lists
  start at 60 with "+N more". Measured in the production build as the longest
  gap between 10 ms timer ticks (idle baseline 16 ms) while switching inputs and
  scrolling the whole table: 45/10 tickets 23 ms, 200/50/50 47 ms, 1,200/300
  39 ms — no visible freeze. 9,999 of every kind: one ~0.35 s block while the
  track is built (measured at 37,000 rows with all six banners; five reach
  ~36,000), a few times longer on slow phones; moving that build to a worker
  is the next step if it matters.
- **Measuring note:** the Long Tasks API reports nothing in a hidden tab (it
  missed a deliberate 150 ms block in the hidden preview pane), which made an
  earlier "no task over 50 ms" claim unreliable. Use timer-gap probes instead.
- **Inputs** live in the URL hash (`#s=&last=&t=n.l.g&b=&base=&priority=&i=&d=&tab=`).
  The default preference is omitted. `priority=tickets` selects full range.
  Old links ignore retired settings. Saved routes keep their recorded draws.
  Each run button records all draws through its last step. Its `next` index
  gives the exact next seed, including any re-picks. The history entry
  holds the original seed and last item, played and remaining banner IDs,
  completed draw count, upgrade remainder and final seed. Replaying the
  checked groups from the start preserves their original positions. Only
  upcoming groups can advance the seed and spend tickets. Replaying those
  from the new 1A checks the chosen path's end seed. Undo, Back and reload
  can restore the full list in the same tab. The URL omits the potentially
  long route. Manual table jumps still leave ticket counts unchanged.
- **One local plan.** Save the verified banner order and current inputs in
  `bc-normal-gacha-explorer:plan:v1` on this origin. Remember the number
  of draws before each click so Undo can reconstruct the last checkpoint,
  even after the tab closes. No full paths or search tables are serialized.
  Re-simulate checked and pending draws before resuming, including seed,
  reroll, ticket, upgrade and step-boundary checks. A fresh visit resumes
  the save. Explicit links with other inputs show a resume option. Existing
  tab history takes priority during navigation. Storage failures leave the
  in-tab tracker usable. Clearing the save removes only the app's key.

## Security

- **No backend.** This static site uses no accounts, cookies, analytics or
  third-party scripts. The URL hash, local save and tab history stay in the
  browser.
- **XSS:** everything is rendered through React (text is escaped); there is no
  `dangerouslySetInnerHTML`, `innerHTML`, `eval` or string-built code. Links are
  constants or built with `URLSearchParams` from validated values, so no
  `javascript:` URLs can appear. External links use `rel="noreferrer"`.
- **Input validation:** every hash value is parsed against a whitelist (known
  item/banner ids, digits-only seed ≤ 2^32−1, tickets clamped to 0–9,999, depth
  and tab from fixed lists). Lookup tables have no prototype and ids are checked
  with `Object.hasOwn`, so links like `last=constructor` / `i=__proto__` are
  rejected (they used to pass the check, harmlessly — tested now).
- **Headers (vercel.json, also served by `pnpm preview`):** a strict CSP
  (`default-src 'self'`; scripts, styles, workers only from the site; no
  objects, base URI, forms or framing), `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin` and
  a restrictive Permissions-Policy. Verified in the browser: the production
  build runs under them with no violations (worker, styles, table).
- **Self-DoS:** a crafted link can only make the visitor's own tab work hard;
  that's bounded by the 9,999-ticket and 40,000-row caps, the 10-second search
  budget, limits on graph size and the use of a worker.
- **Dev/preview servers** listen on localhost only (Vite's dev server has had
  file-read bugs when exposed to a network). `pnpm audit`: no known
  vulnerabilities; pnpm runs no dependency install scripts except esbuild's.

## Not (yet) included

- Seed finding — linked to ampuri's finder instead.
- Item/ticket icons (text and rarity colours only for now).
- Regions other than BCEN.
- Multi-rolls: if the game offers them for normal tickets they're just
  consecutive single rolls on one banner, which the search already covers.
