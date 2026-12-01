// Ekstensi melaporkan hasil kirim satu pesan.
import { NextResponse } from "next/server";
import { z } from "zod";
import { reportResult } from "@/lib/services/wa-queue";
import { authorizeExtension } from "@/lib/wa-api";

export const dynamic = "force-dynamic";

const schema = z.object({
  id: z.string().min(1).max(64),
  attempt: z.number().int(),
  status: z.enum(["sent", "failed", "no_wa", "unknown"]),
  error: z.string().max(400).nullish(),
});

export async function POST(req: Request) {
  const auth = await authorizeExtension(req);
  if (!auth.org) return auth.error;
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ ok: false, error: "Laporan tidak valid." }, { status: 422 });
  const result = await reportResult(auth.org.id, body.data);
  // "final": ekstensi berhenti mengirim ulang laporan ini.
  if (!result) return NextResponse.json({ ok: false, final: true, error: "Pesan tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ ok: true, next_in: result.nextIn });
}
