import { TriangleAlert } from "lucide-react";
import ModalOverlay from "./ui/ModalOverlay";

export default function StoreSelectionConfirmation({ stores, ids, onCancel, onConfirm, busy, error, future }) {
    const removed = stores.filter(store => !ids.includes(store.id));
    return (
        <ModalOverlay confirmation onBackdropClick={busy ? undefined : onCancel}>
            <section role="alertdialog" aria-modal="true" aria-labelledby="confirm-store-heading"
                className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
                <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f8f4ec] text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]"><TriangleAlert size={20} /></span>
                    <h2 id="confirm-store-heading" className="text-lg font-bold text-[#304674] dark:text-[#dbeaf8]">Kunci pilihan dua toko?</h2>
                </div>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    Setelah disimpan, kedua toko prioritas ini tidak bisa diubah lagi.
                </p>
                <ul className="space-y-1 break-words text-sm font-semibold text-[#304674] dark:text-[#dbeaf8]">
                    {stores.filter(store => ids.includes(store.id)).map(store => <li key={store.id}>{store.store_name}</li>)}
                </ul>
                <div className="space-y-2 rounded-lg bg-[#f8f4ec] p-3 text-sm leading-relaxed text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]">
                    <p>{future ? "Saat paket turun ke Free atau Starter, " : ""}{removed.length} toko yang tidak dipilih akan otomatis dihapus dari Finesheet.</p>
                    <ul className="space-y-1 break-words font-semibold">{removed.map(store => <li key={store.id}>{store.store_name}</li>)}</ul>
                    <p>Toko di marketplace tetap ada. Hanya tautannya ke Finesheet yang dilepas.</p>
                </div>
                {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={busy} onClick={onCancel} className="rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-slate-800 dark:text-slate-100">Batal</button>
                    <button type="button" disabled={busy} onClick={onConfirm} className="rounded-lg bg-[#304674] px-4 py-2.5 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-[#6b92b2] disabled:opacity-60">{busy ? "Menyimpan…" : "Simpan dan kunci"}</button>
                </div>
            </section>
        </ModalOverlay>
    );
}
