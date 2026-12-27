import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ITEMS, baseRowLimit, itemName } from "./engine/banners.js";
import { positionLabel } from "./engine/track.js";
import { completedRuns, followThrough, remainingPlan } from "./engine/plan.js";
import { buildHash } from "./urlstate.js";
import {
  PLAN_KEY, initialState, readSave, recordClick, samePlan, selectedProgress, shouldSaveSelection,
  undoClick, writeSave,
} from "./savedPlan.js";
import { baseBannerId, deriveTracker, findAppearances, itemChances, ticketText } from "./derive.js";
import { downloadPlan, exportPlan } from "./exportPlan.js";
import { useSearch } from "./useSearch.js";
import Controls from "./components/Controls.jsx";
import { BannerPicker, ItemPicker } from "./components/Pickers.jsx";
import { Appearances, PathList, Plan } from "./components/Results.jsx";
import TrackTable from "./components/TrackTable.jsx";
import Instructions from "./components/Instructions.jsx";
import capsule from "./icons/capsule.png";

const TABS = [
  { id: "tracker", label: "Tracker" },
  { id: "help", label: "How it works" },
];
const AMPURI = "https://ampuri.github.io/bc-normal-seed-tracking/";

export default function App() {
  const [saved, setSaved] = useState(() => readSave(window));
  const [st, setSt] = useState(() => initialState(window.location.hash, window.history.state, saved.plan));
  const persist = useCallback((plan) => setSaved(writeSave(window, plan)), []);
  const pushNext = useRef(false);
  const saveNext = useRef(false);
  const [notice, setNotice] = useState(null);
  const [showDisclaimer, setShowDisclaimer] = useState(true);

  // Commit before paint, including the last click before the tab is closed.
  // A passive tab must never overwrite a newer save just by being opened.
  useLayoutEffect(() => {
    const hash = buildHash(st);
    const entry = {
      hash, progress: st.progress, showLeft: st.showLeft, canBack: st.canBack,
      search: !st.progress, cleared: saved.cleared,
    };
    if (pushNext.current) window.history.pushState(entry, "", hash);
    else window.history.replaceState(entry, "", hash);
    if (saveNext.current && st.progress) persist(st);
    pushNext.current = false;
    saveNext.current = false;
  }, [st, saved.cleared, persist]);

  useEffect(() => {
    const reload = () => {
      setNotice(null);
      const restored = initialState(window.location.hash, window.history.state);
      if (restored.progress && samePlan(st, saved.plan)) saveNext.current = true;
      if (!restored.progress && saved.own) setSaved((prev) => ({ ...prev, own: false }));
      setSt(restored);
    };
    const changed = (event) => {
      if (event.key === PLAN_KEY || event.key === null) {
        setSaved(event.newValue === null ? { cleared: true } : readSave(window));
      }
    };
    window.addEventListener("storage", changed);
    window.addEventListener("popstate", reload);
    window.addEventListener("hashchange", reload);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("popstate", reload);
      window.removeEventListener("hashchange", reload);
    };
  }, [st, saved]);

  const update = useCallback((patch, { push = false, save = false } = {}) => {
    if (push) pushNext.current = true;
    if (save) saveNext.current = true;
    setNotice(null);
    setSt((s) => {
      const changes = typeof patch === "function" ? patch(s) : patch;
      // Changing an input calls for a new plan. Viewing help or resizing
      // the table should leave a roll session alone.
      const displayOnly = Object.keys(changes).every((key) => ["tab", "depth", "showLeft"].includes(key));
      return displayOnly ? { ...s, ...changes } : { ...s, progress: null, canBack: false, ...changes };
    });
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-row">
          <h1><img src={capsule} alt="" /> Battle Cats Normal Gacha Explorer</h1>
          <nav className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={st.tab === t.id ? "tab active" : "tab"} onClick={() => update({ tab: t.id })}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
        <Controls st={st} update={update} />
        {showDisclaimer && (
          <div className="disclaimer" onClick={() => setShowDisclaimer(false)}>
            ⚠️ <b>Experimental.</b> Check a path on <a href={AMPURI} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>ampuri's tracker</a> before spending tickets. <i>(click to hide)</i>
          </div>
        )}
      </header>

      {notice && (
        <div className="notice-bar" onClick={() => setNotice(null)}>
          ✅ {notice} <i className="small">(click to dismiss)</i>
        </div>
      )}

      <main className="content">
        {st.tab === "help" ? <Instructions /> :
          <Tracker st={st} update={update} setNotice={setNotice} saved={saved} persist={persist} />}
      </main>
    </div>
  );
}

// The latest `value`, but only once it has stopped changing for `ms`.
function useDebounced(value, ms) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

function ClearSave({ persist }) {
  return (
    <button className="small link" onClick={() => {
      if (window.confirm("Clear the saved plan from this browser? The current tab stays open. Recording another step will save again.")) {
        persist(null);
      }
    }}>Clear save</button>
  );
}

function SavedPlanNotice({ saved, current, persist, update }) {
  const { plan, error } = saved;
  if (!error && (!plan || current)) return null;
  return (
    <div className="save-notice" role="status">
      {error === "unavailable" && <span className="warn">Couldn’t save in this browser. Keep this tab open to keep your progress.</span>}
      {error === "invalid" && <span className="warn">Couldn’t verify the saved plan. No rolls were applied.</span>}
      {plan && !current && (
        <>
          <span>Saved plan · Seed {plan.seed} · {plan.progress.done} of {plan.progress.done + plan.progress.remaining.length} draws done</span>
          <button onClick={() => update({ ...plan, canBack: false }, { push: true })}>Resume saved plan</button>
        </>
      )}
      {(plan || error === "invalid") && <ClearSave persist={persist} />}
    </div>
  );
}

function Tracker({ st, update, setNotice, saved, persist }) {
  // Typing a seed or ticket count rebuilds the whole track (36,000 rows at
  // 9,999 of every ticket), so wait until the typing pauses.
  const typedSeed = useDebounced(st.seed, 150);
  const typedTickets = useDebounced(st.tickets, 150);
  const seed = st.progress ? st.seed : typedSeed;
  const tickets = st.progress ? st.tickets : typedTickets;
  const ready = seed === st.seed && tickets === st.tickets;
  // Only what deriveTracker reads (not items/tab), so picking items doesn't rebuild the track.
  const derived = useMemo(
    () => (seed ? deriveTracker({ ...st, seed, tickets }) : null),
    [seed, st.lastItem, st.banners, tickets, st.depth]
  );
  const targets = useMemo(() => new Set(st.items), [st.items]);
  const appearances = useMemo(() => (derived ? findAppearances(derived, targets) : []), [derived, targets]);
  const chances = useMemo(() => (derived ? itemChances(derived.banners) : new Map()), [derived]);

  const base = baseBannerId(st);
  const remaining = useMemo(
    () => (derived && ready ? remainingPlan(st, derived.track, base) : null),
    [st, derived, ready, base]
  );
  const completed = useMemo(() => completedRuns(st), [st]);
  const rowLimit = derived && !remaining
    ? baseRowLimit(derived.banners.filter((_, j) => derived.usable[j]), derived.T, st.priority)
    : null;
  const inRange = useMemo(() => rowLimit === null ? appearances : appearances.filter((a) => a.m < 2 * rowLimit),
    [appearances, rowLimit]);
  const searchInput = useMemo(() => {
    if (remaining || !ready || !derived || !targets.size) return null;
    const bannerIds = derived.banners.filter((_, j) => derived.usable[j]).map((b) => b.id);
    if (!bannerIds.length) return null;
    return {
      seed: Number(seed), lastItem: st.lastItem, bannerIds, tickets, targets: st.items,
      baseBannerId: base, priority: st.priority,
    };
  }, [remaining, ready, derived, targets, seed, st.lastItem, tickets, st.items, base, st.priority]);
  const search = useSearch(searchInput);
  const [pathIndex, setPathIndex] = useState(0);
  useEffect(() => setPathIndex(0), [search.key]);
  const path = remaining ?? search.result?.paths[pathIndex] ?? null;
  const candidate = useMemo(() => {
    if (st.progress) return st;
    if (search.status !== "done" || !path?.verified) return null;
    return { ...st, progress: selectedProgress(st, path) };
  }, [st, path, search.status]);
  const current = samePlan(candidate, saved.plan);
  const planOptions = {
    tickets, showLeft: !!st.showLeft,
    setShowLeft: (showLeft) => update({ showLeft }, { save: current }),
  };
  useLayoutEffect(() => {
    if (candidate && shouldSaveSelection(st, saved, current)) persist(candidate);
  }, [candidate, saved, current, st, persist]);

  const undo = () => {
    if (st.canBack) return window.history.back();
    const previous = undoClick(st);
    if (previous) update(previous, { save: current });
  };
  const progressRef = useRef(null);
  useEffect(() => {
    if (!st.progress) return;
    progressRef.current?.scrollIntoView({ block: "start" });
    progressRef.current?.focus({ preventScroll: true });
  }, [st.progress]);

  // Stable callbacks (memoized table rows) that read the latest track.
  const latest = useRef(derived);
  latest.current = ready ? derived : null;

  const rollTo = useCallback((m, j, rerolled) => {
    if (!latest.current) return;
    const { track } = latest.current;
    const cell = track.cells[m][j];
    const next = m + 2 + (rerolled ? cell.reroll.extra : 0);
    const item = rerolled ? cell.reroll.item : cell.item;
    update({ seed: String(track.seeds[next]), lastItem: item }, { push: true });
    setNotice(
      `Moved past ${positionLabel(m, rerolled)} (${itemName(item)}): your seed is now ${track.seeds[next]}. ` +
        "Tickets weren't changed — adjust them if you spent any. Back undoes this."
    );
  }, [update, setNotice]);

  const followPath = (p, through) => {
    if (!ready || !p.verified || (!remaining && search.status !== "done")) return;
    const whole = through === undefined;
    if (whole && !window.confirm(
      `Only continue after rolling all ${p.steps.length} remaining draws in-game.\n\n` +
      `The tracker will subtract ${ticketText(p.tickets)} and set your last item to ${itemName(p.end.lastItem)}.\n` +
      `Your new seed will be ${p.end.seed}.`
    )) return;
    const active = remaining ? st : { ...st, progress: null };
    const checkpoint = followThrough(active, derived.track, p, through ?? p.steps.length);
    if (!checkpoint) return;
    if (saved.plan && !current && !window.confirm(
      "A different plan is saved in this browser. Record these draws and replace the saved plan?"
    )) return;
    if (!st.progress) {
      // Back from the first click restores this exact path, including an
      // alternative followed directly without first selecting its card.
      window.history.replaceState({
        hash: buildHash(st), progress: selectedProgress(st, p), showLeft: st.showLeft,
      }, "", buildHash(st));
    }
    checkpoint.progress = recordClick(active.progress, checkpoint.progress);
    update({ ...checkpoint, canBack: true }, { push: true, save: true });
  };

  // The file for the Android auto-clicker. Doesn't record any draw here.
  const exportPath = (p) => {
    if (!ready) return;
    const { origin, pathname } = window.location;
    const plan = exportPlan(st, p, origin + pathname);
    if (plan) downloadPlan(window, plan);
  };

  const setDepth = (depth) => update({ depth }, { save: current });
  const tableRef = useRef(null);
  const jumpTo = (m) => {
    // Appearances are always within your tickets' reach, which "auto" covers.
    if (derived && (m >> 1) + 1 > derived.rows) setDepth("auto");
    setTimeout(() => tableRef.current?.scrollToState(m), 50);
  };

  const ampuriUrl = (p) => {
    const q = new URLSearchParams({
      seed: st.seed,
      banners: derived.banners.map((b) => b.id).join(","),
      rolls: String([100, 200, 500, 999].find((r) => r >= (p.end.m >> 1) + 2) ?? 999),
    });
    if (st.lastItem) q.set("lastCat", ITEMS[st.lastItem].name);
    return `${AMPURI}?${q}`;
  };

  return (
    <>
      <SavedPlanNotice saved={saved} current={current} persist={persist} update={update} />
      {!st.seed && (
        <p className="notice">
          Enter your <b>normal-gacha seed</b> above to start. Don't know it? Use{" "}
          <a href={`${AMPURI}#/finder`} target="_blank" rel="noreferrer">ampuri's seed finder</a>.
        </p>
      )}
      <BannerPicker st={st} update={update} rowLimit={rowLimit} />
      {derived && <ItemPicker st={st} update={update} banners={derived.banners} />}
      {derived && st.items.length > 0 && derived.banners.length > 0 && (
        <section className="panel">
          <div className="results-heading" ref={progressRef} tabIndex={-1}>
            <h3><span className="step">3</span> Results</h3>
            {current && !saved.error ? (
              <div className="save-status">
                <span>✓ Saved in this browser</span>
                <ClearSave persist={persist} />
              </div>
            ) : candidate && (
              <div className="save-status">
                {saved.error === "unavailable" && <span className="warn">Changes aren’t saved</span>}
                <button className="small" onClick={() => {
                  if (!saved.plan || current || window.confirm("Replace the plan saved in this browser with this path?")) persist(candidate);
                }}>
                  {saved.error === "unavailable" ? "Retry save" : "Save this plan"}
                </button>
              </div>
            )}
          </div>
          {st.progress && (
            <div className="progress-banner" role="status">
              <div>
                <strong>
                  {remaining
                    ? (st.progress.done
                      ? `${st.progress.done} of ${st.progress.done + remaining.steps.length} draws done`
                      : `Ready to roll · ${remaining.steps.length} draw${remaining.steps.length === 1 ? "" : "s"}`)
                    : st.progress.remaining.length ? "Couldn’t restore the plan. Searching again." : `Plan complete · ${st.progress.done} draws`}
                </strong>
                <div className="small">{st.lastItem && `Last roll · ${itemName(st.lastItem)} · `}Seed {st.seed}</div>
              </div>
              {remaining && (
                <progress aria-label="Draws completed" value={st.progress.done} max={st.progress.done + remaining.steps.length} />
              )}
              <div className="progress-actions">
                {(st.canBack || !!st.progress.undo?.length) && <button onClick={undo}>Undo</button>}
                {remaining && <button onClick={() => update({ progress: null }, { push: true })}>Find new paths</button>}
              </div>
            </div>
          )}
          {!remaining && completed.length > 0 && <Plan {...planOptions} completed={completed} />}
          {derived.T === 0 ? (
            <p className="muted">{st.progress ? "You’ve used all tickets for the selected banners." : "Enter how many tickets you have for these banners."}</p>
          ) : (
            <>
              {!remaining && (
                <>
                  <h4>
                    Where your items are{" "}
                    <span className="muted small">
                      {rowLimit ? `· through row ${rowLimit} on A and B` : `· up to ${derived.T} ticket${derived.T === 1 ? "" : "s"}, including skips`}
                    </span>
                  </h4>
                  <Appearances appearances={inRange} banners={derived.banners} chances={chances} path={path} onJump={jumpTo} />
                  {inRange.length < appearances.length && (
                    <p className="small muted">
                      Some targets are past row {rowLimit}. Choose <b>Reach farther</b> or <b>Fewer total tickets</b> to include positions reached by skipping rows.
                    </p>
                  )}
                  <h4>Best paths</h4>
                </>
              )}
              <PathList
                search={search}
                remaining={remaining}
                st={st}
                banners={derived.banners}
                planOptions={{ ...planOptions, completed: remaining ? completed : [] }}
                pathIndex={pathIndex}
                setPathIndex={setPathIndex}
                onFollow={followPath}
                onExport={exportPath}
                ampuriUrl={ampuriUrl}
              />
              {remaining && (
                <details className="remaining-appearances">
                  <summary>Where your items are on the updated track</summary>
                  <Appearances appearances={appearances} banners={derived.banners} chances={chances} path={path} onJump={jumpTo} />
                </details>
              )}
            </>
          )}
        </section>
      )}
      {derived && derived.banners.length > 0 && (
        <TrackTable ref={tableRef} derived={derived} targets={targets} path={path} onRollTo={rollTo} depth={st.depth} setDepth={setDepth} />
      )}
    </>
  );
}
