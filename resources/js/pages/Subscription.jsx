import { useAccess } from "../contexts/AccessContext";
import { useEffect, useState } from "react";
import axios from "axios";
import { CalendarDays, ShieldCheck } from "lucide-react";
import PaymentHistory from "../components/PaymentHistory";
import EmbeddedSnap from "../components/EmbeddedSnap";
import ModalOverlay from "../components/ui/ModalOverlay";
import AppLayout from "../../views/components/layouts/AppLayout";
import FinesheetSelect from "../components/ui/FinesheetSelect";
import { useLanguage } from "../localization/LanguageContext";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
function formatDate(value, inclusiveEnd = false) {
    const date = new Date(value.slice(0, 10));
    if (inclusiveEnd) date.setUTCDate(date.getUTCDate() - 1);
    return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
const panel = "space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900";
const heading = "text-lg font-bold text-[#304674] dark:text-[#dbeaf8]";
const button = "rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#25395f] focus-visible:ring-2 focus-visible:ring-[#6b92b2] disabled:opacity-50";

export default function Subscription() {
    const access = useAccess();
    const { language, text } = useLanguage();
    const t = (id, en) => language === "en" ? en : id;
    const [data, setData] = useState(null);
    const [plan, setPlan] = useState("business");
    const [period, setPeriod] = useState("monthly");
    const [code, setCode] = useState("");
    const [quote, setQuote] = useState(null);
    const [busy, setBusy] = useState(false);
    const [showSnap, setShowSnap] = useState(false);
    const [confirmCancel, setConfirmCancel] = useState(false);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        axios.get("/api/subscription", { signal: controller.signal })
            .then(response => setData(response.data))
            .catch(() => {
                if (!controller.signal.aborted) setError(t("Gagal memuat langganan.", "Could not load subscription."));
            });
        return () => controller.abort();
    }, [language]);

    async function submit(event, activate = false) {
        event.preventDefault();
        if (busy) return;
        setError("");
        setBusy(true);
        try {
            const response = await axios.post("/api/subscription/" + (activate ? "activate" : "quote"), { plan, period, code });
            if (activate) {
                setData(response.data);
                await access.refresh();
                setQuote(null);
                setCode("");
            } else {
                setQuote(response.data);
            }
        } catch (err) {
            const errors = err.response?.data?.errors;
            setError(errors ? Object.values(errors)[0][0] : t("Permintaan gagal. Coba lagi.", "Request failed. Try again."));
        } finally {
            setBusy(false);
        }
    }

    async function pay() {
        setBusy(true);
        setError("");
        try {
            const response = await axios.post("/api/subscription/checkout", { plan, period, code, amount: quote.amount });
            setData(response.data);
            setQuote(null);
            setShowSnap(true);
        } catch (err) {
            setError(Object.values(err.response?.data?.errors ?? {})[0]?.[0] ?? t("Pembayaran belum bisa dibuat. Coba lagi.", "Could not start payment. Try again."));
        } finally {
            setBusy(false);
        }
    }

    async function checkPayment(cancel = false) {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const response = await axios.post("/api/subscription/" + (cancel ? "cancel-payment" : "payment-status"), { invoice: data.pending_checkout.invoice_number });
            setData(response.data);
            setQuote(null);
            setConfirmCancel(false);
            if (!response.data.pending_checkout) setShowSnap(false);
            if (!cancel && response.data.pending_checkout) {
                setNotice(t("Midtrans masih menunggu pembayaran. Periksa status setelah pembayaran selesai.", "Midtrans is awaiting payment. Check the status after paying."));
            }
            if (cancel) {
                setNotice(response.data.cancel_result === "cancelled"
                    ? t("Pembayaran dibatalkan. Anda bisa membuat pembayaran baru.", "Payment cancelled. You can start a new payment.")
                    : response.data.cancel_result === "paid"
                        ? t("Pembayaran sudah lunas dan tidak dapat dibatalkan.", "Payment has already settled and cannot be cancelled.")
                        : t("Transaksi sudah berakhir.", "The transaction has ended."));
            }
            await access.refresh();
        } catch (err) {
            setError(err.response?.data?.errors?.invoice?.[0] ?? (cancel
                ? t("Pembatalan belum terkonfirmasi. Periksa status pembayaran.", "Cancellation is unconfirmed. Check the payment status.")
                : t("Status pembayaran belum bisa diperiksa.", "Could not check payment status.")));
        } finally {
            setBusy(false);
        }
    }

    const active = data?.plans.find(item => item.code === (access.plan_access?.plan ?? data.current.plan));
    const pending = data?.pending_checkout;
    const embedded = Boolean(data?.snap && pending?.snap_token);
    const openPayment = () => {
        if (embedded) {
            setError("");
            setNotice("");
            setShowSnap(true);
        } else if (pending?.checkout_url) {
            window.location.assign(pending.checkout_url);
        }
    };
    const openCancel = () => {
        setError("");
        setConfirmCancel(true);
    };
    const paymentActions = pending && (
        <div className="flex flex-wrap items-center gap-2">
            {pending.checkout_url && <button type="button" className={button} onClick={openPayment} disabled={busy}>
                {t("Lanjutkan pembayaran", "Continue payment")}
            </button>}
            <button type="button" disabled={busy} onClick={openCancel}
                className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:border-red-900 dark:text-red-300">
                {t("Batalkan pembayaran", "Cancel payment")}
            </button>
            <button type="button" disabled={busy} onClick={() => checkPayment()}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-[#304674] focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:text-[#dbeaf8]">
                {t("Periksa status", "Check status")}
            </button>
        </div>
    );
    return (
        <AppLayout>
            <div className="mx-auto max-w-5xl space-y-5">
                <h1 className="text-2xl font-bold text-[#304674] dark:text-[#dbeaf8]">{text.nav.subscription}</h1>
                {notice && <p role="status" className="rounded-lg bg-[#eff4f8] p-3 text-sm text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">{notice}</p>}
                {showSnap && embedded && <EmbeddedSnap config={data.snap} payment={pending} language={language}
                    amount={money.format(pending.amount)}
                    coverage={formatDate(pending.period_start) + " – " + formatDate(pending.period_end, true)}
                    onClose={() => setShowSnap(false)} onVerify={() => checkPayment()} busy={busy} />}
                {data && !(showSnap && embedded) && <>
                    {pending && !pending.previous && <div className={panel}>
                        <p className="text-sm font-semibold text-[#304674] dark:text-[#dbeaf8]">
                            {t("Menunggu pembayaran", "Awaiting payment")} · {data.pending_checkout.plan_name} · {money.format(data.pending_checkout.amount)}
                        </p>
                        {paymentActions}
                    </div>}
                    {data.current.plan !== "free" && !data.current.complimentary && data.current.payment_deadline && (
                        <p role="status" className="rounded-lg bg-[#f8f4ec] p-4 text-sm leading-relaxed text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]">
                            {data.current.overdue ? t("Masa tenggang telah berakhir. Batas pembayaran ", "Grace period ended. Payment deadline ")
                                : t("Masa tenggang pembayaran berlaku sampai ", "Payment grace period ends on ")}
                            <strong>{formatDate(data.current.payment_deadline)}</strong>.
                            <span className="block sm:inline">
                                    {" "}{data.current.overdue
                                        ? t("Paket Anda telah diturunkan ke Free. Lunasi tagihan untuk memulihkan akses.", "Your plan has been downgraded to Free. Pay the outstanding balance to restore access.")
                                        : t("Jika tagihan belum lunas hingga tanggal tersebut, paket Anda akan diturunkan ke Free.", "If the balance remains unpaid after that date, your plan will be downgraded to Free.")}
                            </span>
                        </p>
                    )}
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <div className="rounded-xl bg-[#304674] p-4 text-white">
                            <p className="text-sm">{t("Paket saat ini", "Current plan")}</p>
                            <p className="mt-2 text-xl font-bold">{active.name}</p>
                            <p className="mt-1 text-xs">
                                {active.code !== data.current.plan ? t("Akses dibatasi selama tagihan belum lunas", "Access limited until payment") : <>
                                {data.current.transition && t("Akses transisi", "Transition access")}
                                {data.current.complimentary && t("Akses gratis · ", "Complimentary · ")}
                                {data.current.ends_at ? t("Berakhir ", "Ends ") + formatDate(data.current.ends_at, data.current.complimentary)
                                    : data.current.complimentary ? t("Sampai dicabut", "Until revoked") : null}
                                </>}
                            </p>
                        </div>
                        {[
                            [t("Pesanan per 30 hari", "Orders per 30 days"), "orders", active.order_limit],
                            [t("Toko", "Stores"), "stores", active.store_limit],
                            [t("Profil operator", "Operator profiles"), "operators", active.operator_limit],
                        ].map(([label, field, limit]) => (
                            <div key={field} className="rounded-xl bg-[#eff4f8] p-4 text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                <p className="text-sm">{label}</p>
                                <p className={`mt-2 text-lg font-bold tabular-nums ${field === "orders" && data.usage.orders >= limit * 0.9 ? "text-red-700 dark:text-red-300" : ""}`}>{data.usage[field].toLocaleString("id-ID")} / {limit.toLocaleString("id-ID")}{field === "orders" && active.code === "business" ? "+" : ""}</p>
                                {field === "orders" && <p className="mt-1 text-xs">
                                    {t("Reset ", "Resets ")}{formatDate(data.usage.reset_date)}
                                </p>}
                            </div>
                        ))}
                    </div>
                    {data.usage.stores > 2 && !access.plan_access?.store_selection_locked && <a href="/stores" className="block rounded-lg bg-[#eff4f8] px-4 py-3 text-sm font-semibold text-[#304674] focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-[#263649] dark:text-[#dbeaf8]">
                        {t("Pilih dua toko untuk paket Free atau Starter", "Choose two stores for Free or Starter")}
                    </a>}
                    <form className={panel} onSubmit={submit} onChange={() => setQuote(null)}>
                        <h2 className={heading}>{t("Cek harga dan voucher", "Check pricing and vouchers")}</h2>
                        <div className="grid items-end gap-3 sm:grid-cols-3">
                            <FinesheetSelect value={plan} icon={ShieldCheck} disabled={busy} ariaLabel={t("Paket", "Plan")}
                                options={data.plans.filter(item => item.code !== "free").map(item => ({ value: item.code, label: item.name }))}
                                onChange={value => { setPlan(value); setQuote(null); }} />
                            <FinesheetSelect value={period} icon={CalendarDays} disabled={busy} ariaLabel={t("Periode", "Period")}
                                options={[{ value: "monthly", label: t("Bulanan · 30 hari", "Monthly · 30 days") }, { value: "annual", label: t("Tahunan · 360 hari", "Annual · 360 days") }]}
                                onChange={value => { setPeriod(value); setQuote(null); }} />
                            <input disabled={busy} aria-label={t("Kode voucher", "Voucher code")} placeholder={t("Kode voucher (opsional)", "Voucher code (optional)")}
                                value={code} maxLength={40} onChange={event => setCode(event.target.value)}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm dark:border-slate-600 dark:bg-slate-800" />
                        </div>
                        <button className={button} disabled={busy}>{t("Cek harga", "Check price")}</button>
                        {quote && <div className="space-y-2 text-sm" aria-live="polite">
                            <p>{t("Masa berlaku", "Coverage")} {formatDate(quote.starts_at)} – {formatDate(quote.ends_at, true)}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {t("Harga awal disesuaikan dengan sisa hari hingga tanggal penagihan berikutnya.", "The initial price is prorated to the next billing date.")}
                            </p>
                            <p>{t("Harga awal", "List price")} {money.format(quote.list_price)}</p>
                            <p>{t("Potongan", "Discount")} {money.format(quote.discount)}</p>
                            <p className={heading}>{t("Total", "Total")} {money.format(quote.amount)}</p>
                            {quote.can_activate ? <button type="button" className={button} disabled={busy} onClick={event => submit(event, true)}>
                                {t("Aktifkan voucher", "Activate voucher")}
                            </button> : quote.amount > 0 && data.snap && !data.pending_checkout ? (
                                <button type="button" className={button} disabled={busy} onClick={pay}>{t("Bayar Sekarang", "Pay now")}</button>
                            ) : pending?.previous ? (
                                <div className="space-y-2">
                                    <p>{t("Transaksi sebelumnya masih menunggu pembayaran", "Previous payment pending")} · <strong>{pending.plan_name} · {money.format(pending.amount)}</strong></p>
                                    {paymentActions}
                                </div>
                            ) : <p>{data.pending_checkout ? t("Periksa status pembayaran di atas sebelum membuat pembayaran baru.", "Check the payment status above before starting another payment.")
                                : quote.amount > 0 && data.midtrans_enabled ? t("Pembayaran belum tersedia. Hubungi admin untuk menyelesaikan konfigurasi Midtrans.", "Payment unavailable. Contact the administrator to complete Midtrans setup.")
                                : quote.amount > 0 ? t("Pembayaran online belum tersedia.", "Online payments are not yet available.")
                                : t("Akun sudah memiliki akses aktif.", "This account already has active access.")}</p>}
                        </div>}
                    </form>
                    <section className={panel}>
                        <h2 className={heading}>{t("Status dan riwayat pembayaran", "Payment status and history")}</h2>
                        <PaymentHistory history={data.history} language={language} owner
                            pendingCheckout={pending} onContinuePayment={openPayment} onCheckPayment={() => checkPayment()} onCancelPayment={openCancel} checkingPayment={busy} />
                    </section>
                </>}
                {error && !confirmCancel && <p role="alert" className="rounded-lg bg-[#f8f4ec] p-4 text-sm text-[#604d37]">{error}</p>}
                {confirmCancel && pending && <ModalOverlay confirmation onBackdropClick={busy ? undefined : () => setConfirmCancel(false)}>
                    <section role="alertdialog" aria-modal="true" aria-labelledby="cancel-payment-title"
                        className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
                        <h2 id="cancel-payment-title" className="text-lg font-bold text-[#304674] dark:text-[#dbeaf8]">{t("Batalkan pembayaran?", "Cancel payment?")}</h2>
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{pending.plan_name} · {money.format(pending.amount)}</p>
                        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            {t("Setelah Midtrans mengonfirmasi pembatalan, tautan pembayaran ini tidak bisa digunakan lagi. Anda bisa membuat pembayaran baru.", "Once Midtrans confirms cancellation, this payment link will stop working. You can start a new payment.")}
                        </p>
                        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
                        <div className="flex flex-wrap justify-end gap-2">
                            <button type="button" disabled={busy} onClick={() => setConfirmCancel(false)}
                                className="rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-slate-800 dark:text-white">{t("Kembali", "Go back")}</button>
                            <button type="button" disabled={busy} onClick={() => checkPayment(true)}
                                className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-[#6b92b2] disabled:opacity-60">{busy ? t("Memproses…", "Processing…") : t("Ya, batalkan", "Confirm cancellation")}</button>
                        </div>
                    </section>
                </ModalOverlay>}
            </div>
        </AppLayout>
    );
}
