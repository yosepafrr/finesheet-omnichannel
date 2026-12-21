import React, {
    useState,
    useEffect,
    useCallback,
    useMemo,
    useRef,
    Fragment,
} from "react";
import axios from "axios";
import AppLayout from "../../views/components/layouts/AppLayout";
import { motion, AnimatePresence } from "framer-motion";
import BulkHppModal from "../components/BulkHppModal";
import HppEditor from "../components/HppEditor";
import MasterProductPanel from "../components/MasterProductPanel";
import SupplierAssignmentModal from "../components/SupplierAssignmentModal";
import ManageSuppliersModal from "../../views/components/react/ManageSuppliersModal";
import MarketplaceConversionModal, { marketplaceMasterEntries } from "../components/MarketplaceConversionModal";
import OnboardingTour from "@/components/OnboardingTour";
import ScrollToTopButton from "@/components/ScrollToTopButton";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useAccess } from "@/contexts/AccessContext";
import { Boxes, CheckCircle2, List, PackagePlus, RefreshCw, Search, SquareMousePointer, Store, X } from "lucide-react";
import FinesheetSelect from "@/components/ui/FinesheetSelect";

const PRODUCT_TOUR_STEPS = [
    {
        selector: "#tour-sync-btn",
        title: "Sinkronisasi Produk",
        description: "Klik tombol ini untuk menarik data produk, stok, dan harga terbaru dari semua toko Anda di berbagai marketplace.",
        position: "bottom",
    },
    {
        selector: "#tour-product-table tbody tr:first-child, #tour-product-cards > :first-child, #tour-product-table",
        title: "Daftar Produk Marketplace",
        description: "Lihat daftar lengkap produk Anda. Anda bisa memantau stok, mengatur HPP (Harga Pokok Penjualan), dan menyamakan SKU antar toko.",
        position: "top",
    },
];

const POLLING_INTERVAL = 60000;

function formatRp(n) {
    return "Rp " + Number(n || 0).toLocaleString("id-ID");
}

function PlatformIcon({ platform }) {
    if (platform === "Shopee")
        return (
            <img
                src="/Marketplace-logo/shopee.png"
                alt="Shopee"
                className="w-5 h-5 object-contain inline-block"
            />
        );
    if (platform === "Tiktokshop")
        return (
            <img
                src="/Marketplace-logo/tts.png"
                alt="Tiktokshop"
                className="w-5 h-5 object-contain inline-block"
            />
        );
    return (
        <span className="material-symbols-rounded text-gray-400">store</span>
    );
}

function StockBadge({ stock }) {
    return (
        <span
            className={`inline-flex items-center text-xs font-semibold tabular-nums ${stock > 0 ? "text-[#304674] dark:text-[#dbeaf8]" : "text-rose-700 dark:text-rose-300"}`}
        >
            {stock}
        </span>
    );
}

const listingStatusOptions = [
    { value: "all", label: "Semua" },
    { value: "active", label: "Aktif / Live" },
    { value: "review", label: "Sedang ditinjau" },
    { value: "action_required", label: "Perlu tindakan" },
    { value: "inactive", label: "Nonaktif" },
    { value: "draft", label: "Draf" },
    { value: "deleted", label: "Dihapus" },
    { value: "unknown", label: "Status belum diketahui" },
];

function ListingStatus({ status }) {
    const label = listingStatusOptions.find((option) => option.value === status)?.label ?? "Status belum diketahui";
    const tone = status === "active"
        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-900/25 dark:text-emerald-200"
        : status === "action_required"
            ? "bg-amber-50 text-amber-800 dark:bg-amber-900/25 dark:text-amber-200"
            : "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200";

    return <span className={`mt-1 inline-block rounded-sm px-1.5 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}

function marketplaceConversionState(product) {
    const entries = marketplaceMasterEntries(product);
    if (entries.length === 0) return "unavailable";

    const converted = entries.filter(
        (entry) => entry.master_product_variant_id,
    ).length;
    if (converted === entries.length) return "converted";
    if (converted > 0) return "partial";

    return "ready";
}

function MarketplaceMasterAction({ product, onConvert, fullWidth = false }) {
    const state = marketplaceConversionState(product);

    if (state === "converted") {
        return (
            <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 ${fullWidth ? "w-full" : ""}`}
            >
                <CheckCircle2 size={14} />
                Sudah master
            </span>
        );
    }

    if (state === "unavailable") {
        if (product.listing_status !== "active") return null;

        return (
            <span
                className={`inline-flex items-center text-xs font-medium text-slate-500 dark:text-slate-400 ${fullWidth ? "w-full" : ""}`}
            >
                SKU aktif tidak tersedia
            </span>
        );
    }

    return (
        <button
            type="button"
            onClick={() => onConvert(product)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#304674]/20 bg-[#304674]/5 px-2.5 py-1.5 text-xs font-semibold text-[#304674] transition-colors hover:border-[#304674]/35 hover:bg-[#304674]/10 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/15 ${fullWidth ? "w-full" : ""}`}
        >
            <PackagePlus size={14} />
            {state === "partial" ? "Lengkapi master" : "Jadikan master"}
        </button>
    );
}

// Skeleton loader
function SkeletonTable() {
    return (
        <div className="animate-pulse p-6 space-y-4">
            {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                    <div className="flex-1 space-y-2">
                        <div className="h-4 w-48 bg-slate-200 dark:bg-slate-700 rounded"></div>
                        <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded"></div>
                    </div>
                    <div className="h-6 w-16 bg-slate-200 dark:bg-slate-700 rounded"></div>
                </div>
            ))}
        </div>
    );
}

function LimitDropdown({ value, onChange }) {
    return <FinesheetSelect value={value} onChange={onChange} options={[30, 50, 100].map((count) => ({ value: count, label: count + " / halaman" }))} ariaLabel="Jumlah produk per halaman" icon={List} compact className="w-36" menuMinWidth={144} />;
}

export default function ProductList() {
    const access = useAccess();
    const canSyncProducts = access.can("products.sync");
    const canEditHpp = access.can("products.hpp.edit");
    const canManageSuppliers = access.can("products.supplier.manage");
    const canEditProducts = access.can("products.edit");
    const tour = useOnboarding("products", PRODUCT_TOUR_STEPS.length);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [expandedProducts, setExpandedProducts] = useState({});
    const [syncing, setSyncing] = useState(false);
    const [syncingStoreId, setSyncingStoreId] = useState(null);
    const [limitByStore, setLimitByStore] = useState({});
    const [pageByStore, setPageByStore] = useState({});

    // Bulk edit modal states
    const [bulkModalProduct, setBulkModalProduct] = useState(null);
    const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
    const [activeTab, setActiveTab] = useState("master");
    const [supplierModal, setSupplierModal] = useState({ open: false, products: [] });
    const [supplierNotice, setSupplierNotice] = useState("");
    const [supplierManagerOpen, setSupplierManagerOpen] = useState(false);
    const [managedSuppliers, setManagedSuppliers] = useState([]);
    const [supplierRevision, setSupplierRevision] = useState(0);
    const [marketplaceSelectionMode, setMarketplaceSelectionMode] =
        useState(false);
    const [selectedMarketplaceProductIds, setSelectedMarketplaceProductIds] =
        useState([]);
    const [conversionModal, setConversionModal] = useState({
        open: false,
        products: [],
    });
    const [conversionNotice, setConversionNotice] = useState("");
    const [conversionError, setConversionError] = useState("");
    const [convertingMarketplace, setConvertingMarketplace] = useState(false);

    const [selectedStore, setSelectedStore] = useState("");
    const [listingStatus, setListingStatus] = useState("active");
    const abortControllerRef = useRef(null);
    const fetchRequestIdRef = useRef(0);

    useEffect(() => () => abortControllerRef.current?.abort(), []);

    useEffect(() => {
        const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
        return () => window.clearTimeout(timeout);
    }, [search]);

    useEffect(() => {
        setPageByStore({});
        setMarketplaceSelectionMode(false);
        setSelectedMarketplaceProductIds([]);
    }, [debouncedSearch, selectedStore, listingStatus]);

    const handleSync = async () => {
        if (!canSyncProducts) return;
        setSyncing(true);
        try {
            await axios.post("/api/sync/products");
            // Re-fetch immediately in case some data was updated fast,
            // the background refresh will catch the rest.
            fetchData();
        } catch (err) {
            console.error("Failed to sync products", err);
        } finally {
            setTimeout(() => setSyncing(false), 2000); // Visual feedback
        }
    };

    const handleSyncStore = async (storeId) => {
        if (!canSyncProducts) return;
        setSyncingStoreId(storeId);
        try {
            await axios.post("/api/sync/products", { store_id: storeId });
            fetchData();
        } catch (err) {
            console.error(`Failed to sync products for store ${storeId}`, err);
        } finally {
            setTimeout(() => setSyncingStoreId(null), 2000);
        }
    };

    const openBulkHppModal = (product) => {
        if (!canEditHpp) return;
        setBulkModalProduct(product);
        setIsBulkModalOpen(true);
    };

    const openSupplierModal = (product) => {
        if (!canManageSuppliers) return;
        setSupplierModal({ open: true, products: [product] });
    };

    const updateMarketplaceSupplier = async (supplierId) => {
        const response = await axios.put("/api/products/supplier", {
            product_ids: supplierModal.products.map((product) => product.id),
            supplier_id: supplierId || null,
        });
        setSupplierModal({ open: false, products: [] });
        setSupplierNotice(response.data.message);
        await fetchData();
    };

    const fetchData = useCallback(async (silent = false) => {
        const requestId = fetchRequestIdRef.current + 1;
        fetchRequestIdRef.current = requestId;
        if (!silent) setLoading(true);

        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
            const res = await axios.get("/api/products", {
                params: {
                    search: debouncedSearch || undefined,
                    store_id: selectedStore || undefined,
                    listing_status: listingStatus,
                    pages: JSON.stringify(pageByStore),
                    limits: JSON.stringify(limitByStore),
                },
                signal: controller.signal,
            });
            if (requestId !== fetchRequestIdRef.current) return;
            setData(res.data);

            // If the bulk modal is currently open, refresh its product reference so it gets the new HPP data
            if (res.data?.stores) {
                setBulkModalProduct((prev) => {
                    if (!prev) return prev;
                    const allProducts = res.data.stores.flatMap(
                        (s) => s.products,
                    );
                    const updatedProduct = allProducts.find(
                        (p) => p.id === prev.id,
                    );
                    return updatedProduct || prev;
                });
            }
        } catch (err) {
            if (!axios.isCancel(err)) console.error(err);
        } finally {
            if (!silent && requestId === fetchRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, [debouncedSearch, selectedStore, listingStatus, pageByStore, limitByStore]);

    const loadManagedSuppliers = useCallback(async () => {
        try {
            const response = await axios.get("/api/payable/suppliers");
            setManagedSuppliers(response.data.data || []);
        } catch (error) {
            console.error("Failed to load suppliers", error);
        }
    }, []);

    const openSupplierManager = useCallback(() => {
        setSupplierManagerOpen(true);
        loadManagedSuppliers();
    }, [loadManagedSuppliers]);

    const handleSuppliersUpdated = useCallback(async () => {
        await Promise.all([loadManagedSuppliers(), fetchData()]);
        setSupplierRevision((current) => current + 1);
    }, [fetchData, loadManagedSuppliers]);

    const visibleStores = useMemo(
        () => data?.stores || [],
        [data?.stores],
    );
    const storeOptions = data?.store_options || data?.stores || [];
    const selectableMarketplaceProducts = useMemo(
        () =>
            visibleStores
                .flatMap((store) => store.products || [])
                .filter((product) =>
                    ["ready", "partial"].includes(
                        marketplaceConversionState(product),
                    ),
                ),
        [visibleStores],
    );
    const selectedMarketplaceProducts = useMemo(() => {
        const selectedIds = new Set(selectedMarketplaceProductIds);
        return selectableMarketplaceProducts.filter((product) =>
            selectedIds.has(product.id),
        );
    }, [selectableMarketplaceProducts, selectedMarketplaceProductIds]);
    const allMarketplaceProductsSelected =
        selectableMarketplaceProducts.length > 0 &&
        selectedMarketplaceProducts.length ===
            selectableMarketplaceProducts.length;

    const toggleMarketplaceProduct = (productId) => {
        setSelectedMarketplaceProductIds((current) =>
            current.includes(productId)
                ? current.filter((id) => id !== productId)
                : [...current, productId],
        );
    };

    const toggleAllMarketplaceProducts = () => {
        setSelectedMarketplaceProductIds(
            allMarketplaceProductsSelected
                ? []
                : selectableMarketplaceProducts.map((product) => product.id),
        );
    };

    const openMarketplaceConversion = (products) => {
        if (!canEditProducts) return;
        const selected = Array.isArray(products) ? products : [products];
        setConversionError("");
        setConversionModal({ open: true, products: selected });
    };

    const closeMarketplaceConversion = () => {
        if (convertingMarketplace) return;
        setConversionModal({ open: false, products: [] });
        setConversionError("");
    };

    const convertMarketplaceProducts = async () => {
        setConvertingMarketplace(true);
        setConversionError("");

        try {
            const response = await axios.post(
                "/api/master-products/convert-marketplace",
                {
                    product_ids: conversionModal.products.map(
                        (product) => product.id,
                    ),
                },
            );
            setConversionNotice(response.data.message);
            setConversionModal({ open: false, products: [] });
            setMarketplaceSelectionMode(false);
            setSelectedMarketplaceProductIds([]);
            await fetchData();
        } catch (error) {
            const errors = error.response?.data?.errors;
            setConversionError(
                (errors && Object.values(errors).flat()[0]) ||
                    error.response?.data?.message ||
                    "Produk marketplace gagal dikonversi.",
            );
        } finally {
            setConvertingMarketplace(false);
        }
    };

    useEffect(() => {
        if (activeTab !== "products") return undefined;

        setLoading(true);
        const timeout = setTimeout(() => fetchData(), 0);
        return () => clearTimeout(timeout);
    }, [activeTab, fetchData]);

    // Polling
    useEffect(() => {
        if (activeTab !== "products") return undefined;

        const interval = setInterval(() => fetchData(true), POLLING_INTERVAL);
        return () => clearInterval(interval);
    }, [activeTab, fetchData]);

    const toggleExpand = (productId) => {
        setExpandedProducts((prev) => ({
            ...prev,
            [productId]: !prev[productId],
        }));
    };

    return (
        <AppLayout>
            <div className="mx-auto min-w-0 max-w-[1600px]">
                <div className="space-y-3 sm:space-y-4">
                    {/* Header */}
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                        <div>
                            <h1 className="text-xl font-bold text-[#304674] dark:text-[#c6d6ed] sm:text-2xl">
                                Product Management
                            </h1>
                            <p className="text-sm text-gray-500 dark:text-slate-400">
                                Kelola stok, harga, dan HPP produk dari semua
                                toko Anda.
                            </p>
                        </div>
                        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto">
                            {canSyncProducts && <button
                                id="tour-sync-btn"
                                onClick={handleSync}
                                disabled={syncing || syncingStoreId !== null}
                                className="flex items-center justify-center gap-2 px-4 py-2 bg-[#304674] hover:bg-[#243558] dark:bg-[#334b79] dark:hover:bg-[#2c3f66] text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-70 whitespace-nowrap w-full md:w-auto"
                            >
                                <RefreshCw size={16} aria-hidden="true" className={syncing ? "animate-spin" : ""} />
                                {syncing
                                    ? "Menyelaraskan..."
                                    : "Sinkronisasi Data"}
                            </button>}
                            <div className="relative w-full lg:w-52">
                                <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    aria-label="Cari produk"
                                    placeholder="Cari produk..."
                                    className="h-10 w-full rounded-lg border border-[#d5e0eb] bg-white pl-9 pr-3 dark:border-[#434b5f] dark:bg-slate-800 text-sm text-gray-800 dark:text-white focus:ring-[#304674] dark:focus:ring-blue-500 focus:border-[#304674] dark:focus:border-blue-500 transition"
                                />
                            </div>
                            {activeTab !== "master" && (
                                <FinesheetSelect
                                    value={selectedStore}
                                    onChange={setSelectedStore}
                                    options={[{ value: "", label: "Semua Toko" }, ...storeOptions.map((store) => ({ value: store.id, label: store.store_name, detail: store.platform }))]}
                                    ariaLabel="Filter toko marketplace"
                                    icon={Store}
                                    compact
                                    className="w-full lg:w-52"
                                />
                            )}
                        </div>
                    </div>

                    {/* Tabs */}
                    <div id="product-scroll-top-marker" role="group" aria-label="Bagian produk" className="grid grid-cols-2 gap-1 rounded-xl border border-[#dce0e9] bg-[#f3f4f8] p-1 dark:border-[#434b5f] dark:bg-[#2b3243] sm:w-fit">
                        <button
                            type="button"
                            aria-pressed={activeTab === "master"}
                            onClick={() => setActiveTab("master")}
                            className={`min-w-0 rounded-lg px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] sm:px-4 flex items-center justify-center gap-2 ${activeTab === "master" ? "bg-white text-[#304674] shadow-sm dark:bg-[#263649] dark:text-[#dbeaf8]" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200"}`}
                        >
                            <Boxes size={16} className="hidden shrink-0 min-[360px]:block" aria-hidden="true" />
                            Produk Master
                        </button>
                        <button
                            type="button"
                            aria-pressed={activeTab === "products"}
                            onClick={() => setActiveTab("products")}
                            className={`min-w-0 rounded-lg px-2 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] sm:px-4 ${activeTab === "products" ? "bg-white text-[#304674] shadow-sm dark:bg-[#263649] dark:text-[#dbeaf8]" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200"}`}
                        >
                            Daftar Produk Marketplace
                        </button>
                    </div>

                    {/* Main Content Area */}
                    {activeTab === "master" ? (
                        <MasterProductPanel
                            search={debouncedSearch}
                            onManageSuppliers={openSupplierManager}
                            supplierRevision={supplierRevision}
                        />
                    ) : (
                        <>
                            <div role="group" aria-label="Filter status listing marketplace" className="flex flex-wrap gap-1.5">
                                {listingStatusOptions.map(({ value, label }) => {
                                    const selected = listingStatus === value;
                                    const count = data?.listing_status_counts?.[value];

                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            aria-pressed={selected}
                                            onClick={() => setListingStatus(value)}
                                            className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#304674]/35 ${selected ? "border-[#d5e0eb] bg-[#e1eaf3] text-[#304674] dark:border-[#344b63] dark:bg-[#2c3f54] dark:text-[#dbeaf8]" : "border-transparent text-[#38465f] hover:bg-[#f3f4f8] dark:text-slate-300 dark:hover:bg-[#343d50]"}`}
                                        >
                                            {label}
                                            <span className="rounded-md bg-[#f3f4f8] px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-[#2b3243]">
                                                {count == null ? "—" : count.toLocaleString("id-ID")}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                            {supplierNotice && (
                                <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                                    <span>{supplierNotice}</span>
                                    <button type="button" onClick={() => setSupplierNotice("")} className="material-symbols-rounded" aria-label="Tutup pemberitahuan">close</button>
                                </div>
                            )}
                            {conversionNotice && (
                                <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                                    <span>{conversionNotice}</span>
                                    <button
                                        type="button"
                                        onClick={() => setConversionNotice("")}
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-500/10"
                                        aria-label="Tutup pemberitahuan"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>
                            )}
                            {!loading && data?.stores?.length > 0 && (
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d5e0eb] bg-[#eff4f8] px-3.5 py-3 dark:border-[#344b63] dark:bg-[#263649] sm:px-5">
                                    {marketplaceSelectionMode ? (
                                        <>
                                            <div className="flex flex-wrap items-center gap-3">
                                                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                                                    <input
                                                        type="checkbox"
                                                        checked={allMarketplaceProductsSelected}
                                                        onChange={toggleAllMarketplaceProducts}
                                                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900"
                                                    />
                                                    Pilih semua
                                                </label>
                                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                                    {selectedMarketplaceProducts.length} dari{" "}
                                                    {selectableMarketplaceProducts.length} produk
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setMarketplaceSelectionMode(false);
                                                        setSelectedMarketplaceProductIds([]);
                                                    }}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                                                >
                                                    <X size={15} />
                                                    Batal
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={selectedMarketplaceProducts.length === 0}
                                                    onClick={() =>
                                                        openMarketplaceConversion(
                                                            selectedMarketplaceProducts,
                                                        )
                                                    }
                                                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#304674] px-3.5 text-sm font-semibold text-white hover:bg-[#243558] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#334b79] dark:hover:bg-[#2c3f66]"
                                                >
                                                    <PackagePlus size={16} />
                                                    Konversi ({selectedMarketplaceProducts.length})
                                                </button>
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                                                <PackagePlus
                                                    size={17}
                                                    className="text-[#304674] dark:text-blue-300"
                                                />
                                                Produk Master
                                            </div>
                                            <button
                                                type="button"
                                                disabled={selectableMarketplaceProducts.length === 0}
                                                onClick={() =>
                                                    setMarketplaceSelectionMode(true)
                                                }
                                                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3.5 text-sm font-semibold text-slate-700 hover:border-[#304674]/40 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
                                            >
                                                <SquareMousePointer size={16} />
                                                Konversi Massal
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                            {/* Store Groups */}
                            {loading ? (
                                <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800">
                                    <SkeletonTable />
                                </div>
                            ) : !data?.stores?.length ? (
                                <div className="bg-white dark:bg-slate-800 rounded-2xl p-10 text-center border border-dashed border-gray-300 dark:border-slate-600">
                                    <p className="text-gray-500 dark:text-slate-400">
                                        Tidak ada toko yang terhubung.
                                    </p>
                                </div>
                            ) : (
                                visibleStores
                                    .map((store) => (
                                        <div
                                            key={store.id}
                                            className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800"
                                        >
                                            {/* Store Header */}
                                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce0e9] bg-white px-3.5 py-3.5 dark:border-[#434b5f] dark:bg-slate-800 sm:px-5">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-lg bg-white dark:bg-slate-800 shadow-sm border border-gray-100 dark:border-slate-600 flex items-center justify-center">
                                                        <PlatformIcon
                                                            platform={store.platform}
                                                        />
                                                    </div>
                                                    <div>
                                                        <h2 className="break-words text-sm font-bold text-[#304674] dark:text-[#c6d6ed]">
                                                            {store.store_name ||
                                                                "Unknown Store"}
                                                        </h2>
                                                        <span className="text-xs font-semibold text-[#476883] dark:text-[#b9d3e8]">
                                                            {store.platform}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <span className="text-xs text-gray-400 dark:text-slate-500 hidden sm:block">
                                                        {store.product_count} Produk
                                                        Ditemukan
                                                    </span>
                                                    <button
                                                        onClick={() =>
                                                            handleSyncStore(store.id)
                                                        }
                                                        disabled={
                                                            syncingStoreId === store.id ||
                                                            syncing
                                                        }
                                                        className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#304674]/10 hover:bg-[#304674]/20 dark:bg-blue-600/20 dark:hover:bg-blue-600/30 text-[#304674] dark:text-blue-400 text-xs font-medium rounded-lg transition-colors disabled:opacity-50"
                                                    >
                                                        <span
                                                            className={`material-symbols-rounded text-[16px] ${syncingStoreId === store.id ? "animate-spin" : ""}`}
                                                        >
                                                            sync
                                                        </span>
                                                        {syncingStoreId === store.id
                                                            ? "Menyelaraskan..."
                                                            : "Sinkronkan Toko"}
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Product Content */}
                                            {store.products.length === 0 ? (
                                                <div className="p-12 text-center">
                                                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-50 dark:bg-slate-700 mb-4">
                                                        <span className="material-symbols-rounded text-3xl text-gray-300 dark:text-slate-500">
                                                            inventory_2
                                                        </span>
                                                    </div>
                                                    <p className="text-gray-500 dark:text-slate-400 font-medium">
                                                        Tidak ada data produk.
                                                    </p>
                                                    <p className="text-xs text-gray-400 dark:text-slate-500 mb-6">
                                                        Sinkronisasi data untuk mengambil
                                                        produk terbaru.
                                                    </p>
                                                </div>
                                            ) : (
                                                (() => {
                                                    const totalProducts = Number(
                                                        store.pagination?.total ?? store.product_count ?? store.products.length,
                                                    );
                                                    const itemsPerPage = Number(
                                                        store.pagination?.per_page ?? limitByStore[store.id] ?? 30,
                                                    );
                                                    const totalPages = Math.max(
                                                        Number(store.pagination?.last_page ?? 1),
                                                        1,
                                                    );
                                                    const validPage = Number(
                                                        store.pagination?.current_page ?? pageByStore[store.id] ?? 1,
                                                    );
                                                    const paginatedProducts = store.products;

                                                    return (
                                                        <>
                                                            {/* Desktop Table */}
                                                            <div id={store.id === visibleStores[0]?.id ? "tour-product-table" : undefined} className="hidden overflow-x-auto overscroll-x-contain md:block">
                                                                <table className="w-full min-w-[900px] text-left text-sm text-slate-600 dark:text-slate-300">
                                                                    <thead className="sticky top-0 z-10 border-b border-[#dce0e9] bg-[#f3f4f8] text-xs font-semibold text-[#38465f] dark:border-[#434b5f] dark:bg-[#2b3243] dark:text-[#e0e5f0]">
                                                                        <tr>
                                                                            <th scope="col" className="px-6 py-4 w-10"></th>
                                                                            <th scope="col" className="px-6 py-4 w-24"></th>
                                                                            <th scope="col" className="px-6 py-4 w-1/4">
                                                                                Detail Produk
                                                                            </th>
                                                                            <th scope="col" className="px-6 py-4 text-center">
                                                                                Stok
                                                                            </th>
                                                                            <th scope="col" className="px-6 py-4">
                                                                                Harga
                                                                            </th>
                                                                            <th scope="col" className="px-6 py-4 w-72 text-left">
                                                                                HPP (Modal)
                                                                            </th>
                                                                            <th scope="col" className="px-6 py-4 w-52 text-left">
                                                                                Supplier
                                                                            </th>
                                                                            <th scope="col" className="px-6 py-4 w-40 text-left">
                                                                                Produk Master
                                                                            </th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody className="divide-y divide-[#e6ecf3] dark:divide-[#354257]">
                                                                        {paginatedProducts.map(
                                                                            (product) => {
                                                                                const variants =
                                                                                    product.variants ||
                                                                                    [];
                                                                                const hasVariants =
                                                                                    variants.length >
                                                                                    0;
                                                                                const conversionState =
                                                                                    marketplaceConversionState(
                                                                                        product,
                                                                                    );
                                                                                const isSelected =
                                                                                    selectedMarketplaceProductIds.includes(
                                                                                        product.id,
                                                                                    );

                                                                                let totalStock =
                                                                                    product.stock;
                                                                                let priceDisplay =
                                                                                    formatRp(
                                                                                        product.price,
                                                                                    );
                                                                                let hppDisplay =
                                                                                    product.hpp &&
                                                                                        product.hpp >
                                                                                        0
                                                                                        ? formatRp(
                                                                                            product.hpp,
                                                                                        )
                                                                                        : "Belum diisi";

                                                                                if (
                                                                                    hasVariants
                                                                                ) {
                                                                                    totalStock =
                                                                                        variants.reduce(
                                                                                            (
                                                                                                sum,
                                                                                                v,
                                                                                            ) =>
                                                                                                sum +
                                                                                                (v.stock ||
                                                                                                    0),
                                                                                            0,
                                                                                        );
                                                                                    const prices =
                                                                                        variants
                                                                                            .map(
                                                                                                (
                                                                                                    v,
                                                                                                ) =>
                                                                                                    v.price,
                                                                                            )
                                                                                            .filter(
                                                                                                (
                                                                                                    p,
                                                                                                ) =>
                                                                                                    p !=
                                                                                                    null,
                                                                                            );
                                                                                    if (
                                                                                        prices.length >
                                                                                        0
                                                                                    ) {
                                                                                        const minPrice =
                                                                                            Math.min(
                                                                                                ...prices,
                                                                                            );
                                                                                        const maxPrice =
                                                                                            Math.max(
                                                                                                ...prices,
                                                                                            );
                                                                                        priceDisplay =
                                                                                            minPrice ===
                                                                                                maxPrice
                                                                                                ? formatRp(
                                                                                                    minPrice,
                                                                                                )
                                                                                                : `${formatRp(minPrice)} - ${formatRp(maxPrice)}`;
                                                                                    }

                                                                                    const hpps =
                                                                                        variants
                                                                                            .map(
                                                                                                (
                                                                                                    v,
                                                                                                ) =>
                                                                                                    v.hpp,
                                                                                            )
                                                                                            .filter(
                                                                                                (
                                                                                                    h,
                                                                                                ) =>
                                                                                                    h !=
                                                                                                    null &&
                                                                                                    h >
                                                                                                    0,
                                                                                            );
                                                                                    if (
                                                                                        hpps.length >
                                                                                        0
                                                                                    ) {
                                                                                        const minHpp =
                                                                                            Math.min(
                                                                                                ...hpps,
                                                                                            );
                                                                                        const maxHpp =
                                                                                            Math.max(
                                                                                                ...hpps,
                                                                                            );
                                                                                        hppDisplay =
                                                                                            minHpp ===
                                                                                                maxHpp
                                                                                                ? formatRp(
                                                                                                    minHpp,
                                                                                                )
                                                                                                : `${formatRp(minHpp)} - ${formatRp(maxHpp)}`;
                                                                                    } else {
                                                                                        hppDisplay =
                                                                                            "Belum diisi";
                                                                                    }
                                                                                }

                                                                                return (
                                                                                    <Fragment
                                                                                        key={
                                                                                            product.id
                                                                                        }
                                                                                    >
                                                                                        <tr className={`group transition-colors ${isSelected ? "bg-[#eff4f8] dark:bg-[#263649]" : "hover:bg-[#f3f4f8] dark:hover:bg-[#2b3243]"}`}>
                                                                                            <td className="px-6 py-4 align-top">
                                                                                                <div className="flex items-center gap-2">
                                                                                                    {marketplaceSelectionMode && (
                                                                                                        <input
                                                                                                            type="checkbox"
                                                                                                            checked={isSelected}
                                                                                                            disabled={!["ready", "partial"].includes(conversionState)}
                                                                                                            onChange={() => toggleMarketplaceProduct(product.id)}
                                                                                                            className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674] disabled:cursor-not-allowed disabled:opacity-30 dark:border-slate-600 dark:bg-slate-900"
                                                                                                            aria-label={`Pilih ${product.product_name}`}
                                                                                                        />
                                                                                                    )}
                                                                                                    {hasVariants && (
                                                                                                        <button
                                                                                                            onClick={() =>
                                                                                                                toggleExpand(
                                                                                                                    product.id,
                                                                                                                )
                                                                                                            }
                                                                                                            className={`text-gray-400 dark:text-slate-500 hover:text-[#304674] dark:hover:text-blue-400 transition-transform duration-200 ${expandedProducts[product.id] ? "rotate-180" : ""}`}
                                                                                                            aria-label="Tampilkan varian"
                                                                                                        >
                                                                                                            <span className="material-symbols-rounded">
                                                                                                                expand_more
                                                                                                            </span>
                                                                                                        </button>
                                                                                                    )}
                                                                                                </div>
                                                                                            </td>
                                                                                            <td className="px-6 py-4 align-top">
                                                                                                {product.image ? (
                                                                                                    <img
                                                                                                        src={
                                                                                                            product.image
                                                                                                        }
                                                                                                        className="w-12 h-12 rounded-lg object-cover border border-gray-100 dark:border-slate-600 shadow-sm"
                                                                                                        alt=""
                                                                                                    />
                                                                                                ) : (
                                                                                                    <div className="w-12 h-12 shrink-0 rounded-lg bg-[#eff4f8] dark:bg-[#263649] flex items-center justify-center">
                                                                                                        <span className="material-symbols-rounded text-gray-300 dark:text-slate-500">
                                                                                                            image
                                                                                                        </span>
                                                                                                    </div>
                                                                                                )}
                                                                                            </td>
                                                                                            <td className="px-6 py-4 align-top">
                                                                                                <p className="font-semibold text-gray-800 dark:text-slate-200 text-sm leading-snug line-clamp-2">
                                                                                                    {product.product_name ||
                                                                                                        "Unknown"}
                                                                                                </p>
                                                                                                <ListingStatus status={product.listing_status} />
                                                                                                <p className="text-xs text-gray-400 dark:text-slate-500 font-mono mt-1">
                                                                                                    Product
                                                                                                    SKU:{" "}
                                                                                                    {product.product_sku ||
                                                                                                        "-"}
                                                                                                </p>
                                                                                                <p className="text-xs text-gray-400 dark:text-slate-500 font-mono mt-1">
                                                                                                    Product
                                                                                                    ID:{" "}
                                                                                                    {
                                                                                                        product.platform_product_id
                                                                                                    }
                                                                                                </p>
                                                                                                {hasVariants && (
                                                                                                    <div className="mt-2 flex gap-2">
                                                                                                        <button
                                                                                                            onClick={() => toggleExpand(product.id)}
                                                                                                            className="flex items-center gap-1 text-[10px] bg-gray-100 hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-gray-600 dark:text-slate-300 px-2 py-0.5 rounded transition-colors group/btn"
                                                                                                        >
                                                                                                            <span>{variants.length} Varian</span>
                                                                                                            <span className={`material-symbols-rounded text-[14px] text-gray-400 group-hover/btn:text-[#304674] dark:group-hover/btn:text-blue-400 transition-all duration-200 ${expandedProducts[product.id] ? "rotate-180" : ""}`}>
                                                                                                                expand_more
                                                                                                            </span>
                                                                                                        </button>
                                                                                                    </div>
                                                                                                )}
                                                                                            </td>
                                                                                            {hasVariants ? (
                                                                                                <>
                                                                                                    <td className="px-6 py-4 text-center">
                                                                                                        <StockBadge
                                                                                                            stock={
                                                                                                                totalStock
                                                                                                            }
                                                                                                        />
                                                                                                    </td>
                                                                                                    <td className="px-6 py-4 font-medium text-gray-700 dark:text-slate-300">
                                                                                                        {
                                                                                                            priceDisplay
                                                                                                        }
                                                                                                    </td>
                                                                                                    <td className="px-6 py-4 font-medium text-gray-700 dark:text-slate-300">
                                                                                                        {hppDisplay ===
                                                                                                            "Belum diisi" ? (
                                                                                                            <span className="text-gray-400 dark:text-slate-500 italic text-xs">
                                                                                                                Belum
                                                                                                                diisi
                                                                                                            </span>
                                                                                                        ) : (
                                                                                                            hppDisplay
                                                                                                        )}
                                                                                                        <div className="mt-1">
                                                                                                            <button
                                                                                                                onClick={() =>
                                                                                                                    openBulkHppModal(
                                                                                                                        product,
                                                                                                                    )
                                                                                                                }
                                                                                                                className="text-xs text-[#4e6492] dark:text-blue-400 hover:text-[#153b8d] flex items-center gap-1"
                                                                                                            >
                                                                                                                <span className="material-symbols-rounded text-[14px]">
                                                                                                                    edit_square
                                                                                                                </span>
                                                                                                                Edit
                                                                                                                HPP
                                                                                                                Massal
                                                                                                            </button>
                                                                                                        </div>
                                                                                                    </td>
                                                                                                </>
                                                                                            ) : (
                                                                                                <>
                                                                                                    <td className="px-6 py-4 text-center">
                                                                                                        <StockBadge
                                                                                                            stock={
                                                                                                                product.stock
                                                                                                            }
                                                                                                        />
                                                                                                    </td>
                                                                                                    <td className="px-6 py-4 font-medium text-gray-700 dark:text-slate-300">
                                                                                                        {formatRp(
                                                                                                            product.price,
                                                                                                        )}
                                                                                                    </td>
                                                                                                    <td className="px-6 py-4">
                                                                                                        <HppEditor
                                                                                                            type="item"
                                                                                                            id={
                                                                                                                product.id
                                                                                                            }
                                                                                                            hpp={
                                                                                                                product.hpp
                                                                                                            }
                                                                                                            hppSource={product.hpp_source}
                                                                                                            onSave={() =>
                                                                                                                fetchData()
                                                                                                            }
                                                                                                            align="left"
                                                                                                        />
                                                                                                    </td>
                                                                                                </>
                                                                                            )}
                                                                                            <td className="px-6 py-4 align-top">
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => openSupplierModal(product)}
                                                                                                    className={`inline-flex max-w-44 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${product.supplier_name ? "bg-[#eff4f8] text-[#304674] hover:bg-[#e1eaf3] dark:bg-[#263649] dark:text-[#dbeaf8]" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300"}`}
                                                                                                    title={product.supplier_name || "Atur supplier"}
                                                                                                >
                                                                                                    <span className="material-symbols-rounded text-[15px]">local_shipping</span>
                                                                                                    <span className="truncate">{product.supplier_name || "Atur supplier"}</span>
                                                                                                </button>
                                                                                            </td>
                                                                                            <td className="px-6 py-4 align-top">
                                                                                                <MarketplaceMasterAction
                                                                                                    product={product}
                                                                                                    onConvert={openMarketplaceConversion}
                                                                                                />
                                                                                            </td>
                                                                                        </tr>

                                                                                        {/* Expanded Variant Details */}
                                                                                        {hasVariants &&
                                                                                            expandedProducts[
                                                                                            product
                                                                                                .id
                                                                                            ] && (
                                                                                                <tr
                                                                                                    key={`${product.id}-detail`}
                                                                                                    className="bg-[#f3f4f8] dark:bg-[#2b3243]"
                                                                                                >
                                                                                                    <td
                                                                                                        colSpan={
                                                                                                            8
                                                                                                        }
                                                                                                        className="px-6 py-4"
                                                                                                    >
                                                                                                        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-3 sm:p-4">
                                                                                                            <h4 className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-3">
                                                                                                                Detail
                                                                                                                Varian
                                                                                                            </h4>

                                                                                                            <div className="overflow-x-auto">
                                                                                                                <table className="w-full text-left text-sm">
                                                                                                                    <thead className="text-xs uppercase text-gray-400 dark:text-slate-500 border-b border-gray-100 dark:border-slate-700">
                                                                                                                        <tr>
                                                                                                                            <th scope="col" className="pb-3 w-16"></th>
                                                                                                                            <th scope="col" className="pb-3 w-1/3">
                                                                                                                                Varian
                                                                                                                                /
                                                                                                                                SKU
                                                                                                                            </th>
                                                                                                                            <th scope="col" className="pb-3 text-center">
                                                                                                                                Stok
                                                                                                                            </th>
                                                                                                                            <th scope="col" className="pb-3">
                                                                                                                                Harga
                                                                                                                            </th>
                                                                                                                            <th scope="col" className="pb-3 w-52">
                                                                                                                                HPP
                                                                                                                                (Modal)
                                                                                                                            </th>
                                                                                                                        </tr>
                                                                                                                    </thead>
                                                                                                                    <tbody className="divide-y divide-gray-50 dark:divide-slate-700/50">
                                                                                                                        {variants.map(
                                                                                                                            (
                                                                                                                                variant,
                                                                                                                            ) => (
                                                                                                                                <tr
                                                                                                                                    key={
                                                                                                                                        variant.id
                                                                                                                                    }
                                                                                                                                    className="hover:bg-[#f3f4f8] dark:hover:bg-[#2b3243] transition-colors"
                                                                                                                                >
                                                                                                                                    <td className="px-6 py-4 align-top w-32">
                                                                                                                                        {product.image ||
                                                                                                                                            variant.variant_image ? (
                                                                                                                                            <img
                                                                                                                                                src={
                                                                                                                                                    variant.variant_image ||
                                                                                                                                                    product.image
                                                                                                                                                }
                                                                                                                                                className="w-12 h-12 rounded-lg object-cover border border-gray-100 dark:border-slate-600 shadow-sm"
                                                                                                                                                alt=""
                                                                                                                                            />
                                                                                                                                        ) : (
                                                                                                                                            <div className="w-12 h-12 rounded-lg bg-gray-100 dark:bg-slate-700 flex items-center justify-center">
                                                                                                                                                <span className="material-symbols-rounded text-gray-300 dark:text-slate-500">
                                                                                                                                                    image
                                                                                                                                                </span>
                                                                                                                                            </div>
                                                                                                                                        )}
                                                                                                                                    </td>
                                                                                                                                    <td className="py-3 align-middle pr-4">
                                                                                                                                        <div className="flex flex-col">
                                                                                                                                            <span className="font-medium text-gray-700 dark:text-slate-300 text-md">
                                                                                                                                                {variant.variant_name ||
                                                                                                                                                    variant.model_name}
                                                                                                                                            </span>
                                                                                                                                            <span className="text-xs text-gray-400 dark:text-slate-500 font-mono mt-0.5">
                                                                                                                                                Variant
                                                                                                                                                SKU:{" "}
                                                                                                                                                {variant.model_sku ||
                                                                                                                                                    "-"}
                                                                                                                                            </span>
                                                                                                                                            <span className="text-xs text-gray-400 dark:text-slate-500 font-mono mt-0.5">
                                                                                                                                                Variant
                                                                                                                                                ID:{" "}
                                                                                                                                                {variant.platform_variant_id ||
                                                                                                                                                    "-"}
                                                                                                                                            </span>
                                                                                                                                        </div>
                                                                                                                                    </td>
                                                                                                                                    <td className="py-3 text-center">
                                                                                                                                        <StockBadge
                                                                                                                                            stock={
                                                                                                                                                variant.stock
                                                                                                                                            }
                                                                                                                                        />
                                                                                                                                    </td>
                                                                                                                                    <td className="py-3 font-medium text-gray-700 dark:text-slate-300">
                                                                                                                                        {formatRp(
                                                                                                                                            variant.price,
                                                                                                                                        )}
                                                                                                                                    </td>
                                                                                                                                    <td className="py-3">
                                                                                                                                        <HppEditor
                                                                                                                                            type="variant"
                                                                                                                                            id={
                                                                                                                                                variant.id
                                                                                                                                            }
                                                                                                                                            hpp={
                                                                                                                                                variant.hpp
                                                                                                                                            }
                                                                                                                                            hppSource={variant.hpp_source}
                                                                                                                                            onSave={() =>
                                                                                                                                                fetchData()
                                                                                                                                            }
                                                                                                                                            align="left"
                                                                                                                                        />
                                                                                                                                    </td>
                                                                                                                                </tr>
                                                                                                                            ),
                                                                                                                        )}
                                                                                                                    </tbody>
                                                                                                                </table>
                                                                                                            </div>
                                                                                                        </div>
                                                                                                    </td>
                                                                                                </tr>
                                                                                            )}
                                                                                    </Fragment>
                                                                                );
                                                                            },
                                                                        )}
                                                                    </tbody>
                                                                </table>
                                                            </div>

                                                            {/* Mobile Cards */}
                                                            <div id={store.id === visibleStores[0]?.id ? "tour-product-cards" : undefined} className="space-y-3 bg-[#f3f4f8] p-3 md:hidden dark:bg-[#2b3243]">
                                                                {paginatedProducts.map(
                                                                    (product) => {
                                                                        const variants =
                                                                            product.variants ||
                                                                            [];
                                                                        const hasVariants =
                                                                            variants.length >
                                                                            0;
                                                                        const conversionState =
                                                                            marketplaceConversionState(
                                                                                product,
                                                                            );
                                                                        const isSelected =
                                                                            selectedMarketplaceProductIds.includes(
                                                                                product.id,
                                                                            );

                                                                        let totalStock =
                                                                            product.stock;
                                                                        let priceDisplay =
                                                                            formatRp(
                                                                                product.price,
                                                                            );
                                                                        let hppDisplay =
                                                                            product.hpp &&
                                                                                product.hpp > 0
                                                                                ? formatRp(
                                                                                    product.hpp,
                                                                                )
                                                                                : "Belum diisi";

                                                                        if (hasVariants) {
                                                                            totalStock =
                                                                                variants.reduce(
                                                                                    (
                                                                                        sum,
                                                                                        v,
                                                                                    ) =>
                                                                                        sum +
                                                                                        (v.stock ||
                                                                                            0),
                                                                                    0,
                                                                                );
                                                                            const prices =
                                                                                variants
                                                                                    .map(
                                                                                        (
                                                                                            v,
                                                                                        ) =>
                                                                                            v.price,
                                                                                    )
                                                                                    .filter(
                                                                                        (
                                                                                            p,
                                                                                        ) =>
                                                                                            p !=
                                                                                            null,
                                                                                    );
                                                                            if (
                                                                                prices.length >
                                                                                0
                                                                            ) {
                                                                                const minPrice =
                                                                                    Math.min(
                                                                                        ...prices,
                                                                                    );
                                                                                const maxPrice =
                                                                                    Math.max(
                                                                                        ...prices,
                                                                                    );
                                                                                priceDisplay =
                                                                                    minPrice ===
                                                                                        maxPrice
                                                                                        ? formatRp(
                                                                                            minPrice,
                                                                                        )
                                                                                        : `${formatRp(minPrice)} - ${formatRp(maxPrice)}`;
                                                                            }

                                                                            const hpps =
                                                                                variants
                                                                                    .map(
                                                                                        (
                                                                                            v,
                                                                                        ) =>
                                                                                            v.hpp,
                                                                                    )
                                                                                    .filter(
                                                                                        (
                                                                                            h,
                                                                                        ) =>
                                                                                            h !=
                                                                                            null &&
                                                                                            h >
                                                                                            0,
                                                                                    );
                                                                            if (
                                                                                hpps.length >
                                                                                0
                                                                            ) {
                                                                                const minHpp =
                                                                                    Math.min(
                                                                                        ...hpps,
                                                                                    );
                                                                                const maxHpp =
                                                                                    Math.max(
                                                                                        ...hpps,
                                                                                    );
                                                                                hppDisplay =
                                                                                    minHpp ===
                                                                                        maxHpp
                                                                                        ? formatRp(
                                                                                            minHpp,
                                                                                        )
                                                                                        : `${formatRp(minHpp)} - ${formatRp(maxHpp)}`;
                                                                            } else {
                                                                                hppDisplay =
                                                                                    "Belum diisi";
                                                                            }
                                                                        }

                                                                        return (
                                                                            <div
                                                                                key={
                                                                                    product.id
                                                                                }
                                                                                className={`relative min-w-0 overflow-hidden rounded-xl border bg-white p-3.5 dark:bg-slate-800 ${isSelected ? "border-[#6b92b2] ring-1 ring-[#6b92b2]/30 dark:border-[#526689]" : "border-[#dce0e9] dark:border-[#434b5f]"}`}
                                                                            >
                                                                                <div className="flex gap-4">
                                                                                    {marketplaceSelectionMode && (
                                                                                        <div className="flex shrink-0 items-start pt-1">
                                                                                            <input
                                                                                                type="checkbox"
                                                                                                checked={isSelected}
                                                                                                disabled={!["ready", "partial"].includes(conversionState)}
                                                                                                onChange={() => toggleMarketplaceProduct(product.id)}
                                                                                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674] disabled:cursor-not-allowed disabled:opacity-30 dark:border-slate-600 dark:bg-slate-900"
                                                                                                aria-label={`Pilih ${product.product_name}`}
                                                                                            />
                                                                                        </div>
                                                                                    )}
                                                                                    {product.image ? (
                                                                                        <img
                                                                                            src={
                                                                                                product.image
                                                                                            }
                                                                                            className="w-16 h-16 rounded-lg object-cover border border-gray-100 dark:border-slate-600 shrink-0"
                                                                                            alt=""
                                                                                        />
                                                                                    ) : (
                                                                                        <div className="w-14 h-14 rounded-lg bg-[#eff4f8] dark:bg-[#263649] flex items-center justify-center shrink-0">
                                                                                            <span className="material-symbols-rounded text-gray-300 dark:text-slate-500">
                                                                                                image
                                                                                            </span>
                                                                                        </div>
                                                                                    )}
                                                                                    <div className="flex-1 min-w-0">
                                                                                        <h3 className="text-sm font-bold text-[#304674] dark:text-[#dbeaf8] leading-tight line-clamp-2">
                                                                                            {
                                                                                                product.product_name
                                                                                            }
                                                                                        </h3>
                                                                                        <ListingStatus status={product.listing_status} />
                                                                                        <p className="text-xs text-gray-400 dark:text-slate-500 font-mono mt-1">
                                                                                            {product.product_sku ||
                                                                                                "No SKU"}
                                                                                        </p>

                                                                                        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-dashed border-gray-100 dark:border-slate-700 pt-2">
                                                                                            <div className="min-w-0">
                                                                                                <p className="text-[10px] text-gray-400 dark:text-slate-500 uppercase tracking-wider truncate">
                                                                                                    Harga
                                                                                                    Jual
                                                                                                </p>
                                                                                                <p className="text-xs sm:text-sm font-bold text-[#304674] dark:text-blue-400 truncate" title={priceDisplay}>
                                                                                                    {
                                                                                                        priceDisplay
                                                                                                    }
                                                                                                </p>
                                                                                            </div>
                                                                                            {hasVariants ? (
                                                                                                <div className="px-1 text-center min-w-0">
                                                                                                    <p className="text-[10px] text-gray-400 dark:text-slate-500 uppercase tracking-wider truncate">
                                                                                                        HPP
                                                                                                        (Modal)
                                                                                                    </p>
                                                                                                    <p className="text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-300 truncate" title={hppDisplay}>
                                                                                                        {hppDisplay ===
                                                                                                            "Belum diisi" ? (
                                                                                                            <span className="text-[10px] text-rose-500 italic font-normal">
                                                                                                                Belum
                                                                                                                diisi
                                                                                                            </span>
                                                                                                        ) : (
                                                                                                            hppDisplay
                                                                                                        )}
                                                                                                    </p>
                                                                                                    <button
                                                                                                        onClick={() =>
                                                                                                            openBulkHppModal(
                                                                                                                product,
                                                                                                            )
                                                                                                        }
                                                                                                        className="mt-1 text-[10px] text-[#304674] dark:text-blue-400 hover:flex items-center justify-center gap-1 mx-auto block w-full truncate"
                                                                                                    >
                                                                                                        Edit
                                                                                                        HPP
                                                                                                    </button>
                                                                                                </div>
                                                                                            ) : (
                                                                                                <div></div>
                                                                                            )}
                                                                                            <div className="text-right min-w-0">
                                                                                                <p className="text-[10px] text-gray-400 dark:text-slate-500 uppercase tracking-wider truncate">
                                                                                                    Stok
                                                                                                    Total
                                                                                                </p>
                                                                                                <span
                                                                                                    className={`text-[10px] px-1.5 py-0.5 rounded font-medium mt-1 inline-block truncate max-w-full ${totalStock > 0 ? "text-[#304674] dark:text-[#dbeaf8]" : "text-rose-700 dark:text-rose-300"}`}
                                                                                                >
                                                                                                    {
                                                                                                        totalStock
                                                                                                    }
                                                                                                </span>
                                                                                            </div>
                                                                                        </div>

                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => openSupplierModal(product)}
                                                                                            className={`mt-3 flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs font-semibold ${product.supplier_name ? "border-[#d5e0eb] bg-[#eff4f8] text-[#304674] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]" : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-700/40 dark:text-slate-300"}`}
                                                                                        >
                                                                                            <span className="inline-flex items-center gap-1.5"><span className="material-symbols-rounded text-base">local_shipping</span>Supplier</span>
                                                                                            <span className="max-w-[55%] truncate">{product.supplier_name || "Belum ditentukan"}</span>
                                                                                        </button>

                                                                                        <div className="mt-2">
                                                                                            <MarketplaceMasterAction
                                                                                                product={product}
                                                                                                onConvert={openMarketplaceConversion}
                                                                                                fullWidth
                                                                                            />
                                                                                        </div>

                                                                                        {!hasVariants ? (
                                                                                            <div className="mt-2 flex justify-end">
                                                                                                <HppEditor
                                                                                                    type="item"
                                                                                                    id={
                                                                                                        product.id
                                                                                                    }
                                                                                                    hpp={
                                                                                                        product.hpp
                                                                                                    }
                                                                                                    hppSource={product.hpp_source}
                                                                                                    onSave={() =>
                                                                                                        fetchData()
                                                                                                    }
                                                                                                />
                                                                                            </div>
                                                                                        ) : (
                                                                                            <button
                                                                                                onClick={() =>
                                                                                                    toggleExpand(
                                                                                                        product.id,
                                                                                                    )
                                                                                                }
                                                                                                className="mt-3 w-full py-1.5 bg-gray-50 hover:bg-gray-100 dark:bg-slate-700/50 dark:hover:bg-slate-700 text-xs font-medium text-[#304674] dark:text-blue-400 rounded-lg flex items-center justify-center gap-1 transition-colors"
                                                                                            >
                                                                                                <span>
                                                                                                    {expandedProducts[
                                                                                                        product
                                                                                                            .id
                                                                                                    ]
                                                                                                        ? "Tutup Varian"
                                                                                                        : `Lihat ${product.variants.length} Varian`}
                                                                                                </span>
                                                                                                <span
                                                                                                    className={`material-symbols-rounded text-base transition-transform ${expandedProducts[product.id] ? "rotate-180" : ""}`}
                                                                                                >
                                                                                                    expand_more
                                                                                                </span>
                                                                                            </button>
                                                                                        )}
                                                                                    </div>
                                                                                </div>

                                                                                {/* Expanded Variants (Mobile) */}
                                                                                {product
                                                                                    .variants
                                                                                    ?.length >
                                                                                    0 &&
                                                                                    expandedProducts[
                                                                                    product
                                                                                        .id
                                                                                    ] && (
                                                                                        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-slate-700 space-y-3 bg-gray-50 dark:bg-slate-900/50 -mx-4 px-4 pb-2">
                                                                                            {product.variants.map(
                                                                                                (
                                                                                                    variant,
                                                                                                ) => (
                                                                                                    <div
                                                                                                        key={
                                                                                                            variant.id
                                                                                                        }
                                                                                                        className="bg-white dark:bg-slate-800 p-3 rounded-lg border border-gray-200 dark:border-slate-700 shadow-sm flex gap-3"
                                                                                                    >
                                                                                                        <div className="flex-1">
                                                                                                            <div className="flex justify-between items-start mb-2">
                                                                                                                <div>
                                                                                                                    <p className="text-xs font-bold text-gray-700 dark:text-slate-200">
                                                                                                                        {variant.variant_name ||
                                                                                                                            variant.model_name}
                                                                                                                    </p>
                                                                                                                    <p className="text-[10px] text-gray-400 dark:text-slate-500 font-mono">
                                                                                                                        {
                                                                                                                            variant.model_sku
                                                                                                                        }
                                                                                                                    </p>
                                                                                                                </div>
                                                                                                                <span
                                                                                                                    className={`text-[10px] px-2 py-0.5 rounded ${variant.stock > 0 ? "text-[#304674] dark:text-[#dbeaf8]" : "text-rose-700 dark:text-rose-300"}`}
                                                                                                                >
                                                                                                                    Stok:{" "}
                                                                                                                    {
                                                                                                                        variant.stock
                                                                                                                    }
                                                                                                                </span>
                                                                                                            </div>
                                                                                                            <div className="flex items-center justify-between">
                                                                                                                <span className="text-xs font-medium text-gray-600 dark:text-slate-300">
                                                                                                                    {formatRp(
                                                                                                                        variant.price,
                                                                                                                    )}
                                                                                                                </span>
                                                                                                                <div className="w-1/2 flex justify-end">
                                                                                                                    <HppEditor
                                                                                                                        type="variant"
                                                                                                                        id={
                                                                                                                            variant.id
                                                                                                                        }
                                                                                                                        hpp={
                                                                                                                            variant.hpp
                                                                                                                        }
                                                                                                                        hppSource={variant.hpp_source}
                                                                                                                        onSave={() =>
                                                                                                                            fetchData()
                                                                                                                        }
                                                                                                                    />
                                                                                                                </div>
                                                                                                            </div>
                                                                                                        </div>
                                                                                                    </div>
                                                                                                ),
                                                                                            )}
                                                                                        </div>
                                                                                    )}
                                                                            </div>
                                                                        );
                                                                    },
                                                                )}
                                                            </div>

                                                            {/* Pagination Controls */}
                                                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#dce0e9] bg-[#f3f4f8] px-3.5 py-3 dark:border-[#434b5f] dark:bg-[#2b3243] sm:px-5">
                                                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                                                    <div className="flex items-center gap-1">
                                                                        <span className="text-sm text-gray-500 dark:text-slate-400">
                                                                            Tampilkan
                                                                            maksimal:
                                                                        </span>
                                                                        <LimitDropdown
                                                                            value={
                                                                                itemsPerPage
                                                                            }
                                                                            onChange={(
                                                                                val,
                                                                            ) => {
                                                                                setLimitByStore(
                                                                                    (
                                                                                        prev,
                                                                                    ) => ({
                                                                                        ...prev,
                                                                                        [store.id]:
                                                                                            val,
                                                                                    }),
                                                                                );
                                                                                setPageByStore(
                                                                                    (
                                                                                        prev,
                                                                                    ) => ({
                                                                                        ...prev,
                                                                                        [store.id]: 1,
                                                                                    }),
                                                                                );
                                                                            }}
                                                                        />
                                                                    </div>
                                                                    <span className="text-sm text-gray-500 dark:text-slate-400">
                                                                        Menampilkan{" "}
                                                                        {store.pagination?.from ?? 0}{" "}
                                                                        -{" "}
                                                                        {store.pagination?.to ?? 0}{" "}
                                                                        dari {totalProducts}{" "}
                                                                        produk
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    <button
                                                                        onClick={() =>
                                                                            setPageByStore(
                                                                                (p) => ({
                                                                                    ...p,
                                                                                    [store.id]:
                                                                                        validPage -
                                                                                        1,
                                                                                }),
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            validPage === 1
                                                                        }
                                                                        className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                                                    >
                                                                        <span className="material-symbols-rounded text-xl">
                                                                            chevron_left
                                                                        </span>
                                                                    </button>
                                                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-300 min-w-[60px] text-center">
                                                                        {validPage} /{" "}
                                                                        {totalPages}
                                                                    </span>
                                                                    <button
                                                                        onClick={() =>
                                                                            setPageByStore(
                                                                                (p) => ({
                                                                                    ...p,
                                                                                    [store.id]:
                                                                                        validPage +
                                                                                        1,
                                                                                }),
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            validPage ===
                                                                            totalPages
                                                                        }
                                                                        className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                                                    >
                                                                        <span className="material-symbols-rounded text-xl">
                                                                            chevron_right
                                                                        </span>
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </>
                                                    );
                                                })()
                                            )}
                                        </div>
                                    ))
                            )}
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
            `}</style>

            {/* Modal for Bulk HPP */}
            {canEditHpp && <BulkHppModal
                isOpen={isBulkModalOpen}
                onClose={() => setIsBulkModalOpen(false)}
                product={bulkModalProduct}
                onSave={fetchData}
            />}
            {canEditProducts && <MarketplaceConversionModal
                isOpen={conversionModal.open}
                products={conversionModal.products}
                isSaving={convertingMarketplace}
                error={conversionError}
                onClose={closeMarketplaceConversion}
                onConfirm={convertMarketplaceProducts}
            />}
            {canManageSuppliers && <SupplierAssignmentModal
                isOpen={supplierModal.open}
                title="Atur supplier produk marketplace"
                itemCount={supplierModal.products.length}
                currentSupplierId={supplierModal.products[0]?.supplier_id || ""}
                suppliers={data?.suppliers || []}
                onManageSuppliers={openSupplierManager}
                onClose={() => setSupplierModal({ open: false, products: [] })}
                onSave={updateMarketplaceSupplier}
            />}
            {canManageSuppliers && <ManageSuppliersModal
                isOpen={supplierManagerOpen}
                onClose={() => setSupplierManagerOpen(false)}
                suppliers={managedSuppliers}
                onUpdated={handleSuppliersUpdated}
                zIndex={10050}
            />}
            <OnboardingTour
                steps={PRODUCT_TOUR_STEPS}
                isOpen={tour.isOpen}
                currentStep={tour.currentStep}
                onNext={tour.next}
                onPrev={tour.prev}
                onSkip={tour.skip}
                onFinish={tour.finish}
                onStart={tour.start}
            />
            <ScrollToTopButton markerId="product-scroll-top-marker" />
        </AppLayout>
    );
}
