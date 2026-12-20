import EditButton from "@/components/atoms/edit-button";
// Libraries
import { useEffect, useState } from "react";
import { useRouter } from "next/router";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { deleteWishlist, getWishlists, setWishlist } from "@/redux/slices/wishlists";
import { getBinders } from "@/redux/slices/binders";
import { getSets } from "@/redux/slices/sets";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

// Components
import Topbar from "@/components/organisms/topbar";
import { ConfirmModal } from "@/components/atoms/modal";
import { buttonClass } from "@/components/atoms/button";
import NewListModal from "@/components/organisms/new-list-modal";
import WishlistRail from "./components/wishlist-rail";
import WishlistHeader from "./components/wishlist-header";
import WishlistItems from "./components/wishlist-items";

const WishlistsContainer = () => {
  const [deleting, setDeleting] = useState(false);
  const [creating, setCreating] = useState(false);

  const { wishlist, wishlists, loaded } = useSelector((state) => state.wishlists);
  const { user } = useSelector((state) => state.user);
  const linkedBinder = useSelector((state) => state.binders.binders.find((b) => !!wishlist?.binder && b._id === wishlist.binder));

  const dispatch = useDispatch();
  const t = useT();

  useEffect(() => {
    if (!user) return;
    dispatch(getWishlists(user));
    dispatch(getSets());
    // Binders are the destination of "Got it"
    dispatch(getBinders(user));
  }, [user, dispatch]);

  // Keep the selected wishlist in sync with the latest fetch, falling back to the first one
  useEffect(() => {
    const current = wishlists.find((w) => w._id === wishlist?._id) ?? wishlists[0] ?? null;
    if (current !== wishlist) dispatch(setWishlist(current));
  }, [wishlists, wishlist, dispatch]);

  // From the top bar alerts: the wishlist to open, and the item to show in it
  const router = useRouter();
  const queryWishlist = typeof router.query.wishlist === "string" ? router.query.wishlist : undefined;
  const queryItem = typeof router.query.item === "string" ? router.query.item : undefined;
  useEffect(() => {
    const target = queryWishlist && wishlists.find((w) => w._id === queryWishlist);
    if (target && target !== wishlist) dispatch(setWishlist(target));
    // Only when the link or the lists change: with wishlist too, picking another list would jump back to the linked one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishlists, queryWishlist]);

  // Desktop: fixed to the viewport, only the items scroll. Mobile: a normal scrolling page.
  return (
    <main className="flex flex-col min-h-screen lg:w-screen lg:h-dvh lg:overflow-hidden font-geist text-ink">
      <Topbar />
      <div className="flex flex-col flex-1 w-full lg:min-h-0 max-w-[1440px] mx-auto lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <WishlistRail />
        <section className="flex flex-col flex-1 min-w-0 px-4 pt-4 lg:min-h-0 lg:px-9 lg:pt-7">
          {wishlist ? (
            <>
              <WishlistHeader wishlist={wishlist} onDelete={() => setDeleting(true)} />
              <WishlistItems
                wishlist={wishlist}
                openItem={wishlist._id === queryWishlist ? queryItem : undefined}
                onOpened={() => router.replace("/wishlists", undefined, { shallow: true })}
              />
            </>
          ) : (
            loaded && (
              <div className="flex flex-col items-center gap-3 py-24 text-center">
                <h1 className="font-display font-semibold text-[30px] tracking-[-0.03em]">{t.wishlists.emptyTitle}</h1>
                <p className="text-sm text-ink-muted">{t.wishlists.emptyText}</p>
                <EditButton type="button" onClick={() => setCreating(true)} className={cn(buttonClass("primary"), "mt-2")}>
                  {t.wishlists.newWishlist}
                </EditButton>
              </div>
            )
          )}
        </section>
      </div>

      <NewListModal type="wishlist" open={creating} onClose={() => setCreating(false)} />
      <ConfirmModal
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={() => user && wishlist && dispatch(deleteWishlist(user, wishlist._id))}
        title={t.wishlists.deleteWishlist}
        description={t.wishlists.deleteDescription(wishlist?.name, linkedBinder?.name)}
        confirmLabel={t.common.delete}
      />
    </main>
  );
};

export default WishlistsContainer;
