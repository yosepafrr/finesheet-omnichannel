import axios from "axios";
import { AnimatePresence, motion } from "framer-motion";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, PackageOpen } from "lucide-react";
import SupplierAssignmentModal from "./SupplierAssignmentModal";
import SupplierSelect from "./SupplierSelect";
import ClusterMultiSelect from "./ClusterMultiSelect";
import { useAccess } from "../contexts/AccessContext";
import FinesheetSelect from "./ui/FinesheetSelect";

const EMPTY_FORM = {
    name: "",
    image: "",
    brand: "",
    category: "",
    description: "",
    status: "active",
    sku: "",
    supplier_id: "",
    variant_name: "",
    barcode: "",
    stock: 0,
    hpp: 0,
    is_active: true,
    is_bundle: false,
    components: [],
};

function formatRp(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function errorMessage(error) {
    const errors = error.response?.data?.errors;
    return (errors && Object.values(errors).flat()[0])
        || error.response?.data?.message
        || "Terjadi kesalahan. Silakan coba lagi.";
}

function rowPayload(row, overrides = {}) {
    return {
        name: row.name || "",
        image: row.image || null,
        brand: row.brand || null,
        category: row.category || null,
        description: row.description || null,
        status: row.product_status || "active",
        sku: row.sku || "",
        supplier_id: row.supplier_id || null,
        variant_name: row.variant_name || null,
        barcode: row.barcode || null,
        stock: Number(row.on_hand ?? row.stock ?? 0),
        hpp: Number(row.hpp || 0),
        is_active: row.is_active ?? true,
        is_bundle: row.is_bundle ?? false,
        components: row.components || [],
        ...overrides,
    };
}

function BundleBadge({ compact = false }) {
    return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            <span className="material-symbols-rounded text-[13px]">package_2</span>
            {!compact && "Bundle"}
        </span>
    );
}

function BundleToggle({ row, expanded, onToggle, mobile = false }) {
    return <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={`bundle-components-${mobile ? "mobile" : "desktop"}-${row.id}`}
        aria-label={`${expanded ? "Tutup" : "Lihat"} komponen bundle ${row.sku}`}
        className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#304674] transition-colors hover:border-[#304674]/40 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#304674]/40 dark:border-slate-600 dark:bg-slate-800 dark:text-blue-300 dark:hover:bg-slate-700"
    >
        <ChevronDown size={14} className={`shrink-0 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
        {(row.components || []).length} komponen
    </button>;
}

function BundleContents({ row, mobile = false }) {
    const components = row.components || [];
    const units = components.reduce((total, item) => total + Number(item.quantity || 0), 0);
    return <motion.div
        id={`bundle-components-${mobile ? "mobile" : "desktop"}-${row.id}`}
        role="region"
        aria-label={`Komponen bundle ${row.sku}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        className="border-l-2 border-[#304674]/25 bg-slate-50/80 px-3 py-3 dark:border-blue-400/40 dark:bg-slate-900/40 sm:px-4"
    >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
            <h4 className="inline-flex items-center gap-1.5 text-xs font-bold text-[#304674] dark:text-blue-300"><PackageOpen size={15} />Komponen bundle</h4>
            <span className="text-[11px] text-slate-500">{components.length} SKU / {units.toLocaleString("id-ID")} unit per bundle</span>
        </div>
        {components.length === 0 ? <p className="py-2 text-xs text-slate-500">Komponen bundle belum tersedia.</p> : <ul className="divide-y divide-slate-200/70 dark:divide-slate-700">
            {components.map((item) => <li key={item.master_product_variant_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <div className="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
                    <div className="min-w-0"><p className="break-words text-xs font-semibold text-slate-800 dark:text-slate-100">{item.name || "Komponen tidak tersedia"}</p>{item.variant_name && <p className="mt-0.5 break-words text-[11px] text-slate-500">{item.variant_name}</p>}</div>
                    <span className="break-all font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">{item.sku || "-"}</span>
                </div>
                <div className="min-w-14 text-right"><span className="text-sm font-bold tabular-nums text-[#304674] dark:text-blue-300">{Number(item.quantity || 0).toLocaleString("id-ID")}</span><span className="ml-1 text-[10px] text-slate-500">unit</span></div>
            </li>)}
        </ul>}
    </motion.div>;
}

function AvailableStockLink({ row, align = "right", compact = false }) {
    const available = Number(row.available_stock ?? row.stock ?? 0);
    const href = `#/stock-management?product=${encodeURIComponent(row.master_product_id)}&variant=${encodeURIComponent(row.id)}`;
    const label = `Buka Stock Management untuk SKU ${String(row.sku || "").toUpperCase()}`;

    return (
        <a
            href={href}
            title={label}
            aria-label={label}
            className={`${align === "right" ? "ml-auto" : "mr-auto"} group/stock inline-flex min-w-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm transition-all hover:border-[#304674]/40 hover:bg-blue-50 hover:shadow focus:outline-none focus:ring-2 focus:ring-[#304674]/30 dark:border-slate-600 dark:bg-slate-800 dark:hover:border-blue-400/50 dark:hover:bg-blue-500/10`}
        >
            <span className="flex min-w-0 flex-col items-start leading-none">
                <span className="mb-1 text-[9px] font-semibold uppercase text-slate-400">Stock Management</span>
                <span className="flex items-baseline gap-1.5">
                <span className={`${compact ? "text-xl" : "text-base"} font-extrabold tabular-nums text-[#304674] dark:text-blue-300`}>
                    {available.toLocaleString("id-ID")}
                </span>
                <span className="text-[10px] font-semibold uppercase text-slate-400">Available</span>
                </span>
            </span>
            <span className="material-symbols-rounded text-[17px] text-slate-400 transition-transform group-hover/stock:translate-x-0.5 group-hover/stock:text-[#304674] dark:group-hover/stock:text-blue-300">arrow_forward</span>
        </a>
    );
}

function useModalScrollLock(onClose) {
    useEffect(() => {
        const mainContainer = document.getElementById("main-scroll-container");
        const previousMainOverflow = mainContainer?.style.overflowY || "";
        const previousBodyOverflow = document.body.style.overflow;

        if (mainContainer) mainContainer.style.overflowY = "hidden";
        document.body.style.overflow = "hidden";

        const closeOnEscape = (event) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("keydown", closeOnEscape);

        return () => {
            if (mainContainer) mainContainer.style.overflowY = previousMainOverflow;
            document.body.style.overflow = previousBodyOverflow;
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [onClose]);
}

function ProductImage({ row, size = "md" }) {
    const dimensions = size === "lg" ? "h-14 w-14" : "h-11 w-11";

    if (row.image) {
        return <img src={row.image} alt="" className={`${dimensions} shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700`} />;
    }

    return (
        <div className={`${dimensions} flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-700 dark:text-slate-300`}>
            {row.name?.charAt(0)?.toUpperCase() || "P"}
        </div>
    );
}

function SyncStatus({ row, compact = false }) {
    const statuses = row.stores?.map((store) => store.status) || [];
    let label = "Belum terhubung";
    let style = "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300";
    let icon = "link_off";

    if (statuses.includes("failed")) {
        label = "Ada yang gagal";
        style = "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300";
        icon = "error";
    } else if (statuses.includes("pending")) {
        label = "Sedang dikirim";
        style = "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300";
        icon = "sync";
    } else if (row.stores_count > 0) {
        label = `${row.stores_count} toko`;
        style = "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300";
        icon = "check_circle";
    }

    return (
        <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${style}`}>
            <span className={`material-symbols-rounded text-[15px] ${statuses.includes("pending") ? "animate-spin" : ""}`}>{icon}</span>
            {!compact && label}
            {compact && row.stores_count}
        </span>
    );
}

function MatchStatus({ row }) {
    if (row.same_sku_across_stores) {
        return (
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
                <span className="material-symbols-rounded text-[15px]">join_inner</span>
                Sama di {row.stores_count} toko
            </span>
        );
    }

    return (
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {row.stores_count === 1 ? "1 toko cocok" : "Belum ditemukan"}
        </span>
    );
}

function ActionMenu({ row, onEdit, onCopy, onEditStock, onEditHpp, onSupplier, onDelete, onPush, permissions }) {
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState({ left: 0, top: 0 });
    const buttonRef = useRef(null);
    const menuRef = useRef(null);

    const toggle = () => {
        if (!open && buttonRef.current) {
            const rect = buttonRef.current.getBoundingClientRect();
            const menuWidth = 192;
            const menuHeight = 302;
            const showAbove = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight;
            setPosition({
                left: Math.min(Math.max(8, rect.right - menuWidth), window.innerWidth - menuWidth - 8),
                top: showAbove ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4,
            });
        }
        setOpen((current) => !current);
    };

    useEffect(() => {
        const close = (event) => {
            if (!buttonRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) {
                setOpen(false);
            }
        };
        const closeOnViewportChange = () => setOpen(false);
        document.addEventListener("mousedown", close);
        window.addEventListener("resize", closeOnViewportChange);
        window.addEventListener("scroll", closeOnViewportChange, true);
        return () => {
            document.removeEventListener("mousedown", close);
            window.removeEventListener("resize", closeOnViewportChange);
            window.removeEventListener("scroll", closeOnViewportChange, true);
        };
    }, []);

    if (!Object.values(permissions).some(Boolean)) return null;

    return (
        <div>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white"
                aria-label="Pengaturan SKU master"
                aria-expanded={open}
            >
                <span className="material-symbols-rounded">more_vert</span>
            </button>
            {createPortal(<AnimatePresence>
                {open && (
                    <motion.div
                        ref={menuRef}
                        initial={{ opacity: 0, y: 4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.98 }}
                        style={position}
                        className="fixed z-[9998] w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-800"
                    >
                        {permissions.edit && <button type="button" onClick={() => { setOpen(false); onEdit(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700">
                            <span className="material-symbols-rounded text-lg">edit</span>
                            Edit data
                        </button>}
                        {permissions.edit && <button type="button" onClick={() => { setOpen(false); onCopy(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700">
                            <span className="material-symbols-rounded text-lg">content_copy</span>
                            Salin sebagai baru
                        </button>}
                        {permissions.stock && !row.is_bundle && <button type="button" onClick={() => { setOpen(false); onEditStock(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700">
                            <span className="material-symbols-rounded text-lg">inventory</span>
                            Stock Management
                        </button>}
                        {permissions.hpp && !row.is_bundle && <button type="button" onClick={() => { setOpen(false); onEditHpp(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700">
                            <span className="material-symbols-rounded text-lg">payments</span>
                            Edit HPP
                        </button>}
                        {permissions.supplier && <button type="button" onClick={() => { setOpen(false); onSupplier(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700">
                            <span className="material-symbols-rounded text-lg">local_shipping</span>
                            Atur supplier
                        </button>}
                        {permissions.stock && <button type="button" onClick={() => { setOpen(false); onPush(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700">
                            <span className="material-symbols-rounded text-lg">sync</span>
                            Sinkronkan stok
                        </button>}
                        {permissions.edit && <button type="button" onClick={() => { setOpen(false); onDelete(row); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                            <span className="material-symbols-rounded text-lg">delete</span>
                            Hapus SKU master
                        </button>}
                    </motion.div>
                )}
            </AnimatePresence>, document.body)}
        </div>
    );
}

function MasterSkuModal({ row, preset, suppliers, onClose, onSaved, onManageSuppliers }) {
    const [form, setForm] = useState(() => row ? {
        name: row.name || "",
        image: row.image || "",
        brand: row.brand || "",
        category: row.category || "",
        description: row.description || "",
        status: row.product_status || "active",
        sku: row.sku || "",
        supplier_id: row.supplier_id || "",
        variant_name: row.variant_name || "",
        barcode: row.barcode || "",
        stock: row.stock ?? 0,
        hpp: row.hpp ?? 0,
        is_active: row.is_active ?? true,
        is_bundle: row.is_bundle ?? false,
        components: row.components || [],
    } : { ...EMPTY_FORM, ...preset });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [componentSearch, setComponentSearch] = useState("");
    const [componentOptions, setComponentOptions] = useState([]);
    const [componentLoading, setComponentLoading] = useState(false);

    useModalScrollLock(onClose);

    const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));

    useEffect(() => {
        if (!form.is_bundle) return undefined;

        const timeout = window.setTimeout(async () => {
            setComponentLoading(true);
            try {
                const response = await axios.get("/api/master-products/components", {
                    params: {
                        search: componentSearch,
                        exclude_id: row?.id || undefined,
                    },
                });
                setComponentOptions(response.data?.data || []);
            } catch (requestError) {
                setError(errorMessage(requestError));
            } finally {
                setComponentLoading(false);
            }
        }, componentSearch ? 250 : 0);

        return () => window.clearTimeout(timeout);
    }, [componentSearch, form.is_bundle, row?.id]);

    const addComponent = (component) => setForm((current) => {
        if (current.components.some((item) => Number(item.master_product_variant_id) === Number(component.id))) return current;

        return {
            ...current,
            components: [...current.components, {
                master_product_variant_id: component.id,
                quantity: 1,
                sku: component.sku,
                name: component.name,
                variant_name: component.variant_name,
                stock: Number(component.stock || 0),
                hpp: Number(component.hpp || 0),
            }],
        };
    });
    const removeComponent = (id) => setForm((current) => ({
        ...current,
        components: current.components.filter((item) => Number(item.master_product_variant_id) !== Number(id)),
    }));
    const updateComponentQuantity = (id, quantity) => setForm((current) => ({
        ...current,
        components: current.components.map((item) => Number(item.master_product_variant_id) === Number(id)
            ? { ...item, quantity: Math.max(1, Number(quantity || 1)) }
            : item),
    }));
    const derivedStock = form.components.length
        ? Math.min(...form.components.map((component) => Math.floor(Number(component.stock || 0) / Math.max(1, Number(component.quantity || 1)))))
        : 0;
    const derivedHpp = form.components.reduce((total, component) => total + (Number(component.hpp || 0) * Math.max(1, Number(component.quantity || 1))), 0);

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");

        try {
            const normalized = {
                ...form,
                image: form.image || null,
                brand: form.brand || null,
                category: form.category || null,
                description: form.description || null,
                barcode: form.barcode || null,
                supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
                variant_name: form.variant_name || null,
                stock: Number(form.stock || 0),
                hpp: Number(form.hpp || 0),
                is_bundle: Boolean(form.is_bundle),
                components: form.is_bundle ? form.components.map((component) => ({
                    master_product_variant_id: Number(component.master_product_variant_id),
                    quantity: Math.max(1, Number(component.quantity || 1)),
                })) : [],
            };

            if (row) {
                await axios.put(`/api/master-products/${row.master_product_id}/variants/${row.id}`, normalized);
            } else {
                await axios.post("/api/master-products", {
                    name: normalized.name,
                    image: normalized.image,
                    brand: normalized.brand,
                    category: normalized.category,
                    description: normalized.description,
                    status: normalized.status,
                    variants: [{
                        sku: normalized.sku,
                        supplier_id: normalized.supplier_id,
                        variant_name: normalized.variant_name,
                        barcode: normalized.barcode,
                        stock: normalized.stock,
                        hpp: normalized.hpp,
                        is_active: normalized.is_active,
                        is_bundle: normalized.is_bundle,
                        components: normalized.components,
                    }],
                });
            }

            onSaved();
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center overscroll-contain bg-black/50 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <motion.form
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                onSubmit={submit}
                className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-800"
            >
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                    <div>
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{row ? "Edit SKU Master" : "Tambah SKU Master"}</h2>
                        <p className="text-sm text-slate-500 dark:text-slate-400">SKU yang sama akan terhubung ke listing marketplace secara otomatis.</p>
                    </div>
                    <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Tutup">
                        <span className="material-symbols-rounded">close</span>
                    </button>
                </div>

                <div className="overflow-y-auto overscroll-contain px-5 py-5">
                    {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <label className="sm:col-span-2">
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Nama master produk</span>
                            <input required value={form.name} onChange={(event) => update("name", event.target.value)} className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                        <div className="sm:col-span-2">
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Jenis SKU master</span>
                            <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900">
                                <button type="button" onClick={() => update("is_bundle", false)} className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${!form.is_bundle ? "bg-white text-[#304674] shadow-sm dark:bg-slate-700 dark:text-blue-300" : "text-slate-500 dark:text-slate-400"}`}>Produk tunggal</button>
                                <button type="button" onClick={() => update("is_bundle", true)} className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold transition-colors ${form.is_bundle ? "bg-white text-amber-700 shadow-sm dark:bg-slate-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400"}`}><span className="material-symbols-rounded text-lg">package_2</span>Bundle</button>
                            </div>
                        </div>
                        <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">SKU</span>
                            <input required value={form.sku} onChange={(event) => update("sku", event.target.value)} className="w-full rounded-lg border-slate-300 font-mono text-sm uppercase focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                        <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Nama varian</span>
                            <input value={form.variant_name} onChange={(event) => update("variant_name", event.target.value)} placeholder="Opsional" className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                        <div className="sm:col-span-2">
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Supplier</span>
                            <SupplierSelect
                                value={form.supplier_id}
                                onChange={(supplierId) => update("supplier_id", supplierId)}
                                suppliers={suppliers}
                                onManageSuppliers={onManageSuppliers}
                                buttonClassName="dark:bg-slate-900"
                            />
                            <span className="mt-1 block text-xs text-slate-400">Supplier master menjadi sumber utama untuk perhitungan payable.</span>
                        </div>
                        {form.is_bundle && <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-500/30 dark:bg-amber-500/5">
                            <div className="mb-3 flex items-start justify-between gap-3">
                                <div><p className="text-sm font-bold text-slate-900 dark:text-white">Komponen bundle</p><p className="text-xs text-slate-500 dark:text-slate-400">Stok dan HPP dihitung otomatis dari SKU komponen.</p></div>
                                <BundleBadge />
                            </div>
                            <div className="relative">
                                <span className="material-symbols-rounded pointer-events-none absolute left-3 top-2.5 text-lg text-slate-400">search</span>
                                <input value={componentSearch} onChange={(event) => setComponentSearch(event.target.value)} placeholder="Cari nama atau SKU komponen..." className="w-full rounded-lg border-slate-300 py-2 pl-10 pr-3 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                            </div>
                            <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                                {componentLoading ? <p className="px-3 py-3 text-sm text-slate-400">Memuat SKU...</p> : componentOptions.length === 0 ? <p className="px-3 py-3 text-sm text-slate-400">Tidak ada SKU yang cocok.</p> : componentOptions.map((component) => {
                                    const selected = form.components.some((item) => Number(item.master_product_variant_id) === Number(component.id));
                                    return <button key={component.id} type="button" disabled={selected} onClick={() => addComponent(component)} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 text-left last:border-b-0 hover:bg-slate-50 disabled:cursor-default disabled:bg-slate-50/70 dark:border-slate-700 dark:hover:bg-slate-800 dark:disabled:bg-slate-800/50"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{component.name}</span><span className="block truncate font-mono text-xs uppercase text-slate-500">{component.sku}</span></span><span className={`material-symbols-rounded shrink-0 text-lg ${selected ? "text-emerald-500" : "text-[#304674] dark:text-blue-400"}`}>{selected ? "check_circle" : "add_circle"}</span></button>;
                                })}
                            </div>
                            <div className="mt-3 space-y-2">
                                {form.components.map((component) => <div key={component.master_product_variant_id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{component.name}</p><p className="truncate font-mono text-xs uppercase text-slate-500">{component.sku}</p></div><label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"><span>Qty</span><input type="number" min="1" max="999" value={component.quantity} onChange={(event) => updateComponentQuantity(component.master_product_variant_id, event.target.value)} className="h-9 w-20 rounded-lg border-slate-300 text-center text-sm font-bold focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-white" /></label><button type="button" onClick={() => removeComponent(component.master_product_variant_id)} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10" aria-label={`Hapus ${component.sku}`}><span className="material-symbols-rounded text-lg">delete</span></button></div>)}
                                {form.components.length === 0 && <p className="rounded-lg border border-dashed border-amber-300 px-3 py-4 text-center text-sm text-amber-700 dark:border-amber-500/40 dark:text-amber-300">Pilih minimal satu SKU komponen.</p>}
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-amber-200 pt-3 dark:border-amber-500/20"><div><p className="text-[10px] font-bold uppercase text-slate-400">Stok bundle</p><p className="text-xl font-extrabold text-[#304674] dark:text-blue-300">{derivedStock.toLocaleString("id-ID")}</p></div><div className="text-right"><p className="text-[10px] font-bold uppercase text-slate-400">HPP komponen</p><p className="text-base font-bold text-slate-900 dark:text-white">{formatRp(derivedHpp)}</p></div></div>
                        </div>}
                        {!form.is_bundle && <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Stok fisik (On Hand)</span>
                            <input type="number" min="0" required value={form.stock} onChange={(event) => update("stock", event.target.value)} className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>}
                        {!form.is_bundle && <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">HPP</span>
                            <input type="number" min="0" required value={form.hpp} onChange={(event) => update("hpp", event.target.value)} className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>}
                        <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Barcode</span>
                            <input value={form.barcode} onChange={(event) => update("barcode", event.target.value)} placeholder="Opsional" className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                        <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">URL gambar</span>
                            <input type="url" value={form.image} onChange={(event) => update("image", event.target.value)} placeholder="Opsional" className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                        <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Brand</span>
                            <input value={form.brand} onChange={(event) => update("brand", event.target.value)} placeholder="Opsional" className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                        <label>
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Kategori</span>
                            <input value={form.category} onChange={(event) => update("category", event.target.value)} placeholder="Opsional" className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                        </label>
                    </div>
                </div>

                <div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-800">
                    <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Batal</button>
                    <button type="submit" disabled={saving || (form.is_bundle && form.components.length === 0)} className="inline-flex min-w-28 items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2 text-sm font-semibold text-white hover:bg-[#243558] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-blue-600">
                        <span className={`material-symbols-rounded text-lg ${saving ? "animate-spin" : ""}`}>{saving ? "progress_activity" : "save"}</span>
                        {saving ? "Menyimpan" : "Simpan"}
                    </button>
                </div>
            </motion.form>
        </div>,
        document.body,
    );
}

function BulkMasterSkuModal({ detected, onClose, onSaved }) {
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState(() => new Set(detected.map((item) => item.sku)));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useModalScrollLock(onClose);

    const normalizedQuery = query.trim().toLocaleLowerCase("id-ID");
    const filtered = detected.filter((item) => {
        if (!normalizedQuery) return true;
        const first = item.items?.[0] || {};

        return [item.sku, first.product_name, first.variant_name]
            .filter(Boolean)
            .some((value) => String(value).toLocaleLowerCase("id-ID").includes(normalizedQuery));
    });
    const allSelected = selected.size === detected.length;

    const toggleSku = (sku) => {
        setSelected((current) => {
            const next = new Set(current);
            if (next.has(sku)) next.delete(sku);
            else next.add(sku);

            return next;
        });
    };

    const toggleAll = () => {
        setSelected(allSelected ? new Set() : new Set(detected.map((item) => item.sku)));
    };

    const submit = async (event) => {
        event.preventDefault();
        if (selected.size === 0) return;

        setSaving(true);
        setError("");

        try {
            const response = await axios.post("/api/master-products/bulk", {
                skus: detected.filter((item) => selected.has(item.sku)).map((item) => item.sku),
            });
            await onSaved(response.data);
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center overscroll-contain bg-black/50 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <motion.form
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.98 }}
                onSubmit={submit}
                className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-800"
            >
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-700">
                    <div className="min-w-0">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Tambah SKU Master Secara Massal</h2>
                        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Pilih semua atau sebagian SKU yang akan dimasukkan ke katalog master.</p>
                    </div>
                    <button type="button" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Tutup">
                        <span className="material-symbols-rounded">close</span>
                    </button>
                </div>

                <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-700">
                    <div className="flex items-start gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm text-blue-800 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-200">
                        <span className="material-symbols-rounded mt-0.5 text-lg">info</span>
                        <p>Nama, varian, dan stok mengikuti listing pertama. HPP diisi Rp 0, sedangkan data opsional dikosongkan.</p>
                    </div>
                    {error && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
                    <label className="relative mt-3 block">
                        <span className="material-symbols-rounded pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xl text-slate-400">search</span>
                        <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Cari SKU atau nama produk"
                            className="w-full rounded-lg border-slate-300 py-2.5 pl-10 pr-3 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        />
                    </label>
                    <div className="mt-3 flex items-center justify-between gap-3">
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                            <input type="checkbox" checked={allSelected} onChange={toggleAll} className="rounded border-slate-300 text-[#304674] focus:ring-[#304674]" />
                            Pilih semua SKU
                        </label>
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{selected.size} dari {detected.length} dipilih</span>
                    </div>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {filtered.length === 0 ? (
                        <div className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">SKU yang dicari tidak ditemukan.</div>
                    ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-700">
                            {filtered.map((item) => {
                                const first = item.items?.[0] || {};
                                const checked = selected.has(item.sku);

                                return (
                                    <label key={item.sku} className={`flex cursor-pointer items-start gap-3 px-4 py-3.5 transition-colors sm:px-5 ${checked ? "bg-blue-50/50 dark:bg-blue-500/5" : "hover:bg-slate-50 dark:hover:bg-slate-700/40"}`}>
                                        <input type="checkbox" checked={checked} onChange={() => toggleSku(item.sku)} aria-label={`Pilih SKU ${item.sku}`} className="mt-1 rounded border-slate-300 text-[#304674] focus:ring-[#304674]" />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                                                <span className="truncate font-mono text-sm font-bold text-slate-900 dark:text-white">{item.sku}</span>
                                                <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{item.stores_count} toko cocok</span>
                                            </div>
                                            <p className="mt-1 truncate text-sm text-slate-600 dark:text-slate-300">{first.product_name || "Nama produk belum tersedia"}</p>
                                            <p className="mt-0.5 truncate text-xs text-slate-400">{first.variant_name || "Produk utama"}, stok awal {Number(first.stock || 0).toLocaleString("id-ID")}</p>
                                        </div>
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-slate-700 dark:bg-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Koneksi marketplace dilanjutkan otomatis di latar belakang.</p>
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Batal</button>
                        <button type="submit" disabled={saving || selected.size === 0} className="inline-flex min-w-40 items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2 text-sm font-semibold text-white hover:bg-[#243558] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600">
                            <span className={`material-symbols-rounded text-lg ${saving ? "animate-spin" : ""}`}>{saving ? "progress_activity" : "library_add"}</span>
                            {saving ? "Menambahkan..." : `Tambahkan ${selected.size} SKU`}
                        </button>
                    </div>
                </div>
            </motion.form>
        </div>,
        document.body,
    );
}

function MasterValueModal({ row, field, onClose, onSaved }) {
    const isStock = field === "stock";
    const increment = isStock ? 1 : 500;
    const [value, setValue] = useState(Number(isStock ? (row.on_hand ?? row.stock ?? 0) : (row[field] || 0)));
    const [reserved, setReserved] = useState(Number(row.reserved_stock || 0));
    const [notes, setNotes] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const onOrder = Number(row.on_order || 0);
    const available = Math.max(0, value - onOrder - reserved);

    useModalScrollLock(onClose);

    const updateValue = (nextValue) => {
        const normalized = Math.max(0, Number(nextValue) || 0);
        setValue(isStock ? Math.floor(normalized) : normalized);
    };

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");

        try {
            if (isStock) {
                await axios.put(
                    `/api/master-products/${row.master_product_id}/variants/${row.id}/inventory`,
                    { on_hand: value, reserved_stock: reserved, notes: notes || null },
                );
            } else {
                await axios.put(
                    `/api/master-products/${row.master_product_id}/variants/${row.id}`,
                    rowPayload(row, { [field]: value }),
                );
            }
            await onSaved();
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setSaving(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center overscroll-contain bg-black/50 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <motion.form
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                onSubmit={submit}
                className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-800"
            >
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#304674] dark:bg-blue-500/10 dark:text-blue-400">
                            <span className="material-symbols-rounded">{isStock ? "inventory" : "payments"}</span>
                        </div>
                        <div className="min-w-0">
                            <h2 className="font-bold text-slate-900 dark:text-white">{isStock ? "Atur Persediaan" : "Edit HPP"}</h2>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{row.name}</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Tutup">
                        <span className="material-symbols-rounded">close</span>
                    </button>
                </div>

                <div className="p-5">
                    {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{isStock ? "Stok fisik (On Hand)" : "Nilai baru"}</p>
                        <div className="mt-3 grid grid-cols-[44px_minmax(0,1fr)_44px] gap-2">
                            <button type="button" onClick={() => updateValue(value - increment)} className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-[#304674] hover:text-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" aria-label={`Kurangi ${isStock ? "stok" : "HPP"}`}>
                                <span className="material-symbols-rounded">remove</span>
                            </button>
                            <div className="relative min-w-0">
                                {!isStock && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">Rp</span>}
                                <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    required
                                    autoFocus
                                    value={value}
                                    onChange={(event) => updateValue(event.target.value)}
                                    className={`h-11 w-full rounded-lg border-slate-300 bg-white text-center text-lg font-bold text-slate-900 focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-white ${isStock ? "px-3" : "pl-9 pr-3"}`}
                                />
                            </div>
                            <button type="button" onClick={() => updateValue(value + increment)} className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-[#304674] hover:text-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" aria-label={`Tambah ${isStock ? "stok" : "HPP"}`}>
                                <span className="material-symbols-rounded">add</span>
                            </button>
                        </div>
                        <p className="mt-3 text-center text-sm text-slate-500 dark:text-slate-400">
                            {isStock ? `${value.toLocaleString("id-ID")} unit tersimpan secara fisik` : formatRp(value)}
                        </p>
                    </div>
                    {isStock && <>
                        <div className="mt-4 grid grid-cols-2 gap-3">
                            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900/40">
                                <p className="text-[11px] font-bold uppercase text-slate-400">On Order</p>
                                <p className="mt-1 text-xl font-extrabold text-slate-800 dark:text-slate-100">{onOrder.toLocaleString("id-ID")}</p>
                                <p className="mt-1 text-[11px] text-slate-400">Dialokasikan ke pesanan aktif</p>
                            </div>
                            <label className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900/40">
                                <span className="text-[11px] font-bold uppercase text-slate-400">Reserved</span>
                                <input type="number" min="0" step="1" value={reserved} onChange={(event) => setReserved(Math.max(0, Math.floor(Number(event.target.value) || 0)))} className="mt-1 h-9 w-full rounded-lg border-slate-300 text-lg font-extrabold focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-white" />
                            </label>
                        </div>
                        <div className="mt-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-500/20 dark:bg-emerald-500/10">
                            <div><p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300">Available</p><p className="text-[11px] text-emerald-600 dark:text-emerald-400">On Hand - On Order - Reserved</p></div>
                            <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300">{available.toLocaleString("id-ID")}</p>
                        </div>
                        <label className="mt-4 block">
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Catatan penyesuaian (opsional)</span>
                            <input type="text" maxLength="255" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Contoh: Hasil stok opname gudang" className="mt-1.5 h-10 w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-white" />
                        </label>
                    </>}
                </div>

                <div className="flex gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-800">
                    <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Batal</button>
                    <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#243558] disabled:opacity-60 dark:bg-blue-600">
                        <span className={`material-symbols-rounded text-lg ${saving ? "animate-spin" : ""}`}>{saving ? "progress_activity" : "save"}</span>
                        {saving ? "Menyimpan" : "Simpan"}
                    </button>
                </div>
            </motion.form>
        </div>,
        document.body,
    );
}

function BulkValueModal({ count, field, onClose, onSaved }) {
    const isStock = field === "stock";
    const increment = isStock ? 1 : 500;
    const [value, setValue] = useState(0);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useModalScrollLock(onClose);

    const updateValue = (nextValue) => {
        const normalized = Math.max(0, Number(nextValue) || 0);
        setValue(isStock ? Math.floor(normalized) : normalized);
    };

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            await onSaved(value);
        } catch (requestError) {
            setError(errorMessage(requestError));
            setSaving(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center overscroll-contain bg-black/50 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <motion.form
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                onSubmit={submit}
                className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-800"
            >
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#304674] dark:bg-blue-500/10 dark:text-blue-400">
                            <span className="material-symbols-rounded">{isStock ? "inventory" : "payments"}</span>
                        </div>
                        <div>
                            <h2 className="font-bold text-slate-900 dark:text-white">{isStock ? "Edit Stok Fisik Massal" : "Edit HPP Massal"}</h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Nilai baru diterapkan ke {count} SKU terpilih.</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Tutup">
                        <span className="material-symbols-rounded">close</span>
                    </button>
                </div>
                <div className="p-5">
                    {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/50">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Nilai baru</p>
                        <div className="mt-3 grid grid-cols-[44px_minmax(0,1fr)_44px] gap-2">
                            <button type="button" onClick={() => updateValue(value - increment)} className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" aria-label="Kurangi nilai"><span className="material-symbols-rounded">remove</span></button>
                            <div className="relative min-w-0">
                                {!isStock && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">Rp</span>}
                                <input type="number" min="0" step="1" required autoFocus value={value} onChange={(event) => updateValue(event.target.value)} className={`h-11 w-full rounded-lg border-slate-300 bg-white text-center text-lg font-bold text-slate-900 focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-white ${isStock ? "px-3" : "pl-9 pr-3"}`} />
                            </div>
                            <button type="button" onClick={() => updateValue(value + increment)} className="flex h-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" aria-label="Tambah nilai"><span className="material-symbols-rounded">add</span></button>
                        </div>
                        <p className="mt-3 text-center text-sm text-slate-500 dark:text-slate-400">{isStock ? `${value.toLocaleString("id-ID")} unit tersedia` : formatRp(value)}</p>
                    </div>
                </div>
                <div className="flex gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-800">
                    <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Batal</button>
                    <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#243558] disabled:opacity-60 dark:bg-blue-600">
                        <span className={`material-symbols-rounded text-lg ${saving ? "animate-spin" : ""}`}>{saving ? "progress_activity" : "save"}</span>
                        {saving ? "Menyimpan" : "Terapkan"}
                    </button>
                </div>
            </motion.form>
        </div>,
        document.body,
    );
}

const BULK_DATA_FIELDS = [
    { key: "name", label: "Nama master produk", scope: "produk", type: "text" },
    { key: "brand", label: "Brand", scope: "produk", type: "text" },
    { key: "category", label: "Kategori", scope: "produk", type: "text" },
    { key: "description", label: "Deskripsi", scope: "produk", type: "textarea" },
    { key: "image", label: "URL gambar", scope: "produk", type: "url" },
    { key: "status", label: "Status produk", scope: "produk", type: "status" },
    { key: "variant_name", label: "Nama varian", scope: "SKU", type: "text" },
    { key: "barcode", label: "Barcode", scope: "SKU", type: "text" },
    { key: "is_active", label: "Status SKU", scope: "SKU", type: "boolean" },
];

function BulkDataModal({ count, onClose, onSaved }) {
    const [enabled, setEnabled] = useState(() => new Set());
    const [values, setValues] = useState({ status: "active", is_active: true });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useModalScrollLock(onClose);

    const toggle = (key) => {
        setEnabled((current) => {
            const next = new Set(current);
            next.has(key) ? next.delete(key) : next.add(key);
            return next;
        });
    };

    const submit = async (event) => {
        event.preventDefault();
        if (enabled.size === 0) {
            setError("Pilih minimal satu data yang akan diperbarui.");
            return;
        }

        const changes = {};
        enabled.forEach((key) => {
            const field = BULK_DATA_FIELDS.find((item) => item.key === key);
            const value = values[key];
            changes[key] = field.type === "boolean" ? Boolean(value) : (value || null);
        });

        setSaving(true);
        setError("");
        try {
            await onSaved(changes);
        } catch (requestError) {
            setError(errorMessage(requestError));
            setSaving(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center overscroll-contain bg-black/50 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <motion.form initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} onSubmit={submit} className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-800">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                    <div><h2 className="font-bold text-slate-900 dark:text-white">Edit Data Cluster</h2><p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Pilih field yang akan diterapkan ke {count} SKU.</p></div>
                    <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Tutup"><span className="material-symbols-rounded">close</span></button>
                </div>
                <div className="overflow-y-auto p-5">
                    {error && <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
                    <div className="space-y-3">
                        {BULK_DATA_FIELDS.map((field) => {
                            const active = enabled.has(field.key);
                            return (
                                <div key={field.key} className={`rounded-lg border p-3 transition-colors ${active ? "border-[#304674] bg-blue-50/40 dark:border-blue-500 dark:bg-blue-500/5" : "border-slate-200 dark:border-slate-700"}`}>
                                    <div className="flex items-center gap-3">
                                        <input type="checkbox" checked={active} onChange={() => toggle(field.key)} className="cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674]" />
                                        <button type="button" onClick={() => toggle(field.key)} className="flex flex-1 cursor-pointer items-center justify-between text-left"><span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{field.label}</span><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500 dark:bg-slate-700">{field.scope}</span></button>
                                    </div>
                                    {active && <div className="mt-3 pl-7">
                                        {field.type === "textarea" ? <textarea rows="3" value={values[field.key] || ""} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
                                            : field.type === "status" ? <FinesheetSelect value={values.status} onChange={(value) => setValues((current) => ({ ...current, status: value }))} options={[{ value: "active", label: "Aktif" }, { value: "draft", label: "Draft" }, { value: "archived", label: "Diarsipkan" }]} icon="flag" />
                                                : field.type === "boolean" ? <FinesheetSelect value={values.is_active ? "1" : "0"} onChange={(value) => setValues((current) => ({ ...current, is_active: value === "1" }))} options={[{ value: "1", label: "Aktif" }, { value: "0", label: "Nonaktif" }]} icon="toggle_on" />
                                                    : <input type={field.type} required={field.key === "name"} value={values[field.key] || ""} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} placeholder={field.key === "name" ? "Masukkan nama master produk" : "Kosongkan untuk menghapus nilai"} className="w-full rounded-lg border-slate-300 text-sm focus:border-[#304674] focus:ring-[#304674] dark:border-slate-600 dark:bg-slate-900 dark:text-white" />}
                                    </div>}
                                </div>
                            );
                        })}
                    </div>
                    <p className="mt-4 text-xs leading-5 text-slate-500 dark:text-slate-400">SKU, stok, HPP, dan supplier memiliki aksi terpisah untuk mencegah konflik data unik.</p>
                </div>
                <div className="flex gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-900/40"><button type="button" onClick={onClose} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:border-slate-600 dark:text-slate-200">Batal</button><button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><span className={`material-symbols-rounded text-lg ${saving ? "animate-spin" : ""}`}>{saving ? "progress_activity" : "save"}</span>{saving ? "Menyimpan" : "Terapkan"}</button></div>
            </motion.form>
        </div>, document.body,
    );
}

function SelectionCheckbox({ checked, indeterminate = false, onChange, label }) {
    const ref = useRef(null);

    useEffect(() => {
        if (ref.current) ref.current.indeterminate = indeterminate;
    }, [indeterminate]);

    return <input ref={ref} type="checkbox" checked={checked} onChange={onChange} aria-label={label} className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674]" />;
}

function PageSizeDropdown({ value, onChange }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        const close = (event) => {
            if (!ref.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, []);

    return (
        <div ref={ref} className="relative">
            <button type="button" onClick={() => setOpen((current) => !current)} className="inline-flex h-9 min-w-16 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" aria-expanded={open}>
                {value}<span className="material-symbols-rounded text-lg">expand_more</span>
            </button>
            {open && (
                <div className="absolute bottom-full left-0 z-20 mb-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800">
                    {[30, 50, 100].map((option) => (
                        <button key={option} type="button" onClick={() => { onChange(option); setOpen(false); }} className={`block w-full px-3 py-2 text-left text-sm ${option === value ? "bg-slate-100 font-bold text-[#304674] dark:bg-slate-700 dark:text-blue-300" : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700"}`}>{option}</button>
                    ))}
                </div>
            )}
        </div>
    );
}

function LoadingRows() {
    return (
        <div className="animate-pulse divide-y divide-slate-100 dark:divide-slate-700">
            {[1, 2, 3, 4].map((item) => <div key={item} className="flex items-center gap-4 px-5 py-5"><div className="h-11 w-11 rounded-lg bg-slate-200 dark:bg-slate-700" /><div className="h-4 flex-1 rounded bg-slate-100 dark:bg-slate-700" /></div>)}
        </div>
    );
}

export default function MasterProductPanel({ search = "", onManageSuppliers, supplierRevision = 0 }) {
    const access = useAccess();
    const actionPermissions = {
        edit: access.can("products.edit"),
        stock: access.can("products.stock.manage"),
        hpp: access.can("products.hpp.edit"),
        supplier: access.can("products.supplier.manage"),
    };
    const canViewHpp = access.can("products.hpp.view");
    const canUseBulkActions = Object.values(actionPermissions).some(Boolean);
    const [rows, setRows] = useState([]);
    const [expandedBundles, setExpandedBundles] = useState(() => new Set());
    const toggleBundle = (id) => setExpandedBundles((previous) => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
    });
    const [detected, setDetected] = useState([]);
    const [filterOptions, setFilterOptions] = useState({ product_clusters: [], variant_clusters: [], suppliers: [] });
    const [productClusters, setProductClusters] = useState([]);
    const [variantClusters, setVariantClusters] = useState([]);
    const [supplierFilter, setSupplierFilter] = useState("");
    const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0 });
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(30);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [modal, setModal] = useState({ open: false, row: null, preset: null });
    const [valueModal, setValueModal] = useState({ open: false, row: null, field: null });
    const [bulkModalOpen, setBulkModalOpen] = useState(false);
    const [bulkMode, setBulkMode] = useState(false);
    const [bulkValueField, setBulkValueField] = useState(null);
    const [clusterValueAction, setClusterValueAction] = useState(null);
    const [clusterDataAction, setClusterDataAction] = useState(null);
    const [clusterBusy, setClusterBusy] = useState(false);
    const [supplierModal, setSupplierModal] = useState({ open: false, rows: [] });
    const [selectedIds, setSelectedIds] = useState(() => new Set());
    const [bulkBusy, setBulkBusy] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [notice, setNotice] = useState("");
    const supplierRevisionRef = useRef(supplierRevision);
    const abortControllerRef = useRef(null);
    const fetchRequestIdRef = useRef(0);

    useEffect(() => () => abortControllerRef.current?.abort(), []);

    const fetchRows = useCallback(async (silent = false) => {
        const requestId = fetchRequestIdRef.current + 1;
        fetchRequestIdRef.current = requestId;
        if (!silent) setLoading(true);

        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
            const response = await axios.get("/api/master-products", {
                params: {
                    search,
                    page,
                    per_page: pageSize,
                    product_clusters: productClusters.length > 0 ? productClusters : undefined,
                    variant_clusters: variantClusters.length > 0 ? variantClusters : undefined,
                    supplier_id: supplierFilter || undefined,
                },
                signal: controller.signal,
            });
            if (requestId !== fetchRequestIdRef.current) return;
            setRows(response.data.data || []);
            setMeta(response.data.meta || {});
            setError("");
        } catch (requestError) {
            if (!axios.isCancel(requestError)) setError(errorMessage(requestError));
        } finally {
            if (!silent && requestId === fetchRequestIdRef.current) setLoading(false);
        }
    }, [page, pageSize, productClusters, search, supplierFilter, variantClusters]);

    const fetchFilterOptions = useCallback(async () => {
        try {
            const response = await axios.get("/api/master-products/filters");
            setFilterOptions(response.data || { product_clusters: [], variant_clusters: [], suppliers: [] });
        } catch (requestError) {
            if (!axios.isCancel(requestError)) console.error(requestError);
        }
    }, []);

    const fetchDetected = useCallback(async () => {
        try {
            const response = await axios.get("/api/sku-sync/detect");
            setDetected(response.data || []);
        } catch {
            setDetected([]);
        }
    }, []);

    useEffect(() => setPage(1), [productClusters, search, supplierFilter, variantClusters]);
    useEffect(() => setSelectedIds(new Set()), [page, pageSize, productClusters, search, supplierFilter, variantClusters]);
    useEffect(() => {
        const timeout = setTimeout(() => fetchRows(), 0);
        return () => clearTimeout(timeout);
    }, [fetchRows]);
    useEffect(() => {
        fetchFilterOptions();
        const timeout = window.setTimeout(() => fetchDetected(), 500);
        return () => window.clearTimeout(timeout);
    }, [fetchDetected, fetchFilterOptions]);
    useEffect(() => {
        if (supplierRevisionRef.current === supplierRevision) return;
        supplierRevisionRef.current = supplierRevision;
        Promise.all([fetchRows(true), fetchFilterOptions()]);
    }, [fetchFilterOptions, fetchRows, supplierRevision]);
    useEffect(() => {
        const interval = window.setInterval(() => fetchRows(true), 60000);
        return () => window.clearInterval(interval);
    }, [fetchRows]);

    const refresh = async () => {
        setModal({ open: false, row: null, preset: null });
        setValueModal({ open: false, row: null, field: null });
        await Promise.all([fetchRows(), fetchDetected(), fetchFilterOptions()]);
    };

    const finishBulkCreate = async (result) => {
        setBulkModalOpen(false);
        setNotice(result.message || "SKU master berhasil ditambahkan.");
        await Promise.all([fetchRows(), fetchDetected(), fetchFilterOptions()]);
    };

    const openValueModal = (row, field) => {
        if (row.is_bundle) return;
        if (field === "stock" && !actionPermissions.stock) return;
        if (field === "hpp" && !actionPermissions.hpp) return;
        setValueModal({ open: true, row, field });
    };

    const remove = async (row) => {
        if (!window.confirm(`Hapus SKU master ${row.sku}? Produk marketplace tidak akan dihapus.`)) return;
        setBusyId(row.id);
        try {
            await axios.delete(`/api/master-products/${row.master_product_id}/variants/${row.id}`);
            await refresh();
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setBusyId(null);
        }
    };

    const push = async (row) => {
        setBusyId(row.id);
        try {
            const response = await axios.post(`/api/master-products/${row.master_product_id}/variants/${row.id}/push`);
            setError(response.data.queued_count > 0 ? "" : response.data.message);
            await fetchRows(true);
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setBusyId(null);
        }
    };

    const createFromDetection = (item) => {
        const first = item.items?.[0] || {};
        setModal({
            open: true,
            row: null,
            preset: {
                name: first.product_name || "",
                sku: item.sku,
                variant_name: first.variant_name || "",
                stock: first.stock || 0,
            },
        });
    };

    const copyAsNew = (row) => {
        const sourceSku = String(row.sku || "").trim();
        const copySku = sourceSku ? `${sourceSku.slice(0, 115)}-COPY` : "";

        setModal({
            open: true,
            row: null,
            preset: rowPayload(row, {
                sku: copySku,
                components: (row.components || []).map((component) => ({ ...component })),
            }),
        });
    };

    const selectedRows = rows.filter((row) => selectedIds.has(row.id));
    const selectedHasBundle = selectedRows.some((row) => row.is_bundle);
    const allRowsSelected = rows.length > 0 && selectedRows.length === rows.length;
    const someRowsSelected = selectedRows.length > 0 && !allRowsSelected;

    const toggleRow = (rowId) => {
        setSelectedIds((current) => {
            const next = new Set(current);
            next.has(rowId) ? next.delete(rowId) : next.add(rowId);
            return next;
        });
    };

    const toggleAllRows = () => {
        setSelectedIds(allRowsSelected ? new Set() : new Set(rows.map((row) => row.id)));
    };

    const toggleBulkMode = () => {
        if (bulkMode) setSelectedIds(new Set());
        setBulkMode(!bulkMode);
    };

    const bulkUpdate = async (value) => {
        const response = await axios.put("/api/master-products/variants/bulk", {
            variant_ids: [...selectedIds],
            field: bulkValueField,
            value,
        });
        setBulkValueField(null);
        setSelectedIds(new Set());
        setNotice(response.data.message);
        await fetchRows();
    };

    const clusterSelectionParams = () => ({
        search: search || undefined,
        product_clusters: productClusters.length > 0 ? productClusters : undefined,
        variant_clusters: variantClusters.length > 0 ? variantClusters : undefined,
        supplier_id: supplierFilter || undefined,
    });

    const resolveClusterSelection = async () => {
        const response = await axios.get("/api/master-products/variants/selection", {
            params: clusterSelectionParams(),
        });
        return response.data;
    };

    const openClusterValueAction = async (field) => {
        setClusterBusy(true);
        setError("");
        try {
            const selection = await resolveClusterSelection();
            setClusterValueAction({ field, ids: selection.variant_ids, count: selection.count });
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setClusterBusy(false);
        }
    };

    const bulkClusterValueUpdate = async (value) => {
        const response = await axios.put("/api/master-products/variants/bulk", {
            variant_ids: clusterValueAction.ids,
            field: clusterValueAction.field,
            value,
        });
        setClusterValueAction(null);
        setNotice(response.data.message);
        await fetchRows();
    };

    const openClusterDataAction = async () => {
        setClusterBusy(true);
        setError("");
        try {
            const selection = await resolveClusterSelection();
            setClusterDataAction({ ids: selection.variant_ids, count: selection.count });
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setClusterBusy(false);
        }
    };

    const bulkClusterDataUpdate = async (changes) => {
        const response = await axios.put("/api/master-products/variants/bulk/data", {
            variant_ids: clusterDataAction.ids,
            changes,
        });
        setClusterDataAction(null);
        setNotice(response.data.message);
        await fetchRows();
    };

    const openClusterSupplierAction = async () => {
        setClusterBusy(true);
        setError("");
        try {
            const selection = await resolveClusterSelection();
            setSupplierModal({
                open: true,
                rows: selection.variant_ids.map((id) => ({ id, supplier_id: selection.supplier_id })),
            });
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setClusterBusy(false);
        }
    };

    const bulkClusterPush = async () => {
        setClusterBusy(true);
        setError("");
        try {
            const selection = await resolveClusterSelection();
            const response = await axios.post("/api/master-products/variants/bulk/push", {
                variant_ids: selection.variant_ids,
            });
            setNotice(response.data.message);
            await fetchRows(true);
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setClusterBusy(false);
        }
    };

    const bulkClusterDelete = async () => {
        setClusterBusy(true);
        setError("");
        try {
            const selection = await resolveClusterSelection();
            if (!window.confirm(`Hapus ${selection.count} SKU master dari cluster terpilih? Produk marketplace tidak akan dihapus.`)) return;
            const response = await axios.delete("/api/master-products/variants/bulk", {
                data: { variant_ids: selection.variant_ids },
            });
            setNotice(response.data.message);
            await Promise.all([fetchRows(), fetchDetected()]);
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setClusterBusy(false);
        }
    };

    const bulkPush = async () => {
        setBulkBusy(true);
        setError("");
        try {
            const response = await axios.post("/api/master-products/variants/bulk/push", {
                variant_ids: [...selectedIds],
            });
            setNotice(response.data.message);
            setSelectedIds(new Set());
            await fetchRows(true);
        } catch (requestError) {
            setError(errorMessage(requestError));
        } finally {
            setBulkBusy(false);
        }
    };

    const openSupplierModal = (items) => {
        setSupplierModal({
            open: true,
            rows: Array.isArray(items) ? items : [items],
        });
    };

    const updateSuppliers = async (supplierId) => {
        const response = await axios.put("/api/master-products/variants/supplier", {
            variant_ids: supplierModal.rows.map((row) => row.id),
            supplier_id: supplierId || null,
        });
        setSupplierModal({ open: false, rows: [] });
        setSelectedIds(new Set());
        setNotice(response.data.message);
        await fetchRows();
    };

    const openDetail = (productId) => {
        const detailUrl = new URL(window.location.href);
        detailUrl.hash = `/products/master/${encodeURIComponent(productId)}`;
        window.open(detailUrl.toString(), "_blank", "noopener,noreferrer");
    };

    const handleProductClick = (row) => {
        if (bulkMode) {
            toggleRow(row.id);
            return;
        }
        openDetail(row.master_product_id);
    };

    const hasClusterFilter = productClusters.length > 0 || variantClusters.length > 0;
    const pageClusterCounts = rows.reduce((counts, row) => {
        const key = row.product_cluster_key || "tanpa-cluster";
        counts[key] = (counts[key] || 0) + 1;
        return counts;
    }, {});

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Master Produk</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">{meta.total || 0} SKU dikelola</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                    {canUseBulkActions && <button type="button" onClick={toggleBulkMode} disabled={loading || rows.length === 0} className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${bulkMode ? "border-[#304674] bg-blue-50 text-[#304674] dark:border-blue-500 dark:bg-blue-500/10 dark:text-blue-300" : "border-slate-300 bg-white text-slate-700 hover:border-[#304674] hover:text-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"}`}>
                        <span className="material-symbols-rounded text-lg">{bulkMode ? "close" : "checklist"}</span>
                        {bulkMode ? "Selesai" : "Aksi Massal"}
                    </button>}
                    {actionPermissions.edit && <button type="button" onClick={() => setModal({ open: true, row: null, preset: null })} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#243558] dark:bg-blue-600 dark:hover:bg-blue-700">
                        <span className="material-symbols-rounded text-lg">add</span>
                        Tambah Master Produk
                    </button>}
                </div>
            </div>

            {actionPermissions.edit && detected.length > 0 && (
                <div className="border-y border-amber-200 bg-amber-50/70 px-4 py-3 dark:border-amber-500/20 dark:bg-amber-500/5">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex items-start gap-3">
                            <span className="material-symbols-rounded mt-0.5 text-amber-600">difference</span>
                            <div>
                                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">{detected.length} SKU sama ditemukan di beberapa toko</p>
                                <p className="text-xs text-amber-700 dark:text-amber-300">Buat master produk untuk mulai mengelola stoknya.</p>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {detected.slice(0, 3).map((item) => (
                                <button key={item.sku} type="button" onClick={() => createFromDetection(item)} className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-amber-800 hover:border-amber-400 dark:border-amber-500/30 dark:bg-slate-800 dark:text-amber-200">
                                    {item.sku} ({item.stores_count})
                                </button>
                            ))}
                            <button type="button" onClick={() => setBulkModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700">
                                <span className="material-symbols-rounded text-base">checklist</span>
                                Tambah Massal
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {notice && <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200"><span>{notice}</span><button type="button" onClick={() => setNotice("")} className="material-symbols-rounded" aria-label="Tutup pemberitahuan">close</button></div>}
            {error && <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"><span>{error}</span><button type="button" onClick={() => setError("")} className="material-symbols-rounded">close</button></div>}

            {bulkMode && selectedRows.length > 0 && (
                <div className="flex flex-col gap-3 border-y border-blue-200 bg-blue-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-blue-500/20 dark:bg-blue-500/5">
                    <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#304674] text-white"><span className="material-symbols-rounded text-lg">checklist</span></span>
                        <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{selectedRows.length} SKU dipilih</p>
                            <button type="button" onClick={() => setSelectedIds(new Set())} className="text-xs font-semibold text-[#304674] hover:underline dark:text-blue-300">Batalkan pilihan</button>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                        {actionPermissions.stock && <button type="button" disabled={bulkBusy} onClick={bulkPush} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            <span className={`material-symbols-rounded text-lg ${bulkBusy ? "animate-spin" : ""}`}>{bulkBusy ? "progress_activity" : "sync"}</span><span>Sinkronkan</span>
                        </button>}
                        {actionPermissions.stock && <button type="button" disabled={bulkBusy || selectedHasBundle} title={selectedHasBundle ? "Stok bundle dihitung otomatis dari komponen" : undefined} onClick={() => setBulkValueField("stock")} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            <span className="material-symbols-rounded text-lg">inventory</span><span>Stock Opname</span>
                        </button>}
                        {actionPermissions.hpp && <button type="button" disabled={bulkBusy || selectedHasBundle} title={selectedHasBundle ? "HPP bundle dihitung otomatis dari komponen" : undefined} onClick={() => setBulkValueField("hpp")} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            <span className="material-symbols-rounded text-lg">payments</span><span>Edit HPP</span>
                        </button>}
                        {actionPermissions.supplier && <button type="button" disabled={bulkBusy} onClick={() => openSupplierModal(selectedRows)} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                            <span className="material-symbols-rounded text-lg">local_shipping</span><span>Supplier</span>
                        </button>}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 gap-2 border-y border-slate-200 bg-slate-50/70 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3 lg:items-end dark:border-slate-700 dark:bg-slate-800/40">
                <ClusterMultiSelect label="Cluster produk" options={filterOptions.product_clusters} selected={productClusters} onChange={setProductClusters} placeholder="Semua cluster produk" />
                <ClusterMultiSelect label="Cluster varian" options={filterOptions.variant_clusters} selected={variantClusters} onChange={setVariantClusters} placeholder="Semua cluster varian" />
                <div className="min-w-0">
                    <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">Supplier</span>
                    <SupplierSelect
                        value={supplierFilter}
                        onChange={setSupplierFilter}
                        suppliers={filterOptions.suppliers}
                        defaultLabel="Semua supplier"
                        includeUnassigned
                        onManageSuppliers={actionPermissions.supplier ? onManageSuppliers : undefined}
                    />
                </div>
            </div>

            {hasClusterFilter && (
                <div className="border-b border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-500/20 dark:bg-blue-500/5">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                        <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#304674] text-white"><span className={`material-symbols-rounded text-lg ${clusterBusy ? "animate-spin" : ""}`}>{clusterBusy ? "progress_activity" : "folder_copy"}</span></span>
                            <div><p className="text-sm font-bold text-slate-900 dark:text-white">{meta.total || 0} SKU dalam cluster terpilih</p><p className="text-xs text-slate-500 dark:text-slate-400">Aksi diterapkan ke seluruh hasil filter, termasuk halaman lain.</p></div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:flex">
                            {actionPermissions.edit && <button type="button" disabled={clusterBusy || meta.total === 0} onClick={openClusterDataAction} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"><span className="material-symbols-rounded text-lg">edit</span>Edit data</button>}
                            {actionPermissions.stock && <button type="button" disabled={clusterBusy || meta.total === 0} onClick={() => openClusterValueAction("stock")} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"><span className="material-symbols-rounded text-lg">inventory</span>Stock Opname</button>}
                            {actionPermissions.hpp && <button type="button" disabled={clusterBusy || meta.total === 0} onClick={() => openClusterValueAction("hpp")} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"><span className="material-symbols-rounded text-lg">payments</span>Edit HPP</button>}
                            {actionPermissions.supplier && <button type="button" disabled={clusterBusy || meta.total === 0} onClick={openClusterSupplierAction} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"><span className="material-symbols-rounded text-lg">local_shipping</span>Supplier</button>}
                            {actionPermissions.stock && <button type="button" disabled={clusterBusy || meta.total === 0} onClick={bulkClusterPush} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#304674] hover:text-[#304674] disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"><span className="material-symbols-rounded text-lg">sync</span>Sinkronkan</button>}
                            {actionPermissions.edit && <button type="button" disabled={clusterBusy || meta.total === 0} onClick={bulkClusterDelete} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-500/30 dark:bg-slate-800 dark:text-red-400"><span className="material-symbols-rounded text-lg">delete</span>Hapus</button>}
                        </div>
                    </div>
                </div>
            )}

            <div className="overflow-visible rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
                {loading ? <LoadingRows /> : rows.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                        <span className="material-symbols-rounded text-4xl text-slate-300">inventory_2</span>
                        <h3 className="mt-3 font-bold text-slate-900 dark:text-white">{search ? "SKU tidak ditemukan" : "Belum ada master produk"}</h3>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{search ? "Periksa kembali kata pencarian." : "Tambahkan produk pertama atau gunakan rekomendasi SKU yang terdeteksi."}</p>
                    </div>
                ) : (
                    <>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full min-w-[1320px] table-fixed text-left">
                                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                    <tr>{bulkMode && <th className="w-[4%] px-4 py-3"><SelectionCheckbox checked={allRowsSelected} indeterminate={someRowsSelected} onChange={toggleAllRows} label="Pilih semua SKU pada halaman ini" /></th>}<th className={`${bulkMode ? "w-[21%]" : "w-[25%]"} px-5 py-3`}>Product</th><th className="w-[15%] px-4 py-3">SKU</th><th className="w-[20%] px-4 py-3 text-right">Stock</th><th className="w-[12%] px-4 py-3 text-right">HPP</th><th className="w-[11%] px-4 py-3">Sync Status</th><th className="w-[13%] px-4 py-3">SKU Detection</th><th className="w-[4%] px-3 py-3" /></tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                    {rows.map((row, index) => {
                                        const clusterKey = row.product_cluster_key || "tanpa-cluster";
                                        const previousCluster = index > 0 ? (rows[index - 1].product_cluster_key || "tanpa-cluster") : null;

                                        return <React.Fragment key={row.id}>
                                        {clusterKey !== previousCluster && <tr className="border-y border-slate-200 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-900/60"><td colSpan={bulkMode ? 8 : 7} className="px-5 py-2"><div className="flex items-center gap-2"><span className="material-symbols-rounded text-base text-[#304674] dark:text-blue-400">folder_copy</span><span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">{row.product_cluster_label || "TANPA CLUSTER"}</span><span className="text-[10px] font-medium text-slate-400">{pageClusterCounts[clusterKey]} SKU</span></div></td></tr>}
                                        <tr className={`group transition-colors ${bulkMode && selectedIds.has(row.id) ? "bg-blue-50/60 dark:bg-blue-500/5" : "hover:bg-slate-50/80 dark:hover:bg-slate-700/30"}`}>
                                            {bulkMode && <td className="px-4 py-3"><SelectionCheckbox checked={selectedIds.has(row.id)} onChange={() => toggleRow(row.id)} label={`Pilih SKU ${row.sku}`} /></td>}
                                            <td className="px-5 py-3"><button type="button" onClick={() => handleProductClick(row)} className="flex w-full min-w-0 items-center gap-3 text-left"><ProductImage row={row} /><div className="min-w-0"><div className="flex min-w-0 items-center gap-2"><p className="truncate text-sm font-bold text-slate-900 transition-colors group-hover:text-[#304674] dark:text-white">{row.name}</p>{row.is_bundle && <BundleBadge />}</div><p className="mt-0.5 truncate text-xs text-slate-500">{row.supplier_name || "Supplier belum ditentukan"}</p></div></button>{row.is_bundle && <BundleToggle row={row} expanded={expandedBundles.has(row.id)} onToggle={() => toggleBundle(row.id)} />}</td>
                                            <td className="px-4 py-3"><span className="block truncate font-mono text-[13px] font-bold text-slate-800 dark:text-slate-100">{String(row.sku || "").toUpperCase()}</span><div className="mt-1.5 flex flex-wrap gap-1">{row.variant_cluster_labels?.map((label) => <span key={label} className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-300">{label}</span>)}</div></td>
                                            <td className="px-4 py-3 text-right"><AvailableStockLink row={row} /></td>
                                            <td className="px-4 py-3 text-right">{canViewHpp ? (actionPermissions.hpp ? <button type="button" disabled={row.is_bundle} onClick={() => openValueModal(row, "hpp")} title={row.is_bundle ? "Dihitung dari komponen bundle" : "Edit HPP"} className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-semibold tabular-nums text-slate-800 transition-colors hover:bg-slate-100 hover:text-[#304674] disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 dark:disabled:hover:text-slate-100"><span>{formatRp(row.hpp)}</span><span className="material-symbols-rounded text-[15px] text-slate-400">{row.is_bundle ? "calculate" : "edit"}</span></button> : <span className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">{formatRp(row.hpp)}</span>) : <span className="text-xs font-semibold text-slate-400">Akses dibatasi</span>}</td>
                                            <td className="px-4 py-3"><SyncStatus row={row} /></td>
                                            <td className="px-4 py-3"><MatchStatus row={row} /></td>
                                            <td className="px-3 py-3"><div className={busyId === row.id ? "pointer-events-none opacity-50" : ""}><ActionMenu row={row} onEdit={(item) => setModal({ open: true, row: item, preset: null })} onCopy={copyAsNew} onEditStock={(item) => { window.location.hash = `/stock-management?product=${item.master_product_id}&variant=${item.id}`; }} onEditHpp={(item) => openValueModal(item, "hpp")} onSupplier={openSupplierModal} onDelete={remove} onPush={push} permissions={actionPermissions} /></div></td>
                                        </tr>
                                        {row.is_bundle && expandedBundles.has(row.id) && <tr><td colSpan={bulkMode ? 8 : 7} className="px-5 pb-4 pt-0"><BundleContents row={row} /></td></tr>}
                                        </React.Fragment>;
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <div className="space-y-3 bg-slate-100/80 p-3 md:hidden dark:bg-slate-900/50">
                            {rows.map((row, index) => (
                                <React.Fragment key={row.id}>
                                {(index === 0 || row.product_cluster_key !== rows[index - 1].product_cluster_key) && <div className="flex items-center gap-2 border-b border-slate-300 px-1 pb-2 pt-1 dark:border-slate-700"><span className="material-symbols-rounded text-lg text-[#304674] dark:text-blue-400">folder_copy</span><span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">{row.product_cluster_label || "TANPA CLUSTER"}</span></div>}
                                <article
                                    className={`relative rounded-lg border bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.10)] dark:bg-slate-800 ${bulkMode && selectedIds.has(row.id) ? "border-[#304674] ring-1 ring-[#304674]/20 dark:border-blue-500" : "border-slate-300 dark:border-slate-700"} ${busyId === row.id ? "pointer-events-none opacity-60" : ""}`}
                                >
                                    <div className="flex items-start gap-4">
                                        {bulkMode && <div className="pt-1"><SelectionCheckbox checked={selectedIds.has(row.id)} onChange={() => toggleRow(row.id)} label={`Pilih SKU ${row.sku}`} /></div>}
                                        <button type="button" onClick={() => handleProductClick(row)} className="shrink-0">
                                            <ProductImage row={row} size="lg" />
                                        </button>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-start gap-2"><button type="button" onClick={() => handleProductClick(row)} className="line-clamp-2 min-w-0 text-left text-sm font-bold leading-tight text-slate-900 dark:text-white">{row.name}</button>{row.is_bundle && <BundleBadge compact />}</div>
                                             <p className="mt-1 truncate font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                                                 {String(row.sku || "").toUpperCase()}
                                             </p>
                                            <div className="mt-1.5 flex flex-wrap gap-1">{row.variant_cluster_labels?.map((label) => <span key={label} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-700 dark:text-slate-300">{label}</span>)}</div>
                                            <p className="mt-1 truncate text-xs text-slate-400">{row.supplier_name || "Supplier belum ditentukan"}</p>
                                        </div>
                                        <ActionMenu row={row} onEdit={(item) => setModal({ open: true, row: item, preset: null })} onCopy={copyAsNew} onEditStock={(item) => { window.location.hash = `/stock-management?product=${item.master_product_id}&variant=${item.id}`; }} onEditHpp={(item) => openValueModal(item, "hpp")} onSupplier={openSupplierModal} onDelete={remove} onPush={push} permissions={actionPermissions} />
                                    </div>

                                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-dashed border-slate-200 pt-3 dark:border-slate-700">
                                        <div className="min-w-0">
                                            <p className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">Available</p>
                                            <AvailableStockLink row={row} align="left" compact />
                                        </div>
                                        <div className="min-w-0 text-right">
                                            <p className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">HPP</p>
                                            {canViewHpp ? <button type="button" disabled={row.is_bundle || !actionPermissions.hpp} onClick={() => openValueModal(row, "hpp")} className="mt-1 inline-flex max-w-full items-center gap-1 text-sm font-bold text-slate-900 disabled:cursor-default dark:text-white">
                                                <span className="truncate">{formatRp(row.hpp)}</span>
                                                {(row.is_bundle || actionPermissions.hpp) && <span className="material-symbols-rounded shrink-0 text-[15px] text-slate-400">{row.is_bundle ? "calculate" : "edit"}</span>}
                                            </button> : <p className="mt-1 text-xs font-semibold text-slate-400">Akses dibatasi</p>}
                                        </div>
                                    </div>

                                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-700/70">
                                        <SyncStatus row={row} />
                                        <MatchStatus row={row} />
                                    </div>
                                    {row.is_bundle && <>
                                        <BundleToggle row={row} expanded={expandedBundles.has(row.id)} onToggle={() => toggleBundle(row.id)} mobile />
                                        {expandedBundles.has(row.id) && <div className="mt-3"><BundleContents row={row} mobile /></div>}
                                    </>}
                                </article>
                                </React.Fragment>
                            ))}
                        </div>

                        <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700">
                            <div className="flex flex-wrap items-center gap-3"><span className="text-sm text-slate-500">Tampilkan maksimal:</span><PageSizeDropdown value={pageSize} onChange={(value) => { setPage(1); setPageSize(value); }} /><p className="text-sm text-slate-500">{meta.from || 0}-{meta.to || 0} dari {meta.total || 0}</p></div>
                            <div className="flex items-center justify-end gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 disabled:opacity-30 dark:border-slate-600"><span className="material-symbols-rounded">chevron_left</span></button><span className="min-w-14 text-center text-sm font-semibold">{meta.current_page || 1} / {meta.last_page || 1}</span><button type="button" disabled={page >= (meta.last_page || 1)} onClick={() => setPage((current) => current + 1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 disabled:opacity-30 dark:border-slate-600"><span className="material-symbols-rounded">chevron_right</span></button></div>
                        </div>
                    </>
                )}
            </div>

            <AnimatePresence>{modal.open && <MasterSkuModal row={modal.row} preset={modal.preset} suppliers={filterOptions.suppliers} onManageSuppliers={onManageSuppliers} onClose={() => setModal({ open: false, row: null, preset: null })} onSaved={refresh} />}</AnimatePresence>
            <AnimatePresence>{valueModal.open && <MasterValueModal row={valueModal.row} field={valueModal.field} onClose={() => setValueModal({ open: false, row: null, field: null })} onSaved={refresh} />}</AnimatePresence>
            <AnimatePresence>{bulkValueField && <BulkValueModal count={selectedRows.length} field={bulkValueField} onClose={() => setBulkValueField(null)} onSaved={bulkUpdate} />}</AnimatePresence>
            <SupplierAssignmentModal
                isOpen={supplierModal.open}
                title={supplierModal.rows.length > 1 ? "Atur supplier massal" : "Atur supplier master produk"}
                itemCount={supplierModal.rows.length}
                currentSupplierId={supplierModal.rows.length > 0 && supplierModal.rows.every((row) => String(row.supplier_id || "") === String(supplierModal.rows[0].supplier_id || "")) ? supplierModal.rows[0].supplier_id || "" : ""}
                suppliers={filterOptions.suppliers}
                onManageSuppliers={onManageSuppliers}
                onClose={() => setSupplierModal({ open: false, rows: [] })}
                onSave={updateSuppliers}
            />
            <AnimatePresence>{clusterValueAction && <BulkValueModal count={clusterValueAction.count} field={clusterValueAction.field} onClose={() => setClusterValueAction(null)} onSaved={bulkClusterValueUpdate} />}</AnimatePresence>
            <AnimatePresence>{clusterDataAction && <BulkDataModal count={clusterDataAction.count} onClose={() => setClusterDataAction(null)} onSaved={bulkClusterDataUpdate} />}</AnimatePresence>
            <AnimatePresence>{bulkModalOpen && <BulkMasterSkuModal detected={detected} onClose={() => setBulkModalOpen(false)} onSaved={finishBulkCreate} />}</AnimatePresence>
        </div>
    );
}
