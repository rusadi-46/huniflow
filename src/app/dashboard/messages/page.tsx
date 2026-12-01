import Link from "next/link";
import { and, count, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { invoices, leases, messageLogs, occupants, organizations, units } from "@/db/schema";
import { clampFromToRetention, orgPlan } from "@/lib/plans";
import { Avatar, Button, Card, Chip, Empty, Field, Icon, Input, PageHeader, Select, Stat, rowCls } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { addDaysStr, todayJakarta } from "@/lib/billing";
import { isDateStr, inclusiveDays, presets } from "@/lib/period";
import { Pagination } from "@/components/pagination";
import { pageInfo, parsePage } from "@/lib/pagination";
import { pendingCount } from "@/lib/services/wa-queue";
import { retryMessage } from "../actions";
import { PageFlash, type SP } from "../flash";

const KINDS = { INVOICE: "Tagihan", REMINDER: "Pengingat", RECEIPT: "Kuitansi" } as const;
type Kind = keyof typeof KINDS;
const STATUSES = [
  ["ALL", "Semua"],
  ["FAILED", "Gagal"],
  ["OK", "Berhasil"],
] as const;
type Status = (typeof STATUSES)[number][0];
const PAGE = 15;

type Q = { from: string; to: string; status: Status; kind?: Kind; q?: string; page?: number };
function href(p: Q) {
  const q = new URLSearchParams({ from: p.from, to: p.to });
  if (p.status !== "ALL") q.set("status", p.status);
  if (p.kind) q.set("kind", p.kind);
  if (p.q) q.set("q", p.q);
  if (p.page && p.page > 1) q.set("page", String(p.page));
  return `/dashboard/messages?${q}`;
}

const wib = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(d);

export default async function MessagesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const sp = await searchParams;
  const today = todayJakarta();

  // Default 30 hari terakhir
  let from = isDateStr(sp.from) ? sp.from : addDaysStr(today, -29);
  let to = isDateStr(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];
  if (inclusiveDays(from, to) > 731) from = addDaysStr(to, -730);
  const org = await getOrg(s.organizationId);
  const plan = orgPlan(org);
  const clamp = clampFromToRetention(from, today, plan.waLogDays);
  from = clamp.from;
  if (to < from) to = from;
  const status = (STATUSES.find(([v]) => v === sp.status)?.[0] ?? "ALL") as Status;
  const kind = (Object.keys(KINDS) as Kind[]).find((k) => k === sp.kind);
  const q = sp.q?.replace(/[%_\\]/g, "").trim().slice(0, 60) || undefined;

  const day = sql`(${messageLogs.createdAt} at time zone 'Asia/Jakarta')::date`;
  const base = and(
    eq(messageLogs.organizationId, s.organizationId),
    gte(day, sql`${from}::date`),
    lte(day, sql`${to}::date`),
    kind ? eq(messageLogs.kind, kind) : undefined,
    q ? or(ilike(messageLogs.to, `%${q}%`), ilike(occupants.name, `%${q}%`)) : undefined,
  );

  const tally = await db
      .select({ ok: messageLogs.ok, n: count() })
      .from(messageLogs)
      .leftJoin(invoices, eq(messageLogs.invoiceId, invoices.id))
      .leftJoin(leases, eq(invoices.leaseId, leases.id))
      .leftJoin(occupants, eq(leases.occupantId, occupants.id))
      .where(base)
      .groupBy(messageLogs.ok);
  const okN = tally.find((t) => t.ok)?.n ?? 0;
  const failN = tally.find((t) => !t.ok)?.n ?? 0;
  const pg = pageInfo(status === "OK" ? okN : status === "FAILED" ? failN : okN + failN, parsePage(sp.page), PAGE);
  const rows = await db
      .select({
        id: messageLogs.id,
        kind: messageLogs.kind,
        to: messageLogs.to,
        body: messageLogs.body,
        ok: messageLogs.ok,
        error: messageLogs.error,
        createdAt: messageLogs.createdAt,
        invoiceId: messageLogs.invoiceId,
        invoiceNumber: invoices.number,
        invoiceStatus: invoices.status,
        name: occupants.name,
        unit: units.name,
      })
      .from(messageLogs)
      .leftJoin(invoices, eq(messageLogs.invoiceId, invoices.id))
      .leftJoin(leases, eq(invoices.leaseId, leases.id))
      .leftJoin(occupants, eq(leases.occupantId, occupants.id))
      .leftJoin(units, eq(leases.unitId, units.id))
      .where(and(base, status === "OK" ? eq(messageLogs.ok, true) : status === "FAILED" ? eq(messageLogs.ok, false) : undefined))
      .orderBy(desc(messageLogs.createdAt))
      .limit(PAGE)
      .offset(pg.offset);

  const totalN = okN + failN;
  const rate = totalN ? Math.round((okN / totalN) * 100) : null;
  const list = rows;
  const byExtension = Boolean(org?.waTokenHash);
  const waiting = byExtension ? await pendingCount(s.organizationId) : 0;
  const simulated = !byExtension && !process.env.FONNTE_TOKEN;
  const cur: Q = { from, to, status, kind, q, page: pg.page };
  const returnTo = href(cur);
  const filtered = Boolean(kind || q || status !== "ALL");
  const count_: Record<Status, number> = { ALL: totalN, OK: okN, FAILED: failN };

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Log WhatsApp" description="Riwayat pesan tagihan, pengingat, dan kuitansi yang dikirim ke penghuni." />

      {clamp.clamped && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900">
          <span>Paket {plan.name} menyimpan riwayat <b>{plan.waLogDays} hari</b>. Rentang tanggal dipotong ke {from}.</span>
          <Link href="/dashboard/billing" className="font-semibold underline">Lihat paket</Link>
        </div>
      )}
      {byExtension && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900">
          <span><b>Mode ekstensi browser.</b> {waiting} pesan menunggu dikirim. Hasilnya muncul di sini setelah dilaporkan ekstensi.</span>
          <Link href="/dashboard/whatsapp" className="font-semibold underline">Lihat antrean</Link>
        </div>
      )}
      {simulated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <Icon name="alert" className="mt-0.5 size-4" />
          <span><b>Mode simulasi.</b> <code className="rounded bg-amber-100 px-1">FONNTE_TOKEN</code> belum diisi, jadi pesan di bawah hanya dicatat dan <b>tidak benar-benar terkirim</b> ke WhatsApp.</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Stat icon="chat" label="Total pesan" value={totalN} hint={`${from === to ? from : `${from} – ${to}`}`} />
        <Stat icon="check" label="Berhasil" value={okN} tone="good" />
        <Stat icon="x" label="Gagal" value={failN} tone={failN > 0 ? "warn" : "default"} />
        <Stat icon="trend" label="Tingkat berhasil" value={rate === null ? "-" : `${rate}%`} />
      </div>

      <Card>
        {/* Tab status */}
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(([v, label]) => (
            <Link
              key={v}
              href={href({ ...cur, status: v, page: 1 })}
              aria-current={status === v ? "page" : undefined}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${status === v ? (v === "FAILED" ? "bg-rose-600 text-white" : "bg-brand-600 text-white shadow-[var(--shadow-pop)]") : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
            >
              {label}
              <span className={`rounded-full px-1.5 text-xs ${status === v ? "bg-white/25" : "bg-white text-slate-500"}`}>{count_[v]}</span>
            </Link>
          ))}
        </div>

        {/* Preset periode */}
        <div className="mt-3 flex flex-wrap gap-2">
          {[{ key: "today", label: "Hari ini", from: today, to: today }, ...presets(today).filter((c) => c.key !== "year")].map((c) => {
            const on = c.from === from && c.to === to;
            return (
              <Link key={c.key} href={href({ ...cur, from: c.from, to: c.to, page: 1 })}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${on ? "border-brand-300 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                {c.label}
              </Link>
            );
          })}
        </div>

        <form method="get" action="/dashboard/messages" className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.4fr_auto] lg:items-end">
          {status !== "ALL" && <input type="hidden" name="status" value={status} />}
          <Field label="Dari tanggal"><Input name="from" type="date" required defaultValue={from} /></Field>
          <Field label="Sampai tanggal"><Input name="to" type="date" required defaultValue={to} /></Field>
          <Field label="Jenis pesan">
            <Select name="kind" defaultValue={kind ?? ""}>
              <option value="">Semua jenis</option>
              {(Object.entries(KINDS) as [Kind, string][]).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Cari penghuni / nomor"><Input name="q" defaultValue={q ?? ""} placeholder="Budi atau 0812…" /></Field>
          <Button type="submit" className="w-full sm:col-span-2 lg:col-span-1 lg:w-auto">Terapkan</Button>
        </form>
        {filtered && (
          <div className="mt-3"><Link href={href({ from, to, status: "ALL" })} className="text-sm font-medium text-brand-700 hover:underline">Hapus filter status, jenis & pencarian</Link></div>
        )}
      </Card>

      {list.length === 0 ? (
        <Card><Empty>{totalN === 0 && !filtered ? "Belum ada pesan pada periode ini. Pesan muncul setelah tagihan dikirim ke penghuni." : "Tidak ada pesan yang cocok dengan filter."}</Empty></Card>
      ) : (
        <ul className="space-y-3">
          {list.map((m) => (
            <li key={m.id} className={`text-sm ${rowCls} ${m.ok ? "" : "border-rose-200 bg-rose-50/40"}`}>
              <div className="flex items-start gap-3">
                <Avatar name={m.name ?? m.to} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{m.name ?? "Tanpa nama"}</span>
                    {m.unit && <span className="text-slate-500">· {m.unit}</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">{wib(m.createdAt)} WIB · {m.to}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Chip>{KINDS[m.kind]}</Chip>
                    {m.invoiceNumber && <Chip>{m.invoiceNumber}</Chip>}
                  </div>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${m.ok ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-rose-50 text-rose-700 ring-rose-600/20"}`}>
                  <Icon name={m.ok ? "check" : "x"} className="size-3.5" />{m.ok ? "Terkirim" : "Gagal"}
                </span>
              </div>

              {!m.ok && (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-100/60 px-3 py-2 text-rose-800">
                  <Icon name="alert" className="mt-0.5 size-4" />
                  <span><b>Penyebab:</b> {m.error || "Tidak diketahui"}</span>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <details className="group min-w-0 flex-1">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-brand-700 select-none [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">Lihat isi pesan</span><span className="hidden group-open:inline">Tutup pesan</span>
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-slate-50 p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-slate-700 ring-1 ring-slate-100">{m.body}</pre>
                </details>
                {!m.ok && m.invoiceId && (m.kind === "RECEIPT" ? m.invoiceStatus === "PAID" : m.invoiceStatus === "UNPAID") && (
                  <form action={retryMessage}>
                    <input type="hidden" name="logId" value={m.id} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <Button type="submit" variant="secondary" className="min-h-9 px-3"><Icon name="refresh" className="size-4" /> Kirim ulang</Button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pagination info={pg} hrefFor={(n) => href({ ...cur, page: n })} noun="pesan" />
    </>
  );
}
