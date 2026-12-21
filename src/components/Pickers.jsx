import React from "react";
import { BANNERS, BANNER_BY_ID, TICKETS, bannerItems, itemName } from "../engine/banners.js";
import { baseBannerId, formatChance } from "../derive.js";
import { KEEP_LEVELS, toggleBanner } from "../urlstate.js";

export function TicketBadge({ kind }) {
  return <span className={`ticket-badge t-${kind}`}>{TICKETS[kind].short}</span>;
}

export function PlanStyle({ st, update, label = "Plan style" }) {
  const base = BANNER_BY_ID[baseBannerId(st)];
  if (!base) return null;
  const labels = {
    100: `Maximize ${base.name} draws`,
    95: "Balanced · keep 95%",
    90: "Keep 90%",
    75: "Keep 75%",
    0: "Fewest switches",
  };
  return (
    <label className="plan-style">
      {label}
      <select value={st.keep} onChange={(e) => update({ keep: Number(e.target.value) })}>
        {KEEP_LEVELS.map((level) => <option key={level} value={level}>{labels[level]}</option>)}
      </select>
    </label>
  );
}

function styleHint(st, base) {
  if (!base) {
    const normal = st.banners.includes("np") ? "Normal+" : st.banners.includes("n") ? "Normal" : "";
    return "Minimize switches without favoring a banner." +
      (normal ? ` To protect NP and Rare Tickets, choose ${normal} and Balanced.` : "");
  }
  if (st.keep === 100) return `Maximize total ${base.name} draws across the whole plan. If totals tie, use fewer switches.`;
  if (st.keep === 0) return `Minimize switches first. If two plans switch equally often, prefer more ${base.name} draws.` +
    (base.npPerCat ? " NP and Rare Tickets can drop. Balanced protects both." : "");
  const rewards = base.npPerCat ? "draws, NP and Rare Tickets" : "draws";
  return `Minimize switches while keeping at least ${st.keep}% of ${base.name} ${rewards} compared with maximizing ${base.name} draws.`;
}

export function BannerPicker({ st, update }) {
  const toggle = (id) => update((s) => ({ banners: toggleBanner(s.banners, id) }));
  const base = BANNER_BY_ID[baseBannerId(st)];
  const normalBanners = BANNERS.filter((b) => b.ticket === "normal" && st.banners.includes(b.id));
  const luckyBanners = BANNERS.filter((b) => b.ticket !== "normal" && st.banners.includes(b.id));
  return (
    <section className="panel">
      <h3><span className="step">1</span> Banners you can roll</h3>
      <div className="chips">
        {BANNERS.map((b) => {
          const on = st.banners.includes(b.id);
          return (
            <label key={b.id} className={`chip ${on ? "on" : ""}`}>
              <input type="checkbox" checked={on} onChange={() => toggle(b.id)} />
              {b.name} <TicketBadge kind={b.ticket} />
              {on && !st.tickets[b.ticket] && <span className="warn small"> — 0 {TICKETS[b.ticket].short} tickets</span>}
            </label>
          );
        })}
      </div>
      <p className="muted small">Choose Normal or Normal+. Selecting one clears the other.</p>
      {normalBanners.length > 1 && (
        <div className="base-options">
          <div className="base-pick">
            <label>
              Base banner for normal tickets
              <select value={base?.id ?? "any"} onChange={(e) => update({ base: e.target.value })}>
                {normalBanners.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
                <option value="any">Any · no base</option>
              </select>
            </label>
            <PlanStyle st={st} update={update} />
          </div>
          <p className="small">{styleHint(st, base)} <span className="muted">Wanted items and ticket savings always come first.</span></p>
        </div>
      )}
      {normalBanners.length > 0 && luckyBanners.length > 0 && (
        <label className="base-pick">
          Save first
          <select aria-label="Save first" aria-describedby="save-hint" value={st.save} onChange={(e) => update({ save: e.target.value })}>
            <option value="lucky">Lucky tickets</option>
            <option value="normal">Normal tickets</option>
          </select>
          <span className="muted small" id="save-hint">
            {st.save === "normal"
              ? "Spend as few normal tickets as possible overall. Some normal rolls may come early."
              : "Spend as few Lucky and Lucky G tickets as possible overall. Some Lucky rolls may come early."}
          </span>
        </label>
      )}
    </section>
  );
}

export function ItemPicker({ st, update, banners }) {
  if (!banners.length) return null;
  const wanted = new Set(st.items);
  const toggle = (id) =>
    update((s) => ({ items: s.items.includes(id) ? s.items.filter((x) => x !== id) : [...s.items, id] }));
  return (
    <section className="panel">
      <h3>
        <span className="step">2</span> Items you want
        <span className="muted small"> {wanted.size} selected</span>
        {wanted.size > 0 && <button className="small link" onClick={() => update({ items: [] })}>clear</button>}
      </h3>
      <p className="muted small">Rarest first, with the chance per roll on that banner. An item ticked in one banner counts on every banner that has it.</p>
      <div className="item-groups">
        {banners.map((b) => (
          <div key={b.id} className="item-group">
            <h4>{b.name} <TicketBadge kind={b.ticket} /></h4>
            {bannerItems(b).map(({ id, rarity, chance }) => (
              <label key={id} className={`item-option r-${rarity}`}>
                <input type="checkbox" checked={wanted.has(id)} onChange={() => toggle(id)} />
                <span className="swatch" />
                <span className="name">{itemName(id)}</span>
                <span className="muted small">{formatChance(chance)}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
