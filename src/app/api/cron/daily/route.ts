// Dijalankan tiap jam (lihat vercel.json). Tiap usaha diproses pada jam kirim yang dipilihnya (Pengaturan).
// Panggil manual: curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/daily
import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/safe-compare";
import { runScheduledJobs } from "@/lib/services/invoices";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization"), `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runScheduledJobs());
}
