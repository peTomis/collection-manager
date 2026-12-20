// Libraries
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

// Components
import ItemDetail from "@/components/organisms/item-detail";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { setBinder } from "@/redux/slices/binders";
import { BinderItem, ItemType } from "@/types/mongodb";
import { squarify } from "@/lib/treemap";
import { largestShare, MapTile, valueMap } from "@/lib/value-map";
import { eur, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

type Lens = "change" | "value";

// Group header height and the group's padding and border, in px
const HEAD = 28;
const INSET = 4;
// Past this change a tile has its strongest colour
const FULL_CHANGE = 15;
const GOLD = "oklch(0.6 0.13 75)";
const IRIS = "oklch(0.55 0.13 295)";

interface ValueMapProps {
  // Days before today the change is measured from
  daysAgo: number;
  // "since 5 Sep", "past 30 days"
  since: string;
}

// The width of an element, kept up to date
const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};

// Where the collection's value sits: a treemap of the binders, and in each its items, sized by value and coloured by change or value
const ValueMap = ({ daysAgo, since }: ValueMapProps) => {
  const [lens, setLens] = useState<Lens>("change");
  const [viewing, setViewing] = useState<BinderItem | null>(null);
  const { binders } = useSelector((state) => state.binders);
  const dispatch = useDispatch();
  const t = useT();
  const { ref, width } = useWidth();
  const height = width < 640 ? 320 : 380;

  const groups = useMemo(() => valueMap(binders, daysAgo), [binders, daysAgo]);
  const largest = largestShare(groups);
  const maxValue = Math.max(1, ...groups.flatMap((g) => g.tiles.map((tile) => tile.value)));

  const layout = useMemo(
    () =>
      squarify(
        groups.map((g) => ({ value: g.value, data: g })),
        { x: 0, y: 0, w: width, h: height }
      ).map((g) => ({
        ...g,
        tiles: squarify(
          g.data.tiles.map((tile) => ({ value: tile.value, data: tile })),
          { x: 0, y: 0, w: Math.max(0, g.w - 2 * INSET), h: Math.max(0, g.h - 2 * INSET - HEAD) }
        ),
      })),
    [groups, width, height]
  );

  const tileName = (tile: MapTile) =>
    tile.item ? (tile.item.item?.name ?? tile.item.name) : tile.rest!.sealed ? t.home.moreSealed(tile.rest!.count) : t.home.moreCards(tile.rest!.count);

  const background = (tile: MapTile, sealed: boolean) => {
    if (lens === "value") {
      const strength = Math.max(0, Math.min(Math.log10(Math.max(1, tile.value)) / Math.log10(maxValue), 1));
      return `color-mix(in oklch, ${sealed ? IRIS : GOLD} ${Math.round(10 + strength * 40)}%, rgb(var(--cm-paper)))`;
    }
    if (Math.abs(tile.change) < 0.2) return "rgb(var(--cm-paper))";
    const strength = Math.min(Math.abs(tile.change) / FULL_CHANGE, 1);
    return `color-mix(in oklch, var(${tile.change >= 0 ? "--cm-gain" : "--cm-loss"}) ${Math.round(10 + strength * 45)}%, rgb(var(--cm-paper)))`;
  };

  return (
    <section className="flex flex-col gap-4 px-4 pt-[18px] pb-4 border bg-paper border-line rounded-xl lg:rounded-[14px] lg:px-7 lg:pt-6 lg:pb-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-xl lg:text-[22px] tracking-[-0.02em]">{t.home.valueMap}</h3>
          {largest && (
            <p className="mt-1 text-[13px] text-ink-muted">{t.home.concentration(largest.item.item?.name ?? largest.item.name, Math.round(largest.share * 100))}</p>
          )}
        </div>
        <div role="group" aria-label={t.home.mapLens} className="flex gap-0.5 p-[3px] border border-line rounded-[10px] bg-canvas">
          {(["change", "value"] as Lens[]).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lens === l}
              onClick={() => setLens(l)}
              className={cn("h-8 px-3 rounded-[7px] text-[13px] font-medium cursor-pointer", lens === l ? "bg-fill text-on-fill" : "text-ink-muted hover:text-ink")}
            >
              {t.home.lenses[l]}
            </button>
          ))}
        </div>
      </div>

      <div ref={ref} className="relative w-full" style={{ height: groups.length ? height : undefined }}>
        {groups.length === 0 && <div className="py-10 text-sm text-center border border-dashed rounded-xl border-line text-ink-muted">{t.home.noMap}</div>}
        {width > 0 &&
          layout.map((g) => {
            const binder = g.data.binder;
            const sealed = binder.items.filter((i) => i.type === ItemType.SEALED).length > binder.items.length / 2;
            return (
              <div key={binder._id} className="absolute p-[3px]" style={{ left: g.x, top: g.y, width: g.w, height: g.h }}>
                <div className="relative w-full h-full overflow-hidden border rounded-lg border-line bg-canvas">
                  <Link
                    href="/binders"
                    onClick={() => dispatch(setBinder(binder))}
                    className="flex items-center justify-between gap-2 px-2.5 text-xs font-medium hover:underline"
                    style={{ height: HEAD }}
                  >
                    <span className="flex items-center min-w-0 gap-1.5">
                      <span className={cn("flex-none w-2 h-2 rounded-full", sealed ? "bg-iris" : "bg-gold")} />
                      <span className="truncate">{binder.name}</span>
                    </span>
                    {g.w > 140 && <span className="flex-none font-geist-mono text-ink-muted">{eur(g.data.value)}</span>}
                  </Link>
                  {g.tiles.map((tile) => {
                    const name = tileName(tile.data);
                    const label = tile.w > 92 && tile.h > 52;
                    const big = tile.w > 200 && tile.h > 120;
                    const aria = `${name}, ${eur(tile.data.value)}, ${pct(tile.data.change)} ${since}`;
                    const tileSealed = tile.data.item ? tile.data.item.type === ItemType.SEALED : tile.data.rest!.sealed;
                    return (
                      <button
                        key={tile.data.id}
                        type="button"
                        aria-label={aria}
                        title={aria}
                        disabled={!tile.data.item}
                        onClick={() => tile.data.item && setViewing(tile.data.item)}
                        className="absolute flex flex-col justify-between p-2 overflow-hidden text-left transition-colors duration-300 border rounded-md cursor-pointer border-line disabled:cursor-default hover:brightness-[0.97] motion-reduce:transition-none"
                        style={{
                          left: tile.x + 1,
                          top: HEAD + tile.y + 1,
                          width: Math.max(0, tile.w - 2),
                          height: Math.max(0, tile.h - 2),
                          background: background(tile.data, tileSealed),
                        }}
                      >
                        {label && (
                          <>
                            <span className={cn("font-medium leading-tight line-clamp-2", big ? "font-display text-xl tracking-[-0.02em]" : "text-[13px]")}>{name}</span>
                            <span className="font-geist-mono text-xs">
                              <span>{eur(tile.data.value)}</span>{" "}
                              <span className={cn(Math.abs(tile.data.change) < 0.2 ? "text-ink-muted" : tile.data.change >= 0 ? "text-gain" : "text-loss")}>{pct(tile.data.change)}</span>
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
      </div>

      {groups.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>{t.home.mapNote}</span>
          {lens === "change" && (
            <span className="flex items-center gap-2">
              <span className="font-geist-mono">{pct(-FULL_CHANGE)}</span>
              <span className="w-24 h-2 rounded-sm bg-[linear-gradient(90deg,var(--cm-loss),rgb(var(--cm-paper)),var(--cm-gain))]" />
              <span className="font-geist-mono">{pct(FULL_CHANGE)}</span>
              <span>{since}</span>
            </span>
          )}
        </div>
      )}

      <ItemDetail target={viewing ? { context: "binder", item: viewing } : null} onClose={() => setViewing(null)} />
    </section>
  );
};

export default ValueMap;
