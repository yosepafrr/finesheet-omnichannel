import '../css/app.css';
import './bootstrap';
import React, { useState, useEffect, lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axios from "axios";
import { BellRing, Store, Trash2, TriangleAlert, X } from "lucide-react";
import { PUBLIC_ROUTES } from "./publicSite";
import { AccessProvider, PAGE_PERMISSIONS, useAccess } from "./contexts/AccessContext";
import { navigate, startNavigation, useLocation } from "./navigation";
import { LanguageProvider, useLanguage } from "./localization/LanguageContext";
import AppLayout from "../views/components/layouts/AppLayout";

// Global axios config for handling 401 Unauthorized
axios.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response && error.response.status === 401) {
            if (!PUBLIC_ROUTES.includes(window.location.pathname)) {
                navigate('/login', { replace: true });
            }
        }
        return Promise.reject(error);
    }
);

// Lazy load pages
const LandingPage = lazy(() => import('./pages/LandingPage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const StoreList = lazy(() => import('./pages/StoreList'));
const ProductList = lazy(() => import('./pages/ProductList'));
const OrderList = lazy(() => import('./pages/OrderList'));
const ProfitTracker = lazy(() => import('./pages/ProfitTracker'));
const PayableRekap = lazy(() => import('./pages/PayableRekap'));
const BalanceSheet = lazy(() => import('./pages/BalanceSheet'));
const Cashflow = lazy(() => import('./pages/Cashflow'));
const Profile = lazy(() => import('./pages/Profile'));
const OrderDetail = lazy(() => import('./pages/OrderDetail'));
const MasterProductDetail = lazy(() => import('./pages/MasterProductDetail'));
const StockManagement = lazy(() => import('./pages/StockManagement'));
const ShopeeBoost = lazy(() => import('./pages/ShopeeBoost'));
const Login = lazy(() => import('./pages/auth/Login'));
const ForgotPassword = lazy(() => import('./pages/auth/PasswordRecovery'));
const ResetPassword = lazy(() => import('./pages/auth/PasswordRecovery').then(({ default: Page }) => ({ default: () => <Page reset /> })));
const Register = lazy(() => import('./pages/auth/Register'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('./pages/TermsOfService'));
const TiktokAdsIntegration = lazy(() => import('./pages/TiktokAdsIntegration'));
const TeamAccess = lazy(() => import('./pages/TeamAccess'));
const Subscription = lazy(() => import('./pages/Subscription'));
const FulfillmentSettings = lazy(() => import('./pages/FulfillmentSettings'));

// Route config
const routes = {
    '/': LandingPage,
    '/pricing': PricingPage,
    '/dashboard': Dashboard,
    '/stores': StoreList,
    '/products': ProductList,
    '/stock-management': StockManagement,
    '/shopee-boost': ShopeeBoost,
    '/orders': OrderList,
    '/profit-tracker': ProfitTracker,
    '/payable': PayableRekap,
    '/balance-sheet': BalanceSheet,
    '/cashflow': Cashflow,
    '/profile': Profile,
    '/team-access': TeamAccess,
    '/subscription': Subscription,
    '/fulfillment-settings': FulfillmentSettings,
    '/login': Login,
    '/forgot-password': ForgotPassword,
    '/reset-password': ResetPassword,
    '/register': Register,
    '/privacy-policy': PrivacyPolicy,
    '/terms-of-service': TermsOfService,
    '/tiktok-ads-integration': TiktokAdsIntegration,
};

const orderDetailPath = /^\/orders\/(\d+)$/;
const stockVariantPath = /^\/products\/master\/(\d+)\/stock\/(\d+)$/;
const masterProductPath = /^\/products\/master\/(\d+)$/;

function isPage(path) {
    return Object.hasOwn(routes, path) || orderDetailPath.test(path) || stockVariantPath.test(path) || masterProductPath.test(path);
}

function GlobalBanner() {
    const { text: { storeWarning } } = useLanguage();
    const [disconnectedStores, setDisconnectedStores] = useState(false);
    const [visible, setVisible] = useState(true);

    useEffect(() => {
        axios.get('/api/stores')
        .then(res => {
            const data = res.data;
            if (Array.isArray(data)) {
                const hasDisconnected = data.some(s => s.plan_active !== false && !s.is_active);
                setDisconnectedStores(hasDisconnected);
            }
        })
        .catch(() => {});
    }, []);

    if (!disconnectedStores || !visible) return null;

    return (
        <div className="fixed inset-x-4 top-[4.5rem] z-[9999] mx-auto max-w-2xl motion-safe:animate-[storeBannerEnter_0.3s_ease-out] sm:top-16 [body:has([data-account-alert])_&]:hidden">
            <div className="flex flex-col gap-3 rounded-xl border border-[#e7dccb] border-l-4 border-l-[#b28d60] bg-[#f8f4ec] px-3 py-3 shadow-md sm:flex-row sm:items-center sm:justify-between sm:px-4 dark:border-[#5b4b3b] dark:border-l-[#b28d60] dark:bg-[#39332b]">
                <div className="flex min-w-0 items-start gap-2.5" role="alert">
                    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[#f0e8da] text-[#805a32] dark:bg-[#504233] dark:text-[#efc891]">
                        <TriangleAlert size={17} />
                    </span>
                    <div>
                        <p className="text-sm font-bold text-[#604d37] dark:text-[#f2e6d3]">{storeWarning.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#6d5944] dark:text-[#ddcbb5]">{storeWarning.detail}</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 sm:shrink-0">
                    <button
                        type="button"
                        onClick={() => setVisible(false)}
                        className="rounded-lg px-3 py-2 text-sm font-semibold text-[#604d37] transition-colors hover:bg-[#f0e8da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b28d60] dark:text-[#f2e6d3] dark:hover:bg-[#504233]"
                    >
                        {storeWarning.later}
                    </button>
                    <button
                        type="button"
                        onClick={() => { setVisible(false); navigate('/stores'); }}
                        className="rounded-lg bg-[#304674] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#25395f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8f4ec] dark:bg-[#395585] dark:hover:bg-[#45608e] dark:focus-visible:ring-offset-[#39332b]"
                    >
                        {storeWarning.reconnect}
                    </button>
                </div>
            </div>
            <style>{`
                @keyframes storeBannerEnter {
                    from { opacity: 0; transform: translateY(-8px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
}

// Page loading skeleton
function PageLoader() {
    return (
        <div className="flex items-center justify-center h-full min-h-[60vh]">
            <div className="flex flex-col items-center gap-4">
                <div className="w-10 h-10 border-4 border-slate-200 dark:border-slate-700 border-t-[#304674] dark:border-t-blue-500 rounded-full animate-spin"></div>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-medium animate-pulse">Loading...</p>
            </div>
        </div>
    );
}

import { Toaster, toast } from 'react-hot-toast';

let currentEchoUserId = null;

// Initialize Echo listeners for the authenticated user to prevent data & notification leakage
export function initEchoForUser(userId) {
    if (!window.Echo || !userId) return;
    
    // Already subscribed to this user
    if (currentEchoUserId === Number(userId)) {
        return;
    }

    // Always leave public channels and any previous user's private channels
    try {
        window.Echo.leave('orders');
        window.Echo.leave('payables');
        if (currentEchoUserId) {
            window.Echo.leave(`orders.${currentEchoUserId}`);
            window.Echo.leave(`payables.${currentEchoUserId}`);
        }
    } catch (e) {
        console.warn('Echo: cleanup error before subscribe', e);
    }

    currentEchoUserId = Number(userId);
    console.log(`Echo: Subscribing to private channels for user ${userId}...`);
    
    window.Echo.private(`orders.${userId}`)
        .listen('.OrderCreated', (e) => {
            // Defense-in-depth: Verify that event payload user_id matches the subscribed user
            if (e.user_id && Number(e.user_id) !== Number(userId)) {
                console.warn(`[Echo] Security check: Dropping notification belonging to user ${e.user_id} (active user: ${userId})`);
                return;
            }

            console.log('OrderCreated event received for user:', e);
            
            let soundUrl = '';
            const platformName = (e.platform || '').toLowerCase();
            if (platformName.includes('shopee')) {
                soundUrl = '/sound/shopee_sound.mp3';
            } else if (platformName.includes('tiktok')) {
                soundUrl = '/sound/tiktok_sound.mp3';
            }
            
            if (soundUrl) {
                const audio = new Audio(soundUrl);
                audio.play().catch(err => console.log('Auto-play sound failed:', err));
            }

            // Dispatch a global event so other components (like PayableRekap) can auto-refresh
            window.dispatchEvent(new CustomEvent('order-created', { detail: e }));
        })
        .listen('.OrderUpdated', (e) => {
            if (e.user_id && Number(e.user_id) !== Number(userId)) return;
            console.log('OrderUpdated event received for user:', e);
            window.dispatchEvent(new CustomEvent('order-updated', { detail: e }));
        })
        .listen('.ProfitAnalyticsUpdated', (e) => {
            if (e.user_id && Number(e.user_id) !== Number(userId)) return;
            console.log('ProfitAnalyticsUpdated event received for user:', e);
            window.dispatchEvent(new CustomEvent('profit-analytics-updated', { detail: e }));
        });

    window.Echo.private(`payables.${userId}`)
        .listen('.PayableUpdated', (e) => {
            if (e.user_id && Number(e.user_id) !== Number(userId)) return;
            console.log('PayableUpdated event received for user:', e);
            window.dispatchEvent(new CustomEvent('payable-updated', { detail: e }));
        });
}

export function cleanupEcho() {
    if (!window.Echo) return;
    try {
        window.Echo.leave('orders');
        window.Echo.leave('payables');
        if (currentEchoUserId) {
            window.Echo.leave(`orders.${currentEchoUserId}`);
            window.Echo.leave(`payables.${currentEchoUserId}`);
            currentEchoUserId = null;
        }
    } catch (e) {
        console.warn('cleanupEcho error', e);
    }
}

window.initEchoForUser = initEchoForUser;
window.cleanupEcho = cleanupEcho;

// Auto-initialize if authUser exists on blade render
if (window.Echo && window.authUser && window.authUser.id) {
    initEchoForUser(window.authUser.id);
}

function OrderNotificationCenter() {
    const [notifications, setNotifications] = useState([]);

    useEffect(() => {
        const handleOrderCreated = (event) => {
            const notification = event.detail;
            if (!notification?.order_sn) return;

            setNotifications((current) => [
                notification,
                ...current.filter((item) => String(item.order_sn) !== String(notification.order_sn)),
            ]);
        };

        window.addEventListener('order-created', handleOrderCreated);
        return () => window.removeEventListener('order-created', handleOrderCreated);
    }, []);

    const dismiss = (orderSn) => {
        setNotifications((current) => current.filter(
            (item) => String(item.order_sn) !== String(orderSn),
        ));
    };

    const openOrderList = (notification) => {
        const params = new URLSearchParams({
            source: 'notification',
            store_id: String(notification.store_id),
            filter: 'perlu_dikirim',
            shipping_process: 'needs_processing',
        });

        dismiss(notification.order_sn);
        navigate(`/orders?${params.toString()}`);
    };

    if (notifications.length === 0) return null;

    return (
        <aside
            className="fixed right-3 top-3 z-[10000] flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-sm flex-col gap-2 sm:right-5 sm:top-5"
            aria-label="Notifikasi pesanan baru"
        >
            <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain pr-1">
                {notifications.map((notification) => {
                    const platformName = String(notification.platform || '').toLowerCase();
                    const isShopee = platformName.includes('shopee');

                    return (
                        <div
                            key={notification.order_sn}
                            role="button"
                            tabIndex={0}
                            onClick={() => openOrderList(notification)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    openOrderList(notification);
                                }
                            }}
                            className="group w-full cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl shadow-slate-900/10 transition hover:border-[#304674]/40 hover:shadow-2xl dark:border-slate-700 dark:bg-slate-900"
                        >
                            <div className="flex items-start gap-3 p-4">
                                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${isShopee ? 'bg-orange-50' : 'bg-slate-100 dark:bg-slate-800'}`}>
                                    <img
                                        src={isShopee ? '/Marketplace-logo/shopee.png' : '/Marketplace-logo/tts.png'}
                                        alt=""
                                        className="h-6 w-6 object-contain"
                                    />
                                </div>

                                <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                                                <BellRing className="h-3.5 w-3.5 text-[#304674] dark:text-blue-400" />
                                                Pesanan baru
                                            </p>
                                            <p className="mt-0.5 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                                                {notification.order_sn}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                dismiss(notification.order_sn);
                                            }}
                                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                            title="Tutup notifikasi"
                                            aria-label="Tutup notifikasi"
                                        >
                                            <X className="h-4 w-4" />
                                        </button>
                                    </div>

                                    <p className="mt-2 truncate text-sm font-semibold text-slate-700 dark:text-slate-200" title={notification.product_name}>
                                        {notification.product_name || 'Detail produk sedang dimuat'}
                                    </p>
                                    <div className="mt-2 flex min-w-0 items-center gap-2 text-xs">
                                        <span className={`shrink-0 rounded px-2 py-1 font-semibold ${isShopee ? 'bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-cyan-300'}`}>
                                            {isShopee ? 'Shopee' : 'TikTok Shop'}
                                        </span>
                                        <span className="flex min-w-0 items-center gap-1 truncate font-medium text-slate-500 dark:text-slate-400" title={notification.store_name}>
                                            <Store className="h-3.5 w-3.5 shrink-0" />
                                            <span className="truncate">{notification.store_name || 'Toko tidak diketahui'}</span>
                                        </span>
                                    </div>
                                    <p className="mt-2 text-[11px] font-medium text-[#304674] dark:text-blue-400">
                                        Buka pesanan perlu diproses
                                    </p>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {notifications.length >= 3 && (
                <button
                    type="button"
                    onClick={() => setNotifications([])}
                    className="flex w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 shadow-lg transition hover:bg-slate-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                    <Trash2 className="h-4 w-4" />
                    Hapus semua notifikasi
                </button>
            )}
        </aside>
    );
}

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error("ErrorBoundary caught an error:", error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-4">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                    </div>
                    <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200 mb-2">Terjadi Kesalahan Halaman</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-md">
                        Halaman mengalami kendala saat dimuat. Silakan muat ulang halaman atau kembali ke beranda.
                    </p>
                    <button
                        onClick={() => {
                            this.setState({ hasError: false, error: null });
                            window.location.reload();
                        }}
                        className="px-5 py-2.5 bg-[#304674] dark:bg-blue-600 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity shadow-sm"
                    >
                        Muat Ulang Halaman
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

function AccessDenied({ permission, homeRoute, planName, unavailable }) {
    return (
        <AppLayout>
            <div className="flex min-h-[65vh] items-center justify-center p-4">
                <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-700 dark:bg-slate-800">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10">
                        <span className="material-symbols-rounded">lock</span>
                    </div>
                    <h1 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">Akses dibatasi</h1>
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                        {unavailable ? "Profil ini melebihi batas paket. Gunakan menu akun untuk kembali ke mode Owner."
                            : planName ? `Fitur ini tidak tersedia di paket ${planName}.`
                            : "Profil aktif tidak memiliki izin untuk membuka halaman ini."}
                    </p>
                    <p className="mt-3 text-xs font-medium text-slate-400">{permission}</p>
                    {!unavailable && <button type="button" onClick={() => navigate(homeRoute)} className="mt-6 rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white">
                        {homeRoute === "/subscription" ? "Lihat langganan" : "Buka halaman utama"}
                    </button>}
                </div>
            </div>
        </AppLayout>
    );
}

function App() {
    const location = useLocation();
    const currentRoute = location.split(/[?#]/)[0];
    const isPublicRoute = PUBLIC_ROUTES.includes(currentRoute);
    const access = useAccess();
    const { language } = useLanguage();

    useEffect(() => {
        document.documentElement.lang = isPublicRoute ? "id" : language;
    }, [isPublicRoute, language]);

    useEffect(() => {
        console.log('App Mounted');

        if (window.flashMessages?.success) {
            toast.success(window.flashMessages.success);
        }
        if (window.flashMessages?.error) {
            toast.error(window.flashMessages.error, { duration: 8000 });
        }
        window.flashMessages = {};
    }, []);

    let PageComponent = routes[currentRoute];
    let routeParams = {};
    const stockManagementMatch = currentRoute.match(stockVariantPath);

    // Dynamic routing fallback if no exact match
    if (!PageComponent) {
        // e.g. /orders/123
        const orderMatch = currentRoute.match(orderDetailPath);
        if (orderMatch) {
            PageComponent = OrderDetail;
            routeParams = { id: orderMatch[1] };
        }

        if (stockManagementMatch) {
            PageComponent = StockManagement;
            routeParams = {
                productId: stockManagementMatch[1],
                focusVariantId: stockManagementMatch[2],
            };
        }

        const masterProductMatch = currentRoute.match(masterProductPath);
        if (masterProductMatch) {
            PageComponent = MasterProductDetail;
            routeParams = { id: masterProductMatch[1] };
        }
    }

    const baseRoute = stockManagementMatch
        ? '/stock-management'
        : currentRoute.startsWith('/orders/')
            ? '/orders'
            : currentRoute.startsWith('/products/master/')
                ? '/products'
                : currentRoute;
    const requiredPermission = stockManagementMatch ? 'stock.skus.view' : PAGE_PERMISSIONS[baseRoute];
    const ownerOnlyRoute = ["/profile", "/team-access", "/subscription"].includes(baseRoute);
    const deniedByPermission = !isPublicRoute && !access.loading && requiredPermission && !access.can(requiredPermission);

    useEffect(() => {
        if (!PageComponent) {
            navigate('/', { replace: true });
        } else if (currentRoute === "/dashboard" && deniedByPermission && access.homeRoute !== "/dashboard") {
            navigate(access.homeRoute, { replace: true });
        }
    }, [access.homeRoute, currentRoute, deniedByPermission, PageComponent]);

    if (!isPublicRoute && !access.loading && access.operator_available === false) {
        return <AccessDenied unavailable />;
    }
    if (!isPublicRoute && !access.loading && !access.plan_access?.simulation && (
        access.plan_access?.restricted_routes.includes(baseRoute)
        || (currentRoute.startsWith("/products/master/") && !access.canFeature("master_sku"))
    )) {
        return <AccessDenied planName={access.plan_access?.name} homeRoute={access.is_owner_mode ? "/subscription" : access.homeRoute} />;
    }
    if (!isPublicRoute && !access.loading && ownerOnlyRoute && !access.is_owner_mode) {
        return <AccessDenied permission="Owner" homeRoute={access.homeRoute} />;
    }
    if (deniedByPermission) {
        return <AccessDenied permission={requiredPermission} homeRoute={access.homeRoute} />;
    }

    if (!PageComponent) {
        return <PageLoader />;
    }

    return (
        <ErrorBoundary>
            {!isPublicRoute && <GlobalBanner />}
            {!isPublicRoute && <OrderNotificationCenter />}
            <Toaster containerStyle={{ zIndex: 10030 }} />
            <Suspense fallback={<PageLoader />}>
                <PageComponent key={PageComponent === StockManagement ? location : currentRoute} routeParams={routeParams} />
            </Suspense>
        </ErrorBoundary>
    );
}

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            refetchOnWindowFocus: false,
            retry: 1,
        },
    },
});

const container = document.getElementById("app");
if (container) {
    if (!window.__finesheet_root) {
        startNavigation(isPage);
        window.__finesheet_root = ReactDOM.createRoot(container);
    }
    window.__finesheet_root.render(
        <QueryClientProvider client={queryClient}>
            <LanguageProvider>
                <AccessProvider>
                    <App />
                </AccessProvider>
            </LanguageProvider>
        </QueryClientProvider>
    );
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("Gagal mengaktifkan halaman offline Finesheet.", error);
    });
}
