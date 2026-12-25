import { useAccess } from "../contexts/AccessContext";
import { ImageIcon } from "lucide-react";
import HppEditor from "./HppEditor";

const columnsWithHpp = "md:grid-cols-[minmax(13rem,1fr)_5rem_minmax(6.5rem,0.45fr)_minmax(11.5rem,0.65fr)]";
const fieldLabel = "text-[11px] font-medium text-slate-500 md:sr-only dark:text-slate-400";

export default function MarketplaceVariantDetails({ product, onSave }) {
    const canViewHpp = useAccess().can("products.hpp.view");
    const columns = canViewHpp ? columnsWithHpp : "md:grid-cols-[minmax(13rem,1fr)_5rem_minmax(6.5rem,0.45fr)]";
    return (
        <section aria-label="Detail varian" className="rounded-xl border border-[#dce0e9] bg-white dark:border-[#434b5f] dark:bg-slate-800">
            <header className="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-4">
                <h4 className="text-sm font-bold text-[#304674] dark:text-[#dbeaf8]">Detail varian</h4>
                <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{product.variants.length.toLocaleString("id-ID")} varian</span>
            </header>
            <div aria-hidden="true" className={`hidden gap-4 border-y border-[#dce0e9] bg-[#eff4f8] px-4 py-2 text-xs font-semibold text-[#38465f] md:grid dark:border-[#434b5f] dark:bg-[#263649] dark:text-[#dbeaf8] ${columns}`}>
                <span>Varian / SKU</span>
                <span className="text-right">Stok</span>
                <span className="text-right">Harga</span>
                {canViewHpp && <span className="text-right">HPP (Modal)</span>}
            </div>
            <ul className="divide-y divide-[#dce0e9] border-t border-[#dce0e9] md:border-t-0 dark:divide-[#434b5f] dark:border-[#434b5f]">
                {product.variants.map((variant) => {
                    const image = variant.variant_image || product.image;

                    return (
                        <li key={variant.id} className="px-3.5 py-3 transition-colors hover:bg-[#f5f7fa] sm:px-4 dark:hover:bg-[#2b3243]">
                            <dl className={`grid min-w-0 grid-cols-2 items-center gap-x-3 gap-y-3 md:gap-x-4 ${columns}`}>
                                <div className="col-span-2 min-w-0 md:col-span-1">
                                    <dt className="sr-only">Varian / SKU</dt>
                                    <dd className="flex min-w-0 items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                                        {image ? (
                                            <img src={image} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg border border-[#dce0e9] object-cover dark:border-[#434b5f]" />
                                        ) : (
                                            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#eff4f8] text-[#476796] dark:bg-[#263649] dark:text-[#b9d3e8]">
                                                <ImageIcon size={16} aria-hidden="true" />
                                            </span>
                                        )}
                                        <div className="min-w-0 break-words [overflow-wrap:anywhere]">
                                            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{variant.variant_name || variant.model_name}</p>
                                            <p className="mt-0.5">SKU <span className="font-mono">{variant.model_sku || "—"}</span></p>
                                            <p className="mt-0.5">ID <span className="font-mono">{variant.platform_variant_id || "—"}</span></p>
                                        </div>
                                    </dd>
                                </div>
                                <div className="min-w-0 md:text-right">
                                    <dt className={fieldLabel}>Stok</dt>
                                    <dd className={`break-words text-sm font-semibold tabular-nums ${variant.stock > 0 ? "text-[#304674] dark:text-[#dbeaf8]" : "text-rose-700 dark:text-rose-300"}`}>{Number(variant.stock ?? 0).toLocaleString("id-ID")}</dd>
                                </div>
                                <div className="min-w-0 md:text-right">
                                    <dt className={fieldLabel}>Harga</dt>
                                    <dd className="break-words text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">Rp {Number(variant.price ?? 0).toLocaleString("id-ID")}</dd>
                                </div>
                                {canViewHpp && <div className="col-span-2 min-w-0 md:col-span-1">
                                    <dt className={fieldLabel}>HPP (Modal)</dt>
                                    <dd className="mt-0.5 md:mt-0">
                                        <HppEditor type="variant" id={variant.id} hpp={variant.hpp} hppSource={variant.hpp_source} onSave={onSave} align="responsive" />
                                    </dd>
                                </div>}
                            </dl>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
