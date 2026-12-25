import ModalOverlay from "@/components/ui/ModalOverlay";
import {
    useState,
    useEffect,
    useCallback,
    useMemo,
    useRef,
} from "react";
import axios from "axios";
import { Check, Copy, Ellipsis, FilterX, Image as ImageIcon, Megaphone, PackageOpen, PrinterCheck, Printer, LoaderCircle, Plus, RefreshCw, Search, Settings2, Store, Truck } from "lucide-react";
import ManualOrderModal from "@/components/ManualOrderModal";
import { createPortal } from "react-dom";
import AppLayout from "../../views/components/layouts/AppLayout";
import { motion, AnimatePresence } from "framer-motion";
import OnboardingTour from "@/components/OnboardingTour";
import ScrollToTopButton from "@/components/ScrollToTopButton";
import { useOnboarding } from "@/hooks/useOnboarding";
import { OrderSyncStatus } from "@/components/OrderSyncStatus";
import { useOrderSyncStatus } from "@/hooks/useOrderSyncStatus";
import { useAccess } from "@/contexts/AccessContext";
import { navigate, subscribeToLocation } from "@/navigation";
import FinesheetSelect from "@/components/ui/FinesheetSelect";
import { useLanguage } from "@/localization/LanguageContext";

const ORDER_SORT_VALUES = ["ready_oldest", "ready_newest", "deadline_oldest", "deadline_newest", "created_oldest", "created_newest"];

const orderBadgeTones = {
    slate: "bg-[#f3f4f8] text-[#38465f] dark:bg-[#2b3243] dark:text-[#e0e5f0]",
    blue: "bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]",
    sand: "bg-[#f8f4ec] text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]",
    green: "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
    rose: "bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300",
};
const orderStatusTones = {
    PROCESSED: "blue", SHIPPED: "blue", IN_TRANSIT: "blue",
    DELIVERED: "green", COMPLETED: "green",
    CANCEL: "rose", CANCELLED: "rose", TO_RETURN: "rose",
    IN_CANCEL: "sand", ORDER_REQUEST_CANCEL: "sand", UNPAID: "sand", ON_HOLD: "sand",
};
const orderTableFocus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]";
const orderThumbnail = "h-10 w-10 shrink-0 rounded-lg border border-[#dce0e9] bg-[#eff4f8] dark:border-[#434b5f] dark:bg-[#263649]";
const orderMoneyTile = "min-w-0 rounded-lg bg-[#f3f4f8] px-2.5 py-2 dark:bg-[#2b3243]";

function OrderTableBadge({ tone = "slate", children, title }) {
    return (
        <span title={title} className={`inline-flex max-w-full items-center rounded-sm px-1.5 py-0.5 text-[11px] font-semibold leading-snug whitespace-normal ${orderBadgeTones[tone]}`}>
            <span className="flex min-w-0 items-center gap-1.5 break-words">{children}</span>
        </span>
    );
}

function ManualOrderMeta({ order, canManage, onManage }) {
    const { text: { orders: { table } } } = useLanguage();
    const payment = table.payment[order.manual_data?.payment_status];
    return <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
        <OrderTableBadge tone="blue">Manual</OrderTableBadge>
        <span className="text-gray-500 dark:text-slate-300">{order.manual_data?.source} / {payment}</span>
        {canManage && <button type="button" onClick={(e) => { e.stopPropagation(); onManage(order); }} className={`inline-flex items-center gap-1 rounded-lg border border-[#d5e0eb] bg-[#eff4f8] px-2 py-1 font-semibold text-[#304674] hover:bg-[#e1eaf3] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] ${orderTableFocus}`}><Settings2 size={12} /> {table.manage}</button>}
    </div>;
}

const ORDER_TOUR_STEPS = [
    {
        selector: "#tour-filter-group",
        title: "Filter Pesanan",
        description: "Gunakan filter ini untuk melihat pesanan berdasarkan statusnya, seperti Perlu Dikirim, Dikirim, Selesai, atau Batal.",
        position: "bottom",
    },
    {
        selector: "#tour-order-table tbody tr:first-child, #tour-order-table .tour-order-mobile-card:first-child, #tour-order-table",
        title: "Daftar Pesanan",
        description: "Ini adalah daftar pesanan dari semua toko Anda. Anda bisa melihat status, produk, informasi logistik, dan nilai estimasi profit per pesanan.",
        position: "top",
    },
    {
        selector: null,
        title: "Detail Pesanan",
        description: "Klik pada salah satu baris pesanan untuk melihat halaman detail lengkap, termasuk informasi buyer dan riwayat pengiriman.",
        position: "bottom",
    },
];


const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

function renderDocumentPreparation(previewWindow, title, description, note = "") {
    previewWindow.document.title = title;
    previewWindow.document.body.innerHTML = `
        <main style="min-height:100vh;display:grid;place-items:center;background:#f6f8fc;font-family:Arial,sans-serif;color:#172033">
            <section style="width:min(420px,calc(100vw - 48px));text-align:center;padding:32px">
                <div style="margin:0 auto 22px;display:flex;height:64px;width:64px;align-items:center;justify-content:center;border-radius:16px;background:#eaf0fb;color:#304674">
                    <span style="font-size:28px;line-height:1">&#128438;</span>
                </div>
                <strong style="display:block;font-size:24px">${title}</strong>
                <span style="display:block;margin-top:8px;color:#667085;font-size:14px">${description}</span>
                ${note ? `<span style="display:block;margin:10px auto 0;max-width:360px;color:#7c879b;font-size:12px;line-height:1.55">${note}</span>` : ""}
                <div style="margin-top:24px;height:10px;overflow:hidden;border-radius:999px;background:#dce3f1">
                    <div id="document-progress-bar" style="height:100%;width:0%;border-radius:inherit;background:#304674;transition:width .45s ease"></div>
                </div>
                <div style="margin-top:10px;display:flex;align-items-center;justify-content:space-between;color:#667085;font-size:12px">
                    <span id="document-progress-message">Memulai proses...</span>
                    <strong id="document-progress-value" style="color:#304674;font-size:13px">0%</strong>
                </div>
            </section>
        </main>
    `;
}

function updateDocumentPreparation(previewWindow, progress, message) {
    if (!previewWindow || previewWindow.closed) return;
    const value = Math.max(0, Math.min(100, Number(progress) || 0));
    const bar = previewWindow.document.getElementById("document-progress-bar");
    const percentage = previewWindow.document.getElementById("document-progress-value");
    const status = previewWindow.document.getElementById("document-progress-message");
    if (bar) bar.style.width = `${value}%`;
    if (percentage) percentage.textContent = `${value}%`;
    if (status && message) status.textContent = message;
}

function renderDocumentPreparationError(previewWindow, message) {
    if (!previewWindow || previewWindow.closed) return;
    previewWindow.document.title = "Dokumen gagal disiapkan";
    previewWindow.document.body.innerHTML = `
        <main style="min-height:100vh;display:grid;place-items:center;background:#f6f8fc;font-family:Arial,sans-serif;color:#172033">
            <section style="width:min(440px,calc(100vw - 48px));border:1px solid #fecaca;border-radius:14px;background:#fff;padding:30px;text-align:center;box-shadow:0 18px 48px rgba(15,23,42,.12)">
                <strong style="display:block;font-size:20px">Dokumen gagal disiapkan</strong>
                <span style="display:block;margin-top:10px;color:#b42318;font-size:13px;line-height:1.55">${String(message || "Silakan coba kembali.").replace(/[<>]/g, "")}</span>
            </section>
        </main>
    `;
}

function FulfillmentModal({ state, busy, onClose, onSubmit }) {
    if (!state) return null;

    return (
        <ModalOverlay onBackdropClick={onClose}>
            <div role="dialog" aria-modal="true" aria-labelledby="fulfillment-dialog-title" className="w-full max-w-md overflow-hidden">
                <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-700">
                    <div>
                        <h3 id="fulfillment-dialog-title" className="finesheet-modal-title font-bold text-slate-900 dark:text-white">
                            {state.printAfterArrange ? "Atur pengiriman + cetak resi" : "Atur pengiriman"}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {state.orderIds.length} pesanan akan diproses di latar belakang.
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white" aria-label="Tutup modal">
                        <span className="material-symbols-rounded text-[20px]">close</span>
                    </button>
                </div>
                <div className="space-y-4 px-5 py-5">
                    <div className="flex items-start gap-3 rounded-lg border border-blue-100 bg-[#eff4f8] px-4 py-3 text-xs leading-relaxed text-[#304674] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]">
                        <span className="material-symbols-rounded mt-0.5 text-[18px]">tune</span>
                        <span>
                            Metode pengiriman mengikuti pengaturan masing-masing toko. Jika metode tersebut tidak tersedia untuk suatu pesanan, sistem otomatis menggunakan metode yang disediakan marketplace.
                        </span>
                    </div>
                    {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">{state.error}</p>}
                </div>
                <div className="finesheet-modal-actions finesheet-modal-footer flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-700 dark:bg-slate-900/30">
                    <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">Batal</button>
                    <button type="button" disabled={busy} onClick={onSubmit} className="inline-flex items-center gap-2 rounded-lg bg-[#304674] px-4 py-2 text-sm font-semibold text-white hover:bg-[#263961] disabled:cursor-not-allowed disabled:opacity-50">
                        <span className={`material-symbols-rounded text-[18px] ${busy ? "animate-spin" : ""}`}>{busy ? "progress_activity" : "local_shipping"}</span>
                        {state.printAfterArrange ? "Atur & siapkan resi" : "Proses pengiriman"}
                    </button>
                </div>
            </div>
        </ModalOverlay>
    );
}

function FulfillmentRowActions({ order, canArrange, canPrint, canManageSettings, onArrange, onArrangeAndPrint, onPrint, onChangePrintStatus, compact = false }) {
    const { text: { orders: { table } } } = useLanguage();
    const [menuOpen, setMenuOpen] = useState(false);
    const [updatingPrintStatus, setUpdatingPrintStatus] = useState(false);
    const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
    const menuButtonRef = useRef(null);
    const menuRef = useRef(null);
    const arrangeAvailable = canArrange && Boolean(order.fulfillment?.can_arrange);
    const printAvailable = canPrint && Boolean(order.fulfillment?.can_print);
    const arrangeAndPrintAvailable = arrangeAvailable && canPrint;
    const hasOverflowMenu = arrangeAvailable || canManageSettings || canPrint;

    useEffect(() => {
        if (!menuOpen) return undefined;

        const closeMenu = (event) => {
            if (!menuRef.current?.contains(event.target) && !menuButtonRef.current?.contains(event.target)) {
                setMenuOpen(false);
            }
        };
        const closeOnViewportChange = (event) => {
            if (!(event.target instanceof Node) || !menuRef.current?.contains(event.target)) setMenuOpen(false);
        };
        const closeOnEscape = (event) => {
            if (event.key !== "Escape") return;
            setMenuOpen(false);
            menuButtonRef.current?.focus();
        };
        const menuRect = menuRef.current?.getBoundingClientRect();
        if (menuRect && menuRect.bottom > window.innerHeight - 8) {
            const buttonRect = menuButtonRef.current?.getBoundingClientRect();
            setMenuPosition((position) => ({ ...position, top: Math.max(8, (buttonRect?.top || window.innerHeight) - menuRect.height - 6) }));
        }
        document.addEventListener("mousedown", closeMenu);
        document.addEventListener("keydown", closeOnEscape);
        window.addEventListener("resize", closeOnViewportChange);
        window.addEventListener("scroll", closeOnViewportChange, true);

        return () => {
            document.removeEventListener("mousedown", closeMenu);
            document.removeEventListener("keydown", closeOnEscape);
            window.removeEventListener("resize", closeOnViewportChange);
            window.removeEventListener("scroll", closeOnViewportChange, true);
        };
    }, [menuOpen]);

    const toggleMenu = (event) => {
        event.stopPropagation();
        if (!menuOpen) {
            const rect = menuButtonRef.current?.getBoundingClientRect();
            if (rect) {
                setMenuPosition({
                    top: Math.min(rect.bottom + 6, window.innerHeight - 72),
                    left: Math.max(8, Math.min(rect.right - 208, window.innerWidth - 216)),
                });
            }
        }
        setMenuOpen((open) => !open);
    };

    const handleSettings = (event) => {
        event.stopPropagation();
        setMenuOpen(false);
        navigate("/fulfillment-settings");
    };

    const handleArrange = (event) => {
        event.stopPropagation();
        setMenuOpen(false);
        menuButtonRef.current?.focus({ preventScroll: true });
        onArrange(order.id);
    };

    const changePrintStatus = async (event) => {
        event.stopPropagation();
        if (updatingPrintStatus) return;
        setUpdatingPrintStatus(true);
        try {
            await onChangePrintStatus(order.id, !Boolean(order.fulfillment?.label_printed));
            setMenuOpen(false);
        } finally {
            setUpdatingPrintStatus(false);
        }
    };

    if (!arrangeAvailable && !printAvailable && !canPrint) return null;

    return (
        <div
            className={`flex items-center gap-2 ${compact
                ? "w-full"
                : `rounded-xl px-3 py-2.5 backdrop-blur-[3px] transition-[opacity,transform] duration-150 ease-out ${menuOpen ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100"}`
            }`}
            onClick={(event) => event.stopPropagation()}
        >
            {arrangeAvailable ? (
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        if (arrangeAndPrintAvailable) {
                            onArrangeAndPrint(order.id);
                            return;
                        }
                        onArrange(order.id);
                    }}
                    title={arrangeAndPrintAvailable ? table.arrangeAndPrint : table.arrange}
                    className={`inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 whitespace-normal rounded-lg border border-[#304674] bg-[#304674] px-2.5 py-1.5 text-xs font-semibold leading-snug text-white shadow-md shadow-slate-900/15 transition hover:border-[#25395f] hover:bg-[#25395f] dark:bg-[#334b79] dark:shadow-black/30 dark:hover:bg-[#2c3f66] ${orderTableFocus} ${compact ? "flex-1" : ""}`}
                >
                    <Truck size={15} className="shrink-0" aria-hidden="true" />
                    <span>{arrangeAndPrintAvailable ? table.arrangeAndPrint : table.arrange}</span>
                </button>
            ) : printAvailable ? (
                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onPrint(order.id);
                    }}
                    title={table.print}
                    className={`inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-[#304674] bg-[#304674] px-2.5 py-1.5 text-xs font-semibold leading-snug text-white shadow-md shadow-slate-900/15 transition hover:border-[#25395f] hover:bg-[#25395f] dark:bg-[#334b79] dark:shadow-black/30 dark:hover:bg-[#2c3f66] ${orderTableFocus} ${compact ? "flex-1" : ""}`}
                >
                    <Printer size={15} className="shrink-0" aria-hidden="true" />
                    {table.print}
                </button>
            ) : null}
            {hasOverflowMenu && (
                <button
                    ref={menuButtonRef}
                    type="button"
                    onClick={toggleMenu}
                    aria-label={`${table.shippingOptions} ${order.order_sn}`}
                    aria-expanded={menuOpen}
                    aria-haspopup="menu"
                    title={table.more}
                    className={`flex min-h-10 w-10 shrink-0 items-center justify-center rounded-lg border shadow-md shadow-slate-900/15 transition focus:outline-none dark:shadow-black/30 focus:ring-2 focus:ring-[#304674]/20 ${menuOpen ? "border-[#304674]/30 bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]" : "border-slate-200 bg-white text-slate-500 hover:border-[#304674]/30 hover:bg-[#304674]/5 hover:text-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-400/40 dark:hover:bg-blue-400/10 dark:hover:text-blue-200"}`}
                >
                    <Ellipsis size={18} aria-hidden="true" />
                </button>
            )}

            {hasOverflowMenu && menuOpen && typeof document !== "undefined" && createPortal(
                <div
                    ref={menuRef}
                    role="menu"
                    style={{ top: menuPosition.top, left: menuPosition.left }}
                    aria-label={`${table.shippingOptions} ${order.order_sn}`}
                    className="fixed z-[520] max-h-[calc(100dvh-16px)] w-52 space-y-0.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.18)] dark:border-slate-600 dark:bg-slate-800 [&>button:focus-visible]:outline-none [&>button:focus-visible]:ring-2 [&>button:focus-visible]:ring-inset [&>button:focus-visible]:ring-[#304674]/40 dark:[&>button:focus-visible]:ring-blue-300/50"
                >
                    {canPrint && (
                        <button type="button" role="menuitem" disabled={updatingPrintStatus} onClick={changePrintStatus} className="group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-[#304674]/5 disabled:cursor-wait disabled:opacity-60 dark:text-slate-200 dark:hover:bg-blue-400/10">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                {updatingPrintStatus ? <LoaderCircle className="h-4 w-4 animate-spin" /> : order.fulfillment?.label_printed ? <Printer className="h-4 w-4" /> : <PrinterCheck className="h-4 w-4" />}
                            </span>
                            <span>{updatingPrintStatus ? table.saving : order.fulfillment?.label_printed ? table.markUnprinted : table.markPrinted}</span>
                        </button>
                    )}
                    {arrangeAvailable && (
                        <button type="button" role="menuitem" onClick={handleArrange} className="group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-[#304674]/5 dark:text-slate-200 dark:hover:bg-blue-400/10">
                            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#304674]/10 text-[#304674] transition group-hover:bg-[#304674] group-hover:text-white dark:bg-blue-400/15 dark:text-blue-200">
                                <span className="material-symbols-rounded text-[18px]">local_shipping</span>
                            </span>
                            <span className="flex-1">{table.arrange}</span>
                        </button>
                    )}
                    {canManageSettings && (
                        <button type="button" role="menuitem" onClick={handleSettings} className="group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-[#304674]/5 dark:text-slate-200 dark:hover:bg-blue-400/10">
                            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#304674]/10 text-[#304674] transition group-hover:bg-[#304674] group-hover:text-white dark:bg-blue-400/15 dark:text-blue-200">
                                <span className="material-symbols-rounded text-[18px]">tune</span>
                            </span>
                            <span className="flex-1">{table.fulfillment}</span>
                        </button>
                    )}
                </div>,
                document.body,
            )}
        </div>
    );
}

const FILTER_GROUPS = [
    { id: "semua", statuses: [] },
    { id: "belum_bayar", statuses: ["UNPAID"] },
    { id: "perlu_dikirim", statuses: ["READY_TO_SHIP", "AWAITING_SHIPMENT", "AWAITING_COLLECTION", "PROCESSED"] },
    { id: "dikirim", statuses: ["SHIPPED", "IN_TRANSIT", "DELIVERED", "TO_CONFIRM_RECEIVE"] },
    { id: "selesai", statuses: ["COMPLETED"] },
    { id: "gagal_kirim", statuses: [] },
    { id: "return", statuses: [] },
    { id: "batal", statuses: ["CANCEL", "CANCELLED", "IN_CANCEL"] },
];

const PLATFORM_FILTERS = [
    { id: "all" },
    { id: "Shopee", label: "Shopee" },
    { id: "Tiktokshop", label: "TikTok Shop" },
    { id: "Manual", label: "Manual" },
];

const SHIPPING_PROCESS_FILTERS = ["all", "needs_processing", "processed"];
const SHIPPING_LABEL_PRINT_FILTERS = ["all", "unprinted"];

const PLATFORM_CONFIG = {
    Shopee: {
        bg: "bg-orange-50 dark:bg-orange-500/10",
        text: "text-orange-600 dark:text-orange-400",
        icon: (
            <img
                src="/Marketplace-logo/shopee.png"
                alt="Shopee"
                className="w-5 h-5 object-contain"
            />
        ),
    },
    Tokopedia: {
        bg: "bg-green-50 dark:bg-green-500/10",
        text: "text-green-600 dark:text-green-400",
        icon: "T",
    },
    Tiktokshop: {
        bg: "bg-gray-100 dark:bg-slate-700",
        text: "text-black dark:text-white",
        icon: (
            <img
                src="/Marketplace-logo/tts.png"
                alt="Tiktokshop"
                className="w-5 h-5 object-contain"
            />
        ),
    },
};

function StatusBadge({ status }) {
    const { text: { orders: { table } } } = useLanguage();
    const label = Object.hasOwn(table.orderStatuses, status) ? table.orderStatuses[status] : status || table.unknown;
    return <OrderTableBadge tone={status === "TO_RETURN" ? "rose" : orderStatusTones[status]}>{label}</OrderTableBadge>;
}

function PrintedLabelBadge({ printedAt }) {
    const { locale, text: { orders: { table } } } = useLanguage();
    const printedTime = printedAt
        ? new Intl.DateTimeFormat(locale, {
            dateStyle: "medium",
            timeStyle: "short",
        }).format(new Date(printedAt))
        : null;

    return (
        <OrderTableBadge
            tone="green"
            title={printedTime ? table.printedAt(printedTime) : table.printedBefore}
        >
            <Printer size={12} className="shrink-0" aria-hidden="true" />
            <span>{table.printed}</span>
        </OrderTableBadge>
    );
}

function ReturnStatusBadge({ status, platformStatus }) {
    const { text: { orders: { table } } } = useLanguage();
    const code = [status, platformStatus].find((value) => Object.hasOwn(table.returns, value));
    const label = code ? table.returns[code] : platformStatus || status || table.orderStatuses.TO_RETURN;
    return (
        <OrderTableBadge tone="rose">{label}</OrderTableBadge>
    );
}

function AffiliateBadge({ percentage }) {
    const { locale, text: { orders: { table } } } = useLanguage();
    return (
        <OrderTableBadge
            tone="sand"
            title={table.affiliate}
        >
            <Megaphone size={12} className="shrink-0" aria-hidden="true" />
            <span>Affiliate{percentage !== null && percentage !== undefined ? ` ${Number(percentage).toLocaleString(locale, { maximumFractionDigits: 2 })}%` : ""}</span>
        </OrderTableBadge>
    );
}

function OrderProducts({ order }) {
    const { locale, text: { orders: { table } } } = useLanguage();
    const products = order.products?.length ? order.products : order.first_product ? [order.first_product] : [];

    if (products.length === 0) {
        return <p className="text-xs text-slate-500 dark:text-slate-400">{table.unavailableProducts}</p>;
    }

    return (
        <ul aria-label={table.productList} className="max-w-sm space-y-4">
            {products.map((product, index) => {
                const image = product.variant_image || product.image;
                return (
                    <li key={product.id ?? index} className="flex min-w-0 items-start gap-3">
                        {image ? (
                            <img src={image} alt="" loading="lazy" className={`${orderThumbnail} object-cover`} />
                        ) : (
                            <span className={`${orderThumbnail} grid place-items-center text-[#476796] dark:text-[#b9d3e8]`}>
                                <ImageIcon size={16} aria-hidden="true" />
                            </span>
                        )}
                        <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 break-words text-sm font-semibold leading-snug text-slate-700 dark:text-slate-200" title={product.product_name}>
                                {product.product_name || table.product}
                            </p>
                            <p className="mt-1.5 break-words text-xs text-slate-500 dark:text-slate-400">
                                {product.model_name || table.noVariant}
                                {product.quantity_purchased != null && (
                                    <span className="ml-2.5 inline-block whitespace-nowrap font-semibold tabular-nums text-[#38465f] dark:text-[#e0e5f0]" aria-label={`${table.quantity} ${product.quantity_purchased}`}>
                                        &times;{Number(product.quantity_purchased).toLocaleString(locale)}
                                    </span>
                                )}
                            </p>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

function OrderLogistics({ order, compact = false }) {
    const { text: { orders: { table, statuses } } } = useLanguage();
    const provider = order.shipping_provider || table.courier;
    const fallbackTracking = String(order.tracking_number ?? "").trim() || "-";
    const packages = order.packages || [];
    const entries = new Map();

    for (const pkg of packages) {
        const tracking = String(pkg.tracking_number ?? "").trim() || fallbackTracking;
        const status = pkg.normalized_logistics_status;
        const label = status === "DELIVERY_FAILED" ? statuses.gagal_kirim : status === "DELIVERED" ? table.orderStatuses.DELIVERED : "";
        const reason = status === "DELIVERY_FAILED" ? (pkg.logistics_status || "").trim() : "";
        const key = JSON.stringify([tracking, label, reason]);
        entries.set(key, { tracking, label, reason, failed: status === "DELIVERY_FAILED" });
    }

    if (entries.size === 0) {
        if (!order.shipping_provider && fallbackTracking === "-") {
            return <p className={compact ? "mt-2 text-[11px] italic text-gray-400" : "text-xs italic text-gray-400"}>{table.noLogistics}</p>;
        }
        entries.set(fallbackTracking, { tracking: fallbackTracking });
    }

    return (
        <div className={compact ? "mt-2 space-y-2" : "space-y-3"}>
            {Array.from(entries, ([key, entry]) => (
                <div key={key} className={compact ? "rounded-lg border border-[#dce0e9] bg-[#f3f4f8] p-2.5 text-[11px] dark:border-[#434b5f] dark:bg-[#2b3243]" : "text-xs"}>
                    <p className="font-bold text-gray-800 dark:text-slate-200">{provider}</p>
                    <p className="break-all font-mono text-gray-500 dark:text-slate-400">{entry.tracking}</p>
                    {entry.label && (
                        <p className={`mt-1 font-medium ${entry.failed ? "text-amber-700 dark:text-amber-300" : "text-emerald-600 dark:text-emerald-400"}`}>
                            {entry.label}
                        </p>
                    )}
                    {entry.reason && <p className="mt-0.5 break-words text-red-600 dark:text-red-400">{table.reason}: {entry.reason}</p>}
                </div>
            ))}
        </div>
    );
}

function HppWarning({ className = "" }) {
    const { text: { orders: { table } } } = useLanguage();
    return (
        <p className={`mt-1 flex items-start gap-1 text-[10px] font-medium leading-4 text-amber-700 dark:text-amber-300 ${className}`}>
            <span className="material-symbols-rounded mt-px text-[13px]" aria-hidden="true">warning</span>
            <span>{table.costWarning}</span>
        </p>
    );
}

const emptyOrderAction = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[#d5e0eb] bg-white px-3 py-2 text-xs font-semibold text-[#304674] transition-colors hover:bg-[#eff4f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] disabled:opacity-50 dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54]";

function OrderEmptyState({ icon: Icon, title, detail, children }) {
    return (
        <section className="mx-auto flex max-w-lg items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-5 sm:gap-4 sm:px-6 dark:border-slate-700 dark:bg-slate-800">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                <Icon size={19} />
            </span>
            <div className="min-w-0">
                <div role="status">
                    <h3 className="text-base font-bold text-[#304674] dark:text-[#dbeaf8]">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{detail}</p>
                </div>
                {children && <div className="mt-3">{children}</div>}
            </div>
        </section>
    );
}

function SkeletonRow() {
    return (
        <div className="animate-pulse flex items-center gap-4 p-5 border-b border-gray-50 dark:border-slate-700/50">
            <div className="w-8 h-8 bg-slate-200 dark:bg-slate-700 rounded"></div>
            <div className="flex-1 space-y-2">
                <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded"></div>
                <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded"></div>
            </div>
            <div className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
        </div>
    );
}


const STORAGE_KEY = "finesheet_order_list_state";

function getNotificationNavigationState() {
    if (window.location.pathname !== "/orders") return null;
    const params = new URLSearchParams(window.location.search);

    if (params.get("source") !== "notification" || !params.get("store_id")) {
        return null;
    }

    return {
        selectedStoreIds: [params.get("store_id")],
        selectedFilterId: params.get("filter") || "perlu_dikirim",
        selectedShippingProcess: params.get("shipping_process") || "needs_processing",
    };
}

function getSavedOrderListState() {
    try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        if (raw) {
            return JSON.parse(raw);
        }
    } catch (e) {
        console.error("Failed to read order list state from sessionStorage", e);
    }
    return null;
}

const formatDate = (dateString, formatter) => {
    if (!dateString) return '-';
    let dStr = dateString;
    if (typeof dStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dStr)) {
        dStr = dStr + 'T00:00:00+07:00';
    } else if (typeof dStr === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dStr)) {
        dStr = dStr.replace(' ', 'T') + '+07:00';
    }
    const date = new Date(dStr);
    if (isNaN(date.getTime())) return dateString;

    return formatter.format(date);
};

export default function OrderList() {
    const { locale, text: { orders: copy, common } } = useLanguage();
    const { table } = copy;
    const { money, dateTime, count } = useMemo(() => ({
        money: new Intl.NumberFormat(locale, { style: "currency", currency: "IDR", maximumFractionDigits: 2, minimumFractionDigits: 0 }),
        dateTime: new Intl.DateTimeFormat(locale, { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
        count: new Intl.NumberFormat(locale),
    }), [locale]);
    const formatRp = (value) => money.format(Number(value || 0));
    const sortOptions = ORDER_SORT_VALUES.map((value) => {
        const [field, direction] = value.split("_");
        return { value, label: `${copy.sortFields[field]} (${copy.sortDirections[direction]})` };
    });
    const access = useAccess();
    const canManageManual = access.can("orders.manual.manage");
    const [manualModal, setManualModal] = useState(null);
    const closeManualModal = useCallback(() => setManualModal(null), []);
    const canViewFinance = access.can("orders.finance.view");
    const canSyncOrders = access.can("orders.sync");
    const canArrangeShipping = access.can("orders.ship");
    const canPrintLabels = access.can("orders.print");
    const canManageFulfillmentSettings = access.can("fulfillment.settings.manage");
    const canBulk = access.canFeature("bulk_shipping");
    const hasFulfillmentTools = canArrangeShipping || canPrintLabels;
    const savedStateRef = useRef(getSavedOrderListState());
    const initialSaved = savedStateRef.current;
    const notificationNavigationRef = useRef(getNotificationNavigationState());
    const initialNavigation = notificationNavigationRef.current;
    const tour = useOnboarding("orders", ORDER_TOUR_STEPS.length);

    const [data, setData] = useState(null);
    const sortStorageKey = `finesheet:order-sort:${window.authUser?.id || "default"}`;
    const [selectedSort, setSelectedSort] = useState(() => {
        try {
            const saved = localStorage.getItem(sortStorageKey);
            return ORDER_SORT_VALUES.includes(saved) ? saved : "created_newest";
        } catch { return "created_newest"; }
    });
    const showingShippingDeadline = selectedSort === "deadline_oldest" || selectedSort === "deadline_newest";
    const orderDateLabel = (order) => showingShippingDeadline
        ? `${table.deadline}: ${order.ship_by_date ? formatDate(order.ship_by_date, dateTime) : table.unavailable}`
        : formatDate(order.order_time, dateTime);
    const [loading, setLoading] = useState(true);
    const [selectedFilterId, setSelectedFilterId] = useState(
        () => initialNavigation?.selectedFilterId || initialSaved?.selectedFilterId || "perlu_dikirim"
    );
    const [selectedCancelCategory, setSelectedCancelCategory] = useState(
        () => initialSaved?.selectedCancelCategory || "all"
    );
    const [selectedStoreIds, setSelectedStoreIds] = useState(
        () => initialNavigation?.selectedStoreIds
            || (Array.isArray(initialSaved?.selectedStoreIds)
                ? initialSaved.selectedStoreIds.map(String)
                : (initialSaved?.selectedStore ? [String(initialSaved.selectedStore)] : []))
    );
    const [selectedPlatform, setSelectedPlatform] = useState(
        () => initialSaved?.selectedPlatform || "all"
    );
    const [selectedShippingProcess, setSelectedShippingProcess] = useState(
        () => initialNavigation?.selectedShippingProcess || initialSaved?.selectedShippingProcess || "needs_processing"
    );
    const [selectedShippingLabelPrintStatus, setSelectedShippingLabelPrintStatus] = useState(
        () => initialSaved?.selectedShippingLabelPrintStatus || "all"
    );
    const [searchQuery, setSearchQuery] = useState(
        () => initialNavigation ? "" : initialSaved?.searchQuery || ""
    );
    const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(searchQuery);
    const [syncing, setSyncing] = useState(false);
    const [syncingStoreId, setSyncingStoreId] = useState(null);
    const [limitByStore, setLimitByStore] = useState(
        () => initialSaved?.limitByStore || {}
    );
    const [pageByStore, setPageByStore] = useState(
        () => initialNavigation ? {} : initialSaved?.pageByStore || {}
    );
    const [copiedSn, setCopiedSn] = useState(null);
    const [excludeReturns, setExcludeReturns] = useState(false);
    const [selectedOrderIds, setSelectedOrderIds] = useState([]);
    const [selectedOrderRecords, setSelectedOrderRecords] = useState({});
    const [fulfillmentModal, setFulfillmentModal] = useState(null);
    const [fulfillmentBusy, setFulfillmentBusy] = useState(false);
    const [printingLabels, setPrintingLabels] = useState(false);
    const [printingPickingList, setPrintingPickingList] = useState(false);
    const [fulfillmentNotice, setFulfillmentNotice] = useState(null);
    const {
        syncs,
        isAnySyncing,
        recentlyCompleted,
        refresh: refreshSyncStatus,
    } = useOrderSyncStatus();
    const isSyncBusy = syncing || syncingStoreId !== null || isAnySyncing;
    const paginationKey = selectedStoreIds.length > 0
        ? [...selectedStoreIds].sort().join("-")
        : "all";
    const requestedPage = pageByStore[paginationKey] || 1;
    const requestedPerPage = limitByStore[paginationKey] || 30;

    const resetActivePagination = useCallback(() => {
        setPageByStore((current) => ({
            ...current,
            [paginationKey]: 1,
        }));
    }, [paginationKey]);

    const isInitialMount = useRef(true);
    const scrollRestoredRef = useRef(false);
    const isRestoringScrollRef = useRef(Boolean(!initialNavigation && initialSaved?.scrollTop && initialSaved.scrollTop > 0));
    const scrollPosRef = useRef(initialNavigation ? 0 : initialSaved?.scrollTop || 0);

    useEffect(() => {
        const applyNotificationNavigation = () => {
            const navigation = getNotificationNavigationState();
            if (!navigation) return;

            setSelectedStoreIds(navigation.selectedStoreIds);
            setSelectedFilterId(navigation.selectedFilterId);
            setSelectedShippingProcess(navigation.selectedShippingProcess);
            setSelectedPlatform("all");
            setSelectedCancelCategory("all");
            setSearchQuery("");
            setPageByStore({});
            isRestoringScrollRef.current = false;
            scrollPosRef.current = 0;

            navigate("/orders", { replace: true });
        };

        applyNotificationNavigation();
        return subscribeToLocation(applyNotificationNavigation);
    }, []);

    const getScrollTop = () => {
        const container = document.getElementById("main-scroll-container");
        if (container && container.scrollTop !== undefined && container.scrollTop > 0) {
            return container.scrollTop;
        }
        return window.scrollY || document.documentElement.scrollTop || 0;
    };

    const setScrollTop = (top) => {
        const container = document.getElementById("main-scroll-container");
        if (container) {
            container.scrollTop = top;
        }
        window.scrollTo(0, top);
    };

    const saveStateToStorage = useCallback((overrideScrollTop) => {
        const currentScroll = overrideScrollTop !== undefined
            ? overrideScrollTop
            : (isRestoringScrollRef.current ? scrollPosRef.current : getScrollTop());

        scrollPosRef.current = currentScroll;

        const stateToSave = {
            selectedFilterId,
            selectedCancelCategory,
            selectedStoreIds,
            selectedPlatform,
            selectedShippingProcess,
            selectedShippingLabelPrintStatus,
            searchQuery,
            limitByStore,
            pageByStore,
            scrollTop: currentScroll,
        };
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
        } catch (e) {
            console.error("Failed to save state to sessionStorage", e);
        }
    }, [selectedFilterId, selectedCancelCategory, selectedStoreIds, selectedPlatform, selectedShippingProcess, selectedShippingLabelPrintStatus, searchQuery, limitByStore, pageByStore]);

    const handleNavigateToDetail = (orderId) => {
        const currentPos = getScrollTop();
        saveStateToStorage(currentPos);
        const url = `${window.location.origin}/orders/${orderId}`;
        window.open(url, "_blank");
    };

    const handleCopySn = (e, sn) => {
        e.stopPropagation();
        navigator.clipboard.writeText(sn);
        setCopiedSn(sn);
        setTimeout(() => setCopiedSn(null), 2000);
    };

    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }
        setPageByStore({});
        scrollPosRef.current = 0;
        setScrollTop(0);
    }, [searchQuery, selectedFilterId, selectedCancelCategory, selectedStoreIds, selectedPlatform, selectedShippingProcess, selectedShippingLabelPrintStatus, excludeReturns]);

    useEffect(() => {
        const timeout = setTimeout(() => setDebouncedSearchQuery(searchQuery.trim()), 300);

        return () => clearTimeout(timeout);
    }, [searchQuery]);

    // Persist state changes
    useEffect(() => {
        if (!isInitialMount.current) {
            saveStateToStorage();
        }
    }, [selectedFilterId, selectedCancelCategory, selectedStoreIds, selectedPlatform, selectedShippingProcess, selectedShippingLabelPrintStatus, searchQuery, limitByStore, pageByStore, saveStateToStorage]);

    // Track scroll events
    useEffect(() => {
        const container = document.getElementById("main-scroll-container") || window;
        let timeoutId = null;

        const handleScroll = () => {
            if (isRestoringScrollRef.current) return;
            const pos = getScrollTop();
            scrollPosRef.current = pos;

            if (timeoutId) clearTimeout(timeoutId);
            timeoutId = setTimeout(() => {
                saveStateToStorage(pos);
            }, 150);
        };

        container.addEventListener("scroll", handleScroll, { passive: true });
        return () => {
            if (timeoutId) clearTimeout(timeoutId);
            container.removeEventListener("scroll", handleScroll);
        };
    }, [saveStateToStorage]);

    // Save on beforeunload (refresh) and unmount
    useEffect(() => {
        const handleBeforeUnload = () => {
            saveStateToStorage(getScrollTop());
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => {
            window.removeEventListener("beforeunload", handleBeforeUnload);
            saveStateToStorage(getScrollTop());
        };
    }, [saveStateToStorage]);

    const handleSync = async () => {
        if (isSyncBusy) return;

        setSyncing(true);
        try {
            await axios.post("/api/sync/orders");
            await refreshSyncStatus();
        } catch (err) {
            console.error("Failed to sync orders", err);
        } finally {
            setSyncing(false);
        }
    };

    const handleSyncStore = async (storeId) => {
        if (isSyncBusy) return;

        setSyncingStoreId(storeId);
        try {
            await axios.post("/api/sync/orders", { store_id: storeId });
            await refreshSyncStatus();
        } catch (err) {
            console.error(`Failed to sync orders for store ${storeId}`, err);
        } finally {
            setSyncingStoreId(null);
        }
    };

    const abortControllerRef = useRef(null);
    const fetchRequestIdRef = useRef(0);

    const fetchData = useCallback(async (silent = false) => {
        const requestId = fetchRequestIdRef.current + 1;
        fetchRequestIdRef.current = requestId;
        if (!silent) setLoading(true);
        
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        abortControllerRef.current = new AbortController();
        
        try {
            const params = {};
            if (selectedFilterId === "gagal_kirim") {
                params.is_failed_delivery = 'true';
            } else if (selectedFilterId === "return") {
                params.is_return = 'true';
            } else {
                const filterGroup = FILTER_GROUPS.find(g => g.id === selectedFilterId);
                if (filterGroup && filterGroup.statuses.length > 0) {
                    params.statuses = filterGroup.statuses.join(",");
                }
                if (selectedFilterId === "perlu_dikirim" && selectedShippingProcess !== "all") {
                    params.shipping_process = selectedShippingProcess;
                }
                if (
                    selectedFilterId === "perlu_dikirim"
                    && selectedShippingProcess === "processed"
                    && selectedShippingLabelPrintStatus === "unprinted"
                ) {
                    params.shipping_label_print_status = selectedShippingLabelPrintStatus;
                }
                if (selectedFilterId === "batal" && selectedCancelCategory && selectedCancelCategory !== "all") {
                    params.cancel_category = selectedCancelCategory;
                }
            }
            if (selectedStoreIds.length > 0) params.store_ids = selectedStoreIds.join(",");
            if (selectedPlatform !== "all") params.platform = selectedPlatform;
            if (debouncedSearchQuery) params.search = debouncedSearchQuery;
            if (selectedFilterId === "dikirim" && excludeReturns) {
                params.exclude_returns = "true";
            }
            params.page = requestedPage;
            params.per_page = requestedPerPage;
            params.sort_by = selectedSort;
            
            const res = await axios.get("/api/orders", { 
                params,
                signal: abortControllerRef.current.signal
            });
            if (requestId === fetchRequestIdRef.current) {
                setData(res.data);
            }
        } catch (err) {
            if (!axios.isCancel(err)) {
                console.error(err);
            }
        } finally {
            if (!silent && requestId === fetchRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, [
        selectedFilterId,
        selectedCancelCategory,
        selectedStoreIds,
        selectedPlatform,
        selectedShippingProcess,
        selectedShippingLabelPrintStatus,
        debouncedSearchQuery,
        excludeReturns,
        requestedPage,
        requestedPerPage,
        selectedSort,
    ]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        if (selectedStoreIds.length === 0 || !Array.isArray(data?.stores)) {
            return;
        }

        const availableStoreIds = new Set(data.stores.map((store) => String(store.id)));
        const validSelections = selectedStoreIds.filter((id) => availableStoreIds.has(String(id)));
        if (validSelections.length !== selectedStoreIds.length) {
            setSelectedStoreIds(validSelections);
        }
    }, [data?.stores, selectedStoreIds]);

    useEffect(() => {
        if (recentlyCompleted) {
            fetchData(true);
        }
    }, [recentlyCompleted, fetchData]);

    // Keep a ref to the latest fetchData so the event listener is always up-to-date
    // without needing to re-register on every filter change
    const fetchDataRef = useRef(fetchData);
    const realtimeRefreshTimeoutRef = useRef(null);
    const updatePrintStatus = async (id, printed) => {
        try {
            const response = await axios.patch(`/api/orders/${id}/shipping-label-status`, { printed });
            setFulfillmentNotice({ type: "success", message: response.data.message });
            await fetchDataRef.current(true);
        } catch (error) {
            setFulfillmentNotice({ type: "error", message: error.response?.data?.message || "Status cetak belum dapat diperbarui. Coba kembali." });
        }
    };
    useEffect(() => {
        fetchDataRef.current = fetchData;
    });

    // Listen to real-time events to auto-refresh order list seamlessly
    useEffect(() => {
        const handleOrderEvent = () => {
            if (realtimeRefreshTimeoutRef.current) {
                clearTimeout(realtimeRefreshTimeoutRef.current);
            }

            realtimeRefreshTimeoutRef.current = setTimeout(() => {
                realtimeRefreshTimeoutRef.current = null;
                fetchDataRef.current(true);
            }, 3000);
        };

        window.addEventListener('order-created', handleOrderEvent);
        window.addEventListener('order-updated', handleOrderEvent);
        return () => {
            if (realtimeRefreshTimeoutRef.current) {
                clearTimeout(realtimeRefreshTimeoutRef.current);
            }
            window.removeEventListener('order-created', handleOrderEvent);
            window.removeEventListener('order-updated', handleOrderEvent);
        };
    }, []); // Empty deps: register once, always calls latest fetchData via ref

    // Poll only while Reverb is unavailable. A connected WebSocket already
    // delivers order changes and does not need a second refresh mechanism.
    useEffect(() => {
        const refreshIfRealtimeUnavailable = () => {
            const connectionState = window.Echo?.connector?.pusher?.connection?.state;
            const realtimeConnected = connectionState === 'connected';

            if (document.visibilityState === 'visible' && !realtimeConnected) {
                fetchDataRef.current(true);
            }
        };

        const interval = setInterval(refreshIfRealtimeUnavailable, 60000);
        document.addEventListener('visibilitychange', refreshIfRealtimeUnavailable);

        return () => {
            clearInterval(interval);
            document.removeEventListener('visibilitychange', refreshIfRealtimeUnavailable);
        };
    }, []); // Empty deps: register once

    // Restore scroll position after data has finished loading and rendering
    useEffect(() => {
        if (!loading && data && !scrollRestoredRef.current) {
            const targetScroll = savedStateRef.current?.scrollTop;
            if (typeof targetScroll === "number" && targetScroll > 0) {
                isRestoringScrollRef.current = true;
                const applyScroll = () => {
                    setScrollTop(targetScroll);
                };

                applyScroll();
                const raf = requestAnimationFrame(applyScroll);
                const t1 = setTimeout(applyScroll, 50);
                const t2 = setTimeout(applyScroll, 150);
                const t3 = setTimeout(applyScroll, 300);
                const tEnd = setTimeout(() => {
                    isRestoringScrollRef.current = false;
                }, 400);

                scrollRestoredRef.current = true;
                return () => {
                    cancelAnimationFrame(raf);
                    clearTimeout(t1);
                    clearTimeout(t2);
                    clearTimeout(t3);
                    clearTimeout(tEnd);
                    isRestoringScrollRef.current = false;
                };
            } else {
                scrollRestoredRef.current = true;
                isRestoringScrollRef.current = false;
            }
        }
    }, [loading, data]);





    // Preserve server sorting and pagination for both single-store and merged views.
    const ordersByStore = {};
    const visibleOrders = data?.orders || [];

    if (selectedStoreIds.length === 1) {
        ordersByStore[selectedStoreIds[0]] = visibleOrders;
    } else {
        ordersByStore.all = visibleOrders;
    }

    const totalOrdersCount = Number(data?.pagination?.total ?? visibleOrders.length);

    const isNeedsProcessingMode = selectedFilterId === "perlu_dikirim"
        && selectedShippingProcess === "needs_processing";
    const isPickingListMode = selectedFilterId === "perlu_dikirim"
        && selectedShippingProcess === "processed";
    const canSelectForFulfillment = useCallback((order) => order.platform !== "Manual" && (
        (canArrangeShipping && Boolean(order.fulfillment?.can_arrange))
        || (canPrintLabels && Boolean(order.fulfillment?.can_print))
        || (canPrintLabels && isPickingListMode)
    ), [canArrangeShipping, canPrintLabels, isPickingListMode]);
    const eligibleOrders = visibleOrders.filter((order) => canSelectForFulfillment(order));
    const allEligibleSelected = eligibleOrders.length > 0
        && eligibleOrders.every((order) => selectedOrderIds.includes(order.id));
    const selectedRecords = selectedOrderIds
        .map((id) => selectedOrderRecords[id])
        .filter(Boolean);
    const selectedArrangeIds = selectedRecords
        .filter((record) => record.canArrange)
        .map((record) => record.order.id);
    const selectedPrintIds = selectedRecords
        .filter((record) => record.canPrint)
        .map((record) => record.order.id);
    const selectedPickingListIds = selectedRecords
        .filter((record) => record.canPrintPickingList)
        .map((record) => record.order.id);

    const buildSelectedOrderRecord = (order) => ({
        order,
        canArrange: canArrangeShipping && Boolean(order.fulfillment?.can_arrange),
        canPrint: canPrintLabels && Boolean(order.fulfillment?.can_print),
        canPrintPickingList: canPrintLabels && isPickingListMode,
    });

    const clearSelectedOrders = useCallback(() => {
        setSelectedOrderIds([]);
        setSelectedOrderRecords({});
    }, []);

    const toggleOrderSelection = (order) => {
        if (!canSelectForFulfillment(order)) return;
        const isSelected = selectedOrderIds.includes(order.id);

        setSelectedOrderIds((current) => isSelected
            ? current.filter((id) => id !== order.id)
            : [...current, order.id]);
        setSelectedOrderRecords((current) => {
            const next = { ...current };
            if (isSelected) {
                delete next[order.id];
            } else {
                next[order.id] = buildSelectedOrderRecord(order);
            }
            return next;
        });
    };

    const toggleAllEligible = () => {
        const eligibleIds = new Set(eligibleOrders.map((order) => order.id));

        setSelectedOrderIds((current) => allEligibleSelected
            ? current.filter((id) => !eligibleIds.has(id))
            : [...new Set([...current, ...eligibleIds])]);
        setSelectedOrderRecords((current) => {
            const next = { ...current };
            eligibleOrders.forEach((order) => {
                if (allEligibleSelected) {
                    delete next[order.id];
                } else {
                    next[order.id] = buildSelectedOrderRecord(order);
                }
            });
            return next;
        });
    };

    const beginArrange = (orderIds = selectedOrderIds, printAfterArrange = false) => {
        if (!orderIds.length) return;
        setFulfillmentModal({ orderIds, printAfterArrange, error: null });
    };

    const submitArrange = async () => {
        if (!fulfillmentModal?.orderIds?.length) return;
        const orderIds = [...fulfillmentModal.orderIds];
        const printAfterArrange = Boolean(fulfillmentModal.printAfterArrange && canPrintLabels);
        let labelPreviewWindow = null;

        if (printAfterArrange) {
            labelPreviewWindow = window.open("", `finesheet-labels-${Date.now()}`);
            if (!labelPreviewWindow) {
                setFulfillmentModal((current) => ({
                    ...current,
                    error: "Browser memblokir tab resi. Izinkan pop-up untuk Finesheet lalu coba kembali.",
                }));
                return;
            }
            labelPreviewWindow.opener = null;
            renderDocumentPreparation(
                labelPreviewWindow,
                "Mengatur pengiriman",
                "Resi akan disiapkan setelah marketplace mengonfirmasi pengiriman.",
                "Tab ini akan diperbarui otomatis. Harap tidak menutupnya.",
            );
            updateDocumentPreparation(labelPreviewWindow, 8, "Mengirim pengaturan ke marketplace...");
        }

        setFulfillmentBusy(true);
        try {
            const response = await axios.post("/api/orders/fulfillment/arrange", {
                order_ids: orderIds,
            });
            setFulfillmentNotice({ type: "success", message: `${response.data.message} Menunggu konfirmasi marketplace...` });
            setFulfillmentModal(null);
            clearSelectedOrders();
            fetchDataRef.current(true);

            void (async () => {
                for (let attempt = 0; attempt < 30; attempt += 1) {
                    await wait(2000);

                    try {
                        const { data: statusData } = await axios.get("/api/orders/fulfillment/status", {
                            params: { order_ids: orderIds },
                        });
                        const statuses = statusData.orders || [];
                        const failures = statuses.filter((item) => item.status === "failed");
                        const pending = statuses.filter((item) => ["queued", "processing", "retrying"].includes(item.status));

                        if (failures.length > 0) {
                            const failureMessage = failures.length === 1
                                ? (failures[0].error || "Pengaturan pengiriman ditolak marketplace.")
                                : `${failures.length} pesanan gagal diatur. ${failures[0].error || "Periksa kembali pengaturan toko."}`;
                            setFulfillmentNotice({
                                type: "error",
                                message: failureMessage,
                            });
                            renderDocumentPreparationError(labelPreviewWindow, failureMessage);
                            fetchDataRef.current(true);
                            return;
                        }

                        if (pending.length === 0 && statuses.length === orderIds.length) {
                            if (printAfterArrange) {
                                updateDocumentPreparation(labelPreviewWindow, 18, "Pengiriman berhasil diatur. Menyiapkan resi...");
                                await printLabels(orderIds, labelPreviewWindow);
                                fetchDataRef.current(true);
                                return;
                            }
                            setFulfillmentNotice({
                                type: "success",
                                message: `${statuses.length} pengiriman berhasil diatur. Resi sekarang dapat dicetak.`,
                            });
                            fetchDataRef.current(true);
                            return;
                        }
                    } catch (pollError) {
                        if (attempt === 29) {
                            setFulfillmentNotice({
                                type: "warning",
                                message: "Status pengiriman belum dapat dikonfirmasi. Proses tetap berjalan di latar belakang.",
                            });
                        }
                    }
                }

                setFulfillmentNotice({
                    type: "warning",
                    message: "Marketplace belum memberi konfirmasi setelah 60 detik. Proses tetap dipantau di latar belakang.",
                });
                renderDocumentPreparationError(
                    labelPreviewWindow,
                    "Marketplace belum memberi konfirmasi pengiriman. Coba cetak resi kembali setelah status pesanan diperbarui.",
                );
                fetchDataRef.current(true);
            })();
        } catch (error) {
            const message = error.response?.data?.message
                || Object.values(error.response?.data?.errors || {})?.[0]?.[0]
                || "Pengaturan pengiriman gagal diproses.";
            setFulfillmentModal((current) => ({
                ...current,
                error: message,
            }));
            renderDocumentPreparationError(labelPreviewWindow, message);
        } finally {
            setFulfillmentBusy(false);
        }
    };

    const printLabels = async (orderIds = selectedOrderIds, existingPreviewWindow = null) => {
        if (!orderIds.length) return;

        if (orderIds.length === 1) {
            if (existingPreviewWindow && !existingPreviewWindow.closed) {
                updateDocumentPreparation(existingPreviewWindow, 100, "Resi siap dibuka.");
                await wait(350);
                existingPreviewWindow.location.replace(`/api/orders/${orderIds[0]}/shipping-label`);
            } else {
                window.open(`/api/orders/${orderIds[0]}/shipping-label`, "_blank", "noopener,noreferrer");
            }
            setFulfillmentNotice({ type: "success", message: "Dokumen resi dibuka untuk dicetak." });
            clearSelectedOrders();
            return;
        }

        if (orderIds.length > 50) {
            setFulfillmentNotice({ type: "error", message: "Maksimal 50 resi dapat dicetak sekaligus." });
            return;
        }

        const previewWindow = existingPreviewWindow || window.open("", `finesheet-labels-${Date.now()}`);
        if (!previewWindow) {
            setFulfillmentNotice({
                type: "error",
                message: "Browser memblokir tab resi. Izinkan pop-up untuk Finesheet lalu coba kembali.",
            });
            return;
        }
        previewWindow.opener = null;
        if (!existingPreviewWindow) {
            renderDocumentPreparation(
                previewWindow,
                "Menyiapkan resi",
                "Dokumen akan tampil otomatis di tab ini.",
                "Semakin banyak resi yang dicetak mungkin akan membutuhkan waktu lebih lama. Harap bersabar.",
            );
        } else {
            updateDocumentPreparation(previewWindow, 20, "Mengumpulkan dokumen resi...");
        }

        setPrintingLabels(true);
        try {
            const { data: job } = await axios.post(
                "/api/orders/fulfillment/shipping-label-jobs",
                { order_ids: orderIds },
            );

            let completed = false;
            for (let attempt = 0; attempt < 800; attempt += 1) {
                const { data: status } = await axios.get(job.status_url, {
                    params: { t: Date.now() },
                });
                updateDocumentPreparation(previewWindow, status.progress, status.message);

                if (status.status === "failed") {
                    throw new Error(status.message || "Dokumen resi massal gagal disiapkan.");
                }
                if (status.status === "ready") {
                    updateDocumentPreparation(previewWindow, 100, "Dokumen siap dibuka.");
                    await wait(450);
                    previewWindow.location.replace(job.download_url);
                    completed = true;
                    fetchDataRef.current(true);
                    break;
                }

                await wait(750);
            }

            if (!completed) {
                throw new Error("Waktu menyiapkan resi terlalu lama. Silakan coba kembali.");
            }

            setFulfillmentNotice({
                type: "success",
                message: `${orderIds.length} resi berhasil dibuka di tab baru.`,
            });
            clearSelectedOrders();
        } catch (error) {
            const message = error.response?.data?.message || error.message || "Dokumen resi massal gagal disiapkan.";
            renderDocumentPreparationError(previewWindow, message);
            setFulfillmentNotice({ type: "error", message });
        } finally {
            setPrintingLabels(false);
        }
    };

    const printPickingList = async (orderIds = selectedPickingListIds) => {
        if (!orderIds.length) return;

        const previewWindow = window.open("", `finesheet-picking-list-${Date.now()}`);
        if (!previewWindow) {
            setFulfillmentNotice({
                type: "error",
                message: "Browser memblokir tab picking list. Izinkan pop-up untuk Finesheet lalu coba kembali.",
            });
            return;
        }

        previewWindow.opener = null;
        renderDocumentPreparation(
            previewWindow,
            "Menyiapkan picking list",
            "Daftar produk akan tampil otomatis di tab ini.",
        );
        updateDocumentPreparation(previewWindow, 15, "Mengumpulkan produk pesanan...");
        setPrintingPickingList(true);

        try {
            const response = await axios.post(
                "/api/orders/fulfillment/picking-list",
                { order_ids: orderIds },
                { responseType: "blob" },
            );
            updateDocumentPreparation(previewWindow, 100, "Picking list siap dibuka.");
            const disposition = response.headers["content-disposition"] || "";
            const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1]
                || `picking-list-${orderIds.length}-pesanan.pdf`;
            const pdf = new File([response.data], filename, { type: "application/pdf" });
            const documentUrl = URL.createObjectURL(pdf);
            await wait(350);
            previewWindow.location.replace(documentUrl);
            window.setTimeout(() => URL.revokeObjectURL(documentUrl), 5 * 60 * 1000);
            setFulfillmentNotice({ type: "success", message: "Picking list berhasil dibuka di tab baru." });
        } catch (error) {
            let message = error.response?.data?.message || "Picking list gagal disiapkan.";
            if (error.response?.data instanceof Blob) {
                try {
                    const payload = JSON.parse(await error.response.data.text());
                    message = payload.message || message;
                } catch {
                    // Keep the generic message for a non-JSON response.
                }
            }
            renderDocumentPreparationError(previewWindow, message);
            setFulfillmentNotice({ type: "error", message });
        } finally {
            setPrintingPickingList(false);
        }
    };

    const handleResetFilter = () => {
        setSearchQuery("");
        setSelectedFilterId("semua");
        setSelectedCancelCategory("all");
        setSelectedStoreIds([]);
        setSelectedPlatform("all");
        setSelectedShippingProcess("needs_processing");
        setSelectedShippingLabelPrintStatus("all");
    };

    const hasActiveFilter =
        Boolean(searchQuery) ||
        (selectedFilterId !== "semua" && selectedFilterId !== "all") ||
        (selectedFilterId === "batal" && selectedCancelCategory !== "all") ||
        selectedStoreIds.length > 0 ||
        selectedPlatform !== "all" ||
        (selectedFilterId === "perlu_dikirim" && selectedShippingProcess !== "needs_processing") ||
        (selectedFilterId === "perlu_dikirim" && selectedShippingProcess === "processed" && selectedShippingLabelPrintStatus !== "all");

    const selectedStoreOption = selectedStoreIds.length === 1
        ? data?.stores?.find((store) => String(store.id) === selectedStoreIds[0])
        : null;
    const selectedStoreLabel = selectedStoreIds.length === 0
        ? copy.allStores
        : selectedStoreOption?.store_name || copy.selectedStores(selectedStoreIds.length);
    const displayStores = selectedStoreIds.length === 1 && selectedStoreOption
        ? [selectedStoreOption]
        : [{
            id: "all",
            store_name: selectedStoreIds.length > 1 ? copy.selectedStores(selectedStoreIds.length) : table.allOrders,
            platform: null,
            isCombined: true,
        }];

    return (
        <AppLayout>
            <div className="min-h-screen min-w-full bg-slate-50 dark:bg-slate-900 transition-colors duration-300 py-2 px-1 sm:px-2">
                <div className="space-y-6 pb-20 animate-fade-in-up">
                    {/* Header */}
                    <div className="contents md:sticky md:top-0 md:z-20 md:flex md:flex-col md:gap-6 md:bg-slate-50 md:pb-2 md:pt-2 dark:md:bg-slate-900">
                        <div id="order-scroll-top-marker" className="flex flex-col gap-6 bg-slate-50 pb-2 pt-2 dark:bg-slate-900 md:contents">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                                <h1 className="text-2xl font-bold text-gray-800 dark:text-white tracking-tight">
                                    {copy.title}
                                </h1>
                                <p className="text-sm text-gray-500 dark:text-slate-400">
                                    {copy.description}
                                </p>
                            </div>

                            {/* Search and Store Filter */}
                            <div className="flex flex-col md:flex-row items-center gap-3 w-full md:w-auto">
                                {canManageManual && <button type="button" onClick={() => setManualModal({})} className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#304674] bg-white px-3 py-2 text-sm font-semibold text-[#304674] hover:bg-blue-50 md:w-auto dark:bg-slate-800 dark:text-white"><Plus size={16} /> {copy.manualOrder}</button>}
                                {canSyncOrders && <button
                                    onClick={handleSync}
                                    disabled={isSyncBusy}
                                    aria-busy={isSyncBusy}
                                    className="flex w-full md:w-auto items-center justify-center gap-2 px-4 py-2 bg-[#304674] hover:bg-[#243558] dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-70 whitespace-nowrap"
                                >
                                    <span
                                        className={`material-symbols-rounded text-[20px] ${isSyncBusy ? "animate-spin" : ""}`}
                                    >
                                        sync
                                    </span>
                                    {isSyncBusy
                                        ? copy.syncing : copy.sync}
                                </button>}
                                <div className="relative w-full md:w-64">
                                    <span className="material-symbols-rounded absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-lg">
                                        search
                                    </span>
                                    <input
                                        type="text"
                                        placeholder={copy.search}
                                        aria-label={copy.search}
                                        value={searchQuery}
                                        onChange={(e) =>
                                            setSearchQuery(e.target.value)
                                        }
                                        className="w-full bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200 py-2.5 pl-10 pr-4 rounded-xl focus:ring-[#304674] dark:focus:ring-blue-500 focus:border-[#304674] dark:focus:border-blue-500 shadow-sm text-sm transition-all outline-none"
                                    />
                                </div>
                                <FinesheetSelect
                                    multiple
                                    value={selectedStoreIds}
                                    onChange={setSelectedStoreIds}
                                    displayLabel={selectedStoreLabel}
                                    options={[
                                        { value: "all", label: copy.allStores, clearSelection: true, icon: "storefront", detail: copy.storeCount(data?.stores?.length || 0) },
                                        ...(data?.stores || []).map((store) => ({ value: String(store.id), label: store.store_name, detail: store.platform, icon: "store" })),
                                    ]}
                                    ariaLabel={copy.storeFilter}
                                    icon="storefront"
                                    className="w-full md:w-64"
                                    menuMinWidth={240}
                                />
                            </div>
                            </div>

                            <OrderSyncStatus
                                syncs={syncs}
                                recentlyCompleted={recentlyCompleted}
                            />
                        </div>

                        {/* Status Tabs */}
                        <div id="tour-filter-group" className="sticky top-0 z-20 mt-4 border-b border-gray-200 bg-slate-50 pt-4 lg:pt-0 dark:border-slate-700 dark:bg-slate-900 md:static md:z-auto md:mt-0 md:bg-transparent md:pt-0 dark:md:bg-transparent">
                            <div className="flex overflow-x-auto gap-4 pb-2 no-scrollbar">
                                {FILTER_GROUPS.map((group) => {
                                    const isActive = selectedFilterId === group.id;
                                    const count = group.id === "gagal_kirim"
                                        ? (data?.status_counts?.gagal_kirim || 0)
                                        : group.id === "return"
                                            ? (data?.status_counts?.return || 0)
                                            : group.statuses.reduce((sum, statusKey) => sum + (data?.status_counts?.[statusKey] || 0), 0);

                                    return (
                                        <button
                                            key={group.id}
                                            onClick={() => {
                                                resetActivePagination();
                                                setSelectedFilterId(group.id);
                                            }}
                                            className={`whitespace-nowrap pb-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${isActive
                                                ? "border-[#304674] dark:border-blue-500 text-[#304674] dark:text-blue-400"
                                                : "border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300"
                                                }`}
                                        >
                                            {copy.statuses[group.id]}
                                            {count > 0 && (group.id === "belum_bayar" || group.id === "perlu_dikirim" || group.id === "dikirim" || group.id === "gagal_kirim") && (
                                                <span
                                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${isActive
                                                        ? "bg-[#304674] text-white dark:bg-blue-500"
                                                        : "bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400"
                                                        }`}
                                                >
                                                    {count}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="grid min-w-0 grid-cols-1 items-start gap-2.5 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,26rem)] xl:gap-4">
                            <div className="min-w-0 space-y-2.5">
                                <div className="flex items-center gap-2 overflow-x-auto pt-4 lg:pt-0 pb-0.5 no-scrollbar">
                                    <span className="mr-1 shrink-0 text-xs font-semibold text-gray-400 dark:text-slate-500">
                                        {copy.platform}:
                                    </span>
                                    {PLATFORM_FILTERS.map((platform) => {
                                        const isActive = selectedPlatform === platform.id;
                                        const platformTheme = PLATFORM_CONFIG[platform.id];

                                        return (
                                            <button
                                                key={platform.id}
                                                type="button"
                                                aria-label={`${copy.platform}: ${platform.id === "all" ? common.all : platform.label}`}
                                                onClick={() => {
                                                    resetActivePagination();
                                                    setSelectedPlatform(platform.id);
                                                    if (platform.id !== "all") {
                                                        setSelectedStoreIds((current) => current.filter((id) => {
                                                            const store = data?.stores?.find((item) => String(item.id) === id);
                                                            return store?.platform === platform.id;
                                                        }));
                                                    }
                                                }}
                                                className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${isActive
                                                    ? "border-[#304674] bg-[#304674] text-white shadow-sm dark:border-blue-600 dark:bg-blue-600"
                                                    : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                                    }`}
                                            >
                                                {platformTheme?.icon && (
                                                    <span className="flex h-4 w-4 items-center justify-center overflow-hidden rounded-sm">
                                                        {platformTheme.icon}
                                                    </span>
                                                )}
                                                {platform.id === "all" ? common.all : platform.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                <AnimatePresence initial={false}>
                                    {selectedFilterId === "perlu_dikirim" && (
                                        <motion.div
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: "auto" }}
                                            exit={{ opacity: 0, height: 0 }}
                                            transition={{ duration: 0.15 }}
                                            className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar"
                                        >
                                            <span className="mr-1 shrink-0 text-xs font-semibold text-gray-400 dark:text-slate-500">
                                                {copy.status}:
                                            </span>
                                            {SHIPPING_PROCESS_FILTERS.map((filterId) => {
                                                const isActive = selectedShippingProcess === filterId;
                                                const count = data?.shipping_process_counts?.[filterId] || 0;

                                                return (
                                                    <button
                                                        key={filterId}
                                                        type="button"
                                                        onClick={() => {
                                                            resetActivePagination();
                                                            setSelectedShippingProcess(filterId);
                                                            if (filterId !== "processed") {
                                                                setSelectedShippingLabelPrintStatus("all");
                                                            }
                                                        }}
                                                        className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${isActive
                                                            ? "border-[#304674] bg-[#304674] text-white shadow-sm dark:border-blue-600 dark:bg-blue-600"
                                                            : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                                            }`}
                                                    >
                                                        {copy.shipping[filterId]}
                                                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${isActive
                                                            ? "bg-white/20 text-white"
                                                            : "bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-300"
                                                            }`}
                                                        >
                                                            {count}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </motion.div>
                                    )}
                                </AnimatePresence>

                                <AnimatePresence initial={false}>
                                    {selectedFilterId === "perlu_dikirim" && selectedShippingProcess === "processed" && (
                                        <motion.div
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: "auto" }}
                                            exit={{ opacity: 0, height: 0 }}
                                            transition={{ duration: 0.15 }}
                                            className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar"
                                        >
                                            <span className="mr-1 shrink-0 text-xs font-semibold text-gray-400 dark:text-slate-500">
                                                {copy.labelStatus}:
                                            </span>
                                            {SHIPPING_LABEL_PRINT_FILTERS.map((filterId) => {
                                                const isActive = selectedShippingLabelPrintStatus === filterId;
                                                const count = data?.shipping_label_print_counts?.[filterId] || 0;

                                                return (
                                                    <button
                                                        key={filterId}
                                                        type="button"
                                                        onClick={() => {
                                                            resetActivePagination();
                                                            setSelectedShippingLabelPrintStatus(filterId);
                                                        }}
                                                        className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${isActive
                                                            ? "border-[#304674] bg-[#304674] text-white shadow-sm dark:border-blue-600 dark:bg-blue-600"
                                                            : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                                            }`}
                                                    >
                                                        {copy.labels[filterId]}
                                                        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${isActive
                                                            ? "bg-white/20 text-white"
                                                            : "bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-300"
                                                            }`}
                                                        >
                                                            {count}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                            <FinesheetSelect
                                value={selectedSort}
                                options={sortOptions}
                                onChange={(value) => {
                                    try { localStorage.setItem(sortStorageKey, value); } catch { /* Storage may be blocked by browser policy. */ }
                                    resetActivePagination();
                                    setSelectedSort(value);
                                }}
                                icon="sort"
                                ariaLabel={copy.sort}
                                className="min-w-0 w-full"
                                compact
                                menuMinWidth={280}
                            />
                        </div>

                        {/* Sub-Filters for Pembatalan */}
                        <AnimatePresence>
                            {selectedFilterId === "batal" && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.15 }}
                                    className="flex items-center gap-2 pt-3 pb-1 overflow-x-auto no-scrollbar"
                                >
                                    <span className="text-xs font-semibold text-gray-400 dark:text-slate-500 mr-1 flex items-center gap-1">
                                        <span className="material-symbols-rounded text-[14px]">filter_list</span> {copy.cancelCategory}:
                                    </span>

                                    <button
                                        onClick={() => {
                                            resetActivePagination();
                                            setSelectedCancelCategory("all");
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${selectedCancelCategory === "all"
                                                ? "bg-[#304674] text-white dark:bg-blue-600 shadow-sm"
                                                : "bg-gray-100 dark:bg-slate-700/60 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
                                            }`}
                                    >
                                        {common.all}
                                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${selectedCancelCategory === "all"
                                                ? "bg-white/20 text-white"
                                                : "bg-gray-200 dark:bg-slate-600 text-gray-600 dark:text-slate-300"
                                            }`}>
                                            {data?.cancel_sub_counts?.all || 0}
                                        </span>
                                    </button>

                                    <button
                                        onClick={() => {
                                            resetActivePagination();
                                            setSelectedCancelCategory("SELLER_LATE_SHIPMENT");
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${selectedCancelCategory === "SELLER_LATE_SHIPMENT"
                                                ? "bg-[#304674] text-white dark:bg-blue-600 shadow-sm"
                                                : "bg-gray-100 dark:bg-slate-700/60 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
                                            }`}
                                    >
                                        {copy.lateSeller}
                                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${selectedCancelCategory === "SELLER_LATE_SHIPMENT"
                                                ? "bg-white/20 text-white"
                                                : "bg-gray-200 dark:bg-slate-600 text-gray-600 dark:text-slate-300"
                                            }`}>
                                            {data?.cancel_sub_counts?.SELLER_LATE_SHIPMENT || 0}
                                        </span>
                                    </button>

                                    <button
                                        onClick={() => {
                                            resetActivePagination();
                                            setSelectedCancelCategory("BUYER_SIDE");
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${selectedCancelCategory === "BUYER_SIDE"
                                                ? "bg-[#304674] text-white dark:bg-blue-600 shadow-sm"
                                                : "bg-gray-100 dark:bg-slate-700/60 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700"
                                            }`}
                                    >
                                        {copy.buyerSide}
                                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${selectedCancelCategory === "BUYER_SIDE"
                                                ? "bg-white/20 text-white"
                                                : "bg-gray-200 dark:bg-slate-600 text-gray-600 dark:text-slate-300"
                                            }`}>
                                            {data?.cancel_sub_counts?.BUYER_SIDE || 0}
                                        </span>
                                    </button>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>

                    {/* Order Content */}
                    {loading ? (
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
                            <SkeletonRow />
                            <SkeletonRow />
                            <SkeletonRow />
                        </div>
                    ) : !data?.stores?.length ? (
                        <OrderEmptyState
                            icon={Store}
                            title={copy.noStores}
                            detail={copy.connectHint}
                        >
                            {access.can("stores.view") && (
                                <a href="/stores" className={emptyOrderAction}>
                                    {access.can("stores.manage") ? copy.connect : copy.openStores}
                                </a>
                            )}
                        </OrderEmptyState>
                    ) : totalOrdersCount === 0 ? (
                        <OrderEmptyState
                            icon={searchQuery.trim() ? Search : PackageOpen}
                            title={hasActiveFilter ? copy.notFound : copy.empty}
                            detail={searchQuery.trim() ? (
                                <>{copy.noKeywordMatch} <strong className="font-semibold [overflow-wrap:anywhere]">&ldquo;{searchQuery.trim()}&rdquo;</strong>.</>
                            ) : selectedFilterId === "batal" && selectedCancelCategory === "SELLER_LATE_SHIPMENT" ? (
                                copy.noLateCancel
                            ) : selectedFilterId === "batal" && selectedCancelCategory === "BUYER_SIDE" ? (
                                copy.noBuyerCancel
                            ) : hasActiveFilter ? (
                                copy.noMatch
                            ) : (
                                copy.afterSync
                            )}
                        >
                            {hasActiveFilter ? (
                                <button type="button" onClick={handleResetFilter} className={emptyOrderAction}>
                                    <FilterX size={14} aria-hidden="true" />
                                    {searchQuery.trim() ? copy.resetSearch : copy.resetFilters}
                                </button>
                            ) : canSyncOrders && (
                                <button type="button" onClick={handleSync} disabled={isSyncBusy} aria-busy={isSyncBusy} className={emptyOrderAction}>
                                    <RefreshCw size={14} aria-hidden="true" className={isSyncBusy ? "motion-safe:animate-spin" : ""} />
                                    {isSyncBusy ? copy.syncing : copy.sync}
                                </button>
                            )}
                        </OrderEmptyState>
                    ) : (
                        displayStores.map((store) => {
                            const storeOrders = ordersByStore[store.id] || [];
                            if (storeOrders.length === 0) return null;

                            const paginationStateKey = store.isCombined
                                ? paginationKey
                                : String(store.id);

                            const totalOrders = Number(data?.pagination?.total ?? storeOrders.length);
                            const totalHpp = Number(data?.totals?.hpp_amount || 0);
                            const totalEscrow = Number(data?.totals?.escrow_amount || 0) + Number(data?.totals?.manual_revenue_amount || 0);
                            const totalProfit = Number(data?.totals?.profit_amount || 0);
                            const itemsPerPage = Number(data?.pagination?.per_page ?? requestedPerPage);
                            const totalPages = Math.max(Number(data?.pagination?.last_page ?? 1), 1);
                            const validPage = Number(data?.pagination?.current_page ?? requestedPage);
                            const paginatedOrders = storeOrders;

                            const theme = store.isCombined ? {
                                bg: "bg-slate-100 dark:bg-slate-700",
                                text: "text-[#304674] dark:text-blue-400",
                                icon: <span className="material-symbols-rounded text-[18px]">receipt_long</span>,
                            } : PLATFORM_CONFIG[store.platform] || {
                                bg: "bg-blue-50",
                                text: "text-blue-600",
                                icon: "?",
                            };

                            return (
                                <div
                                    key={store.id}
                                    id={store.isCombined || store.id === displayStores[0]?.id ? "tour-order-table" : undefined}
                                    className="bg-white dark:bg-slate-800 rounded-md shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden"
                                >
                                    {/* Store Header */}
                                    <div className="px-6 py-4 border-b border-gray-100 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-900/30 flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <div
                                                className={`w-8 h-8 rounded-lg ${theme.bg} ${theme.text} flex items-center justify-center font-bold text-lg border border-white dark:border-slate-600 shadow-sm`}
                                            >
                                                {theme.icon}
                                            </div>
                                            <h2 className="font-bold text-gray-800 dark:text-white">
                                                {store.store_name}
                                            </h2>
                                            {/* <span className="text-xs text-gray-400 dark:text-slate-500 font-mono hidden sm:inline">
                                                ID: {store.id}
                                            </span> */}
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="text-xs font-medium bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-300 px-2 py-1 rounded-md hidden sm:inline-block">
                                                {storeOrders.length} Orders
                                            </span>
                                            {!store.isCombined && canSyncOrders && (
                                                <button
                                                    onClick={() => handleSyncStore(store.id)}
                                                    disabled={isSyncBusy}
                                                    aria-busy={isSyncBusy}
                                                    className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#304674]/10 hover:bg-[#304674]/20 dark:bg-blue-600/20 dark:hover:bg-blue-600/30 text-[#304674] dark:text-blue-400 text-xs font-medium rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    <span className={`material-symbols-rounded text-[16px] ${isSyncBusy ? 'animate-spin' : ''}`}>sync</span>
                                                    {isSyncBusy ? copy.syncing : table.syncStore}
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Desktop Table */}
                                    <div tabIndex={0} role="region" aria-label={table.region} className={`${orderTableFocus} hidden overflow-x-auto overscroll-x-contain focus-visible:ring-inset md:block`}>
                                        <table className="w-full min-w-[680px] text-left text-sm">
                                            <thead className="border-b border-[#dce0e9] bg-[#f3f4f8] text-xs font-semibold text-[#38465f] dark:border-[#434b5f] dark:bg-[#2b3243] dark:text-[#e0e5f0]">
                                                <tr>
                                                    <th scope="col" className="w-12 px-3 py-3"><span className="sr-only">{table.select}</span>
                                                        {canBulk && hasFulfillmentTools && eligibleOrders.length > 0 && (
                                                            <input
                                                                type="checkbox"
                                                                checked={allEligibleSelected}
                                                                onChange={toggleAllEligible}
                                                                disabled={!eligibleOrders.length}
                                                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674] disabled:cursor-not-allowed disabled:opacity-40"
                                                                aria-label={table.selectEligible}
                                                            />
                                                        )}
                                                    </th>
                                                    <th scope="col" className="px-4 py-3">
                                                        {table.details}
                                                    </th>
                                                    <th scope="col" className="px-4 py-3">
                                                        {table.product}
                                                    </th>
                                                    <th scope="col" className="px-4 py-3">
                                                        {table.status}
                                                    </th>
                                                    <th scope="col" className="min-w-[11rem] px-4 py-3">
                                                        {table.logistics}
                                                    </th>
                                                    {canViewFinance && (
                                                        <>
                                                            <th scope="col" className="px-4 py-3 text-right">{table.cost}</th>
                                                            <th scope="col" className="px-4 py-3 text-right">{table.escrow}</th>
                                                            <th scope="col" className="px-4 py-3 text-right">{table.profit}</th>
                                                        </>
                                                    )}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {paginatedOrders.map(
                                                    (order) => (
                                                        <tr
                                                            key={order.id}
                                                            onClick={() => handleNavigateToDetail(order.id)}
                                                            className={`group relative cursor-pointer border-t border-[#dce4ee] transition-colors first:border-t-0 dark:border-[#3c4a60] ${selectedOrderIds.includes(order.id) ? "bg-[#eff4f8] dark:bg-[#263649]" : "hover:bg-[#f3f4f8] dark:hover:bg-[#2b3243]"}`}
                                                        >
                                                            <td className="px-4 py-3.5 align-top">
                                                                {canBulk && hasFulfillmentTools && (canSelectForFulfillment(order) || canPrintLabels) && (
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={selectedOrderIds.includes(order.id)}
                                                                        onChange={() => toggleOrderSelection(order)}
                                                                        onClick={(event) => event.stopPropagation()}
                                                                        disabled={!canSelectForFulfillment(order)}
                                                                        className="mb-3 block h-4 w-4 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674] disabled:cursor-not-allowed disabled:opacity-30"
                                                                        aria-label={`${table.select} ${order.order_sn}`}
                                                                    />
                                                                )}
                                                            </td>
                                                            <td className="px-4 py-3.5 align-top">
                                                                <button onClick={(e) => handleCopySn(e, order.order_sn)} className="font-bold text-[#304674] dark:text-blue-400 font-mono hover:text-[#233355] dark:hover:text-blue-300 transition-colors inline-flex items-center gap-1">
                                                                    {order.order_sn}
                                                                    {copiedSn === order.order_sn ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                                                                </button>
                                                                <div className="text-xs text-gray-400 dark:text-slate-500 mt-1" title={showingShippingDeadline ? table.deadline : table.orderTime}>
                                                                    {orderDateLabel(order)}
                                                                </div>
                                                                {store.isCombined && (
                                                                    <div className="mt-2 flex max-w-48 flex-wrap items-center gap-x-2 gap-y-1.5 text-[10px] font-medium text-gray-500 dark:text-slate-400">
                                                                        <span className="truncate">{order.store_name || table.store}</span>
                                                                        <span className="font-semibold text-[#304674] dark:text-[#dbeaf8]">
                                                                            {order.platform === "Tiktokshop" ? "TikTok Shop" : order.platform}
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="min-w-[12rem] px-4 py-3.5 align-top">
                                                                <OrderProducts order={order} />
                                                            </td>
                                                            <td className="min-w-[9rem] px-4 py-3.5 align-top">
                                                                <div className="flex max-w-56 flex-wrap items-start gap-x-2 gap-y-1.5">
                                                                    <StatusBadge
                                                                        status={
                                                                            order.order_status
                                                                        }
                                                                    />
                                                                    {order.platform === "Manual" && <ManualOrderMeta order={order} canManage={canManageManual} onManage={setManualModal} />}
                                                                    {order.is_affiliate && (
                                                                        <AffiliateBadge percentage={order.affiliate_percentage} />
                                                                    )}
                                                                    {order.returns && order.returns.length > 0 && (
                                                                        <ReturnStatusBadge
                                                                            status={order.returns[0].normalized_status}
                                                                            platformStatus={order.returns[0].platform_status}
                                                                        />
                                                                    )}
                                                                    {order.normalized_cancel_category && ['CANCEL', 'CANCELLED', 'IN_CANCEL'].includes(order.order_status) && !order.packages?.some(p => p.normalized_logistics_status === 'DELIVERY_FAILED') && (
                                                                        <OrderTableBadge
                                                                            tone="sand"
                                                                            title={order.cancel_reason ? `${table.reason}: ${order.cancel_reason}` : ''}
                                                                        >
                                                                            {order.normalized_cancel_category === 'SELLER_LATE_SHIPMENT' && copy.lateSeller}
                                                                            {order.normalized_cancel_category === 'BUYER_SIDE' && copy.buyerSide}
                                                                            {order.normalized_cancel_category === 'UNKNOWN' && (order.cancel_reason || table.otherReason)}
                                                                        </OrderTableBadge>
                                                                    )}
                                                                    {order.packages?.some(p => p.normalized_logistics_status === 'DELIVERY_FAILED') && (
                                                                        <OrderTableBadge tone="rose">{copy.statuses.gagal_kirim}</OrderTableBadge>
                                                                    )}
                                                                    {isPickingListMode && order.fulfillment?.label_printed && (
                                                                        <PrintedLabelBadge printedAt={order.fulfillment.label_printed_at} />
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-3.5 align-top">
                                                                <OrderLogistics order={order} />
                                                                {hasFulfillmentTools && canSelectForFulfillment(order) && (
                                                                <div className={`absolute right-2.5 z-20 ${order.products?.length > 1 ? "top-2.5" : "top-1/2 -translate-y-1/2"}`}>
                                                                    <FulfillmentRowActions
                                                                        order={order}
                                                                        canArrange={canArrangeShipping}
                                                                        canPrint={canPrintLabels}
                                                                        canManageSettings={canManageFulfillmentSettings}
                                                                        onArrange={(id) => beginArrange([id])}
                                                                        onArrangeAndPrint={(id) => beginArrange([id], true)}
                                                                        onPrint={(id) => printLabels([id])}
                                                                        onChangePrintStatus={updatePrintStatus}
                                                                    />
                                                                </div>
                                                                )}
                                                            </td>
                                                            {canViewFinance && (
                                                                <>
                                                                    <td className="px-4 py-3.5 align-top text-right tabular-nums font-semibold text-gray-700 dark:text-slate-200">
                                                                        {formatRp(order.hpp_amount)}
                                                                        {order.has_missing_hpp && (
                                                                            <p className="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">{table.noCost}</p>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-4 py-3.5 align-top text-right tabular-nums font-semibold text-[#304674] dark:text-blue-400">
                                                                        {order.platform === "Manual" ? <><span>{formatRp(order.revenue_amount)}</span><small className="block text-[10px] font-normal text-gray-500">{table.manualRevenue}</small></> : formatRp(order.escrow_amount)}
                                                                    </td>
                                                                    <td className="px-4 py-3.5 align-top text-right tabular-nums">
                                                                        <p className={`font-bold ${Number(order.profit_amount || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                                                            {formatRp(order.profit_amount)}
                                                                        </p>
                                                                        {order.has_missing_hpp && (
                                                                            <HppWarning className="ml-auto max-w-48 justify-end text-left" />
                                                                        )}
                                                                    </td>
                                                                </>
                                                            )}
                                                        </tr>
                                                    ),
                                                )}
                                            </tbody>
                                            <tfoot className="border-t border-[#d5e0eb] bg-[#eff4f8] tabular-nums dark:border-[#344b63] dark:bg-[#263649]">
                                                {canViewFinance && (
                                                <tr>
                                                    <td
                                                        colSpan={5}
                                                        className="px-6 py-3 font-bold text-gray-500 dark:text-slate-400 text-right"
                                                    >
                                                        {table.pageTotal}:
                                                    </td>
                                                    <td className="px-6 py-3 font-bold text-gray-800 dark:text-white text-right">
                                                        {formatRp(totalHpp)}
                                                    </td>
                                                    <td className="px-6 py-3 font-bold text-[#304674] dark:text-blue-400 text-right">
                                                        {formatRp(totalEscrow)}
                                                    </td>
                                                    <td className={`px-6 py-3 text-right font-bold ${totalProfit < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                                        {formatRp(totalProfit)}
                                                    </td>
                                                </tr>
                                                )}
                                                {selectedFilterId === 'dikirim' && (
                                                    <tr>
                                                        <td colSpan={canViewFinance ? 8 : 5} className="px-6 py-3 text-right">
                                                            <label className="inline-flex items-center cursor-pointer">
                                                                <input
                                                                    type="checkbox"
                                                                    className="form-checkbox h-4 w-4 text-[#304674] dark:text-blue-500 rounded border-gray-300 dark:border-slate-600 focus:ring-[#304674] dark:focus:ring-blue-500 bg-white dark:bg-slate-800 transition duration-150 ease-in-out cursor-pointer"
                                                                    checked={excludeReturns}
                                                                    onChange={(e) => setExcludeReturns(e.target.checked)}
                                                                />
                                                                <span className="ml-2 text-xs text-gray-500 dark:text-slate-400 font-medium">
                                                                    {table.excludeReturns}
                                                                </span>
                                                            </label>
                                                        </td>
                                                    </tr>
                                                )}
                                            </tfoot>
                                        </table>
                                    </div>

                                    {/* Mobile Cards */}
                                    <div className="space-y-3 bg-[#f3f4f8] p-3 dark:bg-[#2b3243] md:hidden">
                                        {paginatedOrders.map((order) => {
                                            return (
                                                <div
                                                    key={order.id}
                                                    onClick={() => handleNavigateToDetail(order.id)}
                                                    className="tour-order-mobile-card relative min-w-0 cursor-pointer rounded-xl border border-[#dce0e9] bg-white p-3.5 dark:border-[#434b5f] dark:bg-slate-800"
                                                >
                                                    <div className="flex justify-between items-start mb-3 gap-2">
                                                        {canBulk && hasFulfillmentTools && canSelectForFulfillment(order) && (
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedOrderIds.includes(order.id)}
                                                                onChange={() => toggleOrderSelection(order)}
                                                                onClick={(event) => event.stopPropagation()}
                                                                disabled={!canSelectForFulfillment(order)}
                                                                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-[#304674] focus:ring-[#304674] disabled:cursor-not-allowed disabled:opacity-30"
                                                                aria-label={`${table.select} ${order.order_sn}`}
                                                            />
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            <div className="mb-1 flex flex-col items-start gap-2">
                                                                <button onClick={(e) => handleCopySn(e, order.order_sn)} className="font-mono text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 inline-flex items-center gap-0.5 min-w-0 truncate">
                                                                    <span className="truncate">#{order.order_sn}</span>
                                                                    {copiedSn === order.order_sn ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                                                                </button>
                                                                <div className="flex max-w-56 flex-wrap items-start gap-x-2 gap-y-1.5">
                                                                    <StatusBadge
                                                                        status={
                                                                            order.order_status
                                                                        }
                                                                    />
                                                                    {order.platform === "Manual" && <ManualOrderMeta order={order} canManage={canManageManual} onManage={setManualModal} />}
                                                                    {order.is_affiliate && (
                                                                        <AffiliateBadge percentage={order.affiliate_percentage} />
                                                                    )}
                                                                    {order.returns && order.returns.length > 0 && (
                                                                        <ReturnStatusBadge
                                                                            status={order.returns[0].normalized_status}
                                                                            platformStatus={order.returns[0].platform_status}
                                                                        />
                                                                    )}
                                                                    {order.normalized_cancel_category && ['CANCEL', 'CANCELLED', 'IN_CANCEL'].includes(order.order_status) && !order.packages?.some(p => p.normalized_logistics_status === 'DELIVERY_FAILED') && (
                                                                        <OrderTableBadge tone="sand"
                                                                            title={order.cancel_reason ? `${table.reason}: ${order.cancel_reason}` : ''}
                                                                        >
                                                                            {order.normalized_cancel_category === 'SELLER_LATE_SHIPMENT' && copy.lateSeller}
                                                                            {order.normalized_cancel_category === 'BUYER_SIDE' && copy.buyerSide}
                                                                            {order.normalized_cancel_category === 'UNKNOWN' && (order.cancel_reason || table.otherReason)}
                                                                        </OrderTableBadge>
                                                                    )}
                                                                    {order.packages?.some(p => p.normalized_logistics_status === 'DELIVERY_FAILED') && (
                                                                        <OrderTableBadge tone="rose">{copy.statuses.gagal_kirim}</OrderTableBadge>
                                                                    )}
                                                                    {isPickingListMode && order.fulfillment?.label_printed && (
                                                                        <PrintedLabelBadge printedAt={order.fulfillment.label_printed_at} />
                                                                    )}
                                                                </div>
                                                                <OrderLogistics order={order} compact />
                                                            </div>
                                                            <p className="text-xs text-gray-400 dark:text-slate-500 mt-2">
                                                                {orderDateLabel(order)}
                                                            </p>
                                                            {store.isCombined && (
                                                                <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-[10px] font-medium text-gray-500 dark:text-slate-400">
                                                                    <span className="truncate">{order.store_name || table.store}</span>
                                                                    <span className="font-semibold text-[#304674] dark:text-[#dbeaf8]">
                                                                        {order.platform === "Tiktokshop" ? "TikTok Shop" : order.platform}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {canViewFinance && (
                                                    <div className="mb-3 grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
                                                        <div className={orderMoneyTile}>
                                                            <p className="text-[10px] font-semibold uppercase text-gray-400 dark:text-slate-500">{table.cost}</p>
                                                            <p className="mt-0.5 break-words text-xs font-bold tabular-nums text-gray-700 dark:text-slate-200">
                                                                {formatRp(order.hpp_amount)}
                                                            </p>
                                                        </div>
                                                        <div className={orderMoneyTile}>
                                                            <p className="text-[10px] font-semibold uppercase text-gray-400 dark:text-slate-500">{order.platform === "Manual" ? table.manualRevenue : table.escrow}</p>
                                                            <p className="mt-0.5 break-words text-xs font-bold tabular-nums text-[#304674] dark:text-blue-400">
                                                                {formatRp(order.platform === "Manual" ? order.revenue_amount : order.escrow_amount)}
                                                            </p>
                                                        </div>
                                                        <div className="col-span-2 min-w-0 rounded-lg bg-[#eff4f8] px-2.5 py-2 dark:bg-[#263649] min-[400px]:col-span-1">
                                                            <p className="text-[10px] font-semibold uppercase text-gray-400 dark:text-slate-500">{table.profit}</p>
                                                            <p className={`mt-0.5 break-words text-xs font-bold tabular-nums ${Number(order.profit_amount || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                                                {formatRp(order.profit_amount)}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    )}
                                                    {canViewFinance && order.has_missing_hpp && (
                                                        <HppWarning className="mb-3" />
                                                    )}

                                                    {hasFulfillmentTools && order.platform !== "Manual" && (canSelectForFulfillment(order) || canPrintLabels) && (
                                                        <div className="mb-3">
                                                            <FulfillmentRowActions
                                                                order={order}
                                                                canArrange={canArrangeShipping}
                                                                canPrint={canPrintLabels}
                                                                canManageSettings={canManageFulfillmentSettings}
                                                                onArrange={(id) => beginArrange([id])}
                                                                onArrangeAndPrint={(id) => beginArrange([id], true)}
                                                                onPrint={(id) => printLabels([id])}
                                                                onChangePrintStatus={updatePrintStatus}
                                                                compact
                                                            />
                                                        </div>
                                                    )}

                                                    <div className="rounded-lg border border-[#dce0e9] bg-[#f9fafc] p-2.5 dark:border-[#434b5f] dark:bg-[#2b3243]">
                                                        <OrderProducts order={order} />
                                                        {order.order_selling_price != null && (
                                                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#dce0e9] pt-2 text-xs font-semibold tabular-nums text-slate-700 dark:border-[#434b5f] dark:text-slate-200">
                                                                <span>{table.totalSales}</span>
                                                                <span>{formatRp(order.order_selling_price)}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}

                                        {canViewFinance && (
                                        <div className="overflow-hidden rounded-xl border border-[#d5e0eb] bg-[#eff4f8] dark:border-[#344b63] dark:bg-[#263649]">
                                            <div className="grid grid-cols-3 divide-x divide-gray-100 dark:divide-slate-700">
                                                <div className="min-w-0 px-2.5 py-2.5">
                                                    <p className="text-[10px] font-semibold uppercase text-gray-400 dark:text-slate-500">{table.pageCost}</p>
                                                    <p className="mt-1 break-words text-xs font-bold tabular-nums text-gray-800 dark:text-white">{formatRp(totalHpp)}</p>
                                                </div>
                                                <div className="min-w-0 px-2.5 py-2.5">
                                                    <p className="text-[10px] font-semibold uppercase text-gray-400 dark:text-slate-500">{table.pageEscrow}</p>
                                                    <p className="mt-1 break-words text-xs font-bold tabular-nums text-[#304674] dark:text-blue-400">{formatRp(totalEscrow)}</p>
                                                </div>
                                                <div className="min-w-0 px-2.5 py-2.5">
                                                    <p className="text-[10px] font-semibold uppercase text-gray-400 dark:text-slate-500">{table.pageProfit}</p>
                                                    <p className={`mt-1 break-words text-xs font-bold tabular-nums ${totalProfit < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatRp(totalProfit)}</p>
                                                </div>
                                            </div>
                                        </div>
                                        )}
                                    </div>

                                    {/* Pagination Controls */}
                                    <div className="px-6 py-4 border-t border-gray-100 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                                            <div className="flex items-center gap-1">
                                                <span className="text-sm text-gray-500 dark:text-slate-400">
                                                    {table.perPage}:
                                                </span>
                                                <FinesheetSelect
                                                    value={itemsPerPage}
                                                    options={[10, 30, 50, 100].map((value) => ({ value, label: table.pageSize(value) }))}
                                                    ariaLabel={table.perPage}
                                                    icon="format_list_numbered"
                                                    compact
                                                    className="w-44"
                                                    menuMinWidth={144}
                                                    onChange={(val) => {
                                                        setLimitByStore(
                                                            (prev) => ({
                                                                ...prev,
                                                                [paginationStateKey]: val,
                                                            }),
                                                        );
                                                        setPageByStore(
                                                            (prev) => ({
                                                                ...prev,
                                                                [paginationStateKey]: 1,
                                                            }),
                                                        );
                                                    }}
                                                />
                                            </div>
                                            <span className="text-sm text-gray-500 dark:text-slate-400">
                                                {table.range(count.format(data?.pagination?.from ?? 0), count.format(data?.pagination?.to ?? 0), count.format(totalOrders))}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() =>
                                                    setPageByStore((p) => ({
                                                        ...p,
                                                        [paginationStateKey]:
                                                            validPage - 1,
                                                    }))
                                                }
                                                disabled={validPage === 1}
                                                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                            >
                                                <span className="material-symbols-rounded text-xl">
                                                    chevron_left
                                                </span>
                                            </button>
                                            <span className="text-sm font-medium text-gray-700 dark:text-slate-300 min-w-[60px] text-center">
                                                {validPage} / {totalPages}
                                            </span>
                                            <button
                                                onClick={() =>
                                                    setPageByStore((p) => ({
                                                        ...p,
                                                        [paginationStateKey]:
                                                            validPage + 1,
                                                    }))
                                                }
                                                disabled={
                                                    validPage === totalPages
                                                }
                                                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                            >
                                                <span className="material-symbols-rounded text-xl">
                                                    chevron_right
                                                </span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {typeof document !== "undefined" && createPortal(
                <>
                    <AnimatePresence>
                        {fulfillmentNotice && (
                            <motion.div
                                initial={{ opacity: 0, y: 16 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 12 }}
                                className={`fixed left-4 right-4 z-[440] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg sm:left-auto sm:right-5 ${selectedOrderIds.length ? "bottom-28 sm:bottom-24" : "bottom-5"} ${fulfillmentNotice.type === "error" ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200" : fulfillmentNotice.type === "warning" ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200" : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"}`}
                            >
                                <span className="font-medium">{fulfillmentNotice.message}</span>
                                <button type="button" onClick={() => setFulfillmentNotice(null)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-black/5" aria-label="Tutup pemberitahuan">
                                    <span className="material-symbols-rounded text-[18px]">close</span>
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <AnimatePresence>
                        {canBulk && hasFulfillmentTools && selectedOrderIds.length > 0 && (
                            <motion.div
                                initial={{ opacity: 0, y: 28, x: "-50%" }}
                                animate={{ opacity: 1, y: 0, x: "-50%" }}
                                exit={{ opacity: 0, y: 24, x: "-50%" }}
                                transition={{ duration: 0.18, ease: "easeOut" }}
                                className="fixed bottom-4 left-1/2 z-[450] w-[calc(100%-1.5rem)] max-w-4xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_18px_48px_rgba(15,23,42,0.22)] dark:border-slate-600 dark:bg-slate-800"
                            >
                                <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                                    <div className="flex items-center justify-between gap-4 sm:justify-start">
                                        <div className="flex items-center gap-3">
                                            <button type="button" onClick={clearSelectedOrders} className="flex h-8 w-8 items-center justify-center rounded-md bg-[#394670] text-white hover:bg-[#2b3556]" title="Batalkan pilihan">
                                                <span className="material-symbols-rounded text-[18px]">remove</span>
                                            </button>
                                            <div>
                                                <p className="text-sm font-bold text-slate-900 dark:text-white">{selectedOrderIds.length} dipilih</p>
                                                <p className="hidden text-[11px] text-slate-400 sm:block">Pilih aksi yang tersedia untuk pesanan ini.</p>
                                            </div>
                                        </div>
                                        <button type="button" onClick={toggleAllEligible} className="text-xs font-semibold text-[#394670] hover:underline dark:text-blue-300">
                                            {allEligibleSelected ? "Batalkan semua" : `Pilih semua (${eligibleOrders.length})`}
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
                                        {isNeedsProcessingMode && canPrintLabels && selectedArrangeIds.length > 0 && (
                                            <button
                                                type="button"
                                                disabled={!selectedArrangeIds.length}
                                                onClick={() => beginArrange(selectedArrangeIds, true)}
                                                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-[#394670] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2b3556] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-700"
                                            >
                                                <span className="material-symbols-rounded text-[18px]">local_shipping</span>
                                                Atur Pengiriman + Cetak Resi{selectedArrangeIds.length ? ` (${selectedArrangeIds.length})` : ""}
                                            </button>
                                        )}
                                        {selectedArrangeIds.length > 0 && (
                                            <button
                                                type="button"
                                                disabled={!selectedArrangeIds.length}
                                                onClick={() => beginArrange(selectedArrangeIds)}
                                                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:text-slate-300 ${isNeedsProcessingMode && canPrintLabels
                                                    ? "border border-slate-200 bg-white text-slate-700 hover:border-[#304674] hover:text-[#304674] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-400 dark:hover:text-blue-300"
                                                    : "bg-[#394670] text-white hover:bg-[#2b3556] disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-700"
                                                }`}
                                            >
                                                <span className="material-symbols-rounded text-[18px]">local_shipping</span>
                                                Atur Pengiriman{selectedArrangeIds.length ? ` (${selectedArrangeIds.length})` : ""}
                                            </button>
                                        )}
                                        {selectedPickingListIds.length > 0 && (
                                            <button
                                                type="button"
                                                disabled={printingPickingList}
                                                onClick={() => printPickingList(selectedPickingListIds)}
                                                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:border-[#304674] hover:text-[#304674] disabled:cursor-not-allowed disabled:text-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-400 dark:hover:text-blue-300"
                                            >
                                                <span className={`material-symbols-rounded text-[18px] ${printingPickingList ? "animate-spin" : ""}`}>
                                                    {printingPickingList ? "progress_activity" : "checklist"}
                                                </span>
                                                {printingPickingList ? "Menyiapkan..." : `Picking list (${selectedPickingListIds.length})`}
                                            </button>
                                        )}
                                        {selectedPrintIds.length > 0 && (
                                            <button
                                                type="button"
                                                disabled={!selectedPrintIds.length || printingLabels}
                                                onClick={() => printLabels(selectedPrintIds)}
                                                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600 dark:disabled:text-slate-500"
                                            >
                                                <span className={`material-symbols-rounded text-[18px] ${printingLabels ? "animate-spin" : ""}`}>
                                                    {printingLabels ? "progress_activity" : "print"}
                                                </span>
                                                {printingLabels ? "Menyiapkan..." : `Cetak resi (${selectedPrintIds.length})`}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </>,
                document.body,
            )}

            <style>{`
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
                @keyframes fadeInUp {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .animate-fade-in-up { animation: fadeInUp 0.4s ease-out forwards; }
            `}</style>
            <OnboardingTour
                steps={ORDER_TOUR_STEPS}
                isOpen={tour.isOpen}
                currentStep={tour.currentStep}
                onNext={tour.next}
                onPrev={tour.prev}
                onSkip={tour.skip}
                onFinish={tour.finish}
                onStart={tour.start}
            />
            <FulfillmentModal
                state={fulfillmentModal}
                busy={fulfillmentBusy}
                onClose={() => !fulfillmentBusy && setFulfillmentModal(null)}
                onSubmit={submitArrange}
            />
            <ScrollToTopButton markerId="order-scroll-top-marker" />
            {manualModal && <ManualOrderModal order={manualModal.id ? manualModal : null} onClose={closeManualModal} onSaved={() => {
                const wasNew = !manualModal.id;
                setManualModal(null);
                if (wasNew) {
                    setSelectedPlatform("Manual"); setSelectedStoreIds([]); setSelectedFilterId("perlu_dikirim"); setSelectedShippingProcess("processed"); setSelectedShippingLabelPrintStatus("all"); setSearchQuery(""); resetActivePagination();
                }
                fetchDataRef.current?.(true);
            }} />}
        </AppLayout>
    );
}
