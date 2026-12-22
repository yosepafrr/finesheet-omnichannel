import ModalOverlay from "@/components/ui/ModalOverlay";
import axios from "axios";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Boxes, CalendarDays, ChartNoAxesCombined, Factory, Tag, Truck, Wallet, Warehouse } from "lucide-react";
import DashboardChart from "./ui/DashboardChart";
import DashboardMetricCard from "./ui/DashboardMetricCard";
import FinesheetSelect from "./ui/FinesheetSelect";
import { useLanguage } from "@/localization/LanguageContext";

export const profileKinds = {
    production: "Produksi Sendiri",
    owned: "Stok Milik Sendiri",
    dropship: "Dropship",
};
const profileIcons = {
    production: Factory,
    owned: Warehouse,
    dropship: Truck,
};

const formatNumber = (value) => Number(value).toLocaleString("id-ID");
const panel =
    "rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800";
const control =
    "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200";
const primary =
    "rounded-md bg-[#304674] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const chartPanel = "min-w-0 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-800";

export function ProfileFilter({ profiles, value, onChange, all = true, allLabel, includeUnassigned = true }) {
    const { text: { stock: copy, common } } = useLanguage();
    return (
        <FinesheetSelect
            value={value}
            onChange={onChange}
            options={[
                ...(all
                    ? [
                          {
                              value: "",
                              label: allLabel ?? copy.allProfiles,
                              icon: Boxes,
                          },
                      ]
                    : []),
                ...(includeUnassigned ? [{
                    value: "0",
                    label: copy.unclassified,
                    icon: Tag,
                }] : []),
                ...profiles.map((profile) => ({
                    value: String(profile.id),
                    label: profile.name,
                    icon: profileIcons[profile.kind],
                })),
            ]}
            ariaLabel={all ? copy.profileFilter : copy.profileTarget}
            placeholder={common.choose}
            icon={Boxes}
            className="w-full min-w-0 sm:w-56"
            compact
        />
    );
}

export function ProfileSettings({
    profiles,
    unclassified,
    canManage,
    canCreate,
    onSaved,
    onBrowse,
}) {
    const [editing, setEditing] = useState(null);
    const [name, setName] = useState("");
    const [kind, setKind] = useState("production");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    async function save(event) {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            if (editing)
                await axios.put(
                    `/api/master-products/stock-profiles/${editing.id}`,
                    { name },
                );
            else
                await axios.post("/api/master-products/stock-profiles", {
                    name,
                    kind,
                });
            setEditing(null);
            setName("");
            onSaved();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message ||
                    "Profil stok gagal disimpan.",
            );
        } finally {
            setSaving(false);
        }
    }

    return (
        <section
            className={`${panel} divide-y divide-slate-100 dark:divide-slate-700`}
        >
            {canManage && (canCreate || editing) && (
                <form className="space-y-3 p-4" onSubmit={save}>
                    <h2 className="text-sm font-bold">
                        {editing
                            ? `Ganti nama ${editing.name}`
                            : "Tambah profil stok"}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            className={control}
                            aria-label="Nama profil"
                            placeholder="Contoh Sportswear"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            maxLength={100}
                            required
                        />
                        {!editing && (
                            <FinesheetSelect
                                value={kind}
                                onChange={setKind}
                                options={Object.entries(profileKinds).map(
                                    ([value, label]) => ({
                                        value,
                                        label,
                                        icon: profileIcons[value],
                                    }),
                                )}
                                ariaLabel="Cara pengelolaan stok"
                                icon={profileIcons[kind]}
                                className="w-full min-w-0 sm:w-56"
                                compact
                            />
                        )}
                        <button className={primary} disabled={saving}>
                            {saving ? "Menyimpan…" : "Simpan profil"}
                        </button>
                        {editing && (
                            <button
                                className={control}
                                type="button"
                                onClick={() => {
                                    setEditing(null);
                                    setName("");
                                    setError("");
                                }}
                            >
                                Batal
                            </button>
                        )}
                    </div>
                    {error && (
                        <p role="alert" className="text-sm text-rose-600">
                            {error}
                        </p>
                    )}
                </form>
            )}
            {unclassified !== null && <div className="flex items-center justify-between gap-3 p-4">
                <div>
                    <h2 className="text-sm font-bold">
                        Belum Diklasifikasikan
                    </h2>
                    <p className="text-xs text-slate-500">
                        {formatNumber(unclassified)} SKU
                    </p>
                </div>
                {onBrowse && <button
                    className={control}
                    type="button"
                    onClick={() => onBrowse("0")}
                >
                    Lihat SKU
                </button>}
            </div>}
            {unclassified === null && profiles.length === 0 && <p className="p-4 text-sm text-slate-500 dark:text-slate-400">Tidak ada profil stok dalam cakupan akses ini.</p>}
            {profiles.map((profile) => (
                <div
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                    key={profile.id}
                >
                    <div>
                        <h2 className="text-sm font-bold">{profile.name}</h2>
                        <p className="text-xs text-slate-500">
                            {profileKinds[profile.kind]} ·{" "}
                            {formatNumber(profile.variants_count)} SKU
                        </p>
                    </div>
                    <div className="flex gap-2">
                        {canManage && (
                            <button
                                className={control}
                                type="button"
                                onClick={() => {
                                    setEditing(profile);
                                    setName(profile.name);
                                    setError("");
                                }}
                            >
                                Ganti nama
                            </button>
                        )}
                        {onBrowse && <button
                            className={control}
                            type="button"
                            onClick={() => onBrowse(String(profile.id))}
                        >
                            Lihat SKU
                        </button>}
                    </div>
                </div>
            ))}
        </section>
    );
}

export function StockOrderDetails({ variant, onClose }) {
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        setData(null);
        setError("");
        axios
            .get(`/api/master-products/stock-dashboard/orders/${variant.id}`, {
                params: { page },
                signal: controller.signal,
            })
            .then((response) => setData(response.data))
            .catch((requestError) => {
                if (!controller.signal.aborted)
                    setError(
                        requestError.response?.data?.message ||
                            "Pesanan gagal dimuat.",
                    );
            });
        return () => controller.abort();
    }, [page, variant.id]);

    return (
        <ModalOverlay onBackdropClick={onClose}>
            <section role="dialog" aria-modal="true" aria-labelledby="stock-order-title" className="w-full max-w-lg overflow-hidden text-slate-900 dark:text-white">
                <div className="flex items-center justify-between gap-4 border-b border-slate-200 p-4 dark:border-slate-700">
                    <div>
                        <h2 id="stock-order-title" className="finesheet-modal-title text-sm font-bold">
                            Pesanan terkait
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                            {variant.sku} · alokasi stok tercatat
                        </p>
                    </div>
                    <button
                        type="button"
                        className={control}
                        onClick={onClose}
                    >
                        Tutup
                    </button>
                </div>
                <div className="max-h-72 overflow-y-auto p-4 text-sm">
                    {error ? (
                        <p role="alert" className="text-rose-600">
                            {error}
                        </p>
                    ) : !data ? (
                        <p role="status">Memuat pesanan…</p>
                    ) : data.data.length ? (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
                            {data.data.map((order) => (
                                <li
                                    key={order.id}
                                    className="flex justify-between gap-4 py-2"
                                >
                                    <a
                                        className="font-medium text-[#304674] hover:underline dark:text-blue-300"
                                        href={`/orders/${order.id}`}
                                        onClick={onClose}
                                    >
                                        {order.order_sn}
                                    </a>
                                    <span>{formatNumber(order.quantity)} unit</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p>Belum ada alokasi aktif yang tercatat untuk SKU ini.</p>
                    )}
                </div>
                {data?.last_page > 1 && (
                    <div className="flex items-center justify-end gap-3 p-4 text-xs">
                        <button
                            className={control}
                            disabled={page <= 1}
                            onClick={() => setPage(page - 1)}
                        >
                            Sebelumnya
                        </button>
                        <span>
                            {page} / {data.last_page}
                        </span>
                        <button
                            className={control}
                            disabled={page >= data.last_page}
                            onClick={() => setPage(page + 1)}
                        >
                            Berikutnya
                        </button>
                    </div>
                )}
            </section>
        </ModalOverlay>
    );
}

export default function StockProfileDashboard({ profile, tab, revision }) {
    const { locale, text: { stock: copy } } = useLanguage();
    const { count, money, compactMoney, date } = useMemo(() => ({
        count: new Intl.NumberFormat(locale),
        money: new Intl.NumberFormat(locale, { style: "currency", currency: "IDR", maximumFractionDigits: 0 }),
        compactMoney: new Intl.NumberFormat(locale, { style: "currency", currency: "IDR", notation: "compact", maximumFractionDigits: 1 }),
        date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }),
    }), [locale]);
    const formatNumber = count.format;
    const rupiah = (value) => value == null ? "—" : money.format(value);
    const dayLabel = (value) => date.format(new Date(value));
    const periodOptions = Object.entries(copy.periods).map(([value, label]) => ({ value, label }));
    const [period, setPeriod] = useState("1w");
    const [page, setPage] = useState(1);
    const [response, setResponse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(null);
        axios
            .get("/api/master-products/stock-dashboard", {
                params: { period, page, profile_id: profile || undefined, view: tab },
                signal: controller.signal,
            })
            .then(({ data }) => setResponse({ tab, data }))
            .catch((requestError) => {
                if (!controller.signal.aborted)
                    setError(requestError.response?.data?.message || true);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [period, page, profile, revision, tab]);

    const data = loading || error || response?.tab !== tab ? null : response.data;
    const current = data?.current;
    const points = data?.points || [];
    const daysWithValue = points.filter(
        (point) => point.metrics?.warehouse_value != null,
    ).length;
    const movementView = tab === "movements";
    const unitIn = points.reduce((total, point) => total + point.units_in, 0);
    const unitOut = points.reduce((total, point) => total + point.units_out, 0);
    const chartBase = {
        chart: {
            toolbar: { show: false },
            animations: { enabled: false },
            foreColor: "#78869a",
        },
        xaxis: {
            categories: points.map((point) => dayLabel(point.date)),
            axisBorder: { show: false },
            axisTicks: { show: false },
            labels: { rotate: 0, trim: false, offsetY: 4 },
        },
        grid: { borderColor: "rgba(148,163,184,.24)", strokeDashArray: 4 },
        tooltip: { shared: true, intersect: false },
        legend: { position: "top", horizontalAlign: "left", fontSize: "11px", itemMargin: { horizontal: 9, vertical: 4 } },
        dataLabels: { enabled: false },
        noData: { text: copy.noData },
    };
    const valueSeries = [
        { name: copy.warehouse, field: "warehouse_value", color: "#6b92b2" },
        { name: copy.available, field: "available_value", color: "#7e829f" },
        { name: copy.availableAndEscrow, field: "projected_value", color: "#476796" },
    ].filter(({ field }) => current?.[field] != null).map(({ name, field, color }) => ({
        name, color, data: points.map((point) => point.metrics?.[field] ?? null),
    }));
    const flowSeries = [
        { name: copy.inbound, color: "#5f83a8", data: points.map((point) => point.units_in) },
        { name: copy.outbound, color: "#b28d60", data: points.map((point) => point.units_out) },
    ];
    const valueOptions = {
        ...chartBase,
        stroke: { width: 2.5, curve: "straight" },
        markers: { size: points.length <= 14 ? 3 : 0 },
        yaxis: { labels: { formatter: compactMoney.format } },
        tooltip: { ...chartBase.tooltip, y: { formatter: rupiah } },
    };
    const flowOptions = {
        ...chartBase,
        stroke: { width: 0 },
        plotOptions: { bar: { borderRadius: 4, columnWidth: "66%" } },
        legend: { ...chartBase.legend, formatter: (name, { seriesIndex }) => `${name} ${formatNumber(seriesIndex === 0 ? unitIn : unitOut)}` },
        yaxis: { min: 0, labels: { formatter: formatNumber } },
        tooltip: { ...chartBase.tooltip, y: { formatter: formatNumber } },
    };

    return (
        <section className="space-y-3 sm:space-y-4" aria-busy={loading}>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-800 sm:px-5 sm:py-4">
                <div>
                    <h2 className="text-sm font-bold">
                        {movementView
                            ? copy.tabs.movements : copy.valueAndFlow}
                    </h2>
                    {data && (
                        <p className="mt-1 text-xs text-slate-500">
                            {dayLabel(data.from)} - {dayLabel(data.to)}
                        </p>
                    )}
                </div>
                <FinesheetSelect
                    value={period}
                    options={periodOptions}
                    onChange={(nextPeriod) => {
                        if (nextPeriod === period) return;
                        setPage(1);
                        setPeriod(nextPeriod);
                    }}
                    ariaLabel={copy.period}
                    icon={CalendarDays}
                    className="w-36 sm:w-44"
                    menuMinWidth={176}
                    showOptionIcons={false}
                    compact
                />
            </div>
            {loading && (
                <p role="status" className="p-4 text-sm text-slate-500">
                    {copy.loading}
                </p>
            )}
            {error && (
                <p role="alert" className="p-4 text-sm text-rose-600">
                    {error === true ? copy.loadError : error}
                </p>
            )}
            {data && (
                <>
                    {movementView ? (
                        <div className="grid grid-cols-1 gap-3.5 min-[360px]:grid-cols-2 sm:gap-4">
                            <DashboardMetricCard label={copy.stockIn} value={formatNumber(unitIn)} detail={copy.unitsInPeriod} icon={ArrowDownLeft} tone="blue" />
                            <DashboardMetricCard label={copy.stockOut} value={formatNumber(unitOut)} detail={copy.unitsInPeriod} icon={ArrowUpRight} tone="sand" />
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3.5 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
                            <DashboardMetricCard label={copy.warehouseValue} value={rupiah(current.warehouse_value)} detail={`${formatNumber(current.physical_units)} ${copy.physicalUnits}`} icon={Warehouse} tone="blue" />
                            <DashboardMetricCard label={copy.availableValue} value={rupiah(current.available_value)} detail={`${formatNumber(current.available_units)} ${copy.availableUnits}`} icon={Boxes} tone="slate" />
                            <DashboardMetricCard label={copy.totalEscrow} value={rupiah(current.escrow_total)} detail={current.escrow_total == null ? copy.accessLimited : <><p>{copy.pending} {rupiah(current.escrow_needs_shipping)}</p><p>{copy.shipped} {rupiah(current.escrow_shipped)}</p></>} icon={Wallet} tone="sand" />
                            <DashboardMetricCard label={copy.estimatedValue} value={rupiah(current.projected_value)} detail={copy.operationalSummary} icon={ChartNoAxesCombined} tone="navy" />
                        </div>
                    )}
                    <div className={`grid gap-3 sm:gap-4 ${movementView ? "" : "xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]"}`}>
                        {!movementView && (
                            <section className={chartPanel} aria-label={copy.valueTrend}>
                                <div className="px-4 pt-4 sm:px-5 sm:pt-5">
                                    <h3 className="text-sm font-bold text-[#304674] dark:text-[#c6d6ed]">{copy.valueTrend}</h3>
                                </div>
                                {daysWithValue > 0 ? (
                                    <DashboardChart type="line" options={valueOptions} series={valueSeries} />
                                ) : (
                                    <p className="px-4 py-8 text-sm text-slate-500 dark:text-slate-400">{copy.noValue}</p>
                                )}
                                <div className="flex flex-wrap gap-x-4 gap-y-2 px-4 pb-4 text-xs text-slate-500 dark:text-slate-400 sm:px-5">
                                    {current.warehouse_value != null && daysWithValue < points.length && (
                                        <span>{copy.snapshots(formatNumber(daysWithValue), formatNumber(points.length))}</span>
                                    )}
                                    {current.unpriced_skus > 0 && (
                                        <span>{copy.unpriced(formatNumber(current.unpriced_skus))}</span>
                                    )}
                                </div>
                            </section>
                        )}
                        <section className={chartPanel} aria-label={copy.dailyFlow}>
                            <div className="px-4 pt-4 sm:px-5 sm:pt-5">
                                <h3 className="text-sm font-bold text-[#304674] dark:text-[#c6d6ed]">{copy.dailyFlow}</h3>
                            </div>
                            <DashboardChart key={movementView ? "flow-detail" : "flow-overview"} type="bar" options={flowOptions} series={flowSeries} />
                        </section>
                    </div>
                    {movementView && (
                        <section className={chartPanel} aria-label={copy.history}>
                            <h3 className="px-4 py-3 text-sm font-bold sm:px-5">{copy.history}</h3>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[680px] text-left text-sm">
                                    <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-900">
                                        <tr>
                                            {copy.columns.map((label) => (
                                                <th
                                                    key={label}
                                                    className="px-4 py-3"
                                                >
                                                    {label}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                        {data.movements.data.map((row) => (
                                            <tr key={row.id}>
                                                <td className="px-4 py-3 text-xs">
                                                    {new Date(
                                                        row.occurred_at,
                                                    ).toLocaleString(locale, {
                                                        dateStyle: "short",
                                                        timeStyle: "short",
                                                        timeZone:
                                                            "Asia/Jakarta",
                                                    })}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <strong>
                                                        {row.product ||
                                                            copy.product}
                                                    </strong>
                                                    <p className="font-mono text-xs text-slate-500">
                                                        {row.sku}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-3">
                                                    {copy.movements[row.type] ||
                                                        row.type}
                                                </td>
                                                <td className="px-4 py-3 tabular-nums">
                                                    {row.on_hand_delta > 0
                                                        ? "+"
                                                        : ""}
                                                    {formatNumber(
                                                        row.on_hand_delta,
                                                    )}
                                                    <p className="text-xs text-slate-500">
                                                        {copy.remaining}{" "}
                                                        {formatNumber(
                                                            row.on_hand_after,
                                                        )}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-3 tabular-nums">
                                                    {formatNumber(
                                                        row.on_order_delta,
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 tabular-nums">
                                                    {formatNumber(
                                                        row.reserved_delta,
                                                    )}
                                                </td>
                                                <td className="max-w-48 px-4 py-3 text-xs">
                                                    {row.notes || "—"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {!data.movements.data.length && (
                                <p className="px-4 py-6 text-sm text-slate-500">
                                    {copy.noMovements}
                                </p>
                            )}
                            {data.movements.last_page > 1 && (
                                <div className="flex items-center justify-end gap-3 p-4 text-xs">
                                    <button
                                        className={control}
                                        disabled={page <= 1}
                                        onClick={() =>
                                            setPage((prev) => prev - 1)
                                        }
                                    >
                                        {copy.previous}
                                    </button>
                                    <span>
                                        {page} / {data.movements.last_page}
                                    </span>
                                    <button
                                        className={control}
                                        disabled={
                                            page >= data.movements.last_page
                                        }
                                        onClick={() =>
                                            setPage((prev) => prev + 1)
                                        }
                                    >
                                        {copy.next}
                                    </button>
                                </div>
                            )}
                        </section>
                    )}
                </>
            )}
        </section>
    );
}
