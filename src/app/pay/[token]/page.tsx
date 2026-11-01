// Halaman publik untuk penghuni (tanpa login): rincian tagihan, tombol bayar, dan kuitansi.
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { invoices } from "@/db/schema";
import { Badge } from "@/components/ui";
import { formatRupiah, formatTanggal } from "@/lib/billing";
import { isGatewayEnabled } from "@/lib/payment";
import { ensureGatewayLink, markInvoicePaid } from "@/lib/services/invoices";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

const simulationAllowed = () => !isGatewayEnabled() && process.env.ALLOW_SIMULATED_PAYMENT === "true";

async function load(token: string) {
  return db.query.invoices.findFirst({
    where: eq(invoices.publicToken, token),
    with: { items: true, payments: true, organization: true, lease: { with: { occupant: true, unit: { with: { property: true } } } } },
  });
}

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await load(token);
  if (!inv) notFound();

  async function pay() {
    "use server";
    const fresh = await load(token);
    if (!fresh || fresh.status !== "UNPAID") redirect(`/pay/${token}`);
    const url = await ensureGatewayLink(fresh.id);
    if (url) redirect(url);
    if (simulationAllowed()) {
      await markInvoicePaid({ invoiceId: fresh.id, amount: fresh.total, method: "GATEWAY", gatewayRef: `SIM-${fresh.id}`, note: "simulasi" });
    }
    redirect(`/pay/${token}`);
  }

  const { lease } = inv;
  const payment = inv.payments[0];
  const canPay = inv.status === "UNPAID" && (isGatewayEnabled() || simulationAllowed());

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-card-hover)] sm:p-7">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-slate-500">{inv.organization.name}</div>
            <h1 className="text-lg font-semibold">{inv.status === "PAID" ? "Kuitansi" : "Tagihan"} {inv.number}</h1>
          </div>
          <Badge status={inv.status} />
        </div>

        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-slate-500">Penghuni</dt><dd className="text-right font-medium">{lease.occupant.name}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate-500">Kamar</dt><dd className="text-right font-medium">{lease.unit.name}, {lease.unit.property.name}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate-500">Periode</dt><dd className="text-right font-medium">{formatTanggal(inv.periodStart)} – {formatTanggal(inv.periodEnd)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate-500">Jatuh tempo</dt><dd className="text-right font-medium">{formatTanggal(inv.dueDate)}</dd></div>
        </dl>

        <ul className="mt-4 divide-y divide-slate-100 border-y border-slate-100 text-sm">
          {inv.items.map((it) => (
            <li key={it.id} className="flex justify-between py-2"><span>{it.label}</span><span>{formatRupiah(it.amount)}</span></li>
          ))}
        </ul>
        <div className="mt-4 flex items-center justify-between text-lg font-bold"><span>Total</span><span>{formatRupiah(inv.total)}</span></div>

        {inv.status === "PAID" && payment && (
          <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
            Lunas pada {new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(payment.paidAt)} WIB.
            Terima kasih!
          </p>
        )}
        {canPay && (
          <form action={pay} className="mt-5">
            <button className="min-h-12 w-full cursor-pointer rounded-xl bg-gradient-to-b from-brand-500 to-brand-600 py-3 font-semibold text-white shadow-[var(--shadow-pop)] transition hover:from-brand-600 hover:to-brand-700">
              {isGatewayEnabled() ? "Bayar sekarang (QRIS / VA / e-wallet)" : "Simulasi bayar (mode demo)"}
            </button>
          </form>
        )}
        {inv.status === "UNPAID" && !canPay && (
          <p className="mt-4 text-sm text-slate-600">Silakan hubungi pemilik kos untuk cara pembayaran.</p>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-slate-400">Dikirim via HuniFlow</p>
    </main>
  );
}
