import React, { useLayoutEffect, useRef, useState } from "react";
import { BANNER_BY_ID, TICKETS, TICKET_KEYS, UPGRADES_PER_RARE_TICKET, itemName } from "../engine/banners.js";
import { positionLabel } from "../engine/track.js";
import { baseBannerId, groupSteps, pathRewards, planRuns, ticketText, ticketsLeft } from "../derive.js";
import { PlanStyle } from "./Pickers.jsx";

// "Dark Catseye ×3: 13A · 56B · 105AR" — green = this path gets it, struck =
// this path passes it without taking it.
export function Appearances({ appearances, banners, chances, path, onJump }) {
  if (!appearances.length) {
    return <p className="muted">None of the items you picked can be reached with your tickets on these banners.</p>;
  }
  const got = new Set(path ? path.steps.filter((s) => s.hit).map((s) => `${s.m}.${s.banner}.${+s.rerolled}`) : []);
  const end = path ? path.end.m : -1;
  const groups = new Map();
  for (const a of appearances) {
    if (!groups.has(a.item)) groups.set(a.item, []);
    groups.get(a.item).push(a);
  }
  const ordered = [...groups].sort((a, b) => (chances.get(a[0]) ?? 100) - (chances.get(b[0]) ?? 100));
  return (
    <div className="appearances">
      {ordered.map(([item, list]) => (
        <AppearanceRow key={item} item={item} list={list} banners={banners} got={got} end={end} onJump={onJump} />
      ))}
    </div>
  );
}

// Long lists (deep ticket counts) show the first ones and a "+N more" button.
const SHOW_FIRST = 60;

function AppearanceRow({ item, list, banners, got, end, onJump }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, SHOW_FIRST);
  return (
    <div className="app-row">
      <span className="app-item">{itemName(item)} <span className="muted">×{list.length}</span></span>
      <span className="app-chips">
        {shown.map((a) => {
          const banner = banners[a.j];
          const key = `${a.m}.${banner.id}.${+a.rerolled}`;
          const status = got.has(key) ? "got" : a.m < end ? "missed" : "";
          const label = positionLabel(a.m, a.rerolled);
          return (
            <button
              key={key}
              className={`pos-chip ${status}`}
              onClick={() => onJump(a.m)}
              title={`${label} on ${banner.name}${a.rerolled ? " (only if your previous item was the same — dupe reroll)" : ""}. ` +
                `${status === "got" ? "This path gets it." : status === "missed" ? "This path skips it." : ""}`}
            >
              {label}
              {banners.length > 1 && <span className="chip-banner">{banner.name}</span>}
            </button>
          );
        })}
        {list.length > SHOW_FIRST && (
          <button className="small link" onClick={() => setAll((v) => !v)}>
            {all ? "show fewer" : `+${list.length - SHOW_FIRST} more`}
          </button>
        )}
      </span>
    </div>
  );
}

function TicketUse({ st, path, base }) {
  const counts = new Map();
  for (const { banner } of path.steps) counts.set(banner, (counts.get(banner) ?? 0) + 1);
  const selected = st.banners.map((id) => BANNER_BY_ID[id]);
  return (
    <table className="ticket-use" aria-label="Ticket use for the top plan">
      <thead><tr><th scope="col">Tickets</th><th scope="col">Draws by banner</th><th scope="col">Left</th></tr></thead>
      <tbody>
        {TICKET_KEYS.map((kind) => {
          const group = selected.filter((b) => b.ticket === kind);
          if (!group.length || !st.tickets[kind]) return null;
          return (
            <tr key={kind}>
              <th scope="row">{TICKETS[kind].short}</th>
              <td>
                {group.map((b) => (
                  <span key={b.id} className={b === base ? "base-count" : ""}>{counts.get(b.id) ?? 0} {b.name}</span>
                ))}
              </td>
              <td>{st.tickets[kind] - path.tickets[kind]}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Comparison({ st, update, reference, path, capped }) {
  const base = BANNER_BY_ID[baseBannerId(st)];
  if (!base) return null;
  const { normal } = pathRewards(path.steps);
  const switches = path.ease.runs - 1;
  const saved = reference ? reference.switches - switches : 0;
  const allNormal = path.tickets.normal === st.tickets.normal;
  const mixed = path.tickets.normal > 0 && path.tickets.lucky + path.tickets.luckyG > 0;
  return (
    <div className="comparison">
      <div className="compare-controls">
        <PlanStyle st={st} update={update} label="Compare plans" />
        {!reference && mixed && st.save === "lucky" && allNormal && (
          <span className="small order-hint">
            {st.tickets.normal === 1 ? "Your one normal ticket is used." : `All ${st.tickets.normal} normal tickets are used.`} Spending one earlier leaves one fewer for later.
            When {base.name} totals tie, fewer switches win.
          </span>
        )}
        {reference && (
          <span>
            <strong>{saved ? `${saved} fewer switch${saved === 1 ? "" : "es"}` : "Same switch count"}</strong>
            <span className="small"> · Same item count and total tickets</span>
          </span>
        )}
      </div>
      {!reference ? <TicketUse st={st} path={path} base={base} /> : (
        <table aria-label={`Top plan compared with prioritizing ${base.name}`}>
          <thead>
            <tr>
              <th scope="col">Plan</th><th scope="col">Switches</th><th scope="col">{base.name} draws</th>
              {!!base.npPerCat && <><th scope="col">NP</th><th scope="col">Rare Tickets</th></>}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{capped ? "Base first" : "Max draws"}</th>
              <td>{reference.switches}</td><td>{reference.draws}</td>
              {!!base.npPerCat && <><td>{reference.np}</td><td>{reference.rareTickets}</td></>}
            </tr>
            <tr>
              <th scope="row">Top plan</th>
              <td>{switches}</td><td>{path.tickets.normal - path.ease.offBase}</td>
              {!!base.npPerCat && <><td>{normal.np}</td><td>{normal.rareTickets}</td></>}
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}

export function PathList({ search, remaining, st, update, banners, planOptions, pathIndex, setPathIndex, onFollow, ampuriUrl }) {
  const [expandedKey, setExpandedKey] = useState(null);
  const { status, error } = search;
  const result = remaining ? { paths: [remaining] } : search.result;
  if (!remaining && status === "error") return <p className="error">Search failed: {error}</p>;
  if (!result) return <p className="muted">Searching…</p>;
  const { paths, exact, stats, comparison } = result;
  const pending = !remaining && status === "searching";
  if (!paths.length) {
    if (pending) return <p className="muted">Searching…</p>;
    return <p className="muted">{exact
      ? "No path found for your items with these tickets."
      : "Search limit reached before finding a plan. Try fewer banners or a smaller ticket budget."}</p>;
  }
  let note;
  if (pending) note = "Preview only. Still searching for better paths…";
  else if (exact) note = `Top plan proven optimal in ${stats.ms} ms.`;
  else if (stats?.phase === "switches") note = "Item count and ticket cost proven optimal. A plan with fewer switches may exist.";
  else if (!remaining) note = `Best plan found in ${(stats.ms / 1000).toFixed(1)} s. The search hit its limit, so a better plan may exist.`;
  const compare = !remaining && !pending && planOptions.tickets.normal > 0 && banners.filter((b) => b.ticket === "normal").length > 1;
  const expanded = expandedKey === search.key;
  return (
    <div className="paths">
      {compare && <Comparison st={st} update={update} reference={comparison} path={paths[0]} capped={stats.phase === "capped"} />}
      {note && <p className={`muted small ${pending ? "pulse" : ""}`}>{note}</p>}
      {(expanded ? paths : paths.slice(0, 1)).map((p, i) => (
        <PathCard
          key={i}
          path={p}
          rank={i + 1}
          selected={!!remaining || i === pathIndex}
          onSelect={() => setPathIndex(i)}
          onFollow={(through) => onFollow(p, through)}
          canFollow={p.verified && !pending}
          continuing={!!remaining}
          carried={remaining ? st.progress.carry : 0}
          planOptions={planOptions}
          ampuriUrl={ampuriUrl}
          banners={banners}
        />
      ))}
      {!pending && paths.length > 1 && (
        <button
          className="more-paths"
          aria-expanded={expanded}
          onClick={() => {
            if (expanded) setPathIndex(0);
            setExpandedKey(expanded ? null : search.key);
          }}
        >
          {expanded ? "Show only the top plan" : `Show ${plural(paths.length - 1, "alternative path")}`}
        </button>
      )}
    </div>
  );
}

// The short plan at the top of a path: how many draws on each banner, in
// order — "10× Normal+ → 1× Lucky Ticket → 9× Normal+ → 1× Catseye 🎯". Ticking
// "Tickets left after each step" adds, under each run, how many tickets of its
// kind you'll have left after it.
const SHOW_RUNS = 12;

export function Plan({ path, completed, tickets, onFollow, canFollow, showLeft, setShowLeft }) {
  const next = completed.length;
  const done = completed.at(-1)?.through ?? 0;
  const runs = completed.concat(path ? planRuns(path.steps) : []);
  const [all, setAll] = useState(false);
  const [scrollable, setScrollable] = useState(false);
  const shown = all ? runs : runs.slice(0, next + SHOW_RUNS);
  const range = (r) => (r.count > 1 ? `${r.from.pos}–${r.to.pos}` : r.from.pos);
  const left = showLeft ? ticketsLeft(runs, tickets, next) : null;
  const listRef = useRef(null);
  const currentRef = useRef(null);

  // Keep the next step near the middle of a long list. Only scroll this
  // list, so the seed, progress and Undo controls stay in view.
  const locateStep = () => {
    const list = listRef.current;
    const step = currentRef.current;
    if (list && step) list.scrollTop = step.offsetTop - (list.clientHeight - step.offsetHeight) / 2;
  };
  useLayoutEffect(() => {
    if (!next) return;
    const list = listRef.current;
    const align = () => {
      locateStep();
      setScrollable(list.scrollHeight > list.clientHeight);
    };
    align();
    window.addEventListener("resize", align);
    return () => window.removeEventListener("resize", align);
  }, [next, showLeft]);

  // Expanding the future steps should leave the reader where they were.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (next) setScrollable(list.scrollHeight > list.clientHeight);
  }, [all, next]);

  return (
    <div className={`plan${next ? " tracking" : ""}`}>
      <div className="plan-head">
        <span className="plan-label">
          {!path ? "Completed steps" : next ? `Step ${next + 1} of ${runs.length}` : "Roll in order"}
          <span className="plan-hint">
            {!next ? " · Click the last step you finished. Earlier steps count too."
              : path ? " · Checked steps show original positions. Upcoming steps use the updated track."
              : " · Positions on the original track"}
          </span>
        </span>
        {next > 0 && path && scrollable && (
          <button type="button" className="small link" onClick={(event) => {
            event.stopPropagation();
            locateStep();
            currentRef.current?.focus({ preventScroll: true });
          }}>Jump to next step</button>
        )}
        <label className="plan-toggle" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={showLeft} onChange={(e) => setShowLeft(e.target.checked)} />
          Tickets left after each step
        </label>
      </div>
      <div className="plan-runs" ref={listRef} role="group" aria-label="Plan steps">
        {shown.map((r, i) => {
          const checked = i < next;
          const current = i === next;
          const name = BANNER_BY_ID[r.banner].name;
          const total = checked ? r.through : done + r.through;
          const balance = left && `${left[i][r.ticket]} ${TICKETS[r.ticket].short} left`;
          const label = `${checked ? "Completed" : "Mark through"} step ${i + 1}, ${r.count}× ${name}, ${plural(total, "draw")} total`;
          return (
            <React.Fragment key={i}>
              {i > 0 && <span className="plan-arrow" aria-hidden="true">→</span>}
              <button
                type="button"
                ref={current || (!path && i === next - 1) ? currentRef : null}
                className={`run t-${r.ticket} banner-${r.banner}${checked ? " done-run" : current ? " next-run" : ""}`}
                disabled={checked || !canFollow}
                aria-current={current ? "step" : undefined}
                aria-label={balance ? `${label}, ${balance}` : label}
                title={checked
                  ? `${range(r)} on the original track · Completed. Last item was ${itemName(r.to.item)}.`
                  : `${range(r)} · Record ${plural(r.through, done ? "additional draw" : "draw")} through step ${i + 1}. Last item will be ${itemName(r.to.item)}.`}
                onClick={(event) => {
                  event.stopPropagation();
                  if (!checked && event.detail <= 1) onFollow(r.through);
                }}
              >
                <span className="run-index">{checked ? `✓ ${i + 1}` : current ? `Next · ${i + 1}` : i + 1}</span>
                <span className="run-banner"><b>{r.count}×</b> {name}</span>
                {r.hits.length > 0 && (
                  <span className="run-hits">
                    🎯 {r.hits.length <= 2
                      ? r.hits.map((h) => `${itemName(h.item)} (${h.pos})`).join(", ")
                      : `${r.hits.length} items`}
                  </span>
                )}
                {balance && <span className="run-left">{balance}</span>}
              </button>
            </React.Fragment>
          );
        })}
        {runs.length > next + SHOW_RUNS && (
          <button
            type="button"
            className="small link"
            aria-expanded={all}
            onClick={(e) => {
              e.stopPropagation();
              if (all && next) locateStep();
              setAll((v) => !v);
            }}
          >
            {all ? "show fewer" : `+${runs.length - next - SHOW_RUNS} more`}
          </button>
        )}
      </div>
    </div>
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// What the path's draws give on top of your items, for each selected banner
// that gives something: "Normal+: +228 NP · 24 Rare Tickets", "Lucky Ticket: +37 NP".
function Rewards({ steps, banners, carried }) {
  const { normal, lucky } = pathRewards(steps, carried);
  const normalBanner = banners.find((b) => b.ticket === "normal" && b.npPerCat); // Normal or Normal+, never both
  const luckyBanner = banners.find((b) => b.ticket === "lucky" && b.npPerCat);
  const left = (normal.upgrades + carried) % UPGRADES_PER_RARE_TICKET;
  return (
    <>
      {normalBanner && (
        <span
          className="rewards"
          title={
            `From the ${normalBanner.name} draws: ${plural(normal.cats, "cat")} (${normalBanner.npPerCat} NP each) and ` +
            `${plural(normal.upgrades, "base upgrade")}${carried ? ` plus ${carried} carried over` : ""} (every ${UPGRADES_PER_RARE_TICKET} give a Rare Ticket` +
            `${left ? `; the last ${left} ${left === 1 ? "counts" : "count"} toward the next one` : ""}).`
          }
        >
          {normalBanner.name}: +{normal.np} NP · {plural(normal.rareTickets, "Rare Ticket")}
        </span>
      )}
      {luckyBanner && (
        <span className="rewards" title={`From the ${luckyBanner.name} draws: ${plural(lucky.cats, "Li'l cat")}, ${luckyBanner.npPerCat} NP each.`}>
          {luckyBanner.name}: +{lucky.np} NP
        </span>
      )}
    </>
  );
}

function PathCard({
  path, rank, selected, onSelect, onFollow, canFollow, continuing, carried,
  planOptions, ampuriUrl, banners,
}) {
  const hits = path.steps.filter((s) => s.hit);
  // Steps render only when opened, and long hit lists start collapsed: long
  // paths × 10 cards is a lot of DOM.
  const [open, setOpen] = useState(false);
  const [allHits, setAllHits] = useState(false);
  const shownHits = allHits ? hits : hits.slice(0, SHOW_FIRST);
  return (
    <div className={`path ${selected ? "selected" : ""}`} onClick={onSelect}>
      <div className="path-head">
        <span className="rank">{continuing ? "Still to roll" : `#${rank}`}</span>
        <span className="got">🎯 {path.appearances} appearance{path.appearances === 1 ? "" : "s"}</span>
        <span className="cost">{ticketText(path.tickets)}</span>
        <span className="switch-count">
          {continuing ? `${plural(path.ease.runs, "step")} left` : `${path.ease.runs - 1} switch${path.ease.runs === 2 ? "" : "es"}`}
        </span>
        <Rewards steps={path.steps} banners={banners} carried={carried} />
        {!path.verified && <span className="unverified">⚠ failed its re-check — don't follow</span>}
        <span className="spacer" />
        {!continuing && (selected ? <span className="on-table">shown on the table ↓</span> : <button className="small" onClick={onSelect}>Show on table</button>)}
        <button
          className="primary small"
          disabled={!canFollow}
          onClick={(e) => {
            e.stopPropagation();
            onFollow();
          }}
        >
          {continuing ? "I finished the plan" : "I followed this path"}
        </button>
      </div>
      <Plan {...planOptions} path={path} onFollow={onFollow} canFollow={canFollow} />
      <div className="path-hits">
        {shownHits.map((s) => (
          <span key={`${s.m}.${s.banner}`} className="hit">
            <b>{s.pos}</b> {itemName(s.item)} <span className="muted small">({BANNER_BY_ID[s.banner].name})</span>
          </span>
        ))}
        {hits.length > SHOW_FIRST && (
          <button
            className="small link"
            onClick={(e) => {
              e.stopPropagation();
              setAllHits((v) => !v);
            }}
          >
            {allHits ? "show fewer" : `+${hits.length - SHOW_FIRST} more`}
          </button>
        )}
      </div>
      <details onClick={(e) => e.stopPropagation()} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          {path.steps.length} roll{path.steps.length === 1 ? "" : "s"}, then your next roll is at {path.end.pos}
          {" · "}
          <a href={ampuriUrl(path)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
            check on ampuri's tracker ↗
          </a>
        </summary>
        {open && <ol className="steps">
          {groupSteps(path.steps).map((g) => (
            <li key={g.from.m + "." + g.from.banner} className={g.from.hit ? "hit" : ""}>
              <b>{g.count > 1 ? `${g.from.pos}–${g.to.pos}` : g.from.pos}</b> · {BANNER_BY_ID[g.banner].name}
              {g.count > 1 ? ` ×${g.count}` : ` → ${itemName(g.from.item)}`}
              {g.from.rerolled && <span className="muted small"> (dupe reroll, jumps to {positionLabel(g.from.next)})</span>}
              {g.from.hit && " 🎯"}
            </li>
          ))}
        </ol>}
      </details>
    </div>
  );
}
