// Libraries
import { useState } from "react";

// Components
import CardArt from "@/components/atoms/card-art";
import SealedArt from "@/components/atoms/sealed-art";
import ItemDetail from "@/components/organisms/item-detail";

// State
import { useSelector } from "@/redux/store";
import { BinderItem, Card, ItemType, Sealed } from "@/types/mongodb";
import { cardNumberLabel, sealedTypeName, variantLabel } from "@/lib/items";
import { getPastPrice, getPrice } from "@/lib/prices";
import { useSetsImages } from "@/lib/tcgdex";
import { change, deltaColor, eur, pct, signedEur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

interface Mover {
  id: string;
  // The binder item it was ranked from, opened in the item detail
  source: BinderItem;
  name: string;
  sub: string;
  meta: string;
  isSealed: boolean;
  now: number;
  delta: number;
  change: number;
  // TCGdex set id and card number, to find the card image (cards only)
  tcgdex?: string;
  number?: number;
  image?: string;
  // Local image of a sealed product
  path?: string;
}

// The week's movers: the three items that rose most and the three that fell most, in % over 7 days
const Movers = () => {
  const [viewing, setViewing] = useState<BinderItem | null>(null);
  const { binders } = useSelector((state) => state.binders);
  const { sets } = useSelector((state) => state.sets);
  const t = useT();

  const setName = (id: string) => sets.find((s) => s._id === id)?.name ?? "";

  const describe = (item: BinderItem): Pick<Mover, "sub" | "meta" | "tcgdex" | "number" | "path"> => {
    const language = item.historicPrice.language.toUpperCase();
    if (item.type === ItemType.SEALED) {
      const sealed = item.item as Sealed;
      return { sub: [setName(sealed.set), t.common.sealed].filter(Boolean).join(" · "), meta: [sealed.type && sealedTypeName(sealed.type), language].filter(Boolean).join(" · "), path: sealed.path };
    }
    const card = item.item as Card;
    const variant = variantLabel(item);
    return {
      sub: [setName(card.set), card.number && cardNumberLabel(card.number)].filter(Boolean).join(" · "),
      meta: [variant, language].filter(Boolean).join(" · "),
      tcgdex: sets.find((s) => s._id === card.set)?.tcgdex || undefined,
      number: card.number,
    };
  };

  // The same product can sit in several binders: rank it once
  const movers = new Map<string, Mover>();
  for (const item of binders.flatMap((b) => b.items)) {
    const hp = item.historicPrice;
    if (!hp || movers.has(hp._id)) continue;
    const now = getPrice(hp);
    const then = getPastPrice(hp, "1w");
    if (!now || !then) continue;
    movers.set(hp._id, { id: hp._id, source: item, name: item.item?.name ?? item.name, ...describe(item), isSealed: item.type === ItemType.SEALED, now, delta: now - then, change: change(now, then) });
  }

  const sorted = Array.from(movers.values()).sort((a, b) => b.change - a.change);
  const rising = sorted.filter((m) => m.change > 0).slice(0, 3);
  const falling = sorted
    .filter((m) => m.change < 0)
    .reverse()
    .slice(0, 3);
  const shown = [...rising, ...falling];

  // Only the sets of the movers on screen
  const images = useSetsImages(shown.map((m) => m.tcgdex ?? ""));
  const image = (m: Mover) => (m.tcgdex && m.number !== undefined ? images.get(m.tcgdex)?.get(m.number) : undefined);

  return (
    <section className="px-4 pt-[18px] pb-4 border bg-paper border-line rounded-xl lg:rounded-[14px] lg:px-7 lg:pt-6 lg:pb-7">
      <h3 className="font-display font-semibold text-xl lg:text-[22px] tracking-[-0.02em]">{t.home.movers}</h3>
      <p className="mt-1 text-[13px] text-ink-muted">{t.home.moversText}</p>

      {shown.length === 0 ? (
        <div className="py-8 text-sm text-center text-ink-muted">{t.home.noMovers}</div>
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 mt-4 sm:grid-cols-3 xl:grid-cols-6 lg:gap-4">
          {shown.map((m) => (
            <button key={m.id} type="button" onClick={() => setViewing(m.source)} className="flex flex-col min-w-0 text-left cursor-pointer group">
              <span className="relative block w-full overflow-hidden rounded-md aspect-[63/88] bg-[repeating-linear-gradient(135deg,var(--cm-stripe-a)_0_6px,var(--cm-stripe-b)_6px_12px)]">
                {image(m) && <CardArt image={image(m)!} alt={m.name} />}
                {m.path && <SealedArt path={m.path} alt={m.name} />}
                <span className={cn("absolute top-2 left-2 px-1.5 py-0.5 rounded font-geist-mono text-xs font-semibold lg:font-medium text-paper", m.change >= 0 ? "bg-gain" : "bg-loss")}>{pct(m.change)}</span>
                {m.isSealed && <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded text-[11px] font-medium bg-paper text-ink">{t.common.sealed}</span>}
              </span>
              <span className="block mt-2.5 text-sm font-medium truncate group-hover:underline">{m.name}</span>
              <span className="block mt-0.5 text-xs truncate text-ink-muted">{[m.sub, m.meta].filter(Boolean).join(" · ")}</span>
              <span className="block mt-1 text-xs truncate font-geist-mono text-ink-muted">
                {t.home.now} <span className="text-ink">{eur(m.now)}</span> · <span className={deltaColor(m.delta)}>{signedEur(m.delta)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <ItemDetail target={viewing ? { context: "binder", item: viewing } : null} onClose={() => setViewing(null)} />
    </section>
  );
};

export default Movers;
