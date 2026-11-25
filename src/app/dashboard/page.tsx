import Link from "next/link";
import { and, count, eq, gte, lt, lte, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { expenses, invoices, leases, occupants, payments, properties, units } from "@/db/schema";
import { Avatar, Badge, Card, Empty, Icon, PageHeader, Stat, rowCls } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { addDaysStr, daysBetween, formatRupiah, formatTanggal, todayJakarta } from "@/lib/billing";
import { PageFlash, type SP } from "./flash";
import { PendingWaBanner } from "./wa/pending-banner";

const OVERDUE_PREVIEW = 5;

export default async function DashboardHome({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const org = s.organizationId;
  const today = todayJakarta();
  const monthStart = today.slice(0, 8) + "01";
  const nextMonth = addDaysStr(monthStart, 32).slice(0, 8) + "01";

  // Semua query independen -> jalankan paralel (satu round-trip, bukan lima berurutan).
  const [[unitAgg], [{ n: propertyCount }], [income], [spent], overdue] = await Promise.all([
    db
      .select({
        total: count(),
        occupied: sql<number>`count(*) filter (where exists (select 1 from ${leases} where ${leases.unitId} = ${units.id} and ${leases.status} = 'ACTIVE'))`,
      })
      .from(units)
      .innerJoin(properties, eq(units.propertyId, properties.id))
      .where(eq(properties.organizationId, org)),
    db.select({ n: count() }).from(properties).where(eq(properties.organizationId, org)),
    // Pemasukan bulan ini = pembayaran yang diterima bulan ini (WIB)
    db
      .select({ total: sum(payments.amount) })
      .from(payments)
      .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
      .where(
        and(
          eq(invoices.organizationId, org),
          gte(sql`(${payments.paidAt} at time zone 'Asia/Jakarta')::date`, monthStart),
          lt(sql`(${payments.paidAt} at time zone 'Asia/Jakarta')::date`, nextMonth),
        ),
      ),
    db
      .select({ total: sum(expenses.amount) })
      .from(expenses)
      .where(and(eq(expenses.organizationId, org), gte(expenses.date, monthStart), lt(expenses.date, nextMonth))),
    db
      .select({
        id: invoices.id,
        number: invoices.number,
        total: invoices.total,
        dueDate: invoices.dueDate,
        status: invoices.status,
        occupant: occupants.name,
        unit: units.name,
      })
      .from(invoices)
      .innerJoin(leases, eq(invoices.leaseId, leases.id))
      .innerJoin(occupants, eq(leases.occupantId, occupants.id))
      .innerJoin(units, eq(leases.unitId, units.id))
      .where(and(eq(invoices.organizationId, org), eq(invoices.status, "UNPAID"), lte(invoices.dueDate, today)))
      .orderBy(invoices.dueDate),
  ]);
  const totalUnits = Number(unitAgg.total);
  const occupied = Number(unitAgg.occupied);

  const incomeN = Number(income.total ?? 0);
  const spentN = Number(spent.total ?? 0);
  const overdueTotal = overdue.reduce((a, i) => a + i.total, 0);

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PendingWaBanner organizationId={org} />
      <PageHeader title={`Halo, ${s.name} 👋`} description="Ringkasan kos kamu hari ini." />

      {occupied === 0 && (
        <Card title="Mulai dalam 3 langkah">
          <ol className="space-y-2">
            {[
              ["Buat properti", "Lokasi kos / kontrakan kamu", propertyCount > 0, "/dashboard/properties"],
              ["Tambah kamar", "Nomor kamar & harga sewa", totalUnits > 0, "/dashboard/properties"],
              ["Tambah penghuni", "Tagihan WhatsApp terkirim otomatis", occupied > 0, "/dashboard/occupants"],
            ].map(([t, d, done, href], idx, all) => {
              const current = !done && all.slice(0, idx).every((x) => x[2]);
              return (
                <li key={t as string}>
                  <Link
                    href={href as string}
                    className={`flex items-center gap-3 rounded-xl border p-3 transition ${current ? "border-brand-200 bg-brand-50 shadow-[var(--shadow-card)]" : "border-slate-200 hover:bg-slate-50"} ${done ? "opacity-70" : ""}`}
                  >
                    <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-emerald-500 text-white" : current ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"}`}>
                      {done ? <Icon name="check" className="size-4" /> : idx + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-semibold ${done ? "line-through" : ""}`}>{t as string}</span>
                      <span className="block text-xs text-slate-500">{d as string}</span>
                    </span>
                    {current && <span className="text-sm font-semibold text-brand-700">Mulai →</span>}
                  </Link>
                </li>
              );
            })}
          </ol>
        </Card>
      )}
      {totalUnits > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <Stat icon="bed" label="Kamar terisi" value={`${occupied}/${totalUnits}`} />
          <Stat icon="alert" label="Menunggak" value={formatRupiah(overdueTotal)} tone={overdueTotal > 0 ? "warn" : "default"} />
          <Stat icon="wallet" label="Masuk bulan ini" value={formatRupiah(incomeN)} tone="good" />
          <Stat icon="trend" label="Laba bersih bulan ini" value={formatRupiah(incomeN - spentN)} />
        </div>
      )}

      <Card title={`Belum bayar (${overdue.length})`} actions={<Link href="/dashboard/invoices" className="text-sm font-medium text-brand-700 hover:underline">Semua tagihan →</Link>}>
        {overdue.length === 0 ? (
          <Empty>Semua penghuni sudah bayar 🎉</Empty>
        ) : (
          <ul className="space-y-2.5">
            {overdue.slice(0, OVERDUE_PREVIEW).map((i) => {
              const late = daysBetween(i.dueDate, today);
              return (
                <li key={i.id} className={`flex items-center gap-3 text-sm ${rowCls}`}>
                  <Avatar name={i.occupant} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{i.occupant} <span className="font-normal text-slate-500">· {i.unit}</span></div>
                    <div className="text-slate-500">
                      Jatuh tempo {formatTanggal(i.dueDate)}{late > 0 && <span className="font-medium text-rose-600"> · telat {late} hari</span>}
                    </div>
                  </div>
                  <div className="shrink-0 space-y-1 text-right">
                    <div className="font-semibold">{formatRupiah(i.total)}</div>
                    <Badge status={i.status} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {overdue.length > OVERDUE_PREVIEW && (
          <Link href="/dashboard/invoices?status=UNPAID" className="mt-4 flex min-h-11 items-center justify-center rounded-xl border border-slate-200 text-sm font-semibold text-brand-700 transition hover:bg-brand-50">
            Lihat {overdue.length - OVERDUE_PREVIEW} lainnya di Tagihan →
          </Link>
        )}
      </Card>
    </>
  );
}
