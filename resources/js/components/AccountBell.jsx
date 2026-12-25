import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, Check, CheckCheck, Store, Wallet, X } from "lucide-react";
import axios from "axios";
import { useLanguage } from "../localization/LanguageContext";
import { navigate } from "../navigation";

const endpoint = "/api/account-notifications";
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]";

export default function AccountBell() {
    const { language, text: { storeWarning } } = useLanguage();
    const t = (id, en) => language === "en" ? en : id;
    const [items, setItems] = useState([]);
    const [open, setOpen] = useState(false);
    const [popup, setPopup] = useState(null);
    const [error, setError] = useState(false);
    const [marking, setMarking] = useState(false);
    const trigger = useRef(null);
    const panel = useRef(null);
    const unread = items.filter(item => !item.read).length;
    const due = popup?.preview ? popup : items.find(item => item.id === popup && !item.read);
    const title = t("Notifikasi", "Notifications");

    useEffect(() => {
        const controller = new AbortController();
        let fetching = false;
        async function refresh() {
            if (document.hidden || fetching) return;
            fetching = true;
            try {
                const { data } = await axios.get(endpoint, { signal: controller.signal });
                if (!Array.isArray(data)) return;
                const preview = data.find(item => item.preview);
                setItems(data.filter(item => !item.preview));
                if (preview) setPopup(preview);
                setError(false);
                const reminder = data.find(item => item.popup);
                if (!preview && reminder && window.location.pathname !== "/subscription") {
                    const response = await axios.patch(endpoint + "/" + reminder.id, { action: "popup" }, { signal: controller.signal });
                    if (response.data.claimed) setPopup(reminder.id);
                }
            } catch {
                if (!controller.signal.aborted) setError(true);
            } finally {
                fetching = false;
            }
        }
        refresh();
        const timer = setInterval(refresh, 60000);
        document.addEventListener("visibilitychange", refresh);
        return () => {
            controller.abort();
            clearInterval(timer);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        const close = event => {
            if (event.key === "Escape") {
                setOpen(false);
                trigger.current?.focus();
            } else if (event.type === "pointerdown" && !panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("pointerdown", close);
        document.addEventListener("keydown", close);
        return () => {
            document.removeEventListener("pointerdown", close);
            document.removeEventListener("keydown", close);
        };
    }, [open]);

    async function markRead(item) {
        const ids = item ? [item.id] : items.filter(row => !row.read).map(row => row.id);
        if (marking || !ids.length) return;
        setMarking(true);
        try {
            if (item) await axios.patch(endpoint + "/" + item.id, { action: "read" });
            else await axios.patch(endpoint + "/read-all", { ids });
            setItems(previous => previous.map(row => ids.includes(row.id) ? { ...row, read: true } : row));
            setError(false);
        } catch {
            setError(true);
        } finally {
            setMarking(false);
        }
    }

    async function visit(item) {
        if (!item.preview && !item.read) await markRead(item);
        setOpen(false);
        setPopup(null);
        navigate(item.type === "payment" ? "/subscription" : "/stores");
    }

    function paymentText(item) {
        const amount = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(item.amount);
        const date = new Date(item.deadline + "T00:00:00Z").toLocaleDateString(language === "en" ? "en-GB" : "id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
        return <span className="block text-xs leading-relaxed">{amount} · {t("Batas pembayaran", "Due")} {date}</span>;
    }

    return <>
        <button ref={trigger} type="button" aria-label={title + (unread ? " (" + unread + ")" : "")} aria-expanded={open}
            onClick={() => { setOpen(!open); setPopup(null); }}
            className={`relative grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:size-9 ${focus}`}>
            <Bell size={19} />
            {unread > 0 && <span className={`absolute -right-0.5 -top-0.5 grid place-items-center rounded-full bg-red-600 font-bold tabular-nums leading-none text-white ${unread > 99 ? "size-6 text-[9px]" : "size-[18px] text-[10px]"}`}>
                {unread > 99 ? "99+" : unread}
            </span>}
        </button>
        {open && createPortal(
            <section data-account-alert ref={panel} aria-label={title} className="fixed inset-x-3 top-[4.5rem] z-[9998] mx-auto max-h-[70dvh] max-w-sm overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900 sm:left-auto sm:right-6 sm:top-16 sm:w-96">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
                    <h2 className="text-sm font-bold text-[#304674] dark:text-[#dbeaf8]">{title}</h2>
                    {unread > 0 && <button type="button" disabled={marking} onClick={() => markRead()}
                        className={`ml-auto mr-2 inline-flex items-center gap-1 rounded px-1 py-2 text-xs font-semibold text-[#304674] disabled:opacity-60 dark:text-[#dbeaf8] ${focus}`}>
                        <CheckCheck size={15} />{t("Tandai semua dibaca", "Mark all as read")}
                    </button>}
                    <button type="button" aria-label={t("Tutup notifikasi", "Close notifications")} onClick={() => setOpen(false)} className={`p-1 text-slate-500 dark:text-slate-300 ${focus}`}><X size={16} /></button>
                </div>
                {error && <p className="p-4 text-xs text-red-700 dark:text-red-300">{t("Notifikasi belum bisa dimuat.", "Notifications unavailable.")}</p>}
                {!error && !items.length && <p className="p-4 text-sm text-slate-500 dark:text-slate-400">{t("Belum ada notifikasi.", "No notifications.")}</p>}
                {items.map(item => <div key={item.id} className={`flex items-center border-b border-slate-100 pr-3 dark:border-slate-800 ${item.read ? "" : "bg-[#eff4f8] dark:bg-[#263649]"}`}>
                    <button type="button" onClick={() => visit(item)}
                        className={`flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 pr-2 text-left text-slate-600 hover:text-[#304674] dark:text-slate-300 dark:hover:text-white ${focus}`}>
                    {item.type === "payment" ? <Wallet size={18} className="mt-0.5 shrink-0" /> : <Store size={18} className="mt-0.5 shrink-0" />}
                    <span className="min-w-0 flex-1 break-words">
                        <span className="mb-1 block text-sm font-semibold text-[#304674] dark:text-[#dbeaf8]">
                            {item.type === "store" ? storeWarning.title : item.overdue ? t("Pembayaran melewati tenggat", "Payment overdue") : t("Pembayaran paket", "Plan payment") + " " + item.plan}
                        </span>
                        {item.type === "store" ? <span className="text-xs">{item.store} · {storeWarning.detail}</span> : paymentText(item)}
                    </span>
                    </button>
                    {!item.read && <button type="button" disabled={marking} onClick={() => markRead(item)}
                        aria-label={t("Tandai sudah dibaca", "Mark as read")} title={t("Tandai sudah dibaca", "Mark as read")}
                        className={`grid size-9 shrink-0 place-items-center rounded-lg text-[#304674] hover:bg-[#dbe6f1] disabled:opacity-60 dark:text-[#dbeaf8] dark:hover:bg-[#344b63] ${focus}`}>
                        <Check size={17} />
                    </button>}
                </div>)}
            </section>, document.body)}
        {due && !open && createPortal(
            <aside data-account-alert role="status" className="fixed inset-x-3 top-[4.5rem] z-[9998] mx-auto max-w-[22rem] rounded-xl border border-[#e7dccb] bg-[#f8f4ec] p-3.5 text-[#604d37] shadow-md dark:border-[#5b4b3b] dark:bg-[#39332b] dark:text-[#f2e6d3] sm:left-auto sm:right-6 sm:top-16 sm:w-[22rem]">
                <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold leading-snug">{due.overdue
                        ? t("Masa tenggang berakhir. Lunasi tagihan untuk memulihkan paket Anda.", "Grace period ended. Pay to restore your plan.")
                        : t("Lunasi tagihan sebelum tenggat agar paket Anda tidak turun ke Free.", "Pay by the due date to keep your plan.")}</p>
                    <button type="button" aria-label={t("Tutup pengingat", "Close reminder")} onClick={() => setPopup(null)} className={`shrink-0 rounded p-1 ${focus}`}><X size={16} /></button>
                </div>
                {due.preview && <p className="mt-1 text-xs font-semibold">{t("Pratinjau pengingat H-3", "3-day reminder preview")}</p>}
                <div className="mt-1">{paymentText(due)}</div>
                <button type="button" className={`mt-2 rounded text-xs font-semibold text-[#304674] dark:text-[#dbeaf8] ${focus}`} onClick={() => visit(due)}>{t("Lihat Langganan", "View subscription")}</button>
            </aside>, document.body)}
    </>;
}
