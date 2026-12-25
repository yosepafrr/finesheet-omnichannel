import { ArrowLeft, Check, ChevronDown } from "lucide-react";
import FinesheetLogo from "../components/FinesheetLogo";
import PricingPlans, { plans } from "../components/public/PricingPlans";
import { usePublicPageMetadata, usePublicSiteTheme } from "../components/public/PublicSiteLayout";

const comparison = [
    ["Pesanan dan toko", [
        ["Pesanan baru per 30 hari", plans.map((plan) => plan.orders)],
        ["Toko terhubung", plans.map((plan) => plan.stores)],
        ["Dashboard penjualan dan daftar pesanan", 0],
        ["Notifikasi pesanan real-time", 0],
        ["Atur pengiriman dan cetak resi satuan", 0],
        ["Pengiriman massal dan cetak resi massal", 1],
        ["Ekspor daftar pesanan", ["", "Direncanakan", "Direncanakan", "Direncanakan"]],
        ["Naikkan Produk Shopee", plans.map((plan) => plan.boost)],
    ]],
    ["Produk, stok, dan tim", [
        ["Tambah produk manual", 0],
        ["Pesanan manual dengan alokasi stok dan tagihan supplier", 3],
        ["SKU master dan pengaitan listing", 1],
        ["Sinkronisasi stok antartoko", 1],
        ["Manajemen stok dan riwayat pergerakan", 2],
        ["Profil operator aktif", plans.map((plan) => plan.operators)],
        ["SKU bundle, profil stok, dan akses stok per operator", 3],
    ]],
    ["Profit dan keuangan", [
        ["Pengelolaan HPP dan Profit Tracker", 2],
        ["Transaksi Supplier dan ekspor rekap supplier", 3],
        ["Neraca dan Arus Kas", 3],
        ["Estimasi escrow marketplace", 3],
        ["Utang, piutang, dan transfer antar akun", 3],
    ]],
];

const questions = [
    ["Kapan kuota pesanan direset?", "Siklus pertama dimulai pada tanggal Anda mendaftar. Kuota direset setiap 30 hari pada pukul 00.00 WIB. Tanggal reset bisa bergeser di kalender. Langganan bulanan mengikuti siklus yang sama. Jika Anda mulai berlangganan di tengah siklus, harga pertama disesuaikan dengan sisa hari hingga tanggal penagihan berikutnya."],
    ["Kapan data pesanan terhitung untuk penggunaan kuota bulanan?", "Pesanan yang tetap berstatus Belum Bayar hingga dibatalkan tidak mengurangi kuota. Setiap pesanan dihitung satu kali pada siklus 30 hari ketika pertama kali masuk ke Perlu Dikirim. Sejak tahap ini, Anda sudah bisa memproses pesanan, mengatur pengiriman, dan mencetak resi. Karena itu, pesanan tetap dihitung meski kemudian dibatalkan atau gagal dikirim. Perubahan status berikutnya tidak menambah pemakaian. Pesanan manual dihitung sesuai tanggal pesanan."],
    ["Apa yang terjadi saat kuota pesanan terlewati?", "Pesanan tetap diterima, tersimpan, dan bisa diproses. Kuota dihitung per akun dari pesanan baru yang unik di semua toko terhubung. Webhook ulang, perubahan status, dan sinkronisasi histori awal tidak menambah pemakaian."],
    ["Apakah owner termasuk kuota operator?", "Owner selalu memiliki akses. Kuota operator berlaku untuk profil operator aktif tambahan."],
    ["Bagaimana harga tahunan dihitung?", "Untuk paket berbayar, total langganan setahun sama dengan 10 kali harga bulanan. Hubungi tim Finesheet melalui tombol pada paket yang Anda pilih."],
];

const container = "mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12";
const focus = "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] focus-visible:ring-offset-2";

function comparisonValue(values, index) {
    const value = Array.isArray(values) ? values[index] : index >= values;
    if (value === true) {
        return <><Check size={17} className="mx-auto text-[#476796] dark:text-[#b9d3e8]" aria-hidden="true" /><span className="sr-only">Termasuk</span></>;
    }
    if (value === false || value === "") {
        return <><span aria-hidden="true">–</span><span className="sr-only">Tidak termasuk</span></>;
    }
    return value;
}

function ComparisonTable() {
    return (
        <div role="region" aria-label="Tabel perbandingan paket" tabIndex={0} className={`mt-5 hidden overflow-x-auto rounded-xl border border-[#dce4ee] bg-white dark:border-slate-700 dark:bg-slate-900 md:block ${focus}`}>
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead className="bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                    <tr>
                        <th scope="col" className="w-[36%] px-4 py-3">Fitur</th>
                        {plans.map((plan) => <th key={plan.name} scope="col" className="w-[16%] px-3 py-3 text-center">{plan.name}</th>)}
                    </tr>
                </thead>
                {comparison.map(([category, rows]) => (
                    <tbody key={category}>
                        <tr><th scope="rowgroup" colSpan={5} className="border-y border-[#dce4ee] bg-slate-50 px-4 py-2.5 font-semibold text-[#304674] dark:border-slate-700 dark:bg-slate-800 dark:text-[#dbeaf8]">{category}</th></tr>
                        {rows.map(([label, values]) => (
                            <tr key={label} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800">
                                <th scope="row" className="px-4 py-3 font-medium">{label}</th>
                                {plans.map((plan, index) => (
                                    <td key={plan.name} className="px-3 py-3 text-center text-slate-600 dark:text-slate-300">{comparisonValue(values, index)}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                ))}
            </table>
        </div>
    );
}

function MobileComparison() {
    return (
        <div className="mt-5 divide-y divide-[#dce4ee] rounded-xl border border-[#dce4ee] bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900 md:hidden">
            {comparison.map(([category, rows]) => (
                <details key={category} className="group px-3.5">
                    <summary className={`flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-[#304674] marker:content-none [&::-webkit-details-marker]:hidden dark:text-[#dbeaf8] ${focus}`}>
                        {category}<ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <div className="divide-y divide-slate-100 pb-2 dark:divide-slate-800">
                        {rows.map(([label, values]) => (
                            <div key={label} className="py-3">
                                <p className="mb-2 text-sm font-semibold">{label}</p>
                                <dl className="grid grid-cols-2 gap-1.5 text-center text-xs sm:grid-cols-4">
                                    {plans.map((plan, index) => (
                                        <div key={plan.name} className="min-w-0 break-words rounded-md bg-slate-50 px-1 py-1.5 dark:bg-slate-800">
                                            <dt className="font-medium text-slate-500 dark:text-slate-400">{plan.name}</dt>
                                            <dd className="mt-1 font-semibold">{comparisonValue(values, index)}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        ))}
                    </div>
                </details>
            ))}
        </div>
    );
}

export default function PricingPage() {
    const signedIn = Boolean(window.authUser);
    usePublicSiteTheme();
    usePublicPageMetadata({
        title: "Paket dan harga",
        description: "Bandingkan paket Free, Starter, Growth, dan Business untuk mengelola pesanan, stok, dan profit Shopee serta TikTok Shop.",
        path: "/pricing",
    });

    return (
        <div className="min-h-[100dvh] bg-[#f6f8fb] font-['Geist_Variable',sans-serif] text-slate-900 dark:bg-[#151d2b] dark:text-slate-100">
            <header className="border-b border-[#dce4ee] bg-white dark:border-slate-700 dark:bg-slate-900">
                <div className={container + " flex min-h-16 flex-wrap items-center justify-between gap-3 py-2"}>
                    <a href="/" className={focus} aria-label="Halaman utama Finesheet"><FinesheetLogo className="w-24" /></a>
                    <nav aria-label="Navigasi pricing" className="flex flex-wrap items-center gap-4 text-sm font-semibold text-[#304674] dark:text-[#dbeaf8]">
                        <a href="/" className={focus + " hidden items-center gap-1.5 hover:underline sm:inline-flex"}><ArrowLeft size={15} aria-hidden="true" /> Halaman utama</a>
                        <a href={signedIn ? "/dashboard" : "/login"} className={focus + " bg-[#eff4f8] px-3 py-2 hover:bg-[#e1eaf3] dark:bg-slate-800 dark:hover:bg-slate-700"}>{signedIn ? "Dashboard" : "Masuk"}</a>
                    </nav>
                </div>
            </header>
            <main>
                <PricingPlans standalone signedIn={signedIn} />
                <section aria-labelledby="compare-title" className={container + " py-12 sm:py-16"}>
                    <h2 id="compare-title" className="text-2xl font-bold tracking-tight text-[#304674] dark:text-[#dbeaf8] sm:text-3xl">Bandingkan fitur per paket</h2>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Paket berbayar mencakup fitur paket sebelumnya.</p>
                    <ComparisonTable />
                    <MobileComparison />
                </section>
                <section aria-labelledby="questions-title" className={container + " pb-14"}>
                    <h2 id="questions-title" className="mb-4 text-2xl font-bold tracking-tight text-[#304674] dark:text-[#dbeaf8]">Pertanyaan tentang paket</h2>
                    <div className="divide-y divide-slate-200 rounded-xl border border-[#dce4ee] bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                        {questions.map(([question, answer]) => (
                            <details key={question} className="group px-4 sm:px-5">
                                <summary className={`flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-semibold marker:content-none [&::-webkit-details-marker]:hidden ${focus}`}>
                                    {question}<ChevronDown size={17} className="shrink-0 text-slate-500 group-open:rotate-180" aria-hidden="true" />
                                </summary>
                                <p className="pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{answer}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </main>
            <footer className="border-t border-[#dce4ee] bg-white dark:border-slate-700 dark:bg-slate-900">
                <div className={container + " flex flex-wrap justify-between gap-4 py-6 text-sm text-slate-600 dark:text-slate-300"}>
                    <span>&copy; {new Date().getFullYear()} Finesheet</span>
                    <nav aria-label="Dokumen publik" className="flex flex-wrap gap-4">
                        <a href="/privacy-policy" className={focus + " hover:underline"}>Privacy Policy</a>
                        <a href="/terms-of-service" className={focus + " hover:underline"}>Terms of Service</a>
                    </nav>
                </div>
            </footer>
        </div>
    );
}
