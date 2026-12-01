import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { properties } from "@/db/schema";
import { Avatar, Tile, rowCls, Button, Card, Disclosure, Empty, Field, FormActions, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { LeaseForm } from "@/components/forms";
import { requireSession } from "@/lib/auth";
import { formatRupiah, formatTanggalRingkas } from "@/lib/billing";
import { Pagination } from "@/components/pagination";
import { SearchBox } from "@/components/search-box";
import { pageInfo, parsePage } from "@/lib/pagination";
import { matchesAll, parseQ } from "@/lib/search";
import { isInvalidNumber } from "@/lib/wa-rules";
import { clearInvalidNumber, createLease, endLease, updateOccupantPhone } from "../actions";
import { PageFlash, type SP } from "../flash";

const PAGE_SIZE = 10;
const CYCLE = { DAILY: "/hari", MONTHLY: "/bulan", YEARLY: "/tahun" } as const;


export default async function OccupantsPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const sp = await searchParams;
  const q = parseQ(sp.q);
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

  const allRows = props.flatMap((p) =>
    p.units.flatMap((u) => u.leases.filter((l) => l.status === "ACTIVE").map((l) => ({ p, u, l }))),
  );
  const rows = allRows.filter(({ p, u, l }) => matchesAll(q, [l.occupant.name, l.occupant.phone, u.name, p.name]));
  const pg = pageInfo(rows.length, parsePage(sp.page), PAGE_SIZE);
  const pageRows = rows.slice(pg.offset, pg.offset + PAGE_SIZE);
  const vacant = props.flatMap((p) => p.units.filter((u) => !u.leases.some((l) => l.status === "ACTIVE")).map((u) => ({ p, u })));

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Penghuni" description={`${allRows.length} penghuni aktif · ${vacant.length} kamar kosong`} />
      {vacant.length > 0 && (
        <Disclosure label="Tambah penghuni baru" defaultOpen={allRows.length === 0}>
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
      {allRows.length > 0 && <SearchBox action="/dashboard/occupants" q={q} placeholder="Cari nama, kamar, properti, atau nomor WA" />}
      <Card title={q ? `Hasil untuk “${q}” (${rows.length} dari ${allRows.length})` : `Penghuni aktif (${rows.length})`}>
        {rows.length === 0 ? (
          <Empty>{q ? `Tidak ada penghuni yang cocok dengan “${q}”.` : "Belum ada penghuni. Tagihan WhatsApp akan terkirim otomatis setelah kamu menambahkan penghuni."}</Empty>
        ) : (
          <ul className="space-y-3">
            {pageRows.map(({ p, u, l }) => (
              <li key={l.id} className={`text-sm ${rowCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={l.occupant.name} className="size-11" />
                    <div className="min-w-0">
                      <div className="truncate text-base font-semibold text-slate-900">{l.occupant.name}</div>
                      {isInvalidNumber(l.occupant) && (
                        <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-600/20 ring-inset">Nomor tidak valid</span>
                      )}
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
                  <Tile label="WhatsApp" value={l.occupant.phone} tone={isInvalidNumber(l.occupant) ? "warn" : "default"} />
                  <Tile label="Tagihan berikutnya" value={formatTanggalRingkas(l.nextBillDate)} />
                </dl>
                {isInvalidNumber(l.occupant) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2 text-rose-800">
                    <span>Nomor ini tidak terdaftar di WhatsApp. Pesan tidak dikirim sampai nomornya diperbaiki.</span>
                    <form action={clearInvalidNumber}>
                      <input type="hidden" name="occupantId" value={l.occupant.id} />
                      <Button type="submit" variant="secondary" className="min-h-9 px-3">Nomor sudah benar</Button>
                    </form>
                  </div>
                )}
                <details className="mt-3" open={isInvalidNumber(l.occupant)}>
                  <summary className="cursor-pointer text-sm font-medium text-brand-700">Ubah nomor WhatsApp</summary>
                  <form action={updateOccupantPhone} className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <input type="hidden" name="occupantId" value={l.occupant.id} />
                    <Field label={`Nomor baru ${l.occupant.name}`}><Input name="phone" type="tel" required placeholder="0812…" autoComplete="off" /></Field>
                    <Button type="submit" className="w-full sm:w-auto">Simpan nomor</Button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Pagination info={pg} hrefFor={(n) => `/dashboard/occupants?${new URLSearchParams({ ...(q ? { q } : {}), ...(n > 1 ? { page: String(n) } : {}) })}`} noun="penghuni" />
    </>
  );
}
