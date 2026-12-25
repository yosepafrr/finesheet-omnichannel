import { Fragment, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, ChevronDown, ChevronLeft, ChevronRight, ListOrdered, LogOut, Pencil, Plus, ShieldCheck, Trash2, TriangleAlert, Users, X } from "lucide-react";
import PaymentHistory from "./components/PaymentHistory";
import StoreSelectionConfirmation from "./components/StoreSelectionConfirmation";
import FinesheetLogo from "./components/FinesheetLogo";
import { usePublicSiteTheme } from "./components/public/PublicSiteLayout";
import FinesheetSelect from "./components/ui/FinesheetSelect";
import ModalOverlay from "./components/ui/ModalOverlay";
import "../css/internal-staff.css";

const { screen, user, roles, accounts, finance } = window.internalStaff;
const panel = "rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900";
const title = "text-xl font-bold tracking-tight text-[#304674] dark:text-[#dbeaf8]";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#6b92b2] focus-visible:ring-offset-2 disabled:opacity-50";
const primary = button + " bg-[#304674] text-white hover:bg-[#25395f]";
const secondary = button + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700";
const input = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#6b92b2] dark:border-slate-600 dark:bg-slate-800";
const label = "mb-1.5 block text-sm font-medium";

function Field({ name, title, required = true, ...props }) {
    return (
        <label className="block">
            <span className={label}>{title}</span>
            <input name={name} required={required} className={input} {...props} />
        </label>
    );
}

function PasswordFields({ optional = false }) {
    const [missing, setMissing] = useState(0);
    const minimum = 12;

    function validatePassword(event) {
        const field = event.currentTarget;
        if (event.type === "invalid") {
            event.preventDefault();
            field.focus();
        }
        const length = Array.from(field.value).length;
        setMissing(optional && !length ? 0 : Math.max(0, minimum - length));
    }

    return (
        <>
            <Field name="password" title={optional ? "Kata sandi sementara baru (opsional)" : "Kata sandi baru"}
                type="password" autoComplete="new-password" minLength={minimum} maxLength={72} required={!optional}
                onInvalid={validatePassword} onChange={missing ? validatePassword : undefined}
                aria-invalid={missing > 0} aria-describedby={missing ? "password-warning" : undefined} />
            {missing > 0 && (
                <div id="password-warning" role="alert"
                    className="flex items-start gap-2 rounded-lg border border-[#e4d3b7] bg-[#f8f4ec] px-3 py-2.5 text-sm leading-5 text-[#604d37] dark:border-[#705c43] dark:bg-[#39332b] dark:text-[#f2e6d3]">
                    <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>Kata sandi minimal {minimum} karakter. Tambahkan {missing} karakter lagi.</span>
                </div>
            )}
            <Field name="password_confirmation" title="Ulangi kata sandi" type="password"
                autoComplete="new-password" maxLength={72} required={!optional} />
        </>
    );
}

function AccountFields({ account }) {
    const [role, setRole] = useState(account.role ?? "admin");
    const [active, setActive] = useState(account.active ?? true);
    return (
        <>
            <Field name="name" title="Nama" defaultValue={account.name} maxLength={100} />
            <Field name="email" title="Email internal" type="email" defaultValue={account.email} maxLength={255} />
            <div>
                <span className={label}>Peran</span>
                <FinesheetSelect ariaLabel="Peran" icon={ShieldCheck} value={role} onChange={setRole}
                    options={Object.entries(roles).map(([value, label]) => ({ value, label }))} />
                <input type="hidden" name="role" value={role} />
            </div>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-[#eff4f8] px-3 py-2 text-sm font-medium text-[#304674] focus-within:ring-2 focus-within:ring-[#6b92b2] dark:bg-[#263649] dark:text-[#dbeaf8]">
                <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)}
                    className="sr-only" aria-labelledby="staff-active-label" aria-describedby="staff-active-note" />
                <span aria-hidden="true" className={"grid h-5 w-5 shrink-0 place-items-center rounded border " +
                    (active ? "border-[#304674] bg-[#304674] text-white dark:border-[#6b92b2] dark:bg-[#405b8e]" :
                        "border-slate-400 bg-white dark:bg-slate-900")}>
                    {active && <Check size={14} strokeWidth={3} />}
                </span>
                <span>
                    <span id="staff-active-label" className="block">Akun aktif</span>
                    <span id="staff-active-note" className="block text-xs font-normal text-slate-600 dark:text-slate-300">
                        {active ? "Staf bisa masuk ke Finesheet." : "Staf tidak bisa masuk. Sesi aktif akan dicabut setelah disimpan."}
                    </span>
                </span>
            </label>
            <input type="hidden" name="active" value={active ? "1" : "0"} />
            <PasswordFields optional={Boolean(account.id)} />
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Minimal 12 karakter. Staf wajib mengganti kata sandi sementara saat masuk.
            </p>
        </>
    );
}

function StaffList({ staff, open }) {
    return (
        <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className={title + " text-2xl"}>Tim Internal</h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {staff.length} akun · {staff.filter(person => person.active).length} aktif
                    </p>
                </div>
                <button className={primary} onClick={() => open("create")}><Plus size={16} /> Tambah akun</button>
            </div>
            <div className={panel + " staff-list overflow-hidden"}>
                <div className="staff-header hidden grid-cols-[2fr_1fr_1fr_7rem] gap-4 px-5 py-3 text-xs font-semibold md:grid">
                    <span>Nama dan email</span><span>Peran</span><span>Status</span><span className="text-right">Tindakan</span>
                </div>
                {staff.map(person => (
                    <div key={person.id} className="staff-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 text-sm md:grid-cols-[2fr_1fr_1fr_7rem] md:gap-4 md:px-5">
                        <div className="col-span-2 min-w-0 break-words md:col-span-1">
                            <p className="staff-name font-bold">{person.name}{person.id === user.id && " (Anda)"}</p>
                            <p className="staff-email mt-1 text-xs">{person.email}</p>
                        </div>
                        <span className="font-medium">{roles[person.role]}</span>
                        <span className="flex items-center gap-2 text-xs font-semibold">
                            <span className={person.active ? "size-2 rounded-full bg-emerald-600" : "size-2 rounded-full bg-slate-400"} />
                            {person.active ? "Aktif" : "Nonaktif"}
                        </span>
                        {person.id !== user.id && (
                            <div className="col-span-2 flex justify-end gap-2 md:col-span-1">
                                <button className={button} aria-label={"Edit " + person.name} onClick={() => open("edit", person)}><Pencil size={16} /></button>
                                <button className={button} aria-label={"Hapus " + person.name} onClick={() => open("delete", person)}><Trash2 size={16} /></button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </section>
    );
}

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function billStatus(bill) {
    if (bill.paid_at) return "Lunas";
    const days = (Date.parse(bill.due_date) - Date.parse(finance.today)) / 86400000;
    if (days < 0) return "Terlambat " + -days + " hari";
    if (days === 0) return "Jatuh tempo hari ini";
    return days <= 14 ? "H-" + days : "Belum dibayar";
}

function Quota({ used, limit, resetDate }) {
    if (!limit) return "—";
    const warning = resetDate && used * 10 >= limit * 9;
    return (
        <>
            <span className={warning ? "quota-warning" : ""}>
                {used.toLocaleString("id-ID")}/{limit.toLocaleString("id-ID")}
                {warning && <TriangleAlert size={15} className="ml-1.5 inline-block" aria-hidden="true" />}
                {warning && <span className="sr-only">{used >= limit ? "Kuota tercapai" : "Kuota hampir habis"}</span>}
            </span>
            {resetDate && <span className="staff-email mt-1 block text-xs font-normal">
                Reset {dateFormat.format(new Date(resetDate))}
            </span>}
        </>
    );
}

function CustomerPayments({ customer, open, onUpdate }) {
    const id = customer.id;
    const [history, setHistory] = useState(null);
    const [error, setError] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        fetch("/admin/finance/customers/" + id + "/payments", {
            signal: controller.signal, headers: { Accept: "application/json" },
        }).then(response => {
            if (response.status === 401) return window.location.replace("/admin/login");
            if (!response.ok) throw new Error();
            return response.json();
        }).then(setHistory).catch(() => {
            if (!controller.signal.aborted) setError(true);
        });
        return () => controller.abort();
    }, [id]);

    return (
        <tr id={"payments-" + id} className="customer-payments">
            <td colSpan={6} className="px-5 py-4">
                <h3 className="staff-name mb-3 font-semibold">Status dan riwayat pembayaran</h3>
                {history ? <PaymentHistory history={history} onPayment={(item, revoke) => {
                    open(revoke ? "revokePayment" : "settlePayment", {
                        ...item, ownerId: id, email: customer.email, currentPlan: customer.plan,
                        onSaved: result => {
                            setHistory(result.history);
                            onUpdate(result.current);
                        },
                    });
                }} /> : <p role="status">
                    {error ? "Riwayat gagal dimuat. Tutup dan buka kembali baris ini." : "Memuat riwayat…"}
                </p>}
            </td>
        </tr>
    );
}

function CustomerTable({ open, revision }) {
    const viewport = useRef(null);
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(30);
    const [expanded, setExpanded] = useState(null);
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const query = new URLSearchParams({ search, page, per_page: perPage });
                const response = await fetch("/admin/finance/customers?" + query, {
                    signal: controller.signal,
                    headers: { Accept: "application/json" },
                });
                if (response.status === 401) return window.location.replace("/admin/login");
                if (!response.ok) throw new Error();
                const next = await response.json();
                if (controller.signal.aborted) return;
                setResult(next);
                setExpanded(null);
                viewport.current.scrollTop = 0;
            } catch {
                if (!controller.signal.aborted) setError(true);
            }
        }, search ? 300 : 0);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [search, page, perPage, retry, revision]);

    const loading = !error && result?.current_page !== page;
    const lastPage = result?.last_page ?? 1;
    const arrow = "grid h-9 w-9 place-items-center rounded-lg hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#6b92b2] disabled:opacity-30 dark:hover:bg-slate-800";

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="customer-title" className={title}>Akun pelanggan</h2>
                <input type="search" aria-label="Cari akun pelanggan" placeholder="Cari nama atau email"
                    className={input + " sm:max-w-xs"} maxLength={255} value={search}
                    onChange={event => {
                        setSearch(event.target.value);
                        setError(false);
                        setResult(null);
                        setPage(1);
                        viewport.current.scrollTop = 0;
                    }} />
            </div>
            <div className={panel + " staff-list overflow-hidden"}>
                <div ref={viewport} className="customer-scroll" tabIndex={0} role="region" aria-labelledby="customer-title">
                    <table className="w-full min-w-[920px] text-left text-sm" aria-labelledby="customer-title">
                        <thead className="staff-header text-xs">
                            <tr>
                                <th scope="col" className="px-5 py-3">Nama dan email</th>
                                <th scope="col" className="px-4 py-3">Paket</th>
                                <th scope="col" className="px-4 py-3 text-right">Pesanan per 30 hari</th>
                                <th scope="col" className="px-4 py-3 text-right">Toko marketplace</th>
                                <th scope="col" className="px-5 py-3 text-right">Tanggal daftar</th>
                                <th scope="col" className="px-5 py-3 text-right">Langganan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {result?.data.map(customer => {
                                const plan = finance.plans.find(item => item.code === customer.plan);
                                return (
                                <Fragment key={customer.id}>
                                <tr className="staff-row">
                                    <td className="px-5 py-3.5">
                                        <button type="button" className="customer-toggle flex items-center gap-2 text-left"
                                            aria-label={"Riwayat pembayaran " + customer.email} aria-expanded={expanded === customer.id}
                                            aria-controls={expanded === customer.id ? "payments-" + customer.id : undefined}
                                            onClick={() => setExpanded(expanded === customer.id ? null : customer.id)}>
                                            <ChevronDown size={16} className={expanded === customer.id ? "shrink-0 rotate-180" : "shrink-0"} aria-hidden="true" />
                                            <span>
                                                <span className="staff-name flex flex-wrap items-center gap-2 font-bold">
                                                    {customer.name || "—"}
                                                    {customer.unpaid && <span className="unpaid-label">{customer.overdue ? "Lewat tenggat" : "Belum bayar"}</span>}
                                                </span>
                                                <span className="staff-email mt-1 block break-all text-xs">{customer.email}</span>
                                                {customer.payment_deadline && <span className="staff-email mt-1 block text-xs">
                                                    Batas pembayaran {dateFormat.format(new Date(customer.payment_deadline))}
                                                </span>}
                                            </span>
                                        </button>
                                    </td>
                                    <td className="px-4 py-3 capitalize">{customer.plan}{customer.complimentary && " · Gratis"}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                                        <Quota used={customer.monthly_orders} limit={plan?.order_limit} resetDate={customer.reset_date} />
                                    </td>
                                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                                        <Quota used={customer.stores} limit={plan?.store_limit} />
                                    </td>
                                    <td className="whitespace-nowrap px-5 py-3 text-right">
                                        {customer.registered ? dateFormat.format(new Date(customer.registered)) : "—"}
                                    </td>
                                    <td className="px-5 py-3 text-right">
                                        <button className={button} onClick={() => open("rules", customer)}>Atur paket</button>
                                    </td>
                                </tr>
                                {expanded === customer.id && <CustomerPayments customer={customer} open={open}
                                    onUpdate={current => setResult(previous => ({
                                        ...previous,
                                        data: previous.data.map(row => row.id === customer.id
                                            ? { ...row, ...current } : row),
                                    }))} />}
                                </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <div className="customer-footer flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 text-sm sm:px-5">
                    <div className="flex flex-wrap items-center gap-2">
                        <span>Jumlah akun per halaman:</span>
                        <FinesheetSelect compact icon={ListOrdered} className="w-44" menuMinWidth={144}
                            ariaLabel="Jumlah akun per halaman" value={perPage}
                            options={[30, 50, 100].map(value => ({ value, label: value + " / halaman" }))}
                            onChange={value => {
                                setPerPage(Number(value));
                                setPage(1);
                                setResult(null);
                                setError(false);
                            }} />
                    </div>
                    <span role="status">
                        {error ? "Gagal memuat akun." : loading ? "Memuat akun…"
                            : result.total ? "Menampilkan " + result.from + "–" + result.to + " dari " + result.total + " akun"
                            : search ? "Akun tidak ditemukan." : "Belum ada akun pelanggan."}
                    </span>
                    {error ? <button className={secondary} onClick={() => {
                        setError(false);
                        setRetry(value => value + 1);
                    }}>Coba lagi</button> : (
                        <nav aria-label="Halaman akun pelanggan" className="ml-auto flex items-center gap-2">
                            <button className={arrow} aria-label="Halaman sebelumnya" disabled={loading || page === 1} onClick={() => setPage(page - 1)}>
                                <ChevronLeft size={17} aria-hidden="true" />
                            </button>
                            <span className="min-w-14 text-center font-semibold tabular-nums">{page} / {lastPage}</span>
                            <button className={arrow} aria-label="Halaman berikutnya" disabled={loading || page >= lastPage} onClick={() => setPage(page + 1)}>
                                <ChevronRight size={17} aria-hidden="true" />
                            </button>
                        </nav>
                    )}
                </div>
            </div>
        </section>
    );
}

function SpecialPriceField({ price }) {
    const [error, setError] = useState("");
    return (
        <div>
            <Field name="price" type="number" min={1} max={price - 1}
                title={"Harga akhir (Rp) · Normal " + rupiah.format(price)}
                aria-invalid={Boolean(error)} aria-describedby="price-guidance"
                onChange={() => setError("")}
                onInvalid={event => {
                    event.preventDefault();
                    const field = event.currentTarget;
                    field.focus();
                    setError(field.validity.rangeOverflow
                        ? "Harga khusus harus di bawah " + rupiah.format(price) + "."
                        : "Masukkan harga khusus dalam rupiah, minimal Rp1 dan tanpa desimal.");
                }} />
            <p id="price-guidance" role={error ? "alert" : undefined}
                className={error ? "mt-2 rounded-lg bg-[#f8f4ec] p-3 text-sm text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]"
                    : "mt-1 text-xs text-slate-600 dark:text-slate-300"}>
                {error || "Harga khusus harus lebih rendah dari harga normal."}
            </p>
        </div>
    );
}

function PromotionFields({ voucher, currentPlan, stores = [] }) {
    const [kind, setKind] = useState(voucher ? "amount" : "plan");
    const [plan, setPlan] = useState(voucher ? "" : currentPlan || "free");
    const [period, setPeriod] = useState("monthly");
    const paidPlans = finance.plans.filter(item => item.code !== "free");
    const options = (kind === "plan" ? finance.plans : paidPlans).map(item => ({ value: item.code, label: item.name }));
    if (voucher) options.unshift({ value: "", label: "Semua paket berbayar" });
    const selected = finance.plans.find(item => item.code === plan);
    const price = selected?.[period + "_price"];
    return (
        <>
            {voucher && <Field title="Kode voucher" name="code" maxLength={40} pattern="[A-Za-z0-9_-]+" />}
            <div>
                <span className={label}>Paket</span>
                <FinesheetSelect ariaLabel="Paket" icon={ShieldCheck} options={options} value={plan} onChange={setPlan} />
                <input type="hidden" name="plan_code" value={plan} />
            </div>
            <div>
                <span className={label}>Jenis</span>
                <FinesheetSelect ariaLabel="Jenis" icon={ListOrdered} value={kind} onChange={value => {
                    setKind(value);
                    if (!voucher && value !== "plan" && plan === "free") setPlan("starter");
                }}
                    options={voucher ? [{ value: "amount", label: "Potongan nominal" }, { value: "percent", label: "Persentase" }]
                        : [{ value: "plan", label: "Ganti paket saja" }, { value: "price", label: "Harga khusus" }, { value: "free", label: "Akses gratis" }]} />
                <input type="hidden" name="kind" value={kind} />
            </div>
            {!voucher && kind !== "price" && ["free", "starter"].includes(plan) && stores.length > 2 &&
                <StorePlanPicker stores={stores} />}
            {kind === "plan" && <div className="rounded-lg bg-[#eff4f8] p-3 text-sm text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                <p className="font-semibold">Harga normal {rupiah.format(selected?.monthly_price ?? 0)} / 30 hari</p>
                <p className="mt-1 text-xs">Paket berlaku langsung. Tagihan pertama mengikuti sisa hari siklus berjalan jika periode belum lunas.</p>
            </div>}
            {kind === "price" && <>
                <div>
                    <span className={label}>Periode</span>
                    <FinesheetSelect ariaLabel="Periode" icon={ListOrdered} value={period} onChange={setPeriod}
                        options={[{ value: "monthly", label: "Bulanan · 30 hari" }, { value: "annual", label: "Tahunan · 360 hari" }]} />
                    <input type="hidden" name="period" value={period} />
                </div>
                <SpecialPriceField key={price} price={price} />
            </>}
            {voucher && <>
                <Field name="discount" type="number" min={1} max={kind === "percent" ? 100 : 249000}
                    title={kind === "percent" ? "Potongan (%)" : "Potongan per bulan (Rp)"} />
                <div className="grid grid-cols-2 gap-3">
                    <Field name="duration_months" type="number" min={1} max={120} defaultValue={1} title="Manfaat (bulan)" />
                    <Field name="max_uses" type="number" min={1} max={1000000} title="Batas akun" placeholder="Tanpa batas" required={false} />
                </div>
                <Field name="start_date" type="date" title="Kode berlaku mulai" defaultValue={finance.today} />
            </>}
            <Field name="end_date" type="date" title="Berlaku sampai (opsional)" min={finance.today} required={false} />
            <p className="text-xs text-slate-600 dark:text-slate-300">
                {voucher ? "Tanggal akhir membatasi penukaran kode. Manfaat yang sudah aktif tetap berlaku."
                    : kind === "plan" ? "Harga khusus untuk paket ini dan akses gratis sebelumnya akan dicabut."
                    : kind === "free" ? "Akses langsung aktif sampai tanggal akhir atau dicabut."
                    : "Harga khusus berlaku untuk periode ini sampai tanggal akhir atau dicabut."}
            </p>
        </>
    );
}

function endLabel(value) {
    if (!value) return "Sampai dicabut";
    const date = new Date(value.slice(0, 10));
    date.setUTCDate(date.getUTCDate() - 1);
    return "Sampai " + dateFormat.format(date);
}

function VoucherList({ vouchers, open }) {
    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className={title}>Voucher langganan</h2>
                <button className={primary} onClick={() => open("voucher")}><Plus size={16} /> Buat voucher</button>
            </div>
            <div className={panel + " staff-list overflow-hidden"}>
                {!vouchers.length && <p className="p-5 text-sm">Belum ada voucher.</p>}
                {vouchers.map(item => (
                    <div key={item.id} className="staff-row grid items-center gap-3 px-5 py-4 text-sm md:grid-cols-[2fr_1fr_1fr_auto]">
                        <div className="min-w-0 break-words">
                            <strong className="staff-name">{item.code}</strong>
                            <p className="staff-email mt-1 text-xs">{item.plan_code || "Semua paket berbayar"} · {item.duration_months} bulan</p>
                        </div>
                        <span>{item.kind === "percent" ? item.discount + "%" : rupiah.format(item.discount) + "/bulan"} · {item.uses} / {item.max_uses ?? "∞"} akun</span>
                        <span className="text-xs">{dateFormat.format(new Date(item.starts_at.slice(0, 10)))} · {endLabel(item.ends_at)}</span>
                        {item.revoked_at ? <span>Dicabut</span> : <button className={button} onClick={() => open("revokeVoucher", item)}>Cabut</button>}
                    </div>
                ))}
            </div>
        </section>
    );
}

function FinanceDashboard({ bills, vouchers, revision, open }) {
    const unpaid = bills.filter(bill => !bill.paid_at);
    const due = unpaid.filter(bill => Date.parse(bill.due_date) - Date.parse(finance.today) <= 14 * 86400000);
    const metrics = [
        ["Akun pelanggan", finance.owners],
        ["Akun baru bulan ini", finance.newOwners],
        ["Toko marketplace", finance.stores],
        ["Tagihan hingga H-14", due.length],
    ];
    return (
        <div className="space-y-6">
            <div>
                <h1 className={title + " text-2xl"}>Admin Finance</h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{user.name} · {dateFormat.format(new Date(finance.today))}</p>
            </div>
            <dl className="finance-metrics grid grid-cols-2 gap-3 lg:grid-cols-4">
                {metrics.map(([name, value]) => (
                    <div key={name} className="rounded-xl p-4">
                        <dt className="text-sm font-medium">{name}</dt>
                        <dd className="mt-2 text-2xl font-bold tabular-nums">{value.toLocaleString("id-ID")}</dd>
                    </div>
                ))}
            </dl>
            <CustomerTable open={open} revision={revision} />
            <VoucherList vouchers={vouchers} open={open} />
            <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className={title}>Tagihan layanan</h2>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                            {unpaid.length} belum dibayar · {rupiah.format(unpaid.reduce((total, bill) => total + Number(bill.amount), 0))}
                        </p>
                    </div>
                    <button className={primary} onClick={() => open("bill")}><Plus size={16} /> Tambah tagihan</button>
                </div>
                <div className={panel + " staff-list overflow-hidden"}>
                    <div className="staff-header hidden grid-cols-[2fr_1fr_1fr_1fr_8rem] gap-4 px-5 py-3 text-xs font-semibold md:grid">
                        <span>Layanan</span><span>Jatuh tempo</span><span>Nominal</span><span>Status</span><span className="text-right">Tindakan</span>
                    </div>
                    {!bills.length && <p className="p-5 text-sm">Belum ada tagihan VPS, domain, atau layanan email.</p>}
                    {bills.map(bill => (
                        <div key={bill.id} className="staff-row grid grid-cols-2 items-center gap-3 px-4 py-4 text-sm md:grid-cols-[2fr_1fr_1fr_1fr_8rem] md:gap-4 md:px-5">
                            <strong className="staff-name col-span-2 min-w-0 break-words md:col-span-1">{bill.service}</strong>
                            <span>{dateFormat.format(new Date(bill.due_date))}</span>
                            <span className="break-words font-semibold tabular-nums">{rupiah.format(bill.amount)}</span>
                            <span className={"text-xs font-semibold " + (bill.paid_at ? "finance-paid" : bill.due_date <= finance.today ? "finance-overdue" : "")}>{billStatus(bill)}</span>
                            <div className="flex justify-end">
                                {!bill.paid_at && <button className={button} onClick={() => open("paid", bill)}>Tandai lunas</button>}
                            </div>
                        </div>
                    ))}
                </div>
            </section>
            <section className="space-y-4">
                <h2 className={title}>Harga paket Finesheet</h2>
                <div className={panel + " staff-list overflow-hidden"}>
                    <div className="staff-header grid grid-cols-3 gap-2 px-4 py-3 text-xs font-semibold md:px-5">
                        <span>Paket</span><span>Bulanan</span><span>Tahunan</span>
                    </div>
                    {finance.plans.map(plan => (
                        <div key={plan.name} className="staff-row grid grid-cols-3 gap-2 px-4 py-4 text-xs tabular-nums sm:text-sm md:px-5">
                            <strong className="staff-name">{plan.name}</strong>
                            <span>{rupiah.format(plan.monthly_price)}</span>
                            <span>{rupiah.format(plan.annual_price)}</span>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}

function PaymentFields({ account, revoke }) {
    const [plan, setPlan] = useState(account.plan_code === "free" ? "business" : account.plan_code);
    const options = finance.plans.filter(item => item.code !== "free");
    const price = account.transaction_id || plan === account.plan_code
        ? account.amount_due : options.find(item => item.code === plan)?.monthly_price;
    return (
        <>
            <div className="break-words text-sm">
                <p className="font-semibold">{account.email}</p>
                <p>{dateFormat.format(new Date(account.start))} – {dateFormat.format(new Date(account.end))}</p>
            </div>
            <input type="hidden" name="start" value={account.start} />
            {account.initial ? <p className="text-sm font-semibold">{account.plan}</p> : account.transaction_id ? <>
                <input type="hidden" name="transaction_id" value={account.transaction_id} />
                <p className="text-sm font-semibold">{account.plan} · {rupiah.format(account.amount)}</p>
            </> : <>
                <div>
                    <span className={label}>Paket</span>
                    <FinesheetSelect ariaLabel="Paket" icon={ShieldCheck} value={plan} onChange={setPlan}
                        options={options.map(item => ({ value: item.code, label: item.name }))} />
                    <input type="hidden" name="plan_code" value={plan} />
                </div>
            </>}
            {!revoke && <>
                <input type="hidden" name="received" value={account.received} />
                <p className="text-sm font-semibold">Sisa tagihan {rupiah.format(price)}</p>
                <Field key={plan} name="amount" type="number" title="Nominal yang diterima (Rp)" min={1} max={price} defaultValue={price} />
            </>}
            <p className="text-sm">
                {account.initial ? "Hanya periode ini yang akan berubah menjadi Belum bayar." : revoke ? "Semua pembayaran manual untuk periode ini akan dibatalkan."
                    : "Pembayaran mengurangi sisa tagihan. Kuitansi tersedia setelah tagihan lunas."}
            </p>
            <Field name="reason" title={revoke ? "Alasan pencabutan" : "Catatan pembayaran"} maxLength={500} />
        </>
    );
}

function SubscriptionRules({ rules, ownerId, open }) {
    const grouped = Map.groupBy(rules, rule => rule.plan_code);
    return Array.from(grouped, ([plan, entries]) => (
        <section key={plan} className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
            <h3 className="font-bold capitalize">{plan}</h3>
            {entries.map(rule => {
                const type = rule.kind === "transition" ? "Akses akun lama" : rule.kind === "plan" ? "Harga normal" : rule.kind === "free" ? "Akses gratis" : "Harga khusus";
                return (
                    <div key={rule.id} className="mt-2 flex items-center justify-between gap-3 border-t border-slate-200 pt-2 dark:border-slate-700">
                        <div>
                            <p>{type}{rule.kind === "price" && " · " + rupiah.format(rule.price) + (rule.period === "annual" ? "/tahun" : "/bulan")}</p>
                            <p className="text-xs">{endLabel(rule.ends_at)}</p>
                        </div>
                        <button type="button" className={secondary} aria-label={"Cabut " + type + " " + plan}
                            onClick={() => open("revokeRule", { ...rule, ownerId })}>Cabut</button>
                    </div>
                );
            })}
        </section>
    ));
}

function InternalApp() {
    usePublicSiteTheme();
    const layout = "mx-auto w-full px-4 sm:px-8" + (screen === "finance" ? " lg:px-32" : " max-w-6xl");
    const [staff, setStaff] = useState(accounts);
    const [bills, setBills] = useState(finance?.bills);
    const [vouchers, setVouchers] = useState(finance?.vouchers);
    const [revision, setRevision] = useState(0);
    const [rules, setRules] = useState([]);
    const [dialog, setDialog] = useState(null);
    const [confirmation, setConfirmation] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const mode = dialog?.mode ?? screen;
    const account = dialog?.account;
    const deleting = mode === "delete";
    const heading = {
        login: "Masuk tim internal", password: "Ganti kata sandi", create: "Tambah akun internal",
        edit: "Edit akun internal", delete: "Hapus akun internal",
        bill: "Tambah tagihan layanan", paid: "Konfirmasi pembayaran",
        rules: "Atur langganan", voucher: "Buat voucher", revokeVoucher: "Cabut voucher",
        revokeRule: "Cabut aturan",
        settlePayment: "Input pembayaran", revokePayment: account?.status === "partial" ? "Batalkan pembayaran" : "Cabut pelunasan",
    }[mode];

    async function open(mode, account = {}) {
        setError("");
        setDialog({ mode, account });
        if (mode !== "rules") return;
        setRules([]);
        setBusy(true);
        try {
            const response = await fetch("/admin/finance/customers/" + account.id + "/rules", {
                headers: { Accept: "application/json" },
            });
            if (!response.ok) throw new Error();
            setRules(await response.json());
        } catch {
            setError("Gagal memuat aturan langganan. Coba buka kembali.");
        } finally {
            setBusy(false);
        }
    }

    function close() {
        if (!busy) {
            setError("");
            setDialog(null);
        }
    }

    async function submit(event, action = mode, confirmed = false) {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        const fields = new FormData(form);
        const payload = Object.fromEntries(fields);
        if (fields.has("store_ids")) {
            payload.store_ids = fields.getAll("store_ids").map(Number);
            if (payload.store_ids.length !== 2) {
                setError("Pilih dua toko atau kosongkan pilihan untuk melewati langkah ini.");
                return;
            }
            if (!confirmed) {
                setError("");
                setConfirmation({ ids: payload.store_ids, form });
                return;
            }
            payload.confirm_selection = true;
        }
        const editing = action === "edit" || action === "delete";
        const paths = {
            bill: "finance/bills", paid: "finance/bills/" + account?.id + "/paid",
            voucher: "finance/vouchers", revokeVoucher: "finance/vouchers/" + account?.id,
            rules: "finance/customers/" + account?.id + "/rules",
            revokeRule: "finance/customers/" + account?.ownerId + "/rules/" + account?.id,
            settlePayment: "finance/customers/" + account?.ownerId + "/payments",
            revokePayment: "finance/customers/" + account?.ownerId + "/payments/" + (account?.initial ? "revoke-initial" : account?.transaction_id),
        };
        const path = editing ? "staff/" + account.id : action === "create" ? "staff" : paths[action] ?? action;
        const revoking = action === "revokeRule" || action === "revokeVoucher" || (action === "revokePayment" && !account.initial);
        const method = action === "delete" || revoking ? "DELETE" : action === "edit" || action === "paid" ? "PUT" : "POST";
        setError("");
        setBusy(true);
        try {
            const response = await fetch("/admin/" + path, {
                method,
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content,
                },
                body: action === "logout" ? undefined : JSON.stringify(payload),
            });
            if ([401, 419].includes(response.status)) {
                window.location.replace("/admin/login");
                return;
            }
            if (!response.ok) {
                const result = await response.json();
                setError(response.status === 429 ? "Terlalu banyak percobaan. Coba lagi sebentar." :
                    Object.values(result.errors ?? {})[0]?.[0] ?? result.message);
                return;
            }
            if (response.status === 204) {
                window.location.replace(action === "logout" ? "/admin/login" : "/admin");
                return;
            }
            const rows = await response.json();
            if (action === "settlePayment" || action === "revokePayment") account.onSaved(rows);
            else if (action === "rules" || action === "revokeRule") setRevision(value => value + 1);
            else if (action === "voucher" || action === "revokeVoucher") setVouchers(rows);
            else if (screen === "finance") setBills(rows);
            else setStaff(rows);
            setConfirmation(null);
            setDialog(null);
        } catch {
            setError("Koneksi terputus. Muat ulang halaman untuk memeriksa perubahan.");
        } finally {
            setBusy(false);
        }
    }

    const form = (
        <form key={mode} onSubmit={submit} role={dialog ? "dialog" : undefined} aria-modal={dialog ? true : undefined}
            aria-labelledby="form-heading" className={panel + " mx-auto w-full max-w-md space-y-4 p-5 sm:p-6"}>
            <div className="flex items-center justify-between gap-3">
                <h2 id="form-heading" className={title}>{heading}</h2>
                {dialog && <button type="button" aria-label="Tutup" onClick={close} disabled={busy}><X size={18} /></button>}
            </div>
            {mode === "login" && <>
                <Field name="email" title="Email internal" type="email" autoComplete="username" />
                <Field name="password" title="Kata sandi" type="password" autoComplete="current-password" />
            </>}
            {mode === "password" && <>
                <p className="text-sm">Gunakan kata sandi baru dengan minimal 12 karakter.</p>
                <Field name="current_password" title="Kata sandi saat ini" type="password" autoComplete="current-password" />
                <PasswordFields />
            </>}
            {deleting && <p className="break-words text-sm">Hapus akun {account.name} ({account.email}) secara permanen? Aksesnya akan langsung dicabut.</p>}
            {mode === "bill" && <>
                <Field name="service" title="Layanan" placeholder="Contoh VPS Biznet" maxLength={100} />
                <Field name="amount" title="Nominal (Rp)" type="number" min={1} max={999999999999} />
                <Field name="due_date" title="Jatuh tempo" type="date" />
            </>}
            {mode === "paid" && <p className="break-words text-sm">Tandai tagihan {account.service} sebesar {rupiah.format(account.amount)} sebagai lunas?</p>}
            {(mode === "settlePayment" || mode === "revokePayment") && <PaymentFields account={account} revoke={mode === "revokePayment"} />}
            {mode === "rules" && <>
                <p className="break-words text-sm font-semibold">{account.name} · {account.email}</p>
                <SubscriptionRules rules={rules} ownerId={account.id} open={open} />
                <PromotionFields currentPlan={account.plan} stores={account.store_selection_locked ? [] : account.store_options} />
            </>}
            {mode === "voucher" && <PromotionFields voucher />}
            {mode === "revokeVoucher" && <p className="text-sm">Cabut kode {account.code}? Manfaat yang sudah ditukarkan tetap berlaku.</p>}
            {mode === "revokeRule" && <p className="text-sm">Cabut {account.kind === "transition" ? "akses transisi" : account.kind === "plan" ? "penetapan paket" : account.kind === "free" ? "akses gratis" : "harga khusus"} untuk paket {account.plan_code}?</p>}
            {(mode === "edit" || mode === "create") && <AccountFields account={account} />}
            {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
                {dialog && <button className={secondary} type="button" onClick={close} disabled={busy}>Batal</button>}
                <button disabled={busy} className={deleting || mode === "revokePayment" ? button + " staff-delete-button" : primary}>
                    {deleting && <Trash2 size={16} aria-hidden="true" />}
                    {busy ? "Memproses…" : deleting ? "Hapus akun" : mode === "login" ? "Masuk" : mode === "paid" ? "Tandai lunas" : mode.startsWith("revoke") ? "Cabut" : "Simpan"}
                </button>
            </div>
        </form>
    );

    return (
        <div className="min-h-[100dvh] bg-[#f6f8fb] font-['Geist_Variable',sans-serif] dark:bg-[#151d2b]">
            <header className="border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                <div className={layout + " flex flex-wrap items-center justify-between gap-3 py-3"}>
                    <FinesheetLogo className="w-24" />
                    {user && <div className="flex items-center gap-2">
                        {screen !== "password" && <button className={secondary} onClick={() => open("password")}>Ganti kata sandi</button>}
                        <button className={secondary} aria-label="Keluar" disabled={busy} onClick={event => submit(event, "logout")}><LogOut size={17} /></button>
                    </div>}
                </div>
            </header>
            <main className={layout + " py-8"}>
                {screen === "staff" && <StaffList staff={staff} open={open} />}
                {screen === "finance" && <FinanceDashboard bills={bills} vouchers={vouchers} revision={revision} open={open} />}
                {screen === "profile" && <div className={panel + " mx-auto max-w-md space-y-3 p-6"}>
                    <Users size={22} /><h1 className={title}>{roles[user.role]}</h1>
                    <p className="break-words text-sm">{user.name} · {user.email}</p>
                </div>}
                {(screen === "password" || screen === "login") && form}
                {dialog && <ModalOverlay onBackdropClick={close} confirmation={deleting}>{form}</ModalOverlay>}
                {confirmation && <StoreSelectionConfirmation stores={account.store_options} ids={confirmation.ids}
                    busy={busy} error={error} onCancel={() => setConfirmation(null)}
                    onConfirm={() => submit({ currentTarget: confirmation.form, preventDefault() {} }, mode, true)} />}
                {error && !dialog && ["staff", "profile"].includes(screen) && <p role="alert" className="mt-4 text-red-700">{error}</p>}
            </main>
        </div>
    );
}

createRoot(document.getElementById("app")).render(<InternalApp />);
import StorePlanPicker from "./components/StorePlanPicker";
