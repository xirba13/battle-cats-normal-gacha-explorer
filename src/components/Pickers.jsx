import React from "react";
import { BANNERS, BANNER_BY_ID, DETOUR_LIMIT, TICKETS, bannerItems, itemName } from "../engine/banners.js";
import { baseBannerId, formatChance } from "../derive.js";
import { toggleBanner } from "../urlstate.js";

export function TicketBadge({ kind }) {
  return <span className={`ticket-badge t-${kind}`}>{TICKETS[kind].short}</span>;
}

export function BannerPicker({ st, update, rowLimit }) {
  const toggle = (id) => update((s) => ({ banners: toggleBanner(s.banners, id) }));
  const base = BANNER_BY_ID[baseBannerId(st)];
  const normalBanners = BANNERS.filter((b) => b.ticket === "normal" && st.banners.includes(b.id));
  const lucky = BANNERS.filter((b) => b.ticket !== "normal" && st.banners.includes(b.id) && st.tickets[b.ticket] > 0);
  const steering = lucky.map((b) => b.id === "lt" ? "Lucky" : "Lucky G").join(" or ");
  const elsewhere = normalBanners.length > 1;
  const hint = () => {
    if (st.progress?.remaining.length) return "Your saved route stays fixed. Changing this preference starts a new search from your current seed.";
    if (st.priority === "reach") {
      return `Skip rows${steering && ` with ${steering}`} to reach more targets, and keep normal tickets on ${base.name}.` +
        (elsewhere ? ` Each extra target may use up to ${DETOUR_LIMIT} of them on other banners to get there.` : "");
    }
    return (st.priority === "tickets"
      ? "Include targets reached by skipping rows. For equal targets and detours, spend fewer tickets in total."
      : `Collect the most targets${rowLimit ? ` through row ${rowLimit}` : ""}, then keep as many draws on ${base.name} as possible. For equal results, fewer banner changes win even if the track switches more often.`) +
      (steering && elsewhere ? ` Use ${steering} to steer before spending normal tickets on non-target draws elsewhere.` : "");
  };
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
      {base && st.tickets.normal > 0 && (normalBanners.length > 1 || lucky.length > 0) && (
        <div className="base-options">
          <div className="base-pick">
            {elsewhere && (
              <label>
                Base banner for normal tickets
                <select value={base.id} onChange={(e) => update({ base: e.target.value })}>
                  {normalBanners.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Prefer
              <select value={st.priority} aria-describedby="priority-hint" onChange={(e) => update({ priority: e.target.value })}>
                <option value="base">Maximize {base.name} draws</option>
                <option value="reach">Reach farther, keep {base.name} draws</option>
                <option value="tickets">Fewer total tickets</option>
              </select>
            </label>
          </div>
          <p id="priority-hint" className="small">{hint()}</p>
        </div>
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
