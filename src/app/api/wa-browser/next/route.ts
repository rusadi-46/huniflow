// Ekstensi meminta satu pesan untuk dikirim. Kecepatan diatur server.
import { NextResponse } from "next/server";
import { claimNext } from "@/lib/services/wa-queue";
import { authorizeExtension } from "@/lib/wa-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authorizeExtension(req);
  if (!auth.org) return auth.error;
  const { retryIn, ...result } = await claimNext(auth.org.id);
  return NextResponse.json({ ok: true, ...result, retry_in: retryIn });
}
