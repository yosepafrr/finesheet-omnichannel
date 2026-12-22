import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalPortalContext } from "@/components/ui/ModalOverlay";

function SelectIcon({ icon: Icon, size }) {
    return typeof Icon === "string"
        ? <span className="material-symbols-rounded" style={{ fontSize: size }}>{Icon}</span>
        : <Icon size={size} />;
}

export default function FinesheetSelect({
    value,
    onChange,
    options = [],
    placeholder = "Pilih opsi",
    disabled = false,
    icon = "tune",
    className = "",
    triggerClassName = "",
    menuClassName = "",
    ariaLabel,
    compact = false,
    showIcon = true,
    showOptionIcons = true,
    menuMinWidth = 220,
    multiple = false,
    displayLabel,
    wrapLabels = false,
}) {
    const [open, setOpen] = useState(false);
    const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, width: 0 });
    const modalPortalTarget = useContext(ModalPortalContext);
    const buttonRef = useRef(null);
    const menuRef = useRef(null);
    const keyboardStart = useRef(null);
    const listboxId = useId();
    const selected = options.find((option) => String(option.value) === String(value));
    const labelLayout = wrapLabels ? "whitespace-normal [overflow-wrap:anywhere]" : "truncate";
    const isOptionSelected = (option) => {
        if (!multiple) return String(option.value) === String(value);
        if (option.clearSelection) return value.length === 0;
        if (option.groupValues) return option.groupValues.length > 0 && option.groupValues.every((item) => value.includes(item));
        return value.includes(option.value);
    };

    const updatePosition = () => {
        const rect = buttonRef.current?.getBoundingClientRect();
        if (!rect) return;

        const width = Math.min(window.innerWidth - 16, Math.max(rect.width, menuMinWidth));
        const estimatedHeight = Math.min(240, Math.max(52, options.length * 48 + 12));
        const renderedHeight = menuRef.current?.getBoundingClientRect().height;
        const menuHeight = renderedHeight > 0 ? renderedHeight : estimatedHeight;
        const roomBelow = window.innerHeight - rect.bottom;
        const openAbove = roomBelow < menuHeight + 16 && rect.top > roomBelow;
        setMenuPosition({
            top: openAbove
                ? Math.max(8, rect.top - menuHeight - 6)
                : Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 8),
            left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
            width,
        });
    };

    useEffect(() => {
        if (!open) return undefined;

        updatePosition();
        if (keyboardStart.current) {
            const items = menuRef.current?.querySelectorAll('[role="option"]:not(:disabled)');
            if (items?.length) {
                const selectedItem = menuRef.current.querySelector('[aria-selected="true"]:not(:disabled)');
                (selectedItem || items[keyboardStart.current === "ArrowUp" ? items.length - 1 : 0]).focus({ preventScroll: true });
            }
            keyboardStart.current = null;
        }
        const closeOnOutside = (event) => {
            if (!menuRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) {
                setOpen(false);
            }
        };
        const closeOnEscape = (event) => {
            if (event.key === "Escape") {
                setOpen(false);
                buttonRef.current?.focus();
            }
        };
        const closeOnResize = () => setOpen(false);
        const updateOnOutsideScroll = (event) => {
            if (menuRef.current?.contains(event.target)) return;
            const rect = buttonRef.current?.getBoundingClientRect();
            if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) {
                setOpen(false);
            } else {
                updatePosition();
            }
        };

        document.addEventListener("mousedown", closeOnOutside);
        document.addEventListener("keydown", closeOnEscape);
        window.addEventListener("resize", closeOnResize);
        window.addEventListener("scroll", updateOnOutsideScroll, true);

        return () => {
            document.removeEventListener("mousedown", closeOnOutside);
            document.removeEventListener("keydown", closeOnEscape);
            window.removeEventListener("resize", closeOnResize);
            window.removeEventListener("scroll", updateOnOutsideScroll, true);
        };
    }, [open]);

    const selectOption = (option) => {
        if (option.disabled) return;
        if (multiple) {
            if (option.groupValues) {
                onChange(isOptionSelected(option) ? [] : option.groupValues);
                return;
            }
            onChange(option.clearSelection ? [] : isOptionSelected(option)
                ? value.filter((item) => item !== option.value)
                : [...value, option.value]);
            return;
        }
        onChange(option.value);
        setOpen(false);
        buttonRef.current?.focus();
    };

    const handleMenuKey = (event) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            setOpen(false);
            buttonRef.current?.focus();
            return;
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;

        const items = [...event.currentTarget.querySelectorAll('[role="option"]:not(:disabled)')];
        if (!items.length) return;
        event.preventDefault();
        const index = items.indexOf(document.activeElement);
        const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
            : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
        items[nextIndex]?.focus();
    };

    return (
        <div className={`relative ${className}`}>
            <button
                ref={buttonRef}
                type="button"
                role="combobox"
                aria-label={ariaLabel || placeholder}
                aria-controls={listboxId}
                aria-expanded={open}
                aria-haspopup="listbox"
                disabled={disabled}
                onClick={() => setOpen((current) => !current)}
                onKeyDown={(event) => {
                    if (event.key === "Escape" && open) {
                        event.stopPropagation();
                        setOpen(false);
                    } else if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key) && !open) {
                        event.preventDefault();
                        keyboardStart.current = event.key;
                        setOpen(true);
                    } else if (["ArrowDown", "ArrowUp"].includes(event.key) && open) {
                        event.preventDefault();
                        menuRef.current?.querySelector('[aria-selected="true"]:not(:disabled), [role="option"]:not(:disabled)')?.focus();
                    }
                }}
                className={`fs-select-trigger ${compact ? "fs-select-trigger-compact" : ""} ${open ? "fs-select-trigger-open" : ""} ${triggerClassName}`}
            >
                {showIcon && (
                    <span className="fs-select-icon" aria-hidden="true">
                        <SelectIcon icon={icon} size={17} />
                    </span>
                )}
                <span className={`min-w-0 flex-1 ${labelLayout} text-left ${displayLabel || selected ? "text-slate-800 dark:text-slate-100" : "text-slate-400"}`}>
                    {displayLabel || selected?.label || placeholder}
                </span>
                {multiple && value.length > 0 && <span aria-hidden="true" className="shrink-0 rounded-full bg-[#304674]/10 px-1.5 py-0.5 text-[10px] tabular-nums text-[#304674] dark:bg-blue-400/15 dark:text-blue-200">{value.length}</span>}
                <ChevronDown size={17} className={`shrink-0 text-slate-400 transition-transform duration-200 ${open ? "rotate-180 text-[#304674] dark:text-blue-300" : ""}`} aria-hidden="true" />
            </button>

            {typeof document !== "undefined" && createPortal(
                <AnimatePresence>
                    {open && (
                        <motion.div
                            ref={menuRef}
                            id={listboxId}
                            role="listbox"
                            aria-label={ariaLabel || placeholder}
                            aria-multiselectable={multiple || undefined}
                            onKeyDown={handleMenuKey}
                            initial={{ opacity: 0, y: -6, scale: 0.985 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.99 }}
                            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                            style={{ top: menuPosition.top, left: menuPosition.left, width: menuPosition.width }}
                            className={`fixed z-[700] max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.18)] dark:border-slate-600 dark:bg-slate-800 ${menuClassName}`}
                        >
                            {options.length === 0 && (
                                <p className="px-3 py-2 text-sm text-slate-400">Belum ada pilihan tersedia.</p>
                            )}
                            {options.map((option) => {
                                const isSelected = isOptionSelected(option);
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        disabled={option.disabled}
                                        onClick={() => selectOption(option)}
                                        className={`group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#304674]/40 dark:focus-visible:ring-blue-300/50 ${isSelected ? "bg-[#304674]/10 font-semibold text-[#304674] dark:bg-blue-400/15 dark:text-blue-200" : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700/70"}`}
                                    >
                                        {showOptionIcons && (
                                            <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition ${isSelected ? "bg-[#304674] text-white" : "bg-slate-100 text-slate-400 group-hover:bg-[#304674]/10 group-hover:text-[#304674] dark:bg-slate-700 dark:text-slate-300"}`}>
                                                <SelectIcon icon={isSelected ? Check : option.icon || icon} size={16} />
                                            </span>
                                        )}
                                        <span lang={option.lang} className={`min-w-0 flex-1 ${labelLayout}`}>{option.label}</span>
                                        {option.detail && <span className={`shrink-0 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-700 dark:text-slate-300 ${wrapLabels ? "whitespace-nowrap rounded-sm tabular-nums" : "rounded"}`}>{option.detail}</span>}
                                        {!showOptionIcons && isSelected && <Check size={16} aria-hidden="true" />}
                                    </button>
                                );
                            })}
                        </motion.div>
                    )}
                </AnimatePresence>,
                modalPortalTarget || document.body,
            )}
        </div>
    );
}
