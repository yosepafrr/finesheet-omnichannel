import ModalOverlay from "@/components/ui/ModalOverlay";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
    Activity,
    ArrowRight,
    ExternalLink,
    LayoutDashboard,
    LineChart,
    Link2,
    LogOut,
    Mail,
    MapPin,
    Megaphone,
    Store,
    TrendingUp,
    UserRound,
    Wallet,
} from "lucide-react";
import FinesheetLogo from "../components/FinesheetLogo";
import PricingPlans from "../components/public/PricingPlans";
import { usePublicPageMetadata, usePublicSiteTheme } from "../components/public/PublicSiteLayout";
import { useAccess } from "../contexts/AccessContext";
import { PUBLIC_SITE } from "../publicSite";
import "../../css/landing-motion.css";

const container = "mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12";
const sectionSpacing = "scroll-mt-32 py-14 sm:py-20 lg:scroll-mt-20";
const sectionTitle =
    "text-3xl font-bold tracking-tight text-[#304674] sm:text-4xl dark:text-[#dbeaf8]";
const bodyText =
    "text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300";
const focus =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900";
const button =
    "inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors " +
    focus;
const primary =
    button +
    " bg-[#304674] text-white hover:bg-[#25395f] dark:bg-[#395585] dark:hover:bg-[#476796]";
const secondary =
    button +
    " border border-[#cfdae7] bg-white text-[#304674] hover:bg-[#eff4f8] dark:border-[#40536b] dark:bg-slate-900 dark:text-[#dbeaf8] dark:hover:bg-[#263649]";
const textLink =
    "rounded-sm font-semibold text-[#304674] underline-offset-4 hover:underline dark:text-[#c6d6ed] " +
    focus;

const navigation = [
    { label: "Tentang", href: "#about" },
    { label: "Fitur", href: "#features" },
    { label: "Integrasi", href: "#integrations" },
    { label: "Harga", href: "#pricing" },
    { label: "Privasi", href: "/privacy-policy" },
];

const features = [
    {
        title: "Omnichannel Sync",
        description:
            "Kelola katalog dan pesanan Shopee serta TikTok Shop dari satu dasbor.",
        icon: Link2,
        style: "bg-[#304674] text-white lg:row-span-2",
        iconStyle: "bg-white/10 text-white",
        detailStyle: "text-[#e0eaf7]",
    },
    {
        title: "Profit Tracker",
        description:
            "Pantau estimasi profit bersih per produk dan marketplace setelah HPP serta biaya iklan.",
        icon: TrendingUp,
        style: "border border-[#e9ddc9] bg-[#f8f4ec] text-[#604d37] lg:col-span-2 dark:border-[#55493b] dark:bg-[#39332b] dark:text-[#f2e6d3]",
        iconStyle: "bg-[#ede3d3] dark:bg-[#504233]",
        detailStyle: "text-[#695843] dark:text-[#e0d2be]",
    },
    {
        title: "Manajemen Utang",
        description:
            "Catat kewajiban kepada supplier berdasarkan HPP dari pesanan yang masuk.",
        icon: Wallet,
        style: "border border-[#d5e0eb] bg-[#eff4f8] text-[#304674] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]",
        iconStyle: "bg-[#e1eaf3] dark:bg-[#2c3f54]",
        detailStyle: "text-slate-600 dark:text-slate-300",
    },
    {
        title: "Dashboard Bisnis",
        description:
            "Lihat pesanan, GMV, profit, dan status toko dalam satu ringkasan.",
        icon: LayoutDashboard,
        style: "border border-[#dce0e9] bg-[#f3f4f8] text-[#38465f] dark:border-[#434b5f] dark:bg-[#2b3243] dark:text-[#e0e5f0]",
        iconStyle: "bg-[#e7eaf1] dark:bg-[#343d50]",
        detailStyle: "text-slate-600 dark:text-slate-300",
    },
];

const steps = [
    {
        title: "Hubungkan toko",
        description:
            "Beri izin akses lewat halaman otorisasi resmi Shopee atau TikTok Shop.",
        icon: Store,
    },
    {
        title: "Sinkronkan pesanan",
        description:
            "Tarik data pesanan agar biaya barang dan estimasi profit bisa dihitung.",
        icon: Activity,
    },
    {
        title: "Pantau hasilnya",
        description:
            "Lihat tren pesanan, profit, dan status toko di dashboard.",
        icon: LineChart,
    },
];

const integrations = [
    {
        name: "Shopee",
        logo: "/Marketplace-logo/shopee.png",
        description:
            "Produk, stok, pesanan, retur, logistik, escrow, dan biaya iklan sesuai izin akun.",
    },
    {
        name: "TikTok Shop",
        logo: "/Marketplace-logo/tts.png",
        description:
            "Produk, stok, pesanan, retur, logistik, dan data escrow sesuai izin akun.",
    },
    {
        name: "TikTok Ads",
        icon: Megaphone,
        description: "Analitik biaya dan performa iklan dengan akses baca.",
        href: "/tiktok-ads-integration",
    },
];

function LandingNavigation({ className }) {
    return (
        <nav aria-label="Navigasi halaman utama" className={className}>
            {navigation.map(({ label, href }) => (
                <a
                    key={href}
                    href={href}
                    className={
                        "rounded-md px-2 py-2 text-sm font-semibold text-slate-600 transition-colors hover:text-[#304674] dark:text-slate-300 dark:hover:text-[#dbeaf8] " +
                        focus
                    }
                >
                    {label}
                </a>
            ))}
        </nav>
    );
}

export default function LandingPage() {
    const authUser = window.authUser;
    const access = useAccess();
    const profileLabel = access.is_owner_mode
        ? access.display_name?.trim().split(/\s+/)[0]
        : null;
    const [logoutOpen, setLogoutOpen] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const mainRef = useRef(null);

    usePublicPageMetadata({
        description: PUBLIC_SITE.description,
        path: "/",
    });

    usePublicSiteTheme();

    useEffect(() => {
        const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (!("IntersectionObserver" in window) || preference.matches) return;

        const observer = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                entry.target.dataset.landingRevealed = "";
                observer.unobserve(entry.target);
            }
        }, { rootMargin: "0px 0px -40px" });

        mainRef.current?.querySelectorAll(":scope > section:not([data-landing-hero]), [data-landing-feature]")
            .forEach((element) => {
                if (element.getBoundingClientRect().top >= window.innerHeight) {
                    observer.observe(element);
                }
            });

        return () => observer.disconnect();
    }, []);

    const handleLogout = async () => {
        setSigningOut(true);
        try {
            window.cleanupEcho?.();
            await axios.post("/logout");
        } catch (error) {
            console.error("Logout failed:", error);
        } finally {
            window.location.replace("/");
        }
    };

    return (
        <div className="min-h-[100dvh] bg-[#f6f8fb] font-['Geist_Variable',sans-serif] text-slate-900 dark:bg-[#151d2b] dark:text-slate-100">
            <header className="sticky top-0 z-30 border-b border-[#dce4ee] bg-white dark:border-slate-700 dark:bg-slate-900">
                <div
                    className={
                        container +
                        " flex min-h-16 items-center justify-between gap-2"
                    }
                >
                    <a
                        href="/"
                        className={"shrink-0 rounded-md " + focus}
                        aria-label="Halaman utama Finesheet"
                    >
                        <FinesheetLogo className="w-[5.25rem] sm:w-24" />
                    </a>
                    <LandingNavigation className="hidden items-center gap-2 lg:flex" />
                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                        {authUser ? (
                            <>
                                <a
                                    href="/profile"
                                    className={secondary}
                                    aria-label="Profil akun"
                                >
                                    <UserRound size={16} aria-hidden="true" />
                                    <span className="max-w-24 truncate">
                                        {profileLabel || "Profil"}
                                    </span>
                                </a>
                                <button
                                    type="button"
                                    onClick={() => setLogoutOpen(true)}
                                    className={secondary}
                                    aria-label="Keluar dari akun"
                                >
                                    <LogOut size={16} aria-hidden="true" />
                                </button>
                            </>
                        ) : (
                            <>
                                <a href="/login" className={secondary}>
                                    Masuk
                                </a>
                                <a href="/register" className={primary}>
                                    Mulai Gratis
                                </a>
                            </>
                        )}
                    </div>
                </div>
                <LandingNavigation
                    className={
                        container +
                        " grid grid-cols-4 border-t border-slate-100 text-center lg:hidden dark:border-slate-800"
                    }
                />
            </header>

            <main ref={mainRef} className="finesheet-landing-motion">
                <section
                    data-landing-hero
                    className={
                        container +
                        " grid items-center gap-8 py-12 sm:gap-12 sm:py-16 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:py-20"
                    }
                >
                    <div>
                        <h1 className="max-w-xl text-[2.5rem] font-bold leading-[1.05] tracking-tight text-[#304674] sm:text-5xl lg:text-[2.875rem] xl:text-5xl dark:text-[#dbeaf8]">
                            Finesheet untuk{" "}
                            <span className="text-[#476796] dark:text-[#a8c4e6]">
                                operasi{" "}
                                <span className="whitespace-nowrap">
                                    e-commerce
                                </span>
                            </span>
                        </h1>
                        <p className="mt-5 max-w-md text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
                            Kelola toko, pesanan, stok, dan profit Shopee serta
                            TikTok Shop dalam satu sistem.
                        </p>
                        <div className="mt-7 flex flex-wrap gap-2.5">
                            <a
                                href={authUser ? "/dashboard" : "/register"}
                                className={primary}
                            >
                                {authUser ? "Buka Dashboard" : "Mulai Gratis"}{" "}
                                <ArrowRight size={16} aria-hidden="true" className="landing-action-arrow" />
                            </a>
                            <a href="#features" className={secondary}>
                                Lihat Fitur
                            </a>
                        </div>
                    </div>

                    <figure className="min-w-0 rounded-2xl border border-[#cfdceb] bg-[#e9f0f7] p-2.5 sm:p-4 dark:border-[#344b63] dark:bg-[#263649]">
                        <img
                            src="/images/finesheet-dashboard-preview.webp"
                            alt="Dashboard Finesheet dengan ringkasan pesanan, GMV, profit, dan grafik distribusi platform"
                            width={1368}
                            height={798}
                            fetchPriority="high"
                            className="block h-auto w-full rounded-xl border border-[#d5e0eb] shadow-sm dark:border-[#415774]"
                        />
                        <figcaption className="px-1 pt-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                            Pratinjau dashboard dengan data contoh.
                        </figcaption>
                    </figure>
                </section>

                <section
                    id="about"
                    className={
                        sectionSpacing +
                        " border-y border-[#dce4ee] bg-white dark:border-slate-700 dark:bg-slate-900"
                    }
                >
                    <div
                        className={
                            container +
                            " grid items-start gap-7 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-16"
                        }
                    >
                        <div>
                            <h2 className={sectionTitle}>Tentang Finesheet</h2>
                            <p className={bodyText + " mt-4 max-w-xl"}>
                                Finesheet membantu seller melihat hubungan
                                antara penjualan, stok, biaya barang, pembayaran
                                marketplace, biaya iklan, dan kewajiban kepada
                                supplier.
                            </p>
                        </div>
                        <dl className="grid gap-4 rounded-xl border border-[#dce4ee] bg-[#f6f8fb] p-5 sm:grid-cols-2 dark:border-slate-700 dark:bg-[#151d2b]">
                            <div className="flex gap-3">
                                <MapPin
                                    size={17}
                                    aria-hidden="true"
                                    className="mt-0.5 shrink-0 text-[#476796] dark:text-[#a8c4e6]"
                                />
                                <div>
                                    <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">
                                        Negara operasi
                                    </dt>
                                    <dd className="mt-1 text-sm font-semibold">
                                        {PUBLIC_SITE.country}
                                    </dd>
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <Mail
                                    size={17}
                                    aria-hidden="true"
                                    className="mt-0.5 shrink-0 text-[#476796] dark:text-[#a8c4e6]"
                                />
                                <div className="min-w-0">
                                    <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">
                                        Email resmi
                                    </dt>
                                    <dd className="mt-1 break-words text-sm">
                                        <a
                                            href={"mailto:" + PUBLIC_SITE.email}
                                            className={textLink}
                                        >
                                            {PUBLIC_SITE.email}
                                        </a>
                                    </dd>
                                </div>
                            </div>
                        </dl>
                    </div>
                </section>

                <section
                    id="features"
                    className={container + " " + sectionSpacing}
                >
                    <h2 className={sectionTitle}>
                        Fitur untuk operasional harian
                    </h2>
                    <div className="mt-7 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-[minmax(0,1.05fr)_1fr_1fr]">
                        {features.map(
                            ({
                                title,
                                description,
                                icon: Icon,
                                style,
                                iconStyle,
                                detailStyle,
                            }) => (
                                <article
                                    key={title}
                                    data-landing-feature
                                    className={
                                        "flex flex-col justify-center rounded-xl p-5 sm:p-6 " +
                                        style
                                    }
                                >
                                    <span
                                        className={
                                            "mb-4 grid h-10 w-10 place-items-center rounded-md " +
                                            iconStyle
                                        }
                                    >
                                        <Icon size={20} aria-hidden="true" />
                                    </span>
                                    <h3 className="text-lg font-bold">
                                        {title}
                                    </h3>
                                    <p
                                        className={
                                            "mt-1.5 max-w-sm text-sm leading-relaxed " +
                                            detailStyle
                                        }
                                    >
                                        {description}
                                    </p>
                                </article>
                            ),
                        )}
                    </div>
                </section>

                <section className="border-y border-[#dce4ee] bg-[#eff4f8] py-14 sm:py-16 dark:border-[#344b63] dark:bg-[#202e41]">
                    <div className={container}>
                        <h2 className={sectionTitle}>Mulai dalam 3 langkah</h2>
                        <ol className="mt-7 grid gap-3 sm:grid-cols-3 sm:gap-6">
                            {steps.map(
                                ({ title, description, icon: Icon }, index) => (
                                    <li
                                        key={title}
                                        className="border-t border-[#cfdceb] pt-4 dark:border-[#40536b]"
                                    >
                                        <div className="flex items-center gap-2 text-[#476796] dark:text-[#a8c4e6]">
                                            <Icon
                                                size={18}
                                                aria-hidden="true"
                                            />
                                            <span className="text-xs font-semibold tabular-nums">
                                                {index + 1}
                                            </span>
                                        </div>
                                        <h3 className="mt-3 text-base font-bold text-[#304674] dark:text-[#dbeaf8]">
                                            {title}
                                        </h3>
                                        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                            {description}
                                        </p>
                                    </li>
                                ),
                            )}
                        </ol>
                    </div>
                </section>

                <section
                    id="integrations"
                    className={container + " " + sectionSpacing}
                >
                    <h2 className={sectionTitle}>Integrasi platform</h2>
                    <p className={bodyText + " mt-3 max-w-2xl"}>
                        Hubungkan akun melalui otorisasi resmi masing-masing
                        platform. Finesheet menggunakan data sesuai izin yang
                        Anda berikan.
                    </p>
                    <ul className="mt-7 divide-y divide-[#e4eaf1] rounded-xl border border-[#dce4ee] bg-white px-5 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900 sm:px-6">
                        {integrations.map(
                            ({ name, logo, icon: Icon, description, href }) => (
                                <li
                                    key={name}
                                    className="grid items-center gap-2.5 py-4 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] md:gap-5"
                                >
                                    <div className="flex items-center gap-3">
                                        <span
                                            className={
                                                "grid h-9 w-9 shrink-0 place-items-center rounded-md " +
                                                (logo
                                                    ? "bg-white"
                                                    : "bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]")
                                            }
                                        >
                                            {logo ? (
                                                <img
                                                    src={logo}
                                                    alt=""
                                                    width={26}
                                                    height={26}
                                                    className="h-6 w-6 object-contain"
                                                    loading="lazy"
                                                />
                                            ) : (
                                                <Icon
                                                    size={19}
                                                    aria-hidden="true"
                                                />
                                            )}
                                        </span>
                                        <span className="font-bold text-[#304674] dark:text-[#dbeaf8]">
                                            {name}
                                        </span>
                                    </div>
                                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                        {description}
                                    </p>
                                    {href && (
                                        <a
                                            href={href}
                                            className={
                                                textLink +
                                                " inline-flex w-fit items-center gap-1.5 text-sm"
                                            }
                                        >
                                            Detail integrasi{" "}
                                            <ExternalLink
                                                size={14}
                                                aria-hidden="true"
                                            />
                                        </a>
                                    )}
                                </li>
                            ),
                        )}
                    </ul>
                </section>

                <PricingPlans signedIn={Boolean(authUser)} />

                {!authUser && (
                    <section className={container + " py-14 sm:py-20"}>
                        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#304674] p-6 text-white sm:p-8">
                            <h2 className="text-2xl font-bold tracking-tight">
                                Mulai kelola toko Anda
                            </h2>
                            <a
                                href="/register"
                                className={
                                    button +
                                    " bg-white text-[#304674] hover:bg-[#eff4f8] focus-visible:ring-offset-[#304674]"
                                }
                            >
                                Mulai Gratis{" "}
                                <ArrowRight size={16} aria-hidden="true" className="landing-action-arrow" />
                            </a>
                        </div>
                    </section>
                )}
            </main>

            <footer className="border-t border-[#dce4ee] bg-white py-9 dark:border-slate-700 dark:bg-slate-900">
                <div
                    className={
                        container +
                        " flex flex-wrap items-start justify-between gap-6"
                    }
                >
                    <div>
                        <a
                            href="/"
                            aria-label="Halaman utama Finesheet"
                            className={"inline-flex rounded-md " + focus}
                        >
                            <FinesheetLogo className="w-24" />
                        </a>
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                            &copy; {new Date().getFullYear()} Finesheet
                        </p>
                    </div>
                    <nav
                        aria-label="Dokumen publik Finesheet"
                        className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm"
                    >
                        <a href="/pricing" className={textLink}>Paket dan harga</a>
                        <a href="/tiktok-ads-integration" className={textLink}>
                            Integrasi TikTok Ads
                        </a>
                        <a href="/privacy-policy" className={textLink}>
                            Privacy Policy
                        </a>
                        <a href="/terms-of-service" className={textLink}>
                            Terms of Service
                        </a>
                    </nav>
                </div>
            </footer>

            {authUser && logoutOpen && (
                <ModalOverlay confirmation onBackdropClick={() => !signingOut && setLogoutOpen(false)}>
                    <section role="alertdialog" aria-modal="true" aria-labelledby="landing-logout-title" className="w-full max-w-sm p-6 text-slate-900 dark:text-slate-100">
                        <h2 id="landing-logout-title" className="finesheet-modal-title text-lg font-bold">
                            Keluar dari Finesheet?
                        </h2>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Anda dapat masuk kembali untuk melanjutkan pekerjaan.
                        </p>
                        <div
                            className="finesheet-modal-actions mt-5 flex flex-wrap justify-end gap-2"
                        >
                            <button
                                type="button"
                                onClick={() => setLogoutOpen(false)}
                                disabled={signingOut}
                                className={secondary}
                                autoFocus
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleLogout}
                                disabled={signingOut}
                                className={primary + " disabled:opacity-60"}
                            >
                                {signingOut ? "Memproses..." : "Keluar"}
                            </button>
                        </div>
                    </section>
                </ModalOverlay>
            )}
        </div>
    );
}
