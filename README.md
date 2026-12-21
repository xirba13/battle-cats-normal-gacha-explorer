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

   With several normal-ticket banners, choose a **base banner** (usually
   Normal+) and a **plan style**. Start with **Balanced** for fewer switches
   while keeping at least 95% of the reference plan’s base draws and, on
   Normal or Normal+, 95% each of its NP and whole Rare Tickets. With both
   normal and lucky tickets, **Save first** chooses which kind to keep.
   The default saves lucky tickets. This setting minimizes how many of
   those tickets you use over the entire path. Lucky rolls can come early
   when grouping them avoids switching banners.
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
   **Compare plans** shows the actual switches, draws and rewards alongside
   the base-first plan. **Maximize draws** shows the full split by banner
   and which tickets will be left. Expand alternative paths to see which
   appearances each gets or skips.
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

### How paths are ranked

1. Most appearances (every copy counts — three Dark Catseyes = 3).
2. Then fewest tickets of the kind you **save first**: lucky + lucky G
   combined by default, or normal tickets.
3. Then fewest of the other kind.
4. Then use the chosen style to break ties. The reference plan maximizes
   base draws and then minimizes switches. A switch is a change between
   consecutive banners, so a one-group plan has zero switches.

| Plan style | How the top plan is chosen after items and ticket cost tie |
| --- | --- |
| Maximize draws | Use the reference plan. |
| Balanced (95%), Keep 90%, Keep 75% | Meet each minimum separately, then minimize switches and prefer more base draws on ties. |
| Fewest switches | Minimize switches, using the base banner as a tie-break with no minimum. |
| Any (no base) | Minimize switches without favoring any banner. |

For example, with seed `2718281828`, no last item, 600 normal tickets,
Normal+ and Catseye, targeting Dark Catseye, both the reference and Balanced
plans collect 11 in 525 tickets. Balanced reduces 85 switches to 65, keeping
402 of 420 Normal+ draws, 384 of 400 NP and 42 of 44 Rare Tickets. These are
estimates using the bundled pools. Different seeds give different results.
The thresholds apply to the selected base banner. Lucky Ticket NP is
reported separately. Tied plans can collect different items or positions.

### Why is there an early Lucky run?

**Save first** minimizes the total spent over the whole route. With seed
`654738322`, no last item, Normal+, Catseye and Lucky Ticket selected,
1,000 normal and 1,000 Lucky tickets, and Dark Catseye as the only target,
**Maximize Normal+ draws** collects 50 copies in 1,994 draws. It uses
715 Normal+, 285 Catseye and 994 Lucky Ticket draws with 414 switches.
All 1,000 normal tickets are already allocated.

Normal+ at 9B–14B also allows the Lucky duplicate at 16B to land on 18A.
That change alone needs six extra normal tickets. You can free six by
moving 124A–129A to Lucky, but that keeps the same 715 Normal+ draws and
raises the switch count to 416. With only 600 normal and 100 Lucky tickets,
the best route on the same seed uses Normal+ at 6A–14B and Lucky at 15B–16B.

For the original 1,000 + 1,000 budget, **Balanced** saves another 58
switches while keeping all 50 Dark Catseyes at the same ticket cost.

| Style | Normal+ draws | NP from Normal+ | Rare Tickets | Switches |
| --- | ---: | ---: | ---: | ---: |
| Maximize Normal+ draws | 715 | 768 | 66 | 414 |
| Balanced (95%) | 680 | 730 | 63 | 356 |
| Keep 90% | 646 | 692 | 60 | 326 |
| Keep 75% | 539 | 578 | 50 | 284 |
| Fewest switches | 215 | 232 | 19 | 232 |

Paths end at their last wanted item. Dupe rerolls are followed **across
banners** (your last item carries over), which can open or close whole stretches
of the track.

## Prerequisites

- **Your normal-gacha seed.** Find it with
  [ampuri's seed finder](https://ampuri.github.io/bc-normal-seed-tracking/#/finder).
- **Your last rolled item** (or "none / not sure" — only the first roll can differ).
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

Everything runs on the visitor's device, so the heavy parts are built for slow
phones:

- The path search runs in a **Web Worker**. It shows a quick preview while
  the exact search runs. Step buttons become available once the final
  plan passes its replay check.
- With large amounts of **all three** ticket kinds at once, or thousands of
  tickets, the exact search stops at a time/size limit (~3 s) and says so; the
  results distinguish a fully proven top plan, proven item count and ticket
  cost with a possible switch improvement, and a best effort. A fallback
  merges short runs only when their replays preserve the wanted items,
  ticket cost and selected minimums against the best reference found.
- The track table only draws the rows near the screen. Measured in the
  production build, the page never stalls longer than ~50 ms for realistic
  inputs (even 1,200 normal + 300 lucky). The one exception is 9,999 of every
  ticket kind: building that ~36,000-row track blocks the page once for ~0.35 s
  on a desktop (longer on a slow phone).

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
    search.js         # exact and anytime path search
    split.js          # exact search with normal and one Lucky ticket kind
    switches.js       # fewest switches under separate reward minimums
    plan.js           # plan replay, groups, progress and rewards
    search.worker.js  # runs the search off the main thread
  urlstate.js         # page link <-> validated inputs
  savedPlan.js        # browser save, restoration and Undo
  derive.js           # what the tracker tab shows, from the state
  components/         # inputs, pickers, results, track table, instructions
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
(item names, pools, rates) belongs to its owners; the Unlicense covers this
project's code.
