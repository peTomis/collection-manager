import EditButton from "@/components/atoms/edit-button";
// Libraries
import { useMemo } from "react";

// Components
import CardArt from "@/components/atoms/card-art";
import SealedArt from "@/components/atoms/sealed-art";

// State
import { sealedPath } from "@/lib/items";
import { itemRung, LADDER_TICKS, ladderOrder, ladderPosition, Rung } from "@/lib/ladder";
import { eur, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import type { Row } from "./wishlist-items";

const stripes = "bg-[repeating-linear-gradient(135deg,var(--cm-stripe-a)_0_6px,var(--cm-stripe-b)_6px_12px)]";
// Item | axis | price · target | action
// Four columns from xl: below it the axis takes a row of its own, under the item
const columns = "xl:grid-cols-[250px_minmax(0,1fr)_120px_130px] xl:gap-6";
const targetLeft = `${ladderPosition(0)}%`;

interface WishlistLadderProps {
  rows: Row[];
  onView: (row: Row) => void;
  onEdit: (row: Row) => void;
  onAcquire: (row: Row) => void;
}

// Every item on one axis, in % above its target: today's price, the one 30 days ago, and the buy zone below the target
const WishlistLadder = ({ rows, onView, onEdit, onAcquire }: WishlistLadderProps) => {
  const t = useT();
  const rungs = useMemo(() => rows.map((row) => ({ row, rung: itemRung(row.item) })).sort((a, b) => ladderOrder(a.rung, b.rung)), [rows]);
  // Whole percentages on the axis: −10%, +20%
  const tick = (v: number) => (v === 0 ? t.wishlists.yourTarget : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`);

  return (
    <section className="px-3.5 pt-1 pb-2 border lg:px-6 xl:px-7 lg:pt-2 lg:pb-3 bg-paper border-line rounded-[14px]">
      <div className={cn("hidden items-end h-11 border-b xl:grid border-line", columns)}>
        <span className="pb-2.5 text-xs font-medium text-ink-muted">{t.wishlists.item}</span>
        <div className="relative h-full">
          {LADDER_TICKS.map((v) => (
            <span
              key={v}
              style={{ left: `${ladderPosition(v)}%` }}
              className={cn("absolute bottom-2.5 -translate-x-1/2 font-geist-mono text-xs whitespace-nowrap", v === 0 ? "font-semibold text-gain" : "text-ink-muted")}
            >
              {tick(v)}
            </span>
          ))}
        </div>
        <span className="pb-2.5 text-xs font-medium text-right text-ink-muted">{t.wishlists.priceTarget}</span>
        <span />
      </div>

      {rungs.map(({ row, rung }) => (
        <LadderRow key={row.item._id} row={row} rung={rung} onView={() => onView(row)} onEdit={() => onEdit(row)} onAcquire={() => onAcquire(row)} />
      ))}
    </section>
  );
};

const LadderRow = ({ row: r, rung, onView, onEdit, onAcquire }: { row: Row; rung: Rung | null; onView: () => void; onEdit: () => void; onAcquire: () => void }) => {
  const t = useT();
  const name = r.item.item?.name ?? t.common.item;
  const points = rung ? rung.moved.toFixed(1) : "";
  const trend = !rung
    ? t.wishlists.setToTrack
    : rung.hit
      ? rung.crossed
        ? t.wishlists.crossed
        : t.wishlists.inZone
      : rung.moved < 0.05
        ? t.wishlists.steady
        : rung.closer
          ? t.wishlists.closerBy(points)
          : t.wishlists.furtherBy(points);

  const action = rung?.hit ? (
    <EditButton type="button" onClick={onAcquire} className="h-9 px-3.5 rounded-[9px] text-[13px] font-medium cursor-pointer bg-fill text-on-fill">
      {t.common.gotIt}
    </EditButton>
  ) : (
    <EditButton type="button" onClick={onEdit} className="h-9 px-3.5 rounded-[9px] text-[13px] font-medium cursor-pointer bg-chip text-ink hover:bg-line">
      {rung ? t.wishlists.editTarget : t.wishlists.setTarget}
    </EditButton>
  );

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 items-center py-3.5 border-b last:border-b-0 border-line xl:py-0 xl:min-h-[76px]", columns)}>
      <div className="grid grid-cols-[38px_minmax(0,1fr)] gap-3 items-center min-w-0">
        <button type="button" aria-label={t.common.view(name)} onClick={onView} className={cn("relative w-[38px] aspect-[63/88] rounded overflow-hidden cursor-pointer", stripes)}>
          {r.image && <CardArt image={r.image} alt={name} />}
          {sealedPath(r.item) && <SealedArt path={sealedPath(r.item)!} alt={name} />}
        </button>
        <div className="min-w-0">
          <button type="button" onClick={onView} className="block max-w-full text-[15px] font-medium text-left truncate cursor-pointer hover:underline">
            {name}
          </button>
          <div className="mt-[3px] text-xs truncate text-ink-muted">{[r.set, r.details].filter(Boolean).join(" · ")}</div>
          <div className={cn("mt-1.5 text-xs", rung && (rung.hit || rung.closer) ? "text-gain" : "text-ink-muted")}>{trend}</div>
        </div>
      </div>

      {/* Mobile: price and action on the right of the item, the axis below them */}
      <div className="flex flex-col items-end gap-2 xl:hidden">
        <Price row={r} />
        {action}
      </div>

      <div className="relative h-10 col-span-2 xl:col-span-1">
        <div style={{ width: targetLeft }} className="absolute inset-y-0 left-0 rounded-l bg-[color-mix(in_oklch,var(--cm-gain)_12%,transparent)]" />
        <div style={{ left: targetLeft }} className="absolute -inset-y-2 xl:-inset-y-[18px] border-l-[1.5px] border-gain" />
        {rung ? (
          <Marks rung={rung} />
        ) : (
          <span style={{ left: `calc(${targetLeft} + 16px)` }} className="absolute right-0 pr-2 text-[13px] truncate -translate-y-1/2 top-1/2 text-ink-muted">
            {t.wishlists.cantPlace}
          </span>
        )}
      </div>

      <div className="hidden text-right xl:block">
        <Price row={r} />
      </div>
      <div className="justify-end hidden xl:flex">{action}</div>
    </div>
  );
};

// The 30 days' path: from the hollow dot of a month ago to today's, with today's distance from the target
const Marks = ({ rung }: { rung: Rung }) => {
  const t = useT();
  const now = ladderPosition(rung.now);
  const was = ladderPosition(rung.was);
  const distance = rung.hit && Math.abs(rung.now) < 0.05 ? t.wishlists.atTarget : pct(rung.now);
  return (
    <>
      <div style={{ left: `${Math.min(now, was)}%`, width: `${Math.abs(now - was)}%` }} className="absolute top-1/2 h-0.5 -mt-px bg-[color-mix(in_srgb,var(--cm-ink-muted)_55%,transparent)]" />
      <div style={{ left: `${was}%` }} className="absolute top-1/2 w-[9px] h-[9px] -mt-[4.5px] -ml-[4.5px] rounded-full border-[1.5px] border-ink-muted bg-paper" />
      <div style={{ left: `${now}%` }} className={cn("absolute top-1/2 w-3.5 h-3.5 -mt-[7px] -ml-[7px] rounded-full shadow-[0_0_0_3px_rgb(var(--cm-paper))]", rung.hit ? "bg-gain" : "bg-ink")} />
      <span
        style={{ left: `${now}%` }}
        className={cn("absolute top-1/2 -mt-6 font-geist-mono text-xs font-medium whitespace-nowrap", now > 80 ? "-translate-x-full -ml-3" : "ml-3", rung.hit ? "text-gain" : "text-ink")}
      >
        {distance}
      </span>
    </>
  );
};

const Price = ({ row: r }: { row: Row }) => {
  const t = useT();
  return (
    <div className="text-right">
      <div className="font-geist-mono text-[15px] font-medium">{eur(r.price)}</div>
      <div className="mt-[3px] font-geist-mono text-xs text-ink-muted whitespace-nowrap">{t.wishlists.targetValue(r.item.target !== undefined ? eur(r.item.target) : "—")}</div>
    </div>
  );
};

export default WishlistLadder;
