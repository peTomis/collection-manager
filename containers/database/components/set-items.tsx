import EditButton from "@/components/atoms/edit-button";
// Libraries
import { useEffect, useMemo, useState } from "react";
import { useLatest } from "@/lib/use-latest";

// Components
import CardArt from "@/components/atoms/card-art";
import Select from "@/components/atoms/select";
import SealedArt from "@/components/atoms/sealed-art";
import Segmented from "@/components/atoms/segmented";
import ItemDetail from "@/components/organisms/item-detail";
import AddItemModal, { Destination } from "./add-item-modal";
import ChaseCards from "./chase-cards";

// State
import { CardVariantType, ItemType, Set } from "@/types/mongodb";
import { ItemSpecificType } from "@/types/constants";
import { Placement, pricesByLanguage } from "@/lib/set-stats";
import { Catalog, Product, displayName } from "../use-set-catalog";
import { useSetImages } from "@/lib/tcgdex";
import { cardNumberLabel, sealedTypeName, variantName } from "@/lib/items";
import { eur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Messages, useT } from "@/lib/i18n";

type Tab = "all" | "card" | "sealed" | ItemSpecificType;

const TABS: Tab[] = ["all", "card", "sealed", ItemSpecificType.ETB, ItemSpecificType.BOOSTER, ItemSpecificType.BOOSTER_BOX, ItemSpecificType.DECK, ItemSpecificType.OTHER];

const tabLabel = (tab: Tab, t: Messages) => (tab === "all" || tab === "card" || tab === "sealed" ? t.database.tabs[tab] : sealedTypeName(tab));

// Which products: what the user owns (in any binder), wants (in any wishlist), or what is still missing
type Filter = "all" | "missing" | "owned" | "wanted";

const FILTERS: Filter[] = ["all", "missing", "owned", "wanted"];

type Sort = "number" | "value";

const SORTS: Sort[] = ["number", "value"];

// Which card version the grid prices: the cheapest of each card, or one variant (1st Edition, Shadowless, …)
type Version = "cheapest" | CardVariantType;

// Older and rarer printings first, as collectors list them
const VARIANT_ORDER: CardVariantType[] = [
  CardVariantType.FIRST_EDITION,
  CardVariantType.SHADOWLESS,
  CardVariantType.REGULAR,
  CardVariantType.REVERSE_HOLO,
  CardVariantType.ONE_STAR,
  CardVariantType.TWO_STAR,
];

interface Row {
  product: Product;
  name: string;
  sub: string;
  // Cheapest version in each language the product is sold in
  prices: { language: string; price: number }[];
  // Cheapest of them, for the sort by value
  price?: number;
  placement?: Placement;
  // TCGdex image base URL, cards only
  image?: string;
}

const matches = (product: Product, tab: Tab) =>
  tab === "all" || (tab === "card" ? product.kind === ItemType.CARD : tab === "sealed" ? product.kind === ItemType.SEALED : product.kind === ItemType.SEALED && product.item.type === tab);

const stripes = "bg-[repeating-linear-gradient(135deg,var(--cm-stripe-a)_0_6px,var(--cm-stripe-b)_6px_12px)]";

// The grid starts with this many products (phone, desktop), the rest come with "Show all"
const PHONE_PREVIEW = 10;
const DESKTOP_PREVIEW = 21;

interface SetItemsProps {
  set: Set;
  catalog: Catalog | null;
  placed: Map<string, Placement>;
  // A card or sealed product to show once the set has loaded, e.g. picked in the top bar search
  openItem?: string;
  onOpened?: () => void;
}

const isOwnedRow = (r: Row) => !!r.placement?.owned.length;
const isWantedRow = (r: Row) => !!r.placement?.wanted.length;
const matchesFilter = (r: Row, filter: Filter) =>
  filter === "all" || (filter === "owned" ? isOwnedRow(r) : filter === "wanted" ? isWantedRow(r) : !isOwnedRow(r));

const SetItems = ({ set, catalog, placed, openItem, onOpened }: SetItemsProps) => {
  const [tab, setTab] = useState<Tab>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("number");
  const [version, setVersion] = useState<Version>("cheapest");
  const [adding, setAdding] = useState<{ product: Product; destination: Destination; variant?: number } | null>(null);
  const [viewing, setViewing] = useState<Product | null>(null);
  const [showAll, setShowAll] = useState(false);
  const images = useSetImages(set.tcgdex || undefined);
  const t = useT();

  // The variants the set's cards are printed in: the picker shows only when there is more than one
  const variants = useMemo(() => {
    const present = new globalThis.Set(catalog?.cards.flatMap((c) => c.variants.map((v) => v.type)) ?? []);
    return VARIANT_ORDER.filter((v) => present.has(v));
  }, [catalog]);
  const variant = version !== "cheapest" && variants.includes(version) ? version : undefined;

  const rows = useMemo(() => {
    if (!catalog) return [];
    const products: Product[] = [...catalog.cards.map((item) => ({ kind: ItemType.CARD as const, item })), ...catalog.sealed.map((item) => ({ kind: ItemType.SEALED as const, item }))];
    return products.map((product): Row => {
      // The grid shows the cheapest version of each language (of the picked variant, cards only), the add dialog lists them all
      const prices = pricesByLanguage(catalog, product.item, product.kind === ItemType.CARD ? variant : undefined).map((p) => ({ language: p.language.toUpperCase(), price: p.price }));
      return {
        product,
        name: displayName(product),
        sub: product.kind === ItemType.CARD ? cardNumberLabel(product.item.number, set.cards) : product.item.type && sealedTypeName(product.item.type),
        prices,
        price: prices.length ? Math.min(...prices.map((p) => p.price)) : undefined,
        placement: placed.get(product.item._id),
        image: product.kind === ItemType.CARD ? images.get(product.item.number) : undefined,
      };
    });
    // t is not read here, but names and types come from messages(): recompute them when the language changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, placed, set, images, variant, t]);

  const opened = useLatest(onOpened);
  useEffect(() => {
    if (!catalog || !openItem) return;
    const card = catalog.cards.find((c) => c._id === openItem);
    const sealed = catalog.sealed.find((s) => s._id === openItem);
    if (card) setViewing({ kind: ItemType.CARD, item: card });
    else if (sealed) setViewing({ kind: ItemType.SEALED, item: sealed });
    opened.current?.();
  }, [catalog, openItem, opened]);

  // Another set, kind, filter or order starts from the short grid again
  useEffect(() => setShowAll(false), [set._id, tab, filter, sort]);

  const counts = new Map(TABS.map((tab) => [tab, rows.filter((r) => matches(r.product, tab) && matchesFilter(r, filter)).length]));
  const inTab = rows.filter((r) => matches(r.product, tab));
  const filterOptions = FILTERS.map((f) => ({ value: f, label: `${t.database.filters[f]}${catalog ? ` ${inTab.filter((r) => matchesFilter(r, f)).length}` : ""}` }));
  // By number keeps the catalog's order; by value the most expensive first, unpriced last
  const filtered = inTab.filter((r) => matchesFilter(r, filter));
  const visible = sort === "value" ? [...filtered].sort((a, b) => (b.price ?? -1) - (a.price ?? -1)) : filtered;

  return (
    <div className="flex flex-col">
      <ChaseCards set={set} catalog={catalog} isOwned={(id) => !!placed.get(id)?.owned.length} onView={setViewing} />

      {/* What the user has of it and the sort, then the kind of product */}
      <div className="flex flex-none flex-col gap-2.5 py-3.5 lg:gap-3 lg:mt-6 lg:mb-5 lg:py-0 lg:pt-5 lg:border-t border-line">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div role="group" aria-label={t.database.show} className="-mx-4 px-4 overflow-x-auto no-scrollbar lg:mx-0 lg:px-0">
            <Segmented className="w-max bg-paper" options={filterOptions} value={filter} onChange={setFilter} />
          </div>
          <div className="flex gap-2.5">
            {variants.length > 1 && (
              <Select
                label={t.common.version}
                value={variant ?? "cheapest"}
                onChange={setVersion}
                options={[{ value: "cheapest" as Version, label: t.database.cheapestVersion }, ...variants.map((v) => ({ value: v as Version, label: variantName(v) ?? v }))]}
                className="flex-1 min-w-0 h-[38px] lg:flex-none lg:h-9 lg:w-[220px]"
              />
            )}
            <Select label={t.common.sort} value={sort} onChange={setSort} options={SORTS.map((s) => ({ value: s, label: t.database.sorts[s] }))} className="flex-1 min-w-0 h-[38px] lg:flex-none lg:h-9 lg:w-[200px]" />
          </div>
        </div>
        <div className="flex gap-1.5 lg:flex-wrap overflow-x-auto no-scrollbar -mx-4 px-4 lg:mx-0 lg:px-0">
          {TABS.map((value) => {
            const count = counts.get(value) ?? 0;
            return (
              <button
                key={value}
                type="button"
                disabled={!count && value !== "all"}
                onClick={() => setTab(value)}
                className={cn(
                  "flex flex-none items-center gap-1.5 lg:gap-2 h-[38px] lg:h-9 px-3 lg:px-3.5 rounded-full border text-[13px] font-medium cursor-pointer disabled:opacity-45 disabled:cursor-default",
                  value === tab ? "bg-fill text-on-fill border-fill" : "bg-paper text-ink border-line"
                )}
              >
                {tabLabel(value, t)}
                <span className="font-geist-mono font-normal text-[11px] lg:text-xs opacity-70">{catalog ? count : ""}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pb-5 lg:pb-10">
        {!catalog ? (
          <div className="py-16 text-sm text-center text-ink-muted">{t.database.loadingSet(set.name)}</div>
        ) : visible.length === 0 ? (
          <div className="p-[60px] text-[15px] text-center border-[1.5px] border-dashed border-line rounded-xl text-ink-muted">
            {filter === "all" ? t.database.noProducts(tab === "all" ? null : tabLabel(tab, t), set.name) : t.common.nothingHere}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:gap-4 xl:grid-cols-4 min-[1400px]:grid-cols-5">
            {visible.map((r, i) => (
              <ProductCard
                key={r.product.item._id}
                row={r}
                className={cn(!showAll && (i >= DESKTOP_PREVIEW ? "hidden" : i >= PHONE_PREVIEW && "max-lg:hidden"))}
                onView={() => setViewing(r.product)}
                onAdd={(destination) => setAdding({ product: r.product, destination })}
              />
            ))}
          </div>
        )}
        {catalog && !showAll && visible.length > PHONE_PREVIEW && (
          <div className={cn("flex justify-center mt-4 lg:mt-7", visible.length <= DESKTOP_PREVIEW && "lg:hidden")}>
            <button type="button" onClick={() => setShowAll(true)} className="h-11 px-5 text-sm font-medium border cursor-pointer border-line rounded-[10px] bg-paper">
              {t.database.showAll(visible.length)}
            </button>
          </div>
        )}
      </div>

      <ItemDetail
        target={viewing && catalog ? { context: "database", product: viewing, prices: catalog.prices, variant } : null}
        onClose={() => setViewing(null)}
        onAdd={(destination, variant) => {
          if (viewing) setAdding({ product: viewing, destination, variant });
          setViewing(null);
        }}
      />
      <AddItemModal
        set={set}
        catalog={catalog}
        product={adding?.product ?? null}
        destination={adding?.destination ?? "binder"}
        initialVariant={adding?.variant}
        onClose={() => setAdding(null)}
      />
    </div>
  );
};

const ProductCard = ({ row: r, className, onView, onAdd }: { row: Row; className?: string; onView: () => void; onAdd: (destination: Destination) => void }) => {
  const t = useT();
  const owned = r.placement?.owned.reduce((sum, o) => sum + o.quantity, 0) ?? 0;
  const wanted = !!r.placement?.wanted.length;
  // Where the user keeps it: the first binder that owns it, otherwise the first wishlist that wants it
  const first = r.placement?.owned[0];
  const where = first ? t.database.inList(first.binder, first.quantity) : wanted ? t.database.wantedIn(r.placement!.wanted[0]) : undefined;
  const cheapest = r.price !== undefined ? eur(r.price) : "—";
  return (
    <div className={cn("flex flex-col min-w-0 p-2 border lg:p-2.5 bg-paper border-line rounded-xl", className)}>
      <button type="button" aria-label={t.common.view(r.name)} onClick={onView} className={cn("relative aspect-[63/88] rounded-md lg:rounded-[7px] grid place-items-center overflow-hidden cursor-pointer", stripes)}>
        <span className="font-geist-mono text-[11px] lg:text-[10px] text-ink-muted">{r.product.kind === ItemType.CARD ? t.common.cardArt : t.common.productShot}</span>
        {r.image && <CardArt image={r.image} alt={r.name} />}
        {r.product.kind === ItemType.SEALED && r.product.item.path && <SealedArt path={r.product.item.path} alt={r.name} />}
        {owned > 0 && <span className="absolute top-1.5 left-1.5 lg:top-2 lg:left-2 text-[10px] lg:text-[11px] font-medium px-[7px] lg:px-2 py-0.5 lg:py-[3px] rounded-[10px] bg-fill text-on-fill">{t.database.ownedCount(owned)}</span>}
        {wanted && <span title={where} className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_2px] shadow-gold" />}
      </button>

      {/* Mobile */}
      <div className="lg:hidden">
        <div className="mt-2 text-[13px] font-medium truncate" title={r.name}>
          {r.name}
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className="font-geist-mono font-medium text-[13px]">{cheapest}</span>
          <EditButton type="button" aria-label={t.database.add(r.name)} onClick={() => onAdd("binder")} className="grid w-9 h-9 rounded-lg cursor-pointer place-items-center bg-fill text-on-fill">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M8 3v10M3 8h10" />
            </svg>
          </EditButton>
        </div>
      </div>

      {/* Desktop */}
      <div className="flex-col flex-1 hidden lg:flex">
        <div className="px-1 pt-2.5 pb-0.5">
          <div className="text-sm font-medium truncate" title={r.name}>
            {r.name}
          </div>
          <div className="text-xs truncate text-ink-muted mt-0.5">{r.sub}</div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-2 font-geist-mono text-xs text-ink-muted">
            {r.prices.length === 0 && <span>—</span>}
            {r.prices.map((p) => (
              <span key={p.language}>
                {p.language} <span className="font-medium text-ink">{eur(p.price)}</span>
              </span>
            ))}
          </div>
        </div>
        {where ? (
          <div className={cn("flex items-center gap-1.5 mt-auto pt-2.5 px-1 h-[42px] text-xs truncate", owned ? "text-gain" : "text-ink-muted")} title={where}>
            <span className={cn("flex-none w-1.5 h-1.5 rotate-45", owned ? "bg-current" : "bg-gold")} />
            <span className="truncate">{where}</span>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-1.5 mt-auto pt-2.5">
          <EditButton type="button" onClick={() => onAdd("binder")} className="h-8 rounded-[7px] bg-fill text-on-fill text-xs font-medium cursor-pointer whitespace-nowrap">
            {t.database.plusBinder}
          </EditButton>
          <EditButton type="button" onClick={() => onAdd("wishlist")} className="h-8 rounded-[7px] border border-line text-xs font-medium cursor-pointer whitespace-nowrap hover:bg-chip">
            {t.database.plusWishlist}
          </EditButton>
        </div>
        )}
      </div>
    </div>
  );
};

export default SetItems;
