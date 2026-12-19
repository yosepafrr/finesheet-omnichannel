import { useEffect, useState } from "react";
import axios from "axios";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, LoaderCircle, ShieldCheck } from "lucide-react";
import { navigate } from "../../navigation";
import FinesheetLogo from "../../components/FinesheetLogo";

const fieldClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none transition focus:border-[#304674] focus:ring-2 focus:ring-[#304674]/15 disabled:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white";

export default function PasswordRecovery({ reset = false }) {
    const [credentials] = useState(() => new URLSearchParams(window.location.search));
    const [email, setEmail] = useState(reset ? credentials.get("email") || "" : "");
    const [password, setPassword] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [errors, setErrors] = useState({});
    const [done, setDone] = useState(false);
    const [cooldown, setCooldown] = useState(0);
    const token = credentials.get("token") || "";
    const missingLink = reset && (!token || !email);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = window.setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
        return () => window.clearTimeout(timer);
    }, [cooldown]);

    const submit = async (event) => {
        event.preventDefault();
        if (busy || cooldown > 0) return;
        setBusy(true);
        setErrors({});
        setMessage("");
        try {
            await axios.get("/sanctum/csrf-cookie");
            const { data } = await axios.post(reset ? "/reset-password" : "/forgot-password", reset
                ? { email, token, password, password_confirmation: confirmation }
                : { email });
            setMessage(data.message);
            if (reset) {
                setDone(true);
                setPassword("");
                setConfirmation("");
                navigate("/reset-password", { replace: true });
            } else {
                setCooldown(60);
            }
        } catch (error) {
            if (error.response?.status === 422) {
                setErrors(error.response.data.errors || {});
            } else {
                setErrors({ form: [error.response?.status === 429
                    ? "Terlalu banyak percobaan. Tunggu beberapa saat lalu coba kembali."
                    : "Permintaan belum berhasil diproses. Silakan coba kembali beberapa saat lagi."] });
            }
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="flex min-h-screen items-center justify-center bg-[#f7f9fc] px-4 py-8 dark:bg-slate-950">
            <div className="w-full max-w-md">
                <a href="/" className="mx-auto mb-8 block w-fit">
                    <FinesheetLogo className="w-36" />
                </a>
                <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-700 dark:bg-slate-800">
                    <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-lg bg-[#304674]/10 text-[#304674] dark:bg-blue-400/10 dark:text-blue-300"><ShieldCheck size={24} /></div>
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">{done ? "Password berhasil diubah" : reset ? "Atur ulang password" : "Lupa password?"}</h1>
                    <p className="mb-6 mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">{reset ? "Gunakan password baru untuk mengamankan akun Anda." : "Masukkan email akun Finesheet Anda untuk menerima tautan pemulihan."}</p>

                    {message && <div role="status" className="mb-5 flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm leading-6 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"><CheckCircle2 size={18} className="mt-1 shrink-0" /><span>{message}</span></div>}
                    {(errors.form || errors.token || (missingLink && !done)) && <div role="alert" className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{errors.form?.[0] || errors.token?.[0] || "Tautan pemulihan tidak lengkap. Silakan minta tautan baru."}</div>}

                    {!done && !missingLink && <form onSubmit={submit} className="space-y-5">
                        <div>
                            <label htmlFor="recovery-email" className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">Email</label>
                            <input id="recovery-email" type="email" autoComplete="email" maxLength={255} required value={email} readOnly={reset} disabled={busy} onChange={(event) => setEmail(event.target.value)} className={fieldClass} placeholder="nama@email.com" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "recovery-email-error" : undefined} />
                            {errors.email && <p id="recovery-email-error" role="alert" className="mt-2 text-xs text-rose-600">{errors.email[0]}</p>}
                        </div>
                        {reset && <>
                            <div>
                                <label htmlFor="recovery-password" className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">Password baru</label>
                                <div className="relative">
                                    <input id="recovery-password" type={visible ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={255} value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} className={`${fieldClass} pr-12`} aria-invalid={Boolean(errors.password)} aria-describedby="recovery-password-help" />
                                    <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Sembunyikan password" : "Tampilkan password"} title={visible ? "Sembunyikan password" : "Tampilkan password"} className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700">{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                                </div>
                                <p id="recovery-password-help" className={`mt-2 text-xs ${errors.password ? "text-rose-600" : "text-slate-500 dark:text-slate-400"}`}>{errors.password?.[0] || "Minimal 8 karakter, mengandung huruf dan angka."}</p>
                            </div>
                            <div>
                                <label htmlFor="recovery-confirmation" className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">Konfirmasi password baru</label>
                                <input id="recovery-confirmation" type={visible ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={255} value={confirmation} disabled={busy} onChange={(event) => setConfirmation(event.target.value)} className={fieldClass} />
                            </div>
                        </>}
                        <button type="submit" disabled={busy || cooldown > 0} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#25365a] disabled:cursor-not-allowed disabled:opacity-60">{busy && <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" />}{busy ? "Memproses..." : reset ? "Simpan password baru" : cooldown > 0 ? `Kirim ulang dalam ${cooldown} detik` : "Kirim tautan reset"}</button>
                    </form>}

                    {!done && reset && <a href="/forgot-password" className="mt-5 block text-center text-sm font-semibold text-[#304674] hover:underline dark:text-blue-300">Minta tautan baru</a>}
                    <a href="/login" className="mt-6 flex items-center justify-center gap-2 text-sm font-medium text-slate-600 hover:text-[#304674] dark:text-slate-300"><ArrowLeft size={16} />{done ? "Masuk ke Finesheet" : "Kembali ke login"}</a>
                </section>
                <p className="mt-6 text-center text-xs text-slate-400">Finesheet Security</p>
            </div>
        </main>
    );
}
