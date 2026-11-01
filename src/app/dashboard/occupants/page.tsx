import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { properties } from "@/db/schema";
import { Avatar, Tile, rowCls, Button, Card, Disclosure, Empty, Field, FormActions, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { LeaseForm } from "@/components/forms";
import { requireSession } from "@/lib/auth";
import { formatRupiah, formatTanggalRingkas } from "@/lib/billing";
import { createLease, endLease } from "../actions";
import { PageFlash, type SP } from "../flash";

const CYCLE = { DAILY: "/hari", MONTHLY: "/bulan", YEARLY: "/tahun" } as const;


export default async function OccupantsPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const props = await db.query.properties.findMany({
    where: eq(properties.organizationId, s.organizationId),
    orderBy: asc(properties.createdAt),
    with: {
      units: {
        orderBy: (u, { asc }) => asc(u.name),
        with: { leases: { with: { occupant: true, extraCharges: true } } },
      },
    },
  });

  const rows = props.flatMap((p) =>
    p.units.flatMap((u) => u.leases.filter((l) => l.status === "ACTIVE").map((l) => ({ p, u, l }))),
  );
  const vacant = props.flatMap((p) => p.units.filter((u) => !u.leases.some((l) => l.status === "ACTIVE")).map((u) => ({ p, u })));

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Penghuni" description={`${rows.length} penghuni aktif · ${vacant.length} kamar kosong`} />
      {vacant.length > 0 && (
        <Disclosure label="Tambah penghuni baru" defaultOpen={rows.length === 0}>
          <Card title="Penghuni baru">
            <LeaseForm action={createLease} vacant={vacant} />
          </Card>
        </Disclosure>
      )}
      {vacant.length === 0 && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">{props.some((p) => p.units.length > 0) ? "Semua kamar sudah terisi. Tambah kamar baru untuk menerima penghuni." : "Belum ada kamar. Buat properti dan kamar dulu sebelum menambah penghuni."}</p>
            <LinkButton href="/dashboard/properties">Ke Properti & Kamar</LinkButton>
          </div>
        </Card>
      )}
      <Card title={`Penghuni aktif (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>Belum ada penghuni. Tagihan WhatsApp akan terkirim otomatis setelah kamu menambahkan penghuni.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map(({ p, u, l }) => (
              <li key={l.id} className={`text-sm ${rowCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={l.occupant.name} className="size-11" />
                    <div className="min-w-0">
                      <div className="truncate text-base font-semibold text-slate-900">{l.occupant.name}</div>
                      <div className="truncate text-slate-500">{u.name} · {p.name}</div>
                    </div>
                  </div>
                  <form action={endLease} className="w-full sm:w-auto">
                    <input type="hidden" name="leaseId" value={l.id} />
                    <Button variant="secondary" type="submit" className="w-full sm:w-auto">Keluar</Button>
                  </form>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Tile label="Sewa" value={`${formatRupiah(l.rentAmount)}${CYCLE[l.cycle]}`} tone="good" />
                  <Tile label="Biaya tambahan" value={l.extraCharges.length ? l.extraCharges.map((c) => `${c.label} ${formatRupiah(c.amount)}`).join(", ") : "-"} tone={l.extraCharges.length ? "default" : "muted"} />
                  <Tile label="WhatsApp" value={l.occupant.phone} />
                  <Tile label="Tagihan berikutnya" value={formatTanggalRingkas(l.nextBillDate)} />
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Card>

    </>
  );
}
