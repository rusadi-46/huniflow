import Link from "next/link";
import { Icon } from "./primitives";
import { inputCls } from "./ui";

/** Kotak cari untuk daftar. Form GET biasa (tanpa JS), mempertahankan filter lain lewat `keep`. */
export function SearchBox({
  action,
  q,
  placeholder,
  keep = {},
  className = "",
}: {
  action: string;
  q?: string;
  placeholder: string;
  keep?: Record<string, string | undefined>;
  className?: string;
}) {
  const kept = Object.entries(keep).filter(([, v]) => v) as [string, string][];
  const clear = kept.length ? `${action}?${new URLSearchParams(kept)}` : action;
  return (
    <form method="get" action={action} role="search" className={`flex w-full gap-2 ${className}`}>
      {kept.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="relative min-w-0 flex-1">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input type="search" name="q" defaultValue={q} maxLength={60} placeholder={placeholder} aria-label={placeholder} className={`${inputCls} pl-9`} />
      </div>
      <button type="submit" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 sm:min-h-10">Cari</button>
      {q ? <Link href={clear} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-brand-700 hover:bg-brand-50 sm:min-h-10">Reset</Link> : null}
    </form>
  );
}
