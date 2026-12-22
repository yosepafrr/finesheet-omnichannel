import { createContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export const ModalPortalContext = createContext(null);

export default function ModalOverlay({ children, onBackdropClick, confirmation = false }) {
    const [portalTarget, setPortalTarget] = useState(null);
    const [trigger] = useState(() => typeof document === "undefined" ? null : document.activeElement);
    const closeRef = useRef(onBackdropClick);
    closeRef.current = onBackdropClick;

    useEffect(() => {
        if (!portalTarget) return;

        const isTopModal = () => {
            const dialogs = Array.from(document.querySelectorAll(".finesheet-modal"));
            const confirmations = dialogs.filter((dialog) => dialog.hasAttribute("data-confirmation"));
            return (confirmations.at(-1) || dialogs.at(-1)) === portalTarget;
        };
        const panel = portalTarget.querySelector('[aria-modal="true"]');
        if (panel && isTopModal() && !portalTarget.contains(document.activeElement)) {
            panel.setAttribute("tabindex", "-1");
            panel.focus({ preventScroll: true });
        }

        const handleKeyDown = (event) => {
            if (event.defaultPrevented || !isTopModal()) return;
            if (event.key === "Escape") {
                if (!portalTarget.querySelector('[aria-haspopup="listbox"][aria-expanded="true"]')) {
                    closeRef.current?.();
                }
                return;
            }
            if (event.key !== "Tab" || !panel) return;

            const stops = Array.from(portalTarget.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'))
                .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
            const first = stops[0];
            const last = stops.at(-1);
            const active = document.activeElement;
            if (!stops.length || !stops.includes(active) || (event.shiftKey ? active === first : active === last)) {
                event.preventDefault();
                (event.shiftKey ? last : first)?.focus();
            }
        };

        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            if (trigger?.isConnected && (document.activeElement === document.body || portalTarget.contains(document.activeElement))) {
                trigger.focus({ preventScroll: true });
            }
        };
    }, [portalTarget, trigger]);

    if (typeof document === "undefined") return null;

    return createPortal(
        <div
            ref={setPortalTarget}
            data-confirmation={confirmation ? "" : undefined}
            className={`finesheet-modal fixed inset-0 ${confirmation ? "z-[10011]" : "z-[10010]"}`}
        >
            <div aria-hidden="true" className="finesheet-modal-backdrop pointer-events-none absolute inset-0 bg-slate-950/45 backdrop-blur-sm dark:bg-slate-950/60" />
            <ModalPortalContext.Provider value={portalTarget}>
                <div
                    className="finesheet-modal-content absolute inset-0 flex flex-col items-center overflow-y-auto overscroll-contain p-3 sm:p-6 [&>*]:my-auto [&>*]:shrink-0"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) onBackdropClick?.();
                    }}
                >
                    {children}
                </div>
            </ModalPortalContext.Provider>
        </div>,
        document.body,
    );
}
