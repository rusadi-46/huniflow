import Link from "next/link";
import { formatRupiah } from "@/lib/billing";
import { PLAN_ORDER, PLANS, type PlanId } from "@/lib/plans";
import { cx, Icon } from "./ui";

export type PlanCta = { href: string; label: string; disabled?: boolean; external?: boolean };

/** Kartu perbandingan paket. `current` menandai paket aktif (di dashboard). */
export function PricingCards({ current, cta }: { current?: PlanId; cta: (id: PlanId) => PlanCta }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
      {PLAN_ORDER.map((id) => {
        const p = PLANS[id];
        const c = cta(id);
        const isCurrent = current === id;
        return (
          <article
            key={id}
            className={cx(
              "relative flex flex-col rounded-3xl border bg-white p-6 shadow-[var(--shadow-card)] transition hover:shadow-[var(--shadow-card-hover)]",
              p.popular ? "border-brand-300 ring-2 ring-brand-500/20" : "border-slate-200/80",
            )}
          >
            {p.popular && (
              <span className="absolute -top-3 left-6 rounded-full bg-gradient-to-r from-brand-600 to-violet-600 px-3 py-1 text-xs font-bold text-white shadow-[var(--shadow-pop)]">Paling populer</span>
            )}
            <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
            <p className="mt-1 min-h-10 text-sm text-slate-500">{p.tagline}</p>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold tracking-tight text-slate-900">{p.priceMonthly === 0 ? "Rp0" : formatRupiah(p.priceMonthly)}</span>
              <span className="text-sm text-slate-500">{p.priceMonthly === 0 ? "selamanya" : "/ bulan"}</span>
            </div>
            <p className="mt-1 h-5 text-xs text-slate-500">
              {p.priceYearly > 0 && <>atau {formatRupiah(p.priceYearly)}/tahun <b className="text-emerald-600">(hemat 2 bulan)</b></>}
            </p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm text-slate-700">
              {p.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2.5">
                  <Icon name="check" className="mt-0.5 size-4 text-emerald-600" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
            {isCurrent ? (
              <div className="mt-6 grid min-h-11 place-items-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-600">Paket kamu saat ini</div>
            ) : c.disabled ? (
              <div className="mt-6 grid min-h-11 place-items-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-400">{c.label}</div>
            ) : (
              <Link
                href={c.href}
                {...(c.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className={cx(
                  "mt-6 inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-semibold transition",
                  p.popular
                    ? "bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-[var(--shadow-pop)] hover:from-brand-600 hover:to-brand-700"
                    : "border border-slate-200 bg-white text-slate-800 shadow-sm hover:bg-slate-50",
                )}
              >
                {c.label}
              </Link>
            )}
          </article>
        );
      })}
    </div>
  );
}
