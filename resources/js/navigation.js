import { useSyncExternalStore } from "react";

const navigationEvent = "finesheet:navigate";

export function subscribeToLocation(listener) {
    window.addEventListener(navigationEvent, listener);
    window.addEventListener("popstate", listener);
    return () => {
        window.removeEventListener(navigationEvent, listener);
        window.removeEventListener("popstate", listener);
    };
}

function currentLocation() {
    const { pathname, search, hash } = window.location;
    return pathname + search + hash;
}

export function useLocation() {
    return useSyncExternalStore(subscribeToLocation, currentLocation);
}

export function navigate(path, { replace = false } = {}) {
    const url = new URL(path, window.location.href);
    if (url.origin !== window.location.origin) return;

    const destination = url.pathname + url.search + url.hash;
    if (destination === currentLocation()) return;

    if (replace) window.history.replaceState(null, "", destination);
    else window.history.pushState(null, "", destination);

    window.dispatchEvent(new Event(navigationEvent));
}

export function startNavigation(isPage) {
    const legacyPath = (url) => {
        if (url.pathname !== "/" || !url.hash.startsWith("#/")) return null;

        const legacy = new URL(url.origin + url.hash.slice(1));
        return isPage(legacy.pathname) ? legacy : null;
    };

    const replaceLegacyUrl = () => {
        const destination = legacyPath(new URL(window.location.href));
        if (destination) navigate(destination, { replace: true });
    };

    replaceLegacyUrl();
    window.addEventListener("hashchange", replaceLegacyUrl);
    window.addEventListener("popstate", replaceLegacyUrl);

    document.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const link = event.target.closest?.("a[href]");
        if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;

        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin) return;

        const legacy = legacyPath(url);
        if (!legacy && (url.hash || !isPage(url.pathname))) return;

        event.preventDefault();
        navigate(legacy || url);
    });
}
