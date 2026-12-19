import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import {
    ArrowRight,
    Check,
    CheckCircle2,
    ChevronDown,
    Eye,
    EyeOff,
    KeyRound,
    Link2,
    LoaderCircle,
    Mail,
    Pencil,
    Phone,
    Save,
    ShieldCheck,
    Unlink,
    UserRound,
    X,
} from "lucide-react";
import AppLayout from "../../views/components/layouts/AppLayout";
import ProfileBanner from "../components/profile/ProfileBanner";
import { useAccess } from "../contexts/AccessContext";
import { navigate, subscribeToLocation } from "../navigation";

const inputClass =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#304674] focus:ring-2 focus:ring-[#304674]/15 dark:border-slate-600 dark:bg-slate-900 dark:text-white";
const buttonClass =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";
const primaryClass =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#304674] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#25365a] disabled:cursor-not-allowed disabled:opacity-50";

function Field({ id, label, error, ...props }) {
    const [visible, setVisible] = useState(false);
    const password = props.type === "password";
    return (
        <div>
            <label
                htmlFor={id}
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
                {label}
            </label>
            <div className="relative">
                <input
                    id={id}
                    className={`${inputClass} ${password ? "pr-12" : ""}`}
                    aria-invalid={Boolean(error)}
                    {...props}
                    type={password && visible ? "text" : props.type}
                />
                {password && (
                    <button
                        type="button"
                        aria-label={`${visible ? "Sembunyikan" : "Tampilkan"} ${label.toLowerCase()}`}
                        title={`${visible ? "Sembunyikan" : "Tampilkan"} password`}
                        aria-pressed={visible}
                        onClick={() => setVisible(!visible)}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 hover:text-[#304674] dark:hover:text-white"
                    >
                        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                )}
            </div>
            {error && (
                <p role="alert" className="mt-1 text-xs text-rose-600">
                    {error[0]}
                </p>
            )}
        </div>
    );
}

function IdentityRow({
    icon: Icon,
    label,
    linked,
    status,
    value,
    note,
    children,
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 py-5 sm:gap-4">
            <div className="flex min-w-[180px] flex-1 items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-100 bg-slate-50 text-[#304674] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <Icon size={19} />
                </span>
                <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold dark:text-white">
                            {label}
                        </span>
                        <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium ${linked ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200" : "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}
                        >
                            {linked && <CheckCircle2 size={12} />}
                            {status}
                        </span>
                    </div>
                    <p className="break-all text-sm text-slate-600 dark:text-slate-300">
                        {value}
                    </p>
                    {note && (
                        <p className="mt-1 break-all text-xs text-slate-500">
                            {note}
                        </p>
                    )}
                </div>
            </div>
            <div className="flex flex-wrap gap-2 max-sm:ml-[52px]">
                {children}
            </div>
        </div>
    );
}

export default function Profile() {
    const { refresh: refreshAccess } = useAccess();
    const [data, setData] = useState(null);
    const [name, setName] = useState("");
    const [editingName, setEditingName] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState({});
    const [active, setActive] = useState(null);
    const [target, setTarget] = useState("");
    const [currentPassword, setCurrentPassword] = useState("");
    const [code, setCode] = useState("");
    const [cooldowns, setCooldowns] = useState({});
    const cooldown = cooldowns[active] || 0;
    const [passwordForm, setPasswordForm] = useState({
        current_password: "",
        password: "",
        password_confirmation: "",
    });
    const [passwordErrors, setPasswordErrors] = useState({});
    const [params, setParams] = useState(
        () => new URLSearchParams(window.location.search),
    );
    const [emailToken, setEmailToken] = useState(params.get("email_token"));
    const [googleMessage, setGoogleMessage] = useState(
        params.get("google_error") ||
            (params.has("google_success")
                ? "Google berhasil diverifikasi."
                : ""),
    );
    const user = data?.user;
    const hasPassword = user?.password_login_enabled !== false;

    useEffect(() => {
        const onLocationChange = () => {
            if (window.location.pathname !== "/profile") return;
            const next = new URLSearchParams(window.location.search);
            setParams(next);
            setEmailToken(next.get("email_token"));
            setGoogleMessage(
                next.get("google_error") ||
                    (next.has("google_success")
                        ? "Google berhasil diverifikasi."
                        : ""),
            );
        };
        return subscribeToLocation(onLocationChange);
    }, []);

    const load = useCallback(async () => {
        const response = await axios.get("/api/profile/identities");
        setData(response.data);
        setLoadFailed(false);
        return response.data;
    }, []);
    useEffect(() => {
        let mounted = true;
        load()
            .then((value) => {
                if (mounted) setName(value.user.name);
            })
            .catch(() => {
                if (mounted) setLoadFailed(true);
            });
        return () => {
            mounted = false;
        };
    }, [load]);
    const awaitingDelivery = Object.values(data?.pending || {}).some(
        (item) => item.status === "queued",
    );
    useEffect(() => {
        if (!awaitingDelivery) return;
        const interval = window.setInterval(() => load().catch(() => {}), 4000);
        return () => window.clearInterval(interval);
    }, [awaitingDelivery, load]);
    const hasCooldown = Object.values(cooldowns).some((value) => value > 0);
    useEffect(() => {
        if (!hasCooldown) return;
        const timer = window.setInterval(
            () =>
                setCooldowns((values) =>
                    Object.fromEntries(
                        Object.entries(values).map(([kind, seconds]) => [
                            kind,
                            Math.max(0, seconds - 1),
                        ]),
                    ),
                ),
            1000,
        );
        return () => window.clearInterval(timer);
    }, [hasCooldown]);

    const begin = (mode) => {
        setActive(mode);
        setErrors({});
        setCurrentPassword("");
        setCode("");
        setTarget(mode === "email" ? user.email : user.phone || "");
    };
    const run = async (operation) => {
        setBusy(true);
        setErrors({});
        try {
            await operation();
        } catch (error) {
            setErrors(
                error.response?.data?.errors || {
                    form: [
                        error.response?.status === 429
                            ? "Terlalu banyak percobaan. Silakan tunggu beberapa saat."
                            : "Permintaan belum berhasil. Silakan coba kembali.",
                    ],
                },
            );
        } finally {
            setBusy(false);
        }
    };
    const saveName = (event) => {
        event.preventDefault();
        run(async () => {
            await axios.put("/api/profile", { name });
            await Promise.all([load(), refreshAccess()]);
            setEditingName(false);
            toast.success("Profil berhasil diperbarui.");
        });
    };
    const submitIdentity = (event) => {
        event.preventDefault();
        run(async () => {
            if (active === "google") {
                const response = await axios.post(
                    "/api/profile/google/connect",
                    { current_password: currentPassword },
                );
                window.location.assign(response.data.url);
                return;
            }
            if (active.endsWith("-remove")) {
                await axios.delete(`/api/profile/${active.split("-")[0]}`, {
                    data: { current_password: currentPassword },
                });
                setActive(null);
                await load();
                toast.success("Metode login berhasil dilepas.");
                return;
            }
            await axios.post(`/api/profile/${active}/request`, {
                target,
                current_password: currentPassword,
            });
            setCooldowns((values) => ({ ...values, [active]: 60 }));
            await load();
            toast.success(
                active === "phone"
                    ? "Pengiriman OTP WhatsApp sedang diproses."
                    : "Pengiriman tautan verifikasi sedang diproses.",
            );
        });
    };
    const verify = (kind, id, token) =>
        run(async () => {
            await axios.post(`/api/profile/${kind}/verify`, {
                verification_id: id,
                token,
            });
            await load();
            setActive(null);
            setCurrentPassword("");
            setCode("");
            if (kind === "email") {
                setEmailToken(null);
                navigate("/profile", { replace: true });
            }
            toast.success("Verifikasi berhasil.");
        });
    const savePassword = async (event) => {
        event.preventDefault();
        setBusy(true);
        setPasswordErrors({});
        try {
            await axios.put("/api/profile/password", passwordForm);
            setPasswordForm({
                current_password: "",
                password: "",
                password_confirmation: "",
            });
            await load();
            toast.success("Password berhasil diperbarui.");
        } catch (error) {
            setPasswordErrors(
                error.response?.data?.errors || {
                    form: ["Password belum berhasil diubah."],
                },
            );
        } finally {
            setBusy(false);
        }
    };
    const pendingPhone = data?.pending?.phone;
    const pendingEmail = data?.pending?.email;
    const pendingEmailNote = pendingEmail
        ? `${pendingEmail.status === "queued" ? "Menunggu pengiriman" : pendingEmail.status === "failed" ? "Pengiriman gagal" : "Menunggu verifikasi"}: ${pendingEmail.target}`
        : null;

    const initials = (
        user?.name
            ?.trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => Array.from(part)[0])
            .join("") || "FS"
    ).toUpperCase();

    return (
        <AppLayout>
            <div className="mx-auto w-full max-w-[1200px] space-y-6 pb-10">
                <header className="flex items-center justify-between gap-3">
                    <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                        Profil Saya
                    </h1>
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <ShieldCheck size={15} />
                        Akun Finesheet
                    </span>
                </header>
                {!data ? (
                    <div
                        role="status"
                        className="flex items-center gap-2 py-10 text-sm text-slate-500"
                    >
                        {loadFailed ? (
                            <>
                                <span>Profil belum dapat dimuat.</span>
                                <button
                                    className={buttonClass}
                                    onClick={() =>
                                        load()
                                            .then((value) =>
                                                setName(value.user.name),
                                            )
                                            .catch(() => setLoadFailed(true))
                                    }
                                >
                                    Coba lagi
                                </button>
                            </>
                        ) : (
                            <>
                                <LoaderCircle
                                    size={18}
                                    className="animate-spin"
                                />
                                Memuat profil...
                            </>
                        )}
                    </div>
                ) : (
                    <>
                        {googleMessage && (
                            <div
                                role="status"
                                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                                <span>{googleMessage}</span>
                                <button
                                    aria-label="Tutup pemberitahuan Google"
                                    onClick={() => {
                                        setGoogleMessage("");
                                        navigate("/profile", { replace: true });
                                    }}
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        )}
                        {emailToken && (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                                <span>
                                    Konfirmasikan alamat email yang baru.
                                </span>
                                <button
                                    className={primaryClass}
                                    disabled={busy}
                                    onClick={() =>
                                        verify(
                                            "email",
                                            params.get("verification"),
                                            emailToken,
                                        )
                                    }
                                >
                                    Konfirmasi email
                                </button>
                            </div>
                        )}
                        <section
                            aria-label="Identitas profil"
                            className="border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                        >
                            <ProfileBanner key={user.id} userId={user.id} />
                            <div className="relative px-4 pb-6 sm:px-7">
                                <div className="relative -mt-10 flex flex-wrap items-end justify-between gap-x-5 gap-y-4 sm:-mt-12">
                                    <div className="flex min-w-0 flex-1 items-end gap-4">
                                        <div
                                            aria-label={`Avatar ${user.name}`}
                                            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-[5px] border-white bg-[#304674] text-2xl font-bold text-white shadow-sm sm:h-24 sm:w-24 sm:text-3xl dark:border-slate-900"
                                        >
                                            {initials}
                                        </div>
                                        <div className="hidden min-w-0 pb-0.5 sm:block">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="break-words text-xl font-bold text-slate-900 dark:text-white">
                                                    {user.name}
                                                </h2>
                                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                                                    Owner
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className={buttonClass}
                                        disabled={busy}
                                        onClick={() => {
                                            setEditingName(true);
                                            window.requestAnimationFrame(() =>
                                                document
                                                    .getElementById(
                                                        "profile-name",
                                                    )
                                                    ?.focus(),
                                            );
                                        }}
                                    >
                                        <Pencil size={15} />
                                        Edit profil
                                    </button>
                                </div>
                                <div className="mt-3 sm:ml-28 sm:mt-1">
                                    <h2 className="mb-1 break-words text-xl font-bold text-slate-900 sm:hidden dark:text-white">
                                        {user.name}
                                    </h2>
                                    <p className="flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
                                        <Mail
                                            size={15}
                                            className="mt-0.5 shrink-0"
                                        />
                                        <span className="min-w-0 break-all">
                                            {user.email}
                                        </span>
                                    </p>
                                </div>
                            </div>
                        </section>
                        <div className="grid items-start gap-6 lg:grid-cols-[minmax(250px,0.42fr)_minmax(0,1fr)] lg:gap-8">
                            <aside className="min-w-0 border-t border-slate-200 bg-white px-5 py-6 sm:px-6 dark:border-slate-700 dark:bg-slate-900">
                                <div className="mb-6 flex items-center gap-2">
                                    <UserRound
                                        size={18}
                                        className="text-[#304674] dark:text-slate-300"
                                    />
                                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                        Informasi pribadi
                                    </h2>
                                </div>
                                {editingName ? (
                                    <form
                                        onSubmit={saveName}
                                        className="space-y-4"
                                    >
                                        <Field
                                            id="profile-name"
                                            label="Nama lengkap"
                                            value={name}
                                            onChange={(event) =>
                                                setName(event.target.value)
                                            }
                                            required
                                            maxLength={255}
                                            error={errors.name}
                                        />
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                disabled={busy}
                                                className={primaryClass}
                                            >
                                                <Save size={15} />
                                                Simpan nama
                                            </button>
                                            <button
                                                type="button"
                                                disabled={busy}
                                                className={buttonClass}
                                                onClick={() => {
                                                    setEditingName(false);
                                                    setName(user.name);
                                                }}
                                            >
                                                Batal
                                            </button>
                                        </div>
                                    </form>
                                ) : (
                                    <div>
                                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                            Nama lengkap
                                        </p>
                                        <p className="mt-1.5 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">
                                            {user.name}
                                        </p>
                                    </div>
                                )}
                                <dl className="mt-5 space-y-5 border-t border-slate-100 pt-5 dark:border-slate-800">
                                    <div>
                                        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                            Email utama
                                        </dt>
                                        <dd className="mt-1.5 break-all text-sm text-slate-700 dark:text-slate-200">
                                            {user.email}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                            Nomor HP
                                        </dt>
                                        <dd className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
                                            {user.phone || (
                                                <span className="text-slate-400">
                                                    Belum ditambahkan
                                                </span>
                                            )}
                                        </dd>
                                    </div>
                                </dl>
                                <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs dark:border-slate-800">
                                    <span className="text-slate-500 dark:text-slate-400">
                                        Password akun
                                    </span>
                                    <span
                                        className={`inline-flex items-center gap-1.5 font-medium ${hasPassword ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}
                                    >
                                        {hasPassword ? (
                                            <>
                                                <Check size={13} />
                                                Sudah dibuat
                                            </>
                                        ) : (
                                            "Belum dibuat"
                                        )}
                                    </span>
                                </div>
                            </aside>
                            <div className="min-w-0 space-y-6">
                                <section className="border-t border-slate-200 bg-white px-5 py-6 sm:px-6 dark:border-slate-700 dark:bg-slate-900">
                                    <div className="mb-1 flex items-center gap-2">
                                        <Link2
                                            size={18}
                                            className="text-[#304674] dark:text-slate-300"
                                        />
                                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                            Metode login
                                        </h2>
                                    </div>
                                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                        Email wajib terhubung. Google dan nomor
                                        HP opsional.
                                    </p>
                                    <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                                        <IdentityRow
                                            icon={Mail}
                                            label="Email"
                                            linked={Boolean(
                                                user.email_verified_at,
                                            )}
                                            status={
                                                user.email_verified_at
                                                    ? "Terverifikasi"
                                                    : "Belum diverifikasi"
                                            }
                                            value={user.email}
                                            note={pendingEmailNote}
                                        >
                                            <button
                                                type="button"
                                                className={buttonClass}
                                                disabled={busy}
                                                onClick={() => begin("email")}
                                            >
                                                Atur email
                                            </button>
                                        </IdentityRow>
                                        <IdentityRow
                                            className="text-red-950 dark:text-red-100"
                                            icon={Phone}
                                            label="Nomor HP"
                                            linked={Boolean(
                                                user.phone_verified_at,
                                            )}
                                            status={
                                                user.phone_verified_at
                                                    ? "Tertaut"
                                                    : "Belum tertaut"
                                            }
                                            value={
                                                user.phone ||
                                                "Opsional, disarankan"
                                            }
                                            note={
                                                !data.whatsapp_enabled
                                                    ? "Verifikasi WhatsApp belum tersedia."
                                                    : null
                                            }
                                        >
                                            <button
                                                type="button"
                                                className={buttonClass}
                                                disabled={
                                                    busy ||
                                                    !data.whatsapp_enabled
                                                }
                                                onClick={() => begin("phone")}
                                            >
                                                {user.phone
                                                    ? "Ubah"
                                                    : "Tautkan"}
                                            </button>
                                            {user.phone && (
                                                <button
                                                    title="Lepas nomor HP"
                                                    aria-label="Lepas nomor HP"
                                                    className={buttonClass}
                                                    disabled={busy}
                                                    onClick={() =>
                                                        begin("phone-remove")
                                                    }
                                                >
                                                    <Unlink size={16} />
                                                </button>
                                            )}
                                        </IdentityRow>
                                        <IdentityRow
                                            icon={GoogleIcon}
                                            label="Google"
                                            linked={Boolean(
                                                user.google_linked_at,
                                            )}
                                            status={
                                                user.google_linked_at
                                                    ? "Tertaut"
                                                    : "Belum tertaut"
                                            }
                                            value={
                                                user.google_email ||
                                                "Belum terhubung dengan Google"
                                            }
                                            note={
                                                !data.google_enabled
                                                    ? "Login Google belum tersedia."
                                                    : null
                                            }
                                        >
                                            {user.google_linked_at ? (
                                                <button
                                                    type="button"
                                                    className={buttonClass}
                                                    disabled={
                                                        busy || !hasPassword
                                                    }
                                                    title={
                                                        !hasPassword
                                                            ? "Buat password sebelum melepas Google"
                                                            : "Lepas Google"
                                                    }
                                                    onClick={() =>
                                                        begin("google-remove")
                                                    }
                                                >
                                                    <Unlink size={16} />
                                                    Lepas Google
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className={buttonClass}
                                                    disabled={
                                                        busy ||
                                                        !data.google_enabled
                                                    }
                                                    onClick={() =>
                                                        begin("google")
                                                    }
                                                >
                                                    <Link2 size={16} />
                                                    Tautkan Google
                                                </button>
                                            )}
                                        </IdentityRow>
                                    </div>
                                    {Object.entries(errors)
                                        .filter(
                                            ([key]) =>
                                                ![
                                                    "name",
                                                    "target",
                                                    "current_password",
                                                ].includes(key),
                                        )
                                        .map(([key, values]) => (
                                            <p
                                                key={key}
                                                role="alert"
                                                className="mt-2 text-sm text-rose-600"
                                            >
                                                {values[0]}
                                            </p>
                                        ))}
                                    {active && (
                                        <div className="mt-4 border-t border-slate-200 pt-5 dark:border-slate-700">
                                            <div className="mb-4 flex items-center justify-between">
                                                <h3 className="font-semibold text-slate-900 dark:text-white">
                                                    {active.endsWith("-remove")
                                                        ? "Lepas metode login"
                                                        : active === "email"
                                                          ? "Verifikasi alamat email"
                                                          : active === "phone"
                                                            ? "Verifikasi nomor HP"
                                                            : "Tautkan Google"}
                                                </h3>
                                                <button
                                                    title="Tutup"
                                                    aria-label="Tutup pengaturan metode login"
                                                    onClick={() =>
                                                        setActive(null)
                                                    }
                                                >
                                                    <X size={18} />
                                                </button>
                                            </div>
                                            <form
                                                onSubmit={submitIdentity}
                                                className="max-w-xl space-y-4"
                                            >
                                                {["email", "phone"].includes(
                                                    active,
                                                ) && (
                                                    <Field
                                                        id="identity-target"
                                                        label={
                                                            active === "email"
                                                                ? "Alamat email"
                                                                : "Nomor WhatsApp"
                                                        }
                                                        type={
                                                            active === "email"
                                                                ? "email"
                                                                : "tel"
                                                        }
                                                        value={target}
                                                        onChange={(event) =>
                                                            setTarget(
                                                                event.target
                                                                    .value,
                                                            )
                                                        }
                                                        required
                                                        maxLength={255}
                                                        error={errors.target}
                                                        placeholder={
                                                            active === "email"
                                                                ? "nama@email.com"
                                                                : "08xxxxxxxxxx atau +62xxxxxxxxxx"
                                                        }
                                                    />
                                                )}
                                                {hasPassword ? (
                                                    <Field
                                                        id="identity-password"
                                                        label="Password akun saat ini"
                                                        type="password"
                                                        autoComplete="current-password"
                                                        value={currentPassword}
                                                        onChange={(event) =>
                                                            setCurrentPassword(
                                                                event.target
                                                                    .value,
                                                            )
                                                        }
                                                        required
                                                        error={
                                                            errors.current_password
                                                        }
                                                    />
                                                ) : (
                                                    <div>
                                                        <a
                                                            href="/auth/google/reauth"
                                                            className="text-sm font-semibold text-[#304674] dark:text-blue-300"
                                                        >
                                                            Verifikasi ulang
                                                            Google
                                                        </a>
                                                        {errors.current_password && (
                                                            <p
                                                                role="alert"
                                                                className="mt-2 text-xs text-rose-600"
                                                            >
                                                                {
                                                                    errors
                                                                        .current_password[0]
                                                                }
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                                <button
                                                    className={primaryClass}
                                                    disabled={
                                                        busy ||
                                                        ([
                                                            "email",
                                                            "phone",
                                                        ].includes(active) &&
                                                            cooldown > 0)
                                                    }
                                                >
                                                    {busy && (
                                                        <LoaderCircle
                                                            size={16}
                                                            className="animate-spin"
                                                        />
                                                    )}
                                                    {busy
                                                        ? "Memproses..."
                                                        : [
                                                                "email",
                                                                "phone",
                                                            ].includes(
                                                                active,
                                                            ) && cooldown > 0
                                                          ? `Kirim ulang dalam ${cooldown} detik`
                                                          : active.endsWith(
                                                                  "-remove",
                                                              )
                                                            ? "Konfirmasi pelepasan"
                                                            : active ===
                                                                "google"
                                                              ? "Lanjutkan ke Google"
                                                              : active ===
                                                                  "email"
                                                                ? "Kirim tautan verifikasi"
                                                                : "Kirim OTP WhatsApp"}
                                                </button>
                                            </form>
                                            {active === "phone" &&
                                                pendingPhone && (
                                                    <div className="mt-5 max-w-xl border-t border-slate-100 pt-4 dark:border-slate-700">
                                                        <p
                                                            role="status"
                                                            className="mb-3 text-sm text-slate-500"
                                                        >
                                                            {pendingPhone.status ===
                                                            "queued"
                                                                ? "OTP menunggu pengiriman."
                                                                : pendingPhone.status ===
                                                                    "failed"
                                                                  ? "Pengiriman OTP gagal. Silakan minta ulang."
                                                                  : `Kode dikirim ke ${pendingPhone.target}. Berlaku 10 menit.`}
                                                        </p>
                                                        <form
                                                            onSubmit={(
                                                                event,
                                                            ) => {
                                                                event.preventDefault();
                                                                verify(
                                                                    "phone",
                                                                    pendingPhone.id,
                                                                    code,
                                                                );
                                                            }}
                                                            className="space-y-3"
                                                        >
                                                            <Field
                                                                id="phone-code"
                                                                label="Kode OTP WhatsApp"
                                                                inputMode="numeric"
                                                                autoComplete="one-time-code"
                                                                pattern="[0-9]{6}"
                                                                maxLength={6}
                                                                required
                                                                value={code}
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setCode(
                                                                        event.target.value.replace(
                                                                            /\D/g,
                                                                            "",
                                                                        ),
                                                                    )
                                                                }
                                                            />
                                                            <button
                                                                className={
                                                                    buttonClass
                                                                }
                                                                disabled={
                                                                    busy ||
                                                                    pendingPhone.status !==
                                                                        "sent"
                                                                }
                                                            >
                                                                <ShieldCheck
                                                                    size={16}
                                                                />
                                                                Verifikasi nomor
                                                                HP
                                                            </button>
                                                        </form>
                                                    </div>
                                                )}
                                        </div>
                                    )}
                                </section>
                                <section className="border-t border-slate-200 bg-white px-5 py-6 sm:px-6 dark:border-slate-700 dark:bg-slate-900">
                                    <details
                                        open={!hasPassword}
                                        className="group"
                                    >
                                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                                            <span className="flex items-center gap-3">
                                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-[#304674] dark:bg-slate-800 dark:text-slate-300">
                                                    <KeyRound size={19} />
                                                </span>
                                                <span>
                                                    <span className="block text-base font-bold text-slate-900 dark:text-white">
                                                        {hasPassword
                                                            ? "Ubah password"
                                                            : "Buat password"}
                                                    </span>
                                                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                                                        {hasPassword
                                                            ? "Kelola keamanan password akun."
                                                            : "Tambahkan alternatif untuk masuk ke akun."}
                                                    </span>
                                                </span>
                                            </span>
                                            <ChevronDown
                                                size={18}
                                                className="shrink-0 text-slate-400 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                                            />
                                        </summary>
                                        <form
                                            onSubmit={savePassword}
                                            className="mt-6 max-w-xl space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800"
                                        >
                                            {hasPassword ? (
                                                <Field
                                                    id="password-current"
                                                    label="Password saat ini"
                                                    type="password"
                                                    autoComplete="current-password"
                                                    value={
                                                        passwordForm.current_password
                                                    }
                                                    onChange={(event) =>
                                                        setPasswordForm({
                                                            ...passwordForm,
                                                            current_password:
                                                                event.target
                                                                    .value,
                                                        })
                                                    }
                                                    required
                                                    error={
                                                        passwordErrors.current_password
                                                    }
                                                />
                                            ) : (
                                                <a
                                                    href="/auth/google/reauth"
                                                    className="inline-flex text-sm font-semibold text-[#304674] dark:text-blue-300"
                                                >
                                                    Verifikasi ulang Google
                                                </a>
                                            )}
                                            {!hasPassword &&
                                                passwordErrors.current_password && (
                                                    <p
                                                        role="alert"
                                                        className="text-xs text-rose-600"
                                                    >
                                                        {
                                                            passwordErrors
                                                                .current_password[0]
                                                        }
                                                    </p>
                                                )}
                                            <Field
                                                id="password-new"
                                                label="Password baru"
                                                type="password"
                                                autoComplete="new-password"
                                                minLength={8}
                                                maxLength={255}
                                                value={passwordForm.password}
                                                onChange={(event) =>
                                                    setPasswordForm({
                                                        ...passwordForm,
                                                        password:
                                                            event.target.value,
                                                    })
                                                }
                                                required
                                                error={passwordErrors.password}
                                            />
                                            <p className="text-xs text-slate-500">
                                                Minimal 8 karakter, mengandung
                                                huruf dan angka.
                                            </p>
                                            <Field
                                                id="password-confirmation"
                                                label="Konfirmasi password baru"
                                                type="password"
                                                autoComplete="new-password"
                                                minLength={8}
                                                maxLength={255}
                                                value={
                                                    passwordForm.password_confirmation
                                                }
                                                onChange={(event) =>
                                                    setPasswordForm({
                                                        ...passwordForm,
                                                        password_confirmation:
                                                            event.target.value,
                                                    })
                                                }
                                                required
                                                error={
                                                    passwordErrors.password_confirmation
                                                }
                                            />
                                            {passwordErrors.form && (
                                                <p
                                                    role="alert"
                                                    className="text-xs text-rose-600"
                                                >
                                                    {passwordErrors.form[0]}
                                                </p>
                                            )}
                                            <button
                                                disabled={busy}
                                                className={primaryClass}
                                            >
                                                {busy ? (
                                                    <LoaderCircle
                                                        size={16}
                                                        className="animate-spin"
                                                    />
                                                ) : (
                                                    <ShieldCheck size={16} />
                                                )}
                                                Simpan password
                                            </button>
                                        </form>
                                    </details>
                                </section>
                            </div>
                        </div>
                        <div className="flex justify-end">
                            <a
                                href="https://unsplash.com/license"
                                target="_blank"
                                rel="noopener noreferrer"
                                referrerPolicy="no-referrer"
                                className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
                            >
                                Foto lanskap dari Unsplash
                                <ArrowRight size={11} />
                            </a>
                        </div>
                    </>
                )}
            </div>
        </AppLayout>
    );
}

function GoogleIcon() {
    return (
        <img
            src="/images/google-g.png"
            alt=""
            width="19"
            height="19"
            className="h-[19px] w-[19px] object-contain"
        />
    );
}
