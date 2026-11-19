import Link from "next/link";
import { and, desc, eq, gte, ilike, lte, or, sum } from "drizzle-orm";
import { db } from "@/db";
import { expenses, organizations, properties } from "@/db/schema";
import { Button, Card, Disclosure, Empty, Field, FormActions, Icon, Input, PageHeader, Select, Stat } from "@/components/ui";
import { ExpenseForm } from "@/components/forms";
import { requireSession } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { addDaysStr, formatRupiah, formatTanggal, todayJakarta } from "@/lib/billing";
import { formatBulan, formatTanggalPendek, fullMonthOf, inclusiveDays, monthRange, presets, resolveRange, shiftMonth } from "@/lib/period";
import { createExpense, deleteExpense } from "../actions";
import { clampFromToRetention, orgPlan } from "@/lib/plans";
import { PageFlash, type SP } from "../flash";
import { likePattern, parseQ } from "@/lib/search";
import { Pagination } from "@/components/pagination";
import { pageInfo, parsePage } from "@/lib/pagination";

const CATEGORIES = ["Listrik", "Air", "Internet", "Kebersihan", "Perbaikan", "Gaji penjaga", "Pajak", "Lainnya"];
const COLORS = ["bg-brand-500", "bg-violet-500", "bg-sky-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-slate-400"];
const PAGE_SIZE = 15;

function href(p: { from: string; to: string; category?: string; propertyId?: string; q?: string }) {
  const q = new URLSearchParams({ from: p.from, to: p.to });
  if (p.category) q.set("category", p.category);
  if (p.propertyId) q.set("propertyId", p.propertyId);
  if (p.q) q.set("q", p.q);
  return `/dashboard/expenses?${q}`;
}

export default async function ExpensesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const sp = await searchParams;
  const today = todayJakarta();
  const range = resolveRange(sp, today);
  const orgRow = await getOrg(s.organizationId);
  const plan = orgPlan(orgRow);
  const clamp = clampFromToRetention(range.from, today, plan.reportDays);
  const from = clamp.from;
  const to = range.to < from ? from : range.to;
  const category = sp.category?.trim() || undefined;
  const propertyId = sp.propertyId?.trim() || undefined;
  const search = parseQ(sp.q) || undefined;

  const days = inclusiveDays(from, to);
  const prevTo = addDaysStr(from, -1);
  const prevFrom = addDaysStr(from, -days);
  const scope = (a: string, b: string) =>
    and(
      eq(expenses.organizationId, s.organizationId),
      gte(expenses.date, a),
      lte(expenses.date, b),
      category ? eq(expenses.category, category) : undefined,
      propertyId ? eq(expenses.propertyId, propertyId) : undefined,
      search ? or(ilike(expenses.note, likePattern(search)), ilike(expenses.category, likePattern(search))) : undefined,
    );

  const [list, props, [prev]] = await Promise.all([
    db.query.expenses.findMany({
      where: scope(from, to),
      orderBy: [desc(expenses.date), desc(expenses.createdAt)],
      with: { property: true },
    }),
    db.query.properties.findMany({ where: eq(properties.organizationId, s.organizationId) }),
    db.select({ total: sum(expenses.amount) }).from(expenses).where(scope(prevFrom, prevTo)),
  ]);

  // Ringkasan
  const total = list.reduce((a, e) => a + e.amount, 0);
  const prevTotal = Number(prev.total ?? 0);
  const delta = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  const perCat = new Map<string, number>();
  for (const e of list) perCat.set(e.category, (perCat.get(e.category) ?? 0) + e.amount);
  const cats = [...perCat].sort((a, b) => b[1] - a[1]);

  // Tren: per hari (<= 62 hari) atau per bulan
  const byDay = days <= 62;
  const buckets: { key: string; label: string; value: number }[] = [];
  if (byDay) {
    for (let i = 0; i < days; i++) {
      const d = addDaysStr(from, i);
      buckets.push({ key: d, label: formatTanggalPendek(d), value: 0 });
    }
  } else {
    for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = shiftMonth(ym, 1)) buckets.push({ key: ym, label: formatBulan(ym), value: 0 });
  }
  const idx = new Map(buckets.map((b, i) => [b.key, i]));
  for (const e of list) {
    const i = idx.get(byDay ? e.date : e.date.slice(0, 7));
    if (i !== undefined) buckets[i].value += e.amount;
  }
  const pg = pageInfo(list.length, parsePage(sp.page), PAGE_SIZE);
  const pageList = list.slice(pg.offset, pg.offset + PAGE_SIZE);
  const peak = buckets.reduce((a, b) => (b.value > a.value ? b : a), buckets[0]);

  // Navigasi periode
  const ym = fullMonthOf(from, to);
  const keep = { category, propertyId, q: search };
  const chips = presets(today);
  const filtered = Boolean(category || propertyId || search);
  const rangeLabel = from === to ? formatTanggal(from) : `${formatTanggal(from)} – ${formatTanggal(to)}`;

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Pengeluaran" description="Pantau biaya operasional dan hitung laba bersih." />

      {clamp.clamped && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-sm text-violet-900">
          <span>Paket {plan.name} menampilkan laporan {plan.reportDays} hari terakhir. Rentang dipotong ke {from}.</span>
          <Link href="/dashboard/billing" className="font-semibold underline">Lihat paket</Link>
        </div>
      )}
      <Disclosure label="Catat pengeluaran">
        <Card title="Pengeluaran baru">
          <ExpenseForm action={createExpense} properties={props} />
        </Card>
      </Disclosure>

      {/* Filter periode */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {ym ? (
            <div className="flex items-center gap-1">
              <Link aria-label="Bulan sebelumnya" href={href({ ...monthRange(shiftMonth(ym, -1)), ...keep })} className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
                <Icon name="back" className="size-4" />
              </Link>
              <div className="min-w-40 px-3 text-center text-base font-bold capitalize">{formatBulan(ym)}</div>
              <Link aria-label="Bulan berikutnya" href={href({ ...monthRange(shiftMonth(ym, 1)), ...keep })} className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
                <Icon name="back" className="size-4 rotate-180" />
              </Link>
            </div>
          ) : (
            <div className="text-base font-bold">{rangeLabel}</div>
          )}
          {filtered && (
            <Link href={href({ from, to })} className="text-sm font-medium text-brand-700 hover:underline">Hapus filter kategori/properti/pencarian</Link>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {chips.map((c) => {
            const on = c.from === from && c.to === to;
            return (
              <Link
                key={c.key}
                href={href({ from: c.from, to: c.to, ...keep })}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${on ? "bg-brand-600 text-white shadow-[var(--shadow-pop)]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {c.label}
              </Link>
            );
          })}
        </div>

        <form method="get" action="/dashboard/expenses" className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
          <Field label="Dari tanggal"><Input name="from" type="date" required defaultValue={from} /></Field>
          <Field label="Sampai tanggal"><Input name="to" type="date" required defaultValue={to} /></Field>
          <Field label="Kategori">
            <Select name="category" defaultValue={category ?? ""}>
              <option value="">Semua kategori</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
          {props.length > 1 ? (
            <Field label="Properti">
              <Select name="propertyId" defaultValue={propertyId ?? ""}>
                <option value="">Semua properti</option>
                {props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          ) : <div className="hidden lg:block" />}
          <Field label="Cari catatan"><Input name="q" type="search" maxLength={60} defaultValue={search ?? ""} placeholder="mis. token listrik" /></Field>
          <Button type="submit" className="w-full sm:col-span-2 lg:col-span-1 lg:w-auto">Terapkan</Button>
        </form>
      </Card>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Stat icon="wallet" label="Total pengeluaran" value={formatRupiah(total)} tone={total > 0 ? "warn" : "default"}
          hint={delta === null ? undefined : `${delta > 0 ? "▲" : delta < 0 ? "▼" : "="} ${Math.abs(delta)}% vs periode sebelumnya`} />
        <Stat icon="receipt" label="Jumlah catatan" value={list.length} hint={`${days} hari`} />
        <Stat icon="trend" label="Rata-rata per hari" value={formatRupiah(Math.round(total / days))} />
        <Stat icon="alert" label="Kategori terbesar" value={cats[0]?.[0] ?? "-"} hint={cats[0] ? formatRupiah(cats[0][1]) : undefined} />
      </div>

      {list.length === 0 ? (
        <Card><Empty>Tidak ada pengeluaran pada {rangeLabel}{filtered ? " dengan filter ini" : ""}. Coba ubah periode atau catat pengeluaran baru.</Empty></Card>
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={byDay ? "Pengeluaran per hari" : "Pengeluaran per bulan"}>
              <div className="flex h-36 items-end gap-px sm:gap-0.5" role="img" aria-label="Grafik pengeluaran">
                {buckets.map((b) => (
                  <div key={b.key} title={`${b.label}: ${formatRupiah(b.value)}`} className="flex h-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t ${b.value > 0 ? "bg-gradient-to-t from-brand-600 to-violet-500" : "bg-slate-100"}`}
                      style={{ height: b.value > 0 ? `${Math.max(4, (b.value / peak.value) * 100)}%` : "2px" }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-xs text-slate-400">
                <span>{buckets[0].label}</span>
                <span>{buckets[buckets.length - 1].label}</span>
              </div>
              <p className="mt-3 text-sm text-slate-600">Tertinggi: <b>{peak.label}</b> · {formatRupiah(peak.value)}</p>
            </Card>

            <Card title="Berdasarkan kategori">
              <ul className="space-y-3">
                {cats.map(([name, value], i) => (
                  <li key={name}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <Link href={href({ from, to, category: name, propertyId, q: search })} className="flex min-w-0 items-center gap-2 font-medium hover:text-brand-700">
                        <span className={`size-2.5 shrink-0 rounded-full ${COLORS[Math.min(i, COLORS.length - 1)]}`} />
                        <span className="truncate">{name}</span>
                      </Link>
                      <span className="shrink-0 text-slate-600">{formatRupiah(value)} <span className="text-slate-400">· {Math.round((value / total) * 100)}%</span></span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${COLORS[Math.min(i, COLORS.length - 1)]}`} style={{ width: `${(value / total) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card title={`Rincian (${list.length})`}>
            <div className="-mx-4 -mb-4 overflow-hidden rounded-b-2xl border-t border-slate-100 sm:-mx-6 sm:-mb-6">
            {/* Header kolom (desktop) */}
            <div className="hidden grid-cols-[7.5rem_minmax(0,1fr)_9rem_9rem_4.5rem] gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5 text-xs font-semibold tracking-wide text-slate-500 uppercase md:grid">
              <span>Tanggal</span><span>Kategori & catatan</span><span>Properti</span><span className="text-right">Jumlah</span><span />
            </div>
            <ul className="divide-y divide-slate-100">
              {pageList.map((e) => {
                const ci = Math.min(Math.max(cats.findIndex(([n]) => n === e.category), 0), COLORS.length - 1);
                const del = s.role === "OWNER" && (
                  <form action={deleteExpense}>
                    <input type="hidden" name="expenseId" value={e.id} />
                    <input type="hidden" name="returnTo" value={href({ from, to, category, propertyId, q: search })} />
                    <button aria-label={`Hapus ${e.category}`} className="cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-600">Hapus</button>
                  </form>
                );
                const pill = (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    <span className={`size-2 rounded-full ${COLORS[ci]}`} />{e.category}
                  </span>
                );
                return (
                  <li key={e.id} className="px-4 py-3.5 text-sm transition hover:bg-slate-50/80 sm:px-6">
                    {/* Mobile & tablet: kartu */}
                    <div className="md:hidden">
                      <div className="flex items-center justify-between gap-3">
                        {pill}
                        <span className="text-base font-bold">{formatRupiah(e.amount)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 text-slate-500">
                          <div>{formatTanggal(e.date)}{e.property && ` · ${e.property.name}`}</div>
                          {e.note && <div className="truncate text-slate-600">{e.note}</div>}
                        </div>
                        {del}
                      </div>
                    </div>
                    {/* Desktop: baris tabel */}
                    <div className="hidden grid-cols-[7.5rem_minmax(0,1fr)_9rem_9rem_4.5rem] items-center gap-4 md:grid">
                      <span className="text-slate-600">{formatTanggal(e.date)}</span>
                      <div className="min-w-0">
                        {pill}
                        {e.note && <div className="mt-1 truncate text-slate-500">{e.note}</div>}
                      </div>
                      <span className="truncate text-slate-500">{e.property?.name ?? "Umum"}</span>
                      <span className="text-right font-bold">{formatRupiah(e.amount)}</span>
                      <div className="text-right">{del}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
            </div>
          </Card>
          <Pagination info={pg} hrefFor={(n) => `${href({ from, to, category, propertyId, q: search })}${n > 1 ? `&page=${n}` : ""}`} noun="catatan" />
        </>
      )}
    </>
  );
}
