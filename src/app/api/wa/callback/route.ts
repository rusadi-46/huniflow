// Laporan hasil kirim dari wa-gateway. Diamankan dengan WA_GATEWAY_TOKEN yang sama.
import { NextResponse } from "next/server";
import { z } from "zod";
import { safeEqual } from "@/lib/safe-compare";
import { applyGatewayResult } from "@/lib/services/wa";

export const dynamic = "force-dynamic";

const body = z.object({ messageId: z.string().min(1).max(100), ok: z.boolean(), error: z.string().max(500).optional() });

export async function POST(req: Request) {
  const token = process.env.WA_GATEWAY_TOKEN;
  if (!token || !safeEqual(req.headers.get("authorization"), `Bearer ${token}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const updated = await applyGatewayResult(p.data.messageId, p.data);
  return NextResponse.json({ ok: true, updated });
}
