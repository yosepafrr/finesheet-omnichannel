import { useEffect, useState } from "react";
import { useLocation } from "@/navigation";
import { useLanguage } from "@/localization/LanguageContext";
import FinesheetLogo from "@/components/FinesheetLogo";
import { LockKeyhole } from "lucide-react";

export default function Sidebar({ isMobileOpen, closeMobile, access }) {
    const normalizedRoute = useLocation().split(/[?#]/)[0];
    const { text: { nav } } = useLanguage();
    const can = (permission) => access?.can?.(permission) ?? true;

    const [sidebarCollapsed, setSidebarCollapsed] = useState(
        JSON.parse(localStorage.getItem("sidebarCollapsed")) || false,
    );

    const [openSubmenus, setOpenSubmenus] = useState(
        JSON.parse(localStorage.getItem("sidebarState")) || {},
    );

    useEffect(() => {
        localStorage.setItem(
            "sidebarCollapsed",
            JSON.stringify(sidebarCollapsed),
        );
    }, [sidebarCollapsed]);

    useEffect(() => {
        localStorage.setItem("sidebarState", JSON.stringify(openSubmenus));
    }, [openSubmenus]);

    const toggleSidebar = () => {
        setSidebarCollapsed(!sidebarCollapsed);
        if (!sidebarCollapsed) setOpenSubmenus({});
    };

    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth < 1024) {
                setSidebarCollapsed(false);
            }
        };
        handleResize();
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, []);

    const toggleMenu = (menu) => {
        if (sidebarCollapsed) {
            setSidebarCollapsed(false);
            setTimeout(
                () =>
                    setOpenSubmenus((prev) => ({
                        ...prev,
                        [menu]: !prev[menu],
                    })),
                150,
            );
        } else {
            setOpenSubmenus((prev) => ({ ...prev, [menu]: !prev[menu] }));
        }
    };

    const isActive = (path) => normalizedRoute === path
        || (path === "/stock-management" && /^\/products\/master\/\d+\/stock\/\d+$/.test(normalizedRoute));
    const isSubmenuActive = (paths) => paths.some(p => normalizedRoute === p);

    const navItemClass = (path) =>
        `group flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 relative ${
            isActive(path)
                ? "bg-[#304674] text-white shadow-md shadow-[#304674]/20 dark:bg-blue-600 dark:shadow-blue-900/20"
                : "text-slate-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800/50 hover:text-[#304674] dark:hover:text-blue-400"
        }`;

    const submenuItemClass = (path) =>
        `px-3 py-2 text-sm font-medium rounded-lg transition-colors duration-300 ${
            isActive(path)
                ? "bg-[#304674] text-white shadow-md shadow-[#304674]/20 dark:bg-blue-600 dark:shadow-blue-900/20"
                : "text-slate-500 hover:text-[#304674] hover:bg-gray-100 dark:hover:bg-slate-800/50 transition-colors"
        }`;

    const expandListClass = (menuKey, subPaths) =>
        `w-full group flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-300 relative text-sm text-slate-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800/50 hover:text-[#304674] dark:hover:text-blue-400
        ${(openSubmenus[menuKey] || isSubmenuActive(subPaths)) ? "bg-slate-50 dark:bg-slate-800/30 text-[#304674] dark:text-blue-400 font-medium" : "font-medium"}`;

    const simulationLock = (path) => {
        if (!access?.simulation?.restricted_routes?.includes(path)) return null;
        return (
            <span title={nav.simulatedRestriction} className={sidebarCollapsed ? "absolute right-1 top-1" : "ml-auto shrink-0"}>
                <LockKeyhole size={sidebarCollapsed ? 11 : 14} aria-hidden="true" />
                <span className="sr-only">{nav.simulatedRestriction}</span>
            </span>
        );
    };

    const renderTooltip = (text) => {
        if (!sidebarCollapsed) return null;
        return (
            <div className="fixed ml-[60px] px-2.5 py-1.5 bg-slate-800 dark:bg-slate-700 text-white text-xs font-medium rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-[500] shadow-md border border-slate-700 pointer-events-none">
                {text}
            </div>
        );
    };

    const handleNav = () => {
        if (isMobileOpen) closeMobile();
    };

    return (
        <>
            {/* MOBILE OVERLAY */}
            {isMobileOpen && (
                <div
                    onClick={closeMobile}
                    className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] lg:hidden transition-opacity"
                />
            )}

            {/* SIDEBAR */}
            <aside
                id="app-navigation"
                className={`flex-shrink-0 fixed inset-y-0 left-0 z-[70] flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl lg:shadow-none transition-all duration-300 ease-in-out lg:relative lg:z-[90] lg:translate-x-0
                ${isMobileOpen ? "visible translate-x-0" : "invisible -translate-x-full lg:visible"}
                ${sidebarCollapsed ? "w-[70px]" : "w-64"}`}
            >
                {/* MOBILE DRAWER HEADER */}
                <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200 dark:border-slate-800 lg:hidden flex-shrink-0 bg-white dark:bg-slate-900">
                    <FinesheetLogo />
                    <button
                        onClick={closeMobile}
                        className="p-2 -mr-2 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus:outline-none active:scale-95"
                        aria-label="Tutup menu"
                    >
                        <span className="material-symbols-rounded text-2xl leading-none">close</span>
                    </button>
                </div>

                {/* COLLAPSE BUTTON */}
                <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-label={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
                    aria-expanded={!sidebarCollapsed}
                    className="hidden lg:flex absolute -right-4 top-1/2 w-10 h-10 aspect-square bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full items-center justify-center text-slate-400 hover:text-[#304674] dark:hover:text-blue-400 hover:border-[#304674] shadow-md transition-all duration-300 z-50 focus:outline-none"
                >
                    <span
                        className={`material-symbols-rounded text-md transform transition-transform duration-300 origin-center ${sidebarCollapsed ? "rotate-180" : ""}`}
                    >
                        chevron_left
                    </span>
                </button>

                {/* NAVIGATION */}
                <div className="flex-1 px-3 py-4 lg:py-6 space-y-1.5 overflow-y-auto overflow-x-hidden hide-scrollbar">
                    {can('dashboard.view') && <a href="/dashboard" onClick={handleNav} className={navItemClass('/dashboard')}>
                        <span className="material-symbols-rounded text-xl">
                            space_dashboard
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-medium whitespace-nowrap text-sm">
                                {nav.dashboard}
                            </span>
                        )}
                        {renderTooltip(nav.dashboard)}
                    </a>}

                    {can('stores.view') && <a href="/stores" onClick={handleNav} className={navItemClass('/stores')}>
                        <span className="material-symbols-rounded text-xl shrink-0">
                            store
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-medium whitespace-nowrap text-sm">
                                {nav.stores}
                            </span>
                        )}
                        {renderTooltip(nav.stores)}
                    </a>}

                    {can('products.view') && <a href="/products" onClick={handleNav} className={navItemClass('/products')}>
                        <span className="material-symbols-rounded text-xl shrink-0">
                            apparel
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-medium whitespace-nowrap text-sm">
                                {nav.products}
                            </span>
                        )}
                        {renderTooltip(nav.products)}
                    </a>}

                    {can('stock.view') && <a href="/stock-management" onClick={handleNav} className={navItemClass('/stock-management')}>
                        <span className="material-symbols-rounded text-xl shrink-0">
                            inventory_2
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-medium whitespace-nowrap text-sm">
                                {nav.stock}
                            </span>
                        )}
                        {simulationLock("/stock-management")}
                        {renderTooltip(nav.stock)}
                    </a>}

                    {can('products.boost.manage') && <a href="/shopee-boost" onClick={handleNav} className={navItemClass('/shopee-boost')}>
                        <span className="material-symbols-rounded text-xl shrink-0">trending_up</span>
                        {!sidebarCollapsed && <span className="font-medium whitespace-nowrap text-sm">{nav.boost}</span>}
                        {renderTooltip(nav.boost)}
                    </a>}

                    {can('orders.view') && <a href="/orders" onClick={handleNav} className={navItemClass('/orders')}>
                        <span className="material-symbols-rounded text-xl shrink-0">
                            shopping_cart
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-medium whitespace-nowrap text-sm">
                                {nav.orders}
                            </span>
                        )}
                        {renderTooltip(nav.orders)}
                    </a>}

                    {can('fulfillment.settings.manage') && <a href="/fulfillment-settings" onClick={handleNav} className={navItemClass('/fulfillment-settings')}>
                        <span className="material-symbols-rounded text-xl shrink-0">
                            package_2
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-medium whitespace-nowrap text-sm">
                                {nav.fulfillment}
                            </span>
                        )}
                        {renderTooltip(nav.fulfillment)}
                    </a>}

                    <div className="my-4 border-t border-slate-100 dark:border-slate-800 mx-2"></div>

                    {/* FINANCE */}
                    {(can('finance.profit.view') || can('finance.payable.manage') || can('finance.cashflow.manage')) && <div>
                        <button
                            type="button"
                            onClick={() => toggleMenu("finance")}
                            aria-label={nav.finance}
                            aria-expanded={!sidebarCollapsed && Boolean(openSubmenus.finance)}
                            className={expandListClass("finance", ['/profit-tracker', '/payable', '/balance-sheet', '/cashflow'])}
                        >
                            <div className="flex items-center gap-3">
                                <span className="material-symbols-rounded text-xl shrink-0">
                                    finance_mode
                                </span>
                                {!sidebarCollapsed && (
                                    <span className="whitespace-nowrap">
                                        {nav.finance}
                                    </span>
                                )}
                            </div>
                            {!sidebarCollapsed && (
                                <span
                                    className={`material-symbols-rounded text-lg transition-transform duration-300 ${openSubmenus.finance ? "rotate-180" : ""}`}
                                >
                                    expand_more
                                </span>
                            )}
                            {renderTooltip(nav.finance)}
                        </button>
                        {openSubmenus.finance && !sidebarCollapsed && (
                            <div className="flex flex-col gap-1 mt-1 ml-6 pl-4 border-l-2 border-gray-300 dark:border-slate-700 overflow-hidden">
                                {can('finance.profit.view') && <a
                                    href="/profit-tracker"
                                    onClick={handleNav}
                                    className={submenuItemClass('/profit-tracker') + " flex items-center gap-2"}
                                >
                                    {nav.profit}
                                    {simulationLock("/profit-tracker")}
                                </a>}
                                {can('finance.payable.manage') && <a
                                    href="/payable"
                                    onClick={handleNav}
                                    className={submenuItemClass('/payable') + " flex items-center gap-2"}
                                >
                                    {nav.suppliers}
                                    {simulationLock("/payable")}
                                </a>}
                                {can('finance.cashflow.manage') && <a
                                    href="/balance-sheet"
                                    onClick={handleNav}
                                    className={submenuItemClass('/balance-sheet') + " flex items-center gap-2"}
                                >
                                    {nav.balance}
                                    {simulationLock("/balance-sheet")}
                                </a>}
                                {can('finance.cashflow.manage') && <a
                                    href="/cashflow"
                                    onClick={handleNav}
                                    className={submenuItemClass('/cashflow') + " flex items-center gap-2"}
                                >
                                    {nav.cashflow}
                                    {simulationLock("/cashflow")}
                                </a>}
{/* 
                                <a
                                    href="/ads"
                                    onClick={handleNav}
                                    className={submenuItemClass('/ads')}
                                >
                                    Ads
                                </a> */}
                            </div>
                        )}
                    </div>}

                    {access?.is_owner_mode && (
                        <>
                            <div className="my-4 border-t border-slate-100 dark:border-slate-800 mx-2"></div>
                            <a href="/subscription" onClick={handleNav} className={navItemClass('/subscription')}>
                                <span className="material-symbols-rounded text-xl shrink-0">workspace_premium</span>
                                {!sidebarCollapsed && <span className="font-medium whitespace-nowrap text-sm">{nav.subscription}</span>}
                                {renderTooltip(nav.subscription)}
                            </a>
                            {access.canFeature("operators") && <a href="/team-access" onClick={handleNav} className={navItemClass('/team-access')}>
                                <span className="material-symbols-rounded text-xl shrink-0">admin_panel_settings</span>
                                {!sidebarCollapsed && <span className="font-medium whitespace-nowrap text-sm">{nav.team}</span>}
                                {simulationLock("/team-access")}
                                {renderTooltip(nav.team)}
                            </a>}
                        </>
                    )}

                    {/* ORDERS */}
                    {/* <div>
                        <button
                            onClick={() => toggleMenu("orders")}
                            className={expandListClass("orders", ['/orders'])}
                        >
                            <div className="flex items-center gap-3">
                                <span className="material-symbols-rounded text-xl shrink-0">
                                    shopping_bag
                                </span>
                                {!sidebarCollapsed && (
                                    <span className="whitespace-nowrap">
                                        Orders
                                    </span>
                                )}
                            </div>
                            {!sidebarCollapsed && (
                                <span
                                    className={`material-symbols-rounded text-lg transition-transform duration-300 ${openSubmenus.orders ? "rotate-180" : ""}`}
                                >
                                    expand_more
                                </span>
                            )}
                            {renderTooltip("Orders")}
                        </button>
                        {openSubmenus.orders && !sidebarCollapsed && (
                            <div className="flex flex-col gap-1 mt-1 ml-6 pl-4 border-l-2 border-gray-300 dark:border-slate-700 overflow-hidden">
                                <a
                                    href="/orders"
                                    onClick={handleNav}
                                    className={submenuItemClass('/orders')}
                                >
                                    {nav.orders}
                                </a>
                            </div>
                        )}
                    </div> */}
                </div>

            </aside>
        </>
    );
}
