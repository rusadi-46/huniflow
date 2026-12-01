// Autentikasi API ekstensi: tanpa sesi login, memakai header X-WA-Token milik satu usaha.
import "server-only";
import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { findOrgByToken } from "@/lib/services/wa-queue";

export async function authorizeExtension(req: Request) {
  // Dibatasi per IP sebelum token dicek, agar tebakan token tidak bisa diulang tanpa batas.
  const limit = await rateLimit(`wa-api:${await clientIp()}`, 120, 60);
  if (!limit.ok) {
    return { error: NextResponse.json({ ok: false, error: "Terlalu banyak permintaan." }, { status: 429 }) };
  }
  const org = await findOrgByToken(req.headers.get("x-wa-token"));
  if (!org) {
    return {
      error: NextResponse.json({ ok: false, error: "Token ekstensi tidak berlaku. Unduh ulang ekstensi dari menu WhatsApp Otomatis." }, { status: 401 }),
    };
  }
  return { org };
}
