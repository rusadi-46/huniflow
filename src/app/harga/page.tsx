import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { PricingCards } from "@/components/pricing";
import { Icon, Logo } from "@/components/ui";
import { formatRupiah } from "@/lib/billing";
import { PLAN_ORDER, PLANS } from "@/lib/plans";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Harga — Gratis untuk 5 kamar",
  description: `Harga HuniFlow: Gratis untuk 5 kamar, Mulai ${formatRupiah(PLANS.STARTER.priceMonthly)}/bulan untuk 20 kamar, Pro ${formatRupiah(PLANS.PRO.priceMonthly)}/bulan untuk 100 kamar. Tanpa komisi dari uang sewa.`,
  alternates: { canonical: "/harga" },
};

const rows: [string, (id: (typeof PLAN_ORDER)[number]) => string][] = [
  ["Properti", (id) => String(PLANS[id].maxProperties)],
  ["Kamar", (id) => String(PLANS[id].maxUnits)],
  ["Tagihan, pengingat & kuitansi WhatsApp otomatis", () => "✓"],
  ["Halaman bayar penghuni (QRIS/VA)", () => "✓"],
  ["Pengeluaran & laba bersih", () => "✓"],
  ["Atur jadwal pengiriman sendiri", (id) => (PLANS[id].customSchedule ? "✓" : "Jadwal standar")],
  ["Riwayat log WhatsApp", (id) => `${PLANS[id].waLogDays} hari`],
  ["Rentang laporan pengeluaran", (id) => `${PLANS[id].reportDays} hari`],
];

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Product",
          name: `${SITE_NAME} — aplikasi penagihan kos otomatis`,
          url: `${SITE_URL}/harga`,
          offers: PLAN_ORDER.map((id) => ({ "@type": "Offer", name: `Paket ${PLANS[id].name}`, price: PLANS[id].priceMonthly, priceCurrency: "IDR", url: `${SITE_URL}/harga` })),
        }}
      />
      <header className="flex items-center justify-between py-5">
        <Link href="/"><Logo className="text-lg" /></Link>
        <nav className="flex items-center gap-2"><Link href="/login" className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Masuk</Link></nav>
      </header>
      <main className="py-10">
        <h1 className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Harga HuniFlow</h1>
        <p className="mx-auto mt-3 max-w-xl text-center text-slate-600">Mulai gratis untuk 5 kamar. Bayar tahunan hemat setara 2 bulan. Tanpa komisi dari uang sewa kamu.</p>
        <div className="mt-12">
          <PricingCards cta={(id) => (id === "FREE" ? { href: "/register", label: "Mulai gratis" } : { href: "/register", label: `Coba paket ${PLANS[id].name}` })} />
        </div>

        <section aria-labelledby="bandingkan" className="mt-16">
          <h2 id="bandingkan" className="text-xl font-bold tracking-tight">Bandingkan paket</h2>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/70 bg-white shadow-[var(--shadow-card)]">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70">
                  <th scope="col" className="px-4 py-3 font-semibold text-slate-500">Fitur</th>
                  {PLAN_ORDER.map((id) => <th key={id} scope="col" className="px-4 py-3 font-bold text-slate-900">{PLANS[id].name}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(([label, f]) => (
                  <tr key={label}>
                    <th scope="row" className="px-4 py-3 font-medium text-slate-700">{label}</th>
                    {PLAN_ORDER.map((id) => {
                      const v = f(id);
                      return <td key={id} className="px-4 py-3 text-slate-700">{v === "✓" ? <Icon name="check" className="size-4 text-emerald-600" /> : v}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <p className="mt-10 text-center text-sm text-slate-500">Butuh lebih dari 100 kamar? Hubungi kami setelah mendaftar. <Link href="/register" className="font-semibold text-brand-700 hover:underline">Daftar gratis →</Link></p>
      </main>
    </div>
  );
}
