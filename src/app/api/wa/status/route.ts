// Status koneksi WA Web (dipakai halaman Pengaturan untuk menampilkan QR & status secara live).
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { gatewayStatus } from "@/lib/wa-gateway";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s || s.role !== "OWNER") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await gatewayStatus(s.organizationId), { headers: { "Cache-Control": "no-store" } });
}
