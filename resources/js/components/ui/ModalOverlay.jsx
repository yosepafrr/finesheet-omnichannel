import { createContext, useState } from "react";
import { createPortal } from "react-dom";

export const ModalPortalContext = createContext(null);

export default function ModalOverlay({ children, onBackdropClick, confirmation = false }) {
    const [portalTarget, setPortalTarget] = useState(null);

    if (typeof document === "undefined") return null;

    return createPortal(
        <div
            ref={setPortalTarget}
            className={`finesheet-modal fixed inset-0 ${confirmation ? "z-[10011]" : "z-[10010]"}`}
        >
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <ModalPortalContext.Provider value={portalTarget}>
                <div
                    className="absolute inset-0 flex flex-col items-center overflow-y-auto overscroll-contain p-3 sm:p-6 [&>*]:my-auto [&>*]:shrink-0"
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
