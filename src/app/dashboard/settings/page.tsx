import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { Button, Card, Empty, Icon, PageHeader } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getOrg } from "@/lib/org";
import { formatTanggal, todayJakarta } from "@/lib/billing";
import { orgPlan } from "@/lib/plans";
import Link from "next/link";
import { runScheduleNow } from "../actions";
import { PageFlash, type SP } from "../flash";
import { ScheduleForm } from "./schedule-form";

export default async function SettingsPage({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const org = await getOrg(s.organizationId);
  if (!org) return null;
  const today = todayJakarta();
  const ranToday = org.scheduleLastRunOn === today;
  const simulated = !process.env.FONNTE_TOKEN;
  const plan = orgPlan(org);
  const locked = !plan.customSchedule;

  return (
    <>
      <PageFlash searchParams={searchParams} />
      <PageHeader title="Jadwal Otomatis" description="Atur kapan tagihan, pengingat, dan kuitansi dikirim ke penghuni lewat WhatsApp." />

      {s.role !== "OWNER" ? (
        <Card><Empty>Hanya pemilik yang dapat mengubah jadwal pengiriman.</Empty></Card>
      ) : (
        <>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon name="clock" /></span>
                <div className="text-sm">
                  <div className="font-semibold text-slate-900">{ranToday ? "Sudah diproses hari ini" : "Belum diproses hari ini"}</div>
                  <div className="text-slate-500">
                    {org.scheduleLastRunOn ? `Terakhir diproses ${formatTanggal(org.scheduleLastRunOn)}.` : "Belum pernah diproses."} Penjadwal berjalan tiap jam.
                  </div>
                </div>
              </div>
              <form action={runScheduleNow} className="w-full sm:w-auto">
                <Button type="submit" variant="secondary" className="w-full sm:w-auto">Jalankan sekarang</Button>
              </form>
            </div>
            {simulated && (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                Mode simulasi: <code className="rounded bg-amber-100 px-1">FONNTE_TOKEN</code> belum diisi, pesan hanya dicatat di Log WhatsApp.
              </p>
            )}
          </Card>

          {locked && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-gradient-to-r from-brand-50 to-violet-50 p-4">
              <div className="flex items-start gap-3 text-sm">
                <Icon name="lock" className="mt-0.5 size-5 text-violet-600" />
                <div><div className="font-semibold text-slate-900">Jadwal standar (paket {plan.name})</div><div className="text-slate-600">Tagihan H-3, pengingat H, H+3, H+7, H+14, pukul 08.00 WIB. Upgrade ke paket Mulai untuk mengatur sendiri.</div></div>
              </div>
              <Link href="/dashboard/billing" className="inline-flex min-h-10 items-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800">Lihat paket</Link>
            </div>
          )}
          <ScheduleForm
            locked={locked}
            key={JSON.stringify([org.autoInvoice, org.invoiceLeadDays, org.autoReminder, org.reminderOffsets, org.autoReceipt, org.sendHour])}
            initial={{
              autoInvoice: org.autoInvoice,
              invoiceLeadDays: org.invoiceLeadDays,
              autoReminder: org.autoReminder,
              reminderOffsets: org.reminderOffsets,
              autoReceipt: org.autoReceipt,
              sendHour: org.sendHour,
            }}
          />
        </>
      )}
    </>
  );
}
