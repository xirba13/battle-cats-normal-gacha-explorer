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

- **Ranking (user decision):** most appearances (each copy counts), then the
  fewest tickets of the kind you save first, then of the other kind. Paths end
  at their last wanted item. Each banner spends only its own ticket kind.
- **Save first: lucky tickets by default (user decision, 2026-10-08).** At first
  the ranking saved normal tickets, so plans used lucky tickets as filler. A
  player asked why 10 lucky tickets went before any Normal+ draw: they want
  Normal+ pulls (NP, Rare Tickets). The default now saves lucky + lucky G
  combined, minimizing total Lucky spend across the plan. The order of
  individual draws can vary. `save=normal` in the link (the "Save
  first" setting) brings back the old order. E.g. seed 2718281828, Normal+ /
  Catseye / Lucky Ticket, 10 normal + 10 lucky, Dark Catseye: saving lucky
  uses 10 normal + 0 lucky, saving normal 1 normal + 10 lucky, same 11B. Only
  the ranking order changes: the exact sweep keeps the full Pareto front over
  appearances and all three ticket counts, and the beam passes already keep
  half their partial paths by each order.
- **Original base-first ranking (still available).** Remaining ties go to the most normal-ticket
  draws on the base banner (the user picks it; default Normal+), then the fewest
  runs of same-banner draws. "Any" drops the base, leaving the fewest switches.
  Both orders were compared on 8 seeds × 4 banner setups: base-first put 184
  normal draws off Normal+ against 480, but needed 246 runs against 100 (e.g.
  `N+×3 CE×3 N+×8 CE×1 LT×1 N+×1 CE×2 N+×1 CE×1` vs `CE×15 LT×1 CE×5`). The
  user's own example kept filler on Normal+, so base-first was the default and
  "Any" was the other choice. Exactness needs one rule: a draw only starts a new
  run if it changes banner, so two partial paths ending on different banners
  are compared with a one-run margin (`covers`) — the search still matches the
  brute force on every tie. Beam passes pick partial paths by items/tickets
  alone and skip that margin: letting ease steer them cost items (9,999×3 fell
  from 6,213 to 5,098; 200/50/50 from 64 to 63).
- **Exact sweep.** Seed positions only move forward, so it's a DAG: sweep states
  in order keeping, per (state, last-item key), the partial paths not beaten on
  every count. Only the last item matters, and only when it equals a reroll-tier
  canonical item at the next state — so each state has ≤ 1 + banners keys.
  Partial paths are bucketed by (lucky, lucky G) usage so inserts stay cheap.
- **Why anytime.** With all three ticket kinds, every split of rolls between
  normal/lucky/lucky G is a different, incomparable partial path, so the exact
  frontier can be huge (a naive version didn't finish in 10 minutes at
  200/50/50). A quick search keeps up to 48 candidates per state and dupe
  key, split between the two ticket priorities. With multiple ticket kinds
  a second pass keeps up to 600. The exact sweep uses the best score so
  far as a floor and a lower bound on remaining rolls, capped at 3 s / 1.5M
  partial paths. Results say "proven optimal" only when the exact sweep
  and any required switch optimization both finish.
- **Depth.** Each ticket kind accepts up to 9,999. The search covers every
  position the tickets can reach: it builds the track for the worst case (5 seed
  states per roll), runs the reachability, and cuts at the deepest reachable
  state. 9,999 of every kind reaches ~36,000 rows, under the 40,000-row safety
  cap (`MAX_ROWS`). The remaining-roll table grows with reachable states ×
  (maximum hits with unlimited rolls − best known hits + 1). It can also
  track how many tickets of one kind remain when that fits the same 12M
  entries (~24 MB). If even the smallest table exceeds this size, the
  search uses an unlimited-roll bound with linear storage. Beam widths
  shrink (down to 2) for very deep inputs so the first answer stays quick.
- **Earlier measurements before switch planning (Ryzen 7 2700X, `node scripts/bench.mjs`, seed 3141592653, base
  Normal+ where picked):** Catseye+Lucky 30/10: 14 ms; 4 banners 100/30: 90 ms;
  200 normal/50 lucky: 0.22 s; all five 50/15/15: 0.20 s; Catseye only, 1500
  normal: 65 ms — all proven optimal. All five 100/30/30 and 200/50/50: capped
  at ~0.7–1 s; 4 banners 1500/300: first answer 0.36 s, capped at ~2.8 s; 9,999
  of every kind: first answer 0.64 s, capped at ~3.4 s, plus ~0.4 s of
  clean-up. ("All five" = every banner you can pick together, Normal+ standing
  in for Normal.) Earlier,
  with all six banners: the plan tie-breaks changed no item or ticket count,
  uncapped runs on the earlier seed confirmed the capped 100/30/30 and
  200/50/50 answers were the true optima, and 200/50/50 completed within a
  64 MB JS heap.
- **Clean-up after the search (user feedback).** A player with ~9,999 normal
  + ~1,700 lucky tickets saw lucky tickets spent in one block and many Catseye
  draws that weren't Dark Catseyes ("detours"), and wanted more Normal+ pulls
  (NP, Rare Tickets). Findings: over half the detours are deliberate dupe
  rerolls that switch track; in proven-optimal paths none can be swapped; but
  at that size the search is always capped, and ~10% of the detours could be
  a Lucky Ticket draw, with an earlier lucky draw moving to Normal+ (same
  items and tickets). So the final paths get a clean-up (`polish`): it moves
  single draws to another banner when every other draw stays identical (same
  landing, and the next draw rolls the same item), and keeps a change only if
  the path gets strictly better by the ranking. Moves: one draw (a detour onto
  the base banner, a draw onto the ticket kind you're not saving while it has
  tickets left, a swap that saves a switch), or a pair that trades ticket kinds (a
  detour becomes a lucky draw, a lucky draw elsewhere goes to the base). Pair
  candidates sit in buckets by their [off base, switches] change, so finding
  the best pair never rescans the path. At ~9,999 / 1,700 it removed 174 of
  1,736 detours: +184 NP and +16 Rare Tickets, ~6% more switches (fewer
  off-base draws rank above fewer switches), ~0.15 s for 10 paths; ~0.4 s at
  9,999 of every kind (10 paths of 30,000 draws). On proven-optimal paths it
  changes nothing. A priority order of banners instead of the base banner was
  considered: with the same ticket totals, "most Normal+ pulls" is exactly the
  base-banner tie-break, and each lucky banner is the only one for its ticket
  kind, so an order would only add Catfruit-vs-Catseye preferences.
- **Safety nets:** every returned path is re-simulated from scratch
  (`verifyPath`); tests compare the search with a brute force over every roll
  sequence for small budgets (6 seeds × 8 banner/ticket mixes × 3 last items × both "Save first" orders).

### Reducing banner switches (2026-12-20)

- **Two priorities were getting conflated.** Always maximizing base draws
  can cause two switches just to fit in one Normal+ draw. Dropping the base
  can spend hundreds of normal tickets on Catseye. New setups use Balanced
  (95%). Multi-banner links without `keep` retain the old behavior.
  `keep=90` and `keep=75` offer larger tradeoffs. `keep=0` minimizes switches
  with the selected base as a tie-break. `base=any` still ignores the base.
- **Reference and limits.** First maximize hits, save the preferred tickets,
  save the others, maximize base draws, then minimize switches. Use this
  reference to set independent lower bounds on base draws, base cats and
  whole Rare Tickets, rounding each up. Every Normal or Normal+ draw gives
  either a cat or an upgrade. Keeping 42 Rare Tickets requires at least
  210 upgrades, even if the plan has more NP than the reference. Catfruit
  and Catseye bases use just a draw minimum. The comparison covers the top
  plan and only rewards from its base banner.
- **Exact search.** The roll bound keeps the real dupe key and computes the
  fewest additional rolls needed to reach or beat the best known hit count.
  For each state, it stores how many rolls are needed to get within a
  given number of hits of the maximum from there. With one ticket kind
  this determines the optimal score and cost before the forward sweep.
  Mixed budgets can keep one scarce ticket kind separate and pool the
  others for this bound. The wider preview can aim for this optimistic
  score first. Only a score reached with the actual ticket split can
  become the floor for the exact pass.
  When a better count is impossible, even spending every available ticket
  of the other kind must permit the best saved-ticket cost. Only prefixes
  that can still tie or beat that result need to continue.
- **Recovering alternatives.** At equal seed position, dupe key, hit count
  and ticket split, a discarded prefix is still a valid way to reach the
  same future. Link those incoming edges during the exact sweep. Trace
  back from every optimal end tied on hits and ranked ticket costs. Discard
  edges where even the cheapest prefix and suffix need too many draws
  away from the base banner.
  Suffix costs give the minimum switches and then off-base draws ignoring
  the cat/upgrade split. A* uses that lower bound and checks the actual
  reward counts. The first feasible finish is optimal. A one-banner run
  contributes zero switches. Choosing among tied paths can change the
  individual hits while preserving their total.
- **Limits.** The optional pass has its own bounds on stored alternatives,
  graph size, cost entries and visits, and uses the search deadline. On a
  limit, merge short base runs into neighboring banners when replaying the
  run preserves its landing position, the next item and the chosen limits.
  Alternative paths also use this local improvement. Only the top plan
  can carry an optimality claim. Every changed plan is re-simulated.
- **Verification.** Exhaustive roll enumeration tests both ticket priorities,
  multiple bases, mixed budgets and different percentage floors. The
  600-ticket regression uses seed 2718281828, Normal+ and Catseye, and Dark
  Catseye as the only target.

### Normal tickets and one Lucky ticket kind

- **Save first** and **Maximize draws** both rank totals for the whole
  path. A normal draw inserted in an early Lucky run can displace a later
  normal draw. When the totals tie, choosing the path with fewer switches
  may keep the full Lucky run together.
- The previous sweep could reach its 1.5M label limit even for two ticket
  kinds. At seed `654738322`, 1,000 normal and 1,000 Lucky tickets, Normal+
  / Catseye / Lucky Ticket and Dark Catseye as the only target, the result
  had 715 Normal+ draws but made 422 switches. The optimal plan has the
  same 50 hits, 994 Lucky tickets spent and 715 Normal+ draws in 414 switches.
  An unselected Lucky Ticket G banner contributes no budget.
- For a fixed number of remaining hits, hold the balance of the other
  ticket kind in the table and minimize use of the kind being saved. A
  cheaper suffix in the saved kind can always replace a more costly one at
  the same seed position, dupe key, previous banner and remaining balance.
  The table can discard a suffix whose minimum saved-ticket cost is already
  over budget. It breaks ties by the other ticket cost, then by base draws
  and runs in the selected order. A previous banner is needed to price a
  switch. Each choice takes one byte, and predecessor rows release their
  suffix costs once all incoming edges have been considered.
- The solver starts at a safe upper bound on hits and only reduces it
  after ruling a goal out. Once ticket costs are known, work backwards
  from the unspent balance to narrow the ranges for the switch pass.
- **Percentage plans.** Among paths tied on items and ticket cost,
  minimize a weighted sum `C = a × runs + b × off-base draws` with
  positive integer weights. Keep the tied edges and their minimum and
  maximum off-base counts. Let `M` be the allowed off-base count and
  `H` the maximum reachable on a minimum-cost tie. Ties need at least
  `ceil((C − b × min(M, H)) / a)` runs. Every other path costs at least
  `C + 1` and needs at least `ceil((C + 1 − b × M) / a)` runs.
  At the smaller of those bounds, a minimum-cost tie also has the most
  base draws possible. Search those ties for a real path meeting both
  reward floors, checking actual cats and upgrades. A weight choice can
  help find a proof but can never justify an optimality claim on its own.
- If that proof fails, try the general search within the remaining budget.
  A proven reference can therefore be available even when the minimum
  switch count remains unproven. The UI distinguishes the two outcomes.

## UI

- **NP and Rare Tickets (from the user):** on Normal / Normal+, each cat
  (the basic cats and Superfeline) gives NP, 2 on Normal+ and 1 on Normal, and
  every 5 base upgrades (any mix) give a Rare Ticket; on Lucky Ticket each Li'l
  cat gives 1 NP. Each path shows one total per selected banner that gives
  something (Normal or Normal+, and Lucky Ticket), even at 0 (`pathRewards`).
  The estimate starts at zero upgrades and carries incomplete groups of five
  between steps of the same plan. See the reward limits above.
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
- **Inputs** live in the URL hash (`#s=&last=&t=n.l.g&b=&base=&keep=&save=&i=&d=&tab=`).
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
  that's bounded by the 9,999-ticket and 40,000-row caps, the 3 s / 1.5M search
  budget and the worker (the page stays usable).
- **Dev/preview servers** listen on localhost only (Vite's dev server has had
  file-read bugs when exposed to a network). `pnpm audit`: no known
  vulnerabilities; pnpm runs no dependency install scripts except esbuild's.

## Not (yet) included

- Seed finding — linked to ampuri's finder instead.
- Item/ticket icons (text and rarity colours only for now).
- Regions other than BCEN.
- Multi-rolls: if the game offers them for normal tickets they're just
  consecutive single rolls on one banner, which the search already covers.
