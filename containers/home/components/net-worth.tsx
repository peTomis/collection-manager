// Libraries
// Components
import Segmented from "@/components/atoms/segmented";
import AreaChart from "@/components/atoms/area-chart";

// State
import { useSelector } from "@/redux/store";
import { getPrice, PricePeriod } from "@/lib/prices";
import { change, deltaColor, eur, pct, signedEur } from "@/lib/format";
import { isOwned } from "@/lib/items";
import { collectionAt } from "@/lib/value-map";
import { cn } from "@/lib/utils";
import { intlLocale, Messages, useT } from "@/lib/i18n";

export type Period = "24h" | "7d" | "30d" | "1y" | "all";

// price: the item price history the period maps to (it goes back one year at most, so "all" falls back to it)
export const PERIODS: { value: Period; days: number; price: PricePeriod }[] = [
  { value: "24h", days: 1, price: "1d" },
  { value: "7d", days: 7, price: "1w" },
  { value: "30d", days: 30, price: "1m" },
  { value: "1y", days: 365, price: "1y" },
  { value: "all", days: Infinity, price: "1y" },
];

// The period switch, in the current language
export const periodOptions = (t: Messages) => PERIODS.map((p) => ({ value: p.value, label: t.home.periods[p.value] }));

const DAY = 24 * 60 * 60 * 1000;

// Five evenly spaced dates under the chart, the last one is always today
const axisLabels = (timestamps: number[], period: Period, today: string) => {
  if (timestamps.length < 2) return [];
  const format = (t: number, first: boolean) => {
    const d = new Date(t);
    if (period === "7d" || period === "24h") return d.toLocaleDateString(intlLocale(), { weekday: "short" });
    if (period === "30d") return d.toLocaleDateString(intlLocale(), { day: "numeric", month: "short" });
    return d.toLocaleDateString(intlLocale(), first ? { month: "short", year: "numeric" } : { month: "short" });
  };
  const count = Math.min(5, timestamps.length);
  const idx = Array.from({ length: count }, (_, i) => Math.round((i * (timestamps.length - 1)) / (count - 1)));
  return idx.map((i, n) => (n === count - 1 ? today : format(timestamps[i], n === 0)));
};

interface NetWorthProps {
  period: Period;
  onPeriodChange: (period: Period) => void;
  // The past day picked on the time machine, in days before today; null for today
  day: number | null;
  onDayChange: (day: number | null) => void;
}

const NetWorth = ({ period, onPeriodChange, day, onDayChange }: NetWorthProps) => {
  const { portfolio } = useSelector((state) => state.portfolio);
  const { binders } = useSelector((state) => state.binders);
  const { wishlists } = useSelector((state) => state.wishlists);
  const t = useT();
  const options = periodOptions(t);

  const value = portfolio?.value ?? 0;
  const current = PERIODS.find((p) => p.value === period)!;

  // Daily points in the selected window, ending on the current value
  const history = portfolio?.historicValue ?? [];
  const last = history[history.length - 1]?.timestamp ?? Date.now();
  const inWindow = history.filter((p) => current.days === Infinity || p.timestamp >= last - current.days * DAY - DAY / 2);
  const points = inWindow.length ? [...inWindow.slice(0, -1), { timestamp: last, value }] : [];
  const daysAgo = (i: number) => Math.round((last - points[i].timestamp) / DAY);

  // The time machine: the point of the picked day, if it is in the window
  const cursor = day === null ? -1 : points.findIndex((_, i) => daysAgo(i) === day);
  const scrubbed = cursor >= 0 && cursor < points.length - 1;
  const date = (i: number) => new Date(points[i].timestamp).toLocaleDateString(intlLocale(), { day: "numeric", month: "short" });

  const start = points[0]?.value ?? value;
  const shown = scrubbed ? points[cursor].value : value;
  const delta = value - (scrubbed ? shown : start);

  // On a past day the split follows that day's prices, scaled to that day's total
  const split = scrubbed ? collectionAt(binders, day!) : null;
  const splitTotal = split ? split.cards + split.sealed : 0;
  const cardsValue = split ? (splitTotal ? (shown * split.cards) / splitTotal : 0) : (portfolio?.cardsValue ?? 0);
  const sealedValue = split ? shown - cardsValue : (portfolio?.sealedValue ?? 0);

  const binderItems = binders.flatMap((b) => b.items).filter(isOwned);
  const wishlistItems = wishlists.flatMap((w) => w.items ?? []);
  const stats = [
    { label: t.common.cards, value: eur(cardsValue), sub: t.common.cardsCount(portfolio?.cardsQuantity ?? 0) },
    { label: t.home.sealed, value: eur(sealedValue), sub: t.home.itemsSub(portfolio?.sealedQuantity ?? 0) },
    { label: t.nav.binders, value: String(binders.length), sub: t.home.itemsSub(binderItems.reduce((acc, i) => acc + i.quantity, 0)) },
    {
      label: t.nav.wishlist,
      value: eur(wishlistItems.reduce((acc, i) => acc + (i.historicPrice ? getPrice(i.historicPrice) : 0), 0)),
      sub: t.home.toBuy(wishlistItems.length),
    },
  ];

  const changePeriod = (p: Period) => {
    onDayChange(null);
    onPeriodChange(p);
  };

  return (
    // On mobile the hero sits on the page background and the stats get their own card, as in the design
    <section className="flex flex-col pt-1 lg:pt-7 lg:px-7 lg:bg-paper lg:border lg:border-line lg:rounded-[14px] lg:overflow-hidden">
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="font-geist-mono font-medium text-[11px] lg:text-xs tracking-[.08em] uppercase text-ink-muted">
            {scrubbed ? t.home.netWorthOn(date(cursor)) : t.home.netWorthToday}
          </div>
          <div className="font-display font-medium text-5xl lg:text-[76px] leading-none tracking-[-0.04em] mt-2.5 lg:mt-3 tabular-nums">
            {portfolio ? eur(shown) : "—"}
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:gap-2.5 mt-2.5 lg:mt-3.5">
            {scrubbed ? (
              <>
                <span className="font-geist-mono font-medium text-sm lg:text-[15px]">{t.home.todayValue(eur(value))}</span>
                <span className="text-[13px] lg:text-sm text-ink-muted">{t.home.sinceThen(signedEur(delta))}</span>
              </>
            ) : (
              <>
                <span className={cn("font-geist-mono font-medium text-sm lg:text-[15px]", deltaColor(delta))}>
                  {signedEur(delta)} · {pct(change(value, start))}
                </span>
                <span className="text-[13px] lg:text-sm text-ink-muted">{t.home.periodTexts[current.value]}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex-col items-end hidden gap-3 lg:flex">
          <Segmented mono options={options} value={period} onChange={changePeriod} />
          {scrubbed && (
            <button type="button" onClick={() => onDayChange(null)} className="h-9 px-3.5 rounded-[9px] text-[13px] font-medium cursor-pointer bg-chip hover:bg-line">
              {t.home.backToToday} →
            </button>
          )}
        </div>
      </div>

      {points.length < 2 ? (
        <div className="grid h-[170px] lg:h-[280px] mt-5 lg:mt-7 place-items-center text-sm text-ink-muted">{t.common.notEnoughHistory}</div>
      ) : (
        <>
          <AreaChart points={points.map((p) => p.value)} dates={points.map((p) => p.timestamp)} cursor={scrubbed ? cursor : undefined} endDot className="h-[170px] lg:h-[280px] mt-5 lg:mt-7 [--dot-ring:rgb(var(--cm-canvas))] lg:[--dot-ring:rgb(var(--cm-paper))]">
            <div className="absolute top-0 left-0 flex-col hidden gap-1 lg:flex font-geist-mono text-xs text-ink-muted">
              <span>{t.common.high(eur(Math.max(...points.map((p) => p.value))))}</span>
              <span>{t.common.low(eur(Math.min(...points.map((p) => p.value))))}</span>
            </div>
          </AreaChart>
          <label htmlFor="time-machine" className="sr-only">
            {t.home.compare}
          </label>
          <input
            id="time-machine"
            type="range"
            min={0}
            max={points.length - 1}
            step={1}
            value={scrubbed ? cursor : points.length - 1}
            aria-valuetext={scrubbed ? date(cursor) : t.common.today}
            onChange={(e) => {
              const i = Number(e.target.value);
              onDayChange(i >= points.length - 1 ? null : daysAgo(i));
            }}
            className="mt-1 time-machine"
          />
          <div className="flex justify-between font-geist-mono text-[11px] lg:text-xs text-ink-muted">
            {axisLabels(
              points.map((p) => p.timestamp),
              period,
              t.common.today
            ).map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 pt-2 pb-1 lg:pb-5">
            <p className="text-xs lg:text-[13px] text-ink-muted">{t.home.scrubHint}</p>
            {scrubbed && (
              <button type="button" onClick={() => onDayChange(null)} className="flex-none text-[13px] font-medium cursor-pointer lg:hidden">
                {t.home.backToToday} →
              </button>
            )}
          </div>
        </>
      )}
      <Segmented className="mt-3.5 lg:hidden bg-paper" mono options={options} value={period} onChange={changePeriod} />

      <div className="grid grid-cols-2 mt-4 overflow-hidden border border-line rounded-xl bg-paper lg:grid-cols-4 lg:mt-0 lg:-mx-7 lg:border-0 lg:border-t lg:rounded-none lg:bg-transparent">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={cn("px-4 pt-3.5 pb-4 lg:px-7 lg:pt-[18px] lg:pb-[22px] border-line", i % 2 === 1 && "border-l", i < 2 && "border-b lg:border-b-0", i === 2 && "lg:border-l")}
          >
            <div className="text-xs font-medium text-ink-muted">{s.label}</div>
            <div className="font-display font-medium text-[19px] lg:text-[22px] tracking-[-0.02em] mt-1 lg:mt-1.5">{s.value}</div>
            <div className="font-geist-mono text-[11px] lg:text-xs text-ink-muted mt-[3px] lg:mt-1">{s.sub}</div>
          </div>
        ))}
      </div>
    </section>
  );
};

export default NetWorth;
