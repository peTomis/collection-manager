// Libraries
import { useMemo } from "react";

// Components
import AreaChart from "@/components/atoms/area-chart";

// State
import { Set } from "@/types/mongodb";
import { Catalog } from "../use-set-catalog";
import { sample, setIndex } from "@/lib/set-stats";
import { change, deltaColor, eur, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { intlLocale, useT } from "@/lib/i18n";

const DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

// Five dates under the chart, a year back to today
const axisLabels = (today: string) => {
  const now = Date.now();
  return [12, 9, 6, 3].map((months, i) => {
    const d = new Date(now);
    d.setMonth(d.getMonth() - months);
    return d.toLocaleDateString(intlLocale(), i === 0 || d.getMonth() === 0 ? { month: "short", year: "numeric" } : { month: "short" });
  }).concat(today);
};

// What a complete set costs, and how that moved over the year
const SetIndex = ({ set, catalog }: { set: Set; catalog: Catalog | null }) => {
  const t = useT();
  const index = useMemo(() => (catalog ? setIndex(catalog, DAYS) : []), [catalog]);
  const now = index[index.length - 1] ?? 0;
  const yearChange = change(now, index[0] ?? 0);
  // The index has one price a day, ending today: the chart shows one a week, each with its day
  const weekly = useMemo(() => {
    const today = Date.now();
    const dates = index.map((_, i) => today - (index.length - 1 - i) * DAY_MS);
    return { points: sample(index, 7), dates: sample(dates, 7) };
  }, [index]);
  const cards = catalog?.cards.length ?? set.cards;

  return (
    <section className="flex-none mt-5 lg:mt-6 overflow-hidden border bg-paper border-line rounded-xl lg:rounded-[14px]">
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-8 lg:p-6">
        <div>
          <h2 className="font-display font-semibold text-xl lg:text-[22px] tracking-[-0.02em]">{t.database.setIndex}</h2>
          <p className="mt-1 text-[13px] leading-[1.45] text-ink-muted">{t.database.setIndexText(set.name, cards)}</p>
          <div className="font-display font-medium text-[34px] lg:text-[40px] leading-none tracking-[-0.03em] mt-4 tabular-nums">{catalog ? eur(now) : "—"}</div>
          {index.length > 1 && (
            <div className={cn("mt-2 font-geist-mono font-medium text-sm", deltaColor(yearChange))}>
              {pct(yearChange)} <span className="font-normal text-ink-muted">{t.database.pastYear}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col min-w-0">
          {index.length > 1 ? (
            <>
              <AreaChart points={weekly.points} dates={weekly.dates} tone={yearChange >= 0 ? "gain" : "loss"} guides={[1 / 3, 2 / 3]} className="flex-1 min-h-[120px] lg:min-h-[150px]" />
              <div className="flex justify-between mt-2 font-geist-mono text-[11px] lg:text-xs text-ink-muted">
                {axisLabels(t.common.today).map((label, i) => (
                  <span key={i}>{label}</span>
                ))}
              </div>
            </>
          ) : (
            <div className="grid flex-1 min-h-[120px] place-items-center text-sm text-ink-muted">{catalog ? t.common.notEnoughHistory : t.common.loading}</div>
          )}
        </div>
      </div>
    </section>
  );
};

export default SetIndex;
