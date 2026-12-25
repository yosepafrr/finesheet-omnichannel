import { useAccess } from "../contexts/AccessContext";
import axios from "axios";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Boxes, Package, RefreshCw } from "lucide-react";
import AppLayout from "../../views/components/layouts/AppLayout";

const panel = "rounded-2xl border border-[#dce0e9] bg-white dark:border-[#434b5f] dark:bg-slate-800";
const muted = "text-xs text-slate-600 dark:text-slate-400";
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]";
const number = new Intl.NumberFormat("id-ID");

function formatRp(value) {
    return value == null ? "—" : `Rp ${number.format(Number(value))}`;
}

function SkuIdentity({ variant }) {
    return (
        <div className="min-w-0">
            <p className="break-words font-mono text-sm font-semibold text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100">{variant.sku}</p>
            <p className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 ${muted}`}>
                {variant.variant_name || "Varian utama"}
                {variant.is_bundle && (
                    <span className="inline-flex items-center gap-1 font-medium text-[#476796] dark:text-[#b9d3e8]">
                        <Package size={13} aria-hidden="true" /> Bundle · {variant.components.length} komponen
                    </span>
                )}
            </p>
        </div>
    );
}

function InventoryPosition({ variant }) {
    const available = variant.available_stock ?? variant.stock ?? 0;

    return (
        <div>
            <div className="flex flex-wrap items-baseline gap-x-2">
                <strong className="text-base tabular-nums text-[#304674] dark:text-[#dbeaf8]">{number.format(available)}</strong>
                <span className={muted}>tersedia</span>
            </div>
            <div className={`mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 tabular-nums ${muted}`}>
                <span>{number.format(variant.on_hand ?? available)} fisik</span>
                <span title="Dialokasikan ke pesanan">{number.format(variant.on_order ?? 0)} dipesan</span>
                <span title="Dicadangkan manual">{number.format(variant.reserved_stock ?? 0)} cadangan</span>
            </div>
        </div>
    );
}

const storeStatuses = {
    synced: ["Tersinkron", "text-emerald-700 dark:text-emerald-300"],
    pending: ["Mengirim", "text-[#476796] dark:text-[#b9d3e8]"],
    failed: ["Gagal", "text-rose-700 dark:text-rose-300"],
};

function LinkedStores({ stores }) {
    if (!stores.length) return <p className={muted}>Belum ada SKU marketplace yang cocok</p>;

    return (
        <ul className="divide-y divide-[#dce0e9] dark:divide-[#434b5f]">
            {stores.map((store) => {
                const [label, tone] = storeStatuses[store.status] || ["Belum dikirim", "text-slate-600 dark:text-slate-400"];
                return (
                    <li key={store.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 py-2 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                            <p className="break-words text-xs font-semibold text-slate-800 dark:text-slate-100">{store.name || "Toko"}</p>
                            <p className={muted}>{store.platform} · {number.format(store.listings_count)} listing</p>
                        </div>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${tone}`} title={store.status === "failed" ? store.error || undefined : undefined}>
                            <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{label}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}

function SyncButton({ variant, syncingId, onSync }) {
    const syncing = syncingId === variant.id;
    return (
        <button
            type="button"
            disabled={syncing || variant.stores_count === 0}
            onClick={() => onSync(variant)}
            title="Sinkronkan stok tersedia"
            aria-label={`Sinkronkan stok ${variant.sku}`}
            className={`grid size-9 shrink-0 place-items-center rounded-lg border border-[#d5e0eb] bg-[#eff4f8] text-[#304674] transition-colors hover:bg-[#e1eaf3] disabled:opacity-40 dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54] ${focus}`}
        >
            <RefreshCw size={16} aria-hidden="true" className={syncing ? "motion-safe:animate-spin" : ""} />
        </button>
    );
}

function BackToProducts() {
    return (
        <a href="/products" className={`inline-flex items-center gap-2 rounded-md py-1 text-sm font-semibold text-[#476796] hover:text-[#304674] dark:text-[#b9d3e8] dark:hover:text-[#dbeaf8] ${focus}`}>
            <ArrowLeft size={16} aria-hidden="true" /> Produk Master
        </a>
    );
}

function ClusterLabels({ variant }) {
    return (
        <div className="break-words text-xs text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
            <p className="font-semibold">{variant.product_cluster_label || "—"}</p>
            {variant.variant_cluster_labels?.length > 0 && <p className="mt-0.5">{variant.variant_cluster_labels.join(" · ")}</p>}
        </div>
    );
}

export default function MasterProductDetail({ routeParams }) {
    const canViewHpp = useAccess().can("products.hpp.view");
    const { id } = routeParams;
    const [product, setProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [syncingId, setSyncingId] = useState(null);

    const fetchProduct = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const response = await axios.get(`/api/master-products/${id}`);
            setProduct(response.data);
            setError("");
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Produk master tidak dapat dimuat.");
        } finally {
            if (!silent) setLoading(false);
        }
    }, [id]);

    useEffect(() => { fetchProduct(); }, [fetchProduct]);
    useEffect(() => {
        const interval = window.setInterval(() => fetchProduct(true), 10000);
        return () => window.clearInterval(interval);
    }, [fetchProduct]);

    const syncStock = async (variant) => {
        setSyncingId(variant.id);
        try {
            await axios.post(`/api/master-products/${id}/variants/${variant.id}/push`);
            await fetchProduct(true);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Sinkronisasi stok gagal dijadwalkan.");
        } finally {
            setSyncingId(null);
        }
    };

    return (
        <AppLayout>
            <div className="mx-auto min-w-0 max-w-7xl space-y-4 sm:space-y-5">
                <BackToProducts />

                {loading ? (
                    <div role="status" className={`${panel} space-y-3 p-5 text-sm text-slate-600 dark:text-slate-400`}>
                        <div aria-hidden="true" className="h-7 w-40 rounded-md bg-[#eff4f8] motion-safe:animate-pulse dark:bg-[#263649]" />
                        Memuat produk master…
                    </div>
                ) : !product ? (
                    <div className={`${panel} px-5 py-12 text-center`}>
                        <h1 className="text-lg font-bold text-[#304674] dark:text-[#dbeaf8]">Produk master tidak ditemukan</h1>
                        {error && <p className={`mt-2 ${muted}`}>{error}</p>}
                    </div>
                ) : (
                    <>
                        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200">{error}</p>}
                        <header className={`${panel} flex items-start gap-3.5 p-4 sm:items-center sm:gap-5 sm:p-6`}>
                            {product.image ? (
                                <img src={product.image} alt="" className="size-16 shrink-0 rounded-xl border border-[#dce0e9] object-cover sm:size-24 dark:border-[#434b5f]" />
                            ) : (
                                <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-[#eff4f8] text-[#476796] sm:size-24 dark:bg-[#263649] dark:text-[#b9d3e8]">
                                    <Boxes size={25} aria-hidden="true" />
                                </span>
                            )}
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <h1 className="break-words text-xl font-bold text-[#304674] [overflow-wrap:anywhere] sm:text-2xl dark:text-[#dbeaf8]">{product.name}</h1>
                                    {product.status && (
                                        <span className={`rounded-sm px-1.5 py-0.5 text-xs font-medium ${product.status === "active" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-[#f3f4f8] capitalize text-slate-600 dark:bg-[#343d50] dark:text-slate-200"}`}>
                                            {product.status === "active" ? "Aktif" : product.status === "inactive" ? "Nonaktif" : product.status}
                                        </span>
                                    )}
                                </div>
                                {(product.brand || product.category) && <p className={`mt-1 break-words ${muted}`}>{[product.brand, product.category].filter(Boolean).join(" · ")}</p>}
                                {product.description && <p className="mt-3 max-w-3xl break-words text-sm leading-relaxed text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">{product.description}</p>}
                            </div>
                        </header>

                        <section aria-labelledby="master-sku-title" className={panel}>
                            <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3.5 sm:px-5">
                                <h2 id="master-sku-title" className="text-sm font-bold text-[#304674] dark:text-[#dbeaf8]">SKU dan sinkronisasi</h2>
                                <span className={`tabular-nums ${muted}`}>{number.format(product.variants.length)} SKU master</span>
                            </header>

                            {!product.variants.length ? (
                                <p className={`border-t border-[#dce0e9] px-4 py-5 dark:border-[#434b5f] ${muted}`}>Belum ada SKU untuk produk ini.</p>
                            ) : (
                                <>
                                    <div className="hidden overflow-x-auto overscroll-x-contain lg:block" role="region" aria-label="Tabel SKU master" tabIndex={0}>
                                        <table className="w-full min-w-[960px] text-left text-sm">
                                            <thead className="border-y border-[#dce0e9] bg-[#eff4f8] text-xs text-[#38465f] dark:border-[#434b5f] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                                <tr>
                                                    {["SKU", "Cluster", "Supplier", "Stok", ...(canViewHpp ? ["HPP"] : []), "Barcode", "Toko terhubung"].map((heading) => (
                                                        <th key={heading} scope="col" className={`px-4 py-2.5 font-semibold ${heading === "HPP" ? "text-right" : ""}`}>{heading}</th>
                                                    ))}
                                                    <th scope="col" className="px-4 py-2.5"><span className="sr-only">Aksi</span></th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[#dce0e9] dark:divide-[#434b5f]">
                                                {product.variants.map((variant) => (
                                                    <tr key={variant.id} className="hover:bg-[#f5f7fa] dark:hover:bg-[#2b3243]">
                                                        <td className="min-w-36 px-4 py-3 align-top"><SkuIdentity variant={variant} /></td>
                                                        <td className="px-4 py-3 align-top"><ClusterLabels variant={variant} /></td>
                                                        <td className="px-4 py-3 align-top text-xs text-slate-700 dark:text-slate-200">{variant.supplier_name || "Belum ditentukan"}</td>
                                                        <td className="min-w-36 px-4 py-3 align-top"><InventoryPosition variant={variant} /></td>
                                                        {canViewHpp && <td className="px-4 py-3 text-right align-top text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatRp(variant.hpp)}</td>}
                                                        <td className="break-all px-4 py-3 align-top font-mono text-xs text-slate-600 dark:text-slate-300">{variant.barcode || "—"}</td>
                                                        <td className="min-w-40 px-4 py-3 align-top"><LinkedStores stores={variant.stores} /></td>
                                                        <td className="px-4 py-3 align-top"><SyncButton variant={variant} syncingId={syncingId} onSync={syncStock} /></td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="divide-y divide-[#dce0e9] border-t border-[#dce0e9] lg:hidden dark:divide-[#434b5f] dark:border-[#434b5f]">
                                        {product.variants.map((variant) => (
                                            <article key={variant.id} className="space-y-3.5 p-4">
                                                <div className="flex items-start justify-between gap-3">
                                                    <SkuIdentity variant={variant} />
                                                    <SyncButton variant={variant} syncingId={syncingId} onSync={syncStock} />
                                                </div>
                                                <dl className="grid grid-cols-2 gap-3 text-xs">
                                                    <div className="col-span-2 rounded-lg bg-[#eff4f8] px-3 py-2 dark:bg-[#263649]">
                                                        <dt className="sr-only">Stok</dt><dd><InventoryPosition variant={variant} /></dd>
                                                    </div>
                                                    <div><dt className={muted}>Cluster</dt><dd className="mt-0.5"><ClusterLabels variant={variant} /></dd></div>
                                                    <div><dt className={muted}>Supplier</dt><dd className="mt-0.5 break-words font-medium">{variant.supplier_name || "Belum ditentukan"}</dd></div>
                                                    <div><dt className={muted}>HPP</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatRp(variant.hpp)}</dd></div>
                                                    <div><dt className={muted}>Barcode</dt><dd className="mt-0.5 break-all font-mono">{variant.barcode || "—"}</dd></div>
                                                </dl>
                                                <div className="border-t border-[#dce0e9] pt-2.5 dark:border-[#434b5f]">
                                                    <h3 className="mb-2 text-xs font-semibold text-[#304674] dark:text-[#dbeaf8]">Toko terhubung</h3>
                                                    <LinkedStores stores={variant.stores} />
                                                </div>
                                            </article>
                                        ))}
                                    </div>
                                </>
                            )}
                        </section>
                    </>
                )}
            </div>
        </AppLayout>
    );
}
