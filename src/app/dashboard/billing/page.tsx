import { count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { planRequests, properties, units } from "@/db/schema";
import { Card, Icon, PageHeader } from "@/components/ui";
import { PricingCards } from "@/components/pricing";
import { requireSession } from "@/lib/auth";
import { formatRupiah, formatTanggal } from "@/lib/billing";
import { getOrg } from "@/lib/org";
import { isPlanExpired, orgPlan, PLANS, type PlanId } from "@/lib/plans";
import { supportWaUrl } from "@/lib/site";
import { PageFlash, type SP } from "../flash";
import { UpgradeForm } from "./upgrade-form";

const STATUS = {
  PENDING: ["Menunggu", "bg-amber-50 text-amber-700 ring-amber-600/20"],
  APPROVED: ["Disetujui", "bg-emerald-50 text-emerald-700 ring-emerald-600/20"],
  REJECTED: ["Ditolak", "bg-rose-50 text-rose-700 ring-rose-600/20"],
} as const;

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  const pct = Math.min(100, Math.round((used / max) * 100));
  const hot = pct >= 80;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className={hot ? "font-semibold text-rose-600" : "text-slate-500"}>{used} / {max}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={used} aria-valuemax={max} aria-label={label}>
        <div className={`h-full rounded-full ${hot ? "bg-rose-500" : "bg-gradient-to-r from-brand-500 to-violet-500"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default async function BillingPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const sp = await searchParams;
  const [org, [u], [pr], requests] = await Promise.all([
    getOrg(s.organizationId),
    db.select({ n: count() }).from(units).innerJoin(properties, eq(units.propertyId, properties.id)).where(eq(properties.organizationId, s.organizationId)),
    db.select({ n: count() }).from(properties).where(eq(properties.organizationId, s.organizationId)),
    db.query.planRequests.findMany({ where: eq(planRequests.organizationId, s.organizationId), orderBy: [desc(planRequests.createdAt)], limit: 5 }),
  ]);
  const plan = orgPlan(org);
  const expired = isPlanExpired(org);
  const pending = requests.find((r) => r.status === "PENDING");
  const defaultPlan = sp.plan === "PRO" ? "PRO" : "STARTER";
  const wa = supportWaUrl(`Halo HuniFlow, saya ingin bertanya soal paket untuk usaha "${org?.name ?? ""}".`);

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Paket & Langganan" description={`Paket aktif: ${plan.name}${org?.plan !== "FREE" && org?.planExpiresAt && !expired ? ` · berlaku sampai ${formatTanggal(org.planExpiresAt)}` : ""}`} />

      {expired && org && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span>Paket {PLANS[org.plan as PlanId]?.name ?? org.plan} kamu berakhir pada {formatTanggal(org.planExpiresAt!)}. Akun kembali ke batas paket Gratis; data tetap aman. Ajukan perpanjangan di bawah.</span>
        </div>
      )}

      <Card title="Pemakaian">
        <div className="grid gap-5 sm:grid-cols-2">
          <Meter label="Kamar" used={u.n} max={plan.maxUnits} />
          <Meter label="Properti" used={pr.n} max={plan.maxProperties} />
        </div>
      </Card>

      <PricingCards
        current={plan.id}
        cta={(id: PlanId) =>
          id === "FREE" ? { href: "#", label: "Paket dasar", disabled: true } : { href: `/dashboard/billing?plan=${id}#ajukan`, label: plan.id === id ? "Perpanjang paket" : `Pilih ${PLANS[id].name}` }
        }
      />

      <div id="ajukan" className="scroll-mt-20">
        {s.role !== "OWNER" ? (
          <Card><p className="text-sm text-slate-500">Hanya pemilik yang dapat mengajukan upgrade.</p></Card>
        ) : pending ? (
          <Card title="Pengajuan menunggu konfirmasi">
            <div className="flex items-start gap-3 text-sm">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Icon name="clock" /></span>
              <div>
                <div className="font-semibold text-slate-900">Paket {PLANS[pending.requestedPlan as PlanId]?.name} · {pending.period === "YEARLY" ? "tahunan" : "bulanan"} · {formatRupiah(pending.amount)}</div>
                <div className="text-slate-500">Diajukan {formatTanggal(pending.createdAt.toISOString().slice(0, 10))}. Tim kami akan menghubungi lewat WhatsApp untuk pembayaran, lalu paket diaktifkan.</div>
              </div>
            </div>
          </Card>
        ) : (
          <Card title="Ajukan upgrade">
            <UpgradeForm key={defaultPlan} defaultPlan={defaultPlan} />
            <p className="mt-3 text-xs text-slate-400">Pengajuan tidak memotong saldo apa pun. Kamu membayar setelah dihubungi tim kami.</p>
          </Card>
        )}
      </div>

      {requests.length > 0 && (
        <Card title="Riwayat pengajuan">
          <ul className="divide-y divide-slate-100 text-sm">
            {requests.map((r) => {
              const [label, cls] = STATUS[r.status as keyof typeof STATUS] ?? STATUS.PENDING;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <div className="font-medium">Paket {PLANS[r.requestedPlan as PlanId]?.name} · {r.period === "YEARLY" ? "tahunan" : "bulanan"} · {formatRupiah(r.amount)}</div>
                    <div className="text-xs text-slate-500">{formatTanggal(r.createdAt.toISOString().slice(0, 10))}{r.adminNote && ` · ${r.adminNote}`}</div>
                  </div>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>{label}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {wa && <p className="text-center text-sm text-slate-500">Ada pertanyaan? <a href={wa} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">Chat tim HuniFlow</a></p>}
      <p className="text-center text-xs text-slate-400">Tanpa komisi dari uang sewa yang kamu terima.</p>
    </>
  );
}
