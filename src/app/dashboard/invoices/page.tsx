import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { invoices } from "@/db/schema";
import { Avatar, Badge, Tile, rowCls, Button, Card, Empty, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { formatRupiah, formatTanggalRingkas, todayJakarta } from "@/lib/billing";
import { cancelInvoice, markPaidManual, resendInvoice, runBillingNow } from "../actions";
import { PageFlash, type SP } from "../flash";

const FILTERS = [
  ["UNPAID", "Belum bayar"],
  ["PAID", "Lunas"],
  ["ALL", "Semua"],
] as const;

export default async function InvoicesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const today = todayJakarta();
  const sp = await searchParams;
  const status = (["UNPAID", "PAID", "ALL"] as const).find((x) => x === sp.status) ?? "UNPAID";

  const list = await db.query.invoices.findMany({
    where: and(eq(invoices.organizationId, s.organizationId), status === "ALL" ? undefined : eq(invoices.status, status)),
    orderBy: [desc(invoices.dueDate)],
    limit: 200,
    with: { lease: { with: { occupant: true, unit: true } }, items: true },
  });

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Tagihan" description="Tagihan dibuat & dikirim otomatis via WhatsApp setiap hari pukul 08.00 (H-3 sebelum jatuh tempo)." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl bg-slate-200/60 p-1">
          {FILTERS.map(([v, label]) => (
            <Link
              key={v}
              href={`/dashboard/invoices?status=${v}`}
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

      <Card>
        {list.length === 0 ? (
          <Empty>{status === "UNPAID" ? "Tidak ada tagihan yang belum dibayar 🎉" : "Belum ada tagihan. Tagihan muncul otomatis setelah kamu menambahkan penghuni."}</Empty>
        ) : (
          <ul className="space-y-3">
            {list.map((i) => (
              <li key={i.id} className={`text-sm ${rowCls}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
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
    </>
  );
}
