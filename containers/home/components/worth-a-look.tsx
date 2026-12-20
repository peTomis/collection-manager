// Libraries
import { ReactNode } from "react";
import Link from "next/link";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { setBinder } from "@/redux/slices/binders";
import { grailsAtTarget, nearestSet, topGainer } from "@/lib/signals";
import { itemPrice } from "@/lib/items";
import { intlLocale } from "@/lib/i18n/core";
import { eur, signedEur } from "@/lib/format";
import { useT } from "@/lib/i18n";

const icon = { width: 18, height: 18, viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const icons = {
  target: (
    <svg {...icon}>
      <circle cx="10" cy="10" r="6.5" />
      <circle cx="10" cy="10" r="2.5" />
    </svg>
  ),
  set: (
    <svg {...icon}>
      <rect x="3" y="3" width="6" height="6" rx="1" />
      <rect x="11" y="3" width="6" height="6" rx="1" />
      <rect x="3" y="11" width="6" height="6" rx="1" />
      <rect x="11" y="11" width="6" height="6" rx="1" strokeDasharray="2 2" />
    </svg>
  ),
  gain: (
    <svg {...icon}>
      <path d="M3 14l4-4 3 3 7-7" />
      <path d="M13 6h4v4" />
    </svg>
  ),
};

// What changed in the collection that deserves a visit: one row per signal, each a link to where it can be acted on
const WorthALook = () => {
  const { binders } = useSelector((state) => state.binders);
  const { wishlists } = useSelector((state) => state.wishlists);
  const { sets } = useSelector((state) => state.sets);
  const dispatch = useDispatch();
  const t = useT();
  const list = (names: string[]) => new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(names);

  const grails = grailsAtTarget(wishlists);
  const set = nearestSet(binders, sets, wishlists);
  const gainer = topGainer(binders);

  const signals: { key: string; href: string; icon: ReactNode; title: string; text: string; onClick?: () => void }[] = [];
  if (grails.items.length) {
    const shown = grails.items.slice(0, 2).map((i) => `${i.item?.name ?? t.common.item} ${eur(itemPrice(i))}`);
    if (grails.items.length > 2) shown.push(t.wishlists.more(grails.items.length - 2));
    signals.push({
      key: "grails",
      href: "/wishlists",
      icon: icons.target,
      title: t.home.grails(grails.items.length),
      text: grails.crossed === grails.items.length ? t.home.grailsCrossed(list(shown), grails.items.length) : t.home.grailsAt(list(shown), grails.items.length),
    });
  }
  if (set) {
    signals.push({
      key: "set",
      href: "/binders",
      onClick: () => dispatch(setBinder(set.binder)),
      icon: icons.set,
      title: t.home.setComplete(set.completion.set, Math.floor((set.completion.owned / set.completion.total) * 100)),
      text: t.home.setCompleteText(set.completion.owned, set.completion.total, set.missing, set.wishlist?.name),
    });
  }
  if (gainer) {
    signals.push({
      key: "gainer",
      href: "/binders",
      onClick: () => {
        const binder = binders.find((b) => b._id === gainer.item.binder);
        if (binder) dispatch(setBinder(binder));
      },
      icon: icons.gain,
      title: t.home.carries(gainer.item.item?.name ?? gainer.item.name),
      text: t.home.carriesText(signedEur(gainer.gain), gainer.gain > gainer.total),
    });
  }

  return (
    <section className="flex flex-col px-4 pt-[18px] pb-3 border bg-paper border-line rounded-xl lg:rounded-[14px] lg:px-6 lg:pt-6 lg:pb-4">
      <h3 className="font-display font-semibold text-xl lg:text-[22px] tracking-[-0.02em]">{t.home.worthALook}</h3>
      <p className="mt-1 text-[13px] text-ink-muted">{t.home.worthText}</p>
      <div className="flex flex-col mt-3.5">
        {signals.length === 0 && <div className="py-6 text-sm border-t border-line text-ink-muted">{t.home.noSignals}</div>}
        {signals.map((s) => (
          <Link
            key={s.key}
            href={s.href}
            onClick={s.onClick}
            className="grid grid-cols-[34px_minmax(0,1fr)] gap-3 items-start py-3.5 -mx-2 px-2 border-t border-line rounded-md hover:bg-canvas"
          >
            <span className="grid w-[34px] h-[34px] rounded-[9px] place-items-center bg-chip text-ink">{s.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm lg:text-[15px] font-medium">{s.title}</span>
              <span className="block mt-0.5 text-[13px] text-ink-muted">{s.text}</span>
            </span>
          </Link>
        ))}
      </div>
      {grails.items.length > 0 && (
        <Link href="/wishlists" className="mt-auto pt-3 text-[13px] font-medium border-t border-line hover:text-gain">
          {t.home.allAlerts}
        </Link>
      )}
    </section>
  );
};

export default WorthALook;
