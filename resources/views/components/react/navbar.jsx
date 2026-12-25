import ModalOverlay from "@/components/ui/ModalOverlay";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, User, Settings, LogOut, ChevronDown, ShieldCheck, LockKeyhole, Languages } from "lucide-react";
import axios from "axios";
import { getDefaultAccessRoute } from "../../../js/contexts/AccessContext";
import { navigate } from "@/navigation";
import { languages, useLanguage } from "@/localization/LanguageContext";
import AccountBell from "@/components/AccountBell";
import FinesheetSelect from "@/components/ui/FinesheetSelect";
import FinesheetLogo from "@/components/FinesheetLogo";

export default function Navigation({ onMenuClick, isMenuOpen, access }) {
    const { language, changeLanguage, text: { account, common, nav } } = useLanguage();
    const profileName = access?.active_profile?.name;
    const ownerName = access?.is_owner_mode ? access.display_name?.trim() : null;
    const accountLabel = access?.is_owner_mode ? ownerName || account.owner : profileName || account.operator;
    const modeLabel = ownerName ? account.owner : !access?.is_owner_mode && profileName ? account.operator : null;
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
    const [isDark, setIsDark] = useState(false);
    const [isOwnerModalOpen, setIsOwnerModalOpen] = useState(false);
    const [ownerPassword, setOwnerPassword] = useState("");
    const [ownerError, setOwnerError] = useState("");
    const [switching, setSwitching] = useState(false);
    const dropdownRef = useRef(null);

    // Inisialisasi Dark Mode
    useEffect(() => {
        if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
            setIsDark(true);
            document.documentElement.classList.add('dark');
        } else {
            setIsDark(false);
            document.documentElement.classList.remove('dark');
        }
    }, []);

    const toggleDark = () => {
        if (isDark) {
            document.documentElement.classList.remove('dark');
            localStorage.theme = 'light';
            setIsDark(false);
        } else {
            document.documentElement.classList.add('dark');
            localStorage.theme = 'dark';
            setIsDark(true);
        }
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (
                dropdownRef.current &&
                !dropdownRef.current.contains(e.target)
            ) {
                setIsProfileOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () =>
            document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleLogout = async () => {
        try {
            if (typeof window.cleanupEcho === 'function') {
                window.cleanupEcho();
            }
            await axios.post("/logout");
        } catch (error) {
            console.error("Logout failed:", error);
        } finally {
            window.location.replace("/");
        }
    };

    const switchProfile = async (profileId) => {
        setSwitching(true);
        try {
            await axios.post("/api/access/switch-profile", { profile_id: profileId });
            const nextAccess = await access.refresh();
            setIsProfileOpen(false);
            navigate(getDefaultAccessRoute(nextAccess));
        } finally {
            setSwitching(false);
        }
    };

    const switchToOwner = async (event) => {
        event.preventDefault();
        setOwnerError("");
        setSwitching(true);
        try {
            await axios.post("/api/access/switch-owner", { password: ownerPassword });
            setOwnerPassword("");
            setIsOwnerModalOpen(false);
            const nextAccess = await access.refresh();
            navigate(getDefaultAccessRoute(nextAccess));
        } catch (error) {
            setOwnerError(error.response?.data?.errors?.password?.[0] || account.ownerError);
        } finally {
            setSwitching(false);
        }
    };

    return (
        <>
        <nav className="relative z-20 lg:z-30 w-full h-16 sm:h-[55px] bg-white/90 backdrop-blur-md dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 shadow-sm transition-all duration-300">
            <div className="h-full mx-auto px-2 sm:px-6 lg:px-8">
                <div className="flex justify-between items-center h-full">
                    {/* --- KIRI: Menu Mobile & Logo --- */}
                    <div className="flex items-center gap-1.5 sm:gap-3">
                        <button
                            type="button"
                            aria-label={account.openMenu}
                            aria-controls="app-navigation"
                            aria-expanded={isMenuOpen}
                            onClick={onMenuClick}
                            className="lg:hidden p-2 -ml-2 rounded-xl text-slate-500 hover:text-[#304674] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus:outline-none"
                        >
                            <Menu className="w-6 h-6" />
                        </button>

                        <div className="flex shrink-0 flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                            <a
                                href="/"
                                className="rounded-md transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2]"
                            >
                                <FinesheetLogo className="w-16 min-[360px]:w-[5.25rem] sm:w-24" />
                            </a>
                            {access?.plan_access && (
                                <span className="whitespace-nowrap rounded-sm bg-[#e1eaf3] px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-[#304674] dark:bg-[#2c3f54] dark:text-[#dbeaf8] sm:px-2 sm:py-1 sm:text-xs">
                                    {access.plan_access.simulation ? `Simulasi ${access.plan_access.name}` : access.plan_access.name}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* --- KANAN: Theme Toggle & Profil --- */}
                    <div className="flex items-center gap-0.5 min-[360px]:gap-1 sm:gap-3">
                        {!access?.loading && access?.is_owner_mode && <AccountBell />}
                        <button
                            onClick={toggleDark}
                            className="p-2 text-slate-500 hover:text-[#304674] hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors active:scale-95 focus:outline-none"
                            aria-label={account.theme}
                        >
                            {isDark ? (
                                // Moon Icon
                                <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
                                </svg>
                            ) : (
                                // Sun Icon
                                <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="12" cy="12" r="5"></circle>
                                    <line x1="12" y1="1" x2="12" y2="3"></line>
                                    <line x1="12" y1="21" x2="12" y2="23"></line>
                                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                                    <line x1="1" y1="12" x2="3" y2="12"></line>
                                    <line x1="21" y1="12" x2="23" y2="12"></line>
                                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
                                </svg>
                            )}
                        </button>

                        <FinesheetSelect
                            value={language}
                            onChange={changeLanguage}
                            options={languages}
                            displayLabel={language.toUpperCase()}
                            ariaLabel={account.language}
                            icon={Languages}
                            compact
                            showOptionIcons={false}
                            className="w-[4.5rem] shrink-0 min-[360px]:w-[5.25rem] sm:w-24"
                            triggerClassName="gap-1.5 px-1.5 [&_.fs-select-icon]:size-5 sm:gap-2 sm:px-2"
                            menuMinWidth={172}
                        />

                        <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1 hidden sm:block"></div>

                        <div ref={dropdownRef} className="relative">
                            <button
                                type="button"
                                onClick={() => setIsProfileOpen((open) => !open)}
                                aria-label={account.menu}
                                aria-expanded={isProfileOpen}
                                className="flex items-center gap-1 rounded-lg px-1 py-1.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 sm:gap-2 sm:px-2.5"
                            >
                                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#304674] text-xs font-bold text-white">
                                    {accountLabel.charAt(0).toUpperCase()}
                                </div>
                                <div className="hidden min-w-0 text-left md:block">
                                    <p className="max-w-[140px] truncate text-xs font-bold text-slate-800 dark:text-white">
                                        {accountLabel}
                                    </p>
                                    {modeLabel && <p className="text-[10px] font-medium text-slate-400">{modeLabel}</p>}
                                </div>
                                <ChevronDown aria-hidden="true" className={`hidden h-4 w-4 transition min-[360px]:block ${isProfileOpen ? "rotate-180" : ""}`} />
                            </button>

                            {isProfileOpen && (
                                <div className="absolute right-0 top-[calc(100%+8px)] z-[200] max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                                    <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                                        <p className="text-sm font-bold text-slate-900 dark:text-white">{accountLabel}</p>
                                    </div>

                                    {access?.is_owner_mode && access.canFeature("operators") && (
                                        <div className="p-2">
                                            <p className="px-2 py-1.5 text-[10px] font-bold uppercase text-slate-400">{account.switchMode}</p>
                                            {(access?.available_profiles || []).map((profile) => (
                                                <button key={profile.id} type="button" disabled={switching} onClick={() => switchProfile(profile.id)} className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800">
                                                    <ShieldCheck className="h-4 w-4 text-[#304674] dark:text-blue-400" />
                                                    <span className="truncate">{profile.name}</span>
                                                </button>
                                            ))}
                                            {(access?.available_profiles || []).length === 0 && <p className="px-3 py-2 text-xs text-slate-400">{account.noOperator}</p>}
                                        </div>
                                    )}
                                    {!access?.is_owner_mode && (
                                        <div className="p-2">
                                            <button type="button" onClick={() => { setIsProfileOpen(false); setIsOwnerModalOpen(true); }} className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">
                                                <LockKeyhole className="h-4 w-4 text-amber-500" />
                                                {account.returnOwner}
                                            </button>
                                        </div>
                                    )}

                                    <div className={`p-2 ${!access?.is_owner_mode || access.canFeature("operators") ? "border-t border-slate-100 dark:border-slate-800" : ""}`}>
                                        {access?.is_owner_mode && access.canFeature("operators") && <a href="/team-access" onClick={() => setIsProfileOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"><Settings className="h-4 w-4" />{nav.team}</a>}
                                        {access?.is_owner_mode && <a href="/profile" onClick={() => setIsProfileOpen(false)} className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"><User className="h-4 w-4" />{account.ownerProfile}</a>}
                                        <button type="button" onClick={() => { setIsProfileOpen(false); setIsLogoutModalOpen(true); }} className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"><LogOut className="h-4 w-4" />{account.logout}</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </nav>

        {/* Logout Confirmation Modal Portaled to Document Body */}
            <AnimatePresence>
                {isLogoutModalOpen && (
                    <ModalOverlay confirmation onBackdropClick={() => setIsLogoutModalOpen(false)}>
                        <motion.div
                            role="alertdialog" aria-modal="true" aria-label={account.logoutTitle}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm p-6 relative z-10 border border-slate-100 dark:border-slate-800"
                        >
                            <div className="w-12 h-12 bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mb-4 mx-auto">
                                <LogOut className="w-6 h-6" />
                            </div>
                            <h3 className="finesheet-modal-title text-lg font-bold text-slate-900 dark:text-white text-center mb-2">
                                {account.logoutTitle}
                            </h3>
                            <p className="text-sm text-slate-500 dark:text-slate-400 text-center mb-6">
                                {account.logoutDescription}
                            </p>
                            <div className="finesheet-modal-actions flex gap-3">
                                <button
                                    onClick={() => setIsLogoutModalOpen(false)}
                                    className="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                                >
                                    {common.back}
                                </button>
                                <button
                                    onClick={handleLogout}
                                    className="flex-1 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-xl transition-colors shadow-sm shadow-rose-600/30 cursor-pointer"
                                >
                                    {account.confirmLogout}
                                </button>
                            </div>
                        </motion.div>
                    </ModalOverlay>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {isOwnerModalOpen && (
                    <ModalOverlay onBackdropClick={() => !switching && setIsOwnerModalOpen(false)}>
                        <motion.form role="dialog" aria-modal="true" aria-label={account.verifyOwner} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} onSubmit={switchToOwner} className="relative z-10 w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10"><LockKeyhole className="h-5 w-5" /></div>
                            <h3 className="finesheet-modal-title mt-4 text-lg font-bold text-slate-900 dark:text-white">{account.verifyOwner}</h3>
                            <p className="mt-1 text-sm text-slate-500">{account.ownerPasswordHint}</p>
                            <label className="mt-5 block text-xs font-bold text-slate-600 dark:text-slate-300">{account.password}</label>
                            <input autoFocus type="password" value={ownerPassword} onChange={(event) => setOwnerPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800" />
                            {ownerError && <p className="mt-2 text-xs font-medium text-rose-600">{ownerError}</p>}
                            <div className="finesheet-modal-actions mt-6 flex gap-3">
                                <button type="button" onClick={() => setIsOwnerModalOpen(false)} className="flex-1 rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{common.cancel}</button>
                                <button type="submit" disabled={switching || !ownerPassword} className="flex-1 rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{switching ? account.checking : account.enterOwner}</button>
                            </div>
                        </motion.form>
                    </ModalOverlay>
                )}
            </AnimatePresence>
        </>
    );
}
