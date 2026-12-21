import React from "react";
import { DATA_SOURCE } from "../engine/banners.js";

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
          <b>Last item you rolled</b> matters: if your next roll would give the same item again (on most common
          tiers), the game rerolls it and you switch track. Pick "none / not sure" if you don't know — only the
          very first roll can differ.
        </li>
      </ul>

      <h3>Using the tracker</h3>
      <ol>
        <li>Enter your <b>seed</b>, <b>last item</b> and how many <b>tickets</b> of each kind you have.</li>
        <li>
          Choose the <b>banners</b> available in-game. If several take normal tickets, choose a <b>base banner</b>
          and a <b>plan style</b>. For Normal+ rewards with fewer switches, start with <b>Balanced</b>.
          If you also have lucky tickets, <b>Save first</b> lets you prioritize saving lucky or normal tickets.
        </li>
        <li><b>Items:</b> tick what you want (e.g. Dark Catseye, Uber Rare Catseye, Catamin C).</li>
        <li>
          In <b>Results</b>, compare banner switches, draws and rewards. The top plan shows how many times to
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

      <h3>Which plan style should I use?</h3>
      <p>
        The reference plan uses as many draws on your base banner as possible after ranking items and ticket cost.
        A switch is one change of banner. A plan with just one banner has zero switches.
      </p>
      <ul>
        <li>
          <b>Balanced</b> minimizes switches while keeping at least 95% of the reference plan’s base draws.
          For Normal and Normal+, it also keeps at least 95% each of the NP and whole Rare Tickets from that
          banner. For example, 44 Rare Tickets means keeping at least 42. A plan with more NP cannot compensate
          for fewer Rare Tickets.
        </li>
        <li><b>Keep 90%</b> and <b>Keep 75%</b> allow larger reductions for a simpler plan.</li>
        <li>
          <b>Maximize draws</b> gets the most base draws across the entire plan, then minimizes switches.
          The breakdown shows how many tickets go to each banner and how many you keep.
        </li>
        <li>
          <b>Fewest switches</b> removes the reward minimum and prefers more base draws when switches tie.
          Selecting <b>Any</b> as the base removes that preference too.
        </li>
      </ul>
      <p>
        The comparison is for the top plan. Changing styles keeps the same priorities for item count and ticket
        cost. The specific items or positions can differ. The Rare Ticket estimate starts at zero upgrades
        and carries partial groups of five between steps of the same plan.
      </p>

      <h3>How paths are ranked</h3>
      <p>
        <b>Save first</b> applies to the whole plan. A Lucky run can come early even when you’re saving Lucky
        tickets. If the plan uses all your normal tickets, moving six Normal+ draws earlier means finding
        six normal tickets elsewhere in the plan. Keeping those Lucky draws together can save two switches.
      </p>
      <ul>
        <li><b>Most appearances wins</b> — every copy counts (three Dark Catseyes = 3).</li>
        <li>
          Ties go to the path that spends <b>fewer of the tickets you save first</b> (lucky + lucky G combined by
          default, or normal tickets), then fewer of the other kind.
        </li>
        <li>
          Your plan style decides between ties. With a percentage selected, the tracker looks for the fewest
          switches within those limits, then prefers more draws on your base banner.
        </li>
        <li>A path spends tickets only up to the last wanted item it collects.</li>
        <li>
          A long search may reach its limit. The result tells you whether the top plan is proven optimal.
          When the tracker cannot prove the minimum, it tries merging short runs while protecting the selected
          share of rewards on the best reference plan it found. Every plan is checked by replaying the rolls.
        </li>
      </ul>

      <h3>Reading the table</h3>
      <ul>
        <li>
          Track A is on the left, track B on the right, half a roll lower. A normal roll moves you one row down on
          the same track.
        </li>
        <li>
          A <b>dupe</b> line (e.g. “dupe Special Catseye → 13B”) is what that cell gives if your previous item was
          the same, and where you jump. An odd number of rerolls switches track; an <b>R</b> on a position (25AR)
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
