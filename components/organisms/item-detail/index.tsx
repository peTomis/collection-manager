import { useOffline, useReadOnly } from "@/lib/offline";
import EditButton from "@/components/atoms/edit-button";
// Libraries
import { useState } from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";

// Components
import Segmented from "@/components/atoms/segmented";
import Select from "@/components/atoms/select";
import CardArt from "@/components/atoms/card-art";
import SealedArt from "@/components/atoms/sealed-art";
import { ConfirmModal } from "@/components/atoms/modal";
import { buttonClass } from "@/components/atoms/button";
import Stepper from "@/components/atoms/stepper";
import AreaChart from "@/components/atoms/area-chart";
import TargetSuggestions from "@/components/atoms/target-suggestions";
import { useSetUnlink } from "@/components/organisms/set-unlink";
import { useAcquire } from "@/components/organisms/use-acquire";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { changeBinderItemQuantity, deleteBinderItem, moveBinderItem } from "@/redux/slices/binders";
import { deleteWishlistItem, setWishlistItemTarget } from "@/redux/slices/wishlists";
import { BinderItem, Card, CardVariant, CardVariantType, HistoricPrice, ItemType, ListedOffer, Sealed, SealedVariant, VersionOffers, WishlistItem } from "@/types/mongodb";
import { Product, displayName, historicPriceKey, priceKey } from "@/containers/database/use-set-catalog";
import type { Destination } from "@/containers/database/components/add-item-modal";
import { dailyPrices, getPastPrice, getPrice, PricePeriod } from "@/lib/prices";
import { cardNumberLabel, intoBinderError, isOwned, languageName, parseTarget, sealedTypeName, variantName as versionName } from "@/lib/items";
import { useCardInfo, useSetImages } from "@/lib/tcgdex";
import { fontVariables } from "@/lib/fonts";
import { change, deltaColor, eur, pct, signedEur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useListings, useOffers, useVersionPrices } from "./use-item-detail";
import { Supply, supplyTrend } from "@/lib/supply";
import { SwipeHandlers, useSwipeToClose } from "@/lib/use-swipe-to-close";
import { intlLocale, useT } from "@/lib/i18n";

// Where the detail was opened from decides its actions
export type ItemDetailTarget =
  | { context: "binder"; item: BinderItem }
  | { context: "wishlist"; item: WishlistItem }
  // variant: the card version the database grid prices, opened first when it has a price
  | { context: "database"; product: Product; prices: Map<string, HistoricPrice>; variant?: CardVariantType };

interface ItemDetailProps {
  target: ItemDetailTarget | null;
  onClose: () => void;
  // Database only: continue in the add dialog with the version picked here
  onAdd?: (destination: Destination, variantIndex: number) => void;
}

const PERIODS: PricePeriod[] = ["1d", "1w", "1m", "1y"];

type Variant = CardVariant | SealedVariant;

type Tab = "overview" | "offers" | "photos";

const TABS: Tab[] = ["overview", "offers", "photos"];

const targetKey = (t: ItemDetailTarget) => (t.context === "database" ? `database|${t.product.item._id}` : `${t.context}|${t.item._id}`);

// Card or sealed product with its price history, listings and other versions.
// Desktop: a centered modal. Mobile: a bottom sheet.
const ItemDetail = ({ target, onClose, onAdd }: ItemDetailProps) => {
  const { sheet, handlers } = useSwipeToClose(onClose);
  return (
    <DialogPrimitive.Root open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[rgba(29,27,24,.4)] dark:bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          ref={sheet}
          aria-describedby={undefined}
          className={cn(
            fontVariables,
            "fixed z-50 flex flex-col font-geist text-ink bg-paper overflow-hidden outline-none",
            "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-[22px] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom",
            "lg:inset-x-auto lg:bottom-auto lg:top-16 lg:left-1/2 lg:-translate-x-1/2 lg:w-[1000px] lg:max-w-[calc(100vw-48px)] lg:max-h-[calc(100dvh-96px)] lg:rounded-[18px]",
            "lg:shadow-[0_40px_80px_-20px_rgba(29,27,24,.5)] lg:data-[state=open]:slide-in-from-bottom-0 lg:data-[state=open]:fade-in-0 lg:data-[state=open]:zoom-in-95",
          )}
        >
          {target && <Detail key={targetKey(target)} target={target} onClose={onClose} onAdd={onAdd} swipe={handlers} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

const Detail = ({ target, onClose, onAdd, swipe }: { target: ItemDetailTarget; onClose: () => void; onAdd?: ItemDetailProps["onAdd"]; swipe: SwipeHandlers }) => {
  const kind = target.context === "database" ? target.product.kind : target.item.type;
  const item: Card | Sealed = target.context === "database" ? target.product.item : target.item.item;
  const variants: Variant[] = item.variants ?? [];
  const keyOf = (v: Variant) => priceKey(item._id, v.language, "type" in v ? v.type : undefined);

  const user = useSelector((state) => state.user.user);
  const { sets } = useSelector((state) => state.sets);
  const t = useT();
  const periods = PERIODS.map((p) => ({ value: p, label: t.detail.periods[p] }));
  const versions = useVersionPrices(user, kind, item, target.context === "database" ? target.prices : undefined);

  // Binders and wishlists hold one version; any version can be looked at, and the price, chart and offers follow it.
  // The database starts from the first version with a price, of the variant its grid shows when there is one.
  const heldKey = target.context === "database" ? undefined : target.item.historicPrice && historicPriceKey(target.item.historicPrice);
  const [browsedKey, setBrowsedKey] = useState<string | undefined>(() => {
    if (target.context !== "database") return heldKey;
    const priced = variants.filter((v) => target.prices.has(keyOf(v)));
    const first = priced.find((v) => "type" in v && v.type === target.variant) ?? priced[0] ?? variants[0];
    return first && keyOf(first);
  });
  const [period, setPeriod] = useState<PricePeriod>("1m");
  const [tab, setTab] = useState<Tab>("overview");

  const historicPrice: HistoricPrice | undefined = target.context !== "database" && browsedKey === heldKey ? target.item.historicPrice : browsedKey ? versions.get(browsedKey) : undefined;
  const currentKey = browsedKey;
  const currentVariant = variants.find((v) => keyOf(v) === currentKey);
  const variantIndex = Math.max(0, variants.findIndex((v) => keyOf(v) === currentKey));

  const set = sets.find((s) => s._id === item.set);
  const isCard = kind === ItemType.CARD;
  const number = isCard ? (item as Card).number : undefined;
  const images = useSetImages(isCard ? set?.tcgdex || undefined : undefined);
  const image = number !== undefined ? images.get(number) : undefined;
  const info = useCardInfo(isCard ? set?.tcgdex || undefined : undefined, number);
  const listings = useListings(user, kind, historicPrice);
  const offers = useOffers(kind, historicPrice);

  const name = displayName({ kind, item } as Product);
  const year = set?.releasedAt ? new Date(set.releasedAt).getFullYear() : undefined;
  const numberLabel = number !== undefined ? cardNumberLabel(number, set?.cards) : undefined;
  const setLine = [set?.name, numberLabel, year].filter(Boolean).join(" · ");
  // The phone summary is shorter: no year
  const phoneSetLine = [set?.name, numberLabel].filter(Boolean).join(" · ");

  const sealedType = sealedTypeName((item as Sealed).type ?? "Sealed");
  const variantName = (v: Variant) => ("type" in v ? versionName(v.type) : sealedType);
  const versionLabel = (v: Variant) => `${variantName(v)} · ${v.language.toUpperCase()}`;
  const chips = [currentVariant && variantName(currentVariant), currentVariant && languageName(currentVariant.language), !isCard && t.common.sealed].filter(Boolean) as string[];
  // On a phone the version is in the picker below, so a card's chips say what it is: rarity, stage and type (or Trainer, Energy)
  const phoneChips = isCard
    ? ([info.rarity, info.stage, ...(info.types ?? (info.category && info.category !== "Pokemon" ? [info.category] : []))].filter(Boolean) as string[])
    : chips;

  // Price and its move over the selected period
  const price = historicPrice ? getPrice(historicPrice) : 0;
  const past = historicPrice ? getPastPrice(historicPrice, period) : 0;
  const delta = price - past;
  // One price a day over the period, ending today, so each point has its day
  const points = historicPrice ? dailyPrices(historicPrice, PERIOD_DAYS[period]) : [];

  const facts: { k: string; v: string }[] = [
    { k: t.detail.facts.set, v: set?.name ?? "—" },
    ...(isCard
      ? [
          { k: t.detail.facts.number, v: numberLabel ?? "—" },
          ...(info.rarity ? [{ k: t.detail.facts.rarity, v: info.rarity }] : []),
          ...(info.illustrator ? [{ k: t.detail.facts.illustrator, v: info.illustrator }] : []),
        ]
      : [{ k: t.detail.facts.product, v: sealedType }]),
    ...(set?.releasedAt ? [{ k: t.detail.facts.released, v: new Date(set.releasedAt).toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" }) }] : []),
    ...(target.context === "binder" ? [{ k: t.common.value, v: isOwned(target.item) ? `${eur(price * target.item.quantity)} · ×${target.item.quantity}` : t.common.missing }] : []),
  ];

  const { binders } = useSelector((state) => state.binders);
  const { wishlists } = useSelector((state) => state.wishlists);

  // Where the user keeps this item, any version: owned copies per binder and the wishlists that want it
  const ownedHere = binders.flatMap((b) => b.items.filter((i) => i.item?._id === item._id && isOwned(i) && i.historicPrice).map((i) => ({ binder: b, item: i })));
  const wantedHere = wishlists.filter((w) => (w.items ?? []).some((i) => i.item?._id === item._id));
  const ownedByVersion = new Map<string, number>();
  for (const o of ownedHere) {
    const key = historicPriceKey(o.item.historicPrice);
    ownedByVersion.set(key, (ownedByVersion.get(key) ?? 0) + o.item.quantity);
  }
  const versionOf = (hp: HistoricPrice) => {
    const v = variants.find((v) => keyOf(v) === historicPriceKey(hp));
    return v ? versionLabel(v) : hp.language.toUpperCase();
  };

  // Every version with its price, in the item's order
  const versionRows = variants.map((v) => {
    const key = keyOf(v);
    const hp = key === heldKey && target.context !== "database" ? target.item.historicPrice : versions.get(key);
    return { key, label: versionLabel(v), price: hp ? getPrice(hp) : undefined, owned: ownedByVersion.get(key) ?? 0 };
  });
  const held = variants.find((v) => keyOf(v) === heldKey);
  const browsingNote =
    held && browsedKey !== heldKey ? (target.context === "binder" ? t.detail.browsingBinder(versionLabel(held)) : t.detail.browsingWishlist(versionLabel(held))) : undefined;
  const supply = supplyTrend(listings ?? []);
  const crumb =
    target.context === "binder"
      ? [t.nav.binders, binders.find((b) => b._id === target.item.binder)?.name, number !== undefined && cardNumberLabel(number)].filter(Boolean).join(" / ")
      : target.context === "wishlist"
        ? [t.nav.wishlists, wishlists.find((w) => w._id === target.item.wishlist)?.name].filter(Boolean).join(" / ")
        : [t.nav.database, set?.name].filter(Boolean).join(" / ");

  // The art opens the shown version on Cardmarket
  const cardmarketUrl = [historicPrice?.url, currentVariant?.url].find((u) => u?.startsWith("https://"));

  const art = (className: string) => {
    const artClass = cn("relative aspect-[63/88] grid place-items-center overflow-hidden bg-[repeating-linear-gradient(135deg,var(--cm-pocket-a)_0_7px,var(--cm-pocket-b)_7px_14px)]", className);
    const content = (
      <>
        <span className="font-geist-mono text-[11px] text-ink-muted">{isCard ? t.common.cardArt : t.common.productShot}</span>
        {image && <CardArt image={image} alt={name} />}
        {!isCard && (item as Sealed).path && <SealedArt path={(item as Sealed).path!} alt={name} />}
      </>
    );
    return cardmarketUrl ? (
      <a href={cardmarketUrl} target="_blank" rel="noopener noreferrer" title={t.detail.openOnCardmarket} className={cn(artClass, "cursor-pointer transition-opacity hover:opacity-90")}>
        {content}
      </a>
    ) : (
      <div className={artClass}>{content}</div>
    );
  };

  const chipList = (className: string, list = chips) => (
    <div className={cn("flex flex-wrap gap-1 lg:gap-1.5", className)}>
      {list.map((c) => (
        <span key={c} className="flex items-center h-[22px] lg:h-[26px] px-2 lg:px-2.5 rounded-full border border-line bg-paper text-[11px] lg:text-xs font-medium">
          {c}
        </span>
      ))}
    </div>
  );

  const factList = (className: string) => (
    <div className={cn("flex flex-col", className)}>
      {facts.map((f) => (
        <div key={f.k} className="flex justify-between gap-3 py-2.5 lg:py-[9px] border-t border-line text-[13px]">
          <span className="flex-none text-ink-muted">{f.k}</span>
          <span className="font-geist-mono text-right text-[13px] lg:text-xs">{f.v}</span>
        </div>
      ))}
    </div>
  );

  const priceChange = (
    <span className={cn("font-geist-mono font-medium whitespace-nowrap text-xs lg:text-sm", deltaColor(delta))}>
      {signedEur(delta)} · {pct(change(price, past))} {t.detail.periods[period]}
    </span>
  );

  return (
    <>
      <DialogPrimitive.Title className="sr-only">{name}</DialogPrimitive.Title>

      {/* Header: on mobile, the grab area of the sheet */}
      <div {...swipe} className="flex-none touch-none lg:touch-auto">
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden">
          <span className="w-10 h-[5px] rounded-full bg-line" />
        </div>
        <div className="flex flex-none items-center gap-2 lg:gap-3 h-11 lg:h-auto px-4 lg:py-4 lg:pl-7 lg:pr-5 lg:border-b border-line">
          <span className="flex-1 min-w-0 truncate text-xs lg:flex-none lg:text-[13px] text-ink-muted">{crumb}</span>
          {target.context === "binder" &&
            (isOwned(target.item) ? (
              <span className="hidden lg:flex items-center gap-1.5 h-[26px] px-2.5 rounded-full bg-[color-mix(in_oklch,var(--cm-gain)_12%,transparent)] text-gain text-xs font-medium">
                <span className="w-[7px] h-[7px] rotate-45 bg-current" />
                {t.detail.inBinder(target.item.quantity)}
              </span>
            ) : (
              <span className="hidden lg:flex items-center h-[26px] px-2.5 rounded-full border border-dashed border-line text-ink-muted text-xs font-medium">{t.common.missing}</span>
            ))}
          {/* Desktop only: the mobile sheet is dragged down to close */}
          <DialogPrimitive.Close aria-label={t.common.close} className="hidden lg:grid w-9 h-9 ml-auto place-items-center border border-line rounded-lg text-lg cursor-pointer hover:bg-chip">
            ×
          </DialogPrimitive.Close>
        </div>
      </div>

      {/* Cards only: the scraper collects listings for cards */}
      {isCard && (
        <div role="tablist" aria-label={t.detail.tabList} className="flex flex-none gap-5 px-4 lg:px-7 border-b border-line">
          {TABS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={cn(
                "-mb-px py-2.5 border-b-2 text-[13px] font-medium cursor-pointer",
                tab === value ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {t.detail.tabs[value]}
              {value === "offers" && offers && offers !== "unavailable" && <span className="ml-1.5 font-geist-mono text-xs text-ink-muted">{offers.listed.length}</span>}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="hidden p-7 border-r lg:block border-line bg-canvas">
            {/* Stays in view while the tab beside it scrolls; the aside still stretches, so its border and background run the full height */}
            <div className="sticky top-7">
              {art("rounded-[10px] shadow-[0_12px_30px_-12px_rgba(29,27,24,.35)]")}
              {chipList("mt-[18px]")}
              {factList("mt-[22px]")}
            </div>
          </aside>

          {tab === "offers" ? (
            <div role="tabpanel" aria-label={t.detail.tabs.offers} className="min-w-0 px-4 pt-4 lg:px-7 lg:pt-[26px]">
              <Offers offers={historicPrice ? offers : { seenAt: null, listed: [], gone: [] }} cardmarketUrl={cardmarketUrl} />
              <div className="h-4 lg:h-6" />
            </div>
          ) : tab === "photos" ? (
            // The listings' photos: kept by the scraper, not shown here yet
            <div role="tabpanel" aria-label={t.detail.tabs.photos} className="min-w-0 px-4 pt-4 lg:px-7 lg:pt-[26px]">
              <div className="py-6 text-sm text-ink-muted">{t.detail.photosSoon}</div>
            </div>
          ) : (
            <div className="min-w-0 px-4 pt-1 lg:px-7 lg:pt-[26px]">
              {/* Mobile summary */}
              <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3.5 lg:hidden">
                {art("rounded-[7px] shadow-[0_8px_20px_-10px_rgba(29,27,24,.35)]")}
                <div className="min-w-0">
                  <div className="text-xs text-ink-muted">{phoneSetLine}</div>
                  <div className="font-display font-semibold text-2xl leading-[1.1] tracking-[-0.02em] mt-1">{name}</div>
                  {chipList("mt-2", phoneChips)}
                  <div className="font-display font-medium text-[26px] leading-none tracking-[-0.02em] mt-3">{historicPrice ? eur(price) : "—"}</div>
                  {historicPrice && <div className="mt-1">{priceChange}</div>}
                </div>
              </div>
              <VersionPicker rows={versionRows} value={browsedKey} onChange={setBrowsedKey} note={browsingNote} className="mt-4 lg:hidden" />

              {/* Desktop summary */}
              <div className="hidden lg:block">
                <div className="flex items-center gap-2 text-[13px] text-ink-muted">
                  <span className={cn("w-2 h-2 rounded-full", isCard ? "bg-gold" : "bg-iris")} />
                  {setLine}
                </div>
                <h3 className="mt-1.5 font-display font-semibold text-4xl leading-[1.05] tracking-[-0.03em]">{name}</h3>
                <VersionPicker rows={versionRows} value={browsedKey} onChange={setBrowsedKey} note={browsingNote} className="mt-4" />
                <div className="flex items-end justify-between gap-5 mt-[18px]">
                  <div>
                    <div className="text-xs font-medium text-ink-muted">{t.detail.currentPrice}</div>
                    <div className="flex items-baseline gap-3 mt-1">
                      <span className="font-display font-medium text-[40px] leading-none tracking-[-0.03em]">{historicPrice ? eur(price) : "—"}</span>
                      {historicPrice && priceChange}
                    </div>
                  </div>
                  <Segmented mono options={periods} value={period} onChange={setPeriod} />
                </div>
              </div>

              <PriceChart points={points} gain={delta >= 0} />
              <Segmented className="grid grid-cols-4 mt-2.5 lg:hidden" mono options={periods} value={period} onChange={setPeriod} />

              <div className="grid gap-4 lg:gap-7 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] mt-[18px] lg:mt-[22px] lg:pt-5 lg:border-t border-line">
                <Listings prices={listings} supply={supply} />
                <div className="flex flex-col gap-4">
                  {supply && <SupplySignal supply={supply} priceChange={historicPrice ? change(price, getPastPrice(historicPrice, "1m")) : 0} />}
                  <div>
                    <span className={sectionLabel}>{t.detail.inCollection}</span>
                    <div className="mt-2 text-[13px]">
                      {ownedHere.length === 0 ? (
                        <div className="py-[9px] border-t border-chip text-ink-muted">{t.detail.notInBinders}</div>
                      ) : (
                        ownedHere.map((o) => (
                          <div key={o.item._id} className="flex justify-between gap-3 py-[9px] border-t border-chip">
                            <span className="flex items-center min-w-0 gap-2">
                              <span className="flex-none w-[7px] h-[7px] rounded-full bg-gold" />
                              <span className="truncate">{o.binder.name}</span>
                            </span>
                            <span className="font-geist-mono text-xs whitespace-nowrap">
                              ×{o.item.quantity} · {versionOf(o.item.historicPrice)}
                            </span>
                          </div>
                        ))
                      )}
                      <div className="flex justify-between gap-3 py-[9px] border-t border-chip">
                        <span className="text-ink-muted">{t.nav.wishlists}</span>
                        <span className="text-right truncate">{wantedHere.length ? wantedHere.map((w) => w.name).join(", ") : <span className="text-ink-muted">{t.detail.notOnAny}</span>}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {factList("mt-3.5 lg:hidden")}
              <div className="h-4 lg:h-6" />
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex-none px-4 pt-3.5 pb-7 lg:py-4 lg:pl-7 lg:pr-5 border-t border-line bg-paper lg:bg-canvas">
        {target.context === "binder" && <BinderActions item={target.item} onClose={onClose} />}
        {target.context === "wishlist" && <WishlistActions item={target.item} price={price} onClose={onClose} />}
        {target.context === "database" && (
          <DatabaseActions
            label={currentVariant ? versionLabel(currentVariant) : undefined}
            price={historicPrice ? getPrice(historicPrice) : undefined}
            onAdd={(d) => onAdd?.(d, variantIndex)}
          />
        )}
      </div>
    </>
  );
};

const DAY_MS = 24 * 60 * 60 * 1000;
// Days each period of the price chart covers, today included
const PERIOD_DAYS: Record<PricePeriod, number> = { "1d": 2, "1w": 7, "1m": 30, "1y": 365 };

const PriceChart = ({ points, gain }: { points: number[]; gain: boolean }) => {
  const t = useT();
  if (points.length < 2) {
    return <div className="grid h-[130px] lg:h-[190px] mt-4 lg:mt-[18px] place-items-center text-sm text-ink-muted">{t.common.notEnoughHistory}</div>;
  }
  const today = Date.now();
  const dates = points.map((_, i) => today - (points.length - 1 - i) * DAY_MS);
  return (
    <AreaChart points={points} dates={dates} tone={gain ? "gain" : "loss"} guides={[1 / 3, 2 / 3]} className="h-[130px] lg:h-[190px] mt-4 lg:mt-[18px]">
      <div className="absolute top-0 left-0 hidden lg:block font-geist-mono text-[11px] text-ink-muted">{t.detail.highLow(eur(Math.max(...points)), eur(Math.min(...points)))}</div>
    </AreaChart>
  );
};

// The versions of the item, with their price and how many the user owns: picking one shows it
const VersionPicker = ({
  rows,
  value,
  onChange,
  note,
  className,
}: {
  rows: { key: string; label: string; price?: number; owned: number }[];
  value?: string;
  onChange: (key: string) => void;
  note?: string;
  className?: string;
}) => {
  const t = useT();
  if (rows.length < 2 && !note) return null;
  return (
    <div className={className}>
      <div id="detail-versions" className="text-xs font-medium text-ink-muted">
        {t.detail.version}
      </div>
      <div role="radiogroup" aria-labelledby="detail-versions" className="flex flex-wrap gap-1.5 mt-2">
        {rows.map((r) => {
          const checked = r.key === value;
          return (
            <button
              key={r.key}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(r.key)}
              className={cn(
                "flex flex-col items-start min-w-[112px] px-3 py-2 rounded-[9px] border text-left cursor-pointer",
                checked ? "bg-fill text-on-fill border-fill" : "bg-paper text-ink border-line hover:bg-chip"
              )}
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
                {r.label}
                {r.owned > 0 && <span className={cn("font-geist-mono text-[11px] px-1 rounded-[3px]", checked ? "bg-on-fill/15" : "bg-chip")}>×{r.owned}</span>}
              </span>
              <span className={cn("font-geist-mono text-xs mt-0.5", checked ? "text-on-fill/80" : "text-ink-muted")}>{r.price !== undefined ? eur(r.price) : t.detail.noPrice}</span>
            </button>
          );
        })}
      </div>
      {note && <p className="mt-2 text-[13px] text-ink-muted">{note}</p>}
    </div>
  );
};

// Listings available each day of the last 30 with a price record
const Listings = ({ prices, supply }: { prices: { items: number; timestamp: number }[] | null; supply: Supply | null }) => {
  const t = useT();
  const days = supply?.days ?? [];
  const max = Math.max(1, ...days.map((d) => d.items));
  const labels = days.length > 1 ? [0, 0.25, 0.5, 0.75].map((f) => day(days[Math.round(f * (days.length - 1))].timestamp)).concat(t.common.today) : [];
  const lastColor = supply?.state === "thinning" ? "bg-loss" : supply?.state === "growing" ? "bg-gain" : "bg-chart";

  return (
    <div className="p-3.5 border lg:p-0 border-line rounded-xl lg:border-0 lg:rounded-none">
      <div className="flex items-baseline justify-between">
        <span className={sectionLabel}>{t.detail.listings}</span>
        <span className="font-geist-mono text-xs text-ink-muted">{supply && days.length > 1 ? `${supply.from} → ${supply.to}` : t.detail.last30Days}</span>
      </div>
      {prices === null ? (
        <div className="py-6 text-sm text-ink-muted">{t.common.loading}</div>
      ) : days.length === 0 ? (
        <div className="py-6 text-sm text-ink-muted">{t.detail.noListings}</div>
      ) : (
        <>
          <div className="flex items-end gap-[2px] h-14 lg:h-[72px] mt-3">
            {days.map((d, i) => (
              <div
                key={d.timestamp}
                title={t.detail.listedOn(d.items, day(d.timestamp))}
                className={cn("flex-1 rounded-t-[2px]", i === days.length - 1 ? lastColor : "bg-ink-muted/35")}
                style={{ height: `${Math.max(4, Math.round((d.items / max) * 100))}%` }}
              />
            ))}
          </div>
          <div className="flex justify-between mt-1.5 font-geist-mono text-[10px] lg:text-[11px] text-ink-muted">
            {labels.map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

// What the listings' move means: fewer copies for sale, more choice, or nothing to note
const SupplySignal = ({ supply, priceChange }: { supply: Supply; priceChange: number }) => {
  const t = useT();
  if (supply.days.length < 2) return null;
  const counts = t.detail.supplyCounts(supply.to, supply.from, pct(supply.change * 100));
  if (supply.state === "steady")
    return (
      <p className="text-[13px] leading-[1.45] text-ink-muted">
        <span className="font-medium text-ink">{t.detail.supplySteady}</span> {counts}
      </p>
    );
  const thinning = supply.state === "thinning";
  return (
    <div className={cn("flex gap-3 p-3 rounded-[10px]", thinning ? "bg-[color-mix(in_oklch,var(--cm-loss)_10%,transparent)]" : "bg-[color-mix(in_oklch,var(--cm-gain)_10%,transparent)]")}>
      <span className={cn("flex-none w-2 h-2 mt-1.5 rotate-45", thinning ? "bg-loss" : "bg-gain")} />
      <div>
        <div className="text-sm font-semibold">{thinning ? t.detail.supplyThinning : t.detail.supplyGrowing}</div>
        <p className="mt-0.5 text-[13px] leading-[1.45] text-ink-muted">
          {counts} {thinning ? t.detail.thinningText(pct(priceChange)) : t.detail.growingText}
        </p>
      </div>
    </div>
  );
};

const day = (time: number) => new Date(time).toLocaleDateString(intlLocale(), { day: "numeric", month: "short" });
const sectionLabel = "font-geist-mono font-medium text-[11px] lg:text-xs tracking-[.08em] uppercase text-ink-muted";

// The listings on Cardmarket at the last scrape, cheapest first, then those gone in the 30 days before it (most likely sold)
const Offers = ({ offers, cardmarketUrl }: { offers: VersionOffers | "unavailable" | null; cardmarketUrl?: string }) => {
  const offline = useOffline();
  const t = useT();
  if (offers === null) return <div className="py-6 text-sm text-ink-muted">{t.common.loading}</div>;
  if (offers === "unavailable") return <div className="py-6 text-sm text-ink-muted">{offline ? t.detail.offersOffline : t.detail.offersFailed}</div>;
  if (offers.seenAt === null) return <div className="py-6 text-sm text-ink-muted">{t.detail.noOffers}</div>;

  const lowest = offers.listed[0]?.price;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className={sectionLabel}>{t.detail.onCardmarket}</span>
        <span className="text-xs text-ink-muted">
          {t.detail.asOf(day(offers.seenAt), new Date(offers.seenAt).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit" }))}
          {cardmarketUrl && (
            <>
              {" · "}
              <a href={cardmarketUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">
                {t.detail.openOnCardmarket}
              </a>
            </>
          )}
        </span>
      </div>
      <div className="flex gap-5 lg:gap-7 mt-2.5 lg:mt-3">
        <div>
          <div className="text-[11px] lg:text-xs text-ink-muted">{t.detail.listed}</div>
          <div className="font-display font-medium text-[26px] lg:text-[30px] leading-[1.1] tracking-[-0.02em]">{offers.listed.length}</div>
        </div>
        {lowest !== undefined && (
          <div>
            <div className="text-[11px] lg:text-xs text-ink-muted">{t.detail.lowest}</div>
            <div className="font-display font-medium text-[26px] lg:text-[30px] leading-[1.1] tracking-[-0.02em]">{eur(lowest)}</div>
          </div>
        )}
        <div>
          <div className="text-[11px] lg:text-xs text-ink-muted">{t.detail.gone}</div>
          <div className="font-display font-medium text-[26px] lg:text-[30px] leading-[1.1] tracking-[-0.02em] text-ink-muted">{offers.gone.length}</div>
        </div>
      </div>

      <div className="mt-[18px] lg:mt-[22px]">
        {offers.listed.length === 0 ? (
          <div className="py-3 text-sm border-t text-ink-muted border-chip">{t.detail.noneListed}</div>
        ) : (
          offers.listed.map((o) => <OfferRow key={o.article} offer={o} when={t.detail.since(day(o.firstSeenAt))} />)
        )}
      </div>

      {offers.gone.length > 0 && (
        <div className="mt-[18px] lg:mt-[22px]">
          <span className={sectionLabel}>{t.detail.noLongerListed}</span>
          <div className="mt-2">
            {offers.gone.map((o) => (
              <OfferRow key={o.article} offer={o} when={t.detail.lastSeen(day(o.lastSeenAt))} muted />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const OfferRow = ({ offer, when, muted }: { offer: ListedOffer; when: string; muted?: boolean }) => {
  const t = useT();
  const repriced = offer.firstPrice !== undefined && offer.firstPrice !== offer.price;
  // What the listing claimed before: each earlier comment held until the next one replaced it
  const history = offer.comments ?? [];
  const earlier = history.slice(0, -1).map((c, i) => ({ text: c.text, until: history[i + 1].timestamp }));
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)_auto] lg:grid-cols-[104px_minmax(0,1fr)_auto] gap-3.5 items-start py-[9px] border-t border-chip text-[13px]">
      <div className={cn("font-geist-mono font-medium whitespace-nowrap", muted && "text-ink-muted")}>
        {eur(offer.price)}
        {repriced && <div className="font-normal text-[11px] text-ink-muted line-through">{eur(offer.firstPrice)}</div>}
      </div>
      <div className="min-w-0">
        <div className={cn("leading-[1.3] break-words", !offer.comment && "text-ink-muted")}>{offer.comment || t.detail.noComment}</div>
        {earlier.map((c) => (
          <div key={c.until} className="mt-0.5 text-xs leading-[1.3] break-words text-ink-muted">
            <span className="line-through">{c.text || t.detail.noComment}</span> · {t.detail.until(day(c.until))}
          </div>
        ))}
        <div className="mt-0.5 text-xs truncate text-ink-muted">{offer.seller}</div>
      </div>
      <div className="flex flex-col items-end gap-0.5 font-geist-mono text-[11px] text-ink-muted whitespace-nowrap">
        <span>{when}</span>
      </div>
    </div>
  );
};

const fieldClass = "flex items-center gap-2 h-12 lg:h-[38px] px-3 border border-line rounded-[10px] lg:rounded-[9px] bg-paper text-sm lg:text-[13px]";

// Mark it owned or missing, change the quantity, move the item to another binder or remove it
const BinderActions = ({ item, onClose }: { item: BinderItem; onClose: () => void }) => {
  const readOnly = useReadOnly();
  const [quantity, setQuantity] = useState(item.quantity);
  const [owned, setOwned] = useState(isOwned(item));
  const [removing, setRemoving] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { binders } = useSelector((state) => state.binders);
  const user = useSelector((state) => state.user.user) ?? "";
  const dispatch = useDispatch();
  const setUnlink = useSetUnlink();
  const t = useT();

  const binder = binders.find((b) => b._id === item.binder);
  const destinations = binders.filter((b) => b._id !== item.binder);

  const changed = quantity !== item.quantity || owned !== isOwned(item);

  const save = () => {
    if (!user || !changed) return;
    dispatch(changeBinderItemQuantity(user, { ...item, quantity, owned, item: item.item._id, historicPrice: item.historicPrice?._id }));
    onClose();
  };

  // To the other binder as it's set here (merging with the same version there), in one step: the panel only closes once it moved
  const move = (binderId: string) => {
    const destination = destinations.find((b) => b._id === binderId);
    if (!user || !destination || moving) return;
    const send = async () => {
      setMoving(true);
      setError(null);
      const result = await dispatch(moveBinderItem(user, item, destination._id, quantity, owned));
      setMoving(false);
      if (result === "moved") return onClose();
      setError(intoBinderError(result, destination.name));
    };
    // The same version is already there: it merges, whatever the binder takes
    if (destination.items.some((i) => i.historicPrice?._id === item.historicPrice?._id)) return send();
    // Set binders only take cards of their set: anything else asks to remove the set first
    setUnlink.guard(destination, item.type, item.item, send);
  };

  if (readOnly) return <p className="text-sm text-ink-muted">{t.detail.readOnly}</p>;

  return (
    <>
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-3.5">
        <div className="flex items-center justify-between gap-3.5">
          <button type="button" role="switch" aria-checked={owned} onClick={() => setOwned(!owned)} className="flex items-center gap-2.5 text-sm lg:text-[13px] font-medium cursor-pointer">
            <span className={cn("relative w-10 h-6 rounded-full transition-colors", owned ? "bg-gain" : "bg-line")}>
              <span className={cn("absolute top-[3px] w-[18px] h-[18px] rounded-full bg-paper shadow-sm transition-[left]", owned ? "left-[19px]" : "left-[3px]")} />
            </span>
            {t.common.owned}
          </button>
          <span className="flex items-center gap-2.5 lg:ml-2">
            <span className={cn("text-sm lg:text-[13px] text-ink-muted", !owned && "opacity-40")}>{t.common.quantity}</span>
            <Stepper value={quantity} onChange={setQuantity} disabled={!owned} />
          </span>
        </div>
        <div className="grid grid-cols-[auto_1fr_2fr] gap-2 lg:flex lg:ml-auto">
          <button type="button" className={buttonClass("remove", "lg")} onClick={() => setRemoving(true)}>
            {t.common.remove}
          </button>
          {destinations.length > 0 && (
            <label className={cn(buttonClass("secondary", "lg"), "relative flex items-center justify-center")}>
              {t.detail.moveTo}
              <select aria-label={t.detail.moveToBinder} value="" disabled={moving} onChange={(e) => move(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer">
                <option value="" disabled>
                  {t.detail.moveTo}
                </option>
                {destinations.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className={cn(buttonClass("primary", "lg"), destinations.length === 0 && "col-span-2")} disabled={!changed || moving} onClick={save}>
            {t.common.save}
          </button>
        </div>
      </div>
      {(moving || error) && <p className={cn("mt-2.5 text-[13px]", error ? "text-loss" : "text-ink-muted")}>{error ?? t.common.moving}</p>}
      <ConfirmModal
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          if (!user) return;
          dispatch(deleteBinderItem(user, item.binder, item._id));
          onClose();
        }}
        title={t.detail.removeItem}
        description={t.detail.removeDescription(item.item?.name, binder?.name)}
        confirmLabel={t.common.remove}
      />
      {setUnlink.modal}
    </>
  );
};

// Set the target price, remove the item, or move it into a binder once bought
const WishlistActions = ({ item, price, onClose }: { item: WishlistItem; price: number; onClose: () => void }) => {
  const readOnly = useReadOnly();
  const [value, setValue] = useState(item.target !== undefined ? String(item.target) : "");
  const user = useSelector((state) => state.user.user) ?? "";
  const dispatch = useDispatch();
  const { choices, selected, linked, setBinderId, acquire, moving, error, modal } = useAcquire(item);
  const t = useT();

  const target = parseTarget(value);
  const changed = target !== null && target !== item.target;
  const gap = target != null && price > 0 ? (price <= target ? t.wishlists.belowTarget(eur(target - price)) : t.wishlists.aboveTarget(eur(price - target))) : undefined;
  // A linked wishlist's items go to its binder without asking, unless it is a set binder that can't take them
  const binder = linked ?? selected;

  const save = () => {
    if (!user || !changed) return;
    dispatch(setWishlistItemTarget(user, item, target));
    onClose();
  };

  const remove = () => {
    if (!user) return;
    dispatch(deleteWishlistItem(user, item.wishlist, item._id));
    onClose();
  };

  if (readOnly) return <p className="text-sm text-ink-muted">{t.detail.readOnly}</p>;

  return (
    <div className="flex flex-col gap-2.5">
      <TargetSuggestions historicPrice={item.historicPrice} value={value} onPick={(v) => setValue(String(v))} />
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-3.5">
        <div className="flex items-center gap-3">
          <label className={cn(fieldClass, "flex-1 lg:flex-none")}>
            <span className="text-ink-muted whitespace-nowrap">{t.common.targetEur}</span>
            <input
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && save()}
              placeholder={t.detail.none}
              className="w-20 min-w-0 font-medium bg-transparent outline-none font-geist-mono text-ink placeholder:text-ink-muted"
            />
          </label>
          {gap && <span className="font-geist-mono font-medium text-xs lg:text-[13px] text-ink-muted whitespace-nowrap">{gap}</span>}
          {changed && (
            <button type="button" className={buttonClass("secondary", "lg")} onClick={save}>
              {t.common.save}
            </button>
          )}
        </div>
        <div className="flex gap-2 lg:ml-auto">
          <button type="button" className={buttonClass("remove", "lg")} onClick={remove}>
            {t.common.remove}
          </button>
          {binder ? (
            <>
              {!linked && choices.length > 1 && (
                <Select
                  aria-label={t.common.kind.binder}
                  value={binder._id}
                  onChange={setBinderId}
                  options={choices.map((b) => ({ value: b._id, label: b.name }))}
                  className="flex-1 min-w-0 lg:flex-none lg:max-w-[180px]"
                />
              )}
              <button
                type="button"
                className={cn(buttonClass("primary", "lg"), "flex-1 max-w-[200px] ml-auto lg:ml-0 lg:w-[200px] whitespace-nowrap")}
                disabled={moving}
                onClick={() => acquire(binder, onClose)}
              >
                {moving ? t.common.moving : t.common.gotIt}
              </button>
            </>
          ) : (
            <Link href="/binders" className={cn(buttonClass("primary", "lg"), "flex-1 lg:flex-none inline-flex items-center justify-center")}>
              {t.detail.createBinder}
            </Link>
          )}
        </div>
      </div>
      {error && <p className="text-[13px] text-loss">{error}</p>}
      {modal}
    </div>
  );
};

interface DatabaseActionsProps {
  // The version picked above, and its price: none means it can't be added
  label?: string;
  price?: number;
  onAdd: (destination: Destination) => void;
}

// Add the version picked above: continue in the add dialog (binder or wishlist, quantity, target)
const DatabaseActions = ({ label, price, onAdd }: DatabaseActionsProps) => {
  const t = useT();
  const priced = !!label && price !== undefined && price > 0;
  return (
    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-3.5">
      {priced ? (
        <span className="text-[13px] text-ink-muted">{t.detail.adds(label!, eur(price!))}</span>
      ) : (
        <span className="text-xs text-loss">{t.detail.noPriceVersion}</span>
      )}
      <div className="grid grid-cols-[1fr_2fr] gap-2 lg:flex lg:ml-auto">
        <EditButton type="button" className={buttonClass("secondary", "lg")} disabled={!priced} onClick={() => onAdd("wishlist")}>
          {t.database.plusWishlist}
        </EditButton>
        <EditButton type="button" className={buttonClass("primary", "lg")} disabled={!priced} onClick={() => onAdd("binder")}>
          {t.detail.addToBinder}
        </EditButton>
      </div>
    </div>
  );
};

export default ItemDetail;
