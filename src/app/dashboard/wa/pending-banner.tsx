import Link from "next/link";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { messageLogs } from "@/db/schema";
import { Icon } from "@/components/ui";

/** Pengingat ada pesan WA yang menunggu dikirim manual. Tidak tampil jika antrean kosong. */
export async function PendingWaBanner({ organizationId }: { organizationId: string }) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(messageLogs)
    .where(and(eq(messageLogs.organizationId, organizationId), eq(messageLogs.pending, true), eq(messageLogs.channel, "MANUAL")));
  if (n === 0) return null;
  return (
    <Link
      href="/dashboard/wa"
      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 transition hover:bg-emerald-100"
    >
      <span className="flex items-center gap-2">
        <Icon name="send" className="size-4" />
        <span><b>{n} pesan WhatsApp</b> menunggu kamu kirim.</span>
      </span>
      <span className="font-semibold">Kirim sekarang →</span>
    </Link>
  );
}
