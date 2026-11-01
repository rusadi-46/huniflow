import Link from "next/link";
import { FloatingWhatsApp } from "@/components/floating-whatsapp";
import { JsonLd } from "@/components/json-ld";
import { PricingCards } from "@/components/pricing";
import { Icon, Logo, type IconName } from "@/components/ui";
import { FAQ } from "@/lib/faq";
import { PLAN_ORDER, PLANS } from "@/lib/plans";
import { landingWaUrl, LANDING_WA, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const points: [IconName, string, string][] = [
  ["send", "Tagihan otomatis via WhatsApp", "Dikirim H-3 setiap periode, lengkap dengan link bayar. Penghuni tidak perlu install aplikasi."],
  ["check", "Bayar QRIS, tercatat sendiri", "Begitu penghuni bayar, status lunas dan kuitansi terkirim otomatis. Tak perlu cek mutasi."],
  ["clock", "Pengingat sopan & konsisten", "Hari H, H+3, H+7, H+14, atau atur sendiri jadwalnya. Tidak ada lagi rasa sungkan menagih."],
  ["trend", "Pembukuan & laba bersih", "Catat pengeluaran per kategori dan lihat laba bersih bulanan dalam satu dashboard."],
  ["chat", "Log pengiriman WhatsApp", "Lihat pesan yang terkirim atau gagal, lengkap dengan penyebab dan tombol kirim ulang."],
  ["wallet", "Tanpa komisi", "Harga langganan tetap. Uang sewa langsung ke rekening kamu, data penghuni sepenuhnya milikmu."],
];

const steps = [
  ["1", "Tambah kamar & penghuni", "Buat properti, daftar kamar sekaligus (mis. 1-10), lalu isi data penghuni dan harga sewa."],
  ["2", "HuniFlow menagih otomatis", "Tagihan dan pengingat WhatsApp terkirim sesuai jadwal, berisi link bayar untuk penghuni."],
  ["3", "Uang masuk, tercatat sendiri", "Penghuni bayar via QRIS/VA. Status lunas, kuitansi, dan laporan terisi otomatis."],
];

const jsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/opengraph-image`,
    description: SITE_DESCRIPTION,
    contactPoint: { "@type": "ContactPoint", telephone: `+${LANDING_WA}`, contactType: "customer support", availableLanguage: "id" },
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: "id-ID",
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "id-ID",
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    offers: PLAN_ORDER.map((id) => ({
      "@type": "Offer",
      name: `Paket ${PLANS[id].name}`,
      price: PLANS[id].priceMonthly,
      priceCurrency: "IDR",
      url: `${SITE_URL}/harga`,
      description: PLANS[id].highlights.join("; "),
    })),
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <JsonLd data={jsonLd} />
      <header className="flex items-center justify-between py-5">
        <Logo className="text-lg" />
        <nav aria-label="Navigasi utama" className="flex items-center gap-1 sm:gap-2">
          <Link href="/harga" className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Harga</Link>
          <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Masuk</Link>
          <Link href="/register" className="hidden rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 sm:inline-block">Daftar gratis</Link>
        </nav>
      </header>

      <main>
        <section className="grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 ring-1 ring-inset ring-brand-200">
              <Icon name="check" className="size-3.5" /> Gratis untuk 5 kamar pertama
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
              Tagih semua penghuni kos <span className="bg-gradient-to-r from-brand-600 to-violet-500 bg-clip-text text-transparent">otomatis lewat WhatsApp.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-slate-600">
              HuniFlow mengirim tagihan, pengingat, dan kuitansi ke penghuni kos atau kontrakan kamu. Uang masuk tercatat sendiri, tanpa komisi, tanpa penghuni harus install aplikasi.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/register" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-gradient-to-b from-brand-500 to-brand-600 px-6 font-semibold text-white shadow-[var(--shadow-pop)] transition hover:from-brand-600 hover:to-brand-700">
                Coba gratis — 5 kamar
              </Link>
              <Link href="/harga" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-200 bg-white px-6 font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50">
                Lihat harga
              </Link>
            </div>
          </div>

          {/* Contoh pesan WhatsApp */}
          <div className="mx-auto w-full max-w-sm rounded-3xl border border-slate-200/70 bg-white p-4 shadow-[var(--shadow-card-hover)]" aria-hidden>
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <span className="grid size-9 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="send" className="size-4" /></span>
              <div className="text-sm"><div className="font-semibold">Kos Melati</div><div className="text-xs text-slate-500">via HuniFlow</div></div>
            </div>
            <div className="mt-3 rounded-2xl rounded-tl-sm bg-emerald-50 p-3 text-sm leading-relaxed text-slate-800">
              Halo Budi 👋 tagihan kamar <b>A3</b> periode Mei sebesar <b>Rp 850.000</b> jatuh tempo 5 Mei.
              <div className="mt-2 rounded-lg bg-white px-3 py-2 text-center font-medium text-brand-700 ring-1 ring-emerald-100">Bayar via QRIS →</div>
            </div>
            <div className="mt-2 ml-auto w-fit rounded-2xl rounded-tr-sm bg-slate-100 px-3 py-2 text-sm text-slate-700">Sudah dibayar ya 🙏</div>
            <div className="mt-2 rounded-2xl rounded-tl-sm bg-emerald-50 p-3 text-sm text-slate-800">✅ Pembayaran diterima. Kuitansi terlampir.</div>
          </div>
        </section>

        <section aria-labelledby="cara-kerja" className="py-10">
          <h2 id="cara-kerja" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Cara kerja HuniFlow</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {steps.map(([n, t, d]) => (
              <li key={n} className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-[var(--shadow-card)]">
                <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-violet-600 text-sm font-bold text-white">{n}</span>
                <h3 className="mt-4 font-semibold text-slate-900">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="fitur" className="py-10">
          <h2 id="fitur" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Semua yang dibutuhkan pemilik kos</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {points.map(([icon, t, d]) => (
              <div key={t} className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]">
                <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-50 to-violet-100 text-brand-600"><Icon name={icon} /></span>
                <h3 className="mt-4 font-semibold text-slate-900">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="harga" className="py-10">
          <h2 id="harga" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Harga sederhana, tanpa komisi</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-slate-600">Mulai gratis. Upgrade saat kosmu bertambah.</p>
          <div className="mt-10">
            <PricingCards cta={(id) => (id === "FREE" ? { href: "/register", label: "Mulai gratis" } : { href: "/register", label: `Coba paket ${PLANS[id].name}` })} />
          </div>
        </section>

        <section aria-labelledby="faq" className="mx-auto max-w-3xl py-10">
          <h2 id="faq" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">Pertanyaan yang sering diajukan</h2>
          <div className="mt-8 space-y-3">
            {FAQ.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-slate-200/70 bg-white px-5 py-4 shadow-[var(--shadow-card)]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <Icon name="plus" className="size-5 text-slate-400 transition-transform group-open:rotate-45" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="my-10 rounded-3xl bg-gradient-to-br from-brand-700 to-violet-700 px-6 py-12 text-center text-white shadow-[var(--shadow-card-hover)]">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Berhenti menagih manual hari ini</h2>
          <p className="mx-auto mt-2 max-w-md text-white/80">Daftar dalam 1 menit. Gratis untuk 5 kamar, tanpa kartu kredit.</p>
          <Link href="/register" className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-6 font-semibold text-brand-800 shadow-lg transition hover:bg-brand-50">Daftar gratis</Link>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-6 text-xs text-slate-400">
        <span>© {new Date().getFullYear()} HuniFlow. Aplikasi penagihan kos & kontrakan.</span>
        <nav aria-label="Footer" className="flex gap-4"><Link href="/harga" className="hover:text-slate-600">Harga</Link><Link href="/login" className="hover:text-slate-600">Masuk</Link><Link href="/llms.txt" className="hover:text-slate-600">llms.txt</Link></nav>
      </footer>
      <FloatingWhatsApp href={landingWaUrl("Halo HuniFlow, saya tertarik dengan aplikasinya dan ingin bertanya.")} />
    </div>
  );
}
