import { and, asc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Button, Card, Chip, Empty, Field, Icon, Input, PageHeader, Select, Stat, rowCls } from "@/components/ui";
import { db } from "@/db";
import { invoices, leases, occupants, waQueue } from "@/db/schema";
import { requireOwner } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { pendingCount } from "@/lib/services/wa-queue";
import { BROWSERS } from "@/lib/wa-package";
import { DAILY_CAP_MAX, DAILY_CAP_MIN, GAP_MAX_SEC, GAP_MIN_SEC, isInvalidNumber } from "@/lib/wa-rules";
import { cancelWaQueue, disableWaExtension, updateWaDailyCap } from "../actions";
import { PageFlash, type SP } from "../flash";

const KINDS = { INVOICE: "Tagihan", REMINDER: "Pengingat", RECEIPT: "Kuitansi" } as const;
const LIST_LIMIT = 30;

const wib = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(d);

export default async function WhatsAppPage({ searchParams }: { searchParams: SP }) {
  const s = await requireOwner();
  const org = await getOrg(s.organizationId);
  if (!org) return null;
  const active = Boolean(org.waTokenHash);
  const [pending, queue, people] = await Promise.all([
    pendingCount(org.id),
    db
      .select({ id: waQueue.id, kind: waQueue.kind, to: waQueue.to, status: waQueue.status, createdAt: waQueue.createdAt, name: occupants.name })
      .from(waQueue)
      .innerJoin(invoices, eq(waQueue.invoiceId, invoices.id))
      .innerJoin(leases, eq(invoices.leaseId, leases.id))
      .innerJoin(occupants, eq(leases.occupantId, occupants.id))
      .where(and(eq(waQueue.organizationId, org.id), inArray(waQueue.status, ["QUEUED", "SENDING"])))
      .orderBy(asc(waQueue.createdAt), asc(waQueue.id))
      .limit(LIST_LIMIT),
    db.query.occupants.findMany({ where: eq(occupants.organizationId, org.id), columns: { phone: true, waInvalidPhone: true } }),
  ]);
  const invalidCount = people.filter(isInvalidNumber).length;

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="WhatsApp Otomatis" description="Kirim tagihan, pengingat, dan kuitansi dari nomor WhatsApp usaha Anda sendiri lewat ekstensi browser." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Stat icon="chat" label="Mode ekstensi" value={active ? "Aktif" : "Nonaktif"} tone={active ? "good" : "default"} />
        <Stat icon="clock" label="Menunggu dikirim" value={pending} />
        <Stat icon="refresh" label="Ekstensi terakhir terhubung" value={org.waLastSeenAt ? wib(org.waLastSeenAt) : "-"} hint={org.waLastSeenAt ? "WIB" : "Belum pernah"} />
        <Stat icon="alert" label="Nomor tidak valid" value={invalidCount} tone={invalidCount ? "warn" : "default"} />
      </div>
      {invalidCount > 0 && (
        <p className="text-sm text-slate-600">
          Perbaiki nomornya di <Link href="/dashboard/occupants" className="font-semibold text-brand-700 underline">menu Penghuni</Link>.
        </p>
      )}

      <Card title="1. Unduh dan pasang ekstensi">
        <form method="post" action="/dashboard/whatsapp/extension" className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Browser di komputer pengirim">
            <Select name="browser" defaultValue="chrome">
              {Object.entries(BROWSERS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </Field>
          <Button type="submit" className="w-full sm:w-auto">{active ? "Unduh ulang ekstensi" : "Aktifkan & unduh ekstensi"}</Button>
        </form>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
          <li>Ekstrak berkas zip ke sebuah folder.</li>
          <li>Chrome, Edge, atau Brave: buka <code>chrome://extensions</code>, nyalakan Developer mode, pilih <b>Load unpacked</b>, lalu pilih folder tadi. Firefox: buka <code>about:debugging</code>, pilih <b>Load Temporary Add-on</b>, lalu pilih <code>manifest.json</code>.</li>
          <li>Buka <code>web.whatsapp.com</code>, masuk dengan nomor usaha Anda, lalu tekan <b>Mulai</b> pada panel di kiri bawah.</li>
          <li>Biarkan komputer menyala dan tab WhatsApp Web terbuka. Pakai satu tab saja.</li>
        </ol>
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          Setiap unduhan membuat token baru, sehingga paket lama berhenti bekerja. Jangan bagikan berkasnya. Cara ini tidak resmi dari
          WhatsApp: nomor bisa dibatasi atau diblokir, jadi pakai nomor khusus usaha.
        </div>
      </Card>

      {active && (
        <Card title="2. Batas pengiriman">
          <ActionForm action={updateWaDailyCap} resetOnSuccess={false} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Maksimal pesan per hari" hint={`Jeda antar pesan acak ${GAP_MIN_SEC}–${GAP_MAX_SEC} detik. Pesan yang menunggu lebih dari 48 jam tidak dikirim.`}>
              <Input name="dailyCap" type="number" required min={DAILY_CAP_MIN} max={DAILY_CAP_MAX} defaultValue={org.waDailyCap} />
            </Field>
            <Button type="submit" className="w-full sm:w-auto">Simpan</Button>
          </ActionForm>
          <form action={disableWaExtension} className="mt-4 border-t border-slate-100 pt-4">
            <Button type="submit" variant="danger" className="w-full sm:w-auto">Matikan mode ekstensi</Button>
            <p className="mt-2 text-xs text-slate-500">Token dicabut dan pesan yang menunggu dibatalkan.</p>
          </form>
        </Card>
      )}

      <Card
        title={`Antrean (${pending})`}
        actions={queue.length > 0 ? <form action={cancelWaQueue}><Button type="submit" variant="secondary">Batalkan antrean</Button></form> : undefined}
      >
        {queue.length === 0 ? (
          <Empty>Tidak ada pesan yang menunggu.</Empty>
        ) : (
          <ul className="space-y-2">
            {queue.map((m) => (
              <li key={m.id} className={`flex flex-wrap items-center justify-between gap-2 text-sm ${rowCls}`}>
                <div className="min-w-0">
                  <div className="font-semibold">{m.name}</div>
                  <div className="text-xs text-slate-500">{wib(m.createdAt)} WIB · {m.to}</div>
                </div>
                <div className="flex gap-1.5">
                  <Chip>{KINDS[m.kind]}</Chip>
                  <Chip>{m.status === "SENDING" ? <><Icon name="refresh" className="size-3.5" /> Sedang dikirim</> : "Menunggu"}</Chip>
                </div>
              </li>
            ))}
          </ul>
        )}
        {pending > queue.length && <p className="mt-3 text-xs text-slate-500">Menampilkan {queue.length} pesan terlama dari {pending}.</p>}
      </Card>
    </>
  );
}
