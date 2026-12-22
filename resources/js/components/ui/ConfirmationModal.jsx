import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import ModalOverlay from "./ModalOverlay";

export default function ConfirmationModal({ title, description, confirmLabel, onConfirm, onClose }) {
    const titleId = useId();
    const descriptionId = useId();
    const [pending, setPending] = useState(false);
    const dismiss = () => {
        if (!pending) onClose();
    };

    const confirm = async () => {
        if (pending) return;
        setPending(true);
        try {
            await onConfirm();
        } finally {
            onClose();
        }
    };

    return (
        <ModalOverlay confirmation onBackdropClick={dismiss}>
            <section role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} className="w-full max-w-sm overflow-hidden">
                <div className="flex items-start gap-3 p-5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                        <Trash2 size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <h2 id={titleId} className="finesheet-modal-title break-words text-base font-bold">{title}</h2>
                        <p id={descriptionId} className="mt-1 text-sm text-slate-600 dark:text-slate-300">{description}</p>
                    </div>
                </div>
                <footer className="finesheet-modal-actions finesheet-modal-footer flex justify-end gap-2 border-t px-5 py-3">
                    <button type="button" autoFocus onClick={dismiss} disabled={pending} className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-semibold hover:bg-slate-200 disabled:opacity-60 dark:border-slate-600 dark:hover:bg-slate-700">Batal</button>
                    <button type="button" onClick={confirm} disabled={pending} className="rounded-lg bg-rose-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60">
                        {pending ? "Menghapus..." : confirmLabel}
                    </button>
                </footer>
            </section>
        </ModalOverlay>
    );
}
