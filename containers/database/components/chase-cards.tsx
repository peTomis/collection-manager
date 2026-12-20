// Libraries
import { useMemo } from "react";

// Components
import CardArt from "@/components/atoms/card-art";

// State
import { Card, ItemType, Set } from "@/types/mongodb";
import { Catalog, Product, displayName } from "../use-set-catalog";
import { chaseCards } from "@/lib/set-stats";
import { useSetImages } from "@/lib/tcgdex";
import { cardNumberLabel } from "@/lib/items";
import { eur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

const COUNT = 5;

const stripes = "bg-[repeating-linear-gradient(135deg,var(--cm-stripe-a)_0_6px,var(--cm-stripe-b)_6px_12px)]";

interface ChaseCardsProps {
  set: Set;
  catalog: Catalog | null;
  isOwned: (id: string) => boolean;
  onView: (product: Product) => void;
}

// The set's most valuable cards (by their cheapest version) and whether the user has them
const ChaseCards = ({ set, catalog, isOwned, onView }: ChaseCardsProps) => {
  const t = useT();
  const images = useSetImages(set.tcgdex || undefined);
  const chase = useMemo(() => (catalog ? chaseCards(catalog, COUNT) : []), [catalog]);
  if (!chase.length) return null;

  const view = (card: Card) => onView({ kind: ItemType.CARD, item: card });

  return (
    <section className="flex-none mt-5 lg:mt-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 className="font-display font-semibold text-xl lg:text-[22px] tracking-[-0.02em]">{t.database.chaseCards}</h2>
        <span className="text-[13px] text-ink-muted">{t.database.chaseText(chase.length)}</span>
      </div>
      {/* A row that scrolls sideways, five columns where they fit */}
      <div className="flex gap-3 mt-3 -mx-4 px-4 overflow-x-auto no-scrollbar lg:gap-4 lg:mx-0 lg:px-0 min-[1400px]:grid min-[1400px]:grid-cols-5 min-[1400px]:overflow-visible">
        {chase.map(({ card, price }) => {
          const name = displayName({ kind: ItemType.CARD, item: card });
          const owned = isOwned(card._id);
          const image = images.get(card.number);
          return (
            <button key={card._id} type="button" onClick={() => view(card)} className="flex flex-none w-[210px] min-[1400px]:w-auto gap-3 p-2 text-left border cursor-pointer lg:p-2.5 bg-paper border-line rounded-xl hover:bg-chip/40">
              <span className={cn("relative flex-none w-12 lg:w-14 aspect-[63/88] rounded-[5px] overflow-hidden", stripes)}>{image && <CardArt image={image} alt={name} />}</span>
              <span className="flex flex-col min-w-0 gap-0.5">
                <span className="text-sm font-medium truncate">{name}</span>
                <span className="font-geist-mono text-[11px] text-ink-muted">{cardNumberLabel(card.number, set.cards)}</span>
                <span className="font-geist-mono font-medium text-[13px] mt-auto">{eur(price)}</span>
                <span className={cn("flex items-center gap-1 text-[11px]", owned ? "text-gain" : "text-ink-muted")}>
                  {owned && <span className="w-1.5 h-1.5 rotate-45 bg-current" />}
                  {owned ? t.database.youOwnIt : t.database.notOwned}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

export default ChaseCards;
