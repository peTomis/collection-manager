import { useOffline, useReadOnly } from "@/lib/offline";
// Libraries
import React from "react";
import Link from "next/link";
import { useRouter } from "next/router";

// Components
import Logo from "@/components/atoms/logo";
import SettingsPanel, { Avatar } from "@/components/organisms/settings-panel";
import SearchPalette from "@/components/organisms/search-palette";
import AlertsMenu from "@/components/organisms/alerts-menu";
import { useTheme } from "@/lib/theme";
import { Messages, useT } from "@/lib/i18n";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { getWishlists } from "@/redux/slices/wishlists";
import { getSets } from "@/redux/slices/sets";
import { targetHit } from "@/lib/items";
import { fontVariables } from "@/lib/fonts";
import { cn } from "@/lib/utils";

// Tab bar icons: 20px line drawings in the search icon's stroke, filled on the active tab (details that must stay lines say fill="none")
const TAB_ICONS: Record<string, React.ReactNode> = {
  // A house
  "/": <path d="M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1Z" />,
  // A binder with its rings
  "/binders": (
    <>
      <rect x="5" y="3" width="11" height="14" rx="1.5" />
      <path d="M3.5 6.5h3M3.5 10h3M3.5 13.5h3" fill="none" />
    </>
  ),
  // A heart
  "/wishlists": <path d="M10 16.5s-6-3.6-6-8A3.3 3.3 0 0 1 10 6.3a3.3 3.3 0 0 1 6 2.2c0 4.4-6 8-6 8Z" />,
  // A stack of cards
  "/database": (
    <>
      <rect x="6.5" y="3" width="9" height="12" rx="1.5" />
      <path d="M4.5 6v9.5A1.5 1.5 0 0 0 6 17h7" fill="none" />
    </>
  ),
};

const NAV: { href: string; label: (t: Messages) => string }[] = [
  { href: "/", label: (t) => t.nav.home },
  { href: "/binders", label: (t) => t.nav.binders },
  { href: "/wishlists", label: (t) => t.nav.wishlist },
  { href: "/database", label: (t) => t.nav.database },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

const Topbar = () => {
  const readOnly = useReadOnly();
  const offline = useOffline();
  const [open, setOpen] = React.useState(false);
  const [searching, setSearching] = React.useState(false);
  const { pathname } = useRouter();
  const [theme, setTheme] = useTheme();
  const t = useT();

  // ⌘K / Ctrl+K opens the search from anywhere
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    const isIos = /iPhone|iPad|iPod/.test(window.navigator.userAgent) || (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    document.documentElement.classList.toggle("app-ios-installed", isIos && standalone);
  }, []);

  // Alerts: wishlist items whose price is at or below the user's target
  const user = useSelector((state) => state.user.user);
  const { wishlists, loaded: wishlistsLoaded } = useSelector((state) => state.wishlists);
  const setsLoaded = useSelector((state) => state.sets.loaded);
  const dispatch = useDispatch();
  React.useEffect(() => {
    if (user && !wishlistsLoaded) dispatch(getWishlists(user));
  }, [user, wishlistsLoaded, dispatch]);
  const hits = wishlists.flatMap((w) => w.items.filter(targetHit).map((item) => ({ item, wishlist: w })));
  const alerts = hits.length;
  const [alertsOpen, setAlertsOpen] = React.useState(false);
  const alertsButton = React.useRef<HTMLButtonElement>(null);
  // Set logos for the list
  React.useEffect(() => {
    if (alertsOpen && user && !setsLoaded) dispatch(getSets());
  }, [alertsOpen, user, setsLoaded, dispatch]);

  const current = NAV.find((n) => isActive(pathname, n.href));
  const title = current ? current.label(t) : "";

  const account = (
    <button type="button" title={t.topbar.settings} onClick={() => setOpen(true)} className="grid rounded-full cursor-pointer shadow-[0_0_0_2px_rgb(var(--cm-bar)),0_0_0_3px_rgb(var(--cm-line))]">
      <Avatar className="w-[34px] h-[34px] text-xs md:w-[38px] md:h-[38px] md:text-[13px]" />
    </button>
  );

  return (
    <header className={cn(fontVariables, "sticky top-0 z-40 flex-none font-geist bg-bar border-b border-line text-ink")}>
      {readOnly && <div role="status" className="px-4 py-1 text-xs text-center border-b bg-chip border-line">{offline ? t.topbar.offlineSnapshot : t.topbar.downloading}</div>}
      {/* Desktop */}
      <div className="items-center hidden h-16 px-8 md:flex gap-7">
        <Link href="/" className="flex items-center">
          <Logo size={32} />
        </Link>
        <nav className="flex gap-0.5">
          {NAV.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <Link key={n.href} href={n.href} className={cn("px-3.5 py-2 rounded-lg text-sm font-medium", active ? "bg-chip text-bar-on" : "text-ink-muted hover:text-ink")}>
                {n.label(t)}
              </Link>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={() => setSearching(true)}
          className="flex-1 max-w-[420px] flex items-center gap-2.5 h-[38px] px-3 border border-line rounded-[9px] bg-canvas text-ink-muted text-sm text-left cursor-pointer hover:border-ink-muted"
        >
          <SearchIcon size={15} />
          <span className="flex-1">{t.topbar.searchPlaceholder}</span>
          <span className="font-geist-mono font-medium text-[11px] px-1.5 py-0.5 border border-line rounded-[5px] bg-paper">⌘K</span>
        </button>
        <div className="flex items-center gap-2.5 ml-auto">
          {alerts > 0 && (
            <button
              ref={alertsButton}
              type="button"
              onClick={() => setAlertsOpen(true)}
              title={t.topbar.alertsTitle}
              className="flex items-center gap-2 h-[38px] px-3 border border-line rounded-[9px] text-[13px] font-medium cursor-pointer hover:bg-chip"
            >
              <span className="w-2 h-2 rounded-full bg-gain" />
              {t.topbar.alerts(alerts)}
            </button>
          )}
          {account}
        </div>
      </div>

      {/* Mobile */}
      <div className="md:hidden">
        <div className="flex items-center gap-3 h-[60px] pl-4 pr-3">
          <Link href="/">
            <Logo size={28} variant="mark" />
          </Link>
          <span className="flex-1 font-display font-semibold text-[19px] tracking-[-0.01em]">{title}</span>
          <button
            type="button"
            onClick={() => setSearching(true)}
            className="grid bg-transparent border-0 cursor-pointer w-11 h-11 place-items-center text-ink"
            aria-label={t.topbar.search}
          >
            <SearchIcon size={18} />
          </button>
          {account}
        </div>
      </div>

      {/* Mobile tab bar */}
      <nav className="mobile-tab-bar fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 px-2 pt-1 pb-[max(4px,env(safe-area-inset-bottom))] border-t md:hidden border-line bg-bar">
        {NAV.map((n) => {
          const active = isActive(pathname, n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={cn("flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-medium", active ? "text-bar-on" : "text-ink-muted")}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill={active ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth={active ? 1.8 : 1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {TAB_ICONS[n.href]}
              </svg>
              <span>{n.label(t)}</span>
            </Link>
          );
        })}
      </nav>

      <SearchPalette open={searching} onOpenChange={setSearching} />
      <AlertsMenu open={alertsOpen && alerts > 0} onClose={() => setAlertsOpen(false)} anchor={alertsButton} hits={hits} />
      <SettingsPanel open={open} onOpenChange={setOpen} theme={theme} onThemeChange={setTheme} />
    </header>
  );
};

const SearchIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
    <circle cx="7" cy="7" r="5" />
    <line x1="11" y1="11" x2="14.5" y2="14.5" />
  </svg>
);

export default Topbar;
