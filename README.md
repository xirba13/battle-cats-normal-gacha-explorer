# Battle Cats Normal Gacha Explorer

A static web app that seed-tracks the Battle Cats **normal gacha** — Normal,
Normal+, Catfruit, Catseye, Lucky Ticket and Lucky Ticket G — and finds the
ticket paths that collect the most of the items you want.

Companion to [Battle Cats Gacha Explorer](https://github.com/xirba13/battle-cats-gacha-explorer)
(the rare gacha). The normal gacha has its **own seed**, separate from the rare
gacha's.

> ⚠️ **Experimental.** Every path is re-simulated before it's shown, but check
> it on [ampuri's tracker](https://ampuri.github.io/bc-normal-seed-tracking/)
> before spending tickets.

**No server, no accounts, no database.** Everything runs in your browser.
The tracker saves one plan on this device. The page link shares your inputs.

## What it does

1. **Banners** — tick the banners open in-game (Normal or Normal+, not both).
   They all share one seed, and each uses one kind of ticket:

   | Banner | Ticket |
   | --- | --- |
   | Normal, Normal+, Catfruit, Catseye | normal tickets |
   | Lucky Ticket | lucky tickets |
   | Lucky Ticket G | lucky tickets G |

   With several normal-ticket banners, choose a **base banner**. Normal+
   is the default when selected. Choose **Maximize Normal+ draws** to stay
   on that banner as much as possible, **Reach farther** to get more targets
   and still keep nearly all of those draws, or **Fewer total tickets** to
   use every shortcut to the farthest targets.
2. **Items** — tick what you want (Dark Catseye, Catamin C, Epic Catfruit…).
3. **Results** — every appearance of those items your tickets can reach (e.g.
   `Dark Catseye: 22A, 56B, 105AR`), and the best paths. Each path starts with
   a short **plan** — how many draws on which banner, in order:
   `10× Normal+ → 1× Lucky Ticket → 9× Normal+ → 1× Catseye 🎯 Dark Catseye (20A)`
   (tick **Tickets left after each step** to see how many of that step's
   tickets you'll have left),
   and the **NP and Rare Tickets** its draws give, per selected banner (a cat
   is 2 NP on Normal+ and 1 on Normal, a Li'l cat 1 NP on Lucky Ticket; every
   5 base upgrades from Normal / Normal+ are a Rare Ticket).
   The ticket table shows draws by banner and what will be left.
   Expand the alternative paths to see which appearances each gets or skips.
4. **Track table** — godfat/ampuri-style A/B tracks with the selected path
   highlighted, as deep as your tickets reach (each ticket kind takes up to
   9,999; all of them maxed is about 36,000 rows). Click an item to say "I
   rolled up to here".

### Following a long plan

Roll in-game, then **click the last group you finished**. On a plan starting
`2× Normal+ → 1× Catseye`, clicking the first button records two draws.
Clicking the second from that original plan records all three. The tracker
uses the actual landing seed, including dupe rerolls, sets the last item,
subtracts the correct kinds of tickets and marks completed groups with a
checkmark. They keep their original numbers, positions and ticket balances,
even after the last step. Clicking a later step spends only the new draws.
**Next** marks where to continue from the new 1A. On long plans, scroll
back to review checked groups and use **Jump to next step** to return.
Partial groups of five base upgrades carry over.

**Undo** or browser Back reverses the last update. **Find new paths** runs
a fresh search from that point. To record the entire displayed plan in one
go, choose **I followed this path** or **I finished the plan**. The track
table's manual jump still leaves ticket counts alone.

### Returning to a saved plan

When Results shows **Saved in this browser**, you can close the tab. Open
the tracker again in the same browser profile on the same site to resume
at **Next**. The first verified path saves automatically if the slot is
empty. Before rolling, select an alternative with **Show on table**. Each
recorded step updates the save, including the final one. **Undo** reverses
one click at a time even after reopening.

A link with different inputs opens those inputs. Choose **Resume saved
plan** to return to the saved route, or **Save this plan** to replace it.
**Clear save** removes the local copy. The open tab still works, and
recording another step saves again. If storage is unavailable or full,
the tracker warns you and keeps working in the tab.

### Exporting a plan

**Export for auto-clicker** downloads a path as a JSON file: the banner,
expected item and resulting seed of every draw, in order. On a plan in
progress it holds only the draws still to roll. Exporting doesn't record
any draw in the tracker.

### How paths are ranked

All preferences collect the most copies of your targets, then minimize
detours: normal tickets spent away from the base on non-target draws.
A Lucky or Lucky G duplicate several rows away can replace a Catseye
detour. A plan ends on its last target.

| Preference | Range | Detours for another target | Remaining tie-breakers, in order |
| --- | --- | --- | --- |
| Maximize Normal+ draws (default) | One row on A and B per usable ticket | As many as it takes | More base draws, fewer steps, fewer track switches, fewer duplicates, fewer skipped rows, fewer tickets |
| Reach farther, keep Normal+ draws | Every position reachable within the ticket budgets, including jumps | At most 10 | The same |
| Fewer total tickets | Every position reachable within the ticket budgets, including jumps | As many as it takes | Fewer total tickets, fewer changes, more base draws |

Only enabled banners contribute tickets. Each kind counts once. With
100 normal tickets, 10 Lucky and 10 Lucky G, the default range ends at
120A and 120B. The other preferences can reach farther by taking duplicate
jumps. Their expanded range can lead to more targets and a longer route.
With only one usable banner there is just one sequence to follow.

The last few targets are often far past where the tickets would end. To get
there, **Fewer total tickets** rolls Catseye over and over just for its
duplicates. **Reach farther** leaves those targets out. For seed `654738322`,
no last item, 1,000 normal, 1,000 Lucky and 200 Lucky G tickets, targeting
Dark Catseye on Normal+, Catseye and both Lucky banners:

| Preference | Dark Catseyes | Detours | Normal+ draws | NP from Normal+ | Rare Tickets | Steps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Maximize Normal+ draws | 49 | 2 | 949 | 1,034 | 86 | 105 |
| Reach farther | 55 | 2 | 943 | 1,028 | 85 | 155 |
| Fewer total tickets | 56 | 182 | 762 | 814 | 71 | 537 |

The 56th Dark Catseye alone costs 180 detours.

Each **step** is one uninterrupted run on a banner. Only switching banners
starts another step. A duplicate can switch tracks automatically in the
middle of a run. For **Maximize Normal+ draws** and **Reach farther**, a
shorter checklist wins over fewer automatic switches when targets, detours
and base draws tie.
**Fewer total tickets** still counts both banner changes and duplicates
as changes. Multiple re-picks on the same draw count once. Both
`52B → 54A` and `55A → 57A` skip a row. `7A → 8B` changes tracks
without skipping one. Consecutive draws on a banner stay in a single
clickable step. When every score ties the planner prefers to stay on the
base for the next draw, delaying interchangeable steering.

For seed `325745723`, no last item and the 100/10/10 setup above with
Normal+, Catseye and both Lucky banners enabled, targeting Dark Catseye
gives this six-step default plan.

`15× Normal+ → 1× Catseye (16B) → 22× Normal+ → 1× Catseye (40B) → 55× Normal+ → 1× Catseye (97B)`

All three Catseye draws are targets. The 92 Normal+ draws include five
natural duplicates. The shorter route takes 87 tickets for the same three
targets. Both finish at seed `2363179046`.

For seed `231`, with no last item, 7 normal and 7 Lucky tickets, target
Dark Catseye on Normal+, Catseye and Lucky Ticket. The default route is
`6× Normal+ → 4× Lucky Ticket → 1× Catseye (12A)`. Just follow the three
steps. The game switches tracks automatically at 2A and 9B.

## Prerequisites

- **Your normal-gacha seed.** Find it with
  [ampuri's seed finder](https://ampuri.github.io/bc-normal-seed-tracking/#/finder).
- **Your last rolled item**, even from another banner. “None / not sure”
  assumes no duplicate on the first draw. A reroll there can shift the
  rest of the route.
- **BCEN pools**, as published by ampuri's tracker (last changed there in Nov
  2023). If the game adds an item to a pool, results shift — see
  [Updating the pools](#updating-the-pools).
- **Where this disagrees with ampuri:** rarely, on Lucky Ticket / Lucky Ticket G
  dupes that need several re-picks, ampuri's table can land you one position off
  (details in [DECISIONS.md](DECISIONS.md)); this app follows godfat's rules.

## Running it

```bash
pnpm install
pnpm dev        # http://localhost:5174
pnpm test       # engine vs ampuri, exhaustive search checks, plan progress, URL state
pnpm build      # static site in dist/
pnpm preview    # serve dist/ at http://localhost:5175 with the production security headers
```

`node scripts/bench.mjs` prints search timings for light to extreme inputs.
Dev and preview servers only listen on your own machine.

## Deploying (Vercel)

It's a plain Vite static site: import the repo in Vercel, framework **Vite**,
build command `pnpm build`, output `dist`. No environment variables, no server
functions. (If Vercel picks an older pnpm than the `packageManager` field asks
for, set `ENABLE_EXPERIMENTAL_COREPACK=1`.) [`vercel.json`](vercel.json) adds
the security headers below; on another static host, copy them into its config.

## Performance

The search runs in a Web Worker. It shows the target count first and
holds back the steps until the final paths have been replayed. A large
search can hit a time or work limit. The result distinguishes a fully
proven optimum, a proven minimum number of steps with automatic jumps
still to check, a proven target count alone and a best effort.
The default search budget is 10 seconds. Preparing the track and
replaying the results can add time. The table renders only nearby rows.

Run `node scripts/bench.mjs` to measure the sample scenarios locally.

## Security

- **No backend**, accounts, cookies, analytics or third-party scripts.
  The page link’s `#…` part carries the current inputs. One plan, its
  progress and click positions live in local storage on this origin.
  Tab history also keeps checkpoints for Back and Forward. Anyone using
  this browser profile can see the saved plan. It doesn’t sync across
  devices. Clearing site data or ending a private session can remove it.
- **XSS:** all output goes through React's escaping; there is no raw-HTML
  injection, `eval` or code built from strings, and every value read from the
  link is checked against a whitelist (known items/banners, digits-only seed,
  tickets clamped to 0–9,999).
- **Headers** ([`vercel.json`](vercel.json)): a strict Content Security Policy
  (scripts, styles and workers only from this site; no framing, plugins, forms
  or base-URI changes), plus `nosniff`, `no-referrer`, `X-Frame-Options: DENY`,
  `Cross-Origin-Opener-Policy` and a restrictive Permissions-Policy.
- **Dependencies:** only React and Vite; `pnpm audit` reports no known
  vulnerabilities, and pnpm runs no install scripts except esbuild's.

Details in [DECISIONS.md](DECISIONS.md#security).

## Updating the pools

Pools and rates live in [`src/engine/banners.js`](src/engine/banners.js) — one
data file. After a game update, compare it with the in-game rate screens (or
ampuri's tracker), edit the item lists, and run `pnpm test`. The golden test
(`tests/fixtures/ampuri_golden.json`) is a snapshot of ampuri's tables; if
you intentionally change a pool, re-capture it from ampuri for the same seeds.

## Project layout

```
src/
  engine/
    rng.js            # xorshift32 (the game's gacha RNG)
    banners.js        # banner pools/rates, ticket kinds, item ids
    track.js          # positions (1A/1B…), rolls, dupe rerolls, reachability
    search.js         # preview, candidate selection and verification
    split.js          # target graph and exact ticket-constrained search
    bounds.js         # shortest-path bounds for pruning ticket balances
    reach.js          # quick near-best routes for "Reach farther"
    plan.js           # plan replay, groups, progress and rewards
    search.worker.js  # runs the search off the main thread
  urlstate.js         # page link <-> validated inputs
  savedPlan.js        # browser save, restoration and Undo
  exportPlan.js       # a path as a file for the Android auto-clicker
  derive.js           # what the tracker tab shows, from the state
  components/         # inputs, pickers, results, track table, instructions
  icons/              # pictures for the title and the ticket boxes
tests/                # engine, search, plan progress, URL state
scripts/bench.mjs     # search timings
DECISIONS.md          # mechanics, data provenance, design choices
```

## Credits

- [godfat](https://bc.godfat.org/help) — the seed-tracking format and reroll
  rules (`reroll_cat`) this follows.
- [ampuri](https://ampuri.github.io/bc-normal-seed-tracking/) — the
  normal-gacha tracker this was verified against, and the banner pool data.
- [/u/JulietCat](https://www.reddit.com/user/JulietCat/) — the original research
  on the seed and the normal gacha's rarity tables.

## License

Released into the **public domain** under [The Unlicense](LICENSE). Game data
(item names, pools, rates) and the game's pictures (`src/icons/`) belong to
their owners; the Unlicense covers this project's code.
