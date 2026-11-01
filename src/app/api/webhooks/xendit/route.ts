// Webhook Xendit: dipanggil saat invoice dibayar.
// Set URL ini di Dashboard Xendit > Settings > Callbacks > Invoices paid:
//   https://<domain-kamu>/api/webhooks/xendit
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { invoices } from "@/db/schema";
import { verifyXenditCallback, type XenditInvoiceCallback } from "@/lib/payment";
import { markInvoicePaid } from "@/lib/services/invoices";

export async function POST(req: Request) {
  if (!verifyXenditCallback(req.headers.get("x-callback-token"))) {
    return NextResponse.json({ error: "invalid token" }, { status: 401 });
  }
  let body: XenditInvoiceCallback;
  try {
    body = (await req.json()) as XenditInvoiceCallback;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (typeof body?.external_id !== "string" || typeof body?.status !== "string") {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }
  if (body.status !== "PAID" && body.status !== "SETTLED") {
    return NextResponse.json({ ignored: body.status });
  }

  const inv = await db.query.invoices.findFirst({ where: eq(invoices.id, body.external_id) });
  if (!inv) return NextResponse.json({ error: "invoice not found" }, { status: 404 });

  const paid = body.paid_amount ?? body.amount;
  if (paid < inv.total) {
    console.warn(`Pembayaran kurang untuk ${inv.number}: ${paid} < ${inv.total}`);
    return NextResponse.json({ error: "underpaid" }, { status: 400 });
  }

  const changed = await markInvoicePaid({
    invoiceId: inv.id,
    amount: paid,
    method: "GATEWAY",
    gatewayRef: body.id,
    note: body.payment_method,
  });
  return NextResponse.json({ ok: true, changed });
}
