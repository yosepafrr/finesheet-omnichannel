import { Download } from "lucide-react";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function PaymentHistory({ history, owner = false, language = "id", onPayment, pendingCheckout, onContinuePayment, onCheckPayment, onCancelPayment, checkingPayment }) {
    const t = (id, en) => language === "en" ? en : id;
    const labels = {
        unbilled: t("Belum ditagih", "Not billed"),
        pending: t("Belum bayar", "Unpaid"),
        unpaid: t("Belum bayar", "Unpaid"),
        paid: t("Lunas", "Paid"),
        partial: t("Dibayar sebagian", "Partially paid"),
        complimentary: t("Voucher gratis", "Free voucher"),
        free: t("Akses gratis", "Complimentary access"),
        failed: t("Gagal", "Failed"),
        expired: t("Kedaluwarsa", "Expired"),
        cancelled: t("Dibatalkan", "Cancelled"),
        refunded: t("Dikembalikan", "Refunded"),
    };

    return (
        <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700" tabIndex={0}
            role="region" aria-label={t("Status dan riwayat pembayaran", "Payment status and history")}>
            <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                    <tr>
                        <th scope="col" className="px-3 py-2">{t("Periode 30 hari", "30-day cycle")}</th>
                        <th scope="col" className="px-3 py-2">{t("Paket", "Plan")}</th>
                        <th scope="col" className="px-3 py-2">{t("Status", "Status")}</th>
                        <th scope="col" className="px-3 py-2 text-right">{t("Nominal perlu dibayar", "Amount due")}</th>
                        {onPayment && <th scope="col" className="px-3 py-2 text-right">Tindakan</th>}
                    </tr>
                </thead>
                <tbody>
                    {history.map(item => (
                        <tr key={item.start} className="border-t border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                            <td className="whitespace-nowrap px-3 py-3">
                                {date.format(new Date(item.start))} – {date.format(new Date(item.end))}
                            </td>
                            <td className="px-3 py-3">{item.plan ?? "—"}</td>
                            <td className="px-3 py-3">
                                <span className={item.status === "paid" ? "font-semibold text-emerald-700 dark:text-emerald-300"
                                    : ["pending", "unpaid", "failed"].includes(item.status) ? "font-semibold text-[#b42332] dark:text-[#ffabb2]" : ""}>
                                    {item.status === "free" && item.plan_code === "free" ? t("Tanpa tagihan", "No charge") : labels[item.status] ?? item.status}
                                </span>
                                {item.annual && <span className="block">{t("Tahunan", "Annual")}</span>}
                                {item.cancelled_checkouts?.map(checkout => <span key={checkout.invoice} className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                                    {t("Dibatalkan", "Cancelled")} · {checkout.plan} · {money.format(checkout.amount)}
                                </span>)}
                                {item.previous_checkout && <span className="mt-1 block max-w-56 text-xs leading-relaxed text-[#604d37] dark:text-[#f2e6d3]">
                                    {t("Transaksi Midtrans sebelumnya", "Previous Midtrans transaction")} · {item.previous_checkout.plan} · {money.format(item.previous_checkout.amount)}. {t("Menunggu konfirmasi. Di luar tagihan paket saat ini.", "Pending confirmation. Excluded from the current plan bill.")}
                                </span>}
                                {owner && pendingCheckout && item.previous_checkout?.invoice === pendingCheckout.invoice_number && (
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                        {pendingCheckout.checkout_url && <button type="button" disabled={checkingPayment} onClick={onContinuePayment}
                                            className="rounded-lg bg-[#304674] px-3 py-2 text-xs font-semibold text-white focus-visible:ring-2 focus-visible:ring-[#6b92b2]">
                                            {t("Lanjutkan pembayaran", "Continue payment")}
                                        </button>}
                                        <button type="button" disabled={checkingPayment} onClick={onCancelPayment}
                                            className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:border-red-900 dark:text-red-300">
                                            {t("Batalkan pembayaran", "Cancel payment")}
                                        </button>
                                        <button type="button" disabled={checkingPayment} onClick={onCheckPayment}
                                            className="rounded px-2 py-2 text-xs font-semibold text-[#304674] focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:text-[#dbeaf8]">
                                            {t("Periksa status", "Check status")}
                                        </button>
                                    </div>
                                )}
                                {item.manual && <span className="block">{t("Manual", "Manual")}</span>}
                                {item.status === "partial" && <span className="block">{t("Diterima", "Received")} {money.format(item.received)}</span>}
                                {item.paid_at && <span className="mt-1 block text-slate-500 dark:text-slate-400">
                                    {date.format(new Date(item.paid_at.slice(0, 10)))}
                                </span>}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums">
                                {money.format(item.amount_due)}
                                {item.invoice && <span className="mt-1 block text-slate-500 dark:text-slate-400">{item.invoice}</span>}
                                {owner && item.receipt_id && <a className="mt-1 flex items-center justify-end gap-1 font-semibold text-[#304674] dark:text-[#dbeaf8]"
                                    href={"/api/subscription/receipts/" + item.receipt_id}>
                                    <Download size={14} />{t("Unduh kuitansi", "Download receipt")}
                                </a>}
                            </td>
                            {onPayment && <td className="px-3 py-3 text-right">
                                <div className="flex flex-wrap justify-end gap-2">
                                {item.can_settle && (
                                    <button type="button" className="payment-action whitespace-nowrap rounded-md px-3 py-2 font-semibold"
                                        onClick={() => onPayment(item, false)}>
                                        Input pembayaran
                                    </button>
                                )}
                                {item.can_revoke && (
                                    <button type="button" className="payment-action whitespace-nowrap rounded-md px-3 py-2 font-semibold"
                                        onClick={() => onPayment(item, true)}>
                                        {item.status === "partial" ? "Batalkan pembayaran" : "Cabut pelunasan"}
                                    </button>
                                )}
                                </div>
                            </td>}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
