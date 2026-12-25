import { useState } from "react";
import { Check, Store } from "lucide-react";
import StoreSelectionConfirmation from "./StoreSelectionConfirmation";

export default function StorePlanPicker({ stores, onSave, limited = false }) {
    const [ids, setIds] = useState(() => stores.filter(store => store.plan_preferred).map(store => store.id));
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [message, setMessage] = useState("");

    async function save() {
        setBusy(true);
        setMessage("");
        try {
            await onSave(ids);
            setConfirming(false);
        } catch (error) {
            setMessage(error.response?.data?.message || "Pilihan belum tersimpan. Coba lagi.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <fieldset aria-labelledby="store-priority-title" className="min-w-0 rounded-2xl border border-[#dce4ee] bg-white p-4 dark:border-[#344b63] dark:bg-slate-900 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h2 id="store-priority-title" className="text-sm font-bold text-[#304674] dark:text-[#dbeaf8]">Prioritas toko Free dan Starter</h2>

                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {limited ? "Pilih dua toko untuk menerima pesanan. Pilihan akan dikunci setelah disimpan."
                            : "Pilih dua toko untuk diprioritaskan saat paket turun. Pilihan ini bersifat permanen."}
                    </p>
                </div>
            </div>
            <div className={`mt-4 grid max-h-64 gap-2.5 overflow-y-auto ${onSave ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-1"}`}>
                {stores.map(store => {
                    const checked = ids.includes(store.id);
                    return <button key={store.id} type="button" aria-pressed={checked} disabled={busy || (!checked && ids.length >= 2)}
                        onClick={() => {
                            setMessage("");
                            setIds(checked ? ids.filter(id => id !== store.id) : [...ids, store.id]);
                        }}
                        className={`flex min-w-0 items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] ${checked ? "border-[#6b92b2] bg-[#e1eaf3] text-[#304674] dark:border-[#6b92b2] dark:bg-[#2c3f54] dark:text-[#dbeaf8]" : "border-[#dce4ee] bg-[#f7f9fc] text-slate-700 enabled:hover:border-[#9cb6d0] dark:border-[#434b5f] dark:bg-slate-800 dark:text-slate-100"}`}>
                        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${checked ? "bg-[#304674] text-white" : "bg-white text-[#476796] dark:bg-slate-700 dark:text-[#dbeaf8]"}`}>
                            {store.logo ? <img src={store.logo} className="size-5 object-contain" alt="" /> : <Store size={17} />}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block break-words font-semibold leading-snug">{store.store_name}</span>
                            <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-300">
                                {store.platform === "Tiktokshop" ? "TikTok Shop" : store.platform}
                                {limited && <span className="ml-2">{store.plan_active ? "· Aktif" : "· Dijeda"}</span>}
                            </span>
                        </span>
                        <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-md border ${checked ? "border-[#304674] bg-[#304674] text-white dark:border-[#6b92b2]" : "border-slate-300 bg-white dark:border-slate-500 dark:bg-slate-900"}`}>
                            {checked && <Check size={14} strokeWidth={3} />}
                        </span>
                    </button>;
                })}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span aria-live="polite" className="font-medium tabular-nums">{ids.length} / 2 toko dipilih</span>
                {onSave ? <button type="button" disabled={busy || ids.length !== 2} onClick={() => { setMessage(""); setConfirming(true); }}
                    className="rounded-lg bg-[#304674] px-4 py-2.5 font-semibold text-white disabled:bg-slate-100 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 focus-visible:ring-2 focus-visible:ring-[#6b92b2]">
                    {busy ? "Menyimpan…" : "Simpan pilihan"}
                </button> : ids.map(id => <input type="hidden" key={id} name="store_ids" value={id} />)}
            </div>
            {confirming && <StoreSelectionConfirmation stores={stores} ids={ids} busy={busy} error={message}
                future={!limited} onCancel={() => setConfirming(false)} onConfirm={save} />}
        </fieldset>
    );
}
