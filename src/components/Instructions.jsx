import React from "react";
import { DATA_SOURCE, DETOUR_LIMIT } from "../engine/banners.js";

const AMPURI = "https://ampuri.github.io/bc-normal-seed-tracking/";

export default function Instructions() {
  return (
    <div className="instructions">
      <h2>How it works</h2>
      <p className="notice">
        ⚠️ Experimental. Every path is re-simulated before it's shown, but check it on{" "}
        <a href={AMPURI} target="_blank" rel="noreferrer">ampuri's tracker</a> before spending tickets.
      </p>

      <h3>Before you start</h3>
      <ul>
        <li>
          <b>The normal gacha has its own seed</b>, separate from the rare gacha's. If you don't know it, find it
          with <a href={`${AMPURI}#/finder`} target="_blank" rel="noreferrer">ampuri's seed finder</a>.
        </li>
        <li>
          <b>All six banners share that seed:</b> rolling any of them moves the same track forward.
        </li>
        <li>
          <b>Each banner uses one kind of ticket:</b> Normal, Normal+, Catfruit and Catseye use normal tickets;
          Lucky Ticket uses lucky tickets; Lucky Ticket G uses lucky tickets G.
        </li>
        <li>
          Set <b>Last item you rolled</b> even if it came from another banner. A duplicate can trigger a
          reroll that moves you to the other track or skips a row. If you choose “none / not sure”, the
          tracker assumes the first draw won’t reroll. Check that draw before following the rest of the plan.
        </li>
      </ul>

      <h3>Using the tracker</h3>
      <ol>
        <li>Enter your <b>seed</b>, <b>last item</b> and how many <b>tickets</b> of each kind you have.</li>
        <li>
          Choose the <b>banners</b> available in-game. If several take normal tickets, choose a <b>base banner</b>.
          Normal+ is the default when you enable it. Pick whether to maximize base draws, reach farther or use
          fewer tickets.
        </li>
        <li><b>Items:</b> tick what you want (e.g. Dark Catseye, Uber Rare Catseye, Catamin C).</li>
        <li>
          In <b>Results</b>, check the ticket counts and rewards. The top plan shows how many times to
          roll on each banner, in order. Select <b>Tickets left after each step</b> to see the balance after each
          group. Expand the alternative paths for other combinations of items or shorter routes.
          Each path also shows the{" "}
          <b>NP and Rare Tickets</b> its draws give, for each selected banner that gives them: a cat is 2 NP on
          Normal+ and 1 on Normal, a Li'l cat is 1 NP on Lucky Ticket, and every 5 base upgrades from Normal /
          Normal+ are a Rare Ticket. Pick a path to see which appearances it gets (green) and which it skips (struck
          through).
        </li>
        <li>
          <b>Track table:</b> the selected path is shaded (in a cell with a dupe line, just the result it gets); the
          striped position is where you'll be after it.
        </li>
        <li>
          <b>Record your rolls.</b> After rolling in-game, click the last step you completed. In
          “2× Normal+ → 1× Catseye”, clicking the first step records two rolls. Clicking the second from the
          original plan records all three. Your seed, last item and ticket balances update after each click.
          Checked steps keep their numbers and original positions. Only new rolls cost tickets.
          <b> Next</b> marks where to continue on the updated track, starting at 1A.
          Scroll back to review earlier steps or use <b>Undo</b> to go back one update.
        </li>
        <li>
          If you rolled everything, choose <b>I followed this path</b> or <b>I finished the plan</b>.
          <b> Find new paths</b> starts a fresh search with your remaining tickets. Changing a search input also
          starts a fresh search. If you rolled something else, click that item in the table and adjust your
          tickets manually.
        </li>
      </ol>

      <h3>Picking up where you left off</h3>
      <p>
        Look for <b>Saved in this browser</b> beside Results. You can close the tab and come back to this site
        in the same browser profile. The tracker remembers one path, its checked steps and the next step.
        <b> Undo</b> still reverses the last click, even if you marked several groups together.
      </p>
      <ul>
        <li>Before you start, choose an alternative with <b>Show on table</b> to save that route.</li>
        <li>
          Opening a link with different inputs shows those inputs. Choose <b>Resume saved plan</b> to return
          to your progress, or <b>Save this plan</b> to keep the new route instead.
        </li>
        <li>
          <b>Clear save</b> removes the browser copy and leaves the current tab open. When you record another
          step, the tracker saves again.
        </li>
      </ul>

      <h3>Which preference should I use?</h3>
      <p>
        All three collect as many selected items as they can. Every copy counts.
        The planner then avoids spending normal tickets on non-target draws away from your base.
        For example, it can use Lucky or Lucky G to switch tracks on a different row instead of
        rolling extra Catseye capsules. The preferences differ in how far they look, and in what
        they give up for another target.
      </p>
      <ul>
        <li>
          <b>Maximize Normal+ draws</b> considers one row on both tracks per usable ticket.
          With 100 normal, 10 Lucky and 10 Lucky G tickets enabled, that includes 120A and 120B.
          The planner favors more draws on your base, then fewer steps. With the same number of steps, it
          prefers fewer track switches, then fewer duplicates, fewer skipped rows and fewer tickets.
          If extra Catseye rolls are needed for another target in that range, it takes them.
          Choosing another base changes which banner gets this preference.
        </li>
        <li>
          <b>Reach farther, keep Normal+ draws</b> also includes targets reachable by skipping rows. It skips
          them with duplicates on Lucky, Lucky G and your base, so nearly all your normal tickets still give
          NP and Rare Tickets. Another target may use up to {DETOUR_LIMIT} normal tickets on non-target draws
          away from your base. If it takes more, the plan leaves that target out. Those are mostly the last
          ones, past where your tickets reach otherwise. After that it ranks routes like the first preference.
        </li>
        <li>
          <b>Fewer total tickets</b> includes every target reachable by skipping rows, even if that
          takes a lot of extra Catseye rolls.
          It favors fewer tickets across all banners, then fewer changes and more base draws. Each banner
          change and each duplicate counts once here.
          An extra target can make this route longer than the Normal+ route.
        </li>
      </ul>
      <p>
        A path ends at its last target. When routes are otherwise equal, the tracker stays on your base
        until the last draw where it can still steer. Wait for the steps to appear before rolling.
        The tracker checks each route. If it reaches the search limit, it tells you whether it proved
        the maximum target count or also proved the fewest steps for the best base draw count.
      </p>

      <h3>When should I change banners?</h3>
      <p>
        Change banners only when you reach the next step. A duplicate can switch tracks automatically
        in the middle of a step. For example, keep rolling all 15 draws of a 15× Normal+ step even if
        the seventh draw takes you from 7A to 8B. Open the roll details to see where each duplicate lands.
      </p>
      <p>
        A jump from 52B to 54A skips row 53. A jump from 55A to 57A skips row 56 and stays on A.
        Both count as one duplicate and one skipped row. The jump from 7A to 8B skips no rows.
      </p>

      <h3>Reading the table</h3>
      <ul>
        <li>
          Track A is on the left, track B on the right, half a roll lower. A normal roll moves you one row down on
          the same track.
        </li>
        <li>
          A <b>dupe</b> line (e.g. “dupe Special Catseye → 13B”) is what that cell gives if your previous item was
          the same, and where you jump. An odd number of re-picks switches tracks. An <b>R</b> on a position (25AR)
          means its rerolled result. The dupe line is only shown when some sequence of rolls can actually get you
          there — including from a different banner, since your last item carries over.
        </li>
        <li>
          The table goes as deep as your tickets can reach (“All my tickets”; each ticket kind takes up to 9,999).
          Pick a smaller number of rows if you only want to look at the start.
        </li>
        <li>Faded cells are beyond what your tickets can reach.</li>
      </ul>

      <h3>Your data</h3>
      <p>
        Your link shares the current seed, tickets and picks. The exact route and checkmarks stay in this
        browser’s local storage and tab history. They don’t sync to other devices. Clearing site data removes
        the saved copy. Private browsing may discard it when you close the private session. If saving is
        unavailable, keep the tab open. The tracker sends no plan data to a server.
      </p>

      <h3>Credits</h3>
      <ul>
        <li>
          <a href="https://bc.godfat.org/help" target="_blank" rel="noreferrer">godfat</a> — the seed-tracking
          format and the reroll rules this follows.
        </li>
        <li>
          <a href={AMPURI} target="_blank" rel="noreferrer">ampuri</a> — the normal-gacha tracker this was checked
          against, and the banner pool data ({DATA_SOURCE}).
        </li>
        <li>
          <a href="https://www.reddit.com/user/JulietCat/" target="_blank" rel="noreferrer">/u/JulietCat</a> — the
          original research on how the seed works and the normal gacha's rarity tables.
        </li>
      </ul>
    </div>
  );
}
