import Link from "next/link";
import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { invoices, leases, occupants, units } from "@/db/schema";
import { Pagination } from "@/components/pagination";
import { SearchBox } from "@/components/search-box";
import { pageInfo, parsePage } from "@/lib/pagination";
import { likePattern, parseQ, phoneQuery } from "@/lib/search";
import { Avatar, Badge, Tile, rowCls, Button, Card, Empty, Icon, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatRupiah, formatTanggalRingkas, todayJakarta } from "@/lib/billing";
import { cancelInvoice, markPaidManual, resendInvoice, runBillingNow } from "../actions";
import { PageFlash, type SP } from "../flash";
import { bulkSendInvoices } from "../wa/actions";
import { PendingWaBanner } from "../wa/pending-banner";
import { BulkSelectAll } from "./bulk-select";

const FILTERS = [
  ["UNPAID", "Belum bayar"],
  ["PAID", "Lunas"],
  ["ALL", "Semua"],
] as const;

const PAGE_SIZE = 10;

export default async function InvoicesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const today = todayJakarta();
  const sp = await searchParams;
  const status = (["UNPAID", "PAID", "ALL"] as const).find((x) => x === sp.status) ?? "UNPAID";

  const q = parseQ(sp.q);
  const like = likePattern(q);
  const phone = phoneQuery(q);
  const leaseMatch = q
    ? or(
        ilike(invoices.number, like),
        inArray(
          invoices.leaseId,
          db
            .select({ id: leases.id })
            .from(leases)
            .innerJoin(occupants, eq(leases.occupantId, occupants.id))
            .innerJoin(units, eq(leases.unitId, units.id))
            .where(and(eq(occupants.organizationId, s.organizationId), or(ilike(occupants.name, like), ilike(units.name, like), phone ? ilike(occupants.phone, likePattern(phone)) : undefined))),
        ),
      )
    : undefined;

  const where = and(eq(invoices.organizationId, s.organizationId), status === "ALL" ? undefined : eq(invoices.status, status), leaseMatch);
  const [{ n: total }] = await db.select({ n: count() }).from(invoices).where(where);
  const pg = pageInfo(total, parsePage(sp.page), PAGE_SIZE);
  const list = await db.query.invoices.findMany({
    where,
    orderBy: [desc(invoices.dueDate), desc(invoices.createdAt)],
    limit: PAGE_SIZE,
    offset: pg.offset,
    with: { lease: { with: { occupant: true, unit: true } }, items: true },
  });
  const [{ n: unpaidTotal }] = await db
    .select({ n: count() })
    .from(invoices)
    .where(and(eq(invoices.organizationId, s.organizationId), eq(invoices.status, "UNPAID")));
  const showBulk = status !== "PAID" && list.some((i) => i.status === "UNPAID");
  const pageHref = (n: number) => `/dashboard/invoices?${new URLSearchParams({ status, ...(q ? { q } : {}), ...(n > 1 ? { page: String(n) } : {}) })}`;

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Tagihan" description="Tagihan dibuat & dikirim otomatis via WhatsApp setiap hari pukul 08.00 (H-3 sebelum jatuh tempo)." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl bg-slate-200/60 p-1">
          {FILTERS.map(([v, label]) => (
            <Link
              key={v}
              href={`/dashboard/invoices?${new URLSearchParams({ status: v, ...(q ? { q } : {}) })}`}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${status === v ? "bg-white text-brand-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        {s.role === "OWNER" && (
          <form action={runBillingNow} className="w-full sm:w-auto" title="Buat & kirim tagihan yang sudah masuk H-3 tanpa menunggu jadwal otomatis">
            <Button variant="secondary" type="submit" className="w-full sm:w-auto">Buat tagihan sekarang</Button>
          </form>
        )}
      </div>

      <PendingWaBanner organizationId={s.organizationId} />

      <SearchBox action="/dashboard/invoices" q={q} keep={{ status }} placeholder="Cari nama penghuni, kamar, nomor WA, atau no. tagihan" />
      {q && <p className="text-sm text-slate-500">{total} tagihan untuk “{q}” ({FILTERS.find(([v]) => v === status)?.[1].toLowerCase()})</p>}

      {showBulk && (
        <form id="bulk-wa" action={bulkSendInvoices} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <BulkSelectAll />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary" className="min-h-9 px-3">
              <Icon name="send" className="size-4" /> Kirim WA ke yang dipilih
            </Button>
            <Button type="submit" name="scope" value="all" className="min-h-9 px-3">
              <Icon name="send" className="size-4" /> Kirim ke semua belum bayar ({unpaidTotal})
            </Button>
          </div>
        </form>
      )}

      <Card>
        {list.length === 0 ? (
          <Empty>{q ? `Tidak ada tagihan yang cocok dengan “${q}”. Coba kata lain atau pilih filter Semua.` : status === "UNPAID" ? "Tidak ada tagihan yang belum dibayar 🎉" : "Belum ada tagihan. Tagihan muncul otomatis setelah kamu menambahkan penghuni."}</Empty>
        ) : (
          <ul className="space-y-3">
            {list.map((i) => (
              <li key={i.id} className={`text-sm ${rowCls}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {showBulk && i.status === "UNPAID" && (
                      <input type="checkbox" form="bulk-wa" name="invoiceIds" value={i.id} aria-label={`Pilih tagihan ${i.lease.occupant.name}`} className="size-5 shrink-0 accent-brand-600" />
                    )}
                    <Avatar name={i.lease.occupant.name} className="size-11" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate text-base font-semibold text-slate-900">{i.lease.occupant.name}</span>
                        <Badge status={i.status} />
                      </div>
                      <div className="truncate text-slate-500">{i.lease.unit.name} · {i.number}</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">Total</div>
                    <div className="text-lg font-extrabold tracking-tight tabular-nums text-slate-900">{formatRupiah(i.total)}</div>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Tile label="Periode" value={`${formatTanggalRingkas(i.periodStart)} – ${formatTanggalRingkas(i.periodEnd)}`} className="col-span-2 sm:col-span-1" />
                  <Tile label="Jatuh tempo" value={formatTanggalRingkas(i.dueDate)} tone={i.status === "UNPAID" && i.dueDate < today ? "warn" : "default"} />
                  <Tile label="Rincian" value={i.items.map((it) => `${it.label} ${formatRupiah(it.amount)}`).join(" + ")} className="col-span-2 sm:col-span-1" />
                </dl>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 [&_button]:min-h-9 [&_button]:px-3 [&>a]:min-h-9">
                  <Link href={`/pay/${i.publicToken}`} target="_blank" className="inline-flex items-center rounded-xl px-3 py-2 text-sm font-medium text-brand-800 hover:bg-brand-50">
                    Lihat link penghuni
                  </Link>
                  {i.status === "UNPAID" && (
                    <>
                      <form action={markPaidManual}>
                        <input type="hidden" name="invoiceId" value={i.id} />
                        <input type="hidden" name="method" value="CASH" />
                        <Button variant="secondary" type="submit">Lunas (tunai)</Button>
                      </form>
                      <form action={markPaidManual}>
                        <input type="hidden" name="invoiceId" value={i.id} />
                        <input type="hidden" name="method" value="TRANSFER" />
                        <Button variant="secondary" type="submit">Lunas (transfer)</Button>
                      </form>
                      <form action={resendInvoice}>
                        <input type="hidden" name="invoiceId" value={i.id} />
                        <Button variant="ghost" type="submit">Kirim ulang WA</Button>
                      </form>
                      {s.role === "OWNER" && (
                        <form action={cancelInvoice}>
                          <input type="hidden" name="invoiceId" value={i.id} />
                          <Button variant="ghost" type="submit" className="text-red-700">Batalkan</Button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Pagination info={pg} hrefFor={pageHref} noun="tagihan" />
    </>
  );
}
