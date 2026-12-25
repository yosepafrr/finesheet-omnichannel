import { useAccess } from "../contexts/AccessContext";
import ModalOverlay from "@/components/ui/ModalOverlay";
import { useEffect, useState, useCallback, useRef } from "react";
import axios from "axios";
import { ChevronDown, LoaderCircle, Plug, PlugZap, Plus, RefreshCw, Search, Store, Trash2, Unplug } from "lucide-react";
import DashboardMetricCard from "@/components/ui/DashboardMetricCard";
import AppLayout from "../../views/components/layouts/AppLayout";
import OnboardingTour from "@/components/OnboardingTour";
import { useOnboarding } from "@/hooks/useOnboarding";
import { OrderSyncStatus, StoreOrderSyncStatus } from "@/components/OrderSyncStatus";
import { useOrderSyncStatus } from "@/hooks/useOrderSyncStatus";

const STORE_TOUR_STEPS = [
    {
        selector: "#tour-connect-btn",
        title: "Hubungkan Toko",
        description: "Klik tombol ini untuk menghubungkan toko Shopee atau TikTok Shop Anda. Setelah terhubung, pesanan akan otomatis tersinkronisasi.",
        position: "bottom",
    },
    {
        selector: "#tour-store-list > :first-child, #tour-store-list",
        title: "Daftar Toko",
        description: "Semua toko yang terhubung tampil di sini. Indikator hijau berarti koneksi aktif. Anda bisa mengotorisasi ulang atau menghapus toko dari setiap kartu.",
        position: "top",
    },
    {
        selector: null,
        title: "Token Otomatis Diperbarui",
        description: "Finesheet secara otomatis memperbarui token OAuth setiap toko agar koneksi tidak pernah terputus. Anda tidak perlu login ulang secara rutin.",
        position: "bottom",
    },
];

const POLLING_INTERVAL = 10000;

const panel = "min-w-0 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]";
const quietAction = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#d5e0eb] bg-[#eff4f8] px-2.5 text-xs font-semibold text-[#304674] transition-colors hover:bg-[#e1eaf3] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54]";
const connections = [
    { name: "Shopee", slug: "shopee", logo: "/Marketplace-logo/shopee.png" },
    { name: "TikTok Shop", slug: "tiktok", logo: "/Marketplace-logo/tts.png" },
];
const platformSlug = (platform) => platform.toLowerCase() === "tiktokshop" ? "tiktok" : platform.toLowerCase();
const formatCount = (value) => value.toLocaleString("id-ID");

function StatusPill({ isActive }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-semibold ${isActive
            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
            : "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300"}`}>
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-rose-500"}`} />
            {isActive ? "Terhubung" : "Terputus"}
        </span>
    );
}

function PlatformIcon({ platform, logo }) {
    const source = logo || connections.find(({ slug }) => slug === platformSlug(platform))?.logo;
    return (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#dce0e9] bg-[#f3f4f8] text-[#476796] dark:border-[#434b5f] dark:bg-[#2b3243] dark:text-[#b9d3e8]">
            {source ? <img src={source} alt="" className="h-5 w-5 object-contain" /> : <Store size={17} aria-hidden="true" />}
        </span>
    );
}

function ConnectMenu() {
    const menu = useRef(null);
    const trigger = useRef(null);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!open) return;
        const closeOutside = (event) => {
            if (!menu.current?.contains(event.target)) setOpen(false);
        };
        const closeOnEscape = (event) => {
            if (event.key !== "Escape") return;
            setOpen(false);
            trigger.current?.focus();
        };
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [open]);

    return (
        <div ref={menu} id="tour-connect-btn" className="relative w-full min-w-0 sm:w-auto">
            <button ref={trigger} type="button" aria-expanded={open} aria-controls="store-connect-options" onClick={() => setOpen((current) => !current)} className={`flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#304674] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#25395f] dark:bg-[#334b79] dark:hover:bg-[#2c3f66] ${focusRing}`}>
                <Plus size={17} aria-hidden="true" />
                Hubungkan Toko
                <ChevronDown size={16} aria-hidden="true" className={open ? "rotate-180" : ""} />
            </button>
            <div id="store-connect-options" hidden={!open} className={`${panel} absolute right-0 top-full z-30 mt-2 w-56 max-w-full space-y-1 p-1.5 shadow-lg`}>
                {connections.map(({ name, slug, logo }) => (
                    <a key={slug} href={`/connect/${slug}`} className={`flex items-center gap-2.5 rounded-xl p-2 text-sm font-semibold text-[#304674] hover:bg-[#eff4f8] dark:text-[#dbeaf8] dark:hover:bg-[#263649] ${focusRing}`}>
                        <PlatformIcon platform={slug} logo={logo} />
                        {name}
                    </a>
                ))}
            </div>
        </div>
    );
}

function SkeletonCard() {
    return (
        <div aria-hidden="true" className={`${panel} flex animate-pulse items-center gap-3 p-4`}>
            <div className="h-10 w-10 shrink-0 rounded-xl bg-[#eff4f8] dark:bg-[#263649]" />
            <div className="w-28 space-y-2">
                <div className="h-3 rounded bg-[#eff4f8] dark:bg-[#263649]" />
                <div className="h-2.5 w-2/3 rounded bg-[#f3f4f8] dark:bg-[#2b3243]" />
            </div>
        </div>
    );
}

export default function StoreList() {
    const access = useAccess();
    const plan = access.plan_access;

    const [stores, setStores] = useState([]);
    const locked = plan?.store_selection_locked || stores.some(store => store.selection_locked);
    const atLimit = plan && !plan.simulation && stores.length >= plan.store_limit;
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState("all");
    const [search, setSearch] = useState("");
    const tour = useOnboarding("stores", STORE_TOUR_STEPS.length);
    const { syncs, syncsByStore, recentlyCompleted } = useOrderSyncStatus();

    // State Hapus Toko
    const [storeToDelete, setStoreToDelete] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const fetchStores = useCallback(async () => {
        try {
            const response = await axios.get("/api/stores");
            setStores(response.data);
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchStores();
        const interval = setInterval(() => fetchStores(), POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, [fetchStores]);

    const handleDelete = async () => {
        if (!storeToDelete) return;
        setIsDeleting(true);
        try {
            await axios.delete(`/api/stores/${storeToDelete.id}`);
            import('react-hot-toast').then(({ toast }) => {
                toast.success('Toko beserta seluruh datanya berhasil dihapus!');
            });
            setStoreToDelete(null);
            fetchStores();
        } catch (error) {
            import('react-hot-toast').then(({ toast }) => {
                toast.error('Gagal menghapus toko.');
            });
            console.error('Error deleting store:', error);
        } finally {
            setIsDeleting(false);
        }
    };

    const platforms = ["all", ...new Set(stores.map((s) => s.platform))];

    const searchTerm = search.trim().toLowerCase();
    const filtered = stores.filter((s) => {
        const matchPlatform = filter === "all" || s.platform === filter;
        const matchSearch =
            s.store_name.toLowerCase().includes(searchTerm) ||
            String(s.shop_id).includes(searchTerm);
        return matchPlatform && matchSearch;
    });

    const activeCount = stores.filter((s) => s.is_active).length;

    return (
        <AppLayout>
            <div className="mx-auto min-w-0 max-w-[1600px] space-y-3 sm:space-y-4">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-xl font-bold text-[#304674] dark:text-[#c6d6ed] sm:text-2xl">Toko Anda</h1>
                    {atLimit ? <span className="text-sm font-semibold text-[#604d37] dark:text-[#f2e6d3]">Batas {plan.store_limit} toko tercapai</span> : <ConnectMenu />}
                </header>

                {access.is_owner_mode && !locked && stores.length > 2 && <StorePlanPicker
                    stores={stores} limited={plan?.store_limit === 2}
                    onSave={async store_ids => {
                        const response = await axios.put("/api/stores/plan-selection", { store_ids, confirm_selection: true });
                        setStores(response.data);
                        setFilter("all");
                        setSearch("");
                    }}
                />}
                <OrderSyncStatus syncs={syncs} recentlyCompleted={recentlyCompleted} />

                <section aria-label="Ringkasan toko" className="grid gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-4">
                    <div className="min-w-0 min-[360px]:col-span-2 sm:col-span-1 [&>article]:h-full">
                        <DashboardMetricCard label="Total Toko" value={loading ? "—" : formatCount(stores.length)} icon={Store} tone="navy" compact />
                    </div>
                    <DashboardMetricCard label="Terhubung" value={loading ? "—" : formatCount(activeCount)} icon={PlugZap} tone="blue" compact />
                    <DashboardMetricCard label="Terputus" value={loading ? "—" : formatCount(stores.length - activeCount)} icon={Unplug} tone="sand" compact />
                </section>

                <section aria-labelledby="store-list-title" aria-busy={loading} className={panel}>
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 id="store-list-title" className="text-sm font-bold text-[#304674] dark:text-[#c6d6ed]">Daftar Toko</h2>
                            {!loading && <span className="rounded-full bg-[#eff4f8] px-2 py-1 text-[11px] font-semibold tabular-nums text-[#476883] dark:bg-[#263649] dark:text-[#b9d3e8]">
                                {formatCount(filtered.length)} dari {formatCount(stores.length)} toko
                            </span>}
                        </div>
                        <div className="relative w-full sm:w-72">
                            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="search"
                                aria-label="Cari nama toko atau ID"
                                placeholder="Cari nama toko atau ID..."
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className={`h-10 w-full rounded-lg border border-[#d5e0eb] bg-white pl-9 pr-3 text-sm text-slate-900 dark:border-[#434b5f] dark:bg-slate-900 dark:text-white ${focusRing}`}
                            />
                        </div>
                    </div>

                    <div role="group" aria-label="Filter platform" className="flex flex-wrap gap-1.5 border-y border-[#dce0e9] bg-[#f3f4f8] px-4 py-2.5 dark:border-[#434b5f] dark:bg-[#2b3243] sm:px-5">
                        {platforms.map((platform) => (
                            <button
                                key={platform}
                                type="button"
                                aria-pressed={filter === platform}
                                onClick={() => setFilter(platform)}
                                className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${focusRing} ${filter === platform
                                    ? "border-[#d5e0eb] bg-[#e1eaf3] text-[#304674] dark:border-[#344b63] dark:bg-[#2c3f54] dark:text-[#dbeaf8]"
                                    : "border-transparent text-[#38465f] hover:bg-white dark:text-slate-300 dark:hover:bg-[#343d50]"}`}
                            >
                                {platform === "all" ? "Semua Platform" : connections.find(({ slug }) => slug === platformSlug(platform))?.name || platform}
                            </button>
                        ))}
                    </div>

                    <div id="tour-store-list" className="space-y-2.5 p-3 sm:p-4">
                        {loading ? (
                            <>
                                <span className="sr-only" role="status">Memuat daftar toko</span>
                                <SkeletonCard />
                                <SkeletonCard />
                                <SkeletonCard />
                            </>
                        ) : filtered.length === 0 ? (
                            <div className="px-4 py-8 text-center">
                                <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                    <Plug size={20} aria-hidden="true" />
                                </span>
                                <h3 className="mt-2.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                    {stores.length ? "Toko tidak ditemukan" : "Belum ada toko terhubung"}
                                </h3>
                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                    {stores.length ? "Ubah pencarian atau filter platform." : "Hubungkan toko marketplace pertama Anda."}
                                </p>
                            </div>
                        ) : filtered.map((store) => (
                            <article key={store.id} className="grid gap-2.5 rounded-xl border border-[#dce0e9] p-3 dark:border-[#434b5f] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-4">
                                <div className="flex min-w-0 items-start gap-2.5">
                                    <PlatformIcon platform={store.platform} logo={store.logo} />
                                    <div className="min-w-0">
                                        <h3 className="break-words text-sm font-bold text-[#304674] dark:text-[#dbeaf8]">{store.store_name}</h3>
                                        <p className="mt-0.5 text-xs capitalize text-slate-500 dark:text-slate-400">
                                            {connections.find(({ slug }) => slug === platformSlug(store.platform))?.name || store.platform}
                                        </p>
                                        <StoreOrderSyncStatus sync={syncsByStore[String(store.id)]} />
                                        {store.plan_resuming && <span className="text-xs font-semibold text-[#304674] dark:text-[#dbeaf8]">Menyinkronkan pesanan selama jeda</span>}
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-700 sm:justify-end sm:gap-3 sm:border-t-0 sm:pt-0">
                                    {store.plan_active === false ? <span className="rounded-sm bg-[#f0e8da] px-2 py-1 text-xs font-semibold text-[#604d37] dark:bg-[#453a2d] dark:text-[#f2e6d3]">Di luar batas paket</span> : <StatusPill isActive={store.is_active} />}
                                    <div className="flex items-center gap-1.5">
                                        {store.plan_active !== false && <a href={`/connect/${platformSlug(store.platform)}`} className={`${quietAction} ${focusRing}`}>
                                            <RefreshCw size={14} aria-hidden="true" /> Otorisasi ulang
                                        </a>}
                                        {!(locked && store.plan_preferred) && <button
                                            type="button"
                                            aria-label={`Hapus toko ${store.store_name}`}
                                            title="Hapus toko"
                                            onClick={() => setStoreToDelete(store)}
                                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-rose-200/80 bg-rose-50 text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20 ${focusRing}`}
                                        >
                                            <Trash2 size={15} aria-hidden="true" />
                                        </button>}
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>
            </div>

            {storeToDelete && (
                <ModalOverlay confirmation onBackdropClick={() => !isDeleting && setStoreToDelete(null)}>
                    <div
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="delete-store-title"
                        aria-describedby="delete-store-description"
                        className={`${panel} relative w-full max-w-md p-4 shadow-xl sm:p-5`}
                    >
                        <div className="flex items-start gap-3">
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                                <Trash2 size={18} aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                                <h2 id="delete-store-title" className="finesheet-modal-title break-words text-base font-bold text-[#304674] dark:text-[#dbeaf8]">Hapus Toko {storeToDelete.store_name}?</h2>
                                <div id="delete-store-description" className="mt-1.5 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                                    <p>Koneksi toko ke Finesheet akan diputus. Data pesanan dan produk toko ini di database lokal akan ikut terhapus.</p>
                                    <p>Toko di {storeToDelete.platform} tetap tersedia.</p>
                                </div>
                            </div>
                        </div>
                        <div className="finesheet-modal-actions mt-4 flex flex-wrap justify-end gap-2">
                            <button type="button" autoFocus disabled={isDeleting} onClick={() => setStoreToDelete(null)} className={`${quietAction} ${focusRing} disabled:opacity-50`}>Batal</button>
                            <button type="button" disabled={isDeleting} onClick={handleDelete} className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50 ${focusRing}`}>
                                {isDeleting && <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />}
                                {isDeleting ? "Menghapus..." : "Ya, Hapus Toko"}
                            </button>
                        </div>
                    </div>
                </ModalOverlay>
            )}

            <OnboardingTour
                steps={STORE_TOUR_STEPS}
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
import StorePlanPicker from "../components/StorePlanPicker";
