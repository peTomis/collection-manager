import EditButton from "@/components/atoms/edit-button";
// Libraries
import { useEffect, useMemo, useState } from "react";
import { useLatest } from "@/lib/use-latest";
import Link from "next/link";

// Components
import Modal from "@/components/atoms/modal";
import { buttonClass } from "@/components/atoms/button";
import CardArt from "@/components/atoms/card-art";
import SealedArt from "@/components/atoms/sealed-art";
import ItemDetail from "@/components/organisms/item-detail";
import TargetSuggestions from "@/components/atoms/target-suggestions";
import { useAcquire } from "@/components/organisms/use-acquire";
import Segmented from "@/components/atoms/segmented";
import WishlistLadder from "./wishlist-ladder";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { acquireWishlistItem, deleteWishlistItem, setWishlistItemTarget } from "@/redux/slices/wishlists";
import { WishlistItem, WishlistWithItems } from "@/types/mongodb";
import { cardNumber, cardNumberLabel, isSealed, itemPrice, languageLabel, sealedPath, summarizeWishlist, targetHit, variantLabel, binderAccepts, intoBinderError, parseTarget } from "@/lib/items";
import { useSetsImages } from "@/lib/tcgdex";
import { eur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export interface Row {
  item: WishlistItem;
  set: string;
  details: string;
  price: number;
  hit: boolean;
  // TCGdex image base URL, cards only
  image?: string;
}

const stripes = "bg-[repeating-linear-gradient(135deg,var(--cm-stripe-a)_0_6px,var(--cm-stripe-b)_6px_12px)]";
const gainSoft = "bg-[color-mix(in_oklch,var(--cm-gain)_12%,transparent)]";

type View = "ladder" | "cards";

interface WishlistItemsProps {
  wishlist: WishlistWithItems;
  // An item to show right away, e.g. picked in the top bar alerts
  openItem?: string;
  onOpened?: () => void;
}

const WishlistItems = ({ wishlist, openItem, onOpened }: WishlistItemsProps) => {
  const [editing, setEditing] = useState<WishlistItem | null>(null);
  // notice: why the quick "got it" couldn't use the linked binder
  const [acquiring, setAcquiring] = useState<{ item: WishlistItem; notice?: string } | null>(null);
  const [viewing, setViewing] = useState<WishlistItem | null>(null);
  const [view, setView] = useState<View>("ladder");

  const opened = useLatest(onOpened);
  useEffect(() => {
    if (!openItem) return;
    const item = wishlist.items.find((i) => i._id === openItem);
    if (!item) return;
    setViewing(item);
    opened.current?.();
  }, [openItem, wishlist, opened]);

  const { sets } = useSelector((state) => state.sets);
  const { binders } = useSelector((state) => state.binders);
  const user = useSelector((state) => state.user.user) ?? "";
  const dispatch = useDispatch();
  const t = useT();
  const summary = summarizeWishlist(wishlist);

  // Got it: straight into the linked binder when it can take the item, otherwise ask which binder
  const linkedBinder = binders.find((b) => b._id === wishlist.binder);
  const acquire = async (item: WishlistItem) => {
    if (!user || !linkedBinder || !binderAccepts(linkedBinder, item.type, item.item)) return setAcquiring({ item });
    const result = await dispatch(acquireWishlistItem(user, item, linkedBinder));
    if (result !== "acquired") setAcquiring({ item, notice: intoBinderError(result, linkedBinder.name) });
  };
  const images = useSetsImages(wishlist.items.filter((i) => !isSealed(i)).map((i) => sets.find((s) => s._id === i.item?.set)?.tcgdex ?? ""));

  const rows = useMemo(() => {
    // Sets come sorted by release date, so their index orders items chronologically
    const setIndex = new Map(sets.map((s, i) => [s._id, i]));
    const setById = new Map(sets.map((s) => [s._id, s]));

    const all: Row[] = wishlist.items.map((item) => {
      const set = setById.get(item.item?.set);
      const number = cardNumber(item);
      return {
        item,
        set: [set?.name, isSealed(item) ? t.common.sealed : number !== undefined && cardNumberLabel(number, set?.cards)].filter(Boolean).join(" · "),
        details: [variantLabel(item), languageLabel(item)].filter(Boolean).join(" · "),
        price: itemPrice(item),
        hit: targetHit(item),
        image: number !== undefined && set?.tcgdex ? images.get(set.tcgdex)?.get(number) : undefined,
      };
    });

    // Target hits first, then in set order
    return all.sort(
      (a, b) =>
        Number(b.hit) - Number(a.hit) ||
        Number(isSealed(a.item)) - Number(isSealed(b.item)) ||
        (setIndex.get(a.item.item?.set) ?? 0) - (setIndex.get(b.item.item?.set) ?? 0) ||
        (cardNumber(a.item) ?? 0) - (cardNumber(b.item) ?? 0)
    );
  }, [wishlist, sets, images, t]);

  return (
    <div className="flex flex-col lg:flex-1 lg:min-h-0">
      {wishlist.items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between flex-none gap-3 mt-4 lg:mt-6">
          <Segmented
            label={t.wishlists.view}
            options={[
              { value: "ladder", label: t.wishlists.views.ladder },
              { value: "cards", label: t.wishlists.views.cards },
            ]}
            value={view}
            onChange={setView}
          />
          {view === "ladder" && <Legend />}
        </div>
      )}

      {view === "cards" && summary.hits.length > 0 && (
        <div className={cn("flex flex-none items-center gap-2.5 lg:gap-3 mt-2.5 lg:mt-6 px-3.5 lg:px-4 py-3 lg:py-3.5 rounded-[10px] text-gain text-[13px] lg:text-sm font-medium", gainSoft)}>
          <span className="flex-none w-2 h-2 rotate-45 lg:w-[9px] lg:h-[9px] bg-gain" />
          <span>
            {t.alerts.atOrBelow(summary.hits.length)}
            {t.wishlists.hits(summary.hits.map((i) => i.item?.name).join(", "))}
          </span>
        </div>
      )}

      <div className={cn("pt-3 pb-5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pb-10", view === "ladder" ? "lg:pt-4" : summary.hits.length ? "lg:pt-5" : "lg:mt-5 lg:pt-6 lg:border-t border-line")}>
        {wishlist.items.length === 0 ? (
          <div className="py-16 text-sm text-center border border-dashed rounded-xl border-line text-ink-muted">
            {t.wishlists.empty}{" "}
            <Link href="/database" className="font-medium underline text-ink">
              {t.binders.addFromDatabase}
            </Link>
          </div>
        ) : view === "ladder" ? (
          <WishlistLadder rows={rows} onView={(r) => setViewing(r.item)} onEdit={(r) => setEditing(r.item)} onAcquire={(r) => acquire(r.item)} />
        ) : (
          <div className="grid gap-2.5 lg:gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => (
              <WishlistCard key={r.item._id} row={r} onView={() => setViewing(r.item)} onEdit={() => setEditing(r.item)} onAcquire={() => acquire(r.item)} />
            ))}
          </div>
        )}
      </div>

      <ItemDetail target={viewing ? { context: "wishlist", item: viewing } : null} onClose={() => setViewing(null)} />
      <EditTargetModal item={editing} onClose={() => setEditing(null)} />
      <GotItModal item={acquiring?.item ?? null} notice={acquiring?.notice} onClose={() => setAcquiring(null)} />
    </div>
  );
};

// The ladder's marks: today's price, the one 30 days ago, the buy zone
const Legend = () => {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-muted">
      <span className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full bg-ink" />
        {t.wishlists.priceToday}
      </span>
      <span className="flex items-center gap-2">
        <span className="w-2 h-2 rounded-full border-[1.5px] border-ink-muted" />
        {t.wishlists.monthAgo}
      </span>
      <span className="flex items-center gap-2">
        <span className={cn("w-4 h-2.5 rounded-sm", gainSoft)} />
        {t.wishlists.buyZone}
      </span>
    </div>
  );
};

const WishlistCard = ({ row: r, onView, onEdit, onAcquire }: { row: Row; onView: () => void; onEdit: () => void; onAcquire: () => void }) => {
  const t = useT();
  const target = r.item.target;
  const gap = target !== undefined ? (r.hit ? t.wishlists.belowTarget(eur(target - r.price)) : t.wishlists.aboveTarget(eur(r.price - target))) : t.wishlists.noTargetSet;
  const gapClass = cn("font-geist-mono font-medium text-xs", r.hit ? "text-gain" : "text-ink-muted");
  const acquireClass = cn("rounded-lg font-medium cursor-pointer", r.hit ? "bg-fill text-on-fill" : "bg-chip text-ink hover:bg-line");

  return (
    <div
      className={cn(
        "grid grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[96px_minmax(0,1fr)] gap-3 lg:gap-4 p-3 lg:p-4 rounded-xl border",
        // Target hit: a faint green wash over the card
        r.hit
          ? "border-gain bg-[color-mix(in_oklch,var(--cm-gain)_10%,rgb(var(--cm-paper)))] dark:bg-[color-mix(in_oklch,var(--cm-gain)_3%,rgb(var(--cm-paper)))] shadow-[0_0_0_3px_color-mix(in_oklch,var(--cm-gain)_12%,transparent)]"
          : "border-line bg-paper"
      )}
    >
      <button
        type="button"
        aria-label={t.common.view(r.item.item?.name ?? t.common.item)}
        onClick={onView}
        className={cn("relative aspect-[63/88] rounded-[5px] lg:rounded-md grid place-items-center self-start overflow-hidden cursor-pointer", stripes)}
      >
        <span className="hidden lg:block font-geist-mono text-[10px] text-ink-muted">{isSealed(r.item) ? t.common.productShot : t.common.cardArt}</span>
        {r.image && <CardArt image={r.image} alt={r.item.item?.name ?? ""} />}
        {sealedPath(r.item) && <SealedArt path={sealedPath(r.item)!} alt={r.item.item?.name ?? ""} />}
      </button>

      {/* Mobile */}
      <div className="min-w-0 lg:hidden">
        <div className="flex justify-between gap-2 text-[15px] font-medium">
          <span className="truncate">{r.item.item?.name}</span>
          <span className="flex-none font-geist-mono">{eur(r.price)}</span>
        </div>
        <div className="flex justify-between gap-2 mt-0.5 text-xs text-ink-muted">
          <span className="truncate">{r.set}</span>
          {target !== undefined && <span className="flex-none font-geist-mono">→ {eur(target)}</span>}
        </div>
        <div className="flex items-center justify-between gap-2 mt-2.5">
          <span className={gapClass}>{gap}</span>
          <div className="flex flex-none gap-1.5">
            <EditButton type="button" onClick={onEdit} className="h-9 px-2.5 border border-line rounded-lg text-xs font-medium cursor-pointer">
              {t.common.edit}
            </EditButton>
            <EditButton type="button" onClick={onAcquire} className={cn(acquireClass, "h-9 px-3 text-xs")}>
              {t.common.gotIt}
            </EditButton>
          </div>
        </div>
      </div>

      {/* Desktop */}
      <div className="flex-col hidden min-w-0 lg:flex">
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={onView} className="text-base font-medium text-left cursor-pointer hover:underline">
            {r.item.item?.name}
          </button>
          {r.hit && <span className="flex-none font-geist-mono font-medium text-[11px] px-[7px] py-[3px] rounded bg-gain text-paper">{t.wishlists.targetHit}</span>}
        </div>
        <div className="text-[13px] text-ink-muted mt-[3px] truncate">{r.set}</div>
        <div className="text-xs text-ink-muted mt-0.5 truncate">{r.details}</div>
        <div className="grid grid-cols-2 gap-2 mt-3.5">
          <div>
            <div className="text-[11px] text-ink-muted">{t.common.price}</div>
            <div className="font-geist-mono font-medium text-base mt-0.5">{eur(r.price)}</div>
          </div>
          <div>
            <div className="text-[11px] text-ink-muted">{t.common.target}</div>
            <div className="font-geist-mono font-medium text-base mt-0.5 text-ink-muted">{target !== undefined ? eur(target) : "—"}</div>
          </div>
        </div>
        <div className={cn(gapClass, "mt-2")}>{gap}</div>
        <div className="flex justify-end gap-1.5 mt-auto pt-3.5">
          <EditButton type="button" onClick={onEdit} className="h-[34px] px-2.5 border border-line rounded-lg bg-transparent text-[13px] font-medium cursor-pointer hover:bg-chip">
            {t.common.edit}
          </EditButton>
          <EditButton type="button" onClick={onAcquire} className={cn(acquireClass, "flex-1 max-w-[100px] h-[34px] text-[13px]")}>
            {t.common.gotIt}
          </EditButton>
        </div>
      </div>
    </div>
  );
};

const inputClass = "w-full h-[42px] px-3 rounded-[9px] border border-line bg-canvas text-sm text-ink placeholder:text-ink-muted outline-none focus:border-ink-muted";

// Set or clear the target price, or remove the item from the wishlist
const EditTargetModal = ({ item, onClose }: { item: WishlistItem | null; onClose: () => void }) => {
  const [value, setValue] = useState("");
  const [shownFor, setShownFor] = useState<string | null>(null);
  const user = useSelector((state) => state.user.user) ?? "";
  const dispatch = useDispatch();
  const t = useT();

  // Prefill with the current target each time the modal opens for an item
  if (item && item._id !== shownFor) {
    setShownFor(item._id);
    setValue(item.target !== undefined ? String(item.target) : "");
  }

  const close = () => {
    setShownFor(null);
    onClose();
  };

  const target = parseTarget(value);
  const valid = target !== null;

  const save = () => {
    if (!item || !user || !valid) return;
    dispatch(setWishlistItemTarget(user, item, target));
    close();
  };

  const remove = () => {
    if (!item || !user) return;
    dispatch(deleteWishlistItem(user, item.wishlist, item._id));
    close();
  };

  return (
    <Modal
      open={!!item}
      onClose={close}
      title={item?.item?.name ?? t.wishlists.editItem}
      description={item ? t.wishlists.editDescription(eur(itemPrice(item))) : undefined}
      footer={
        <>
          <EditButton type="button" className={cn(buttonClass("secondary"), "mr-auto text-loss")} onClick={remove}>
            {t.common.remove}
          </EditButton>
          <button type="button" className={buttonClass("secondary")} onClick={close}>
            {t.common.cancel}
          </button>
          <EditButton type="button" className={buttonClass("primary")} disabled={!valid} onClick={save}>
            {t.common.save}
          </EditButton>
        </>
      }
    >
      <label className="block mb-1.5 text-xs font-medium text-ink-muted" htmlFor="wishlist-target">
        {t.wishlists.targetPrice}
      </label>
      <input
        id="wishlist-target"
        autoFocus
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && save()}
        placeholder={t.wishlists.noTarget}
        className={cn(inputClass, "font-geist-mono")}
      />
      <TargetSuggestions className="mt-3" historicPrice={item?.historicPrice} value={value} onPick={(v) => setValue(String(v))} />
    </Modal>
  );
};

// Move the item into a binder: add it there (or bump its quantity) and remove it from the wishlist
const GotItModal = ({ item, notice, onClose }: { item: WishlistItem | null; notice?: string; onClose: () => void }) => {
  const { choices, selected, setBinderId, acquire, moving, error, reset, modal } = useAcquire(item);
  const outsideSet = !!item && !!selected && !binderAccepts(selected, item.type, item.item);
  const t = useT();

  const close = () => {
    reset();
    onClose();
  };

  // The modal only closes once the item is in the binder
  const confirm = () => selected && acquire(selected, close);

  return (
    <Modal
      open={!!item}
      onClose={close}
      title={t.common.gotIt}
      description={selected ? t.wishlists.moveDescription(item?.item?.name) : t.wishlists.createBinderFirst}
      footer={
        selected ? (
          <>
            <button type="button" className={buttonClass("secondary")} onClick={close}>
              {t.common.cancel}
            </button>
            <EditButton type="button" className={buttonClass("primary")} disabled={moving} onClick={confirm}>
              {moving ? t.common.moving : t.wishlists.moveToBinder}
            </EditButton>
          </>
        ) : (
          <Link href="/binders" className={cn(buttonClass("primary"), "inline-flex items-center")}>
            {t.wishlists.goToBinders}
          </Link>
        )
      }
    >
      {selected && (
        <>
          <label className="block mb-1.5 text-xs font-medium text-ink-muted" htmlFor="wishlist-binder">
            {t.common.kind.binder}
          </label>
          <select id="wishlist-binder" value={selected._id} onChange={(e) => setBinderId(e.target.value)} className={cn(inputClass, "cursor-pointer")}>
            {choices.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </select>
          {outsideSet && <p className="mt-1.5 text-xs text-ink-muted">{t.wishlists.setBinderOnMove(selected.name)}</p>}
          {(error ?? notice) && <p className="mt-1.5 text-xs text-loss">{error ?? notice}</p>}
        </>
      )}
      {modal}
    </Modal>
  );
};

export default WishlistItems;
