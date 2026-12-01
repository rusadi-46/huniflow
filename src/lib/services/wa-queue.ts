// Antrean WhatsApp per usaha: setiap pemilik mengirim dari nomornya sendiri lewat ekstensi browser.
// Semua operasi dibatasi organizationId.
import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { db, type DB } from "@/db";
import { invoices, messageLogs, occupants, organizations, waQueue } from "@/db/schema";
import { todayJakarta } from "@/lib/billing";
import {
  CLAIM_TTL_MS,
  INVALID_NUMBER_ERROR,
  pausedUntil,
  PAUSE_WINDOW,
  QUEUE_EXPIRY_MS,
  secondsUntilNext,
  STALE_ERROR,
} from "@/lib/wa-rules";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Row = typeof waQueue.$inferSelect;

const PENDING = ["QUEUED", "SENDING"] as const;
const FINISHED = ["SENT", "FAILED", "UNVERIFIED", "NO_WA"] as const;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Aktifkan mode ekstensi dengan token baru. Token lama langsung tidak berlaku. */
export async function issueToken(organizationId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.update(organizations).set({ waTokenHash: hashToken(token), waLastSeenAt: null }).where(eq(organizations.id, organizationId));
  return token;
}

export async function findOrgByToken(token: string | null) {
  if (!token) return null;
  return (await db.query.organizations.findFirst({ where: eq(organizations.waTokenHash, hashToken(token)) })) ?? null;
}

/** Matikan mode ekstensi; pesan yang masih menunggu dibatalkan. */
export async function disableExtension(organizationId: string) {
  await db.transaction(async (tx) => {
    await tx.update(organizations).set({ waTokenHash: null, waLastSeenAt: null }).where(eq(organizations.id, organizationId));
    // Token dicabut, jadi pesan yang sedang dikirim tidak akan pernah dilaporkan.
    const sending = await tx
      .update(waQueue)
      .set({ status: "UNVERIFIED", error: STALE_ERROR })
      .where(and(eq(waQueue.organizationId, organizationId), eq(waQueue.status, "SENDING")))
      .returning();
    for (const row of sending) await logResult(tx, row, false, STALE_ERROR);
  });
  return cancelQueued(organizationId, "Pengiriman lewat ekstensi dimatikan.");
}

export async function cancelQueued(organizationId: string, reason = "Antrean dibatalkan.", phone?: string): Promise<number> {
  const rows = await db
    .update(waQueue)
    .set({ status: "CANCELLED", error: reason })
    .where(and(eq(waQueue.organizationId, organizationId), eq(waQueue.status, "QUEUED"), phone ? eq(waQueue.to, phone) : undefined))
    .returning({ id: waQueue.id });
  return rows.length;
}

export async function pendingCount(organizationId: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(waQueue)
    .where(and(eq(waQueue.organizationId, organizationId), inArray(waQueue.status, [...PENDING])));
  return n;
}

/**
 * Masukkan pesan ke antrean. Bila pesan sejenis untuk tagihan ini masih menunggu, isinya diperbarui (bukan
 * digandakan); pesan yang sedang dikirim tidak diubah.
 */
export async function enqueueMessage(message: Pick<Row, "organizationId" | "invoiceId" | "kind" | "to" | "body">) {
  await db
    .insert(waQueue)
    .values(message)
    .onConflictDoUpdate({
      target: [waQueue.invoiceId, waQueue.kind],
      targetWhere: sql`${waQueue.status} in ('QUEUED', 'SENDING')`,
      set: { to: message.to, body: message.body, createdAt: new Date() },
      setWhere: eq(waQueue.status, "QUEUED"),
    });
}

const logResult = (tx: Tx, row: Row, ok: boolean, error: string | null) =>
  tx.insert(messageLogs).values({
    organizationId: row.organizationId,
    invoiceId: row.invoiceId,
    kind: row.kind,
    to: row.to,
    body: row.body,
    ok,
    error,
  });

export type ClaimResult =
  | { job: { id: string; attempt: number; phone: string; message: string }; reason: null; retryIn: 0; queued: number }
  | { job: null; reason: "empty" | "cap" | "paused" | "gap"; retryIn: number; queued: number };

/** Ambil satu pesan untuk dikirim ekstensi. Server yang mengatur jeda, batas harian, dan jeda otomatis. */
export async function claimNext(organizationId: string, now = new Date()): Promise<ClaimResult> {
  return db.transaction(async (tx) => {
    // Dua tab atau komputer yang bertanya bersamaan tidak boleh melewati jeda.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"wa:" + organizationId}))`);
    const [org] = await tx
      .update(organizations)
      .set({ waLastSeenAt: now })
      .where(eq(organizations.id, organizationId))
      .returning({ cap: organizations.waDailyCap });
    const mine = eq(waQueue.organizationId, organizationId);

    const stale = await tx
      .update(waQueue)
      .set({ status: "UNVERIFIED", error: STALE_ERROR })
      .where(and(mine, eq(waQueue.status, "SENDING"), lt(waQueue.claimedAt, new Date(now.getTime() - CLAIM_TTL_MS))))
      .returning();
    for (const row of stale) await logResult(tx, row, false, STALE_ERROR);

    const expiredError = "Terlalu lama menunggu di antrean, tidak dikirim.";
    const expired = await tx
      .update(waQueue)
      .set({ status: "FAILED", error: expiredError })
      .where(and(mine, eq(waQueue.status, "QUEUED"), lt(waQueue.createdAt, new Date(now.getTime() - QUEUE_EXPIRY_MS))))
      .returning();
    for (const row of expired) await logResult(tx, row, false, expiredError);

    // Tagihan bisa lunas atau dibatalkan selagi pesannya menunggu: jangan kirim tagihan yang sudah tidak berlaku.
    const waiting = await tx
      .select({ id: waQueue.id, kind: waQueue.kind, invoiceStatus: invoices.status })
      .from(waQueue)
      .innerJoin(invoices, eq(waQueue.invoiceId, invoices.id))
      .where(and(mine, eq(waQueue.status, "QUEUED")))
      .orderBy(asc(waQueue.createdAt), asc(waQueue.id));
    const outdated = waiting.filter((m) => m.invoiceStatus !== (m.kind === "RECEIPT" ? "PAID" : "UNPAID")).map((m) => m.id);
    if (outdated.length) {
      await tx.update(waQueue).set({ status: "CANCELLED", error: "Status tagihan sudah berubah." }).where(inArray(waQueue.id, outdated));
    }
    const ready = waiting.filter((m) => !outdated.includes(m.id));
    const idle = (reason: "empty" | "cap" | "paused" | "gap", retryIn: number): ClaimResult => ({ job: null, reason, retryIn, queued: ready.length });
    if (ready.length === 0) return idle("empty", 30);

    const dayStart = new Date(`${todayJakarta(now)}T00:00:00+07:00`);
    const [{ n: today }] = await tx.select({ n: count() }).from(waQueue).where(and(mine, gte(waQueue.claimedAt, dayStart)));
    if (today >= org.cap) return idle("cap", Math.max(60, Math.ceil((dayStart.getTime() + 86_400_000 - now.getTime()) / 1000)));

    const recent = await tx
      .select({ status: waQueue.status, claimedAt: waQueue.claimedAt })
      .from(waQueue)
      .where(and(mine, isNotNull(waQueue.claimedAt), inArray(waQueue.status, [...FINISHED])))
      .orderBy(desc(waQueue.claimedAt))
      .limit(PAUSE_WINDOW);
    const until = pausedUntil(recent, now);
    if (until) return idle("paused", Math.max(30, Math.ceil((until.getTime() - now.getTime()) / 1000)));

    const [last] = await tx
      .select({ id: waQueue.id, claimedAt: waQueue.claimedAt })
      .from(waQueue)
      .where(and(mine, isNotNull(waQueue.claimedAt)))
      .orderBy(desc(waQueue.claimedAt))
      .limit(1);
    const wait = secondsUntilNext(last, now);
    if (wait > 0) return idle("gap", wait);

    // Pembaruan bersyarat: pesan yang baru saja dibatalkan tidak ikut terambil.
    const [job] = await tx
      .update(waQueue)
      .set({ status: "SENDING", claimedAt: now })
      .where(and(eq(waQueue.id, ready[0].id), eq(waQueue.status, "QUEUED")))
      .returning();
    if (!job) return idle("empty", 30);
    return {
      job: { id: job.id, attempt: now.getTime(), phone: job.to, message: job.body },
      reason: null,
      retryIn: 0,
      queued: ready.length - 1,
    };
  });
}

export type Report = { id: string; attempt: number; status: "sent" | "failed" | "no_wa" | "unknown"; error?: string | null };

/** Terapkan laporan ekstensi. Mengembalikan null bila pesan bukan milik usaha ini. */
export async function reportResult(organizationId: string, report: Report, now = new Date()): Promise<{ nextIn: number } | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"wa:" + organizationId}))`);
    const [row] = await tx
      .select()
      .from(waQueue)
      .where(and(eq(waQueue.id, report.id), eq(waQueue.organizationId, organizationId)));
    if (!row) return null;
    const nextIn = Math.max(5, secondsUntilNext(row, now));

    // Laporan ganda atau milik percobaan lain tidak mengubah hasil; laporan terlambat setelah klaim basi diterima.
    const awaiting = row.status === "SENDING" || (row.status === "UNVERIFIED" && row.error === STALE_ERROR);
    if (!awaiting || row.claimedAt?.getTime() !== report.attempt) return { nextIn };

    const [status, error] = (
      {
        sent: ["SENT", null],
        no_wa: ["NO_WA", INVALID_NUMBER_ERROR],
        unknown: ["UNVERIFIED", `Hasil kirim tidak terverifikasi: ${report.error || "periksa di WhatsApp."}`],
        failed: ["FAILED", report.error || "Gagal mengirim lewat WhatsApp Web."],
      } as const
    )[report.status];
    await tx.update(waQueue).set({ status, error }).where(eq(waQueue.id, row.id));
    await logResult(tx, row, status === "SENT", error);

    const sameNumber = and(eq(occupants.organizationId, organizationId), eq(occupants.phone, row.to));
    if (status === "NO_WA") {
      await tx.update(occupants).set({ waInvalidPhone: row.to }).where(sameNumber);
      await tx
        .update(waQueue)
        .set({ status: "CANCELLED", error: INVALID_NUMBER_ERROR })
        .where(and(eq(waQueue.organizationId, organizationId), eq(waQueue.to, row.to), eq(waQueue.status, "QUEUED")));
    } else if (status === "SENT") {
      await tx.update(occupants).set({ waInvalidPhone: null }).where(sameNumber);
    }
    return { nextIn };
  });
}
