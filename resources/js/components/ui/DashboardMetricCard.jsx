const metricColors = {
    blue: "border-[#d5e0eb] from-[#eff4f8] to-[#e1eaf3] text-[#304674] dark:border-[#344b63] dark:from-[#263649] dark:to-[#2c3f54] dark:text-[#dbeaf8]",
    slate: "border-[#dce0e9] from-[#f3f4f8] to-[#e7eaf1] text-[#38465f] dark:border-[#434b5f] dark:from-[#2b3243] dark:to-[#343d50] dark:text-[#e0e5f0]",
    sand: "border-[#e8dfcf] from-[#f8f4ec] to-[#f0e8da] text-[#604d37] dark:border-[#534837] dark:from-[#39332b] dark:to-[#453a2d] dark:text-[#f2e6d3]",
    navy: "border-[#304674] from-[#304674] to-[#25395f] text-[#f5f7fc] dark:border-[#526689] dark:from-[#334b79] dark:to-[#2c3f66] dark:text-[#f5f7fc]",
};

export default function DashboardMetricCard({ label, value, detail, icon: Icon, tone, compact = false }) {
    return (
        <article className={`relative flex min-w-0 flex-col rounded-2xl border bg-gradient-to-br ${compact ? "gap-1.5 p-3 sm:px-4 sm:py-3.5" : "gap-3 p-4 sm:gap-4 sm:p-5"} ${metricColors[tone]}`}>
            <div className={`flex justify-between gap-2 ${compact ? "items-center" : "min-h-8 items-start"}`}>
                <h3 className="min-w-0 text-[11px] font-semibold leading-snug sm:text-sm">{label}</h3>
                <span className={`flex shrink-0 items-center justify-center rounded-full ${compact ? "h-6 w-6 sm:h-7 sm:w-7" : "h-7 w-7 sm:h-9 sm:w-9"} ${tone === "navy" ? "bg-white/15" : "bg-white/60 dark:bg-white/10"}`}>
                    <Icon size={16} aria-hidden="true" />
                </span>
            </div>
            <div className={`min-w-0 ${compact ? "space-y-1" : "space-y-2"}`}>
                <p className="break-words text-[clamp(0.875rem,4.4vw,1.125rem)] font-bold leading-tight tracking-tight tabular-nums sm:text-2xl xl:text-[1.8rem]">{value}</p>
                {detail != null && <div className="space-y-1 break-words text-[11px] leading-snug sm:text-xs">{detail}</div>}
            </div>
        </article>
    );
}
