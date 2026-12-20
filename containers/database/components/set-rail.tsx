// Libraries
import { useState } from "react";

// Components
import SetIcon from "./set-icon";

// State
import { Set } from "@/types/mongodb";
import { groupByEra } from "@/lib/sets";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

interface SetRailProps {
  sets: Set[];
  selected: Set | null;
  // Cards owned per set, for each set's progress
  owned?: Map<string, number>;
  onSelect: (set: Set) => void;
}

// Cards in the database (not the set's printed size in `cards`); sealed from the set's own `sealed` when it has one
export const setCardCount = (set: Set) => set.counts?.cards ?? 0;
export const setSealedCount = (set: Set) => set.sealed ?? set.counts?.sealed ?? 0;
// The set's own `cards` and `sealed`, as shown in the database rail and header
export const setSize = (set: Set) => (set.cards ?? 0) + (set.sealed ?? 0);

const year = (set: Set) => (set.releasedAt ? new Date(set.releasedAt).getFullYear() : null);

// Search field over a list of sets
export const SetSearch = ({ value, onChange, autoFocus }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) => {
  const t = useT();
  return (
    <label className="flex items-center gap-2 h-[38px] px-3 border border-line rounded-[9px] bg-paper text-[13px] text-ink-muted">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <circle cx="7" cy="7" r="5" />
        <line x1="11" y1="11" x2="14.5" y2="14.5" />
      </svg>
      <input autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={t.database.findSet} className="flex-1 min-w-0 bg-transparent outline-none text-ink placeholder:text-ink-muted" />
    </label>
  );
};

export const filterSets = (sets: Set[], query: string) => {
  const q = query.trim().toLowerCase();
  return q ? sets.filter((s) => s.name.toLowerCase().includes(q)) : sets;
};

// One set in a list: logo, name, year and cards, and how many items it has. With `owned`, how many of its cards the user has instead, and a progress bar.
export const SetRow = ({ set, selected, owned, onSelect }: { set: Set; selected: boolean; owned?: number; onSelect: () => void }) => {
  const t = useT();
  const total = set.cards || set.counts?.cards || 0;
  const have = Math.min(owned ?? 0, total);
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "grid w-full grid-cols-[52px_minmax(0,1fr)_auto] gap-3 items-center p-2.5 mb-0.5 text-left rounded-[9px] border cursor-pointer",
        selected ? "bg-paper border-line" : "border-transparent hover:bg-paper/60"
      )}
    >
      <SetIcon set={set} className="w-[52px] h-[30px]" />
      <div className="min-w-0">
        <div className="text-sm font-medium truncate">{set.name}</div>
        <div className="text-xs text-ink-muted mt-0.5">{[year(set), set.cards && t.common.cardsCount(set.cards)].filter(Boolean).join(" · ")}</div>
      </div>
      {owned === undefined ? (
        <span className="font-geist-mono text-xs text-ink-muted" title={t.database.setSizeTitle}>
          {setSize(set) || ""}
        </span>
      ) : (
        <span className="font-geist-mono text-xs text-ink-muted" title={t.database.setOwned(have, total)}>
          <span className={cn(have > 0 && "text-ink font-medium")}>{have}</span>/{total}
        </span>
      )}
      {owned !== undefined && total > 0 && (
        <span className="col-start-2 col-span-2 h-[3px] -mt-1 rounded-sm overflow-hidden bg-chip" aria-hidden>
          <span className={cn("block h-full", selected ? "bg-fill" : "bg-ink-muted/55")} style={{ width: `${(have / total) * 100}%` }} />
        </span>
      )}
    </button>
  );
};

// Sets under a heading per era (Wizards of the Coast, EX, …), in the order given
export const SetList = ({ sets, selected, owned, onSelect, query }: { sets: Set[]; selected?: string; owned?: Map<string, number>; onSelect: (set: Set) => void; query: string }) => {
  const t = useT();
  return (
    <>
      {groupByEra(sets).map((group, i) => (
        <div key={`${group.era}-${i}`}>
          <div className={cn("px-2 pb-2 font-geist-mono font-medium text-xs tracking-[.08em] uppercase text-ink-muted", i === 0 ? "pt-3.5" : "pt-[22px]")}>{group.era}</div>
          {group.sets.map((s) => (
            <SetRow key={s._id} set={s} selected={s._id === selected} owned={owned && (owned.get(s._id) ?? 0)} onSelect={() => onSelect(s)} />
          ))}
        </div>
      ))}
      {sets.length === 0 && <div className="px-2 py-6 text-[13px] text-ink-muted">{t.database.noSetMatch(query)}</div>}
    </>
  );
};

// Desktop: a searchable list of sets in the left rail. Mobile: a row of set chips.
const SetRail = ({ sets, selected, owned, onSelect }: SetRailProps) => {
  const [query, setQuery] = useState("");
  const filtered = filterSets(sets, query);

  return (
    <>
      {/* The search stays put, only the sets scroll */}
      <aside className="hidden min-h-0 border-r lg:flex lg:flex-col border-line">
        <div className="flex-none px-4 pt-7">
          <SetSearch value={query} onChange={setQuery} />
        </div>
        <div className="flex-1 min-h-0 px-4 overflow-y-auto pb-7">
          <SetList sets={filtered} selected={selected?._id} owned={owned} onSelect={onSelect} query={query} />
        </div>
      </aside>

      <div className="flex flex-none gap-2 px-4 pt-3.5 overflow-x-auto no-scrollbar lg:hidden">
        {sets.map((s) => (
          <button
            key={s._id}
            type="button"
            onClick={() => onSelect(s)}
            className={cn(
              "flex flex-none items-center gap-2 h-11 px-3 has-[img]:pl-2 rounded-[10px] border bg-paper text-[13px] font-medium cursor-pointer",
              s._id === selected?._id ? "border-ink" : "border-line"
            )}
          >
            <SetIcon set={s} collapse className="w-10 h-[22px]" />
            {s.name}
          </button>
        ))}
      </div>
    </>
  );
};

export default SetRail;
