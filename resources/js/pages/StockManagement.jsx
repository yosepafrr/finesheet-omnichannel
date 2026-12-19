import axios from "axios";
import { AnimatePresence, motion } from "framer-motion";
import {
    CheckSquare2,
    ChevronLeft,
    ChevronRight,
    ClipboardCheck,
    Factory,
    Minus,
    PackageOpen,
    Plus,
    Search,
    Truck,
    X,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import AppLayout from "../../views/components/layouts/AppLayout";
import SupplierSelect from "../components/SupplierSelect";
import FinesheetSelect from "../components/ui/FinesheetSelect";
import StockProfileDashboard, {
    ProfileFilter,
    ProfileSettings,
    StockOrderDetails,
} from "../components/StockProfileDashboard";
import { STOCK_TABS, useAccess } from "../contexts/AccessContext";
import { useLanguage } from "../localization/LanguageContext";

const ACTIONS = {
    stock_opname: {
        title: "Stock Opname",
        description: "Tetapkan jumlah stok fisik aktual setelah penghitungan.",
        label: "On Hand aktual",
        icon: "fact_check",
        tone: "blue",
    },
    stock_in: {
        title: "Tambah Stock",
        description: "Catat barang yang masuk ke stok fisik.",
        label: "Jumlah masuk",
        icon: "add_box",
        tone: "emerald",
    },
    stock_out: {
        title: "Kurangi Stock",
        description:
            "Catat pengurangan stok manual di luar pesanan marketplace.",
        label: "Jumlah keluar",
        icon: "indeterminate_check_box",
        tone: "rose",
    },
    production_in: {
        title: "Catat Hasil Produksi",
        description: "Masukkan hasil produksi ke stok fisik.",
        label: "Jumlah hasil produksi",
        icon: "factory",
        tone: "emerald",
    },
};

const number = (value) => Number(value || 0);
const formatNumber = (value) => number(value).toLocaleString("id-ID");
const availableCell =
    "rounded-lg bg-[#eff4f8] font-bold tabular-nums text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]";
const orderCountButton =
    "rounded-md font-semibold text-[#304674] underline decoration-[#6b92b2]/50 underline-offset-4 hover:decoration-[#304674] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#304674]/40 dark:text-[#dbeaf8]";

function StockClusterFilter({
    label,
    options,
    selected,
    onChange,
    placeholder,
    icon,
}) {
    return (
        <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                {label}
            </span>
            <FinesheetSelect
                multiple
                compact
                icon={icon}
                ariaLabel={label}
                value={selected}
                onChange={onChange}
                displayLabel={selected.length ? "Cluster dipilih" : placeholder}
                options={[
                    ...(options.length
                        ? [
                              {
                                  value: "__all",
                                  label: "Pilih semua",
                                  icon: "select_all",
                                  groupValues: options.map(({ key }) => key),
                              },
                          ]
                        : []),
                    ...(selected.length
                        ? [
                              {
                                  value: "__reset",
                                  label: "Reset opsi",
                                  icon: "restart_alt",
                                  clearSelection: true,
                              },
                          ]
                        : []),
                    ...options.map(({ key, label: optionLabel, count }) => ({
                        value: key,
                        label: optionLabel,
                        detail: `${count ?? 0} SKU`,
                    })),
                ]}
            />
        </div>
    );
}

function ProductImage({ variant }) {
    if (variant.image) {
        return (
            <img
                src={variant.image}
                alt=""
                className="h-12 w-12 shrink-0 rounded-xl border border-[#dce0e9] object-cover dark:border-[#434b5f]"
            />
        );
    }

    return (
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#d5e0eb] bg-[#eff4f8] text-lg font-bold text-[#304674] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]">
            {variant.name?.charAt(0)?.toUpperCase() || "P"}
        </div>
    );
}

function AdjustmentModal({ action, variant, onClose, onSaved }) {
    const config = ACTIONS[action];
    const [quantity, setQuantity] = useState(
        action === "stock_opname" ? number(variant.on_hand) : 1,
    );
    const [notes, setNotes] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const closeOnEscape = (event) => event.key === "Escape" && onClose();
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.body.style.overflow = previous;
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [onClose]);

    const currentOnHand = number(variant.on_hand);
    const parsedQuantity = Math.max(0, Number.parseInt(quantity, 10) || 0);
    const projectedOnHand =
        action === "stock_opname"
            ? parsedQuantity
            : currentOnHand +
              (action === "stock_out" ? -parsedQuantity : parsedQuantity);
    const projectedAvailable = Math.max(
        0,
        projectedOnHand -
            number(variant.on_order) -
            number(variant.reserved_stock),
    );
    const invalid = action === "stock_out" && projectedOnHand < 0;

    const submit = async (event) => {
        event.preventDefault();
        if (invalid) return;
        setSaving(true);
        setError("");
        try {
            const response = await axios.post(
                `/api/master-products/${variant.master_product_id}/variants/${variant.id}/inventory/adjustments`,
                {
                    action,
                    quantity: parsedQuantity,
                    notes: notes.trim() || null,
                },
            );
            onSaved(response.data);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    Object.values(
                        requestError.response?.data?.errors || {},
                    )?.[0]?.[0] ||
                    "Perubahan stock tidak dapat disimpan.",
            );
        } finally {
            setSaving(false);
        }
    };

    const changeQuantity = (delta) =>
        setQuantity(
            Math.max(action === "stock_opname" ? 0 : 1, parsedQuantity + delta),
        );
    const stockOpname = action === "stock_opname";

    return (
        <motion.div
            className="fixed inset-0 z-[10000] flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) =>
                event.target === event.currentTarget && onClose()
            }
        >
            <motion.form
                onSubmit={submit}
                className="w-full max-w-md overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-xl dark:bg-slate-800"
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.98 }}
            >
                <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                    <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#304674] dark:bg-blue-500/10 dark:text-blue-300">
                            <span className="material-symbols-rounded">
                                {config.icon}
                            </span>
                        </span>
                        <div className="min-w-0">
                            <h2 className="font-bold text-slate-900 dark:text-white">
                                {stockOpname ? "Atur Persediaan" : config.title}
                            </h2>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                {variant.name}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                        aria-label="Tutup"
                    >
                        <span className="material-symbols-rounded">close</span>
                    </button>
                </div>

                <div className="space-y-4 px-5 py-5">
                    {error && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                            {error}
                        </div>
                    )}
                    <section className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {stockOpname
                                ? "Stok fisik (On Hand)"
                                : config.label}
                        </p>
                        <div className="mt-2 grid grid-cols-[42px_1fr_42px] gap-2">
                            <button
                                type="button"
                                onClick={() => changeQuantity(-1)}
                                className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl text-[#304674] hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
                            >
                                −
                            </button>
                            <input
                                type="number"
                                min={stockOpname ? 0 : 1}
                                step="1"
                                value={quantity}
                                onChange={(event) =>
                                    setQuantity(event.target.value)
                                }
                                autoFocus
                                className="h-11 min-w-0 rounded-lg border-2 border-[#304674] bg-white px-3 text-center text-base font-extrabold text-slate-900 outline-none dark:bg-slate-800 dark:text-white"
                            />
                            <button
                                type="button"
                                onClick={() => changeQuantity(1)}
                                className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-xl text-[#304674] hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
                            >
                                +
                            </button>
                        </div>
                        <p className="mt-2 text-center text-[11px] text-slate-500">
                            {stockOpname
                                ? `${formatNumber(parsedQuantity)} unit tersimpan secara fisik`
                                : config.description}
                        </p>
                    </section>

                    {stockOpname && (
                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-lg border border-slate-200 px-3 py-3 dark:border-slate-700">
                                <p className="text-[10px] font-bold uppercase text-slate-400">
                                    On Order
                                </p>
                                <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                                    {formatNumber(variant.on_order)}
                                </p>
                                <p className="mt-1 text-[10px] text-slate-400">
                                    Dialokasikan ke pesanan aktif
                                </p>
                            </div>
                            <div className="rounded-lg border border-slate-200 px-3 py-3 dark:border-slate-700">
                                <p className="text-[10px] font-bold uppercase text-slate-400">
                                    Reserved
                                </p>
                                <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                                    {formatNumber(variant.reserved_stock)}
                                </p>
                                <p className="mt-1 text-[10px] text-slate-400">
                                    Dicadangkan
                                </p>
                            </div>
                        </div>
                    )}

                    <div
                        className={`rounded-lg border px-4 py-3 ${invalid ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10"}`}
                    >
                        <div className="flex items-center justify-between gap-4">
                            <div>
                                <p
                                    className={`text-[11px] font-bold uppercase ${invalid ? "text-red-600" : "text-emerald-700 dark:text-emerald-300"}`}
                                >
                                    Available
                                </p>
                            </div>
                            <p
                                className={`text-2xl font-extrabold tabular-nums ${invalid ? "text-red-600" : "text-emerald-700 dark:text-emerald-300"}`}
                            >
                                {formatNumber(projectedAvailable)}
                            </p>
                        </div>
                    </div>
                    {invalid && (
                        <p className="text-xs font-semibold text-red-600">
                            Jumlah keluar melebihi On Hand saat ini.
                        </p>
                    )}
                    <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                            Catatan penyesuaian{" "}
                            <span className="font-normal text-slate-400">
                                (opsional)
                            </span>
                        </span>
                        <input
                            maxLength="500"
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                            placeholder={
                                stockOpname
                                    ? "Contoh: Hasil stock opname gudang"
                                    : "Contoh: Penyesuaian stok gudang"
                            }
                            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-[#304674] focus:ring-2 focus:ring-[#304674]/15 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        />
                    </label>
                </div>

                <div className="flex gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-900/40">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-11 flex-1 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    >
                        Batal
                    </button>
                    <button
                        type="submit"
                        disabled={
                            saving ||
                            invalid ||
                            (!stockOpname && parsedQuantity < 1)
                        }
                        className="h-11 flex-1 rounded-lg bg-[#304674] text-sm font-bold text-white hover:bg-[#263b67] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {saving ? "Menyimpan..." : "Simpan"}
                    </button>
                </div>
            </motion.form>
        </motion.div>
    );
}

function StockStatus({ available }) {
    const { text: { stock: { filters } } } = useLanguage();
    const [label, tone] =
        available <= 0
            ? [
                  filters.out,
                  "bg-[#f8eded] text-[#90555B] dark:bg-rose-500/10 dark:text-rose-200",
              ]
            : available <= 10
              ? [
                    filters.low,
                    "bg-[#f8f1e4] text-[#FEAC74] dark:bg-amber-500/10 dark:text-amber-200",
                ]
              : [
                    filters.available,
                    "bg-[#eaf3ed] text-[#39674e] dark:bg-emerald-500/10 dark:text-emerald-200",
                ];
    return (
        <span
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone}`}
        >
            <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-current"
            />
            {label}
        </span>
    );
}

function StockActions({ row, canManage, onAction, compact = false }) {
    const { text: { stock: { list } } } = useLanguage();
    if (row.is_bundle) {
        return (
            <span className="text-[10px] font-semibold text-slate-400">
                {list.calculated}
            </span>
        );
    }

    if (row.stock_profile_kind === "dropship") {
        return (
            <span className="text-xs text-slate-500">{list.supplierManaged}</span>
        );
    }

    if (!canManage) {
        return (
            <span className="text-[10px] font-semibold text-slate-400">
                {list.viewOnly}
            </span>
        );
    }

    const actions = [
        {
            key: "stock_opname",
            label: list.count,
            icon: ClipboardCheck,
            className:
                "border-[#d5e0eb] bg-[#eff4f8] text-[#304674] hover:bg-[#e1eaf3] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54]",
        },
        {
            key: "stock_in",
            label: list.add,
            icon: Plus,
            className:
                "border-[#d8e6de] bg-[#eff6f1] text-[#35634c] hover:bg-[#e1efe6] dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200 dark:hover:bg-emerald-400/15",
        },
        {
            key: "stock_out",
            label: list.remove,
            icon: Minus,
            className:
                "border-[#ead8db] bg-[#faf0f1] text-[#85464d] hover:bg-[#f4e4e6] dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200 dark:hover:bg-rose-400/15",
        },
    ];

    if (row.stock_profile_kind === "production") {
        actions.push({
            key: "production_in",
            label: list.production,
            icon: Factory,
            className:
                "border-[#e8dfcf] bg-[#f8f4ec] text-[#604d37] hover:bg-[#f0e8da] dark:border-[#534837] dark:bg-[#39332b] dark:text-[#f2e6d3] dark:hover:bg-[#453a2d]",
        });
    }

    return (
        <div
            className={`flex flex-wrap items-center ${compact ? "gap-2" : "justify-end gap-1.5"}`}
        >
            {actions.map(({ key, label, icon: Icon, className }) => (
                <button
                    key={key}
                    type="button"
                    onClick={() => onAction(row, key)}
                    title={label}
                    aria-label={`${label} ${row.sku}`}
                    className={`inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#304674]/35 ${className} ${compact ? "flex-1" : ""}`}
                >
                    <Icon size={15} aria-hidden="true" />
                    <span className={compact ? "" : "hidden 2xl:inline"}>
                        {label}
                    </span>
                </button>
            ))}
        </div>
    );
}

export default function StockManagement({ routeParams = {} }) {
    const access = useAccess();
    const { locale, text: { stock: copy, nav } } = useLanguage();
    const { list } = copy;
    const count = useMemo(() => new Intl.NumberFormat(locale), [locale]);
    const formatNumber = (value) => count.format(number(value));
    const [rows, setRows] = useState([]);
    const [summary, setSummary] = useState({});
    const [meta, setMeta] = useState({
        current_page: 1,
        last_page: 1,
        per_page: 30,
        total: 0,
    });
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [status, setStatus] = useState("all");
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(30);
    const [filterOptions, setFilterOptions] = useState({
        product_clusters: [],
        variant_clusters: [],
        suppliers: [],
    });
    const [productClusters, setProductClusters] = useState([]);
    const [variantClusters, setVariantClusters] = useState([]);
    const [supplierFilter, setSupplierFilter] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [adjustment, setAdjustment] = useState(null);
    const [focusedVariantId, setFocusedVariantId] = useState(null);
    const canManage = access.can("products.stock.manage");
    const canOpenStock = access.can("stock.view");
    const canViewDashboard = access.can("stock.dashboard.view");
    const canViewSkus = access.can("stock.skus.view");
    const canManageStockSection = canViewDashboard && canViewSkus;
    const allowedTabs = STOCK_TABS.filter(({ permission, id }) =>
        access.can(permission) && !(canManageStockSection && id === "skus"),
    ).map(({ id }) => canManageStockSection && id === "summary" ? "manage" : id);
    const canManageProfiles = access.can("stock.profiles.manage");
    const hasRestrictedScope = access.active_profile?.stock_scope?.profile_ids != null;
    const [selectedTab, setTab] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return routeParams.focusVariantId || params.has("variant") || params.has("assign") ? "skus" : "summary";
    });
    const targetTab = canManageStockSection && (selectedTab === "summary" || selectedTab === "skus") ? "manage" : selectedTab;
    const tab = allowedTabs.includes(targetTab) ? targetTab : allowedTabs[0];
    const showSkus = tab === "skus" || tab === "manage";
    const showDashboard = tab === "summary" || tab === "manage" || tab === "movements";
    const [profiles, setProfiles] = useState([]);
    const [unclassified, setUnclassified] = useState(null);
    const [includeUnclassified, setIncludeUnclassified] = useState(false);
    const canAssign = access.can("stock.profiles.assign") && profiles.length > 0;
    const [profile, setProfile] = useState("");
    const [profileError, setProfileError] = useState("");
    const [checked, setChecked] = useState(() => {
        const initial = new URLSearchParams(window.location.search).get("assign");
        const ids = (initial || "")
            .split(",")
            .map(Number)
            .filter((id) => Number.isSafeInteger(id) && id > 0);
        return [...new Set(ids)].slice(0, 100);
    });
    const [destination, setDestination] = useState("");
    const [assigning, setAssigning] = useState(false);
    const [revision, setRevision] = useState(0);
    const [orderDetails, setOrderDetails] = useState(null);

    const loadProfiles = useCallback(async () => {
        try {
            const { data } = await axios.get(
                "/api/master-products/stock-profiles",
            );
            setProfiles(data.profiles || []);
            setUnclassified(data.unclassified ?? null);
            setIncludeUnclassified(data.include_unclassified ?? (data.unclassified != null));
            setProfileError("");
        } catch (requestError) {
            setProfileError(
                requestError.response?.data?.message ||
                    "Profil stok tidak dapat dimuat.",
            );
        }
    }, []);

    useEffect(() => {
        if (canOpenStock) loadProfiles();
    }, [canOpenStock, loadProfiles]);

    function changeProfile(value) {
        setProfile(value);
        setPage(1);
        setChecked([]);
    }

    function skuCheckbox(row) {
        return (
            canAssign && (
                <input
                    type="checkbox"
                    aria-label={`${list.selectSku} ${row.sku}`}
                    className="h-4 w-4 rounded border-slate-300 text-[#304674]"
                    checked={checked.includes(row.id)}
                    onChange={() =>
                        setChecked((current) =>
                            current.includes(row.id)
                                ? current.filter((item) => item !== row.id)
                                : current.length < 100
                                  ? [...current, row.id]
                                  : current,
                        )
                    }
                />
            )
        );
    }

    useEffect(() => {
        const timer = window.setTimeout(
            () => setDebouncedSearch(search.trim()),
            300,
        );
        return () => window.clearTimeout(timer);
    }, [search]);

    useEffect(
        () => setPage(1),
        [
            debouncedSearch,
            status,
            perPage,
            productClusters,
            variantClusters,
            supplierFilter,
        ],
    );

    useEffect(() => {
        if (!showSkus) return;
        let cancelled = false;

        axios
            .get("/api/master-products/inventory/filters")
            .then((response) => {
                if (!cancelled) {
                    setFilterOptions({
                        product_clusters: response.data?.product_clusters || [],
                        variant_clusters: response.data?.variant_clusters || [],
                        suppliers: response.data?.suppliers || [],
                    });
                }
            })
            .catch(() => {
                if (!cancelled)
                    setFilterOptions({
                        product_clusters: [],
                        variant_clusters: [],
                        suppliers: [],
                    });
            });

        return () => {
            cancelled = true;
        };
    }, [showSkus]);

    const loadInventory = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await axios.get("/api/master-products/inventory", {
                params: {
                    search: debouncedSearch || undefined,
                    status,
                    page,
                    per_page: perPage,
                    product_clusters: productClusters.length
                        ? productClusters
                        : undefined,
                    variant_clusters: variantClusters.length
                        ? variantClusters
                        : undefined,
                    supplier_id: supplierFilter || undefined,
                    stock_profile_id: profile || undefined,
                },
            });
            setRows(response.data.data || []);
            setSummary(response.data.summary || {});
            setMeta(response.data.meta || {});
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Data stock tidak dapat dimuat.",
            );
        } finally {
            setLoading(false);
        }
    }, [
        debouncedSearch,
        page,
        perPage,
        productClusters,
        profile,
        status,
        supplierFilter,
        variantClusters,
    ]);

    useEffect(() => {
        if (showSkus) loadInventory();
    }, [loadInventory, showSkus]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const productId = Number(
            routeParams.productId || params.get("product"),
        );
        const variantId = Number(
            routeParams.focusVariantId || params.get("variant"),
        );
        if (!productId || !variantId || profile || !showSkus) return;
        let cancelled = false;
        const focusRow = async () => {
            let row = rows.find(
                (item) =>
                    Number(item.id) === variantId &&
                    Number(item.master_product_id) === productId,
            );
            if (!row) {
                try {
                    const response = await axios.get(
                        `/api/master-products/${productId}/variants/${variantId}/inventory`,
                    );
                    row = response.data?.variant;
                    if (row && !cancelled) {
                        setRows((current) =>
                            current.some(
                                (item) => Number(item.id) === variantId,
                            )
                                ? current
                                : [row, ...current],
                        );
                    }
                } catch {
                    return;
                }
            }
            if (cancelled || !row) return;
            setFocusedVariantId(variantId);
            window.setTimeout(
                () =>
                    document
                        .getElementById(`stock-row-${variantId}`)
                        ?.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                        }),
                120,
            );
            window.setTimeout(
                () =>
                    setFocusedVariantId((current) =>
                        current === variantId ? null : current,
                    ),
                3500,
            );
        };
        focusRow();
        return () => {
            cancelled = true;
        };
    }, [routeParams.focusVariantId, routeParams.productId, rows, profile, showSkus]);

    async function assignProfile() {
        if (!canAssign || destination === "" || checked.length === 0) return;
        setAssigning(true);
        setProfileError("");
        try {
            const { data } = await axios.put(
                "/api/master-products/stock-profiles/assign",
                {
                    variant_ids: checked,
                    stock_profile_id:
                        destination === "0" ? null : Number(destination),
                },
            );
            setNotice(data.message);
            setChecked([]);
            setRevision((current) => current + 1);
            loadProfiles();
            loadInventory();
        } catch (requestError) {
            setProfileError(
                requestError.response?.data?.message ||
                    "Profil SKU gagal diperbarui.",
            );
        } finally {
            setAssigning(false);
        }
    }

    const handleUpdated = (updated, message) => {
        setRows((current) =>
            current.map((row) =>
                row.id === updated.id ? { ...row, ...updated } : row,
            ),
        );
        setAdjustment(null);
        setNotice(message || "Stock berhasil diperbarui.");
        setRevision((current) => current + 1);
        loadInventory();
    };

    const openAdjustment = (row, action) => {
        if (
            !canManage ||
            row.is_bundle ||
            row.stock_profile_kind === "dropship"
        )
            return;
        setAdjustment({ row, action });
    };

    const filters = [
        { key: "all", count: summary.total_skus },
        {
            key: "available",
            count: Math.max(
                0,
                number(summary.total_skus) -
                    number(summary.low_stock) -
                    number(summary.out_of_stock),
            ),
        },
        { key: "low", count: summary.low_stock },
        { key: "out", count: summary.out_of_stock },
    ];

    if (!tab) return <AppLayout />;

    return (
        <AppLayout>
            <div className="min-h-screen">
                <div className="mx-auto max-w-[1380px] space-y-4 sm:space-y-5">
                    <header>
                        <h1 className="text-xl font-bold tracking-tight text-[#304674] dark:text-[#dbe6f6] sm:text-3xl">
                            {nav.stock}
                        </h1>
                    </header>

                    {notice && (
                        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                            <span>{notice}</span>
                            <button
                                type="button"
                                onClick={() => setNotice("")}
                                className="material-symbols-rounded"
                            >
                                close
                            </button>
                        </div>
                    )}
                    {showSkus && error && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                            {error}
                        </div>
                    )}
                    {profileError && (
                        <p role="alert" className="text-sm text-rose-600">
                            {profileError}
                        </p>
                    )}

                    {(allowedTabs.length > 1 || tab !== "profiles") && <div className="flex flex-wrap items-center justify-between gap-3">
                        {allowedTabs.length > 1 && <nav
                            className="flex w-full min-w-0 max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 sm:w-auto"
                            aria-label={nav.stock}
                        >
                            {allowedTabs.map((id) => (
                                <button
                                    key={id}
                                    type="button"
                                    aria-pressed={tab === id}
                                    onClick={() => setTab(id)}
                                    className={`min-h-9 flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-center text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6b92b2] sm:px-4 sm:text-sm ${tab === id ? "bg-white font-bold text-[#304674] shadow-sm dark:bg-[#334b79] dark:text-[#e6effd]" : "font-semibold text-slate-600 hover:text-[#304674] dark:text-slate-300 dark:hover:text-[#e6effd]"}`}
                                >
                                    {copy.tabs[id]}
                                </button>
                            ))}
                        </nav>}
                        {tab !== "profiles" && (
                            <ProfileFilter
                                profiles={profiles}
                                allLabel={hasRestrictedScope ? copy.allowedProfiles : (profiles.length ? copy.allProfiles : copy.allProducts)}
                                includeUnassigned={includeUnclassified}
                                value={profile}
                                onChange={changeProfile}
                            />
                        )}
                    </div>}
                    {tab === "profiles" ? (
                        <ProfileSettings
                            profiles={profiles}
                            unclassified={unclassified}
                            canManage={canManageProfiles}
                            canCreate={!hasRestrictedScope}
                            onSaved={loadProfiles}
                            onBrowse={canViewSkus ? (value) => {
                                changeProfile(value);
                                setTab("skus");
                            } : undefined}
                        />
                    ) : showDashboard && (
                        <StockProfileDashboard
                            key={profile}
                            profile={profile}
                            tab={tab === "movements" ? "movements" : "summary"}
                            revision={revision}
                        />
                    )}

                    {showSkus && (
                        <>
                            <section
                                aria-labelledby="sku-list-title"
                                className="overflow-hidden rounded-2xl border border-[#dce0e9] bg-white dark:border-[#434b5f] dark:bg-slate-800"
                            >
                                <div className="space-y-4 px-4 py-4 sm:px-5">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <h2
                                                id="sku-list-title"
                                                className="text-base font-bold text-[#304674] dark:text-[#dbeaf8]"
                                            >
                                                {copy.tabs.skus}
                                            </h2>
                                            <span className="rounded-full bg-[#eff4f8] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[#476883] dark:bg-[#263649] dark:text-[#b9d3e8]">
                                                {formatNumber(
                                                    summary.total_available,
                                                )}{" "}
                                                {copy.availableUnits}
                                            </span>
                                        </div>
                                        <div className="relative w-full sm:w-72">
                                            <Search
                                                size={16}
                                                aria-hidden="true"
                                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                            />
                                            <input
                                                value={search}
                                                onChange={(event) =>
                                                    setSearch(
                                                        event.target.value,
                                                    )
                                                }
                                                aria-label={copy.search}
                                                placeholder={copy.search}
                                                className="h-10 w-full rounded-lg border border-[#d5e0eb] bg-white pl-9 pr-9 text-sm outline-none focus:border-[#304674] focus:ring-2 focus:ring-[#304674]/15 dark:border-[#434b5f] dark:bg-slate-900 dark:text-white"
                                            />
                                            {search && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSearch("")
                                                    }
                                                    className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-slate-500 hover:bg-[#eff4f8] dark:hover:bg-[#343d50]"
                                                    aria-label={copy.clearSearch}
                                                >
                                                    <X
                                                        size={15}
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div
                                            role="group"
                                            aria-label={copy.status}
                                            className="flex flex-wrap gap-1.5"
                                        >
                                            {filters.map((filter) => (
                                                <button
                                                    key={filter.key}
                                                    type="button"
                                                    aria-pressed={
                                                        status === filter.key
                                                    }
                                                    onClick={() =>
                                                        setStatus(filter.key)
                                                    }
                                                    className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#304674]/35 ${status === filter.key ? "border-[#d5e0eb] bg-[#e1eaf3] text-[#304674] dark:border-[#344b63] dark:bg-[#2c3f54] dark:text-[#dbeaf8]" : "border-transparent text-[#38465f] hover:bg-[#f3f4f8] dark:text-slate-300 dark:hover:bg-[#343d50]"}`}
                                                >
                                                    {copy.filters[filter.key]}
                                                    <span className="rounded-md bg-[#f3f4f8] px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-[#2b3243]">
                                                        {formatNumber(
                                                            filter.count,
                                                        )}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                        {canAssign && (
                                            <button
                                                type="button"
                                                className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#d5e0eb] bg-white px-3 text-xs font-semibold text-[#304674] hover:bg-[#eff4f8] disabled:opacity-40 dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54]"
                                                disabled={
                                                    !rows.length || loading
                                                }
                                                onClick={() =>
                                                    setChecked(
                                                        rows.map(
                                                            (row) => row.id,
                                                        ),
                                                    )
                                                }
                                            >
                                                <CheckSquare2
                                                    size={15}
                                                    aria-hidden="true"
                                                />
                                                {list.selectPage}
                                            </button>
                                        )}
                                    </div>
                                    {canAssign && checked.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#d5e0eb] bg-[#eff4f8] p-3 text-sm dark:border-[#344b63] dark:bg-[#263649]">
                                            <span className="text-xs font-semibold text-[#304674] dark:text-[#dbeaf8]">
                                                {formatNumber(checked.length)}{" "}
                                                {list.selected}
                                            </span>
                                            <ProfileFilter
                                                profiles={profiles}
                                                value={destination}
                                                onChange={setDestination}
                                                all={false}
                                                includeUnassigned={includeUnclassified}
                                            />
                                            <button
                                                type="button"
                                                className="min-h-9 rounded-lg bg-[#304674] px-3 text-xs font-semibold text-white disabled:opacity-50"
                                                disabled={assigning || destination === ""}
                                                onClick={assignProfile}
                                            >
                                                {assigning
                                                    ? list.saving
                                                     : list.applyProfile}
                                            </button>
                                            <button
                                                type="button"
                                                className="px-1 text-xs font-semibold text-[#38465f] hover:underline dark:text-slate-300"
                                                onClick={() => setChecked([])}
                                            >
                                                {list.clearSelection}
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-3 border-y border-[#dce0e9] bg-[#f3f4f8] px-4 py-3.5 sm:grid-cols-2 sm:px-5 lg:grid-cols-3 dark:border-[#434b5f] dark:bg-[#2b3243]">
                                    <StockClusterFilter
                                        label={list.productCluster}
                                        icon="folder_copy"
                                        options={filterOptions.product_clusters}
                                        selected={productClusters}
                                        onChange={setProductClusters}
                                        placeholder={list.allProductClusters}
                                    />
                                    <StockClusterFilter
                                        label={list.variantCluster}
                                        icon="layers"
                                        options={filterOptions.variant_clusters}
                                        selected={variantClusters}
                                        onChange={setVariantClusters}
                                        placeholder={list.allVariantClusters}
                                    />
                                    <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                                        <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                                            {list.supplier}
                                        </span>
                                        <SupplierSelect
                                            value={supplierFilter}
                                            onChange={setSupplierFilter}
                                            suppliers={filterOptions.suppliers}
                                            defaultLabel={list.allSuppliers}
                                            includeUnassigned
                                            appearance="finesheet"
                                            ariaLabel={list.supplierFilter}
                                        />
                                    </div>
                                </div>

                                <div className="hidden overflow-x-auto overscroll-x-contain lg:block">
                                    <table className="w-full min-w-[1060px] text-left">
                                        <thead className="bg-[#f3f4f8] text-[11px] font-semibold text-[#38465f] dark:bg-[#2b3243] dark:text-[#e0e5f0]">
                                            <tr>
                                                <th
                                                    scope="col"
                                                    className="px-5 py-3"
                                                >
                                                    {list.productVariant}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-3"
                                                >
                                                    SKU
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-3"
                                                >
                                                    {list.profile}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="whitespace-nowrap px-3 py-3 text-right text-[#304674] dark:text-[#dbeaf8]"
                                                >
                                                    {copy.available}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="whitespace-nowrap px-3 py-3 text-right"
                                                >
                                                    {list.onHand}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-3 text-right"
                                                >
                                                    {list.onOrder}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-3 text-right"
                                                >
                                                    {list.reserved}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-3 py-3"
                                                >
                                                    {list.status}
                                                </th>
                                                <th
                                                    scope="col"
                                                    className="px-5 py-3 text-right"
                                                >
                                                    {list.adjustments}
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                            {loading
                                                ? Array.from(
                                                      { length: 6 },
                                                      (_, index) => (
                                                          <tr
                                                              key={index}
                                                              className="animate-pulse"
                                                          >
                                                              <td
                                                                  colSpan="9"
                                                                  className="px-5 py-4"
                                                              >
                                                                  <div className="h-12 rounded bg-slate-100 dark:bg-slate-700" />
                                                              </td>
                                                          </tr>
                                                      ),
                                                  )
                                                : rows.map((row) => {
                                                      const focused =
                                                          focusedVariantId ===
                                                          Number(row.id);
                                                      return (
                                                          <tr
                                                              id={`stock-row-${row.id}`}
                                                              key={row.id}
                                                              className={`transition-colors ${focused || checked.includes(row.id) ? "bg-[#eff4f8] dark:bg-[#263649]" : "hover:bg-[#f3f4f8]/70 dark:hover:bg-[#343d50]/70"}`}
                                                          >
                                                              <td className="px-5 py-3.5">
                                                                  <div className="flex min-w-0 items-center gap-3">
                                                                      <ProductImage
                                                                          variant={
                                                                              row
                                                                          }
                                                                      />
                                                                      <div className="min-w-0">
                                                                          <p
                                                                              className="max-w-[16rem] truncate text-sm font-bold text-[#304674] dark:text-[#dbeaf8]"
                                                                              title={
                                                                                  row.name
                                                                              }
                                                                          >
                                                                              {
                                                                                  row.name
                                                                              }
                                                                          </p>
                                                                          <p className="mt-1 max-w-[16rem] truncate text-xs text-slate-500 dark:text-slate-400">
                                                                              {row.variant_name ||
                                                                                  list.noVariant}
                                                                              {row.supplier_name
                                                                                  ? ` / ${row.supplier_name}`
                                                                                  : ""}
                                                                          </p>
                                                                      </div>
                                                                  </div>
                                                              </td>
                                                              <td className="px-3 py-3.5">
                                                                  <p className="whitespace-nowrap font-mono text-xs font-semibold text-[#38465f] dark:text-[#e0e5f0]">
                                                                      {String(
                                                                          row.sku ||
                                                                              "",
                                                                      ).toUpperCase()}
                                                                  </p>
                                                                  {row.is_bundle && (
                                                                      <span className="mt-1 inline-flex rounded-md bg-[#f8f4ec] px-1.5 py-0.5 text-[10px] font-semibold text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]">
                                                                          Bundle
                                                                      </span>
                                                                  )}
                                                              </td>
                                                              <td className="px-3 py-3.5">
                                                                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                                                                      {skuCheckbox(
                                                                          row,
                                                                      )}
                                                                      <span
                                                                          className="max-w-36 truncate"
                                                                          title={
                                                                              row.stock_profile_name ||
                                                                              copy.unclassified
                                                                          }
                                                                      >
                                                                          {row.stock_profile_name ||
                                                                              copy.unclassified}
                                                                      </span>
                                                                  </label>
                                                              </td>
                                                              <td className="px-3 py-3.5 text-right text-sm">
                                                                  <span
                                                                      className={`inline-flex px-2 py-1 ${availableCell}`}
                                                                  >
                                                                      {row.stock_profile_kind ===
                                                                      "dropship"
                                                                          ? row.marketplace_stock ==
                                                                            null
                                                                              ? "—"
                                                                              : formatNumber(
                                                                                    row.marketplace_stock,
                                                                                )
                                                                          : formatNumber(
                                                                                row.available_stock ??
                                                                                    row.stock,
                                                                            )}
                                                                  </span>
                                                              </td>
                                                              <td className="px-3 py-3.5 text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                                                                  {row.stock_profile_kind ===
                                                                  "dropship"
                                                                      ? "—"
                                                                      : formatNumber(
                                                                            row.on_hand,
                                                                        )}
                                                              </td>
                                                              <td className="px-3 py-3.5 text-right text-sm tabular-nums text-slate-600 dark:text-slate-300">
                                                                  {row.stock_profile_kind ===
                                                                  "dropship" ? (
                                                                      "—"
                                                                  ) : access.can(
                                                                        "orders.view",
                                                                    ) &&
                                                                    number(
                                                                        row.on_order,
                                                                    ) > 0 ? (
                                                                      <button
                                                                          type="button"
                                                                          className={
                                                                              orderCountButton
                                                                          }
                                                                          aria-label={`${list.viewOrders} ${row.sku}`}
                                                                          onClick={() =>
                                                                              setOrderDetails(
                                                                                  row,
                                                                              )
                                                                          }
                                                                      >
                                                                          {formatNumber(
                                                                              row.on_order,
                                                                          )}
                                                                      </button>
                                                                  ) : (
                                                                      formatNumber(
                                                                          row.on_order,
                                                                      )
                                                                  )}
                                                              </td>
                                                              <td className="px-3 py-3.5 text-right text-sm tabular-nums text-slate-600 dark:text-slate-300">
                                                                  {row.stock_profile_kind ===
                                                                  "dropship"
                                                                      ? "—"
                                                                      : formatNumber(
                                                                            row.reserved_stock,
                                                                        )}
                                                              </td>
                                                              <td className="px-3 py-3.5">
                                                                  {row.stock_profile_kind ===
                                                                  "dropship" ? (
                                                                      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-300">
                                                                          <Truck
                                                                              size={
                                                                                  13
                                                                              }
                                                                              aria-hidden="true"
                                                                          />
                                                                          {list.marketplace}
                                                                      </span>
                                                                  ) : (
                                                                      <StockStatus
                                                                          available={number(
                                                                              row.available_stock ??
                                                                                  row.stock,
                                                                          )}
                                                                      />
                                                                  )}
                                                              </td>
                                                              <td className="px-5 py-4">
                                                                  <StockActions
                                                                      row={row}
                                                                      canManage={
                                                                          canManage
                                                                      }
                                                                      onAction={
                                                                          openAdjustment
                                                                      }
                                                                  />
                                                              </td>
                                                          </tr>
                                                      );
                                                  })}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="space-y-3 bg-[#f3f4f8]/65 p-3 sm:p-4 lg:hidden dark:bg-[#2b3243]/40">
                                    {loading
                                        ? Array.from(
                                              { length: 5 },
                                              (_, index) => (
                                                  <div
                                                      key={index}
                                                      className="animate-pulse rounded-xl border border-[#dce0e9] bg-white p-4 dark:border-[#434b5f] dark:bg-slate-800"
                                                  >
                                                      <div className="h-36 rounded-lg bg-[#eff4f8] dark:bg-[#263649]" />
                                                  </div>
                                              ),
                                          )
                                        : rows.map((row) => {
                                              const focused =
                                                  focusedVariantId ===
                                                  Number(row.id);
                                              const dropship =
                                                  row.stock_profile_kind ===
                                                  "dropship";
                                              return (
                                                  <article
                                                      id={`stock-row-${row.id}`}
                                                      key={row.id}
                                                      className={`space-y-3 rounded-xl border bg-white p-3.5 transition-colors dark:bg-slate-800 sm:p-4 ${focused || checked.includes(row.id) ? "border-[#6b92b2] ring-1 ring-[#304674]/10 dark:border-[#526689]" : "border-[#dce0e9] dark:border-[#434b5f]"}`}
                                                  >
                                                      <div className="flex items-start gap-3">
                                                          <ProductImage
                                                              variant={row}
                                                          />
                                                          <div className="min-w-0 flex-1">
                                                              <h3 className="line-clamp-2 break-words text-sm font-bold text-[#304674] dark:text-[#dbeaf8]">
                                                                  {row.name}
                                                              </h3>
                                                              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                                                  {row.variant_name ||
                                                                      list.noVariant}
                                                                  {row.supplier_name
                                                                      ? ` / ${row.supplier_name}`
                                                                      : ""}
                                                              </p>
                                                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                                                  <span className="break-all font-mono text-[11px] font-semibold text-[#38465f] dark:text-[#e0e5f0]">
                                                                      {String(
                                                                          row.sku ||
                                                                              "",
                                                                      ).toUpperCase()}
                                                                  </span>
                                                                  {!dropship && (
                                                                      <StockStatus
                                                                          available={number(
                                                                              row.available_stock ??
                                                                                  row.stock,
                                                                          )}
                                                                      />
                                                                  )}
                                                              </div>
                                                          </div>
                                                      </div>
                                                      {dropship ? (
                                                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#eff4f8] px-3 py-2.5 text-xs text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                                              <span className="inline-flex items-center gap-1.5">
                                                                  <Truck
                                                                      size={14}
                                                                      aria-hidden="true"
                                                                  />
                                                                  {list.marketplace}
                                                              </span>
                                                              <strong className="tabular-nums">
                                                                  {row.marketplace_stock ==
                                                                  null
                                                                      ? "—"
                                                                      : formatNumber(
                                                                            row.marketplace_stock,
                                                                        )}
                                                              </strong>
                                                          </div>
                                                      ) : (
                                                          <dl className="grid grid-cols-2 gap-1.5 min-[480px]:grid-cols-4">
                                                              {[
                                                                  [
                                                                      copy.available,
                                                                      row.available_stock ??
                                                                          row.stock,
                                                                  ],
                                                                  [
                                                                      list.onHand,
                                                                      row.on_hand,
                                                                  ],
                                                                  [
                                                                      list.onOrder,
                                                                      row.on_order,
                                                                  ],
                                                                  [
                                                                      list.reserved,
                                                                      row.reserved_stock,
                                                                  ],
                                                              ].map(
                                                                  (
                                                                      [
                                                                          label,
                                                                          value,
                                                                      ],
                                                                      index,
                                                                  ) => (
                                                                      <div
                                                                          key={
                                                                              label
                                                                          }
                                                                          className={`min-w-0 rounded-lg px-2.5 py-2 ${index === 0 ? availableCell : "bg-[#f3f4f8] text-[#38465f] dark:bg-[#2b3243] dark:text-[#e0e5f0]"}`}
                                                                      >
                                                                          <dt className="text-[10px] font-medium leading-tight">
                                                                              {
                                                                                  label
                                                                              }
                                                                          </dt>
                                                                          <dd className="mt-1 min-w-0 break-words text-sm font-bold tabular-nums">
                                                                              {formatNumber(
                                                                                  value,
                                                                              )}
                                                                          </dd>
                                                                      </div>
                                                                  ),
                                                              )}
                                                          </dl>
                                                      )}
                                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                                              {skuCheckbox(row)}
                                                              {row.stock_profile_name ||
                                                                  copy.unclassified}
                                                          </label>
                                                          {!dropship &&
                                                              access.can(
                                                                  "orders.view",
                                                              ) &&
                                                              number(
                                                                  row.on_order,
                                                              ) > 0 && (
                                                                  <button
                                                                      type="button"
                                                                      className={
                                                                          orderCountButton
                                                                      }
                                                                      onClick={() =>
                                                                          setOrderDetails(
                                                                              row,
                                                                          )
                                                                      }
                                                                  >
                                                                      {list.relatedOrders}
                                                                  </button>
                                                              )}
                                                      </div>
                                                      <div className="border-t border-[#edf0f5] pt-3 dark:border-[#434b5f]">
                                                          <StockActions
                                                              row={row}
                                                              canManage={
                                                                  canManage
                                                              }
                                                              onAction={
                                                                  openAdjustment
                                                              }
                                                              compact
                                                          />
                                                      </div>
                                                  </article>
                                              );
                                          })}
                                </div>

                                {!loading && rows.length === 0 && (
                                    <div className="px-5 py-12 text-center">
                                        <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                            <PackageOpen
                                                size={22}
                                                aria-hidden="true"
                                            />
                                        </span>
                                        <h3 className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200">
                                            {list.notFound}
                                        </h3>
                                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                            {list.changeFilters}
                                        </p>
                                    </div>
                                )}

                                <div className="flex flex-col gap-3 border-t border-[#dce0e9] bg-[#f3f4f8]/55 px-4 py-3.5 text-xs text-[#38465f] sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-[#434b5f] dark:bg-[#2b3243]/55 dark:text-[#e0e5f0]">
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                        <span>
                                            {list.range(formatNumber(meta.from), formatNumber(meta.to), formatNumber(meta.total))}
                                        </span>
                                        <div className="flex items-center gap-2 font-medium text-slate-500 dark:text-slate-400">
                                            <span>{list.show}</span>
                                            <FinesheetSelect
                                                value={perPage}
                                                onChange={(value) =>
                                                    setPerPage(Number(value))
                                                }
                                                options={[20, 30, 50, 100].map(
                                                    (value) => ({
                                                        value,
                                                        label: list.pageSize(value),
                                                    }),
                                                )}
                                                ariaLabel={list.perPage}
                                                icon="format_list_numbered"
                                                compact
                                                menuMinWidth={144}
                                                className="w-48"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            aria-label={list.previousPage}
                                            disabled={page <= 1 || loading}
                                            onClick={() =>
                                                setPage(
                                                    (current) => current - 1,
                                                )
                                            }
                                            className="grid h-9 w-9 place-items-center rounded-lg border border-[#d5e0eb] bg-white text-[#304674] hover:bg-[#eff4f8] disabled:opacity-40 dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]"
                                        >
                                            <ChevronLeft
                                                size={17}
                                                aria-hidden="true"
                                            />
                                        </button>
                                        <span className="min-w-14 text-center font-bold tabular-nums">
                                            {meta.current_page || 1} /{" "}
                                            {meta.last_page || 1}
                                        </span>
                                        <button
                                            type="button"
                                            aria-label={list.nextPage}
                                            disabled={
                                                page >= (meta.last_page || 1) ||
                                                loading
                                            }
                                            onClick={() =>
                                                setPage(
                                                    (current) => current + 1,
                                                )
                                            }
                                            className="grid h-9 w-9 place-items-center rounded-lg border border-[#d5e0eb] bg-white text-[#304674] hover:bg-[#eff4f8] disabled:opacity-40 dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]"
                                        >
                                            <ChevronRight
                                                size={17}
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </div>
                                </div>
                            </section>
                        </>
                    )}
                </div>
            </div>

            <AnimatePresence>
                {adjustment && (
                    <AdjustmentModal
                        action={adjustment.action}
                        variant={adjustment.row}
                        onClose={() => setAdjustment(null)}
                        onSaved={(response) =>
                            handleUpdated(response.variant, response.message)
                        }
                    />
                )}
            </AnimatePresence>
            {orderDetails && (
                <StockOrderDetails
                    variant={orderDetails}
                    onClose={() => setOrderDetails(null)}
                />
            )}
        </AppLayout>
    );
}
