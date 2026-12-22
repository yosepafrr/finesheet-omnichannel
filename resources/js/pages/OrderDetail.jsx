import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { ArrowLeft, WalletCards } from "lucide-react";
import DashboardMetricCard from "@/components/ui/DashboardMetricCard";
import AppLayout from "../../views/components/layouts/AppLayout";
import { useAccess } from "@/contexts/AccessContext";
import { navigate } from "@/navigation";

const detailPanel = "min-w-0 rounded-2xl border border-[#dce0e9] bg-white dark:border-[#434b5f] dark:bg-slate-800";
const detailHeading = "flex items-center gap-2 text-sm font-bold text-[#304674] dark:text-[#dbeaf8]";
const detailFocus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]";

function formatRp(n) {
    return "Rp " + Number(n || 0).toLocaleString("id-ID");
}

function formatDateTime(value) {
    if (!value) return "Waktu tidak tersedia";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(date);
}

function formatPercentage(value) {
    return Number(value || 0).toLocaleString("id-ID", {
        maximumFractionDigits: 2,
    }) + "%";
}

function logisticsStatusLabel(status) {
    if (status === "DELIVERY_FAILED") return "PENGANTARAN GAGAL";
    if (status === "DELIVERED") return "TERKIRIM";
    if (status === "IN_TRANSIT") return "DALAM PENGIRIMAN";

    return status || "BELUM DIKETAHUI";
}

const STATUS_CONFIG_SHOPEE = {
    UNPAID: { label: "Belum Bayar" },
    READY_TO_SHIP: { label: "Perlu Dikirim" },
    PROCESSED: { label: "Telah Diproses" },
    SHIPPED: { label: "Dikirim" },
    TO_CONFIRM_RECEIVE: { label: "Menunggu Konfirmasi Pembeli" },
    COMPLETED: { label: "Selesai" },
    CANCELLED: { label: "Batal" },
    IN_CANCEL: { label: "Pengajuan Batal" },
    TO_RETURN: { label: "Pengembalian", isReturn: true },
};

const STATUS_CONFIG_TIKTOK = {
    UNPAID: { label: "Belum Bayar" },
    ON_HOLD: { label: "Ditahan" },
    AWAITING_SHIPMENT: { label: "Menunggu pengiriman" },
    AWAITING_COLLECTION: { label: "Menunggu pengambilan" },
    IN_TRANSIT: { label: "Sedang Transit" },
    DELIVERED: { label: "Terkirim" },
    COMPLETED: { label: "Selesai" },
    CANCEL: { label: "Batal" },
    CANCELLED: { label: "Batal" },
};

function StatusBadge({ status, platform }) {
    let label = status || "Unknown";
    let isReturn = false;

    if (platform === "Tiktokshop" && STATUS_CONFIG_TIKTOK[status]) {
        label = STATUS_CONFIG_TIKTOK[status].label;
    } else if (platform === "Shopee" && STATUS_CONFIG_SHOPEE[status]) {
        label = STATUS_CONFIG_SHOPEE[status].label;
        isReturn = STATUS_CONFIG_SHOPEE[status].isReturn || false;
    } else if (STATUS_CONFIG_TIKTOK[status]) {
        label = STATUS_CONFIG_TIKTOK[status].label;
    } else if (STATUS_CONFIG_SHOPEE[status]) {
        label = STATUS_CONFIG_SHOPEE[status].label;
        isReturn = STATUS_CONFIG_SHOPEE[status].isReturn || false;
    }

    const tone = isReturn || ["TO_RETURN", "CANCEL", "CANCELLED"].includes(status)
        ? "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300"
        : ["DELIVERED", "COMPLETED"].includes(status)
            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
            : "bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]";

    return <span className={`rounded-sm px-1.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>;
}

const RETURN_LABELS = {
    ORDER_REQUEST_CANCEL: "Pembatalan Diajukan",
    PENDING: "Pengajuan Return/Refund",
    WAITING_FOR_BUYER: "Menunggu Pembeli Mengirim Barang",
    SHIPPED_BACK: "Barang Sedang Dikembalikan",
    PROCESSING_REFUND: "Proses Refund",
    REFUND_COMPLETED: "Return/Refund Selesai",
    REJECTED: "Return/Refund Ditolak",
    CANCELLED: "Return/Refund Dibatalkan",
    DISPUTED: "Return Disengketakan",
    APPROVED: "Return/Refund Disetujui",
    ITEM_RETURNED: "Barang Dikembalikan",
    COMPLETED: "Return/Refund Selesai",
    UNSUPPORTED: "Return/Refund Selesai",
};

function ReturnStatusBadge({ status, platformStatus }) {
    const label = RETURN_LABELS[status] || RETURN_LABELS[platformStatus] || platformStatus || status || "Pengembalian";
    return (
        <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
            {label}
        </span>
    );
}

export default function OrderDetail({ routeParams }) {
    const access = useAccess();
    const canViewFinance = access.can("orders.finance.view");
    const { id } = routeParams;
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isLogisticsExpanded, setIsLogisticsExpanded] = useState(false);

    const fetchOrderDetail = useCallback((silent = false) => {
        if (!silent) setLoading(true);
        axios
            .get(`/api/orders/${id}`)
            .then((res) => {
                setOrder(res.data.order);
            })
            .catch((err) => {
                console.error(err);
            })
            .finally(() => {
                if (!silent) setLoading(false);
            });
    }, [id]);

    useEffect(() => {
        fetchOrderDetail();
    }, [fetchOrderDetail]);

    useEffect(() => {
        setIsLogisticsExpanded(false);
    }, [id]);

    // Real-time listener for order and return updates
    useEffect(() => {
        const handleOrderUpdate = (e) => {
            const updatedId = e.detail?.id;
            const updatedSn = e.detail?.order_sn;
            if (updatedId == id || (order && order.order_sn == updatedSn)) {
                console.log("OrderDetail: Order updated in real-time, refetching silently...", e.detail);
                fetchOrderDetail(true);
            }
        };

        window.addEventListener('order-updated', handleOrderUpdate);
        window.addEventListener('order-created', handleOrderUpdate);
        return () => {
            window.removeEventListener('order-updated', handleOrderUpdate);
            window.removeEventListener('order-created', handleOrderUpdate);
        };
    }, [id, order, fetchOrderDetail]);

    if (loading) {
        return (
            <AppLayout>
                <div className="w-full space-y-4 sm:space-y-5 animate-pulse">
                    {/* Header Skeleton */}
                    <div className={detailPanel + " p-4 sm:p-5"}>
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-3">
                                <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-24"></div>
                                <div className="h-6 bg-slate-200 dark:bg-slate-700 rounded w-48"></div>
                                <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-32"></div>
                            </div>
                            <div className="space-y-3 flex flex-col items-end">
                                <div className="h-8 bg-slate-200 dark:bg-slate-700 rounded-full w-24"></div>
                                <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-20"></div>
                            </div>
                        </div>
                    </div>

                    {/* Products Skeleton */}
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 overflow-hidden p-6 space-y-4">
                        <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-32 mb-4"></div>
                        {[1, 2].map((i) => (
                            <div key={i} className="flex gap-4">
                                <div className="w-20 h-20 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                                <div className="flex-1 space-y-2 py-1">
                                    <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-3/4"></div>
                                    <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/4"></div>
                                    <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4 mt-2"></div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Address & Grid Skeleton */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 space-y-4">
                            <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-40"></div>
                            <div className="space-y-2">
                                <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/3"></div>
                                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-2/3"></div>
                                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/2"></div>
                            </div>
                        </div>
                        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-700 space-y-4">
                            <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-32"></div>
                            <div className="space-y-3">
                                <div className="flex justify-between"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-24"></div><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-32"></div></div>
                                <div className="flex justify-between"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-20"></div><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-28"></div></div>
                                <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-700"><div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-24"></div><div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-32"></div></div>
                            </div>
                        </div>
                    </div>
                </div>
            </AppLayout>
        );
    }

    if (!order) {
        return (
            <AppLayout>
                <div className={detailPanel + " px-5 py-12 text-center"}>
                    <h1 className="text-lg font-bold text-[#304674] dark:text-[#dbeaf8]">Pesanan tidak ditemukan</h1>
                    <a href="/orders" className={`mt-3 inline-block rounded-sm text-sm font-semibold text-[#476796] hover:underline dark:text-[#b9d3e8] ${detailFocus}`}>Kembali ke Daftar Pesanan</a>
                </div>
            </AppLayout>
        );
    }

    const returns = order.returns || [];
    const recordedPackages = order.packages || [];
    const isOrderLevelTracking = (pkg) => String(pkg.package_id) === String(order.order_sn);
    const packages = recordedPackages.filter((pkg) => !isOrderLevelTracking(pkg)
        || ["tracking_number", "logistics_status", "normalized_logistics_status", "failed_at"].some((key) => (
            pkg[key] != null && String(pkg[key]).trim() !== "" && String(pkg[key]).trim() !== "-"
        ))
        || pkg.history?.length > 0);
    const packageCount = packages.filter((pkg) => !isOrderLevelTracking(pkg)).length;
    const failedPackages = packages.filter(
        (pkg) => pkg.normalized_logistics_status === "DELIVERY_FAILED"
    );
    const hasReturnStatus = ["TO_RETURN", "RETURNED"].includes(order.order_status);
    const showReturnHistory = returns.length > 0 || failedPackages.length > 0 || hasReturnStatus;
    const logisticsEventCount = packages.reduce((total, pkg) => total + (pkg.history?.length || 0), 0);
    const hasLongLogisticsHistory = packages.some((pkg) => (pkg.history?.length || 0) > 3);
    const financialBreakdown = order.financial_breakdown || {
        gross_amount: order.order_selling_price,
        escrow_amount: order.escrow_amount,
        sale_escrow_amount: order.escrow_amount,
        sale_escrow_source: null,
        sale_escrow_is_estimated: false,
        sale_escrow_sample_size: 0,
        has_financial_correction: false,
        components: [],
        is_affiliate: false,
        affiliate_percentage: null,
        source: null,
        is_estimated: false,
        sync_pending: false,
    };

    return (
        <AppLayout>
            <div className="w-full space-y-4 sm:space-y-5">
                <header className={`${detailPanel} grid items-center gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)]`}>
                    <div className="min-w-0">
                        <button
                            type="button"
                            onClick={() => {
                                if (window.history.length > 1) {
                                    window.history.back();
                                } else {
                                    navigate("/orders");
                                }
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-md py-1 text-xs font-semibold text-[#476796] hover:text-[#304674] dark:text-[#b9d3e8] dark:hover:text-[#dbeaf8] ${detailFocus}`}
                        >
                            <ArrowLeft size={15} aria-hidden="true" /> Daftar Pesanan
                        </button>
                        <h1 className="mt-2 break-words font-mono text-xl font-bold text-[#304674] [overflow-wrap:anywhere] sm:text-2xl dark:text-[#dbeaf8]">{order.order_sn}</h1>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <StatusBadge status={order.order_status} platform={order.platform} />
                            {order.returns?.length > 0 && (
                                <ReturnStatusBadge status={order.returns[0].normalized_status} platformStatus={order.returns[0].platform_status} />
                            )}
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{order.platform === "Tiktokshop" ? "TikTok Shop" : order.platform}</span>
                            {financialBreakdown.is_affiliate && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#604d37] dark:text-[#f2e6d3]">
                                    <span className="material-symbols-rounded text-sm" aria-hidden="true">campaign</span>
                                    Pesanan Affiliate
                                    {financialBreakdown.affiliate_percentage !== null && <span>{formatPercentage(financialBreakdown.affiliate_percentage)}</span>}
                                </span>
                            )}
                        </div>
                        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                            <div className="min-w-0"><dt className="inline font-semibold">Toko </dt><dd className="inline break-words [overflow-wrap:anywhere]">{order.store_name || "—"}</dd></div>
                            <div><dt className="inline font-semibold">Dibuat </dt><dd className="inline">{formatDateTime(order.order_time || order.created_at)}</dd></div>
                            <div><dt className="inline font-semibold">Diperbarui </dt><dd className="inline">{formatDateTime(order.updated_at)}</dd></div>
                        </dl>
                    </div>
                    <DashboardMetricCard label="Total Pembayaran" value={formatRp(order.order_selling_price)} icon={WalletCards} tone="navy" compact />
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-3 items-start gap-4 sm:gap-5">
                    {/* LEFT COLUMN: Main Information */}
                    <div className="lg:col-span-2 min-w-0 space-y-4 sm:space-y-5">
                        
                        {/* 2. Products / Order Items */}
                        <div className={detailPanel + " p-4 sm:p-5"}>
                            <h2 className={`mb-3 ${detailHeading}`}>
                                <span className="material-symbols-rounded text-lg" aria-hidden="true">inventory_2</span>
                                Produk Pesanan
                            </h2>
                            <ul className="divide-y divide-[#dce0e9] border-t border-[#dce0e9] dark:divide-[#434b5f] dark:border-[#434b5f]">
                                {order.products.map((product, idx) => (
                                    <li key={idx} className="flex items-start gap-3 py-3 sm:gap-4">
                                        {product.variant_image || product.image ? (
                                            <img src={product.variant_image || product.image} className="size-12 shrink-0 rounded-lg border border-[#dce0e9] object-cover sm:size-16 dark:border-[#434b5f]" alt="" />
                                        ) : (
                                            <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-[#eff4f8] text-[#476796] sm:size-16 dark:bg-[#263649] dark:text-[#b9d3e8]">
                                                <span className="material-symbols-rounded" aria-hidden="true">image</span>
                                            </div>
                                        )}
                                        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                                            <div className="min-w-0">
                                                <h3 className="break-words text-sm font-semibold text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100">{product.product_name}</h3>
                                                <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                                                    {product.model_name && <span className="break-words [overflow-wrap:anywhere]">Varian {product.model_name}</span>}
                                                    {product.sku && <span className="break-words [overflow-wrap:anywhere]">SKU <span className="font-mono">{product.sku}</span></span>}
                                                </div>
                                                <p className="mt-1.5 text-xs tabular-nums text-slate-600 dark:text-slate-300">{formatRp(product.price)} × {Number(product.quantity_purchased).toLocaleString("id-ID")}</p>
                                            </div>
                                            <div className="min-w-0 sm:text-right">
                                                <p className="text-[11px] text-slate-600 dark:text-slate-400">Subtotal</p>
                                                <p className="break-words text-sm font-bold tabular-nums text-[#304674] dark:text-[#dbeaf8]">{formatRp(product.subtotal)}</p>
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {/* Financial Summary */}
                        {canViewFinance && (
                        <div className={detailPanel + " p-4 sm:p-5"}>
                            <div className="mb-3 flex items-center justify-between gap-2 border-b border-gray-100 pb-2 dark:border-slate-700">
                                <h2 className={detailHeading}>
                                    <span className="material-symbols-rounded text-lg text-gray-400">receipt_long</span>
                                    Rincian Keuangan
                                </h2>
                                {financialBreakdown.is_affiliate && (
                                    <span className="inline-flex items-center gap-1 rounded-sm bg-[#f8f4ec] px-2 py-1 text-[11px] font-bold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                        Affiliate {formatPercentage(financialBreakdown.affiliate_percentage)}
                                    </span>
                                )}
                            </div>

                            <div className="text-sm">
                                {financialBreakdown.sync_pending && (
                                    <div className="mb-2 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-blue-700 dark:border-blue-900/40 dark:bg-blue-900/20 dark:text-blue-300">
                                        <span className="material-symbols-rounded animate-spin text-base">progress_activity</span>
                                        <span>Rincian potongan sedang diminta dari platform dan akan diperbarui otomatis.</span>
                                    </div>
                                )}
                                {!financialBreakdown.sync_pending && financialBreakdown.is_estimated && (
                                    <div className="mb-2 rounded-lg border border-amber-100 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:border-amber-900/40 dark:bg-amber-900/20 dark:text-amber-300">
                                        Rincian dan escrow berikut masih estimasi dari API TikTok dan dapat berubah hingga transaksi settled. Biaya yang belum dirinci ditampilkan terpisah.
                                    </div>
                                )}
                                {financialBreakdown.has_financial_correction && financialBreakdown.sale_escrow_is_estimated && (
                                    <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-300">
                                        Escrow penjualan lama sudah direkonstruksi
                                        {financialBreakdown.sale_escrow_sample_size > 0
                                            ? ` dari ${financialBreakdown.sale_escrow_sample_size} pesanan pembanding terdekat`
                                            : " dari data finansial yang masih tersedia"}.
                                        Nilai ini ditandai sebagai estimasi karena platform hanya mengembalikan saldo akhir setelah koreksi.
                                    </div>
                                )}
                                {!financialBreakdown.has_financial_correction
                                    && Number(financialBreakdown.escrow_amount || 0) === 0
                                    && Number(financialBreakdown.sale_escrow_amount || 0) > 0
                                    && (
                                        <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-300">
                                            Escrow final tidak lagi tersedia dari platform. Nilai yang ditampilkan dipulihkan dari histori finansial
                                            {financialBreakdown.sale_escrow_is_estimated ? " dan ditandai sebagai estimasi" : ""}.
                                        </div>
                                    )}
                                <div className="flex items-start justify-between gap-4 py-2 text-gray-700 dark:text-slate-300">
                                    <span className="font-semibold">{String(order.platform).toLowerCase() === "shopee" ? "Subtotal pesanan" : "Penghasilan kotor"}</span>
                                    <span className="font-semibold tabular-nums">{formatRp(financialBreakdown.gross_amount)}</span>
                                </div>

                                {financialBreakdown.components?.map((component) => (
                                    <div key={component.key} className="flex items-start justify-between gap-3 py-2 text-gray-600 dark:text-slate-400">
                                        <div className="min-w-0">
                                            <span className="break-words">{component.label}</span>
                                            {component.is_affiliate && component.percentage !== null && (
                                                <span className="ml-2 inline-flex rounded-sm bg-[#f8f4ec] px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                                                    {formatPercentage(component.percentage)}
                                                </span>
                                            )}
                                        </div>
                                        <span className={`shrink-0 font-medium tabular-nums ${
                                            component.operator === '-'
                                                ? 'text-rose-600 dark:text-rose-400'
                                                : 'text-emerald-600 dark:text-emerald-400'
                                        }`}>
                                            {component.operator} {formatRp(component.amount)}
                                        </span>
                                    </div>
                                ))}

                                {String(order.platform).toLowerCase() === "shopee" && Math.abs(Number(financialBreakdown.reconciliation_difference || 0)) > 0.5 && (
                                    <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                        Rincian API belum sepenuhnya menjelaskan escrow (selisih {formatRp(Math.abs(financialBreakdown.reconciliation_difference))}). Nilai escrow tetap mengikuti platform.
                                    </div>
                                )}

                                {financialBreakdown.has_financial_correction && Number(financialBreakdown.sale_escrow_amount || 0) > 0 && (
                                    <div className="mt-2 flex items-center justify-between gap-4 border-t border-dashed border-slate-200 py-3 dark:border-slate-600">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="font-semibold text-gray-700 dark:text-slate-200">Escrow penjualan sebelum koreksi</p>
                                                {financialBreakdown.sale_escrow_is_estimated && (
                                                    <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                                                        Estimasi
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-gray-500 dark:text-slate-400">Nilai bersih saat pesanan masih menjadi penjualan</p>
                                        </div>
                                        <span className="shrink-0 font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                                            {formatRp(financialBreakdown.sale_escrow_amount)}
                                        </span>
                                    </div>
                                )}

                                <div className="mt-2 border-t-2 border-gray-200 pt-3 dark:border-slate-600">
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#eff4f8] px-3 py-3 dark:bg-[#263649]">
                                        <div>
                                            <p className="font-bold text-gray-900 dark:text-white">
                                                {order.platform === "Manual" ? "Pendapatan pesanan manual" : financialBreakdown.has_financial_correction ? "Escrow akhir" : "Escrow"}
                                            </p>
                                            <p className="text-[11px] text-gray-500 dark:text-slate-400">
                                                {order.platform === "Manual" ? "Nilai pesanan, bukan saldo escrow marketplace" : financialBreakdown.has_financial_correction
                                                    ? "Saldo setelah pengembalian atau pengantaran gagal"
                                                    : "Penghasilan bersih dari platform"}
                                            </p>
                                        </div>
                                        <span className="text-base font-bold tabular-nums text-[#304674] dark:text-blue-300">
                                            {formatRp(order.platform === "Manual" ? financialBreakdown.revenue_amount : financialBreakdown.display_escrow_amount ?? financialBreakdown.escrow_amount)}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        )}

                        {/* Logistics Information */}
                        {recordedPackages.length > 0 && (
                            <div className={detailPanel + " p-4 sm:p-5"}>
                                <div className="mb-4 flex items-center justify-between gap-3 border-b border-gray-100 pb-3 dark:border-slate-700">
                                    <div className="min-w-0">
                                        <h2 className={detailHeading}>
                                            <span className="material-symbols-rounded text-lg text-gray-400">inventory</span>
                                            Riwayat Logistik & Paket
                                        </h2>
                                        {(packageCount > 0 || logisticsEventCount > 0) && (
                                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                                {[packageCount > 0 ? `${packageCount} paket` : "", logisticsEventCount > 0 ? `${logisticsEventCount} aktivitas` : ""].filter(Boolean).join(" · ")}
                                            </p>
                                        )}
                                    </div>
                                    {hasLongLogisticsHistory && (
                                        <button
                                            type="button"
                                            onClick={() => setIsLogisticsExpanded((current) => !current)}
                                            className={`flex size-9 shrink-0 items-center justify-center rounded-lg border border-[#d5e0eb] text-[#476796] transition-colors hover:bg-[#eff4f8] dark:border-[#344b63] dark:text-[#b9d3e8] dark:hover:bg-[#263649] ${detailFocus}`}
                                            aria-expanded={isLogisticsExpanded}
                                            title={isLogisticsExpanded ? "Ringkas riwayat logistik" : "Tampilkan seluruh riwayat logistik"}
                                        >
                                            <span className="material-symbols-rounded text-xl">
                                                {isLogisticsExpanded ? "unfold_less" : "unfold_more"}
                                            </span>
                                        </button>
                                    )}
                                </div>

                                {logisticsEventCount === 0 && <p className="mb-3 text-xs text-slate-500 last:mb-0 dark:text-slate-400">Riwayat tracking belum tersedia.</p>}
                                {packages.length > 0 && <div className="space-y-3">
                                    {packages.map((pkg, idx) => {
                                        const history = pkg.history || [];
                                        const visibleHistory = isLogisticsExpanded ? history : history.slice(0, 3);
                                        const hiddenCount = Math.max(0, history.length - visibleHistory.length);
                                        const trackingNumber = String(pkg.tracking_number ?? "").trim();

                                        return (
                                            <div key={pkg.package_id || idx} className="rounded-xl border border-slate-100 bg-[#f3f4f8] p-3.5 dark:border-[#434b5f] dark:bg-[#2b3243]">
                                                <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="break-all text-xs font-semibold text-slate-700 dark:text-slate-200">
                                                            {isOrderLevelTracking(pkg) ? "Pelacakan pesanan" : `Paket ${pkg.package_id || idx + 1}`}
                                                        </p>
                                                        {trackingNumber && trackingNumber !== "-" && (
                                                            <p className="mt-1 break-all text-xs text-slate-500 dark:text-slate-400">
                                                                Resi <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{trackingNumber}</span>
                                                            </p>
                                                        )}
                                                    </div>
                                                    {pkg.normalized_logistics_status && <span className={`break-words rounded-sm px-1.5 py-0.5 text-xs font-semibold ${
                                                        pkg.normalized_logistics_status === 'DELIVERY_FAILED'
                                                            ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400'
                                                            : pkg.normalized_logistics_status === 'DELIVERED'
                                                            ? 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                                                            : 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
                                                    }`}>
                                                        {logisticsStatusLabel(pkg.normalized_logistics_status)}
                                                    </span>}
                                                </div>

                                                {visibleHistory.length > 0 ? (
                                                    <>
                                                        <ol className="relative ml-1 mt-4 border-l border-slate-200 dark:border-slate-700">
                                                            {visibleHistory.map((event, eventIdx) => (
                                                                <li key={`${event.timestamp}-${event.action_code}-${eventIdx}`} className="relative ml-5 pb-5 last:pb-0">
                                                                    <span className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-slate-50 dark:ring-slate-900 ${
                                                                        event.is_failed_delivery
                                                                            ? 'bg-red-500'
                                                                            : eventIdx === 0
                                                                            ? 'bg-[#304674] dark:bg-blue-400'
                                                                            : 'bg-slate-300 dark:bg-slate-600'
                                                                    }`}></span>
                                                                    <p className={`text-sm leading-relaxed break-words ${
                                                                        event.is_failed_delivery
                                                                            ? 'font-semibold text-red-700 dark:text-red-300'
                                                                            : 'text-gray-700 dark:text-slate-300'
                                                                    }`}>
                                                                        {event.description}
                                                                    </p>
                                                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-400 dark:text-slate-500">
                                                                        <span>{formatDateTime(event.occurred_at)}</span>
                                                                        {event.action_code && <span className="font-mono">#{event.action_code}</span>}
                                                                    </div>
                                                                </li>
                                                            ))}
                                                        </ol>
                                                        {hiddenCount > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setIsLogisticsExpanded(true)}
                                                                className="mt-4 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs font-semibold text-[#304674] transition-colors hover:border-[#304674]/40 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800"
                                                            >
                                                                Tampilkan {hiddenCount} aktivitas lainnya
                                                                <span className="material-symbols-rounded text-base">expand_more</span>
                                                            </button>
                                                        )}
                                                    </>
                                                ) : pkg.logistics_status && (
                                                    <p className="mt-2 break-words text-xs text-slate-600 dark:text-slate-300">{pkg.logistics_status}</p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>}
                            </div>
                        )}

                    </div>

                    {/* RIGHT COLUMN: Sidebar Info */}
                    <div className="min-w-0 space-y-4 sm:space-y-5">
                        
                        {/* 3. Customer Information */}
                        <div className={detailPanel + " p-4 sm:p-5"}>
                            <h2 className={detailHeading + " mb-3 border-b border-[#dce0e9] pb-2.5 dark:border-[#434b5f]"}>
                                <span className="material-symbols-rounded text-gray-400 text-lg">person</span>
                                Info Pembeli
                            </h2>
                            {order.customer_info ? (
                                <div className="space-y-2 text-sm">
                                    <div>
                                        <p className="text-gray-500 text-xs">Nama</p>
                                        <p className="font-medium text-gray-800 dark:text-slate-200 break-words [overflow-wrap:anywhere]">{order.customer_info.name || '-'}</p>
                                    </div>
                                    <div>
                                        <p className="text-gray-500 text-xs">Telepon</p>
                                        <p className="font-medium text-gray-800 dark:text-slate-200 break-all">{order.customer_info.phone || '-'}</p>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-sm text-gray-400 italic">Data pembeli belum tersedia</p>
                            )}
                        </div>

                        {/* 4. Shipping Information */}
                        <div className={detailPanel + " p-4 sm:p-5"}>
                            <h2 className={detailHeading + " mb-3 border-b border-[#dce0e9] pb-2.5 dark:border-[#434b5f]"}>
                                <span className="material-symbols-rounded text-gray-400 text-lg">local_shipping</span>
                                Info Pengiriman
                            </h2>
                            {order.shipping_info ? (
                                <div className="space-y-3 text-sm">
                                    <div className="flex justify-between items-center flex-wrap gap-2 rounded-lg border border-[#d5e0eb] bg-[#eff4f8] p-2.5 dark:border-[#344b63] dark:bg-[#263649]">
                                        <span className="break-words font-semibold text-[#304674] dark:text-[#dbeaf8]">{order.shipping_info.provider || 'Kurir'}</span>
                                        <span className="font-mono text-xs font-bold text-gray-600 dark:text-slate-400 break-all">{order.shipping_info.tracking_number || '-'}</span>
                                    </div>
                                    <div>
                                        <p className="text-gray-500 text-xs mb-1">Alamat Pengiriman</p>
                                        <p className="text-gray-700 dark:text-slate-300 leading-relaxed bg-gray-50 dark:bg-slate-900/50 p-2.5 rounded-lg border border-gray-100 dark:border-slate-700 break-words break-all [overflow-wrap:anywhere] whitespace-pre-wrap">
                                            {order.shipping_info.address || '-'}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-sm text-gray-400 italic">Data pengiriman belum tersedia</p>
                            )}
                        </div>

                        {/* Cancellation Information */}
                        {['CANCEL', 'CANCELLED', 'IN_CANCEL'].includes(order.order_status) && (
                            <div className={detailPanel + " p-4 sm:p-5"}>
                                <div className="mb-3 border-b border-gray-100 pb-3 dark:border-slate-700">
                                    <h2 className={detailHeading}>
                                        <span className="material-symbols-rounded text-lg text-red-500">cancel</span>
                                        Informasi Pembatalan
                                    </h2>
                                    {order.normalized_cancel_category && (
                                        <span className="mt-2 inline-flex rounded-md bg-gray-100 px-2 py-1 text-[11px] font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-300">
                                            {order.normalized_cancel_category === 'SELLER_LATE_SHIPMENT' && 'Terlambat Dikirim Penjual'}
                                            {order.normalized_cancel_category === 'BUYER_SIDE' && 'Dari Sisi Buyer / Pembayaran'}
                                            {order.normalized_cancel_category === 'UNKNOWN' && 'Pembatalan Lainnya'}
                                        </span>
                                    )}
                                </div>

                                <div className="space-y-3 text-sm">
                                    <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 dark:border-slate-700/50 dark:bg-slate-900/40">
                                        <p className="mb-1 text-xs font-medium text-gray-400 dark:text-slate-500">Alasan Pembatalan</p>
                                        <p className="font-semibold text-gray-800 dark:text-slate-200 break-words">
                                            {order.cancel_reason || order.buyer_cancel_reason || 'Tidak ada rincian alasan'}
                                        </p>
                                    </div>
                                    <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 dark:border-slate-700/50 dark:bg-slate-900/40">
                                        <p className="mb-1 text-xs font-medium text-gray-400 dark:text-slate-500">Inisiator Pembatalan</p>
                                        <p className="font-mono font-semibold text-gray-800 dark:text-slate-200">{order.cancel_source || 'SYSTEM'}</p>
                                    </div>
                                    {order.buyer_cancel_reason && order.cancel_reason && order.buyer_cancel_reason !== order.cancel_reason && (
                                        <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 dark:border-slate-700/50 dark:bg-slate-900/40">
                                            <p className="mb-1 text-xs font-medium text-gray-400 dark:text-slate-500">Catatan Tambahan Pembeli</p>
                                            <p className="text-gray-700 dark:text-slate-300 break-words">{order.buyer_cancel_reason}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Return / Refund and Failed Delivery */}
                        {showReturnHistory && (
                            <div className={detailPanel + " p-4 sm:p-5"}>
                                <h2 className={detailHeading + " mb-3 border-b border-[#dce0e9] pb-2.5 dark:border-[#434b5f]"}>
                                    <span className="material-symbols-rounded text-lg text-rose-500">assignment_return</span>
                                    Return & Pengantaran Gagal
                                </h2>

                                <div className="space-y-4">
                                    {failedPackages.map((pkg, idx) => {
                                        const failureEvent = (pkg.history || []).find((event) => event.is_failed_delivery);

                                        return (
                                            <div key={`failed-${pkg.package_id || idx}`} className="rounded-lg border border-red-100 bg-red-50/50 p-3 dark:border-red-900/30 dark:bg-red-900/10">
                                                <div className="mb-2 flex flex-wrap items-center gap-2">
                                                    <span className="text-xs font-bold text-red-700 dark:text-red-300">Pengantaran Gagal</span>
                                                    <span className="rounded border border-red-100 bg-white px-1.5 py-0.5 text-[10px] text-gray-500 dark:border-red-900/30 dark:bg-slate-800">
                                                        Paket {pkg.package_id || idx + 1}
                                                    </span>
                                                </div>
                                                <p className="text-sm font-medium text-gray-800 dark:text-slate-200 break-words">
                                                    {failureEvent?.description || pkg.logistics_status || "Paket tidak berhasil diantarkan"}
                                                </p>
                                                <div className="mt-2 space-y-1 text-xs text-gray-500 dark:text-slate-400">
                                                    <p>Resi: <span className="font-mono break-all">{pkg.tracking_number || "-"}</span></p>
                                                    <p>{formatDateTime(pkg.failed_at || failureEvent?.occurred_at)}</p>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {returns.map((ret) => (
                                        <div key={ret.id} className="rounded-lg border border-rose-100 bg-rose-50/30 p-3 dark:border-rose-900/30 dark:bg-rose-900/10">
                                            <p className="mb-1 text-[10px] font-mono text-gray-500 break-all">ID: {ret.external_return_id}</p>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <ReturnStatusBadge status={ret.normalized_status} platformStatus={ret.platform_status || ret.return_status} />
                                                {ret.return_type && (
                                                    <span className="rounded border border-indigo-100 bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-600 dark:border-indigo-800 dark:bg-indigo-900/30">{ret.return_type}</span>
                                                )}
                                            </div>
                                            <div className="mt-3 border-t border-rose-100 pt-3 dark:border-rose-900/30">
                                                <p className="text-xs font-semibold uppercase text-gray-500">Alasan</p>
                                                <p className="mt-1 text-sm font-medium text-gray-800 dark:text-slate-200 break-words [overflow-wrap:anywhere]">
                                                    {ret.text_reason || ret.return_reason || "Tidak ada alasan"}
                                                </p>
                                            </div>
                                            <div className="mt-3 flex items-end justify-between gap-3">
                                                <div className="text-[11px] text-gray-500 dark:text-slate-400">
                                                    {ret.uses_logistics_failure_date ? (
                                                        <>
                                                            <p>Pengantaran gagal sejak: {ret.effective_event_at}</p>
                                                            <p>Tercatat platform: {ret.created_at_platform || '-'}</p>
                                                        </>
                                                    ) : (
                                                        <p>Diajukan: {ret.effective_event_at || ret.created_at_platform || '-'}</p>
                                                    )}
                                                    <p>Diperbarui: {ret.updated_at_platform || '-'}</p>
                                                </div>
                                                <div className="shrink-0 text-right">
                                                    <p className="text-[10px] text-gray-500">Refund</p>
                                                    <p className="font-bold text-rose-600 dark:text-rose-400">{formatRp(ret.refund_amount)}</p>
                                                </div>
                                            </div>
                                            {ret.reverse_tracking_history?.length > 0 && (
                                                <div className="mt-3 border-t border-rose-100 pt-3 dark:border-rose-900/30">
                                                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                                        <p className="text-xs font-bold uppercase text-gray-600 dark:text-slate-300">
                                                            Riwayat logistik pengembalian
                                                        </p>
                                                        {(ret.rts_tracking_number || ret.reverse_tracking_number) && (
                                                            <span className="font-mono text-[10px] text-gray-500 break-all">
                                                                {ret.rts_tracking_number || ret.reverse_tracking_number}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="space-y-2">
                                                        {ret.reverse_tracking_history.map((event, idx) => (
                                                            <div key={`${event.occurred_at || idx}-${idx}`} className="flex items-start gap-2 text-xs">
                                                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                                                                <div className="min-w-0">
                                                                    <p className="font-medium text-gray-700 dark:text-slate-300 break-words">
                                                                        {event.description}
                                                                    </p>
                                                                    <p className="mt-0.5 text-[10px] text-gray-400">
                                                                        {event.segment} · {formatDateTime(event.occurred_at)}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {ret.items?.length > 0 && (
                                                <ul className="mt-3 space-y-2 border-t border-rose-100 pt-3 dark:border-rose-900/30">
                                                    {ret.items.map((item, idx) => (
                                                        <li key={idx} className="flex items-start justify-between gap-2 text-xs">
                                                            <span className="line-clamp-2 min-w-0 flex-1 font-medium text-gray-700 dark:text-slate-300">{item.product_name || "Item"}</span>
                                                            <span className="shrink-0 font-bold text-rose-600 dark:text-rose-400">x{item.quantity}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>
                                    ))}

                                    {hasReturnStatus && returns.length === 0 && failedPackages.length === 0 && (
                                        <div className="flex items-start gap-3 rounded-lg border border-rose-100 bg-rose-50/30 p-3 dark:border-rose-900/30 dark:bg-rose-900/10">
                                            <span className="material-symbols-rounded text-rose-500">assignment_return</span>
                                            <div>
                                                <p className="text-sm font-semibold text-gray-800 dark:text-slate-200">Pengembalian sedang diproses</p>
                                                <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Detail dari platform belum tersedia.</p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                    </div>
                </div>
            </div>
        </AppLayout>
    );
}
