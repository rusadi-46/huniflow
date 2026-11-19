// Komponen UI kecil berbasis Tailwind (tanpa library tambahan).
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { CancelButton } from "./cancel-button";
import { Avatar, cx, Icon, Logo, type IconName } from "./primitives";

// Dipakai komponen klien lewat ./primitives (tanpa menarik modul server); diekspor ulang agar impor lama tetap jalan.
export { Avatar, cx, Icon, Logo };
export type { IconName };


export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Card({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cx("animate-fade-up rounded-2xl border border-slate-200/70 bg-white p-4 shadow-[var(--shadow-card)] sm:p-6", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-[0_1px_2px_rgb(49_46_129/0.4),0_6px_14px_-4px_rgb(79_70_229/0.5)] hover:from-brand-600 hover:to-brand-700 active:translate-y-px",
    secondary: "border border-slate-200 bg-white text-slate-800 shadow-sm hover:border-slate-300 hover:bg-slate-50 active:bg-slate-100",
    danger: "bg-red-600 text-white hover:bg-red-700",
    ghost: "text-brand-800 hover:bg-brand-50 active:bg-brand-100",
  }[variant];
  return (
    <button
      className={cx(
        "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        styles,
        className,
      )}
      {...props}
    />
  );
}

/** Baris tombol form: "Batal" (mengosongkan form) + tombol simpan. */
export function FormActions({ children, cancelLabel = "Batal", className }: { children: ReactNode; cancelLabel?: string; className?: string }) {
  return (
    <div className={cx("flex flex-col-reverse gap-2 sm:flex-row sm:items-center", className)}>
      <CancelButton label={cancelLabel} />
      {children}
    </div>
  );
}

/** Panel lipat tanpa JS: tombol "+ label" yang membuka isinya (mis. form tambah). */
export function Disclosure({ label, children, defaultOpen }: { label: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group">
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-xl bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 ring-1 ring-inset ring-brand-100 transition select-none hover:bg-brand-100 group-open:bg-white group-open:text-slate-600 group-open:ring-slate-200 [&::-webkit-details-marker]:hidden">
        <Icon name="plus" className="size-4 transition-transform group-open:rotate-45" />
        <span className="group-open:hidden">{label}</span>
        <span className="hidden group-open:inline">Tutup</span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-brand-500 to-brand-600 px-4 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgb(49_46_129/0.4),0_6px_14px_-4px_rgb(79_70_229/0.5)] transition hover:from-brand-600 hover:to-brand-700"
    >
      {children}
    </Link>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex items-center gap-1.5 rounded-lg py-1 text-sm font-medium text-slate-500 transition hover:text-brand-700">
      <Icon name="back" className="size-4" /> {children}
    </a>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-slate-900 shadow-[0_1px_2px_rgb(15_23_42/0.04)] outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-100 sm:min-h-10";

export function Input(props: ComponentProps<"input">) {
  return <input className={inputCls} {...props} />;
}

/** Sakelar on/off (checkbox bergaya switch). */
export function Toggle({ label, description, className, ...props }: Omit<ComponentProps<"input">, "type"> & { label: string; description?: string }) {
  return (
    <label className={cx("flex cursor-pointer items-start justify-between gap-4", className)}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{label}</span>
        {description && <span className="mt-0.5 block text-sm text-slate-500">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" {...props} />
        <span className="h-7 w-12 rounded-full bg-slate-300 transition peer-checked:bg-brand-600 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-200" />
        <span className="absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function Select(props: ComponentProps<"select">) {
  return <select className={inputCls} {...props} />;
}

export function Stat({ label, value, tone = "default", icon, hint }: { label: string; value: ReactNode; tone?: "default" | "warn" | "good"; icon?: IconName; hint?: string }) {
  const color = { default: "text-slate-900", warn: "text-rose-600", good: "text-emerald-600" }[tone];
  const chip = { default: "bg-brand-50 text-brand-600", warn: "bg-rose-50 text-rose-600", good: "bg-emerald-50 text-emerald-600" }[tone];
  return (
    <div className="animate-fade-up rounded-2xl border border-slate-200/70 bg-white p-4 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-card-hover)] sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-500 sm:text-sm">{label}</div>
        {icon && <span className={cx("grid size-8 place-items-center rounded-lg", chip)}><Icon name={icon} className="size-4" /></span>}
      </div>
      <div className={cx("mt-2 truncate text-xl font-bold tracking-tight sm:text-2xl", color)}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export function Badge({ status }: { status: "UNPAID" | "PAID" | "CANCELLED" | "ACTIVE" | "ENDED" }) {
  const map = {
    UNPAID: ["Belum bayar", "bg-amber-50 text-amber-700 ring-amber-600/20"],
    PAID: ["Lunas", "bg-emerald-50 text-emerald-700 ring-emerald-600/20"],
    CANCELLED: ["Batal", "bg-slate-100 text-slate-600 ring-slate-500/20"],
    ACTIVE: ["Aktif", "bg-emerald-50 text-emerald-700 ring-emerald-600/20"],
    ENDED: ["Selesai", "bg-slate-100 text-slate-600 ring-slate-500/20"],
  } as const;
  const [text, cls] = map[status];
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", cls)}>{text}</span>;
}

/** Kotak ringkas: label kecil di atas, nilai tebal di bawah. Dipakai di daftar rincian (admin & dashboard). */
export function Tile({ label, value, tone = "default", className }: { label: string; value: ReactNode; tone?: "default" | "good" | "warn" | "muted"; className?: string }) {
  const color = { default: "text-slate-900", good: "text-emerald-600", warn: "text-rose-600", muted: "text-slate-400" }[tone];
  return (
    <div className={cx("min-w-0 rounded-xl bg-slate-50/80 px-3 py-2.5 ring-1 ring-inset ring-slate-100", className)}>
      <dt className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className={cx("mt-0.5 truncate text-sm font-bold tabular-nums sm:text-base", color)}>{value}</dd>
    </div>
  );
}

/** Label kecil untuk metadata baris daftar. */
export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600", className)}>{children}</span>;
}

/** Baris daftar bergaya kartu. */
export const rowCls = "rounded-2xl border border-slate-200/80 bg-white p-4 transition hover:border-brand-200 hover:shadow-[var(--shadow-card)]";

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center text-sm text-slate-500">{children}</p>;
}

export function Flash({ message, tone = "info" }: { message?: string; tone?: "info" | "error" }) {
  if (!message) return null;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm",
        tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900",
      )}
    >
      <Icon name={tone === "error" ? "alert" : "check"} className="mt-0.5 size-4" />
      <span>{message}</span>
    </div>
  );
}
