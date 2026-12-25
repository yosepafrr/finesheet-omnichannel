import React, { useState } from 'react';
import axios from 'axios';

function formatRp(n) {
    return "Rp " + Number(n || 0).toLocaleString("id-ID");
}

export default function HppEditor({ type, id, hpp, hppSource = "marketplace", onSave, align = "right" }) {
    const access = useAccess();
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(hpp || 0);
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            const endpoint = type === "variant"
                ? `/api/variants/${id}/hpp`
                : `/api/products/${id}/hpp`;
            const response = await axios.put(endpoint, { hpp: Number(value) });
            onSave?.(Number(response.data?.hpp ?? value), response.data?.hpp_source ?? hppSource);
            setEditing(false);
        } catch (err) {
            console.error(err);
        } finally {
            setSaving(false);
        }
    };

    const justifyClass = { left: "justify-start", responsive: "justify-start md:justify-end" }[align] || "justify-end";

    if (!access.can("products.hpp.view")) return <span className="text-xs text-slate-500 dark:text-slate-400">—</span>;
    if (!access.can("products.hpp.edit")) return <span className="text-xs tabular-nums">{hpp ? formatRp(hpp) : "Belum diisi"}</span>;

    if (editing) {
        return (
            <div className={`flex items-center gap-1 w-full ${justifyClass}`}>
                <div className="relative w-32 min-w-0">
                    <span className="absolute left-2 top-1.5 text-xs text-gray-400">Rp</span>
                    <input type="number" aria-label="Nominal HPP" value={value} onChange={(e) => setValue(e.target.value)}
                        className="w-full pl-7 pr-1 py-1 text-xs border border-[#304674] dark:border-blue-500 rounded-md bg-white dark:bg-slate-900 text-gray-800 dark:text-white" autoFocus />
                </div>
                <button type="button" aria-label="Simpan HPP" onClick={handleSave} disabled={saving} className="shrink-0 rounded-md bg-[#304674] p-1 text-xs text-white focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-[#334b79]">
                    <span className="material-symbols-rounded text-sm">check</span>
                </button>
                <button type="button" aria-label="Batal edit HPP" onClick={() => setEditing(false)} className="shrink-0 rounded-md bg-[#f3f4f8] p-1 text-slate-600 focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-[#343d50] dark:text-slate-300">
                    <span className="material-symbols-rounded text-sm">close</span>
                </button>
            </div>
        );
    }

    return (
        <div className={`flex w-full flex-wrap items-center gap-2 ${justifyClass}`}>
            <span className={`text-xs font-medium tabular-nums ${hpp ? "text-slate-700 dark:text-slate-200" : "text-slate-500 dark:text-slate-400"}`}>
                {hpp ? formatRp(hpp) : "Belum diisi"}
            </span>
            {hppSource === "master" && (
                <span title="HPP Produk Master" className="text-[10px] font-semibold text-[#476796] dark:text-[#b9d3e8]">
                    Master
                </span>
            )}
            <button type="button" aria-label="Edit HPP" onClick={() => { setValue(hpp || 0); setEditing(true); }}
                className="grid size-7 shrink-0 place-items-center rounded-md text-[#476796] hover:bg-[#eff4f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:text-[#b9d3e8] dark:hover:bg-[#263649]">
                <span className="material-symbols-rounded text-sm">edit</span>
            </button>
        </div>
    );
}
import { useAccess } from "../contexts/AccessContext";
