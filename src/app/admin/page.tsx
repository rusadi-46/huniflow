import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { planRequests } from "@/db/schema";
import { Avatar, Button, Card, Empty, Field, Icon, Input, PageHeader, Select, Stat, Tile, rowCls } from "@/components/ui";
import { formatRupiah, formatTanggal, formatTanggalRingkas, todayJakarta } from "@/lib/billing";
import { isPlanExpired, orgPlan, PLAN_ORDER, PLANS, type PlanId } from "@/lib/plans";
import { adminEmails } from "@/lib/admin";
import { PageFlash, type SP } from "../dashboard/flash";
import { approveRequest, rejectRequest, setOrgPlan } from "./actions";

type Row = {
  id: string;
  name: string;
  plan: string;
  expires: string | null;
  joined: string;
  owner_name: string | null;
  owner_email: string | null;
  owner_phone: string | null;
  properties: number;
  units: number;
  active_leases: number;
  invoices: number;
  last_wa: string | null;
};

const FILTERS = [
  ["ALL", "Semua"],
  ["FREE", "Gratis"],
  ["PAID", "Berbayar"],
  ["NEAR", "Hampir penuh"],
  ["EXPIRED", "Kedaluwarsa"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const PAGE = 25;

const waLink = (phone: string | null, text: string) => (phone ? `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}` : null);

const fmtShort = formatTanggalRingkas;

function PlanBadge({ plan, expired }: { plan: string; expired: boolean }) {
  const eff = expired ? "FREE" : plan;
  const cls = eff === "PRO" ? "bg-violet-50 text-violet-700 ring-violet-600/20" : eff === "STARTER" ? "bg-brand-50 text-brand-700 ring-brand-600/20" : "bg-slate-100 text-slate-600 ring-slate-500/20";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${cls}`}>
      {PLANS[eff as PlanId]?.name ?? eff}{expired && " (habis)"}
    </span>
  );
}

function PlanForm({ row, returnTo }: { row: Row; returnTo: string }) {
  return (
    <form action={setOrgPlan} className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-100 sm:grid-cols-[1fr_6rem_auto] sm:items-end">
      <input type="hidden" name="organizationId" value={row.id} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <Field label="Paket">
        <Select name="plan" defaultValue={row.plan}>{PLAN_ORDER.map((p) => <option key={p} value={p}>{PLANS[p].name}</option>)}</Select>
      </Field>
      <Field label="Tambah bulan"><Input name="months" type="number" min={0} max={36} defaultValue={0} /></Field>
      <Button type="submit" variant="secondary">Simpan</Button>
    </form>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const today = todayJakarta();
  const filter = (FILTERS.find(([v]) => v === sp.filter)?.[0] ?? "ALL") as Filter;
  const q = sp.q?.trim().toLowerCase().slice(0, 60) ?? "";
  const limit = Math.min(Math.max(Number(sp.limit) || PAGE, PAGE), 500);

  const [rows, requests] = await Promise.all([
    db.execute<Row>(sql`
      select o.id, o.name, o.plan,
        to_char(o.plan_expires_at, 'YYYY-MM-DD') as expires,
        to_char(o.created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') as joined,
        u.name as owner_name, u.email as owner_email, u.phone as owner_phone,
        (select count(*) from properties p where p.organization_id = o.id)::int as properties,
        (select count(*) from units un join properties p on p.id = un.property_id where p.organization_id = o.id)::int as units,
        (select count(*) from leases l join units un on un.id = l.unit_id join properties p on p.id = un.property_id where p.organization_id = o.id and l.status = 'ACTIVE')::int as active_leases,
        (select count(*) from invoices i where i.organization_id = o.id)::int as invoices,
        (select to_char(max(m.created_at) at time zone 'Asia/Jakarta', 'YYYY-MM-DD') from message_logs m where m.organization_id = o.id) as last_wa
      from organizations o
      left join lateral (select name, email, phone from users where organization_id = o.id order by created_at limit 1) u on true
      order by o.created_at desc
      limit 2000
    `),
    db.query.planRequests.findMany({ orderBy: [desc(planRequests.createdAt)], limit: 60, with: { organization: true } }),
  ]);
  // Akun admin (pemilik aplikasi) bukan pelanggan: sembunyikan dari statistik & daftar.
  const admins = new Set(adminEmails());
  const all = [...rows].filter((r) => !(r.owner_email && admins.has(r.owner_email.toLowerCase())));
  const byOrg = new Map(all.map((r) => [r.id, r]));

  const enriched = all.map((r) => {
    const expired = isPlanExpired({ plan: r.plan, planExpiresAt: r.expires }, today);
    const eff = orgPlan({ plan: r.plan, planExpiresAt: r.expires }, today);
    return { r, expired, eff, near: r.units / eff.maxUnits >= 0.8 };
  });
  const paidActive = enriched.filter((e) => e.eff.id !== "FREE");
  const pending = requests.filter((x) => x.status === "PENDING");
  const history = requests.filter((x) => x.status !== "PENDING").slice(0, 10);

  const visible = enriched.filter((e) => {
    if (filter === "FREE" && e.eff.id !== "FREE") return false;
    if (filter === "PAID" && e.eff.id === "FREE") return false;
    if (filter === "NEAR" && !(e.near && e.eff.id === "FREE")) return false;
    if (filter === "EXPIRED" && !e.expired) return false;
    if (q && !`${e.r.name} ${e.r.owner_name} ${e.r.owner_email} ${e.r.owner_phone}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const shown = visible.slice(0, limit);
  const mrr = paidActive.reduce((a, e) => a + e.eff.priceMonthly, 0);
  const href = (f: Filter, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    if (f !== "ALL") p.set("filter", f);
    if (q) p.set("q", q);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `/admin${p.size ? `?${p}` : ""}`;
  };
  const returnTo = href(filter, limit > PAGE ? { limit: String(limit) } : {});

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Admin HuniFlow" description="Pantau pengguna, pengajuan upgrade, dan paket yang berlaku." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
        <Stat icon="building" label="Total usaha" value={all.length} />
        <Stat icon="users" label="Pengguna gratis" value={enriched.length - paidActive.length} />
        <Stat icon="crown" label="Berbayar aktif" value={paidActive.length} tone="good" />
        <Stat icon="clock" label="Pengajuan menunggu" value={pending.length} tone={pending.length ? "warn" : "default"} />
        <Stat icon="wallet" label="Perkiraan MRR" value={formatRupiah(mrr)} hint="harga bulanan paket aktif" />
      </div>

      <Card title={`Pengajuan upgrade (${pending.length} menunggu)`}>
        {pending.length === 0 ? (
          <Empty>Tidak ada pengajuan yang menunggu.</Empty>
        ) : (
          <ul className="space-y-3">
            {pending.map((r) => {
              const o = byOrg.get(r.organizationId);
              const wa = waLink(o?.owner_phone ?? null, `Halo ${o?.owner_name ?? ""}, terima kasih sudah mengajukan paket ${PLANS[r.requestedPlan as PlanId]?.name} HuniFlow (${formatRupiah(r.amount)}, ${r.period === "YEARLY" ? "tahunan" : "bulanan"}). Berikut cara pembayarannya: `);
              return (
                <li key={r.id} className={`text-sm ${rowCls}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={r.organization.name} className="size-11" />
                      <div className="min-w-0">
                        <div className="truncate text-base font-semibold text-slate-900">{r.organization.name}</div>
                        <div className="truncate text-slate-500">{o?.owner_name} · {o?.owner_email}</div>
                      </div>
                    </div>
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium shadow-sm hover:bg-slate-50"><Icon name="send" className="size-4" /> Hubungi via WA</a>}
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Tile label="Paket" value={PLANS[r.requestedPlan as PlanId]?.name} />
                    <Tile label="Periode" value={r.period === "YEARLY" ? "Tahunan" : "Bulanan"} />
                    <Tile label="Nominal" value={formatRupiah(r.amount)} tone="good" />
                    <Tile label="Diajukan" value={fmtShort(r.createdAt.toISOString().slice(0, 10))} />
                  </dl>
                  {r.note && <p className="mt-3 border-l-2 border-brand-200 pl-3 text-slate-600 italic">{r.note}</p>}
                  <form className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                    <input type="hidden" name="requestId" value={r.id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <input name="adminNote" maxLength={300} placeholder="Catatan (opsional, terlihat oleh pengguna)" className="min-h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
                    <div className="flex gap-2">
                      <Button formAction={rejectRequest} variant="secondary" type="submit" className="flex-1 sm:flex-none">Tolak</Button>
                      <Button formAction={approveRequest} type="submit" className="flex-1 sm:flex-none">Setujui & aktifkan</Button>
                    </div>
                  </form>
                  <p className="mt-2 text-xs text-slate-400">Setujui hanya setelah pembayaran diterima. Masa berlaku dihitung otomatis{r.period === "YEARLY" ? " (+1 tahun)" : " (+1 bulan)"}.</p>
                </li>
              );
            })}
          </ul>
        )}
        {history.length > 0 && (
          <details className="group mt-4 border-t border-slate-100 pt-3">
            <summary className="cursor-pointer list-none text-sm font-medium text-brand-700 [&::-webkit-details-marker]:hidden"><span className="group-open:hidden">Lihat 10 keputusan terakhir</span><span className="hidden group-open:inline">Sembunyikan</span></summary>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {history.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{r.organization.name} · {PLANS[r.requestedPlan as PlanId]?.name} · {formatRupiah(r.amount)}{r.adminNote && <span className="text-slate-400"> · {r.adminNote}</span>}</span>
                  <span className={r.status === "APPROVED" ? "font-medium text-emerald-600" : "font-medium text-rose-600"}>{r.status === "APPROVED" ? "Disetujui" : "Ditolak"}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card title={`Pengguna (${visible.length})`}>
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(([v, label]) => (
            <Link key={v} href={href(v)} aria-current={filter === v ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${filter === v ? "bg-brand-600 text-white shadow-[var(--shadow-pop)]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
              {label}
            </Link>
          ))}
        </div>
        <form method="get" action="/admin" className="mt-3 flex gap-2">
          {filter !== "ALL" && <input type="hidden" name="filter" value={filter} />}
          <Input name="q" defaultValue={q} placeholder="Cari usaha, nama, email, atau nomor…" />
          <Button type="submit" className="shrink-0">Cari</Button>
        </form>
        <p className="mt-2 text-xs text-slate-400">“Hampir penuh” = pengguna Gratis yang sudah memakai ≥80% kuota kamar — calon pelanggan upgrade terbaik.</p>

        {shown.length === 0 ? (
          <div className="mt-4"><Empty>Tidak ada pengguna yang cocok.</Empty></div>
        ) : (
          <ul className="mt-4 space-y-3">
            {shown.map(({ r, expired, eff, near }) => {
              const wa = waLink(r.owner_phone, `Halo ${r.owner_name ?? ""}, ini tim HuniFlow. `);
              const pct = Math.min(100, Math.round((r.units / eff.maxUnits) * 100));
              return (
                <li key={r.id} className={`text-sm ${rowCls}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={r.name} className="size-11" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-base font-semibold text-slate-900">{r.name}</span>
                          <PlanBadge plan={r.plan} expired={expired} />
                          {near && eff.id === "FREE" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-600/20 ring-inset">Hampir penuh</span>}
                        </div>
                        <div className="truncate text-slate-500">{r.owner_name} · {r.owner_email}</div>
                        <div className="mt-0.5 text-xs text-slate-400">
                          Bergabung {fmtShort(r.joined)}
                          {r.plan !== "FREE" && r.expires && (
                            <> · <span className={expired ? "font-medium text-rose-600" : "font-medium text-emerald-600"}>{expired ? "Berakhir" : "Aktif sampai"} {fmtShort(r.expires)}</span></>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="w-full rounded-xl bg-slate-50/80 px-3 py-2.5 ring-1 ring-inset ring-slate-100 sm:w-52">
                      <div className="flex items-baseline justify-between">
                        <span className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">Kuota kamar</span>
                        <span className={`text-sm font-bold tabular-nums ${pct >= 80 ? "text-rose-600" : "text-slate-900"}`}>{r.units}<span className="font-medium text-slate-400"> / {eff.maxUnits}</span></span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/70" role="progressbar" aria-valuenow={r.units} aria-valuemax={eff.maxUnits} aria-label="Kuota kamar">
                        <div className={`h-full rounded-full ${pct >= 80 ? "bg-rose-500" : "bg-gradient-to-r from-brand-500 to-violet-500"}`} style={{ width: `${Math.max(pct, r.units > 0 ? 4 : 0)}%` }} />
                      </div>
                    </div>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Tile label="Properti" value={r.properties} tone={r.properties ? "default" : "muted"} />
                    <Tile label="Penghuni aktif" value={r.active_leases} tone={r.active_leases ? "default" : "muted"} />
                    <Tile label="Tagihan" value={r.invoices} tone={r.invoices ? "default" : "muted"} />
                    <Tile label="WA terakhir" value={r.last_wa ? fmtShort(r.last_wa) : "Belum ada"} tone={r.last_wa ? "default" : "muted"} />
                  </dl>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <details className="group min-w-0 flex-1">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-semibold text-brand-700 select-none [&::-webkit-details-marker]:hidden">
                        <Icon name="settings" className="size-4" /><span className="group-open:hidden">Ubah paket</span><span className="hidden group-open:inline">Tutup</span>
                      </summary>
                      <PlanForm row={r} returnTo={returnTo} />
                    </details>
                    <div className="flex items-center gap-4">
                      {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 hover:text-emerald-600"><Icon name="chat" className="size-4" /> Chat WA</a>}
                      <Link href={`/admin/clients/${r.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800">Lihat detail & bantu input</Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {visible.length > shown.length && (
          <div className="mt-4 text-center"><Link href={href(filter, { limit: String(limit + PAGE) })} className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium shadow-sm hover:bg-slate-50">Tampilkan lebih banyak</Link></div>
        )}
      </Card>
    </>
  );
}
