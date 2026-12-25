import { useAccess } from "../contexts/AccessContext";
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { CalendarDays, ShoppingCart, Store, TrendingUp, Wallet } from "lucide-react";
import toast from "react-hot-toast";
import ReactApexChart from "react-apexcharts";
import AppLayout from "../../views/components/layouts/AppLayout";
import DashboardChart from "@/components/ui/DashboardChart";
import DashboardMetricCard from "@/components/ui/DashboardMetricCard";
import FinesheetSelect from "@/components/ui/FinesheetSelect";
import OnboardingTour from "@/components/OnboardingTour";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useLanguage } from "@/localization/LanguageContext";

const DASHBOARD_TOUR_STEPS = [
    {
        selector: "#tour-metrics > :first-child",
        position: "bottom",
    },
    {
        selector: "#tour-chart > :first-child",
        position: "top",
    },
    {
        selector: null,
        position: "bottom",
    },
];

const periods = [7, 14, 30];

const pageSpacing = "mx-auto min-w-0 max-w-[1600px] space-y-3 sm:space-y-4";
const panel = "min-w-0 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800";
const metricGrid = "grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:gap-4";
const metricLink = "grid min-w-0 rounded-2xl transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]";
const platformColors = { shopee: "#b28d60", tiktokshop: "#6b92b2", tokopedia: "#7e829f", manual: "#476796" };
const otherPlatformColors = ["#535f7b", "#9b796d", "#7b8c9d"];

const chart = {
    toolbar: { show: false },
    animations: { enabled: false },
    foreColor: "#78869a",
};

function trendOptions(points, color, axisFormatter, tooltipFormatter) {
    return {
        chart: { ...chart, zoom: { enabled: false } },
        colors: [color],
        dataLabels: { enabled: false },
        stroke: { curve: "straight", width: 2.5 },
        fill: { type: "gradient", gradient: { opacityFrom: 0.24, opacityTo: 0.04 } },
        markers: { size: points.length <= 7 ? 3 : 0 },
        grid: { borderColor: "rgba(148,163,184,.24)", strokeDashArray: 4 },
        xaxis: {
            categories: points.map(({ date }) => date),
            labels: { rotate: 0, trim: false, offsetY: 4 },
            axisBorder: { show: false },
            axisTicks: { show: false },
        },
        yaxis: { labels: { formatter: axisFormatter } },
        tooltip: { y: { formatter: tooltipFormatter } },
    };
}

function ChartPanel({ title, description, className = "", children }) {
    return (
        <section aria-label={title} className={`${panel} ${className}`}>
            <div className="px-4 pt-4 sm:px-5">
                <h3 className="text-sm font-bold text-[#304674] dark:text-[#c6d6ed]">{title}</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            </div>
            {children}
        </section>
    );
}

function EmptyChart({ children }) {
    return <p className="px-4 py-8 text-sm text-slate-500 dark:text-slate-400 sm:px-5">{children}</p>;
}

function StoreStatus({ count: total, active, copy, countFormatter }) {
    if (!total) return copy.noStores;

    const disconnected = total - active;
    return (
        <span className="inline-flex items-start gap-1.5">
            <span aria-hidden="true" className={`mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full ${disconnected > 0 ? "bg-amber-600 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400"}`} />
            {disconnected > 0 ? copy.disconnected(countFormatter.format(disconnected), disconnected) : copy.connected}
        </span>
    );
}

export default function Dashboard() {
    const showProfit = useAccess().can("finance.profit.view");
    const summaryGrid = `${metricGrid} ${showProfit ? "xl:grid-cols-4" : "md:grid-cols-3"}`;
    const storeSpan = showProfit ? "" : "min-[360px]:col-span-2 md:col-span-1";
    const { locale, text: { dashboard: copy, nav } } = useLanguage();
    const { rupiah, compactRupiah, count, compactNumber, shortDate } = useMemo(() => {
        const money = { style: "currency", currency: "IDR" };
        return {
            rupiah: new Intl.NumberFormat(locale, { ...money, maximumFractionDigits: 0 }),
            compactRupiah: new Intl.NumberFormat(locale, { ...money, notation: "compact", maximumFractionDigits: 1 }),
            count: new Intl.NumberFormat(locale),
            compactNumber: new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
            shortDate: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }),
        };
    }, [locale]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [days, setDays] = useState(7);
    const [stats, setStats] = useState(null);
    const tour = useOnboarding("dashboard", DASHBOARD_TOUR_STEPS.length);
    const tourSteps = useMemo(() => DASHBOARD_TOUR_STEPS.map((step, index) => ({ ...step, ...copy.tour[index] })), [copy.tour]);
    const periodOptions = periods.map((value) => ({ value, label: copy.lastDays(value) }));

    useEffect(() => {
        if (loadError) toast.error(copy.loadError, { id: "dashboard-load-error" });
    }, [loadError, copy.loadError]);

    useEffect(() => {
        let isMounted = true;

        const fetchDashboardData = async (silent = false) => {
            try {
                if (!silent) {
                    setLoading(true);
                    setLoadError(false);
                }
                const response = await axios.get(`/dashboard/stats?days=${days}`);
                if (isMounted) {
                    setStats({ ...response.data, loadedDays: days });
                }
            } catch (error) {
                console.error("Failed to fetch dashboard stats", error);
                if (isMounted && error?.response?.status !== 401 && !silent) {
                    setLoadError(true);
                }
            } finally {
                if (!silent && isMounted) setLoading(false);
            }
        };

        // Initial fetch with loading state
        fetchDashboardData(false);

        // Auto-refresh interval (silent fetch every 15 seconds)
        const interval = setInterval(() => {
            fetchDashboardData(true);
        }, 15000);

        return () => {
            isMounted = false;
            clearInterval(interval);
        };
    }, [days]);

    const storeCount = stats?.store_count ?? 0;
    const activeStores = stats?.active_store_count ?? 0;
    const selectedDays = stats?.loadedDays ?? days;
    const localizedPoint = (point) => ({
        ...point,
        date: point.date_iso ? shortDate.format(new Date(point.date_iso)) : point.date,
    });
    const profitTrend = (stats?.profit_trend ?? []).map(localizedPoint);
    const orderTrend = (stats?.order_trend ?? []).map(localizedPoint);
    const orderQuantity = (value) => copy.orderCount(count.format(value), value);
    const distribution = stats?.platform_distribution ?? [];
    const distributionOptions = {
        chart,
        labels: distribution.map(({ name }) => name.toLowerCase() === "tiktokshop" ? "TikTok Shop" : name),
        colors: distribution.map(({ name }, index) => platformColors[name.toLowerCase()] ?? otherPlatformColors[index % otherPlatformColors.length]),
        stroke: { show: false },
        dataLabels: { enabled: false },
        plotOptions: { pie: { donut: { size: "73%" } } },
        tooltip: { y: { formatter: orderQuantity } },
        legend: { position: "bottom", fontSize: "11px", itemMargin: { horizontal: 8, vertical: 4 } },
    };

    return (
        <AppLayout>
            <div className={pageSpacing}>
                <header>
                    <h1 className="text-xl font-bold text-[#304674] dark:text-[#c6d6ed] sm:text-2xl">{nav.dashboard}</h1>
                </header>

                {loading && !stats ? (
                    <div id="tour-metrics" role="status" className={summaryGrid}>
                        <span className="sr-only">{copy.loading}</span>
                        {Array.from({ length: showProfit ? 4 : 3 }, (_, index) => (
                            <div key={index} aria-hidden="true" className={`h-24 animate-pulse rounded-2xl border border-[#d5e0eb] bg-[#eff4f8] dark:border-[#344b63] dark:bg-[#263649] ${index === 2 ? storeSpan : ""}`} />
                        ))}
                    </div>
                ) : (
                    <section id="tour-metrics" aria-label={copy.summary} className={summaryGrid}>
                        <a href="/orders" target="_blank" rel="noopener noreferrer" className={metricLink}>
                            <DashboardMetricCard label={copy.toShip} value={stats ? count.format(stats.perlu_dikirim_count) : "—"} icon={ShoppingCart} tone="blue" compact />
                        </a>
                        <a href="/orders" target="_blank" rel="noopener noreferrer" className={metricLink}>
                            <DashboardMetricCard label={copy.gmv} value={stats ? rupiah.format(stats.gmv_today) : "—"} icon={Wallet} tone="slate" compact />
                        </a>
                        {showProfit && <a href="/profit-tracker" target="_blank" rel="noopener noreferrer" className={metricLink}>
                            <DashboardMetricCard label={copy.profit} value={stats ? rupiah.format(stats.profit_today) : "—"} icon={TrendingUp} tone="navy" compact />
                        </a>}
                        <a href="/stores" target="_blank" rel="noopener noreferrer" className={`${metricLink} ${storeSpan}`}>
                            <DashboardMetricCard
                                label={copy.stores}
                                value={stats ? count.format(activeStores) + " / " + count.format(storeCount) : "—"}
                                detail={stats && <StoreStatus count={storeCount} active={activeStores} copy={copy} countFormatter={count} />}
                                icon={Store}
                                tone="sand"
                                compact
                            />
                        </a>
                    </section>
                )}

                <section aria-labelledby="dashboard-trends-title" className="space-y-3 sm:space-y-4">
                    <div className={`${panel} flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 sm:px-5 sm:py-3.5`}>
                        <h2 id="dashboard-trends-title" className="text-sm font-bold text-[#304674] dark:text-[#c6d6ed]">{copy.trends}</h2>
                        <FinesheetSelect
                            value={days}
                            onChange={setDays}
                            options={periodOptions}
                            icon={CalendarDays}
                            ariaLabel={copy.period}
                            compact
                            showOptionIcons={false}
                            className="w-full sm:w-48"
                            menuMinWidth={192}
                        />
                    </div>

                    {loading && <p className="text-xs text-slate-500 dark:text-slate-400" role="status">{copy.loadingTrends}</p>}
                    <div id="tour-chart" aria-busy={loading} className="grid gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                        {showProfit && <ChartPanel title={copy.profitTitle} description={copy.profitDescription(selectedDays)}>
                            {profitTrend.length > 0 ? (
                                <DashboardChart type="area" options={trendOptions(profitTrend, "#5f83a8", compactRupiah.format, rupiah.format)} series={[{ name: copy.netProfit, data: profitTrend.map((item) => item.profit_amount) }]} />
                            ) : !loading && <EmptyChart>{copy.emptyProfit}</EmptyChart>}
                        </ChartPanel>}
                        <ChartPanel className={showProfit ? "" : "xl:order-2"} title={copy.platforms} description={copy.platformDescription}>
                            {distribution.length > 0 ? (
                                <div className="min-w-0 px-3 pb-2 pt-2 sm:px-4">
                                    <ReactApexChart type="donut" height={240} options={distributionOptions} series={distribution.map(({ value }) => value)} />
                                </div>
                            ) : !loading && <EmptyChart>{copy.emptyPlatforms}</EmptyChart>}
                        </ChartPanel>
                        <ChartPanel title={copy.orderTrend} description={copy.orderDescription} className={showProfit ? "xl:col-span-2" : ""}>
                            {orderTrend.length > 0 ? (
                                <DashboardChart type="area" options={trendOptions(orderTrend, "#b28d60", (value) => compactNumber.format(value), orderQuantity)} series={[{ name: copy.orderTotal, data: orderTrend.map((item) => item["Total Pesanan"]) }]} />
                            ) : !loading && <EmptyChart>{copy.emptyOrders}</EmptyChart>}
                        </ChartPanel>
                    </div>
                </section>
            </div>

            <OnboardingTour
                steps={tourSteps}
                isOpen={tour.isOpen}
                currentStep={tour.currentStep}
                onNext={tour.next}
                onPrev={tour.prev}
                onSkip={tour.skip}
                onFinish={tour.finish}
                onStart={tour.start}
            />
        </AppLayout>
    );
}
