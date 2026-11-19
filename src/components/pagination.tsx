import Link from "next/link";
import { pageWindow, type PageInfo } from "@/lib/pagination";
import { Icon } from "./primitives";

const edge = "inline-flex items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition";
const on = "border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 active:bg-slate-100";
const off = "border border-slate-100 text-slate-300";

/**
 * Navigasi halaman untuk daftar panjang. `hrefFor(n)` membangun URL halaman n (filter lain dipertahankan).
 * Mobile: tombol Sebelumnya / Berikutnya selebar layar + "Halaman x dari y" (tanpa deretan nomor yang meluber).
 * Layar ≥ sm: deretan nomor dengan elipsis.
 */
export function Pagination({ info, hrefFor, noun = "data", className = "" }: { info: PageInfo; hrefFor: (page: number) => string; noun?: string; className?: string }) {
  if (info.total <= info.size) return null;
  const prev = info.page > 1 ? hrefFor(info.page - 1) : null;
  const next = info.page < info.pages ? hrefFor(info.page + 1) : null;
  const num = `${edge} size-9`;
  return (
    <nav aria-label="Halaman" className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${className}`}>
      <p className="text-center text-sm text-slate-500 sm:text-left">
        Menampilkan <b className="text-slate-700">{info.from}–{info.to}</b> dari {info.total} {noun}
      </p>

      {/* Mobile */}
      <div className="flex items-center gap-2 sm:hidden">
        {prev ? <Link href={prev} className={`${edge} ${on} min-h-11 flex-1 px-3`}><Icon name="back" className="size-4" /><span className="max-[359px]:sr-only">Sebelumnya</span></Link>
              : <span className={`${edge} ${off} min-h-11 flex-1 px-3`} aria-disabled="true"><Icon name="back" className="size-4" /><span className="max-[359px]:sr-only">Sebelumnya</span></span>}
        <span className="shrink-0 px-1 text-sm font-semibold text-slate-700 tabular-nums" aria-current="page">{info.page}<span className="font-normal text-slate-400"> / {info.pages}</span></span>
        {next ? <Link href={next} className={`${edge} ${on} min-h-11 flex-1 px-3`}><span className="max-[359px]:sr-only">Berikutnya</span><Icon name="back" className="size-4 rotate-180" /></Link>
              : <span className={`${edge} ${off} min-h-11 flex-1 px-3`} aria-disabled="true"><span className="max-[359px]:sr-only">Berikutnya</span><Icon name="back" className="size-4 rotate-180" /></span>}
      </div>

      {/* Tablet / desktop */}
      <div className="hidden items-center gap-1 sm:flex">
        {prev ? <Link href={prev} aria-label="Halaman sebelumnya" className={`${num} ${on}`}><Icon name="back" className="size-4" /></Link>
              : <span className={`${num} ${off}`} aria-hidden><Icon name="back" className="size-4" /></span>}
        {pageWindow(info.page, info.pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="px-1 text-slate-400" aria-hidden>…</span>
          ) : n === info.page ? (
            <span key={n} aria-current="page" className={`${num} bg-brand-600 text-white shadow-[var(--shadow-pop)]`}>{n}</span>
          ) : (
            <Link key={n} href={hrefFor(n)} aria-label={`Halaman ${n}`} className={`${num} text-slate-600 hover:bg-slate-100`}>{n}</Link>
          ),
        )}
        {next ? <Link href={next} aria-label="Halaman berikutnya" className={`${num} ${on}`}><Icon name="back" className="size-4 rotate-180" /></Link>
              : <span className={`${num} ${off}`} aria-hidden><Icon name="back" className="size-4 rotate-180" /></span>}
      </div>
    </nav>
  );
}
