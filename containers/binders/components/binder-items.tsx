import EditButton from "@/components/atoms/edit-button";
// Libraries
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

// Components
import Segmented from "@/components/atoms/segmented";
import { ConfirmModal } from "@/components/atoms/modal";
import CardArt from "@/components/atoms/card-art";
import SealedArt from "@/components/atoms/sealed-art";
import Stepper from "@/components/atoms/stepper";
import ItemDetail from "@/components/organisms/item-detail";
import AddItemModal, { Destination } from "@/containers/database/components/add-item-modal";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { changeBinderItemQuantity, deleteBinderItems } from "@/redux/slices/binders";
import { BinderItem, BinderWithItems, Card, ItemType } from "@/types/mongodb";
import { Product, displayName, useSetCatalog } from "@/containers/database/use-set-catalog";
import { cheapestPrice } from "@/lib/set-stats";
import { getPastPrice } from "@/lib/prices";
import { binderSetId, cardNumber, cardNumberLabel, formatCardNumber, isOwned, isSealed, itemPrice, languageLabel, sealedPath, variantLabel } from "@/lib/items";
import { useSetsImages } from "@/lib/tcgdex";
import { LIMITS } from "@/lib/limits";
import { change, deltaColor, eur, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

type View = "grid" | "list";
type Sort = "number" | "value" | "name" | "change";

const SORTS: Sort[] = ["number", "value", "name", "change"];

const PAGE_SIZE = 9;

export interface Row {
  item: BinderItem;
  // Set number, only shown in set binders' list
  number?: number;
  // Card number, on the card's pocket in any binder
  pocket?: number;
  set: string;
  price: number;
  total: number;
  change1m: number;
  // TCGdex image base URL, cards only
  image?: string;
}

// A pocket of a set binder for a card of the set it has no item of: its number, name and cheapest price
interface EmptySlot {
  empty: true;
  card: Card;
  price?: number;
}

// What a binder page shows in a pocket
type Slot = Row | EmptySlot;

const isEmptySlot = (slot: Slot): slot is EmptySlot => "empty" in slot;

// Missing slots show a faded image, their badges and labels stay readable
const artClass = (item: BinderItem) => (isOwned(item) ? undefined : "opacity-25 grayscale");

const stripes = "bg-[repeating-linear-gradient(135deg,var(--cm-pocket-a)_0_6px,var(--cm-pocket-b)_6px_12px)]";

const BinderItems = ({ binder }: { binder: BinderWithItems }) => {
  const [view, setView] = useState<View>("grid");
  // A set binder starts in set order, the others from the most valuable item
  const defaultSort: Sort = binderSetId(binder) ? "number" : "value";
  const [sort, setSort] = useState<Sort>(defaultSort);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  // Items picked in the list, by id
  const [selected, setSelected] = useState<globalThis.Set<string>>(new globalThis.Set());
  const [removing, setRemoving] = useState(false);
  const [viewing, setViewing] = useState<BinderItem | null>(null);
  // A card of the set the binder has no item of, opened from its empty pocket, and where it is being added
  const [viewingCard, setViewingCard] = useState<Card | null>(null);
  const [adding, setAdding] = useState<{ product: Product; destination: Destination; variant?: number } | null>(null);

  const { sets } = useSelector((state) => state.sets);
  const user = useSelector((state) => state.user.user) ?? "";
  const dispatch = useDispatch();
  const t = useT();

  const tcgdexIds = useMemo(() => new Map(sets.map((s) => [s._id, s.tcgdex])), [sets]);
  const images = useSetsImages(binder.items.filter((i) => !isSealed(i)).map((i) => tcgdexIds.get(i.item?.set) ?? ""));

  const setId = binderSetId(binder);
  const numbered = !!setId;
  const set = sets.find((s) => s._id === setId);
  // A set binder lays out the whole set: every card of it gets a pocket, in set order
  const catalog = useSetCatalog(numbered ? user || null : null, setId);

  const rows = useMemo(() => {
    // Sets come sorted by release date, so their index orders items chronologically
    const setIndex = new Map(sets.map((s, i) => [s._id, i]));
    const setName = new Map(sets.map((s) => [s._id, s.name]));
    const query = filter.trim().toLowerCase();

    const all: Row[] = binder.items.map((item) => {
      const price = itemPrice(item);
      const number = cardNumber(item);
      const tcgdex = tcgdexIds.get(item.item?.set);
      return {
        item,
        number: numbered ? number : undefined,
        pocket: number,
        set: setName.get(item.item?.set) ?? "",
        price,
        total: isOwned(item) ? price * item.quantity : 0,
        change1m: item.historicPrice ? change(price, getPastPrice(item.historicPrice, "1m")) : 0,
        image: number !== undefined && tcgdex ? images.get(tcgdex)?.get(number) : undefined,
      };
    });

    const byNumber = (a: Row, b: Row) =>
      Number(isSealed(a.item)) - Number(isSealed(b.item)) ||
      (setIndex.get(a.item.item?.set) ?? 0) - (setIndex.get(b.item.item?.set) ?? 0) ||
      (cardNumber(a.item) ?? 0) - (cardNumber(b.item) ?? 0);
    const compare: Record<Sort, (a: Row, b: Row) => number> = {
      number: byNumber,
      value: (a, b) => b.total - a.total,
      name: (a, b) => (a.item.item?.name ?? "").localeCompare(b.item.item?.name ?? ""),
      change: (a, b) => b.change1m - a.change1m,
    };

    return all.filter((r) => !query || `${r.item.item?.name} ${r.set}`.toLowerCase().includes(query)).sort(compare[sort]);
  }, [binder, sets, filter, sort, images, numbered, tcgdexIds]);

  // In set order, the cards of the set without an item take an empty pocket of their own, filtered like the items
  const slots = useMemo((): Slot[] => {
    if (!catalog || sort !== "number") return rows;
    const query = filter.trim().toLowerCase();
    const byCard = new Map<string, Row[]>();
    for (const r of rows) byCard.set(r.item.item?._id, [...(byCard.get(r.item.item?._id) ?? []), r]);
    const inSet = catalog.cards.flatMap((card): Slot[] => {
      const items = byCard.get(card._id);
      if (items) return items;
      const name = displayName({ kind: ItemType.CARD, item: card });
      return !query || name.toLowerCase().includes(query) ? [{ empty: true, card, price: cheapestPrice(catalog, card) }] : [];
    });
    // Anything not in the set's catalog keeps its place after it
    const others = rows.filter((r) => !catalog.cards.some((c) => c._id === r.item.item?._id));
    return [...inSet, ...others];
  }, [rows, catalog, sort, filter]);

  useEffect(() => setPage(0), [binder._id, filter, sort]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another binder is opened
  useEffect(() => setSort(defaultSort), [binder._id]);
  useEffect(() => setSelected(new globalThis.Set()), [binder._id]);

  // Only ids still in the binder count, e.g. after a refresh
  const selectedIds = binder.items.filter((i) => selected.has(i._id)).map((i) => i._id);
  const toggleSelected = (id: string) =>
    setSelected((s) => {
      const next = new globalThis.Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // Select every row shown (the filter applies), or clear them if they all are
  const toggleAll = () => {
    const shown = rows.map((r) => r.item._id);
    const all = shown.every((id) => selected.has(id));
    setSelected((s) => {
      const next = new globalThis.Set(s);
      shown.forEach((id) => (all ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  // Down to 0 keeps the item as a missing slot, removing it is a separate action
  const setQuantity = (item: BinderItem, quantity: number) => {
    if (!user || quantity < 0 || quantity > LIMITS.QUANTITY) return;
    const change = quantity === 0 ? { owned: false } : { quantity };
    dispatch(changeBinderItemQuantity(user, { ...item, ...change, item: item.item._id, historicPrice: item.historicPrice?._id }));
  };

  // A missing slot the user just got
  const markOwned = (item: BinderItem) => {
    if (!user) return;
    dispatch(changeBinderItemQuantity(user, { ...item, owned: true, item: item.item._id, historicPrice: item.historicPrice?._id }));
  };

  return (
    <div className="flex flex-col lg:flex-1 lg:min-h-0">
      <div className="flex flex-none flex-wrap items-center gap-2 lg:gap-2.5 mt-4 mb-3.5 lg:mt-6 lg:mb-5 lg:pt-5 lg:border-t border-line">
        <Segmented
          className="grid flex-1 grid-cols-2 bg-paper lg:flex-none lg:w-44"
          options={[
            { value: "grid", label: t.binders.views.grid },
            { value: "list", label: t.binders.views.list },
          ]}
          value={view}
          onChange={setView}
        />
        <label className="flex items-center gap-2 h-[38px] px-3 border border-line rounded-[9px] bg-paper text-[13px] text-ink-muted order-last w-full lg:order-none lg:w-60">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="7" cy="7" r="5" />
            <line x1="11" y1="11" x2="14.5" y2="14.5" />
          </svg>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t.binders.filter}
            className="flex-1 min-w-0 bg-transparent outline-none text-ink placeholder:text-ink-muted"
          />
        </label>
        <label className="hidden lg:flex items-center gap-1.5 h-[38px] pl-3 pr-2 border border-line rounded-[9px] bg-paper text-[13px]">
          <span className="text-ink-muted">{t.common.sort}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="bg-transparent outline-none cursor-pointer text-ink">
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t.binders.sorts[s]}
              </option>
            ))}
          </select>
        </label>
        <Link href="/database" className="hidden lg:flex items-center ml-auto h-10 px-4 rounded-[10px] bg-fill text-on-fill text-sm font-medium">
          {t.binders.addCards}
        </Link>
        <Link href="/database" aria-label={t.binders.addCardsLabel} className="grid w-10 h-10 rounded-[10px] bg-fill text-on-fill text-[22px] place-items-center lg:hidden">
          +
        </Link>
      </div>

      {binder.items.length === 0 && !(numbered && catalog) ? (
        <div className="py-16 text-sm text-center border border-dashed rounded-xl border-line text-ink-muted">
          {t.binders.empty}{" "}
          <Link href="/database" className="font-medium underline text-ink">
            {t.binders.addFromDatabase}
          </Link>
        </div>
      ) : (view === "grid" ? slots : rows).length === 0 ? (
        <div className="py-16 text-sm text-center text-ink-muted">{t.common.noMatch(filter)}</div>
      ) : view === "grid" ? (
        <BinderGrid slots={slots} page={page} setPage={setPage} onView={setViewing} onViewCard={setViewingCard} />
      ) : (
        <>
          {selectedIds.length > 0 && (
            <div className="flex flex-none items-center gap-1 lg:gap-2 h-11 lg:h-[42px] mb-2.5 lg:mb-3 pl-3.5 pr-1.5 rounded-[10px] bg-fill text-on-fill text-[13px] font-medium">
              <span className="mr-auto">{t.binders.selected(selectedIds.length)}</span>
              <button type="button" onClick={toggleAll} className="h-8 px-2.5 rounded-lg cursor-pointer hover:bg-paper/10">
                {rows.every((r) => selected.has(r.item._id)) ? t.binders.unselectAll : t.binders.selectAllCount(rows.length)}
              </button>
              <button type="button" onClick={() => setSelected(new globalThis.Set())} className="h-8 px-2.5 rounded-lg cursor-pointer hover:bg-paper/10">
                {t.binders.clear}
              </button>
              <EditButton type="button" onClick={() => setRemoving(true)} className="h-8 px-3 text-white rounded-lg cursor-pointer bg-loss">
                {t.common.delete}
              </EditButton>
            </div>
          )}
          <BinderList
            rows={rows}
            numbered={numbered}
            setQuantity={setQuantity}
            markOwned={markOwned}
            onView={setViewing}
            selected={selected}
            onSelect={toggleSelected}
            onSelectAll={toggleAll}
          />
        </>
      )}

      <ItemDetail target={viewing ? { context: "binder", item: viewing } : null} onClose={() => setViewing(null)} />
      {/* An empty pocket opens its card as the database does, to add it here or want it */}
      <ItemDetail
        target={viewingCard && catalog ? { context: "database", product: { kind: ItemType.CARD, item: viewingCard }, prices: catalog.prices } : null}
        onClose={() => setViewingCard(null)}
        onAdd={(destination, variant) => {
          if (viewingCard) setAdding({ product: { kind: ItemType.CARD, item: viewingCard }, destination, variant });
          setViewingCard(null);
        }}
      />
      {set && (
        <AddItemModal
          set={set}
          catalog={catalog}
          product={adding?.product ?? null}
          destination={adding?.destination ?? "binder"}
          initialVariant={adding?.variant}
          onClose={() => setAdding(null)}
        />
      )}
      <ConfirmModal
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          if (!user || !selectedIds.length) return;
          dispatch(deleteBinderItems(user, binder._id, selectedIds));
          setSelected(new globalThis.Set());
        }}
        title={t.binders.deleteItems(selectedIds.length)}
        description={t.binders.deleteItemsDescription(
          selectedIds.length === 1 ? (binder.items.find((i) => i._id === selectedIds[0])?.item?.name ?? t.common.thisItem) : t.common.itemsCount(selectedIds.length),
          binder.name
        )}
        confirmLabel={t.common.delete}
      />
    </div>
  );
};

// Binder pages of 9 pockets: a two-page spread on desktop, one page on mobile.
// The pockets are sized to fit the available space (see .binder-fit in styles/tailwind.css).
interface BinderGridProps {
  slots: Slot[];
  page: number;
  setPage: (p: number) => void;
  onView: (item: BinderItem) => void;
  onViewCard: (card: Card) => void;
}

const BinderGrid = ({ slots, page, setPage, onView, onViewCard }: BinderGridProps) => {
  const t = useT();
  const pages = Math.max(1, Math.ceil(slots.length / PAGE_SIZE));
  const pageRows = (p: number) => slots.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
  const spread = page - (page % 2);

  // Keep the pager where it was on screen when the page changes: iOS Safari doesn't anchor the scroll while the pockets are swapped
  const pagers = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const go = (p: number) => {
    anchor.current = pagers.current?.getBoundingClientRect().top ?? null;
    setPage(p);
  };
  useLayoutEffect(() => {
    if (anchor.current === null || !pagers.current) return;
    const moved = pagers.current.getBoundingClientRect().top - anchor.current;
    anchor.current = null;
    if (moved) window.scrollBy(0, moved);
  }, [page]);

  return (
    <>
      <div className="lg:flex-1 lg:min-h-0 binder-fit">
        <div className="w-fit mx-auto p-2.5 lg:p-[16px] rounded-[14px] lg:rounded-2xl bg-binder shadow-[inset_0_0_0_1px_rgba(255,255,255,.04)] lg:grid lg:grid-cols-[auto_auto] lg:gap-[16px]">
          <Page slots={pageRows(page)} onView={onView} onViewCard={onViewCard} className="lg:hidden" />
          <Page slots={pageRows(spread)} onView={onView} onViewCard={onViewCard} className="hidden lg:grid" />
          <Page slots={pageRows(spread + 1)} onView={onView} onViewCard={onViewCard} className="hidden lg:grid" />
        </div>
      </div>

      <div ref={pagers}>
        <Pager
          className="lg:hidden"
          label={t.binders.page(page + 1, pages)}
          prev={page > 0 ? () => go(page - 1) : undefined}
          next={page < pages - 1 ? () => go(page + 1) : undefined}
        />
        <Pager
          className="hidden lg:flex"
          label={spread + 1 < pages ? t.binders.pages(spread + 1, spread + 2, pages) : t.binders.page(spread + 1, pages)}
          prev={spread > 0 ? () => go(spread - 2) : undefined}
          next={spread + 2 < pages ? () => go(spread + 2) : undefined}
        />
      </div>
    </>
  );
};

// Label under each pocket: two 14px lines on mobile, one 16px line on desktop (keep in sync with .binder-fit)
const LABEL_HEIGHT = "h-7 lg:h-4";

const Page = ({ slots, onView, onViewCard, className }: { slots: Slot[]; onView: (item: BinderItem) => void; onViewCard: (card: Card) => void; className?: string }) => {
  const t = useT();
  return (
    <div className={cn("grid grid-cols-[repeat(3,var(--pocket))] gap-2 lg:gap-3 p-2.5 lg:p-3.5 rounded-[7px] lg:rounded-lg bg-binder-page content-start", className)}>
      {Array.from({ length: PAGE_SIZE }, (_, i) => slots[i]).map((r, i) =>
        r && isEmptySlot(r) ? (
          <div key={`card-${r.card._id}`} className="flex flex-col gap-[5px] lg:gap-[7px] min-w-0">
            <button
              type="button"
              aria-label={t.binders.missingCard(cardNumberLabel(r.card.number), displayName({ kind: ItemType.CARD, item: r.card }))}
              onClick={() => onViewCard(r.card)}
              className="flex flex-col items-center justify-center gap-1 p-1.5 aspect-[63/88] rounded-[5px] lg:rounded-md border-[1.5px] border-dashed border-ink-muted/40 text-center cursor-pointer hover:border-ink-muted"
            >
              <span className="font-geist-mono font-semibold text-xs lg:text-sm text-ink-muted">{cardNumberLabel(r.card.number)}</span>
              <span className="text-[10px] lg:text-[11px] leading-[1.2] text-ink-muted line-clamp-3">{displayName({ kind: ItemType.CARD, item: r.card })}</span>
            </button>
            <div className={cn("lg:flex lg:justify-between lg:gap-1.5 text-[11px] lg:text-xs leading-[14px] lg:leading-4 overflow-hidden text-ink-muted", LABEL_HEIGHT)}>
              <span className="block truncate">{t.common.missing}</span>
              <span className="block font-geist-mono">{r.price !== undefined ? eur(r.price) : "—"}</span>
            </div>
          </div>
        ) : r ? (
          <div key={r.item._id} className="flex flex-col gap-[5px] lg:gap-[7px] min-w-0">
            <button
              type="button"
              aria-label={t.common.view(r.item.item?.name ?? t.common.item)}
              onClick={() => onView(r.item)}
              className={cn(
                "relative aspect-[63/88] rounded-[5px] lg:rounded-md grid place-items-center overflow-hidden cursor-pointer shadow-[0_1px_2px_rgba(29,27,24,.12),inset_0_0_0_1px_rgba(29,27,24,.06)]",
                stripes,
              )}
            >
              <span className="hidden px-1 text-center lg:block font-geist-mono text-[10px] text-ink-muted">{variantLabel(r.item)}</span>
              {/* Before the badges so they stay on top of the art */}
              {r.image && <CardArt image={r.image} alt={r.item.item?.name ?? ""} className={artClass(r.item)} />}
              {sealedPath(r.item) && <SealedArt path={sealedPath(r.item)!} alt={r.item.item?.name ?? ""} className={artClass(r.item)} />}
              {(r.pocket !== undefined || isSealed(r.item)) && (
                <span className="absolute top-1 left-1 lg:top-1.5 lg:left-1.5 font-geist-mono font-medium text-[9px] lg:text-[10px] bg-paper text-ink px-1 lg:px-[5px] py-px lg:py-0.5 rounded-[3px]">
                  {r.pocket !== undefined ? cardNumberLabel(r.pocket) : t.common.sealed}
                </span>
              )}
              {!isOwned(r.item) ? (
                <span className="absolute top-1 right-1 lg:top-1.5 lg:right-1.5 font-geist-mono font-medium text-[9px] lg:text-[10px] bg-paper text-ink px-1 lg:px-[5px] py-px lg:py-0.5 rounded-[3px]">
                  {t.common.missing}
                </span>
              ) : r.item.quantity > 1 && (
                <span className="absolute top-1 right-1 lg:top-1.5 lg:right-1.5 font-geist-mono font-medium text-[9px] lg:text-[10px] bg-fill text-on-fill px-1 lg:px-[5px] py-px lg:py-0.5 rounded-[3px]">
                  ×{r.item.quantity}
                </span>
              )}
            </button>
            <div className={cn("lg:flex lg:justify-between lg:gap-1.5 text-[11px] lg:text-xs leading-[14px] lg:leading-4 font-medium overflow-hidden", LABEL_HEIGHT)}>
              <span className="block truncate">{r.item.item?.name}</span>
              <span className="block font-normal lg:font-medium font-geist-mono text-ink-muted lg:text-ink">{eur(r.price)}</span>
            </div>
          </div>
        ) : (
          <div key={`empty-${i}`} className="flex flex-col gap-[5px] lg:gap-[7px]">
            <div className="aspect-[63/88] rounded-[5px] lg:rounded-md border-[1.5px] border-dashed border-ink-muted/30" />
            <div className={LABEL_HEIGHT} />
          </div>
        ),
      )}
    </div>
  );
};

const Pager = ({ label, prev, next, className }: { label: string; prev?: () => void; next?: () => void; className?: string }) => {
  const t = useT();
  const button =
    "w-11 h-11 lg:w-9 lg:h-9 rounded-[10px] lg:rounded-lg border border-line bg-paper cursor-pointer aria-disabled:text-ink-muted aria-disabled:opacity-60 aria-disabled:cursor-default";
  return (
    <div className={cn("flex flex-none items-center justify-center gap-3.5 lg:gap-4 mt-3 mb-4 lg:mt-4 lg:mb-6 font-geist-mono font-medium text-[13px]", className)}>
      {/* aria-disabled rather than disabled: Safari drops focus from a button that gets disabled under the finger, and scrolls */}
      <button type="button" aria-label={t.binders.previousPage} className={button} aria-disabled={!prev} onClick={prev}>
        ‹
      </button>
      <span>{label}</span>
      <button type="button" aria-label={t.binders.nextPage} className={button} aria-disabled={!next} onClick={next}>
        ›
      </button>
    </div>
  );
};

// With and without the set number column (set binders only)
const LIST_COLUMNS = {
  numbered: "lg:grid-cols-[18px_48px_34px_minmax(0,1.6fr)_1.1fr_0.5fr_104px_0.9fr_0.9fr_0.8fr]",
  plain: "lg:grid-cols-[18px_34px_minmax(0,1.6fr)_1.1fr_0.5fr_104px_0.9fr_0.9fr_0.8fr]",
};

interface BinderListProps {
  rows: Row[];
  numbered: boolean;
  setQuantity: (item: BinderItem, quantity: number) => void;
  markOwned: (item: BinderItem) => void;
  onView: (item: BinderItem) => void;
  selected: globalThis.Set<string>;
  onSelect: (id: string) => void;
  onSelectAll: () => void;
}

const BinderList = ({ rows, numbered, setQuantity, markOwned, onView, selected, onSelect, onSelectAll }: BinderListProps) => {
  const t = useT();
  const columns = numbered ? LIST_COLUMNS.numbered : LIST_COLUMNS.plain;
  const allSelected = rows.every((r) => selected.has(r.item._id));
  const someSelected = !allSelected && rows.some((r) => selected.has(r.item._id));
  return (
    <div className="mb-4 border lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:mb-6 bg-paper border-line rounded-xl">
      <div className={cn("hidden lg:grid sticky top-0 z-10 bg-paper gap-3.5 px-[18px] py-3 text-xs font-medium text-ink-muted border-b border-line", columns)}>
        <Checkbox label={t.binders.selectAll} checked={allSelected} mixed={someSelected} onChange={onSelectAll} />
        {numbered && <span>#</span>}
        <span />
        <span>{t.binders.columns.card}</span>
        <span>{t.binders.columns.variant}</span>
        <span>{t.binders.columns.lang}</span>
        <span className="text-center">{t.binders.columns.qty}</span>
        <span className="text-right">{t.common.value}</span>
        <span className="text-right">{t.binders.columns.total}</span>
        <span className="text-right">{t.binders.columns.change}</span>
      </div>
      {rows.map((r, i) => (
        <div
          key={r.item._id}
          className={cn(
            "grid grid-cols-[18px_34px_minmax(0,1fr)_auto] gap-3 lg:gap-3.5 items-center px-3.5 lg:px-[18px] py-2.5 lg:py-2 text-sm",
            i > 0 && "border-t border-chip",
            selected.has(r.item._id) && "bg-chip/60",
            columns,
          )}
        >
          <Checkbox label={t.binders.select(r.item.item?.name ?? t.common.item)} checked={selected.has(r.item._id)} onChange={() => onSelect(r.item._id)} />
          {numbered && <span className="hidden font-geist-mono text-[13px] text-ink-muted lg:block">{r.number !== undefined ? formatCardNumber(r.number).padStart(3, "0") : "—"}</span>}
          <button
            type="button"
            aria-label={t.common.view(r.item.item?.name ?? t.common.item)}
            onClick={() => onView(r.item)}
            className={cn("relative w-[34px] h-[47px] rounded-[3px] overflow-hidden cursor-pointer", stripes)}
          >
            {r.image && <CardArt image={r.image} alt={r.item.item?.name ?? ""} className={artClass(r.item)} />}
            {sealedPath(r.item) && <SealedArt path={sealedPath(r.item)!} alt={r.item.item?.name ?? ""} className={artClass(r.item)} />}
          </button>
          <div className="min-w-0">
            <div className="font-medium truncate cursor-pointer hover:underline" onClick={() => onView(r.item)}>
              <span className="text-xs font-normal lg:hidden font-geist-mono text-ink-muted">{r.number !== undefined ? formatCardNumber(r.number).padStart(3, "0") + " " : ""}</span>
              {r.item.item?.name}
            </div>
            <div className="text-xs truncate text-ink-muted mt-0.5">
              {r.set}
              <span className="lg:hidden">
                {" "}
                · {variantLabel(r.item)} · {languageLabel(r.item)}
              </span>
            </div>
            {isOwned(r.item) ? (
              <Stepper size="sm" min={0} className="mt-1.5 lg:hidden" value={r.item.quantity} onChange={(q) => setQuantity(r.item, q)} />
            ) : (
              <MarkOwned className="flex mt-1.5 lg:hidden" onClick={() => markOwned(r.item)} />
            )}
          </div>
          <span className="hidden truncate lg:block text-ink-muted">{variantLabel(r.item)}</span>
          <span className="hidden text-xs font-medium lg:block font-geist-mono">{languageLabel(r.item)}</span>
          {isOwned(r.item) ? (
            <Stepper size="sm" min={0} className="hidden lg:flex justify-self-center" value={r.item.quantity} onChange={(q) => setQuantity(r.item, q)} />
          ) : (
            <MarkOwned className="hidden lg:flex justify-self-center" onClick={() => markOwned(r.item)} />
          )}
          <span className="hidden text-right lg:block font-geist-mono text-ink-muted">{eur(r.price)}</span>
          <div className="text-right">
            <div className={cn("font-medium font-geist-mono", !isOwned(r.item) && "text-ink-muted")}>{isOwned(r.item) ? eur(r.total) : t.common.missing}</div>
            <div className={cn("lg:hidden font-geist-mono text-[11px]", deltaColor(r.change1m))}>{pct(r.change1m)}</div>
          </div>
          <span className={cn("hidden lg:block text-right font-geist-mono font-medium text-[13px]", deltaColor(r.change1m))}>{pct(r.change1m)}</span>
        </div>
      ))}
    </div>
  );
};

const Checkbox = ({ label, checked, mixed, onChange }: { label: string; checked: boolean; mixed?: boolean; onChange: () => void }) => (
  <button
    type="button"
    role="checkbox"
    aria-label={label}
    aria-checked={mixed ? "mixed" : checked}
    onClick={onChange}
    className={cn(
      "grid w-[18px] h-[18px] rounded-[5px] border-[1.5px] place-items-center text-paper text-[11px] font-semibold leading-none cursor-pointer before:absolute before:-inset-3 relative",
      checked || mixed ? "bg-ink border-ink" : "border-ink-muted/50 hover:border-ink"
    )}
  >
    {checked ? "✓" : mixed ? "−" : ""}
  </button>
);

// Missing slots have no quantity yet: one tap marks them owned
const MarkOwned = ({ onClick, className }: { onClick: () => void; className?: string }) => {
  const t = useT();
  return (
    <EditButton type="button" onClick={onClick} className={cn("items-center h-[30px] px-2.5 w-fit border border-dashed border-line rounded-lg text-xs font-medium text-ink-muted hover:text-ink hover:border-ink-muted cursor-pointer", className)}>
      {t.binders.markOwned}
    </EditButton>
  );
};

export default BinderItems;
