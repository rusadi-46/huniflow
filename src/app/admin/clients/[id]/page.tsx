import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, lte, sum } from "drizzle-orm";
import { db } from "@/db";
import { adminAudit, expenses, invoices, leases, organizations, properties, units, users } from "@/db/schema";
import { Avatar, Badge, Card, Disclosure, Empty, Icon, PageHeader, Tile, rowCls } from "@/components/ui";
import { ExpenseForm, LeaseForm, PropertyForm, UnitsForm } from "@/components/forms";
import { formatRupiah, formatTanggalRingkas, todayJakarta } from "@/lib/billing";
import { isPlanExpired, orgPlan, PLANS, type PlanId } from "@/lib/plans";
import { PageFlash, type SP } from "../../../dashboard/flash";
import { adminCreateExpense, adminCreateLease, adminCreateProperty, adminCreateUnits } from "../../actions";

const CYCLE = { DAILY: "/hari", MONTHLY: "/bulan", YEARLY: "/tahun" } as const;
const ACTION_LABEL: Record<string, string> = { CREATE_PROPERTY: "Properti", CREATE_UNITS: "Kamar", CREATE_LEASE: "Penghuni", CREATE_EXPENSE: "Pengeluaran" };

export default async function ClientDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const today = todayJakarta();
  const org = await db.query.organizations.findFirst({ where: eq(organizations.id, id) });
  if (!org) notFound();

  const [owner, props, recentInvoices, recentExpenses, audit, [debt]] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.organizationId, id), orderBy: [asc(users.createdAt)] }),
    db.query.properties.findMany({
      where: eq(properties.organizationId, id),
      orderBy: asc(properties.createdAt),
      with: { units: { orderBy: (u, { asc }) => asc(u.name), with: { leases: { with: { occupant: true, extraCharges: true } } } } },
    }),
    db.query.invoices.findMany({ where: eq(invoices.organizationId, id), orderBy: [desc(invoices.dueDate)], limit: 10, with: { lease: { with: { occupant: true, unit: true } } } }),
    db.query.expenses.findMany({ where: eq(expenses.organizationId, id), orderBy: [desc(expenses.date), desc(expenses.createdAt)], limit: 8 }),
    db.query.adminAudit.findMany({ where: eq(adminAudit.organizationId, id), orderBy: [desc(adminAudit.createdAt)], limit: 15 }),
    db.select({ total: sum(invoices.total), n: count() }).from(invoices).where(and(eq(invoices.organizationId, id), eq(invoices.status, "UNPAID"), lte(invoices.dueDate, today))),
  ]);

  const plan = orgPlan(org, today);
  const expired = isPlanExpired(org, today);
  const allUnits = props.flatMap((p) => p.units.map((u) => ({ p, u })));
  const active = allUnits.flatMap(({ p, u }) => u.leases.filter((l) => l.status === "ACTIVE").map((l) => ({ p, u, l })));
  const vacant = allUnits.filter(({ u }) => !u.leases.some((l) => l.status === "ACTIVE"));
  const wa = owner?.phone ? `https://wa.me/${owner.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Halo ${owner.name}, ini tim HuniFlow. `)}` : null;

  return (
    <>
      <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><Icon name="back" className="size-4" /> Daftar klien</Link>
      <PageFlash searchParams={searchParams} />

      <div className="flex items-start gap-3 rounded-2xl border border-amber-300/60 bg-gradient-to-r from-amber-50 to-orange-50 p-4 text-sm text-amber-950">
        <Icon name="lock" className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <div>
          <div className="font-bold">Mode bantuan admin — {org.name}</div>
          <div className="text-amber-900/80">Data yang kamu input di sini tersimpan di akun klien ini dan tercatat di riwayat bantuan. Batas paket klien tetap berlaku.</div>
        </div>
      </div>

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {org.name}
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${expired ? "bg-rose-50 text-rose-700 ring-rose-600/20" : "bg-brand-50 text-brand-700 ring-brand-600/20"}`}>
              {plan.name}{expired && " (paket habis)"}
            </span>
          </span>
        }
        description={`${owner?.name ?? "-"} · ${owner?.email ?? "-"} · ${owner?.phone ?? "-"} · bergabung ${formatTanggalRingkas(org.createdAt.toISOString().slice(0, 10))}${org.plan !== "FREE" && org.planExpiresAt ? ` · ${PLANS[org.plan as PlanId]?.name ?? org.plan} s/d ${formatTanggalRingkas(org.planExpiresAt)}` : ""}`}
        actions={wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold shadow-sm hover:bg-slate-50"><Icon name="chat" className="size-4" /> Chat WA pemilik</a> : undefined}
      />

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Properti" value={`${props.length} / ${plan.maxProperties}`} />
        <Tile label="Kamar" value={`${allUnits.length} / ${plan.maxUnits}`} tone={allUnits.length / plan.maxUnits >= 0.8 ? "warn" : "default"} />
        <Tile label="Penghuni aktif" value={active.length} />
        <Tile label="Tunggakan" value={formatRupiah(Number(debt.total ?? 0))} tone={Number(debt.total ?? 0) > 0 ? "warn" : "muted"} />
      </dl>

      {/* Properti & kamar */}
      <Card title="Properti & kamar">
        <Disclosure label="Tambah properti untuk klien">
          <div className="rounded-2xl border border-slate-200 p-4"><PropertyForm action={adminCreateProperty} orgId={org.id} /></div>
        </Disclosure>
        {props.length === 0 ? (
          <div className="mt-4"><Empty>Klien belum punya properti. Tambahkan properti pertama untuk membantu mereka mulai.</Empty></div>
        ) : (
          <div className="mt-5 space-y-6">
            {props.map((p) => (
              <section key={p.id}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{p.name}</h3>
                  <span className="text-xs text-slate-500">{p.units.filter((u) => u.leases.some((l) => l.status === "ACTIVE")).length}/{p.units.length} terisi</span>
                </div>
                {p.units.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {p.units.map((u) => {
                      const l = u.leases.find((x) => x.status === "ACTIVE");
                      return (
                        <div key={u.id} className={`rounded-xl border px-3 py-2 text-sm ${l ? "border-brand-200 bg-brand-50" : "border-slate-200 bg-slate-50/50"}`}>
                          <div className="font-semibold">{u.name}</div>
                          <div className={`truncate text-xs ${l ? "text-slate-600" : "text-slate-400"}`}>{l ? l.occupant.name : "Kosong"}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="mt-3">
                  <Disclosure label={`Tambah kamar di ${p.name}`} defaultOpen={p.units.length === 0}>
                    <UnitsForm action={adminCreateUnits} propertyId={p.id} orgId={org.id} />
                  </Disclosure>
                </div>
              </section>
            ))}
          </div>
        )}
      </Card>

      {/* Penghuni */}
      <Card title={`Penghuni aktif (${active.length})`}>
        {vacant.length > 0 ? (
          <Disclosure label="Tambah penghuni untuk klien">
            <div className="rounded-2xl border border-slate-200 p-4">
              <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Penghuni baru akan ditagih sesuai jadwal otomatis klien, dan pesan WhatsApp bisa langsung terkirim ke nomor penghuni.</p>
              <LeaseForm action={adminCreateLease} vacant={vacant} orgId={org.id} />
            </div>
          </Disclosure>
        ) : (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">{allUnits.length === 0 ? "Tambahkan kamar dulu sebelum menambah penghuni." : "Semua kamar sudah terisi."}</p>
        )}
        {active.length === 0 ? (
          <div className="mt-4"><Empty>Belum ada penghuni aktif.</Empty></div>
        ) : (
          <ul className="mt-4 space-y-3">
            {active.map(({ p, u, l }) => (
              <li key={l.id} className={`text-sm ${rowCls}`}>
                <div className="flex items-center gap-3">
                  <Avatar name={l.occupant.name} />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{l.occupant.name}</div>
                    <div className="truncate text-slate-500">{u.name} · {p.name}</div>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Tile label="Sewa" value={`${formatRupiah(l.rentAmount)}${CYCLE[l.cycle]}`} />
                  <Tile label="Biaya tambahan" value={l.extraCharges.length ? l.extraCharges.map((c) => `${c.label} ${formatRupiah(c.amount)}`).join(", ") : "-"} tone={l.extraCharges.length ? "default" : "muted"} />
                  <Tile label="WhatsApp" value={l.occupant.phone} />
                  <Tile label="Tagihan berikutnya" value={formatTanggalRingkas(l.nextBillDate)} />
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Tagihan */}
      <Card title="Tagihan terbaru">
        {recentInvoices.length === 0 ? (
          <Empty>Belum ada tagihan.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {recentInvoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={i.lease.occupant.name} className="size-9 text-xs" />
                  <div className="min-w-0">
                    <div className="truncate font-medium">{i.lease.occupant.name} <span className="font-normal text-slate-500">· {i.lease.unit.name}</span></div>
                    <div className="text-xs text-slate-500">{i.number} · jatuh tempo {formatTanggalRingkas(i.dueDate)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3"><span className="font-bold tabular-nums">{formatRupiah(i.total)}</span><Badge status={i.status} /></div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Pengeluaran */}
      <Card title="Pengeluaran terbaru">
        <Disclosure label="Catat pengeluaran untuk klien">
          <div className="rounded-2xl border border-slate-200 p-4"><ExpenseForm action={adminCreateExpense} properties={props.map((p) => ({ id: p.id, name: p.name }))} orgId={org.id} /></div>
        </Disclosure>
        {recentExpenses.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {recentExpenses.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0"><span className="font-medium">{e.category}</span><span className="text-slate-500"> · {formatTanggalRingkas(e.date)}{e.note && ` · ${e.note}`}</span></div>
                <span className="font-bold tabular-nums">{formatRupiah(e.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Audit */}
      <Card title="Riwayat bantuan admin">
        {audit.length === 0 ? (
          <Empty>Belum ada input yang dilakukan admin untuk klien ini.</Empty>
        ) : (
          <ol className="relative space-y-4 border-l-2 border-slate-100 pl-5 text-sm">
            {audit.map((a) => (
              <li key={a.id} className="relative">
                <span className="absolute top-1.5 -left-[1.6rem] size-3 rounded-full bg-brand-600 ring-4 ring-white" />
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{ACTION_LABEL[a.action] ?? a.action}</span>
                  <span className="text-xs text-slate-400">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(a.createdAt)} WIB · {a.adminEmail}</span>
                </div>
                <div className="mt-0.5 text-slate-700">{a.detail}</div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
