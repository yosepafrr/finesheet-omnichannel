import { useLanguage } from "@/localization/LanguageContext";

export default function Footer() {
    const { text: { nav } } = useLanguage();
    return (
        <footer className="mt-auto border-t border-gray-200 bg-white/50 backdrop-blur-sm dark:bg-gray-800/50 dark:border-gray-700">
            <div className="mx-auto px-8 py-4 text-center md:text-left">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    &copy; {new Date().getFullYear()}
                    {" "}<span className="font-semibold text-slate-700 dark:text-slate-200">Finesheet</span>.
                    <span className="ml-1 hidden sm:inline">{nav.copyright}</span>
                </p>
                <p className="mt-0.5 text-[10px] text-gray-400">E-commerce Omnichannel v1.0</p>
            </div>
        </footer>
    );
}
