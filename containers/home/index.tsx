// Libraries
import { useEffect, useState } from "react";

// State
import { useDispatch, useSelector } from "@/redux/store";
import { getPortfolio } from "@/redux/slices/portfolio";
import { getBinders } from "@/redux/slices/binders";
import { getWishlists } from "@/redux/slices/wishlists";
import { getSets } from "@/redux/slices/sets";

// Components
import Topbar from "@/components/organisms/topbar";
import Footer from "@/components/organisms/footer";
import NetWorth, { Period } from "./components/net-worth";
import BindersWidget from "./components/binders-widget";
import WorthALook from "./components/worth-a-look";
import ValueMap from "./components/value-map";
import Movers from "./components/movers";
import { intlLocale, useT } from "@/lib/i18n";

// Days before today each period's change starts from, for the value map (item prices go back one year)
const PERIOD_DAYS: Record<Period, number> = { "24h": 1, "7d": 7, "30d": 30, "1y": 364, all: 364 };

const HomeContainer = () => {
  const { user } = useSelector((state) => state.user);
  // The net worth period also sets the binders' change
  const [period, setPeriod] = useState<Period>("30d");
  // The time machine's day, in days before today: the net worth and the value map show it
  const [day, setDay] = useState<number | null>(null);
  const t = useT();
  const sinceDay = day === null ? null : t.home.sinceDay(new Date(Date.now() - day * 24 * 60 * 60 * 1000).toLocaleDateString(intlLocale(), { day: "numeric", month: "short" }));
  const since = sinceDay ?? t.home.periodTexts[period];

  const dispatch = useDispatch();

  useEffect(() => {
    if (!user) return;
    dispatch(getPortfolio(user));
    dispatch(getBinders(user));
    dispatch(getWishlists(user));
    dispatch(getSets());
  }, [user, dispatch]);

  return (
    <main className="flex flex-col min-h-screen font-geist text-ink">
      <Topbar />
      <div className="grid w-full max-w-[1440px] mx-auto grid-cols-1 gap-4 px-4 pt-4 pb-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-6 lg:px-10 lg:pt-8 lg:pb-12">
        <NetWorth period={period} onPeriodChange={setPeriod} day={day} onDayChange={setDay} />
        <WorthALook />
        <ValueMap daysAgo={day ?? PERIOD_DAYS[period]} since={since} range={sinceDay ?? t.home.mapRange[period]} />
        {/* On desktop the binders card fills the value map row height and scrolls its list */}
        <div className="lg:relative">
          <BindersWidget period={period} />
        </div>
        <div className="lg:col-span-2">
          <Movers />
        </div>
      </div>
      <Footer />
    </main>
  );
};

export default HomeContainer;
