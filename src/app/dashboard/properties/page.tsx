import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { properties } from "@/db/schema";
import { Button, Card, Disclosure, Empty, Field, FormActions, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { PropertyForm, UnitsForm } from "@/components/forms";
import { requireSession } from "@/lib/auth";
import { formatRupiah } from "@/lib/billing";
import { SearchBox } from "@/components/search-box";
import { matchesAll, parseQ } from "@/lib/search";
import { createProperty, createUnits, deleteUnit } from "../actions";
import { PageFlash, type SP } from "../flash";

const TYPE_LABEL = { KOS: "Kos", KONTRAKAN: "Kontrakan", PERUMAHAN: "Perumahan" } as const;

export default async function PropertiesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const q = parseQ((await searchParams).q);
  const list = await db.query.properties.findMany({
    where: eq(properties.organizationId, s.organizationId),
    orderBy: asc(properties.createdAt),
    with: { units: { with: { leases: { with: { occupant: true } } }, orderBy: (u, { asc }) => asc(u.name) } },
  });
  const isOwner = s.role === "OWNER";

  // Belum ada properti sama sekali: tampilkan satu langkah saja.
  if (list.length === 0) {
    return (
      <>
        <PageFlash searchParams={searchParams} />
        <PageHeader title="Properti & Kamar" description="Mulai dengan membuat properti pertama kamu." />
        <Card title="Langkah 1 dari 3 — Buat properti">
          <p className="mb-4 text-sm text-slate-600">
            Properti adalah satu lokasi kos atau kontrakan. Setelah ini kamu tinggal menambahkan kamar, lalu penghuni.
          </p>
          {isOwner ? <PropertyForm action={createProperty} /> : <Empty>Hanya pemilik yang dapat membuat properti.</Empty>}
        </Card>
      </>
    );
  }

  const totalUnits = list.reduce((a, p) => a + p.units.length, 0);

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Properti & Kamar" description={`${list.length} properti · ${totalUnits} kamar`} />

      {isOwner && (
        <Disclosure label="Tambah properti baru">
          <Card title="Properti baru">
            <PropertyForm action={createProperty} />
          </Card>
        </Disclosure>
      )}

      <SearchBox action="/dashboard/properties" q={q} placeholder="Cari properti, nomor kamar, atau nama penghuni" />
      {q && !list.some((p) => matchesAll(q, [p.name, p.address]) || p.units.some((u) => matchesAll(q, [u.name, u.leases.find((l) => l.status === "ACTIVE")?.occupant.name]))) && (
        <Card><Empty>Tidak ada properti, kamar, atau penghuni yang cocok dengan “{q}”.</Empty></Card>
      )}

      {list.map((p) => {
        const filled = p.units.filter((u) => u.leases.some((l) => l.status === "ACTIVE")).length;
        const propHit = matchesAll(q, [p.name, p.address]);
        const shown = q && !propHit ? p.units.filter((u) => matchesAll(q, [u.name, u.leases.find((l) => l.status === "ACTIVE")?.occupant.name])) : p.units;
        if (q && !propHit && shown.length === 0) return null;
        return (
          <Card
            key={p.id}
            title={<>{p.name} <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{TYPE_LABEL[p.type]}</span></>}
            actions={<span className="text-sm text-slate-500">{filled}/{p.units.length} terisi</span>}
          >
            {p.units.length === 0 ? (
              <Empty>Belum ada kamar di properti ini. Tambahkan di bawah.</Empty>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {shown.map((u) => {
                  const active = u.leases.find((l) => l.status === "ACTIVE");
                  return (
                    <div key={u.id} className={`rounded-xl border p-3 text-sm transition ${active ? "border-brand-200 bg-brand-50" : "border-slate-200 bg-slate-50/50"}`}>
                      <div className="font-semibold">{u.name}</div>
                      <div className={`truncate ${active ? "text-slate-700" : "text-slate-400"}`}>{active ? active.occupant.name : "Kosong"}</div>
                      <div className="text-xs text-slate-500">{formatRupiah(active?.rentAmount ?? u.defaultRent)}</div>
                      {!active && (
                        <form action={deleteUnit} className="mt-1">
                          <input type="hidden" name="unitId" value={u.id} />
                          <button className="cursor-pointer rounded-lg px-1.5 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50">Hapus</button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 border-t border-slate-100 pt-5">
              <Disclosure label={`Tambah kamar di ${p.name}`} defaultOpen={p.units.length === 0}>
                <UnitsForm action={createUnits} propertyId={p.id} />
              </Disclosure>
            </div>
          </Card>
        );
      })}
      {totalUnits > 0 && filled(list) === 0 && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">Kamar sudah siap. Langkah terakhir: tambahkan penghuni pertama.</p>
            <LinkButton href="/dashboard/occupants">Tambah penghuni</LinkButton>
          </div>
        </Card>
      )}
    </>
  );
}

function filled(list: { units: { leases: { status: string }[] }[] }[]) {
  return list.reduce((a, p) => a + p.units.filter((u) => u.leases.some((l) => l.status === "ACTIVE")).length, 0);
}
