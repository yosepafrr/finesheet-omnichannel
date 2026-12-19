export const FINESHEET_LOGO = "/images/finesheet-font.png";

export default function FinesheetLogo({ className = "w-28", lightSurface = false }) {
    return (
        <img
            src={FINESHEET_LOGO}
            alt="Finesheet"
            width={2170}
            height={725}
            className={`block h-auto max-w-full shrink-0 ${lightSurface ? "" : "dark:brightness-0 dark:invert"} ${className}`}
        />
    );
}
