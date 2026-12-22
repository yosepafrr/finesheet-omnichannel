import { Children, useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import {
    ArrowDownLeft,
    ArrowUpRight,
    ArrowRightLeft,
    Banknote,
    Building2,
    Cable,
    CalendarDays,
    ChevronDown,
    ChevronUp,
    CircleDollarSign,
    CircleHelp,
    Coins,
    CreditCard,
    Landmark,
    LoaderCircle,
    Pencil,
    Plus,
    ReceiptText,
    RefreshCw,
    Scale,
    Trash2,
    TrendingUp,
    WalletCards,
    X,
} from "lucide-react";
import { Tooltip } from "radix-ui";
import AppLayout from "../../views/components/layouts/AppLayout";
import DashboardChart from "@/components/ui/DashboardChart";
import DashboardMetricCard from "@/components/ui/DashboardMetricCard";
import ModalOverlay from "@/components/ui/ModalOverlay";
import FinesheetSelect from "@/components/ui/FinesheetSelect";

const accountTypes = {
    cash: [
        { value: "cash", label: "Kas tunai" },
        { value: "bank", label: "Rekening bank" },
        { value: "ewallet", label: "E-wallet" },
        { value: "marketplace", label: "Saldo marketplace" },
    ],
    asset: [
        { value: "investment", label: "Investasi" },
        { value: "property", label: "Properti" },
        { value: "other_asset", label: "Aset lainnya" },
    ],
};

const subtypeLabels = Object.values(accountTypes)
    .flat()
    .reduce((result, item) => ({ ...result, [item.value]: item.label }), {});

const emptyAccount = {
    name: "",
    category: "cash",
    subtype: "bank",
    balance: "",
    notes: "",
};

const emptyObligation = {
    kind: "debt",
    title: "",
    counterparty: "",
    amount: "",
    due_date: "",
    status: "open",
    notes: "",
};

function localDate(date = new Date()) {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function localDateTime(date = new Date()) {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function dateDaysAgo(days) {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return localDate(date);
}

const emptyTransaction = {
    direction: "expense",
    financial_account_id: "",
    category: "Operasional",
    description: "",
    amount: "",
    occurred_at: localDateTime(),
    notes: "",
};

function formatRp(value) {
    return `Rp ${Math.round(Number(value || 0)).toLocaleString("id-ID")}`;
}

function formatBalanceInput(value) {
    return String(value ?? "").replace(/\.0+$/, "");
}

function formatDate(value, withTime = false) {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat("id-ID", withTime
        ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
        : { day: "2-digit", month: "short", year: "numeric" }
    ).format(date);
}

function mergeCashflowData(baseData, profitTransactions) {
    if (!baseData) return null;

    const transactionMap = new Map();
    [...(baseData.transactions || []), ...profitTransactions].forEach((transaction) => {
        transactionMap.set(`${transaction.source}:${transaction.id}`, transaction);
    });
    const transactions = [...transactionMap.values()].sort(
        (left, right) => new Date(right.occurred_at).getTime() - new Date(left.occurred_at).getTime(),
    );
    const chartByDate = new Map();

    transactions.forEach((transaction) => {
        const date = localDate(new Date(transaction.occurred_at));
        const point = chartByDate.get(date) || { date, income: 0, expense: 0, net: 0 };
        const amount = Number(transaction.amount || 0);

        if (transaction.direction === "income") point.income += amount;
        else if (transaction.direction === "expense") point.expense += amount;
        point.net = point.income - point.expense;
        chartByDate.set(date, point);
    });

    const income = transactions
        .filter((transaction) => transaction.direction === "income")
        .reduce((total, transaction) => total + Number(transaction.amount || 0), 0);
    const expense = transactions
        .filter((transaction) => transaction.direction === "expense")
        .reduce((total, transaction) => total + Number(transaction.amount || 0), 0);

    return {
        ...baseData,
        transactions,
        chart: [...chartByDate.values()].sort((left, right) => left.date.localeCompare(right.date)),
        cashflow_totals: { income, expense, net: income - expense },
    };
}

function SelectField({ className = "", children, value, onChange, disabled, ...props }) {
    const options = Children.toArray(children).map((child) => ({
        value: child.props.value,
        label: child.props.children,
        disabled: child.props.disabled,
    }));

    return (
        <FinesheetSelect
            {...props}
            value={value}
            onChange={(nextValue) => onChange?.({ target: { value: nextValue } })}
            options={options}
            disabled={disabled}
            className={className}
            compact
            icon="unfold_more"
        />
    );
}

function Modal({ title, subtitle, icon: Icon, onClose, children, footer }) {
    return (
        <ModalOverlay onBackdropClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className="flex max-h-[calc(100dvh-32px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-800"
            >
                <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]">
                        <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="finesheet-modal-title text-base font-bold text-[#304674] dark:text-[#dbeaf8]">{title}</h2>
                        {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
                    </div>
                    <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800" aria-label="Tutup">
                        <X className="h-4 w-4" />
                    </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
                <footer className="finesheet-modal-actions finesheet-modal-footer flex justify-end gap-2 border-t px-5 py-4">
                    {footer}
                </footer>
            </div>
        </ModalOverlay>
    );
}

function Field({ label, children }) {
    return (
        <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</span>
            {children}
        </label>
    );
}

const inputClass = "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#304674] focus:ring-2 focus:ring-[#304674]/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white";
const textAreaClass = "min-h-20 w-full resize-y rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#304674] focus:ring-2 focus:ring-[#304674]/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white";

const cashflowChartDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
const cashflowChartAmount = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
const cashflowPeriodOptions = [
    { value: "7_days", label: "7 hari" },
    { value: "30_days", label: "30 hari" },
    { value: "90_days", label: "90 hari" },
    { value: "this_month", label: "Bulan ini" },
    { value: "custom", label: "Pilih tanggal" },
];

const financePanel = "min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800";
const financePanelTitle = "text-sm font-bold text-[#304674] dark:text-[#c6d6ed]";
const financePanelSubtitle = "mt-1 text-xs text-slate-500 dark:text-slate-400";
const financePanelHeader = "flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-5";
const balanceQuietButton = "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-[#d5e0eb] bg-[#eff4f8] px-2.5 py-1.5 text-left text-xs font-semibold text-[#304674] transition-colors hover:bg-[#e1eaf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] disabled:opacity-60 dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54]";
const balanceTotal = "mt-auto flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-slate-200/80 bg-[#eff4f8] px-4 py-3 text-sm text-[#304674] dark:border-slate-700 dark:bg-[#263649] dark:text-[#dbeaf8] sm:px-5";

function NetWorthLabel() {
    const [open, setOpen] = useState(false);

    return (
        <span>
            Kekayaan{" "}
            <span className="inline-flex items-center gap-1 whitespace-nowrap align-middle">
                bersih
                <Tooltip.Provider delayDuration={150}>
                    <Tooltip.Root open={open} onOpenChange={setOpen}>
                        <Tooltip.Trigger asChild>
                            <button
                                type="button"
                                aria-label="Rumus kekayaan bersih"
                                className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-white/90 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                onClick={(event) => {
                                    event.preventDefault();
                                    setOpen(true);
                                }}
                                onKeyDown={(event) => {
                                    if (event.key === "Escape") setOpen(false);
                                }}
                            >
                                <CircleHelp size={15} aria-hidden="true" />
                            </button>
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                            <Tooltip.Content sideOffset={6} collisionPadding={12} className="z-[700] max-w-[calc(100vw-2rem)] rounded-lg border border-[#d5e0eb] bg-white px-3 py-2 text-xs font-medium text-[#304674] shadow-lg dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]">
                                Kas + aset + piutang − utang
                            </Tooltip.Content>
                        </Tooltip.Portal>
                    </Tooltip.Root>
                </Tooltip.Provider>
            </span>
        </span>
    );
}
const formatBalance = (value) => value == null ? "\u2014" : formatRp(value);

function CashflowTransactionRow({ transaction, onEdit, onDelete }) {
    const isTransfer = transaction.direction === "transfer";
    const isIncome = transaction.direction === "income";
    const isExpense = !isTransfer && !isIncome;
    const isEditable = !isTransfer && !transaction.is_read_only;
    const Icon = isTransfer ? ArrowRightLeft : isIncome ? ArrowDownLeft : ArrowUpRight;
    const title = isTransfer ? "Perpindahan Dana" : transaction.description;
    const accountLabel = transaction.account?.name || (isTransfer ? "—" : transaction.source === "manual_order" ? "Akun tidak tersedia" : transaction.is_read_only ? "Profit Tracker" : "Tidak dipilih");
    const iconTone = isExpense
        ? "bg-[#f8f4ec] text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3]"
        : "bg-[#eff4f8] text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8]";
    const amount = formatRp(transaction.amount);
    const amountCell = "col-start-2 row-start-2 max-w-[8rem] break-words text-right text-xs font-semibold tabular-nums lg:table-cell lg:max-w-none lg:whitespace-nowrap lg:px-4 lg:py-3 lg:text-sm";

    return (
        <tr role="row" className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-2 rounded-xl border border-[#dce0e9] p-3 text-sm dark:border-[#434b5f] lg:table-row lg:rounded-none lg:border-0 lg:p-0 lg:hover:bg-[#f3f4f8] lg:dark:hover:bg-[#2b3243]">
            <td role="cell" className="col-start-1 row-start-2 break-words text-xs text-slate-600 dark:text-slate-300 lg:whitespace-nowrap lg:px-4 lg:py-3">
                {formatDate(transaction.occurred_at, true)}
            </td>
            <td role="cell" className={`row-start-1 min-w-0 lg:px-4 lg:py-3 ${isEditable ? "col-start-1" : "col-span-2"}`}>
                <div className="flex items-start gap-2.5">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${iconTone}`}><Icon size={16} aria-hidden="true" /></span>
                    <div className="min-w-0">
                        <p className="break-words font-semibold text-slate-800 dark:text-slate-100">{title}</p>
                        <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">
                            {isTransfer ? amount : transaction.category || "Tanpa kategori"}
                            {!isTransfer && transaction.is_read_only && " · Otomatis"}
                        </p>
                    </div>
                </div>
            </td>
            <td role="cell" className="col-span-2 row-start-3 min-w-0 break-words text-xs text-slate-600 dark:text-slate-300 lg:px-4 lg:py-3">
                <span className="font-semibold lg:hidden">Akun: </span>{accountLabel}
            </td>
            <td role="cell" className={`${amountCell} text-[#304674] dark:text-[#dbeaf8] ${isIncome ? "" : "hidden"}`}>
                {isIncome && <span className="block text-[10px] font-medium lg:hidden">Pemasukan</span>}
                {isIncome ? amount : "—"}
            </td>
            <td role="cell" className={`${amountCell} text-[#604d37] dark:text-[#f2e6d3] ${isExpense ? "" : "hidden"}`}>
                {isExpense && <span className="block text-[10px] font-medium lg:hidden">Pengeluaran</span>}
                {isExpense ? amount : "—"}
            </td>
            <td role="cell" className={`col-start-2 row-start-1 lg:table-cell lg:px-4 lg:py-3 ${isEditable ? "" : "hidden"}`}>
                {isEditable && <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => onEdit(transaction)} aria-label={`Edit ${title}`} className="grid h-8 w-8 place-items-center rounded-lg bg-[#eff4f8] text-[#304674] transition hover:bg-[#e1eaf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-[#263649] dark:text-[#dbeaf8] dark:hover:bg-[#2c3f54]">
                        <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => onDelete(transaction)} aria-label={`Hapus ${title}`} className="grid h-8 w-8 place-items-center rounded-lg text-rose-700 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 dark:text-rose-300 dark:hover:bg-rose-500/10">
                        <Trash2 size={14} aria-hidden="true" />
                    </button>
                </div>}
            </td>
        </tr>
    );
}

function AccountRow({ account, onEdit, onEditBalance, onDelete }) {
    const [detailsOpen, setDetailsOpen] = useState(false);
    const icons = {
        bank: Landmark,
        ewallet: WalletCards,
        marketplace: Building2,
        cash: Banknote,
        investment: TrendingUp,
        property: Building2,
        other_asset: Coins,
    };
    const Icon = icons[account.subtype] || CircleDollarSign;
    const isIntegratedEscrow = account.source_type === "marketplace_escrow";
    const integratedStores = account.integration_details?.stores || [];
    const syncStatus = account.integration_details?.sync_status;
    const isSyncing = ["queued", "running"].includes(syncStatus);

    return (
        <div className="border-t border-slate-100 first:border-t-0 dark:border-slate-800">
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:px-5">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eff4f8] text-[#476796] dark:bg-[#263649] dark:text-[#b9d3e8]`}>
                    <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <p className="min-w-0 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{account.name}</p>
                        {isIntegratedEscrow && <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${syncStatus === "failed" ? "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" : isSyncing ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" : "bg-blue-50 text-[#304674] dark:bg-blue-400/10 dark:text-blue-300"}`}>
                            {isSyncing && <LoaderCircle className="h-2.5 w-2.5 animate-spin" />}
                            {syncStatus === "failed" ? "SINKRONISASI GAGAL" : isSyncing ? "MENYINKRONKAN" : "TERINTEGRASI"}
                        </span>}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{isIntegratedEscrow
                        ? (isSyncing && integratedStores.length === 0 ? "Menyiapkan snapshot escrow pertama..." : `${integratedStores.length} toko | Tidak termasuk saldo penjual`)
                        : (subtypeLabels[account.subtype] || account.subtype)}</p>
                </div>
                <div className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:col-start-3 sm:row-start-1">
                    <p className="min-w-0 break-words text-sm font-bold tabular-nums text-[#304674] dark:text-[#dbeaf8]">{formatRp(account.balance)}</p>
                    {onEditBalance && !account.source_type && (
                        <button type="button" onClick={() => onEditBalance(account)} aria-label={`Edit saldo ${account.name}`} className="min-h-8 rounded-md border border-[#d5e0eb] px-2 text-xs font-semibold text-[#304674] transition hover:bg-[#eff4f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:border-[#434b5f] dark:text-[#dbeaf8] dark:hover:bg-[#263649]">
                            Edit saldo
                        </button>
                    )}
                </div>
                <div className="col-start-3 row-span-2 row-start-1 flex gap-1 sm:col-start-4 sm:row-span-1">
                    {isIntegratedEscrow && integratedStores.length > 0 && <button type="button" onClick={() => setDetailsOpen((current) => !current)} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-[#304674] dark:hover:bg-slate-800" title="Rincian escrow">{detailsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</button>}
                    {!isIntegratedEscrow && <button type="button" onClick={() => onEdit(account)} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-[#304674] dark:hover:bg-slate-800" aria-label={`Edit akun ${account.name}`} title="Edit akun"><Pencil className="h-3.5 w-3.5" /></button>}
                    <button type="button" onClick={() => onDelete(account)} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10" title={isIntegratedEscrow ? "Hapus integrasi escrow" : "Hapus"}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
            </div>
            {isIntegratedEscrow && detailsOpen && <div className="border-t border-slate-100 bg-[#f3f4f8] px-4 py-2 dark:border-slate-700 dark:bg-[#2b3243] sm:px-5">
                {integratedStores.map((store) => <div key={store.store_id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                    <div className="min-w-0"><p className="truncate font-semibold text-slate-600 dark:text-slate-300">{store.store_name}</p><p className="text-[11px] text-slate-400">{store.platform} | {store.order_count} pesanan aktif</p></div>
                    <strong className="shrink-0 text-slate-700 dark:text-slate-200">{formatRp(store.amount)}</strong>
                </div>)}
            </div>}
        </div>
    );
}

function EmptyRows({ label }) {
    return <div className="px-4 py-7 text-center text-sm text-slate-400">{label}</div>;
}

export default function Cashflow({ view = "cashflow" }) {
    const isBalanceSheet = view === "balance-sheet";
    const [baseData, setData] = useState(null);
    const [profitTransactions, setProfitTransactions] = useState([]);
    const [profitLoading, setProfitLoading] = useState(false);
    const [profitLoadFailed, setProfitLoadFailed] = useState(false);
    const [profitProgress, setProfitProgress] = useState({ ready: 0, total: 0 });
    const [profitRefreshKey, setProfitRefreshKey] = useState(0);
    const forceProfitRefreshRef = useRef(false);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [period, setPeriod] = useState("7_days");
    const [startDate, setStartDate] = useState(dateDaysAgo(6));
    const [endDate, setEndDate] = useState(localDate());
    const [modal, setModal] = useState(null);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [integratingEscrow, setIntegratingEscrow] = useState(false);
    const [savingInventoryInclusion, setSavingInventoryInclusion] = useState(false);
    const latestDataRequest = useRef(0);
    const [accountForm, setAccountForm] = useState(emptyAccount);
    const editingBalance = modal === "account-balance";
    const [obligationForm, setObligationForm] = useState(emptyObligation);
    const [transactionForm, setTransactionForm] = useState(emptyTransaction);
    const [transferForm, setTransferForm] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const data = useMemo(
        () => mergeCashflowData(baseData, profitTransactions),
        [baseData, profitTransactions],
    );
    const transferAccounts = (data?.accounts || []).filter((account) => account.category === "cash" && !account.source_type);

    const loadData = useCallback(async (silent = false, refreshIntegrations = false, background = false) => {
        const requestId = ++latestDataRequest.current;
        if (!background) silent ? setRefreshing(true) : setLoading(true);
        try {
            const response = await axios.get("/api/cashflow", {
                params: {
                    start_date: startDate,
                    end_date: endDate,
                    ...(refreshIntegrations ? { refresh_integrations: 1 } : {}),
                },
            });
            if (requestId !== latestDataRequest.current) return;
            setData(response.data.data);
            if (refreshIntegrations && response.data.data?.accounts?.some((account) => account.integration_refresh_failed)) {
                toast.error("Saldo escrow belum dapat diperbarui. Snapshot terakhir tetap ditampilkan.");
            }
        } catch (error) {
            if (!background) toast.error(error.response?.data?.message || "Gagal memuat data keuangan");
        } finally {
            if (!background) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, [startDate, endDate]);

    useEffect(() => { loadData(); }, [loadData]);

    useEffect(() => {
        if (!isBalanceSheet) return undefined;

        const refreshSupplierPayables = () => loadData(true, false, true);
        window.addEventListener("payable-updated", refreshSupplierPayables);

        return () => window.removeEventListener("payable-updated", refreshSupplierPayables);
    }, [isBalanceSheet, loadData]);

    useEffect(() => {
        if (isBalanceSheet) {
            setProfitTransactions([]);
            setProfitProgress({ ready: 0, total: 0 });
            setProfitLoading(false);
            setProfitLoadFailed(false);
            return undefined;
        }

        let cancelled = false;
        let pollTimer = null;

        const loadProfit = async (forceRefresh = false) => {
            try {
                const response = await axios.get("/api/cashflow/profit", {
                    params: {
                        start_date: startDate,
                        end_date: endDate,
                        ...(forceRefresh ? { refresh: 1 } : {}),
                    },
                });
                if (cancelled) return;

                const payload = response.data.data || {};
                const pendingDates = payload.pending_dates || [];
                const failedDates = payload.failed_dates || [];
                setProfitTransactions(payload.transactions || []);
                setProfitProgress({
                    ready: Number(payload.ready_days || 0),
                    total: Number(payload.total_days || 0),
                });
                setProfitLoadFailed(failedDates.length > 0);

                if (pendingDates.length > 0) {
                    setProfitLoading(true);
                    pollTimer = window.setTimeout(() => loadProfit(false), 2500);
                } else {
                    setProfitLoading(false);
                }
            } catch (error) {
                if (!cancelled) {
                    setProfitLoadFailed(true);
                    setProfitLoading(false);
                }
            }
        };

        setProfitTransactions([]);
        setProfitProgress({ ready: 0, total: 0 });
        setProfitLoading(true);
        setProfitLoadFailed(false);
        const forceRefresh = forceProfitRefreshRef.current;
        forceProfitRefreshRef.current = false;
        loadProfit(forceRefresh);

        return () => {
            cancelled = true;
            if (pollTimer) window.clearTimeout(pollTimer);
        };
    }, [startDate, endDate, profitRefreshKey, isBalanceSheet]);

    const applyPeriod = (value) => {
        setPeriod(value);
        const today = localDate();
        setEndDate(today);
        if (value === "7_days") setStartDate(dateDaysAgo(6));
        if (value === "30_days") setStartDate(dateDaysAgo(29));
        if (value === "90_days") setStartDate(dateDaysAgo(89));
        if (value === "this_month") setStartDate(`${today.slice(0, 7)}-01`);
    };

    const cashAccounts = data?.accounts?.filter((account) => account.category === "cash") || [];
    const assetAccounts = data?.accounts?.filter((account) => account.category === "asset") || [];
    const escrowAccount = cashAccounts.find((account) => account.source_type === "marketplace_escrow");
    const escrowIsSyncing = ["queued", "running"].includes(escrowAccount?.integration_details?.sync_status);
    const manualDebt = data?.obligations?.filter((item) => item.kind === "debt" && item.status === "open") || [];
    const receivables = data?.obligations?.filter((item) => item.kind === "receivable" && item.status === "open") || [];

    useEffect(() => {
        if (!escrowIsSyncing) return undefined;

        const timer = window.setInterval(() => loadData(false, false, true), 3000);

        return () => window.clearInterval(timer);
    }, [escrowIsSyncing, loadData]);

    const chartOptions = useMemo(() => ({
        chart: { toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: false }, fontFamily: "Geist Variable, sans-serif", foreColor: "#78869a" },
        colors: ["#5f83a8", "#b28d60"],
        dataLabels: { enabled: false },
        stroke: { curve: "straight", width: 2.5 },
        fill: { type: "gradient", gradient: { opacityFrom: 0.28, opacityTo: 0.03, stops: [0, 90, 100] } },
        markers: { size: (data?.chart?.length ?? 0) <= 7 ? 3 : 0 },
        grid: { borderColor: "rgba(148,163,184,.24)", strokeDashArray: 4 },
        xaxis: {
            categories: data?.chart?.map((item) => cashflowChartDate.format(new Date(`${item.date}T00:00:00`))) || [],
            labels: { rotate: 0, trim: false, offsetY: 4 },
            axisBorder: { show: false }, axisTicks: { show: false },
        },
        yaxis: { labels: { formatter: (value) => "Rp" + cashflowChartAmount.format(value) } },
        tooltip: { shared: true, intersect: false, y: { formatter: formatRp } },
        legend: { position: "top", horizontalAlign: "left", fontSize: "11px", itemMargin: { horizontal: 9, vertical: 4 } },
    }), [data?.chart]);

    const chartSeries = useMemo(() => [
        { name: "Pemasukan", data: data?.chart?.map((item) => Number(item.income)) || [] },
        { name: "Pengeluaran", data: data?.chart?.map((item) => Number(item.expense)) || [] },
    ], [data?.chart]);

    const openAccount = (account = null, category = "cash") => {
        setEditing(account);
        setAccountForm(account ? {
            name: account.name,
            category: account.category,
            subtype: account.subtype,
            balance: formatBalanceInput(account.balance),
            notes: account.notes || "",
        } : { ...emptyAccount, category, subtype: category === "cash" ? "bank" : "investment" });
        setModal("account");
    };

    const openAccountBalance = (account) => {
        setEditing(account);
        setAccountForm({ ...emptyAccount, balance: formatBalanceInput(account.balance) });
        setModal("account-balance");
    };

    const openObligation = (item = null, kind = "debt") => {
        setEditing(item);
        setObligationForm(item ? {
            kind: item.kind,
            title: item.title,
            counterparty: item.counterparty || "",
            amount: item.amount,
            due_date: item.due_date ? String(item.due_date).slice(0, 10) : "",
            status: item.status,
            notes: item.notes || "",
        } : { ...emptyObligation, kind });
        setModal("obligation");
    };

    const openTransaction = (transaction = null) => {
        setEditing(transaction);
        setTransactionForm(transaction ? {
            direction: transaction.direction,
            financial_account_id: transaction.financial_account_id || "",
            category: transaction.category || "",
            description: transaction.description,
            amount: transaction.amount,
            occurred_at: transaction.occurred_at ? localDateTime(new Date(transaction.occurred_at)) : localDateTime(),
            notes: transaction.notes || "",
        } : { ...emptyTransaction, occurred_at: localDateTime() });
        setModal("transaction");
    };

    const closeModal = () => {
        if (saving) return;
        resetModal();
    };

    const resetModal = () => {
        setModal(null);
        setEditing(null);
    };

    const saveAccount = async (event) => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        try {
            if (editingBalance) {
                await axios.patch(`/api/cashflow/accounts/${editing.id}`, { balance: accountForm.balance });
                toast.success("Saldo berhasil diperbarui");
            } else if (editing) {
                await axios.put(`/api/cashflow/accounts/${editing.id}`, accountForm);
                toast.success("Akun berhasil diperbarui");
            } else {
                await axios.post("/api/cashflow/accounts", accountForm);
                toast.success("Akun berhasil ditambahkan");
            }
            resetModal();
            await loadData(true);
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan akun");
        } finally { setSaving(false); }
    };

    const saveObligation = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            editing
                ? await axios.put(`/api/cashflow/obligations/${editing.id}`, obligationForm)
                : await axios.post("/api/cashflow/obligations", obligationForm);
            toast.success(editing ? "Data berhasil diperbarui" : "Data berhasil ditambahkan");
            resetModal();
            await loadData(true);
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan data");
        } finally { setSaving(false); }
    };

    const saveTransaction = async (event) => {
        event.preventDefault();
        setSaving(true);
        const payload = { ...transactionForm, financial_account_id: transactionForm.financial_account_id || null };
        try {
            editing
                ? await axios.put(`/api/cashflow/transactions/${editing.id}`, payload)
                : await axios.post("/api/cashflow/transactions", payload);
            toast.success(editing ? "Transaksi berhasil diperbarui" : "Transaksi berhasil dicatat");
            resetModal();
            await loadData(true);
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan transaksi");
        } finally { setSaving(false); }
    };

    const openTransfer = () => {
        setTransferForm({ source_account_id: "", destination_account_id: "", amount: "", fee: "0", occurred_at: localDateTime(), request_key: crypto.randomUUID() });
        setModal("transfer");
    };

    const saveTransfer = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            await axios.post("/api/cashflow/transfers", transferForm);
            toast.success("Dana berhasil dipindahkan");
            resetModal();
            await loadData(true);
        } catch (error) {
            toast.error(Object.values(error.response?.data?.errors || {}).flat()[0] || error.response?.data?.message || "Gagal memindahkan dana");
        } finally { setSaving(false); }
    };

    const removeTarget = async () => {
        if (!deleteTarget) return;
        setSaving(true);
        try {
            await axios.delete(`/api/cashflow/${deleteTarget.type}/${deleteTarget.item.id}`);
            toast.success("Data berhasil dihapus");
            setDeleteTarget(null);
            await loadData(true);
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menghapus data");
        } finally { setSaving(false); }
    };

    const integrateMarketplaceEscrow = async () => {
        setIntegratingEscrow(true);
        try {
            await axios.post("/api/cashflow/integrations/marketplace-escrow");
            toast.success("Integrasi dibuat. Sinkronisasi escrow berjalan di latar belakang.");
            await loadData(true);
        } catch (error) {
            toast.error(error.response?.data?.errors?.integration?.[0] || error.response?.data?.message || "Gagal mengintegrasikan escrow marketplace");
        } finally {
            setIntegratingEscrow(false);
        }
    };

    const updateInventoryInclusion = async () => {
        setSavingInventoryInclusion(true);
        try {
            await axios.put("/api/cashflow/inventory-inclusion", {
                included: !data.summary.inventory_included,
            });
            await loadData(true);
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan pengaturan persediaan");
        } finally {
            setSavingInventoryInclusion(false);
        }
    };

    if (loading && !data) {
        return (
            <AppLayout>
                <div className="flex min-h-[70vh] items-center justify-center bg-slate-50 dark:bg-slate-950">
                    <div className="flex items-center gap-3 text-sm font-medium text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin" /> Memuat keuangan...</div>
                </div>
            </AppLayout>
        );
    }

    return (
        <AppLayout>
            <div className="min-w-0">
                <div className="mx-auto max-w-[1600px] space-y-6">
                    <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h1 className="text-xl font-bold text-[#304674] dark:text-[#c6d6ed] sm:text-2xl">{isBalanceSheet ? "Balance Sheet" : "Cashflow"}</h1>
                            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                                {isBalanceSheet
                                    ? "Pantau posisi kas, aset, utang, piutang, dan kekayaan bersih."
                                    : "Pantau pemasukan, pengeluaran, dan arus kas bersih usaha."}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => { loadData(true, isBalanceSheet); if (!isBalanceSheet) { forceProfitRefreshRef.current = true; setProfitRefreshKey((current) => current + 1); } }} disabled={refreshing} className="flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> Perbarui
                            </button>
                            {isBalanceSheet && <button type="button" onClick={() => openAccount()} className="flex h-10 items-center gap-2 rounded-md border border-[#304674] bg-white px-3 text-sm font-semibold text-[#304674] transition hover:bg-[#304674]/5 dark:bg-slate-900 dark:text-blue-300">
                                <Plus className="h-4 w-4" /> Akun atau aset
                            </button>}
                            {isBalanceSheet && <button type="button" onClick={openTransfer} disabled={transferAccounts.length < 2} title={transferAccounts.length < 2 ? "Tambahkan minimal dua akun kas manual" : "Transfer antar akun"} className="flex h-10 items-center gap-2 rounded-md bg-[#304674] px-4 text-sm font-semibold text-white transition hover:bg-[#26395f] disabled:cursor-not-allowed disabled:opacity-50">
                                <ArrowRightLeft className="h-4 w-4" /> Transfer Dana
                            </button>}
                            {!isBalanceSheet && <button type="button" onClick={() => openTransaction()} className="flex min-h-10 items-center gap-2 rounded-xl bg-[#304674] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#25395f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:bg-[#334b79] dark:hover:bg-[#2c3f66]">
                                <Plus className="h-4 w-4" /> Catat transaksi
                            </button>}
                        </div>
                    </header>

                    {isBalanceSheet && <>
                    <section aria-labelledby="balance-summary-title" className="space-y-3 sm:space-y-4">
                        <div className={financePanel}>
                            <div className={financePanelHeader}>
                                <div>
                                    <h2 id="balance-summary-title" className={financePanelTitle}>Ringkasan Keuangan</h2>
                                    <p className={financePanelSubtitle}>Posisi saldo dan kewajiban terkini</p>
                                </div>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-3.5 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
                            <DashboardMetricCard label="Posisi kas" value={formatBalance(data?.summary?.cash_position)} detail={data ? cashAccounts.length.toLocaleString("id-ID") + " akun aktif" : null} icon={WalletCards} tone="blue" compact />
                            <DashboardMetricCard label="Aset" value={formatBalance(data?.summary?.assets)} detail={data ? assetAccounts.length.toLocaleString("id-ID") + " portofolio" : null} icon={TrendingUp} tone="slate" compact />
                            <DashboardMetricCard label="Total utang" value={formatBalance(data?.summary?.total_debt)} detail={data?.summary?.receivables != null ? "Piutang " + formatRp(data.summary.receivables) : null} icon={ReceiptText} tone="sand" compact />
                            <DashboardMetricCard label={<NetWorthLabel />} value={formatBalance(data?.summary?.net_worth)} icon={Scale} tone="navy" compact />
                        </div>
                    </section>

                    <section className="grid gap-3 sm:gap-4 xl:grid-cols-2">
                        <div className={`${financePanel} flex flex-col`}>
                            <div className={financePanelHeader}>
                                <div>
                                    <h2 className={financePanelTitle}>Posisi Kas</h2>
                                    <p className={financePanelSubtitle}>Bank, kas, e-wallet, dan marketplace</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {!escrowAccount && <button type="button" onClick={integrateMarketplaceEscrow} disabled={integratingEscrow} className={balanceQuietButton}>
                                        {integratingEscrow ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Cable className="h-3.5 w-3.5" />} Integrasikan escrow marketplace
                                    </button>}
                                    <button type="button" onClick={() => openAccount(null, "cash")} className={balanceQuietButton}><Plus className="h-3.5 w-3.5" /> Tambah</button>
                                </div>
                            </div>
                            {cashAccounts.length ? cashAccounts.map((account) => <AccountRow key={account.id} account={account} onEdit={openAccount} onEditBalance={openAccountBalance} onDelete={(item) => setDeleteTarget({ type: "accounts", item })} />) : <EmptyRows label="Belum ada akun kas yang dicatat." />}
                            <div className={balanceTotal}><span className="font-medium">Total posisi kas</span><strong className="break-all tabular-nums">{formatBalance(data?.summary?.cash_position)}</strong></div>
                        </div>

                        <div className={`${financePanel} flex flex-col`}>
                            <div className={financePanelHeader}>
                                <div>
                                    <h2 className={financePanelTitle}>Aset</h2>
                                    <p className={financePanelSubtitle}>Investasi, properti, dan aset usaha</p>
                                </div>
                                <button type="button" onClick={() => openAccount(null, "asset")} className={balanceQuietButton}><Plus className="h-3.5 w-3.5" /> Tambah</button>
                            </div>
                            {assetAccounts.map((account) => <AccountRow key={account.id} account={account} onEdit={openAccount} onDelete={(item) => setDeleteTarget({ type: "accounts", item })} />)}
                            {data?.summary?.inventory_value != null ? (
                                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-100 px-4 py-3 dark:border-slate-700 sm:px-5">
                                    <div className="min-w-0">
                                        <a href="/stock-management" className="rounded-sm text-sm font-semibold text-[#304674] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] dark:text-[#dbeaf8]">Persediaan milik sendiri</a>
                                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
                                            {data.summary.inventory_included ? "Masuk total aset" : "Di luar total aset"}
                                        </p>
                                    </div>
                                    <div className="flex min-w-0 items-center gap-3">
                                        <span className="break-all text-sm font-semibold tabular-nums text-[#304674] dark:text-[#dbeaf8]">{formatRp(data.summary.inventory_value)}</span>
                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={data.summary.inventory_included}
                                            aria-label="Masukkan persediaan ke total aset"
                                            disabled={savingInventoryInclusion}
                                            onClick={updateInventoryInclusion}
                                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b92b2] focus-visible:ring-offset-2 disabled:opacity-60 dark:focus-visible:ring-offset-slate-800 ${data.summary.inventory_included ? "bg-[#304674] dark:bg-[#476796]" : "bg-slate-400 dark:bg-slate-600"}`}
                                        >
                                            <span aria-hidden="true" className={`h-4 w-4 rounded-full bg-white transition-transform ${data.summary.inventory_included ? "translate-x-5" : ""}`} />
                                        </button>
                                    </div>
                                </div>
                            ) : !assetAccounts.length && <EmptyRows label="Belum ada aset atau investasi yang dicatat." />}
                            <div className={balanceTotal}><span className="font-medium">Total aset</span><strong className="break-all tabular-nums">{formatBalance(data?.summary?.assets)}</strong></div>
                        </div>
                    </section>

                    <section className={financePanel}>
                        <div className={financePanelHeader}>
                            <div>
                                <h2 className={financePanelTitle}>Utang dan Piutang</h2>
                                <p className={financePanelSubtitle}>Tagihan supplier terhubung otomatis dari Supplier Transactions</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={() => openObligation(null, "receivable")} className={balanceQuietButton}>Tambah piutang</button>
                                <button type="button" onClick={() => openObligation(null, "debt")} className={balanceQuietButton}>Tambah utang</button>
                            </div>
                        </div>
                        <div className="grid divide-y divide-slate-200/80 border-t border-slate-200/80 dark:divide-slate-700 dark:border-slate-700 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                            <div>
                                <div className="flex items-center justify-between bg-[#f8f4ec] px-4 py-3 text-[#604d37] dark:bg-[#39332b] dark:text-[#f2e6d3] sm:px-5">
                                    <span className="text-xs font-bold">Utang</span>
                                    <strong className="text-sm tabular-nums">{formatBalance(data?.summary?.total_debt)}</strong>
                                </div>
                                {data?.supplier_payables?.map((item) => (
                                    <div key={`supplier-${item.supplier_id}`} className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-slate-700 dark:text-slate-200">{item.supplier_name}</p>
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">Utang berjalan</span>
                                                <span className="text-xs text-slate-400">Dari Supplier Transactions</span>
                                            </div>
                                        </div>
                                        <strong className="shrink-0 text-slate-800 dark:text-white">{formatRp(item.amount)}</strong>
                                    </div>
                                ))}
                                {manualDebt.map((item) => (
                                    <div key={`debt-${item.id}`} className="flex items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
                                        <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-700 dark:text-slate-200">{item.title}</p><p className="text-xs text-slate-400">{item.counterparty || "Utang manual"}{item.due_date ? ` · Jatuh tempo ${formatDate(item.due_date)}` : ""}</p></div>
                                        <strong className="shrink-0 text-slate-800 dark:text-white">{formatRp(item.amount)}</strong>
                                        <button type="button" onClick={() => openObligation(item)} className="text-slate-400 hover:text-[#304674]" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                                        <button type="button" onClick={() => setDeleteTarget({ type: "obligations", item })} className="text-slate-400 hover:text-rose-600" title="Hapus"><Trash2 className="h-3.5 w-3.5" /></button>
                                    </div>
                                ))}
                                {!data?.supplier_payables?.length && !manualDebt.length && <EmptyRows label="Tidak ada utang yang belum diselesaikan." />}
                            </div>
                            <div>
                                <div className="flex items-center justify-between bg-[#eff4f8] px-4 py-3 text-[#304674] dark:bg-[#263649] dark:text-[#dbeaf8] sm:px-5">
                                    <span className="text-xs font-bold">Piutang</span>
                                    <strong className="text-sm tabular-nums">{formatBalance(data?.summary?.receivables)}</strong>
                                </div>
                                {receivables.map((item) => (
                                    <div key={`receivable-${item.id}`} className="flex items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
                                        <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-700 dark:text-slate-200">{item.title}</p><p className="text-xs text-slate-400">{item.counterparty || "Piutang manual"}{item.due_date ? ` · Jatuh tempo ${formatDate(item.due_date)}` : ""}</p></div>
                                        <strong className="shrink-0 text-slate-800 dark:text-white">{formatRp(item.amount)}</strong>
                                        <button type="button" onClick={() => openObligation(item)} className="text-slate-400 hover:text-[#304674]" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                                        <button type="button" onClick={() => setDeleteTarget({ type: "obligations", item })} className="text-slate-400 hover:text-rose-600" title="Hapus"><Trash2 className="h-3.5 w-3.5" /></button>
                                    </div>
                                ))}
                                {!receivables.length && <EmptyRows label="Belum ada piutang yang dicatat." />}
                            </div>
                        </div>
                    </section>
                    </>}

                    {!isBalanceSheet && (
                        <>
                            <section aria-labelledby="cashflow-summary-title" className="space-y-3 sm:space-y-4">
                                <div className={`${financePanel} ${financePanelHeader}`}>
                                    <div>
                                        <h2 id="cashflow-summary-title" className={financePanelTitle}>Arus Kas</h2>
                                        <p className={financePanelSubtitle}>{formatDate(`${startDate}T00:00:00`)} – {formatDate(`${endDate}T00:00:00`)}</p>
                                    </div>
                                    <div className="flex w-full min-w-0 flex-wrap items-end gap-2 sm:w-auto">
                                        <FinesheetSelect
                                            ariaLabel="Periode arus kas"
                                            value={period}
                                            onChange={applyPeriod}
                                            options={cashflowPeriodOptions}
                                            className="w-full sm:w-36"
                                            icon={CalendarDays}
                                            showOptionIcons={false}
                                            compact
                                        />
                                        {period === "custom" && (
                                            <div className="grid w-full grid-cols-1 gap-2 min-[400px]:grid-cols-2 sm:w-auto">
                                                <Field label="Tanggal mulai"><input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={`${inputClass} min-w-0 sm:w-36`} /></Field>
                                                <Field label="Tanggal akhir"><input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className={`${inputClass} min-w-0 sm:w-36`} /></Field>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                {(profitLoading || profitLoadFailed) && (
                                    <p role="status" className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${profitLoadFailed ? "border-[#e8dfcf] bg-[#f8f4ec] text-[#604d37] dark:border-[#534837] dark:bg-[#39332b] dark:text-[#f2e6d3]" : "border-[#d5e0eb] bg-[#eff4f8] text-[#304674] dark:border-[#344b63] dark:bg-[#263649] dark:text-[#dbeaf8]"}`}>
                                        {profitLoading && <LoaderCircle size={14} className="shrink-0 animate-spin" aria-hidden="true" />}
                                        {profitLoading ? `Menyiapkan profit ${profitProgress.ready}/${profitProgress.total || "..."} hari` : "Sebagian profit belum dapat dimuat. Data utama tetap tersedia."}
                                    </p>
                                )}
                                <div className="grid gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-4">
                                    <DashboardMetricCard label="Pemasukan" value={formatBalance(data?.cashflow_totals?.income)} icon={ArrowDownLeft} tone="blue" compact />
                                    <DashboardMetricCard label="Pengeluaran" value={formatBalance(data?.cashflow_totals?.expense)} icon={ArrowUpRight} tone="sand" compact />
                                    <div className="min-w-0 min-[360px]:col-span-2 sm:col-span-1 [&>article]:h-full">
                                        <DashboardMetricCard label="Arus kas bersih" value={formatBalance(data?.cashflow_totals?.net)} icon={WalletCards} tone="navy" compact />
                                    </div>
                                </div>
                            </section>

                            <section className={financePanel} aria-labelledby="cashflow-chart-title">
                                <h2 id="cashflow-chart-title" className={`${financePanelTitle} px-4 pt-4 sm:px-5`}>Tren arus kas</h2>
                                {data?.chart?.length > 0 ? (
                                    <DashboardChart type="area" options={chartOptions} series={chartSeries} />
                                ) : (
                                    <p className="px-4 py-6 text-sm text-slate-500 dark:text-slate-400 sm:px-5">Belum ada data arus kas pada periode ini.</p>
                                )}
                            </section>

                            <section className={financePanel} aria-labelledby="cashflow-transactions-title">
                                <div className={financePanelHeader}>
                                    <div>
                                        <h2 id="cashflow-transactions-title" className={financePanelTitle}>Daftar transaksi</h2>
                                        <p className={financePanelSubtitle}>Profit harian dan iklan marketplace terisi otomatis dari Profit Tracker.</p>
                                    </div>
                                </div>
                                {data?.transactions?.length > 0 ? (
                                    <div className="min-w-0 overflow-x-auto lg:border-t lg:border-slate-200/80 dark:lg:border-slate-700">
                                        <table role="table" aria-label="Transaksi arus kas" className="block w-full text-left lg:table lg:min-w-[700px]">
                                            <thead role="rowgroup" className="sr-only bg-[#f3f4f8] text-xs font-semibold text-[#38465f] dark:bg-[#2b3243] dark:text-[#e0e5f0] lg:not-sr-only lg:table-header-group">
                                                <tr role="row">
                                                    <th role="columnheader" scope="col" className="px-4 py-3">Tanggal</th>
                                                    <th role="columnheader" scope="col" className="px-4 py-3">Transaksi</th>
                                                    <th role="columnheader" scope="col" className="px-4 py-3">Akun</th>
                                                    <th role="columnheader" scope="col" className="px-4 py-3 text-right">Pemasukan</th>
                                                    <th role="columnheader" scope="col" className="px-4 py-3 text-right">Pengeluaran</th>
                                                    <th role="columnheader" scope="col" className="px-4 py-3 text-right">Aksi</th>
                                                </tr>
                                            </thead>
                                            <tbody role="rowgroup" className="grid gap-2.5 px-3 pb-3 lg:table-row-group lg:divide-y lg:divide-slate-100 lg:p-0 dark:lg:divide-slate-700">
                                                {data.transactions.map((transaction) => (
                                                    <CashflowTransactionRow
                                                        key={`${transaction.source}-${transaction.id}`}
                                                        transaction={transaction}
                                                        onEdit={openTransaction}
                                                        onDelete={(item) => setDeleteTarget({ type: "transactions", item })}
                                                    />
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <p className="px-4 pb-5 text-sm text-slate-500 dark:text-slate-400 sm:px-5">Belum ada transaksi pada periode ini.</p>
                                )}
                            </section>
                        </>
                    )}
                </div>
            </div>

            {modal === "transfer" && <Modal title="Transfer Dana" subtitle="Perpindahan antar akun dicatat terpisah dari pemasukan dan pengeluaran." icon={ArrowRightLeft} onClose={closeModal} footer={<><button type="button" onClick={closeModal} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Batal</button><button type="submit" form="transfer-form" disabled={saving} className="flex h-10 min-w-28 items-center justify-center rounded-md bg-[#304674] px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Transfer Dana"}</button></>}>
                <form id="transfer-form" onSubmit={saveTransfer} className="grid gap-4 sm:grid-cols-2">
                    <Field label="Akun sumber"><SelectField value={transferForm.source_account_id} onChange={(event) => setTransferForm((current) => ({ ...current, source_account_id: event.target.value, destination_account_id: current.destination_account_id === event.target.value ? "" : current.destination_account_id }))}><option value="">Pilih akun sumber</option>{transferAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</SelectField></Field>
                    <Field label="Akun tujuan"><SelectField value={transferForm.destination_account_id} onChange={(event) => setTransferForm((current) => ({ ...current, destination_account_id: event.target.value }))}><option value="">Pilih akun tujuan</option>{transferAccounts.filter((account) => String(account.id) !== String(transferForm.source_account_id)).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</SelectField></Field>
                    <Field label="Nominal transfer"><input required type="number" min="0.01" max="999999999999" step="0.01" value={transferForm.amount} onChange={(event) => setTransferForm((current) => ({ ...current, amount: event.target.value }))} className={inputClass} placeholder="0" /></Field>
                    <Field label="Biaya transfer (opsional)"><input required type="number" min="0" max="999999999999" step="0.01" value={transferForm.fee} onChange={(event) => setTransferForm((current) => ({ ...current, fee: event.target.value }))} className={inputClass} /></Field>
                    <div className="sm:col-span-2"><Field label="Tanggal dan waktu"><input required type="datetime-local" max={localDateTime()} value={transferForm.occurred_at} onChange={(event) => setTransferForm((current) => ({ ...current, occurred_at: event.target.value }))} className={inputClass} /></Field></div>
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800 sm:col-span-2">
                        <p className="text-slate-500">Saldo sumber: <strong className="text-slate-800 dark:text-slate-100">{formatRp(transferAccounts.find((account) => String(account.id) === String(transferForm.source_account_id))?.balance)}</strong></p>
                        <p className="mt-1 text-slate-500">Total didebit: <strong className="text-slate-800 dark:text-slate-100">{formatRp(Number(transferForm.amount || 0) + Number(transferForm.fee || 0))}</strong></p>
                        <p className="mt-1 text-slate-500">Diterima tujuan: <strong className="text-slate-800 dark:text-slate-100">{formatRp(transferForm.amount)}</strong></p>
                        <p className="mt-2 text-xs text-slate-500">Hanya biaya transfer masuk pengeluaran. Escrow otomatis tidak dapat dipindahkan. Riwayat tersedia di Cashflow.</p>
                    </div>
                </form>
            </Modal>}

            {(modal === "account" || editingBalance) && <Modal title={editingBalance ? "Edit saldo" : editing ? "Edit akun atau aset" : "Tambah akun atau aset"} subtitle={editingBalance ? editing.name : "Saldo dapat diperbarui kembali kapan saja."} icon={Landmark} onClose={closeModal} footer={<><button type="button" onClick={closeModal} disabled={saving} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Batal</button><button type="submit" form="account-form" disabled={saving} className="flex h-10 min-w-28 items-center justify-center rounded-md bg-[#304674] px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Simpan"}</button></>}>
                <form id="account-form" onSubmit={saveAccount} className="grid gap-4 sm:grid-cols-2">
                    {!editingBalance && <>
                        <Field label="Kelompok"><SelectField value={accountForm.category} onChange={(event) => { const category = event.target.value; setAccountForm((current) => ({ ...current, category, subtype: category === "cash" ? "bank" : "investment" })); }}><option value="cash">Posisi kas</option><option value="asset">Aset</option></SelectField></Field>
                        <Field label="Jenis"><SelectField value={accountForm.subtype} onChange={(event) => setAccountForm((current) => ({ ...current, subtype: event.target.value }))}>{accountTypes[accountForm.category].map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</SelectField></Field>
                        <Field label="Nama akun atau portofolio"><input required value={accountForm.name} onChange={(event) => setAccountForm((current) => ({ ...current, name: event.target.value }))} className={inputClass} placeholder="Contoh: BCA Operasional" /></Field>
                    </>}
                    <div className={editingBalance ? "sm:col-span-2" : undefined}>
                        <Field label={editingBalance ? "Saldo baru" : "Nilai saat ini"}>
                            <div className="relative">
                                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-[#476796] dark:text-[#b9d3e8]">Rp</span>
                                <input
                                    required min="0" step="0.01" type="number" inputMode="decimal" autoFocus={editingBalance}
                                    readOnly={saving} value={accountForm.balance}
                                    onChange={(event) => setAccountForm((current) => ({ ...current, balance: event.target.value }))}
                                    className="h-12 w-full rounded-lg border !border-[#c5d5e6] !bg-[#eff4f8] pl-10 pr-3 text-base font-semibold tabular-nums !text-[#304674] outline-none [appearance:textfield] focus:!border-[#304674] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:!border-[#435872] dark:!bg-[#263649] dark:!text-[#dbeaf8] dark:focus:!border-[#6b92b2]"
                                    placeholder="0"
                                />
                            </div>
                        </Field>
                    </div>
                    {!editingBalance && <div className="sm:col-span-2"><Field label="Catatan"><textarea value={accountForm.notes} onChange={(event) => setAccountForm((current) => ({ ...current, notes: event.target.value }))} className={textAreaClass} placeholder="Opsional" /></Field></div>}
                </form>
            </Modal>}

            {modal === "obligation" && <Modal title={editing ? "Edit utang atau piutang" : "Tambah utang atau piutang"} subtitle="Tagihan supplier otomatis tidak perlu dicatat ulang." icon={ReceiptText} onClose={closeModal} footer={<><button type="button" onClick={closeModal} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Batal</button><button type="submit" form="obligation-form" disabled={saving} className="flex h-10 min-w-28 items-center justify-center rounded-md bg-[#304674] px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Simpan"}</button></>}>
                <form id="obligation-form" onSubmit={saveObligation} className="grid gap-4 sm:grid-cols-2">
                    <Field label="Jenis"><SelectField value={obligationForm.kind} onChange={(event) => setObligationForm((current) => ({ ...current, kind: event.target.value }))}><option value="debt">Utang</option><option value="receivable">Piutang</option></SelectField></Field>
                    <Field label="Status"><SelectField value={obligationForm.status} onChange={(event) => setObligationForm((current) => ({ ...current, status: event.target.value }))}><option value="open">Belum selesai</option><option value="settled">Selesai</option></SelectField></Field>
                    <Field label="Nama"><input required value={obligationForm.title} onChange={(event) => setObligationForm((current) => ({ ...current, title: event.target.value }))} className={inputClass} placeholder="Contoh: Pinjaman modal" /></Field>
                    <Field label="Pihak terkait"><input value={obligationForm.counterparty} onChange={(event) => setObligationForm((current) => ({ ...current, counterparty: event.target.value }))} className={inputClass} placeholder="Opsional" /></Field>
                    <Field label="Nilai"><input required min="1" step="1" type="number" value={obligationForm.amount} onChange={(event) => setObligationForm((current) => ({ ...current, amount: event.target.value }))} className={inputClass} placeholder="0" /></Field>
                    <Field label="Jatuh tempo"><input type="date" value={obligationForm.due_date} onChange={(event) => setObligationForm((current) => ({ ...current, due_date: event.target.value }))} className={inputClass} /></Field>
                    <div className="sm:col-span-2"><Field label="Catatan"><textarea value={obligationForm.notes} onChange={(event) => setObligationForm((current) => ({ ...current, notes: event.target.value }))} className={textAreaClass} placeholder="Opsional" /></Field></div>
                </form>
            </Modal>}

            {modal === "transaction" && <Modal title={editing ? "Edit transaksi" : "Catat transaksi"} subtitle="Saldo akun yang dipilih akan disesuaikan otomatis." icon={CreditCard} onClose={closeModal} footer={<><button type="button" onClick={closeModal} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Batal</button><button type="submit" form="transaction-form" disabled={saving} className="flex h-10 min-w-28 items-center justify-center rounded-md bg-[#304674] px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Simpan"}</button></>}>
                <form id="transaction-form" onSubmit={saveTransaction} className="grid gap-4 sm:grid-cols-2">
                    <Field label="Jenis"><SelectField value={transactionForm.direction} onChange={(event) => setTransactionForm((current) => ({ ...current, direction: event.target.value }))}><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option></SelectField></Field>
                    <Field label="Akun tujuan atau sumber"><SelectField value={transactionForm.financial_account_id} onChange={(event) => setTransactionForm((current) => ({ ...current, financial_account_id: event.target.value }))}><option value="">Tanpa akun</option>{data?.accounts?.filter((account) => !account.source_type).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</SelectField></Field>
                    <Field label="Deskripsi"><input required value={transactionForm.description} onChange={(event) => setTransactionForm((current) => ({ ...current, description: event.target.value }))} className={inputClass} placeholder="Contoh: Pembelian kemasan" /></Field>
                    <Field label="Kategori"><input value={transactionForm.category} onChange={(event) => setTransactionForm((current) => ({ ...current, category: event.target.value }))} className={inputClass} placeholder="Operasional" /></Field>
                    <Field label="Nilai"><input required min="1" step="1" type="number" value={transactionForm.amount} onChange={(event) => setTransactionForm((current) => ({ ...current, amount: event.target.value }))} className={inputClass} placeholder="0" /></Field>
                    <Field label="Tanggal dan waktu"><input required type="datetime-local" value={transactionForm.occurred_at} onChange={(event) => setTransactionForm((current) => ({ ...current, occurred_at: event.target.value }))} className={inputClass} /></Field>
                    <div className="sm:col-span-2"><Field label="Catatan"><textarea value={transactionForm.notes} onChange={(event) => setTransactionForm((current) => ({ ...current, notes: event.target.value }))} className={textAreaClass} placeholder="Opsional" /></Field></div>
                </form>
            </Modal>}

            {deleteTarget && <Modal title="Hapus data?" subtitle="Tindakan ini tidak dapat dibatalkan." icon={Trash2} onClose={() => !saving && setDeleteTarget(null)} footer={<><button type="button" onClick={() => setDeleteTarget(null)} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Batal</button><button type="button" onClick={removeTarget} disabled={saving} className="flex h-10 min-w-28 items-center justify-center rounded-md bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : "Hapus"}</button></>}>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">Data <strong className="text-slate-900 dark:text-white">{deleteTarget.item.name || deleteTarget.item.title || deleteTarget.item.description}</strong> akan dihapus. Saldo akun akan dikembalikan bila yang dihapus adalah transaksi.</p>
            </Modal>}
        </AppLayout>
    );
}
