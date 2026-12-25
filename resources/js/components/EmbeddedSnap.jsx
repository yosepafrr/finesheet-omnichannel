import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, ShieldCheck } from "lucide-react";

let snapLoader;

function loadSnap({ script_url, client_key }) {
    if (snapLoader) return snapLoader;
    snapLoader = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = script_url;
        script.dataset.clientKey = client_key;
        script.async = true;
        script.onload = () => window.snap?.embed ? resolve(window.snap) : reject(new Error("Snap unavailable"));
        script.onerror = () => reject(new Error("Snap failed to load"));
        document.head.appendChild(script);
    }).catch(error => {
        snapLoader = null;
        throw error;
    });
    return snapLoader;
}

export default function EmbeddedSnap({ config, payment, onClose, onVerify, busy, language, amount, coverage }) {
    const t = (id, en) => language === "en" ? en : id;
    const [state, setState] = useState("loading");
    const container = useRef(null);
    const verify = useRef(onVerify);
    verify.current = onVerify;

    useEffect(() => {
        let active = true;
        const node = container.current;
        node.closest("section")?.scrollIntoView({ block: "start" });
        const check = () => {
            if (active) verify.current();
        };
        loadSnap(config).then(snap => {
            if (!active) return;
            snap.embed(payment.snap_token, {
                embedId: node.id,
                onSuccess: check,
                onPending: check,
                onError: check,
                onClose: () => {
                    if (active) onClose();
                },
            });
            setState("ready");
        }).catch(() => {
            if (active) setState("failed");
        });
        return () => {
            active = false;
            node.replaceChildren();
        };
    }, [config.client_key, config.script_url, payment.snap_token]);

    return (
        <section data-account-alert aria-labelledby="snap-heading" className="min-w-0 scroll-mt-4 space-y-4">
            <button type="button" disabled={busy} onClick={onClose}
                className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-semibold text-[#304674] focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:text-[#dbeaf8]">
                <ArrowLeft size={16} />{t("Kembali ke Langganan", "Back to subscription")}
            </button>
            <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
                <div className="rounded-2xl border border-[#d5e0eb] bg-white p-4 dark:border-[#344b63] dark:bg-slate-900 sm:p-5">
                    <h2 id="snap-heading" className="flex items-center gap-2 text-base font-bold text-[#304674] dark:text-[#dbeaf8]">
                        <ShieldCheck size={19} />{t("Ringkasan pembayaran", "Payment summary")}
                    </h2>
                    <p className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">
                        {payment.plan_name} · {payment.period === "annual" ? t("Tahunan", "Annual") : t("Bulanan", "Monthly")}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{coverage}</p>
                    <div className="mt-4 rounded-xl bg-[#eff4f8] p-4 text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                        <p className="text-xs font-semibold">{t("Total pembayaran", "Total payment")}</p>
                        <p className="mt-1 text-xl font-bold tabular-nums">{amount}</p>
                    </div>
                    <button type="button" disabled={busy} onClick={onVerify}
                        className="mt-3 rounded-lg py-2 text-sm font-semibold text-[#304674] focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:text-[#dbeaf8]">
                        {busy ? t("Memeriksa…", "Checking…") : t("Periksa status", "Check status")}
                    </button>
                </div>
                <div className="min-w-0 overflow-x-auto rounded-xl bg-white">
                    {state === "loading" && <p role="status" className="flex items-center gap-2 p-4 text-sm text-slate-600"><LoaderCircle size={16} className="animate-spin" />{t("Memuat Midtrans…", "Loading Midtrans…")}</p>}
                    {state === "failed" && <div role="alert" className="p-4 text-sm text-slate-700">
                        <p>{t("Portal pembayaran belum bisa dimuat.", "Unable to load checkout.")}</p>
                        <a className="mt-2 inline-block font-semibold text-[#304674] underline" href={payment.checkout_url}>{t("Buka di Midtrans", "Open in Midtrans")}</a>
                    </div>}
                    <div id="snap-container" ref={container} className={state === "failed" ? "hidden" : "min-h-[560px] min-w-[320px] w-full scroll-mt-4"} />
                </div>
            </div>
        </section>
    );
}
