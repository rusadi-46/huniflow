import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { invoices, leases, messageLogs, occupants, units } from "@/db/schema";
import { Button, Card, Icon, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { requeueStaleGateway } from "@/lib/services/wa";
import { isGatewayConfigured } from "@/lib/wa-gateway";
import { waLink } from "@/lib/whatsapp";
import { PageFlash, type SP } from "../flash";
import { sendQueueViaGateway } from "./actions";
import { ManualQueue, type QueueItem } from "./queue";

const CHANNEL = {
  PLATFORM: "Otomatis lewat nomor HuniFlow",
  MANUAL: "Manual lewat HP kamu (gratis)",
  GATEWAY: "Otomatis lewat WA Web kamu (gratis)",
} as const;

export default async function WaQueuePage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const org = await getOrg(s.organizationId);
  if (!org) return null;
  await requeueStaleGateway(s.organizationId);

  const rows = await db
    .select({
      id: messageLogs.id,
      kind: messageLogs.kind,
      to: messageLogs.to,
      body: messageLogs.body,
      channel: messageLogs.channel,
      error: messageLogs.error,
      name: occupants.name,
      unit: units.name,
    })
    .from(messageLogs)
    .leftJoin(invoices, eq(messageLogs.invoiceId, invoices.id))
    .leftJoin(leases, eq(invoices.leaseId, leases.id))
    .leftJoin(occupants, eq(leases.occupantId, occupants.id))
    .leftJoin(units, eq(leases.unitId, units.id))
    .where(and(eq(messageLogs.organizationId, s.organizationId), eq(messageLogs.pending, true)))
    .orderBy(asc(messageLogs.createdAt))
    .limit(300);

  const manual: QueueItem[] = rows
    .filter((r) => r.channel === "MANUAL")
    .map((r) => ({
      id: r.id,
      name: r.name ?? "Penghuni",
      unit: r.unit,
      kind: r.kind,
      phone: r.to,
      body: r.body,
      link: waLink(r.to, r.body),
      note: r.error,
    }));
  const viaGateway = rows.filter((r) => r.channel === "GATEWAY");
  const canPush = s.role === "OWNER" && org.waChannel === "GATEWAY" && isGatewayConfigured() && manual.length > 0;

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader
        title="Kirim WhatsApp"
        description="Pesan tagihan, pengingat, dan kuitansi yang menunggu dikirim lewat WhatsApp kamu sendiri."
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <span className="flex items-center gap-2 text-slate-600">
          <Icon name="chat" className="size-4 text-brand-600" /> Cara kirim: <b className="text-slate-900">{CHANNEL[org.waChannel]}</b>
        </span>
        {s.role === "OWNER" && <Link href="/dashboard/settings#wa" className="font-semibold text-brand-700 hover:underline">Ubah</Link>}
      </div>

      {canPush && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">WA Web kamu tersambung. Kirim semua antrean di bawah secara otomatis, bertahap dengan jeda supaya aman.</p>
            <form action={sendQueueViaGateway}>
              <Button type="submit"><Icon name="send" className="size-4" /> Kirim semua otomatis ({manual.length})</Button>
            </form>
          </div>
        </Card>
      )}

      <ManualQueue items={manual} />

      {viaGateway.length > 0 && (
        <Card title={`Sedang dikirim lewat WA Web (${viaGateway.length})`}>
          <ul className="divide-y divide-slate-100 text-sm">
            {viaGateway.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span className="font-medium text-slate-800">{r.name ?? r.to}{r.unit && <span className="font-normal text-slate-500"> · {r.unit}</span>}</span>
                <span className="text-xs text-slate-500">antre…</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Dikirim satu per satu dengan jeda beberapa detik. Muat ulang halaman untuk melihat progres.</p>
        </Card>
      )}
    </>
  );
}
