import { useState, useEffect } from "react";
import axios from "axios";
import Sidebar from "../react/sidebar";
import Navbar from "../react/navbar";
import Footer from "../react/footer";
import { useAccess } from "../../../js/contexts/AccessContext";

export default function AppLayout({ children, isBlurred = false }) {
    const access = useAccess();
    const [isMobileOpen, setIsMobileOpen] = useState(false);

    useEffect(() => {
        axios.get("/api/user")
            .then(res => {
                if (res.data && res.data.id && typeof window.initEchoForUser === 'function') {
                    window.initEchoForUser(res.data.id);
                }
            })
            .catch(err => console.error("Failed to fetch user", err));
    }, []);

    return (
        <div className="finesheet-app fixed inset-x-0 top-0 flex w-full flex-col overflow-hidden bg-slate-50 transition-colors duration-300 dark:bg-slate-900 lg:static">
            {/* 1. Navbar Paling Atas */}
            <div className={`w-full flex-none bg-white dark:bg-slate-900 shadow-sm transition-all duration-300 relative z-30 lg:z-40 ${isBlurred ? 'blur-sm brightness-75 pointer-events-none select-none' : ''}`}>
                <Navbar onMenuClick={() => setIsMobileOpen(true)} isMenuOpen={isMobileOpen} access={access} />
            </div>

            {/* 2. Container Bawah */}
            <div className={`relative flex min-h-0 w-full flex-1 overflow-hidden ${isMobileOpen ? 'z-40 lg:z-10' : 'z-10'}`}>
                {/* Sidebar di Kiri Bawah — also blurred when modal open */}
                <div className={`relative z-40 lg:z-[90] flex-shrink-0 h-full transition-all duration-300 ${isBlurred ? 'blur-sm brightness-75 pointer-events-none select-none' : ''}`}>
                    <Sidebar
                        isMobileOpen={isMobileOpen}
                        closeMobile={() => setIsMobileOpen(false)}
                        access={access}
                    />
                </div>

                {/* Main Content Area */}
                <div id="main-scroll-container" className="relative z-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain bg-inherit">
                    <main className="finesheet-page grow shrink-0 p-4 sm:p-6 lg:p-8">
                        {children}
                    </main>
                    <Footer />
                </div>
            </div>
        </div>
    );
}
