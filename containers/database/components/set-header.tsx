// Components
import SetIcon from "./set-icon";

// Types
import { Set } from "@/types/mongodb";
import { Catalog } from "../use-set-catalog";
import { costToComplete } from "@/lib/set-stats";
import { eur } from "@/lib/format";
import { intlLocale, useT } from "@/lib/i18n";

interface SetHeaderProps {
  set: Set;
  catalog: Catalog | null;
  // Cards of the set the user owns at least one copy of
  ownedCards: number;
  isOwned: (id: string) => boolean;
}

// The set's cards: its printed size, or what the database has of it
export const setTotal = (set: Set, catalog: Catalog | null) => set.cards || catalog?.cards.length || 0;

const SetHeader = ({ set, catalog, ownedCards, isOwned }: SetHeaderProps) => {
  const t = useT();
  const released = set.releasedAt ? new Date(set.releasedAt) : null;
  const { cards, sealed } = set;
  const total = setTotal(set, catalog);
  const counts = [cards && t.common.cardsCount(cards), sealed && t.common.sealedCount(sealed)];
  const releaseDate = (date: Date) => date.toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" });

  const stats = [
    { label: t.database.youOwn, value: String(Math.min(ownedCards, total)), of: total ? ` / ${total}` : "" },
    { label: t.database.costToComplete, value: catalog ? eur(costToComplete(catalog, isOwned)) : "—", of: "" },
  ];

  return (
    <div className="flex flex-col flex-none gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
      <div className="flex items-center min-w-0 gap-5">
        <SetIcon set={set} collapse className="hidden lg:grid w-[84px] h-12" />
        <div className="min-w-0">
          <h1 className="font-display font-semibold text-[30px] lg:text-[40px] leading-[1.05] tracking-[-0.03em] truncate" title={set.name}>
            {set.name}
          </h1>
          <div className="mt-1 lg:mt-1.5 text-[13px] lg:text-sm text-ink-muted">
            <span className="lg:hidden">{[released?.getFullYear(), ...counts].filter(Boolean).join(" · ")}</span>
            <span className="hidden lg:inline">
              {[released && t.database.released(releaseDate(released)), cards && t.common.cardsCount(cards), sealed && t.database.sealedProducts(sealed)].filter(Boolean).join(" · ")}
            </span>
          </div>
        </div>
      </div>

      {/* A 2-column card on mobile, right-aligned figures on desktop */}
      <div className="grid grid-cols-2 gap-px overflow-hidden border lg:flex lg:gap-8 bg-line lg:bg-transparent border-line lg:border-0 rounded-xl lg:rounded-none">
        {stats.map((s) => (
          <div key={s.label} className="px-3.5 py-3 bg-paper lg:bg-transparent lg:p-0 lg:text-right">
            <div className="text-xs font-medium text-ink-muted">{s.label}</div>
            <div className="font-display font-medium text-lg lg:text-[22px] tracking-[-0.02em] mt-[3px] lg:mt-1 whitespace-nowrap">
              {s.value}
              <span className="text-ink-muted">{s.of}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SetHeader;
