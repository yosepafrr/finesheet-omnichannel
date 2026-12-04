import { useEffect, useState } from "react";
import axios from "axios";

export default function GoogleLoginButton() {
    const [enabled, setEnabled] = useState(false);
    const [checking, setChecking] = useState(true);
    useEffect(() => {
        let active = true;
        axios.get('/auth/options').then(({ data }) => { if (active) setEnabled(data.google_enabled); })
            .catch(() => {}).finally(() => { if (active) setChecking(false); });
        return () => { active = false; };
    }, []);
    return <button type="button" disabled={!enabled || checking}
        title={enabled ? 'Masuk dengan Google' : 'Login Google belum tersedia'}
        onClick={() => window.location.assign('/auth/google')}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-700">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-white">
            <img src="/images/google-g.png" alt="" width={18} height={18} className="h-[18px] w-[18px] object-contain" />
        </span>Lanjutkan dengan Google
    </button>;
}
