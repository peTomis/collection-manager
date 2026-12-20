// Libraries
import { useEffect, useMemo } from "react";
import { useRouter } from "next/router";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { getBinders } from "@/redux/slices/binders";
import { getWishlists } from "@/redux/slices/wishlists";
import { getSets, setSet } from "@/redux/slices/sets";
import { useSetCatalog } from "./use-set-catalog";
import { ownedCardsBySet, placements } from "@/lib/set-stats";
import { useT } from "@/lib/i18n";

// Components
import Topbar from "@/components/organisms/topbar";
import SetRail from "./components/set-rail";
import SetHeader from "./components/set-header";
import SetIndex from "./components/set-index";
import SetItems from "./components/set-items";

// TCGdex id of Base Set, the set the database opens on
const DEFAULT_SET = "base1";

const DatabaseContainer = () => {
  const { user } = useSelector((state) => state.user);
  // Oldest first, as the store keeps them
  const { set, sets, loaded } = useSelector((state) => state.sets);
  const { binders } = useSelector((state) => state.binders);
  const { wishlists } = useSelector((state) => state.wishlists);

  const dispatch = useDispatch();
  const router = useRouter();
  const t = useT();
  // From the top bar search: the set to open, and a card or sealed product to show in it
  const querySet = typeof router.query.set === "string" ? router.query.set : undefined;
  const queryItem = typeof router.query.item === "string" ? router.query.item : undefined;

  useEffect(() => {
    if (!user) return;
    dispatch(getSets());
    // Destinations of "+ Binder" and "+ Wishlist", and what the user already owns
    dispatch(getBinders(user));
    dispatch(getWishlists(user));
  }, [user, dispatch]);

  // Open the searched set, otherwise Base Set (or the oldest one) until the user picks one
  useEffect(() => {
    const searched = querySet && sets.find((s) => s._id === querySet);
    if (searched) dispatch(setSet(searched));
    else if (!set && sets.length) dispatch(setSet(sets.find((s) => s.tcgdex === DEFAULT_SET) ?? sets[0]));
    // Only a set: nothing else to open, so the URL can go back to /database
    if (searched && !queryItem) router.replace("/database", undefined, { shallow: true });
    // Only when the sets load or the search changes: with set too, picking another set would jump back to the searched one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets, querySet]);

  const catalog = useSetCatalog(user, set?._id);

  // Where each item is owned and wanted, for the badges and the filters; cards owned per set, for the progress
  const placed = useMemo(() => placements(binders, wishlists), [binders, wishlists]);
  const ownedBySet = useMemo(() => ownedCardsBySet(binders), [binders]);
  const isOwned = (id: string) => !!placed.get(id)?.owned.length;

  // Desktop: fixed to the viewport, the rail and the set scroll on their own. Mobile: a normal scrolling page.
  return (
    <main className="flex flex-col min-h-screen lg:w-screen lg:h-dvh lg:overflow-hidden font-geist text-ink">
      <Topbar />
      <div className="flex flex-col flex-1 w-full lg:min-h-0 max-w-[1440px] mx-auto lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <SetRail sets={sets} selected={set} owned={ownedBySet} onSelect={(s) => dispatch(setSet(s))} />
        <section className="flex flex-col flex-1 min-w-0 px-4 pt-4 lg:min-h-0 lg:overflow-y-auto lg:px-9 lg:pt-7">
          {set ? (
            <>
              <SetHeader set={set} catalog={catalog} ownedCards={ownedBySet.get(set._id) ?? 0} isOwned={isOwned} />
              <SetIndex set={set} catalog={catalog} />
              <SetItems
                key={set._id}
                set={set}
                catalog={catalog}
                placed={placed}
                openItem={set._id === querySet ? queryItem : undefined}
                onOpened={() => router.replace("/database", undefined, { shallow: true })}
              />
            </>
          ) : (
            loaded && <div className="py-24 text-sm text-center text-ink-muted">{t.database.noSets}</div>
          )}
        </section>
      </div>
    </main>
  );
};

export default DatabaseContainer;
