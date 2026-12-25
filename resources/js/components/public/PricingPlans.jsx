import { useState } from "react";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { PUBLIC_SITE } from "../../publicSite";

export const paidMonthsPerYear = 10;
const monthsPerYear = 12;
const formatNumber = new Intl.NumberFormat("id-ID");
const rupiah = (amount) => `Rp${formatNumber.format(amount)}`;

export const plans = [
    {
        name: "Free", monthly: 0, orders: "100", stores: 2, operators: 0, boost: "3 hari · 18 kali",
        description: "Mulai kelola pesanan Shopee dan TikTok Shop dari satu tempat.",
        highlights: ["Dashboard penjualan", "Atur pengiriman dan cetak resi satuan"],
    },
    {
        name: "Starter", monthly: 79000, orders: "500", stores: 2, operators: 0, boost: "Hingga 1 bulan",
        description: "Satukan stok dua toko dan percepat proses pengiriman.",
        highlights: ["Sinkronisasi stok antartoko", "SKU master dan pengaitan listing", "Pengiriman dan cetak resi massal"],
    },
    {
        name: "Growth", monthly: 149000, orders: "5.000", stores: 5, operators: 3, boost: "Sampai dinonaktifkan",
        description: "Kelola lebih banyak toko, pantau stok, dan lihat profit.",
        highlights: ["Profit Tracker dan pengelolaan HPP", "Riwayat pergerakan stok", "3 profil operator"],
        recommended: true,
    },
    {
        name: "Business", monthly: 249000, orders: "10.000+", stores: 10, operators: 5, boost: "Sampai dinonaktifkan",
        description: "Kelola operasional, supplier, dan keuangan dalam satu paket.",
        highlights: ["SKU bundle dan profil stok", "Transaksi Supplier", "Neraca, Arus Kas, dan estimasi escrow"],
    },
];

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] focus-visible:ring-offset-2";

export default function PricingPlans({ standalone = false, signedIn = false }) {
    const [annual, setAnnual] = useState(null);
    const Heading = standalone ? "h1" : "h2";

    return (
        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-24 border-y border-[#dce4ee] bg-[#eef2f7] py-14 dark:border-slate-700 dark:bg-[#202b3e] sm:py-20">
            <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12">
                <div className="mx-auto max-w-2xl text-center">
                    <Heading id="pricing-title" className="text-3xl font-bold tracking-tight text-[#304674] dark:text-[#dbeaf8] sm:text-5xl">Paket dan harga Finesheet</Heading>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">Untuk seller Shopee dan TikTok Shop, dari mengelola pesanan hingga memantau profit dan arus kas.</p>
                    <div role="group" aria-label="Periode langganan" className="mt-6 inline-flex gap-1 rounded-xl border border-[#d5e0ec] bg-white p-1 dark:border-slate-600 dark:bg-slate-900">
                        {["Bulanan", "Tahunan"].map((label, index) => {
                            const selected = Boolean(annual) === Boolean(index);
                            return (
                                <button type="button" key={label} aria-pressed={selected} onClick={() => !selected && setAnnual(Boolean(index))}
                                    className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${focus} ${selected ? "bg-[#304674] text-white dark:bg-[#405b8e]" : "text-slate-600 hover:bg-[#eff4f8] dark:text-slate-200 dark:hover:bg-slate-800"}`}>
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                    <p className="mt-2 text-xs font-medium text-[#526686] dark:text-[#bfd0e4]">Satu bulan = 30 hari. Paket tahunan mencakup 12 siklus (360 hari) dengan harga 10 siklus.</p>
                </div>

                <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:mt-12 xl:grid-cols-4">
                    {plans.map((plan) => {
                        const yearlyPlan = annual && plan.monthly > 0;
                        const price = yearlyPlan ? plan.monthly * paidMonthsPerYear : plan.monthly;
                        const tone = plan.recommended ? "text-[#e2ebf8]" : "text-slate-600 dark:text-slate-300";
                        const subject = encodeURIComponent(`Paket ${plan.name} Finesheet - ${annual ? "Tahunan" : "Bulanan"}`);
                        const href = plan.monthly ? `mailto:${PUBLIC_SITE.email}?subject=${subject}` : signedIn ? "/dashboard" : "/register";

                        return (
                            <article key={plan.name} className={`relative flex min-w-0 flex-col rounded-2xl border px-5 pb-5 shadow-sm lg:px-6 ${plan.recommended ? "border-[#415b8a] bg-gradient-to-br from-[#365183] to-[#243659] pt-5 text-white shadow-lg shadow-[#304674]/15 xl:-mt-4 xl:pb-7" : "border-[#dce4ee] bg-white pt-6 text-slate-900 dark:border-[#3b4b63] dark:bg-slate-900 dark:text-white xl:mt-5"}`}>
                                {plan.recommended && (
                                    <div className="mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold">
                                        <span className="rounded-sm bg-[#eee5d4] px-2 py-1 text-[#59472d]">Populer</span>
                                        <span className="inline-flex items-center gap-1.5 text-[#e2ebf8]"><Sparkles size={14} aria-hidden="true" /> Most Recommended</span>
                                    </div>
                                )}
                                <h3 className={`text-xl font-bold ${plan.recommended ? "text-white" : "text-[#304674] dark:text-[#dbeaf8]"}`}>{plan.name}</h3>
                                <div className="mt-4" aria-live="polite" aria-atomic="true">
                                    <p className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
                                        <strong
                                            key={standalone ? undefined : price}
                                            className={`text-[clamp(1.75rem,2.75vw,2.25rem)] font-bold leading-none tracking-tight tabular-nums ${annual !== null && plan.monthly > 0 ? "landing-plan-price" : ""}`}
                                        >
                                            {rupiah(price)}
                                        </strong>
                                        {!yearlyPlan && <span className={`text-xs font-medium ${tone}`}>/bulan</span>}
                                    </p>
                                    <p className={`mt-2 min-h-5 text-xs leading-5 ${tone}`}>
                                        {yearlyPlan && <>per tahun · <span className="font-semibold">Hemat {rupiah(plan.monthly * (monthsPerYear - paidMonthsPerYear))}/tahun</span></>}
                                    </p>
                                </div>
                                <p className={`mt-2 min-h-12 text-sm leading-5 ${tone}`}>{plan.description}</p>
                                <ul className={`my-5 grid gap-2 border-y py-3 text-sm ${plan.recommended ? "border-white/20" : "border-[#e4ebf3] dark:border-slate-700"}`}>
                                    <li><strong className="tabular-nums">{plan.orders}</strong> pesanan/bulan</li>
                                    <li><strong className="tabular-nums">{plan.stores}</strong> toko terhubung</li>
                                </ul>
                                <ul className={`mb-6 space-y-3 text-sm ${tone}`}>
                                    {plan.highlights.map((item) => (
                                        <li key={item} className="flex items-start gap-2">
                                            <Check size={16} className={`mt-0.5 shrink-0 ${plan.recommended ? "text-[#b9d6fa]" : "text-[#476796] dark:text-[#a9c5e2]"}`} aria-hidden="true" />
                                            {item}
                                        </li>
                                    ))}
                                </ul>
                                <a href={href} className={`mt-auto inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-center text-sm font-bold transition-colors ${focus} ${plan.recommended ? "bg-white text-[#304674] hover:bg-[#e1eaf3]" : "border border-[#d5e0ec] bg-[#eff4f8] text-[#304674] hover:bg-[#e1eaf3] dark:border-slate-600 dark:bg-slate-800 dark:text-[#dbeaf8] dark:hover:bg-slate-700"}`}>
                                    {plan.monthly ? `Tanya paket ${plan.name}` : signedIn ? "Buka dashboard" : "Mulai gratis"}
                                    <ArrowRight size={15} aria-hidden="true" />
                                </a>
                            </article>
                        );
                    })}
                </div>

                {!standalone && (
                    <div className="mt-8 text-center">
                        <a href="/pricing" className={`inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-bold text-[#304674] underline-offset-4 hover:underline dark:text-[#dbeaf8] ${focus}`}>
                            Bandingkan semua paket <ArrowRight size={16} aria-hidden="true" />
                        </a>
                    </div>
                )}
            </div>
        </section>
    );
}
