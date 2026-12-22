import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { BarChart3, CalendarDays, ChevronRight, Link2, LoaderCircle, Megaphone, Package, Plus, RefreshCw, Store, Trash2, TrendingUp, TriangleAlert, Wallet } from "lucide-react";
import AppLayout from "../../views/components/layouts/AppLayout";
import DashboardMetricCard from "@/components/ui/DashboardMetricCard";
import FinesheetSelect from "@/components/ui/FinesheetSelect";
import ModalOverlay from "@/components/ui/ModalOverlay";
import OnboardingTour from "@/components/OnboardingTour";
import ProfitBreakdownModal from "@/components/ProfitBreakdownModal";
import { useOnboarding } from "@/hooks/useOnboarding";

const profitPanel = "min-w-0 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800";
const profitSectionTitle = "text-sm font-bold text-[#304674] dark:text-[#c6d6ed]";
const profitHeader = "flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-5 sm:py-4";
const profitNote = "mt-1 text-xs text-slate-500 dark:text-slate-400";
const profitSmallTile = "min-w-0 rounded-lg bg-[#f3f4f8] px-2.5 py-2 dark:bg-[#2b3243]";

const PROFIT_TOUR_STEPS = [
    {
        selector: "#tour-escrow-filter",
        title: "Filter Status Pesanan",
        description: "Pilih status pesanan yang masuk ke perhitungan escrow dan HPP real-time.",
        position: "bottom",
    },
    {
        selector: "#tour-profit-summary > :first-child",
        title: "Ringkasan Dana",
        description: "Bandingkan total escrow dan HPP dari kumpulan pesanan yang sama.",
        position: "bottom",
    },
    {
        selector: "#tour-store-profit > :nth-child(2) > :first-child, #tour-store-profit",
        title: "Rincian Per Toko",
        description: "Pantau jumlah pesanan, escrow, HPP, dan profit tiap toko.",
        position: "top",
    },
    {
        selector: "#tour-profit-analytics",
        title: "Analisis Periode",
        description: "Lihat pergerakan HPP, escrow, dan profit untuk tanggal atau periode yang dipilih.",
        position: "top",
    },
];

const FALLBACK_POLLING_INTERVAL = 60000;
const REALTIME_REFRESH_DELAY = 1200;
const ANALYTICS_REFRESH_DELAY = 5000;
const BACKGROUND_ANALYTICS_REFRESH_DELAY = 30000;
const ANALYTICS_SEGMENT_DAYS = 7;
const ANALYTICS_PERIODS = [
    { id: "today", label: "Hari Ini" },
    { id: "date", label: "Pilih Hari" },
    { id: "range", label: "Rentang" },
    { id: "last_3_days", label: "3 Hari" },
    { id: "last_7_days", label: "7 Hari" },
    { id: "last_14_days", label: "14 Hari" },
    { id: "last_30_days", label: "30 Hari" },
    { id: "last_60_days", label: "60 Hari" },
    { id: "last_90_days", label: "90 Hari" },
    { id: "month", label: "Per Bulan" },
    { id: "year", label: "Per Tahun" },
];

function localDateString(date = new Date()) {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function parseDateValue(value) {
    const [year, month, day] = String(value || "").split("-").map(Number);

    return new Date(Date.UTC(year, month - 1, day));
}

function formatDateValue(date) {
    return date.toISOString().slice(0, 10);
}

function shiftDateValue(value, days) {
    const date = parseDateValue(value);
    date.setUTCDate(date.getUTCDate() + days);

    return formatDateValue(date);
}

function splitDateRange(start, end, segmentDays = ANALYTICS_SEGMENT_DAYS) {
    const segments = [];
    let cursor = start;

    while (cursor <= end) {
        const candidateEnd = shiftDateValue(cursor, segmentDays - 1);
        const segmentEnd = candidateEnd < end ? candidateEnd : end;
        segments.push({ start: cursor, end: segmentEnd });
        cursor = shiftDateValue(segmentEnd, 1);
    }

    return segments;
}

function analyticsRequestPlan(filter, today) {
    let start = today;
    let end = today;
    let granularity = "day";

    if (filter.period === "date") {
        start = filter.date;
        end = filter.date;
    } else if (filter.period === "range") {
        start = filter.start;
        end = filter.end;
    } else if (/^last_\d+_days$/.test(filter.period)) {
        const dayCount = Number(filter.period.match(/\d+/)?.[0] || 1);
        start = shiftDateValue(today, -(dayCount - 1));
    } else if (filter.period === "month") {
        start = `${filter.month}-01`;
        const monthStart = parseDateValue(start);
        const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
        end = formatDateValue(monthEnd);
    } else if (filter.period === "year") {
        start = `${filter.year}-01-01`;
        end = String(filter.year) === today.slice(0, 4) ? today : `${filter.year}-12-31`;
        granularity = "month";
    }

    return {
        start,
        end,
        granularity,
        segments: splitDateRange(start, end),
    };
}

function mergeAnalyticsSegments(responses, filter, plan) {
    const segmentAnalytics = responses.map((response) => response.data.analytics).filter(Boolean);
    const dailyPoints = segmentAnalytics.flatMap((analytics) => analytics.points || []);
    const pointsByKey = new Map();

    dailyPoints.forEach((point) => {
        const key = plan.granularity === "month" ? String(point.key).slice(0, 7) : point.key;
        const existing = pointsByKey.get(key) || {
            key,
            order_count: 0,
            correction_count: 0,
            potential_adjustment_count: 0,
            estimated_escrow_count: 0,
            hpp_amount: 0,
            escrow_amount: 0,
            gross_profit_amount: 0,
            correction_profit_amount: 0,
            ad_spend_amount: 0,
            profit_amount: 0,
            ad_spend_synced: false,
            ad_spend_complete: true,
        };

        [
            "order_count",
            "correction_count",
            "potential_adjustment_count",
            "estimated_escrow_count",
            "hpp_amount",
            "escrow_amount",
            "gross_profit_amount",
            "correction_profit_amount",
            "ad_spend_amount",
            "profit_amount",
        ].forEach((field) => {
            existing[field] += Number(point[field] || 0);
        });
        existing.ad_spend_synced = existing.ad_spend_synced || Boolean(point.ad_spend_synced);
        existing.ad_spend_complete = existing.ad_spend_complete && Boolean(point.ad_spend_complete);
        pointsByKey.set(key, existing);
    });

    const points = Array.from(pointsByKey.values()).sort((left, right) => left.key.localeCompare(right.key));
    const sum = (field) => points.reduce((total, point) => total + Number(point[field] || 0), 0);
    const platformsIncluded = Array.from(new Set(segmentAnalytics.flatMap(
        (analytics) => analytics.ad_spend?.platforms_included || [],
    )));
    const syncedRecords = segmentAnalytics.reduce(
        (total, analytics) => total + Number(analytics.ad_spend?.synced_records || 0),
        0,
    );
    const lastSyncedAt = segmentAnalytics
        .map((analytics) => analytics.ad_spend?.last_synced_at)
        .filter(Boolean)
        .sort()
        .at(-1) || null;

    return {
        period: filter.period,
        start_date: plan.start,
        end_date: plan.end,
        granularity: plan.granularity,
        totals: {
            order_count: sum("order_count"),
            correction_count: sum("correction_count"),
            potential_adjustment_count: sum("potential_adjustment_count"),
            estimated_escrow_count: sum("estimated_escrow_count"),
            hpp_amount: sum("hpp_amount"),
            escrow_amount: sum("escrow_amount"),
            gross_profit_amount: sum("gross_profit_amount"),
            correction_profit_amount: sum("correction_profit_amount"),
            ad_spend_amount: sum("ad_spend_amount"),
            profit_amount: sum("profit_amount"),
        },
        points,
        ad_spend: {
            available: syncedRecords > 0,
            amount: sum("ad_spend_amount"),
            platforms_included: platformsIncluded,
            platforms_pending: ["Shopee", "Tiktokshop"].filter(
                (platform) => !platformsIncluded.includes(platform),
            ),
            is_partial: platformsIncluded.length < 2,
            coverage_complete: segmentAnalytics.length > 0
                && segmentAnalytics.every((analytics) => Boolean(analytics.ad_spend?.coverage_complete)),
            synced_records: syncedRecords,
            last_synced_at: lastSyncedAt,
        },
    };
}

function formatRp(value) {
    return "Rp " + Number(value || 0).toLocaleString("id-ID");
}

function formatPeriodLabel(key, granularity) {
    const suffix = granularity === "month" ? "-01" : "";
    const date = new Date(`${key}${suffix}T00:00:00`);

    if (Number.isNaN(date.getTime())) return key;

    return new Intl.DateTimeFormat("id-ID", granularity === "month"
        ? { month: "long", year: "numeric" }
        : { day: "2-digit", month: "short", year: "numeric" }
    ).format(date);
}

function formatSelectedDate(value) {
    if (!value) return "Belum dipilih";

    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
    }).format(date);
}

function DatePickerField({ id, label, value, onChange, min, max }) {
    return (
        <label htmlFor={id} className="group block min-w-0">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</span>
            <span className="flex min-h-[68px] items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm transition-colors focus-within:border-[#304674] focus-within:ring-2 focus-within:ring-[#304674]/10 dark:border-slate-700 dark:bg-slate-800 dark:focus-within:border-blue-500 dark:focus-within:ring-blue-500/10">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                    <CalendarDays aria-hidden="true" size={18} strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {formatSelectedDate(value)}
                    </span>
                    <input
                        id={id}
                        type="date"
                        value={value}
                        min={min}
                        max={max}
                        onChange={(event) => onChange(event.target.value)}
                        className="mt-0.5 block w-full cursor-pointer border-0 bg-transparent p-0 text-xs text-slate-500 shadow-none focus:ring-0 dark:text-slate-400"
                    />
                </span>
            </span>
        </label>
    );
}

function FilterDropdown({ id, value, onChange, options, label, icon, className }) {
    return (
        <div id={id} className={className}>
            <FinesheetSelect
                ariaLabel={label}
                value={value}
                onChange={onChange}
                options={options}
                icon={icon}
                showOptionIcons={false}
                compact
            />
        </div>
    );
}

const PLATFORM_CONFIG = {
    Shopee: {
        bg: "bg-[#f8f4ec] dark:bg-[#39332b]",
        text: "text-[#604d37] dark:text-[#f2e6d3]",
        border: "border-[#e8dfcf] dark:border-[#534837]",
        icon: <img src="/Marketplace-logo/shopee.png" alt="Shopee" className="h-5 w-5 object-contain" />,
    },
    Tokopedia: {
        bg: "bg-[#eff4f8] dark:bg-[#263649]",
        text: "text-[#304674] dark:text-[#dbeaf8]",
        border: "border-[#d5e0eb] dark:border-[#344b63]",
        icon: "T",
    },
    Tiktokshop: {
        bg: "bg-gray-100 dark:bg-slate-700",
        text: "text-black dark:text-white",
        border: "border-gray-200 dark:border-slate-600",
        icon: <img src="/Marketplace-logo/tts.png" alt="TikTok Shop" className="h-5 w-5 object-contain" />,
    },
};

function SkeletonCards() {
    return (
        <div className="animate-pulse space-y-3 sm:space-y-4">
            <div className="grid gap-2.5 min-[360px]:grid-cols-2 sm:gap-4">
                {[1, 2].map((item) => (
                    <div key={item} className="h-24 rounded-2xl bg-[#eff4f8] dark:bg-[#263649]" />
                ))}
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((item) => (
                    <div key={item} className="h-52 rounded-xl bg-slate-200 dark:bg-slate-700" />
                ))}
            </div>
            <div className="h-80 rounded-xl bg-slate-200 dark:bg-slate-700" />
        </div>
    );
}

function AnalyticsLoadingNotice({ hasPreviousData = false, progress = 0 }) {
    return (
        <div
            data-testid="profit-analytics-loading"
            role="status"
            aria-live="polite"
            className="relative overflow-hidden rounded-xl border border-[#d5e0eb] bg-[#eff4f8] px-4 py-3 dark:border-[#344b63] dark:bg-[#263649]"
        >
            <div className="flex items-center gap-3 pr-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-[#304674] shadow-sm dark:bg-slate-800 dark:text-blue-300">
                    <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <p className="text-xs font-bold text-[#304674] dark:text-blue-200">
                        Memuat analisis profit terbaru... {progress > 0 ? `${progress}%` : ""}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-5 text-slate-600 dark:text-slate-300">
                        {hasPreviousData
                            ? "Data sebelumnya tetap ditampilkan sampai hasil terbaru selesai dimuat."
                            : "Rentang data yang besar dapat membutuhkan waktu lebih lama."}
                    </p>
                </div>
            </div>
            <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-blue-100 dark:bg-blue-950/50" aria-hidden="true">
                <span
                    className="block h-full bg-[#304674] transition-[width] duration-300 dark:bg-blue-400"
                    style={{ width: `${Math.max(progress, 4)}%` }}
                />
            </div>
        </div>
    );
}

function EscrowMetricCard({ label, value, orders, activeOrders, settledOrders, icon, tone }) {
    return (
        <DashboardMetricCard
            label={label}
            value={value == null ? "\u2014" : formatRp(value)}
            icon={icon}
            tone={tone}
            detail={<>
                <p>{Number(orders || 0).toLocaleString("id-ID")} masih dalam escrow</p>
                <p>{Number(activeOrders || 0).toLocaleString("id-ID")} pesanan aktif{Number(settledOrders || 0) > 0 && (
                    ` \u00b7 ${Number(settledOrders).toLocaleString("id-ID")} masuk saldo`
                )}</p>
            </>}
            compact
        />
    );
}

function formatSyncTime(value) {
    if (!value) return "Belum pernah disinkronkan";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
    }).format(date);
}

function TiktokAdsAccountManagement({ stores, onSynced }) {
    const [status, setStatus] = useState(null);
    const [loading, setLoading] = useState(true);
    const [syncingTarget, setSyncingTarget] = useState(null);
    const [removingAccountId, setRemovingAccountId] = useState(null);
    const [accountToRemove, setAccountToRemove] = useState(null);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const syncPollRef = useRef(null);

    useEffect(() => () => {
        if (syncPollRef.current) {
            window.clearInterval(syncPollRef.current);
        }
    }, []);

    const loadStatus = useCallback(async () => {
        const response = await axios.get("/api/tiktok-ads/status");
        setStatus(response.data);
        return response.data;
    }, []);

    useEffect(() => {
        let active = true;
        loadStatus()
            .catch((requestError) => {
                if (active) setError(requestError.response?.data?.message || "Status TikTok Ads belum dapat dimuat.");
            })
            .finally(() => active && setLoading(false));
        return () => { active = false; };
    }, [loadStatus]);

    const updateStore = async (accountId, storeId) => {
        setError("");
        try {
            await axios.put(`/api/tiktok-ads/accounts/${accountId}/store`, {
                store_id: storeId ? Number(storeId) : null,
            });
            await loadStatus();
            setMessage("Pemetaan advertiser account diperbarui.");
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Pemetaan toko gagal diperbarui.");
        }
    };

    const removeAccount = async (account) => {
        setAccountToRemove(null);
        setRemovingAccountId(account.id);
        setError("");
        try {
            const response = await axios.delete(`/api/tiktok-ads/accounts/${account.id}`);
            await loadStatus();
            setMessage(response.data.message);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Advertiser account gagal dihapus.");
        } finally {
            setRemovingAccountId(null);
        }
    };

    const sync = async (account = null) => {
        if (syncPollRef.current) {
            window.clearInterval(syncPollRef.current);
            syncPollRef.current = null;
        }

        const target = account?.id || "all";
        setSyncingTarget(target);
        setError("");
        setMessage("");
        const previousAccounts = new Map(
            (status?.accounts || []).map((item) => [item.id, {
                lastSyncedAt: item.last_synced_at,
                lastError: item.last_error,
            }]),
        );

        try {
            const payload = { days: 366 };
            if (account?.id) payload.account_id = account.id;
            const response = await axios.post("/api/tiktok-ads/sync", payload);
            setMessage(response.data.message);
            const queuedAccountIds = response.data.account_ids || (account?.id ? [account.id] : []);

            let attempts = 0;
            syncPollRef.current = window.setInterval(async () => {
                attempts += 1;
                try {
                    const nextStatus = await loadStatus();
                    const nextAccounts = nextStatus?.accounts || [];
                    const finished = queuedAccountIds.length > 0 && queuedAccountIds.every((accountId) => {
                        const nextAccount = nextAccounts.find((item) => item.id === accountId);
                        const previous = previousAccounts.get(accountId);
                        return Boolean(nextAccount && (
                            (nextAccount.last_synced_at && nextAccount.last_synced_at !== previous?.lastSyncedAt)
                            || (nextAccount.last_error && nextAccount.last_error !== previous?.lastError)
                        ));
                    });

                    if (finished || attempts >= 24) {
                        window.clearInterval(syncPollRef.current);
                        syncPollRef.current = null;
                        setSyncingTarget(null);
                        if (finished) onSynced?.();
                    }
                } catch {
                    if (attempts >= 24) {
                        window.clearInterval(syncPollRef.current);
                        syncPollRef.current = null;
                        setSyncingTarget(null);
                    }
                }
            }, 5000);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Sinkronisasi TikTok Ads gagal dimulai.");
            setSyncingTarget(null);
        }
    };

    const tiktokStoreOptions = [
        { value: "", label: "Belum dipetakan" },
        ...stores
            .filter((store) => String(store.platform).toLowerCase() === "tiktokshop")
            .map((store) => ({ value: String(store.id), label: store.store_name })),
    ];
    const accounts = status?.accounts || [];
    const mappedAccounts = accounts.filter((account) => account.store?.id);

    return (
        <section className="space-y-3 sm:space-y-4" aria-labelledby="tiktok-advertiser-management-title">
            <div className={`${profitPanel} ${profitHeader}`}>
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 id="tiktok-advertiser-management-title" className={profitSectionTitle}>Manajemen Akun TikTok Advertiser</h2>
                        <span className={`rounded-md px-2 py-1 text-[10px] font-bold ${status?.connected ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300"}`}>
                            {status?.connected ? `${accounts.length} akun terhubung` : "Belum terhubung"}
                        </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Tambahkan advertiser, petakan ke toko TikTok Shop, lalu sinkronkan spend dan campaign.</p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                    <a href="/connect/tiktok-ads" className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-bold text-[#304674] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300 dark:hover:bg-slate-700">
                        {status?.connected ? <Plus size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
                        {status?.connected ? "Tambah akun" : "Hubungkan TikTok Ads"}
                    </a>
                    <button
                        type="button"
                        onClick={() => sync()}
                        disabled={!status?.connected || mappedAccounts.length === 0 || syncingTarget !== null}
                        className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#304674] px-3 text-xs font-bold text-white transition-colors hover:bg-[#26385e] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#334b79] dark:hover:bg-[#2c3f66]"
                    >
                        {syncingTarget === "all" ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
                        {syncingTarget === "all" ? "Menyinkronkan..." : "Sinkron semua"}
                    </button>
                </div>
            </div>

            <div className={profitPanel}>
                <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-[10px] leading-relaxed text-slate-500 dark:border-slate-700 dark:bg-slate-900/30 dark:text-slate-400">
                    Business Center ID bukan advertiser ID. Cocokkan ID akun dengan akun utama atau akun GMV Max pada TikTok Shop sebelum memetakannya.
                </div>
                {loading ? (
                    <div className="flex items-center gap-2 px-4 py-5 text-xs text-slate-500"><LoaderCircle size={15} className="animate-spin" /> Memuat akun advertiser...</div>
                ) : accounts.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-700">
                        {accounts.map((account) => {
                            const isSyncing = syncingTarget === account.id;
                            return (
                            <div key={account.id} className="grid gap-3 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_240px_auto] lg:items-center">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="break-words text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">{account.advertiser_name || `Advertiser ${account.advertiser_id}`}</p>
                                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${account.store?.id ? "bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]" : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"}`}>
                                            {account.store?.id ? "Terpetakan" : "Belum dipetakan"}
                                        </span>
                                    </div>
                                    <p className="truncate text-[10px] text-slate-400">Advertiser ID {account.advertiser_id}{account.currency ? ` / ${account.currency}` : ""}</p>
                                    <p className="mt-1 text-[10px] text-slate-400">Sinkron terakhir {formatSyncTime(account.last_synced_at)}</p>
                                    {account.last_error && <p className="mt-1 line-clamp-2 text-[10px] font-medium text-red-600 dark:text-red-400">{account.last_error}</p>}
                                </div>
                                <FilterDropdown
                                    id={`tiktok-account-store-${account.id}`}
                                    label={`Toko untuk ${account.advertiser_name || account.advertiser_id}`}
                                    value={account.store?.id ? String(account.store.id) : ""}
                                    onChange={(value) => updateStore(account.id, value)}
                                    options={tiktokStoreOptions}
                                    icon={Store}
                                    className="min-w-0"
                                />
                                <div className="flex items-center gap-2 lg:justify-end">
                                    <button
                                        type="button"
                                        title={account.store?.id ? "Sinkronkan advertiser ini" : "Petakan toko sebelum sinkronisasi"}
                                        aria-label={`Sinkronkan advertiser ${account.advertiser_name || account.advertiser_id}`}
                                        disabled={!account.store?.id || syncingTarget !== null}
                                        onClick={() => sync(account)}
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#304674] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300 dark:hover:bg-slate-700"
                                    >
                                        {isSyncing ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                                    </button>
                                    <button
                                        type="button"
                                        title="Hapus advertiser dari Finesheet"
                                        aria-label={`Hapus advertiser ${account.advertiser_name || account.advertiser_id}`}
                                        disabled={removingAccountId === account.id}
                                        onClick={() => setAccountToRemove(account)}
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-100 bg-red-50 text-red-600 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/40 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
                                    >
                                        {removingAccountId === account.id ? <LoaderCircle size={15} className="animate-spin" /> : <Trash2 size={15} />}
                                    </button>
                                </div>
                            </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex flex-col items-start gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada advertiser account yang ditambahkan ke Finesheet.</p>
                        <a href="/connect/tiktok-ads" className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#304674] px-3 text-xs font-bold text-white hover:bg-[#26385e] dark:bg-[#334b79] dark:hover:bg-[#2c3f66]">
                            <Plus size={15} /> Tambah akun
                        </a>
                    </div>
                )}

                {(message || error) && (
                    <div className={`border-t px-4 py-2 text-[11px] font-medium ${error ? "border-red-100 bg-red-50 text-red-700 dark:border-red-900/40 dark:bg-red-900/20 dark:text-red-300" : "border-blue-100 bg-blue-50 text-[#304674] dark:border-blue-900/40 dark:bg-blue-900/20 dark:text-blue-300"}`}>
                        {error || message}
                    </div>
                )}
            </div>
            {accountToRemove && (
                <ModalOverlay confirmation onBackdropClick={() => setAccountToRemove(null)}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="remove-advertiser-title"
                        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-800 sm:p-6"
                        onKeyDown={(event) => {
                            if (event.key === "Escape") setAccountToRemove(null);
                        }}
                    >
                        <h2 id="remove-advertiser-title" className="finesheet-modal-title text-lg font-bold text-[#304674] dark:text-[#dbeaf8]">Hapus advertiser?</h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Akun <strong className="break-words">{accountToRemove.advertiser_name || accountToRemove.advertiser_id}</strong> akan dihapus dari Finesheet. Otorisasi di TikTok tetap aktif.
                        </p>
                        <div className="finesheet-modal-actions mt-5 flex flex-wrap justify-end gap-2">
                            <button type="button" autoFocus onClick={() => setAccountToRemove(null)} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Batal</button>
                            <button type="button" onClick={() => removeAccount(accountToRemove)} className="rounded-md bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">Hapus</button>
                        </div>
                    </div>
                </ModalOverlay>
            )}
        </section>
    );
}

function TiktokAdsCampaignSummary({ analytics, selectedStore, refreshKey }) {
    const [campaigns, setCampaigns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        if (!analytics?.start_date || !analytics?.end_date) return undefined;

        setLoading(true);
        const params = { start: analytics.start_date, end: analytics.end_date };
        if (selectedStore) params.store_id = selectedStore;
        axios.get("/api/tiktok-ads/campaigns", { params })
            .then((response) => {
                if (!active) return;
                setCampaigns(response.data.campaigns || []);
                setError("");
            })
            .catch((requestError) => {
                if (active) setError(requestError.response?.data?.message || "Data campaign TikTok Ads belum dapat dimuat.");
            })
            .finally(() => active && setLoading(false));

        return () => { active = false; };
    }, [analytics?.end_date, analytics?.start_date, refreshKey, selectedStore]);

    return (
        <div className={`${profitPanel} px-4 py-3`}>
            <div className="mb-2 flex items-center justify-between gap-3">
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"><BarChart3 size={14} /> Campaign TikTok Ads teratas</p>
                <span className="text-[10px] text-slate-400">{analytics?.start_date} - {analytics?.end_date}</span>
            </div>
            {loading ? (
                <p className="flex items-center gap-2 py-2 text-[11px] text-slate-400"><LoaderCircle size={14} className="animate-spin" /> Memuat campaign...</p>
            ) : error ? (
                <p className="py-2 text-[11px] font-medium text-red-600 dark:text-red-400">{error}</p>
            ) : campaigns.length > 0 ? (
                <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                    {campaigns.slice(0, 6).map((campaign) => (
                        <div key={campaign.campaign_id} className="flex items-center justify-between gap-3 text-xs">
                            <span className="min-w-0 truncate text-slate-600 dark:text-slate-300" title={campaign.campaign_name || campaign.campaign_id}>{campaign.campaign_name || campaign.campaign_id}</span>
                            <span className="shrink-0 font-bold text-[#604d37] dark:text-[#f2e6d3]">{formatRp(campaign.amount)}</span>
                        </div>
                    ))}
                </div>
            ) : <p className="py-2 text-[11px] leading-5 text-slate-400">Belum ada data campaign pada rentang ini.</p>}
        </div>
    );
}

export default function ProfitTracker() {
    const tour = useOnboarding("profit", PROFIT_TOUR_STEPS.length);
    const today = localDateString();
    const threeDaysAgo = localDateString(new Date(Date.now() - (2 * 24 * 60 * 60 * 1000)));
    const [data, setData] = useState(null);
    const [realtimeLoading, setRealtimeLoading] = useState(true);
    const [analyticsLoading, setAnalyticsLoading] = useState(true);
    const [realtimeRefreshing, setRealtimeRefreshing] = useState(false);
    const [analyticsRefreshing, setAnalyticsRefreshing] = useState(false);
    const [realtimeError, setRealtimeError] = useState("");
    const [analyticsError, setAnalyticsError] = useState("");
    const [analyticsProgress, setAnalyticsProgress] = useState(0);
    const [realtimeReady, setRealtimeReady] = useState(false);
    const fetchRealtimeRef = useRef(null);
    const fetchAnalyticsRef = useRef(null);
    const realtimeAbortControllerRef = useRef(null);
    const analyticsAbortControllerRef = useRef(null);
    const realtimeRefreshTimeoutRef = useRef(null);
    const analyticsRefreshTimeoutRef = useRef(null);
    const realtimeRequestSequenceRef = useRef(0);
    const analyticsRequestSequenceRef = useRef(0);
    const [selectedStore, setSelectedStore] = useState("");
    const [escrowFilters, setEscrowFilters] = useState({
        include_perlu_dikirim: 1,
        include_dikirim: 1,
        include_return: 0,
    });
    const [analyticsFilter, setAnalyticsFilter] = useState({
        period: "last_3_days",
        date: today,
        start: threeDaysAgo,
        end: today,
        month: today.slice(0, 7),
        year: today.slice(0, 4),
    });
    const [selectedBreakdownPoint, setSelectedBreakdownPoint] = useState(null);
    const [tiktokAdsRefreshKey, setTiktokAdsRefreshKey] = useState(0);

    const fetchRealtime = useCallback(async ({ silent = false } = {}) => {
        const requestSequence = ++realtimeRequestSequenceRef.current;
        realtimeAbortControllerRef.current?.abort();
        const abortController = new AbortController();
        realtimeAbortControllerRef.current = abortController;

        if (silent) {
            setRealtimeRefreshing(true);
        } else {
            setRealtimeLoading(true);
            setRealtimeError("");
        }

        try {
            const params = {
                ...escrowFilters,
                include_analytics: 0,
                include_realtime: 1,
            };

            const response = await axios.get("/api/profit-tracker", {
                params,
                signal: abortController.signal,
            });

            if (requestSequence !== realtimeRequestSequenceRef.current) return;

            setData((previous) => ({ ...(previous || {}), ...response.data }));
            setRealtimeError("");
        } catch (requestError) {
            if (requestSequence !== realtimeRequestSequenceRef.current) return;
            if (requestError.code === "ERR_CANCELED") return;

            console.error(requestError);
            setRealtimeError(requestError.response?.data?.message || "Ringkasan real-time belum dapat dimuat.");
        } finally {
            if (requestSequence === realtimeRequestSequenceRef.current) {
                setRealtimeLoading(false);
                setRealtimeRefreshing(false);
                setRealtimeReady(true);
            }
        }
    }, [escrowFilters]);

    const fetchAnalytics = useCallback(async ({ silent = false } = {}) => {
        const requestSequence = ++analyticsRequestSequenceRef.current;
        analyticsAbortControllerRef.current?.abort();
        const abortController = new AbortController();
        analyticsAbortControllerRef.current = abortController;
        const plan = analyticsRequestPlan(analyticsFilter, today);

        if (silent) {
            setAnalyticsRefreshing(true);
        } else {
            setAnalyticsLoading(true);
            setAnalyticsError("");
        }
        setAnalyticsProgress(0);

        try {
            const responses = [];

            for (let index = 0; index < plan.segments.length; index += 1) {
                const segment = plan.segments[index];
                const params = {
                    analytics_period: "range",
                    analytics_start: segment.start,
                    analytics_end: segment.end,
                    include_analytics: 1,
                    include_realtime: 0,
                };
                if (selectedStore) params.store_id = selectedStore;

                const response = await axios.get("/api/profit-tracker", {
                    params,
                    signal: abortController.signal,
                });
                responses.push(response);

                if (requestSequence === analyticsRequestSequenceRef.current) {
                    setAnalyticsProgress(Math.round(((index + 1) / plan.segments.length) * 100));
                }
            }

            if (requestSequence !== analyticsRequestSequenceRef.current) return;

            const responseData = responses.at(-1)?.data || {};
            const analytics = mergeAnalyticsSegments(responses, analyticsFilter, plan);
            setData((previous) => ({
                ...(previous || {}),
                store_options: responseData.store_options || previous?.store_options || [],
                selected_store_id: responseData.selected_store_id ?? previous?.selected_store_id ?? null,
                analytics,
            }));
            setAnalyticsError("");
        } catch (requestError) {
            if (requestSequence !== analyticsRequestSequenceRef.current) return;
            if (requestError.code === "ERR_CANCELED") return;

            console.error(requestError);
            setAnalyticsError(requestError.response?.data?.message || "Analisis profit belum dapat dimuat.");
        } finally {
            if (requestSequence === analyticsRequestSequenceRef.current) {
                setAnalyticsLoading(false);
                setAnalyticsRefreshing(false);
            }
        }
    }, [analyticsFilter, selectedStore, today]);

    useEffect(() => {
        fetchRealtime();
    }, [fetchRealtime]);

    useEffect(() => {
        if (realtimeReady) fetchAnalytics();
    }, [fetchAnalytics, realtimeReady]);

    useEffect(() => {
        fetchRealtimeRef.current = fetchRealtime;
    }, [fetchRealtime]);

    useEffect(() => {
        fetchAnalyticsRef.current = fetchAnalytics;
    }, [fetchAnalytics]);

    useEffect(() => {
        const handleOrderEvent = () => {
            if (realtimeRefreshTimeoutRef.current) {
                clearTimeout(realtimeRefreshTimeoutRef.current);
            }

            realtimeRefreshTimeoutRef.current = setTimeout(() => {
                realtimeRefreshTimeoutRef.current = null;
                fetchRealtimeRef.current?.({ silent: true });
            }, REALTIME_REFRESH_DELAY);

            if (analyticsRefreshTimeoutRef.current) {
                clearTimeout(analyticsRefreshTimeoutRef.current);
            }

            analyticsRefreshTimeoutRef.current = setTimeout(() => {
                analyticsRefreshTimeoutRef.current = null;
                fetchAnalyticsRef.current?.({ silent: true });
            }, BACKGROUND_ANALYTICS_REFRESH_DELAY);
        };

        const handleAnalyticsEvent = () => {
            if (analyticsRefreshTimeoutRef.current) {
                clearTimeout(analyticsRefreshTimeoutRef.current);
            }

            analyticsRefreshTimeoutRef.current = setTimeout(() => {
                analyticsRefreshTimeoutRef.current = null;
                fetchAnalyticsRef.current?.({ silent: true });
            }, ANALYTICS_REFRESH_DELAY);
        };

        window.addEventListener("order-created", handleOrderEvent);
        window.addEventListener("order-updated", handleOrderEvent);
        window.addEventListener("profit-analytics-updated", handleAnalyticsEvent);

        return () => {
            if (realtimeRefreshTimeoutRef.current) {
                clearTimeout(realtimeRefreshTimeoutRef.current);
            }
            if (analyticsRefreshTimeoutRef.current) {
                clearTimeout(analyticsRefreshTimeoutRef.current);
            }
            window.removeEventListener("order-created", handleOrderEvent);
            window.removeEventListener("order-updated", handleOrderEvent);
            window.removeEventListener("profit-analytics-updated", handleAnalyticsEvent);
            realtimeAbortControllerRef.current?.abort();
            analyticsAbortControllerRef.current?.abort();
        };
    }, []);

    useEffect(() => {
        const refreshIfRealtimeUnavailable = () => {
            const connectionState = window.Echo?.connector?.pusher?.connection?.state;
            const realtimeConnected = connectionState === "connected";

            if (document.visibilityState === "visible" && !realtimeConnected) {
                fetchRealtimeRef.current?.({ silent: true });
            }
        };

        const interval = setInterval(refreshIfRealtimeUnavailable, FALLBACK_POLLING_INTERVAL);
        document.addEventListener("visibilitychange", refreshIfRealtimeUnavailable);

        return () => {
            clearInterval(interval);
            document.removeEventListener("visibilitychange", refreshIfRealtimeUnavailable);
        };
    }, []);

    const toggleFilter = (key) => {
        setEscrowFilters((previous) => ({
            ...previous,
            [key]: previous[key] === 1 ? 0 : 1,
        }));
    };

    const updateAnalyticsFilter = (key, value) => {
        setAnalyticsFilter((previous) => ({ ...previous, [key]: value }));
    };

    const openBreakdown = (point) => {
        setSelectedBreakdownPoint({
            ...point,
            label: formatPeriodLabel(point.key, analytics?.granularity),
        });
    };

    const analytics = data?.analytics;
    const storeOptions = [
        { value: "", label: "Semua Toko" },
        ...(data?.store_options || []).map((store) => ({
            value: String(store.id),
            label: store.store_name,
            detail: store.platform,
        })),
    ];
    const periodOptions = ANALYTICS_PERIODS.map((period) => ({
        value: period.id,
        label: period.label,
    }));

    return (
        <AppLayout>
            <div className="mx-auto min-w-0 max-w-[1600px]">
                <div className="space-y-4 sm:space-y-5">
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                        <div>
                            <h1 className="text-xl font-bold text-[#304674] dark:text-[#c6d6ed] sm:text-2xl">Profit & Cashflow Tracker</h1>
                            <p className="text-sm text-gray-500 dark:text-slate-400">Pantau escrow, HPP, dan profit seluruh toko dalam satu tampilan.</p>
                        </div>

                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                            <div className="inline-flex items-center gap-2 self-start py-1.5">
                                {realtimeLoading || analyticsLoading || realtimeRefreshing || analyticsRefreshing ? (
                                    <LoaderCircle className="h-3.5 w-3.5 animate-spin text-[#304674] motion-reduce:animate-none dark:text-blue-300" aria-hidden="true" />
                                ) : (
                                    <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                                )}
                                <span className="text-xs font-semibold text-[#38465f] dark:text-[#e0e5f0]">
                                    {realtimeLoading || analyticsLoading
                                        ? "Memuat data terbaru..."
                                        : realtimeRefreshing || analyticsRefreshing
                                            ? "Memperbarui data..."
                                            : "Real-time aktif"}
                                </span>
                            </div>
                        </div>
                    </div>

                    <section className="space-y-3 sm:space-y-4" aria-labelledby="realtime-finance-title">
                        <div className={profitPanel}>
                            <div className="px-3.5 pt-3.5 sm:px-5 sm:pt-4">
                                <h2 id="realtime-finance-title" className={profitSectionTitle}>Real-time Escrow and HPP Data</h2>
                                <p className={profitNote}>Dana aktif berdasarkan status pesanan yang dipilih.</p>
                            </div>

                            <div id="tour-escrow-filter" role="group" aria-label="Filter Status Escrow" className="flex flex-wrap items-center gap-2 px-3.5 pb-3.5 pt-2.5 sm:px-5 sm:pb-4">
                                <span className="mr-1 text-xs font-semibold text-slate-500 dark:text-slate-400">Filter Status Escrow:</span>
                                {[
                                    ["include_perlu_dikirim", "Perlu Dikirim"],
                                    ["include_dikirim", "Dikirim"],
                                    ["include_return", "Return / Batal Setelah Dikirim"],
                                ].map(([key, label]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-pressed={escrowFilters[key] === 1}
                                        onClick={() => toggleFilter(key)}
                                        className={`min-h-8 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] ${escrowFilters[key] === 1
                                            ? "border-[#304674] bg-[#304674] text-white dark:border-[#526689] dark:bg-[#334b79]"
                                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                        }`}
                                    >
                                        {label}
                                    </button>
                                ))}
                                <span className="w-full text-[11px] text-slate-500 dark:text-slate-400">Pesanan selesai tidak masuk saldo real-time.</span>
                            </div>
                        </div>

                        {realtimeLoading && !data?.stores ? (
                            <SkeletonCards />
                        ) : data?.stores && (
                            <div id="tour-profit-summary" className="grid gap-2.5 min-[360px]:grid-cols-2 sm:gap-4">
                                <EscrowMetricCard
                                    label="Total Dana Escrow"
                                    value={data.total_escrow_amount}
                                    orders={data.total_order_count}
                                    activeOrders={data.total_active_order_count}
                                    settledOrders={data.total_settled_order_count}
                                    icon={Wallet}
                                    tone="navy"
                                />
                                <EscrowMetricCard
                                    label="Total Dana HPP"
                                    value={data.total_hpp_amount}
                                    orders={data.total_order_count}
                                    activeOrders={data.total_active_order_count}
                                    settledOrders={data.total_settled_order_count}
                                    icon={Package}
                                    tone="slate"
                                />
                            </div>
                        )}
                    </section>

                    {!realtimeLoading && realtimeError && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-300">
                            {realtimeError}
                        </div>
                    )}

                    {data && (
                        <>
                            <section id="tour-store-profit" className="space-y-4" aria-labelledby="store-breakdown-title">
                                <div className={`${profitPanel} ${profitHeader}`}>
                                    <h2 id="store-breakdown-title" className={`flex items-center gap-2 ${profitSectionTitle}`}>
                                        <Store size={16} aria-hidden="true" />
                                        Rincian Per Toko
                                    </h2>
                                    <span className="text-right text-xs text-gray-500 dark:text-slate-400">Diurutkan berdasarkan nominal escrow</span>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
                                    {data.stores?.map((store) => {
                                        const theme = PLATFORM_CONFIG[store.platform] || {
                                            bg: "bg-gray-50",
                                            text: "text-gray-600",
                                            border: "border-gray-100",
                                            icon: "?",
                                        };
                                        const visibleStatusMetrics = [
                                            escrowFilters.include_perlu_dikirim === 1 && { key: "perlu_dikirim", label: "Perlu Dikirim" },
                                            escrowFilters.include_dikirim === 1 && { key: "dikirim", label: "Dikirim" },
                                            escrowFilters.include_return === 1 && { key: "return_cancel", label: "Return / Batal" },
                                        ].filter(Boolean);

                                        return (
                                            <div key={store.id} className={`${profitPanel} flex h-full flex-col p-3.5 sm:p-4`}>
                                                <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-lg font-bold shadow-sm ${theme.bg} ${theme.text} ${theme.border}`}>
                                                            {theme.icon}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <h3 className="break-words text-sm font-bold text-[#304674] dark:text-[#dbeaf8]" title={store.store_name}>{store.store_name}</h3>
                                                            <p className="text-[10px] uppercase text-gray-400 dark:text-slate-500">{store.platform}</p>
                                                            <p className="mt-1 text-[10px] font-medium text-gray-500 dark:text-slate-400">
                                                                {Number(store.active_order_count || 0).toLocaleString("id-ID")} aktif
                                                                {Number(store.settled_order_count || 0) > 0 && (
                                                                    <> · {Number(store.settled_order_count).toLocaleString("id-ID")} masuk saldo</>
                                                                )}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <span className="text-[11px] font-semibold tabular-nums text-[#304674] dark:text-[#dbeaf8]">
                                                        {store.included_order_count} dalam escrow
                                                    </span>
                                                </div>

                                                {visibleStatusMetrics.length > 0 && (
                                                    <div className="mb-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${visibleStatusMetrics.length}, minmax(0, 1fr))` }}>
                                                        {visibleStatusMetrics.map((metric) => (
                                                            <div key={metric.key} className={profitSmallTile}>
                                                                <p className="text-base font-bold leading-none tabular-nums text-[#38465f] dark:text-[#e0e5f0]">{store.status_counts?.[metric.key] || 0}</p>
                                                                <p className="mt-1 text-[10px] font-medium leading-tight text-gray-500 dark:text-slate-400">{metric.label}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                <div className="mt-auto space-y-2.5">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <span className="text-[11px] font-medium text-gray-500 dark:text-slate-400">Escrow</span>
                                                        <span className="text-sm font-bold text-[#304674] dark:text-blue-400">{formatRp(store.escrow)}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-3">
                                                        <span className="text-[11px] font-medium text-gray-500 dark:text-slate-400">HPP</span>
                                                        <span className="text-sm font-bold text-gray-800 dark:text-white">{formatRp(store.hpp)}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-3 border-t border-dashed border-gray-200 pt-2.5 dark:border-slate-700">
                                                        <span className="text-[11px] font-semibold text-gray-600 dark:text-slate-300">Profit</span>
                                                        <span className={`text-sm font-bold ${Number(store.profit || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatRp(store.profit)}</span>
                                                    </div>
                                                    <div className="h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-slate-700">
                                                        <div className="h-1.5 rounded-full bg-[#304674] transition-all duration-500 dark:bg-blue-500" style={{ width: `${store.percent}%` }} />
                                                    </div>
                                                    <p className="text-right text-[10px] text-gray-400 dark:text-slate-500">{store.percent}% dari total escrow</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>

                            <TiktokAdsAccountManagement
                                stores={data.store_options || []}
                                onSynced={() => {
                                    setTiktokAdsRefreshKey((value) => value + 1);
                                    fetchAnalytics({ silent: true });
                                }}
                            />

                            <section id="tour-profit-analytics" className="space-y-3 sm:space-y-4" aria-labelledby="profit-analytics-title" aria-busy={analyticsLoading}>
                                <div className={`${profitPanel} ${profitHeader}`}>
                                    <div>
                                        <h2 id="profit-analytics-title" className={profitSectionTitle}>Analisis Profit & Pengeluaran Iklan</h2>
                                        <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Profit bersih dihitung dari escrow dikurangi HPP dan pengeluaran iklan yang tersedia. Pesanan cancel/return ditampilkan terpisah sebagai informasi.</p>
                                    </div>

                                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                                        <FilterDropdown
                                            id="profit-store-filter"
                                            label="Toko"
                                            value={selectedStore}
                                            onChange={setSelectedStore}
                                            options={storeOptions}
                                            icon={Store}
                                            className="w-full sm:w-56"
                                        />
                                        <FilterDropdown
                                            id="profit-period-filter"
                                            label="Rentang"
                                            value={analyticsFilter.period}
                                            onChange={(value) => updateAnalyticsFilter("period", value)}
                                            options={periodOptions}
                                            icon={CalendarDays}
                                            className="w-full sm:w-48"
                                        />
                                    </div>
                                </div>

                                {analyticsFilter.period === "date" && (
                                    <div className="max-w-md rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                                        <DatePickerField
                                            id="analytics-date"
                                            label="Tanggal analisis"
                                            value={analyticsFilter.date}
                                            onChange={(value) => updateAnalyticsFilter("date", value)}
                                            max={today}
                                        />
                                    </div>
                                )}

                                {analyticsFilter.period === "range" && (
                                    <div className="max-w-2xl rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                                            <DatePickerField
                                                id="analytics-start-date"
                                                label="Dari tanggal"
                                                value={analyticsFilter.start}
                                                onChange={(value) => updateAnalyticsFilter("start", value)}
                                                max={analyticsFilter.end || today}
                                            />
                                            <span className="hidden pb-6 text-xs font-semibold text-slate-400 sm:block">sampai</span>
                                            <DatePickerField
                                                id="analytics-end-date"
                                                label="Sampai tanggal"
                                                value={analyticsFilter.end}
                                                onChange={(value) => updateAnalyticsFilter("end", value)}
                                                min={analyticsFilter.start}
                                                max={today}
                                            />
                                        </div>
                                    </div>
                                )}

                                {analyticsFilter.period === "month" && (
                                    <div className="max-w-xs">
                                        <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor="analytics-month">Bulan</label>
                                        <input id="analytics-month" type="month" value={analyticsFilter.month} onChange={(event) => updateAnalyticsFilter("month", event.target.value)} className="w-full rounded-lg border-slate-300 bg-white text-sm text-slate-700 focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" />
                                    </div>
                                )}

                                {analyticsFilter.period === "year" && (
                                    <div className="max-w-xs">
                                        <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor="analytics-year">Tahun</label>
                                        <input id="analytics-year" type="number" min="2000" max="2100" step="1" value={analyticsFilter.year} onChange={(event) => updateAnalyticsFilter("year", event.target.value)} className="w-full rounded-lg border-slate-300 bg-white text-sm text-slate-700 focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" />
                                    </div>
                                )}

                                {(analyticsLoading || analyticsRefreshing) && (
                                    <AnalyticsLoadingNotice
                                        hasPreviousData={Boolean(analytics)}
                                        progress={analyticsProgress}
                                    />
                                )}

                                {!analyticsLoading && analyticsError && (
                                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-300">
                                        {analyticsError}
                                    </div>
                                )}

                                {analytics && (
                                    <>
                                        <TiktokAdsCampaignSummary
                                            analytics={analytics}
                                            selectedStore={selectedStore}
                                            refreshKey={tiktokAdsRefreshKey}
                                        />

                                        <div aria-label="Ringkasan analisis profit" role="group" className="grid gap-2.5 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
                                            <DashboardMetricCard label="Total HPP" value={formatRp(analytics.totals.hpp_amount)} icon={Package} tone="slate" compact />
                                            <DashboardMetricCard label="Total Escrow" value={formatRp(analytics.totals.escrow_amount)} icon={Wallet} tone="blue" compact />
                                            <DashboardMetricCard label="Iklan Marketplace" value={formatRp(analytics.totals.ad_spend_amount)} icon={Megaphone} tone="sand" compact />
                                            <DashboardMetricCard label="Profit Setelah Iklan" value={formatRp(analytics.totals.profit_amount)} icon={TrendingUp} tone="navy" compact />
                                        </div>

                                        {Number(analytics.totals.potential_adjustment_count || 0) > 0 && (
                                            <div className="flex items-start gap-3 rounded-xl border border-[#e8dfcf] bg-[#f8f4ec] px-4 py-3 text-[#604d37] dark:border-[#534837] dark:bg-[#39332b] dark:text-[#f2e6d3]" role="status">
                                                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                                <div className="min-w-0 text-xs leading-relaxed">
                                                    <p className="font-bold">
                                                        {analytics.totals.potential_adjustment_count.toLocaleString("id-ID")} pesanan cancel/return belum dimasukkan ke perhitungan.
                                                    </p>
                                                    <p>Klik periode yang memiliki penanda cancel/return untuk melihat daftar pesanannya.</p>
                                                </div>
                                            </div>
                                        )}

                                        <div className={`${profitPanel} hidden overflow-hidden md:block`}>
                                            <div role="region" aria-label="Tabel analisis profit" tabIndex={0} className="max-h-[520px] overflow-auto overscroll-x-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6b92b2]">
                                                <table className="w-full min-w-[720px] text-left text-sm tabular-nums">
                                                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f3f4f8] text-xs text-[#38465f] dark:border-slate-700 dark:bg-[#2b3243] dark:text-[#e0e5f0]">
                                                        <tr>
                                                            <th className="px-5 py-3 font-semibold">Periode</th>
                                                            <th className="px-5 py-3 text-right font-semibold">Pesanan</th>
                                                            <th className="px-5 py-3 text-right font-semibold">HPP</th>
                                                            <th className="px-5 py-3 text-right font-semibold">Escrow</th>
                                                            <th className="px-5 py-3 text-right font-semibold">Iklan Marketplace</th>
                                                            <th className="px-5 py-3 text-right font-semibold">Profit Bersih</th>
                                                            <th className="w-28 px-3 py-3 text-center font-semibold">Rincian</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                                                        {analytics.points.map((point) => (
                                                            <tr
                                                                key={point.key}
                                                                data-testid={`profit-period-${point.key}`}
                                                                onClick={() => openBreakdown(point)}
                                                                className="group cursor-pointer transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-700/30"
                                                            >
                                                                <td className="px-5 py-3 font-semibold text-slate-700 dark:text-slate-200">{formatPeriodLabel(point.key, analytics.granularity)}</td>
                                                                <td className="px-5 py-3 text-right text-slate-600 dark:text-slate-300">
                                                                    <span className="block">{point.order_count.toLocaleString("id-ID")}</span>
                                                                    {Number(point.potential_adjustment_count || 0) > 0 && (
                                                                        <span className="block text-[10px] font-semibold text-amber-600 underline decoration-amber-300 underline-offset-2 dark:text-amber-400">
                                                                            {point.potential_adjustment_count.toLocaleString("id-ID")} cancel/return
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td className="px-5 py-3 text-right font-medium text-slate-700 dark:text-slate-200">{formatRp(point.hpp_amount)}</td>
                                                                <td className="px-5 py-3 text-right font-medium text-[#304674] dark:text-blue-400">{formatRp(point.escrow_amount)}</td>
                                                                <td className="px-5 py-3 text-right font-medium text-[#604d37] dark:text-[#f2e6d3]">{formatRp(point.ad_spend_amount)}</td>
                                                                <td className={`px-5 py-3 text-right font-bold ${Number(point.profit_amount || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatRp(point.profit_amount)}</td>
                                                                <td className="px-3 py-2.5 text-center">
                                                                    <button
                                                                        type="button"
                                                                        onClick={(event) => {
                                                                            event.stopPropagation();
                                                                            openBreakdown(point);
                                                                        }}
                                                                        className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-[#304674] transition-colors hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-[#304674]/30 dark:text-blue-300 dark:hover:bg-blue-500/10"
                                                                        aria-label={`Lihat rincian profit ${formatPeriodLabel(point.key, analytics.granularity)}`}
                                                                        title="Lihat rincian profit"
                                                                    >
                                                                        <span>Lihat</span>
                                                                        <ChevronRight size={14} aria-hidden="true" />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                    <tfoot className="sticky bottom-0 border-t border-slate-200 bg-[#eff4f8] font-bold dark:border-slate-700 dark:bg-[#263649]">
                                                        <tr>
                                                            <td className="px-5 py-3 text-slate-700 dark:text-slate-200">Total</td>
                                                            <td className="px-5 py-3 text-right text-slate-700 dark:text-slate-200">
                                                                <span className="block">{analytics.totals.order_count.toLocaleString("id-ID")}</span>
                                                                {Number(analytics.totals.potential_adjustment_count || 0) > 0 && (
                                                                    <span className="block text-[10px] text-amber-600 dark:text-amber-400">
                                                                        {analytics.totals.potential_adjustment_count.toLocaleString("id-ID")} cancel/return
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="px-5 py-3 text-right text-slate-800 dark:text-white">{formatRp(analytics.totals.hpp_amount)}</td>
                                                            <td className="px-5 py-3 text-right text-[#304674] dark:text-blue-400">{formatRp(analytics.totals.escrow_amount)}</td>
                                                            <td className="px-5 py-3 text-right text-[#604d37] dark:text-[#f2e6d3]">{formatRp(analytics.totals.ad_spend_amount)}</td>
                                                            <td className={`px-5 py-3 text-right ${Number(analytics.totals.profit_amount || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatRp(analytics.totals.profit_amount)}</td>
                                                            <td className="px-3 py-3" />
                                                        </tr>
                                                    </tfoot>
                                                </table>
                                            </div>
                                        </div>

                                        <div className="space-y-3 md:hidden">
                                            {analytics.points.map((point) => (
                                                <button
                                                    key={point.key}
                                                    type="button"
                                                    onClick={() => openBreakdown(point)}
                                                    data-testid={`profit-period-mobile-${point.key}`}
                                                    aria-label={`Lihat rincian profit ${formatPeriodLabel(point.key, analytics.granularity)}`}
                                                    className={`${profitPanel} block w-full p-3.5 text-left transition-colors hover:border-[#b9d3e8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:hover:bg-[#2b3243]`}
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-700">
                                                        <p className="text-sm font-bold text-slate-800 dark:text-white">{formatPeriodLabel(point.key, analytics.granularity)}</p>
                                                        <span className="inline-flex items-center gap-1.5">
                                                            <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                                                {point.order_count} pesanan
                                                                {Number(point.potential_adjustment_count || 0) > 0 ? ` / ${point.potential_adjustment_count} cancel/return` : ""}
                                                            </span>
                                                            <ChevronRight size={15} className="text-slate-400" aria-hidden="true" />
                                                        </span>
                                                    </div>
                                                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                                                        <div className={profitSmallTile}><p className="text-[10px] font-medium text-slate-600 dark:text-slate-300">HPP</p><p className="break-words text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">{formatRp(point.hpp_amount)}</p></div>
                                                        <div className={profitSmallTile}><p className="text-[10px] font-medium text-slate-600 dark:text-slate-300">Escrow</p><p className="break-words text-xs font-bold tabular-nums text-[#304674] dark:text-blue-400">{formatRp(point.escrow_amount)}</p></div>
                                                        <div className={profitSmallTile}><p className="text-[10px] font-medium text-slate-600 dark:text-slate-300">Iklan Marketplace</p><p className="break-words text-xs font-bold tabular-nums text-[#604d37] dark:text-[#f2e6d3]">{formatRp(point.ad_spend_amount)}</p></div>
                                                        <div className={profitSmallTile}><p className="text-[10px] font-medium text-slate-600 dark:text-slate-300">Profit Bersih</p><p className={`break-words text-xs font-bold tabular-nums ${Number(point.profit_amount || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatRp(point.profit_amount)}</p></div>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </section>
                        </>
                    )}
                </div>
            </div>

            <style>{`
                @keyframes fadeInUp {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .animate-fade-in-up { animation: fadeInUp 0.4s ease-out forwards; }
                @keyframes profitLoadingProgress {
                    from { transform: translateX(-110%); }
                    to { transform: translateX(310%); }
                }
                .profit-loading-progress { animation: profitLoadingProgress 1.35s ease-in-out infinite; }
                @media (prefers-reduced-motion: reduce) {
                    .profit-loading-progress { animation: none; transform: translateX(100%); }
                }
            `}</style>
            <OnboardingTour
                steps={PROFIT_TOUR_STEPS}
                isOpen={tour.isOpen}
                currentStep={tour.currentStep}
                onNext={tour.next}
                onPrev={tour.prev}
                onSkip={tour.skip}
                onFinish={tour.finish}
                onStart={tour.start}
            />
            <ProfitBreakdownModal
                isOpen={Boolean(selectedBreakdownPoint)}
                point={selectedBreakdownPoint}
                granularity={analytics?.granularity || "day"}
                storeId={selectedStore}
                onClose={() => setSelectedBreakdownPoint(null)}
            />
        </AppLayout>
    );
}
