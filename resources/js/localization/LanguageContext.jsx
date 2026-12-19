import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { messages } from "./messages";

const LanguageContext = createContext(null);
const storageKey = "finesheet.language";

export const languages = [
    { value: "id", label: "Bahasa Indonesia", locale: "id-ID", lang: "id" },
    { value: "en", label: "English", locale: "en-US", lang: "en" },
];

function normalizeLanguage(value) {
    return languages.some((language) => language.value === value) ? value : "id";
}

function savedLanguage() {
    try {
        return normalizeLanguage(localStorage.getItem(storageKey));
    } catch {
        return "id";
    }
}

export function LanguageProvider({ children }) {
    const [language, setLanguage] = useState(savedLanguage);

    const changeLanguage = useCallback((value) => {
        const nextLanguage = normalizeLanguage(value);
        setLanguage(nextLanguage);
        try {
            localStorage.setItem(storageKey, nextLanguage);
        } catch {
            // Keep the current tab usable when browser storage is unavailable.
        }
    }, []);

    useEffect(() => {
        const syncLanguage = (event) => {
            if (event.key === storageKey) setLanguage(normalizeLanguage(event.newValue));
        };
        window.addEventListener("storage", syncLanguage);
        return () => window.removeEventListener("storage", syncLanguage);
    }, []);

    const locale = languages.find((option) => option.value === language).locale;

    return (
        <LanguageContext.Provider value={{ language, locale, changeLanguage, text: messages[language] }}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    return useContext(LanguageContext);
}
